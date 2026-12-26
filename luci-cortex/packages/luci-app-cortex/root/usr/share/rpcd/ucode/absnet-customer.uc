// rpcd ucode plugin: object "absnet.customer"
// Server-side enforced customer portal API for the restricted "admin" account.
// ZERO calls back into rpcd-hosted ubus objects (no session/iwinfo deadlock!).
// Allows ONLY: overview status (zero secrets), PON & LAN1 WAN + Multi-WAN settings (Bridge Mode root-authorized),
// LAN & DHCP settings, Wi-Fi AP edit (locked ABSNet- prefix), WAN->LAN port forwarding (DNAT only,
// TR-069 port 7547 blocked), device access control (blacklist/whitelist), and admin's own password.
'use strict';

import { readfile, popen, glob } from 'fs';
import { log } from 'math';
import { connect } from 'ubus';
import { cursor } from 'uci';
import { crypt, getspnam } from 'luci.core';
import * as feat from 'absnet.features';

function verify_root_password(pw) {
	if (type(pw) != 'string' || !length(pw))
		return false;
	const sp = getspnam('root');
	const h = sp?.pwdp ?? '';
	if (!length(h) || h == '!' || h == '*' || h == 'x')
		return false;
	return crypt(pw, h) == h;
}

const SSID_PREFIX = 'ABSNet-';
const ALLOWED_ENC = [ 'psk2', 'sae-mixed', 'sae' ];
const ALLOWED_HT2 = [ 'HT20', 'HT40' ];
const ALLOWED_HT5 = [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ];
const ALLOWED_CH2 = [ 'auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13' ];
const ALLOWED_CH5 = [ 'auto', '36', '40', '44', '48', '52', '56', '60', '64', '149', '153', '157', '161', '165' ];
const PRIMARY_APS = [ 'default_radio0', 'default_radio1' ];
const MAX_AP_PER_RADIO = 4;
const ALLOWED_PROTO = [ 'tcp', 'udp', 'tcp udp' ];
const ALLOWED_SERVICES = [ 'INTERNET', 'TR069', 'VOICE', 'INTERNET_TR069', 'INTERNET_VOICE', 'TR069_VOICE', 'INTERNET_TR069_VOICE', 'OTHER' ];
const BLOCKED_DPORT = [ 7547 ]; // Protect ISP TR-069 management port

function sh_quote(s) {
	return "'" + replace(`${s ?? ''}`, /'/g, "'\\''") + "'";
}

function has_ctrl(s) {
	for (let i = 0; i < length(s); i++) {
		const c = ord(s, i);
		if (c < 32 || c == 127) return true;
	}
	return false;
}

function valid_mac(m) {
	return !!match(`${m ?? ''}`, /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/);
}

function norm_mac(m) {
	return uc(trim(`${m ?? ''}`));
}

function as_list(v) {
	if (type(v) == 'array') return v;
	if (type(v) == 'string' && length(trim(v))) return [ trim(v) ];
	return [];
}

function read_access() {
	const u = cursor();
	u.load('cortex');
	const s = u.get_all('cortex', 'access') ?? {};
	const mode = (s.mode == 'whitelist') ? 'whitelist' : 'blacklist';
	const bl = [], wl = [];
	const seenB = {}, seenW = {};
	for (let m in as_list(s.blacklist)) {
		const nm = norm_mac(m);
		if (valid_mac(nm) && !seenB[nm]) { seenB[nm] = true; push(bl, nm); }
	}
	for (let m in as_list(s.whitelist)) {
		const nm = norm_mac(m);
		if (valid_mac(nm) && !seenW[nm]) { seenW[nm] = true; push(wl, nm); }
	}
	return { mode, blacklist: bl, whitelist: wl };
}

function write_and_sync_access(mode, bl, wl) {
	const uc_ = cursor();
	uc_.load('cortex');
	if (!uc_.get('cortex', 'access'))
		uc_.set('cortex', 'access', 'access');
	uc_.set('cortex', 'access', 'mode', mode);
	if (length(bl)) uc_.set('cortex', 'access', 'blacklist', bl);
	else uc_.delete('cortex', 'access', 'blacklist');
	if (length(wl)) uc_.set('cortex', 'access', 'whitelist', wl);
	else uc_.delete('cortex', 'access', 'whitelist');
	uc_.commit('cortex');

	// Rebuild ONLY firewall rules tagged absnet_acl='1' (never touches ISP/system rules)
	const fw = cursor();
	fw.load('firewall');
	const to_del = [];
	fw.foreach('firewall', 'rule', (r) => {
		if (r.absnet_acl == '1')
			push(to_del, r['.name']);
	});
	for (let sid in to_del)
		fw.delete('firewall', sid);

	if (mode == 'whitelist') {
		for (let m in wl) {
			const sid = fw.add('firewall', 'rule');
			fw.set('firewall', sid, 'name', `ABSNet-WL-${replace(m, /:/g, '')}`);
			fw.set('firewall', sid, 'src', 'lan');
			fw.set('firewall', sid, 'dest', 'wan');
			fw.set('firewall', sid, 'src_mac', m);
			fw.set('firewall', sid, 'target', 'ACCEPT');
			fw.set('firewall', sid, 'proto', 'all');
			fw.set('firewall', sid, 'family', 'any');
			fw.set('firewall', sid, 'enabled', '1');
			fw.set('firewall', sid, 'absnet_acl', '1');
		}
		const drop_sid = fw.add('firewall', 'rule');
		fw.set('firewall', drop_sid, 'name', 'ABSNet-WL-BlockAll');
		fw.set('firewall', drop_sid, 'src', 'lan');
		fw.set('firewall', drop_sid, 'dest', 'wan');
		fw.set('firewall', drop_sid, 'target', 'REJECT');
		fw.set('firewall', drop_sid, 'proto', 'all');
		fw.set('firewall', drop_sid, 'family', 'any');
		fw.set('firewall', drop_sid, 'enabled', '1');
		fw.set('firewall', drop_sid, 'absnet_acl', '1');
	} else {
		for (let m in bl) {
			const sid = fw.add('firewall', 'rule');
			fw.set('firewall', sid, 'name', `ABSNet-BL-${replace(m, /:/g, '')}`);
			fw.set('firewall', sid, 'src', 'lan');
			fw.set('firewall', sid, 'dest', 'wan');
			fw.set('firewall', sid, 'src_mac', m);
			fw.set('firewall', sid, 'target', 'REJECT');
			fw.set('firewall', sid, 'proto', 'all');
			fw.set('firewall', sid, 'family', 'any');
			fw.set('firewall', sid, 'enabled', '1');
			fw.set('firewall', sid, 'absnet_acl', '1');
		}
	}

	fw.commit('firewall');
	const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
	if (ph) ph.close();
}

function valid_ipv4(ip) {
	const m = match(`${ip ?? ''}`, /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!m) return false;
	for (let i = 1; i <= 4; i++) {
		const n = +m[i];
		if (n < 0 || n > 255) return false;
	}
	return true;
}

function valid_port(p) {
	const s = `${p ?? ''}`;
	if (!match(s, /^\d{1,5}$/)) return null;
	const n = +s;
	return (n >= 1 && n <= 65535) ? n : null;
}

function ip_to_int(ip) {
	const p = split(`${ip}`, '.');
	if (length(p) != 4) return null;
	return ((+p[0] * 16777216) + (+p[1] * 65536) + (+p[2] * 256) + (+p[3]));
}

function same_lan_subnet(target_ip, lan_ip, lan_mask) {
	if (!valid_ipv4(target_ip) || !valid_ipv4(lan_ip) || !valid_ipv4(lan_mask))
		return false;
	const t = ip_to_int(target_ip);
	const l = ip_to_int(lan_ip);
	const m = ip_to_int(lan_mask);
	if (t == null || l == null || m == null) return false;
	return ((t & m) == (l & m)) && (target_ip != lan_ip);
}

function get_lan_info() {
	const u = cursor();
	u.load('network');
	const lan = u.get_all('network', 'lan') ?? {};
	return {
		ip: lan.ipaddr ?? '192.168.1.254',
		mask: lan.netmask ?? '255.255.255.0'
	};
}

function band_of_radio(u, dev) {
	const r = u.get_all('wireless', dev) ?? {};
	const b = lc(`${r.band ?? ''}`);
	if (b == '2g') return '2.4 GHz';
	if (b == '5g') return '5 GHz';
	if (b == '6g') return '6 GHz';
	return r.band ?? dev;
}

function read_mem_pct() {
	const raw = readfile('/proc/meminfo') ?? '';
	let tot = 0, avail = 0, free = 0, buf = 0, cached = 0;
	for (let line in split(raw, '\n')) {
		let m;
		if ((m = match(line, /^MemTotal:\s+(\d+)/))) tot = +m[1];
		else if ((m = match(line, /^MemAvailable:\s+(\d+)/))) avail = +m[1];
		else if ((m = match(line, /^MemFree:\s+(\d+)/))) free = +m[1];
		else if ((m = match(line, /^Buffers:\s+(\d+)/))) buf = +m[1];
		else if ((m = match(line, /^Cached:\s+(\d+)/))) cached = +m[1];
	}
	if (!avail) avail = free + buf + cached;
	return tot > 0 ? int(((tot - avail) * 100) / tot) : 0;
}

function read_uptime() {
	const raw = trim(readfile('/proc/uptime') ?? '0');
	const m = match(raw, /^(\d+)/);
	return m ? +m[1] : 0;
}

function read_leases() {
	const raw = readfile('/tmp/dhcp.leases') ?? '';
	const out = [];
	for (let line in split(raw, '\n')) {
		const p = split(trim(line), /\s+/);
		if (length(p) >= 4)
			push(out, { mac: lc(p[1]), ip: p[2], hostname: (p[3] == '*' ? '' : p[3]) });
	}
	return out;
}

// Reads Wi-Fi associated stations directly from hostapd (separate daemon, never rpcd!)
function read_wifi_macs() {
	const macs = {};
	const ph = popen('for d in /sys/class/net/phy*-ap* /sys/class/net/wlan*; do [ -d "$d" ] && iw dev "$(basename "$d")" station dump 2>/dev/null; done', 'r');
	if (!ph) return macs;
	let cur = null;
	for (let line = ph.read('line'); length(line); line = ph.read('line')) {
		let m;
		if ((m = match(line, /^Station\s+([0-9a-fA-F:]{17})/))) {
			cur = lc(m[1]);
			macs[cur] = { signal: null };
		} else if (cur && (m = match(line, /signal:\s*(-?\d+)/))) {
			macs[cur].signal = +m[1];
		}
	}
	ph.close();
	return macs;
}

function read_clients(acc) {
	const leases = read_leases();
	const wmacs = read_wifi_macs();
	const by_mac = {};
	for (let l in leases) by_mac[l.mac] = l;
	const live_macs = {};
	const guest_macs = {};
	const order = [];
	for (let dev in [ 'br-lan', 'br-guest' ]) {
		const ph = popen(`ip -4 neigh show dev ${dev} 2>/dev/null`, 'r');
		if (!ph) continue;
		for (let line = ph.read('line'); length(line); line = ph.read('line')) {
			const m = match(trim(line), /^([0-9.]+)[ \t]+lladdr[ \t]+([0-9a-fA-F:]{17})[ \t]+([A-Z]+)/);
			if (!m) continue;
			const ip = m[1], mac = lc(m[2]), st = m[3];
			if (st != 'REACHABLE' && st != 'DELAY' && st != 'PROBE') continue;
			if (!live_macs[mac]) {
				live_macs[mac] = ip;
				push(order, mac);
			}
			if (dev == 'br-guest') guest_macs[mac] = true;
		}
		ph.close();
	}
	for (let mac in keys(wmacs)) {
		if (!live_macs[mac]) {
			live_macs[mac] = by_mac[mac]?.ip ?? '-';
			push(order, mac);
		}
	}
	const bset = {}, wset = {};
	for (let m in (acc?.blacklist ?? [])) bset[m] = true;
	for (let m in (acc?.whitelist ?? [])) wset[m] = true;
	const out = [];
	const seen = {};
	for (let mac in order) {
		if (seen[mac]) continue;
		seen[mac] = true;
		const wm = wmacs[mac];
		const l = by_mac[mac];
		const ip = live_macs[mac] || (l ? l.ip : '-');
		const mu = uc(mac);
		const blocked = (acc?.mode == 'whitelist') ? !wset[mu] : !!bset[mu];
		push(out, {
			hostname: (l && length(l.hostname)) ? l.hostname : (ip != '-' ? ip : mu),
			ip,
			mac: mu,
			type: wm ? 'wifi' : 'wired',
			signal: wm ? wm.signal : null,
			guest: !!guest_macs[mac],
			blacklisted: !!bset[mu],
			whitelisted: !!wset[mu],
			blocked
		});
	}
	return out;
}

function round2(x) {
	return x < 0 ? -int(-x * 100 + 0.5) / 100.0 : int(x * 100 + 0.5) / 100.0;
}

function read_kv_file(path) {
	const raw = readfile(path);
	if (!raw) return null;
	const out = {};
	for (let line in split(raw, '\n')) {
		const eq = index(line, '=');
		if (eq > 0)
			out[trim(substr(line, 0, eq))] = trim(substr(line, eq + 1));
	}
	return out;
}

function read_optical() {
	let ux = null;
	for (let p in (glob('/sys/bus/i2c/devices/*/status') ?? [])) {
		const kv = read_kv_file(p);
		if (kv && (kv.rx_power_nw != null || kv.temperature_mc != null)) { ux = kv; break; }
	}
	const onu = read_kv_file('/sys/devices/platform/1fb64000.gpon-rxmon/status');
	const rx_nw = ux && ux.rx_power_nw != null ? +ux.rx_power_nw : (onu && onu.rx_power_nw != null ? +onu.rx_power_nw : 0);
	const tx_uw = ux && ux.tx_power_uw != null ? +ux.tx_power_uw : (onu && onu.tx_power_uw != null ? +onu.tx_power_uw : 0);
	const bias_ua = ux && ux.bias_ua != null ? +ux.bias_ua : (onu && onu.bias_ua != null ? +onu.bias_ua : 0);
	const temp_c = ux && ux.temperature_mc != null ? round2(+ux.temperature_mc / 1000.0) : null;
	const volt_v = ux && ux.voltage_uv != null ? round2(+ux.voltage_uv / 1000000.0) : null;
	const rx_dbm = rx_nw > 0 ? round2(10 * log(rx_nw / 1000000.0) / log(10)) : null;
	const tx_dbm = tx_uw > 0 ? round2(10 * log(tx_uw / 1000.0) / log(10)) : null;
	return {
		available: !!(ux || onu),
		onu_state: onu ? (onu.state ?? 'O1') : null,
		synced: onu ? (onu.synced == '1') : false,
		laser: onu ? (onu.laser ?? 'off') : 'off',
		rx_dbm,
		rx_nw,
		tx_dbm,
		tx_uw,
		bias_ma: round2(bias_ua / 1000.0),
		temp_c,
		volt_v,
		tx_fault: ux ? (ux.tx_fault == '1') : false
	};
}

const methods = {
	status: {
		call: function() {
			return {
				ok: true,
				role: 'customer',
				ssid_prefix: SSID_PREFIX
			};
		}
	},

	get_overview: {
		call: function() {
			const un = cursor(); un.load('network');
			const lan = get_lan_info();
			const wan = feat.read_ifaces_live(read_optical(), un);
			const us = cursor();
			us.load('system');
			const rawHost = us.get('system', '@system[0]', 'hostname');
			const hostname = (rawHost && rawHost != 'OpenWrt') ? rawHost : 'ABSNet';
			const model = trim(readfile('/tmp/sysinfo/model') ?? 'ABSNet Router');

			const ports = [];
			for (let p in [ 'lan1', 'lan2', 'lan3', 'lan4' ]) {
				const car = trim(readfile(`/sys/class/net/${p}/carrier`) ?? '0');
				const spd = trim(readfile(`/sys/class/net/${p}/speed`) ?? '');
				push(ports, {
					name: p,
					label: 'LAN ' + substr(p, 3),
					up: car == '1',
					speed: (car == '1' && match(spd, /^\d+$/)) ? `${spd} Mbps` : ''
				});
			}

			const u = cursor();
			u.load('wireless');
			const radios = [];
			const seen = {};
			u.foreach('wireless', 'wifi-iface', (s) => {
				if (s.mode != 'ap' || s.network == 'abs_guest') return;
				const band = band_of_radio(u, s.device);
				const rdev = u.get_all('wireless', s.device) ?? {};
				const enabled = (s.disabled != '1' && rdev.disabled != '1');
				const key = `${band}|${s.ssid ?? ''}`;
				if (seen[key]) return;
				seen[key] = true;
				push(radios, {
					band,
					ssid: s.ssid ?? '',
					channel: rdev.channel ?? 'auto',
					enabled
				});
			});

			const acc = read_access();
			const clients = read_clients(acc);

			return {
				ok: true,
				hostname,
				model,
				uptime: read_uptime(),
				mem_pct: read_mem_pct(),
				lan_ip: lan.ip,
				wan_up: wan.wan_up,
				wan_ip: wan.wan_ip,
				wan_proto: wan.wan_proto,
				wan_iface: wan.wan_iface,
				wan_port: wan.wan_port,
				access_mode: acc.mode,
				ports,
				radios,
				clients,
				hw_load: feat.read_hw_load(),
				smart_wifi: feat.get_smart_wifi(),
				guest_wifi: feat.get_guest_wifi(),
				wifi_schedule: feat.get_wifi_schedule(),
				family_filter: feat.get_family_filter(false),
				dev_controls: feat.get_device_controls(),
				leds: feat.get_leds(),
				speedtest: feat.get_speedtest_status()
			};
		}
	},

	get_wifi: {
		call: function() {
			const u = cursor();
			u.load('wireless');
			const out = [];
			const radios = [];
			u.foreach('wireless', 'wifi-device', (r) => {
				const rn = r['.name'];
				const band = band_of_radio(u, rn);
				push(radios, { device: rn, band, is5: match(band, /5/) != null, country: `${r.country ?? 'IN'}` });
			});
			u.foreach('wireless', 'wifi-iface', (s) => {
				if (s.mode != 'ap' || s.network == 'abs_guest') return;
				const sid = s['.name'];
				const rdev = u.get_all('wireless', s.device) ?? {};
				const band = band_of_radio(u, s.device);
				const is5 = match(band, /5/) != null;
				const ssid = `${s.ssid ?? ''}`;
				const suffix = (index(ssid, SSID_PREFIX) == 0) ? substr(ssid, length(SSID_PREFIX)) : ssid;
				push(out, {
					sid,
					device: s.device ?? '',
					band,
					is5,
					primary: index(PRIMARY_APS, sid) >= 0,
					ssid,
					suffix,
					key: `${s.key ?? ''}`,
					encryption: `${s.encryption ?? 'sae-mixed'}`,
					hidden: s.hidden == '1',
					isolate: s.isolate == '1',
					wmm: s.wmm != '0',
					maxassoc: `${s.maxassoc ?? ''}`,
					channel: `${rdev.channel ?? 'auto'}`,
					htmode: `${rdev.htmode ?? (is5 ? 'VHT80' : 'HT20')}`,
					txpower: `${rdev.txpower ?? ''}`,
					country: `${rdev.country ?? 'IN'}`,
					enabled: (s.disabled != '1' && rdev.disabled != '1')
				});
			});
			return {
				ok: true,
				ssid_prefix: SSID_PREFIX,
				radios,
				networks: out,
				smart_wifi: feat.get_smart_wifi(),
				guest_wifi: feat.get_guest_wifi(),
				wifi_schedule: feat.get_wifi_schedule()
			};
		}
	},

	set_wifi: {
		args: {
			sid: 'string',
			suffix: 'string',
			key: 'string',
			encryption: 'string',
			hidden: false,
			enabled: true,
			isolate: false,
			wmm: true,
			maxassoc: 'string',
			channel: 'string',
			htmode: 'string',
			txpower: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const sid = `${a.sid ?? ''}`;
			if (!match(sid, /^[A-Za-z0-9_]+$/))
				return { ok: false, error: 'Invalid Wi-Fi interface ID.' };

			const u = cursor();
			u.load('wireless');
			const s = u.get_all('wireless', sid);
			if (!s || s['.type'] != 'wifi-iface' || s.mode != 'ap')
				return { ok: false, error: 'Wi-Fi access point not found.' };

			const suffix = trim(`${a.suffix ?? ''}`);
			if (length(suffix) < 1 || length(suffix) > (32 - length(SSID_PREFIX)))
				return { ok: false, error: 'Wi-Fi name after ABSNet- must be 1 to 25 characters.' };
			if (has_ctrl(suffix))
				return { ok: false, error: 'Invalid characters in Wi-Fi name.' };

			const enc = `${a.encryption ?? 'sae-mixed'}`;
			if (index(ALLOWED_ENC, enc) < 0)
				return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

			const key = `${a.key ?? ''}`;
			if (length(key) < 8 || length(key) > 63 || has_ctrl(key))
				return { ok: false, error: 'Wi-Fi password must be 8 to 63 printable characters.' };

			const ma_raw = trim(`${a.maxassoc ?? ''}`);
			if (length(ma_raw) && (!match(ma_raw, /^[0-9]{1,2}$/) || +ma_raw < 1 || +ma_raw > 64))
				return { ok: false, error: 'Max clients must be 1 to 64 (or leave blank for unlimited).' };

			const full_ssid = SSID_PREFIX + suffix;
			u.set('wireless', sid, 'ssid', full_ssid);
			u.set('wireless', sid, 'encryption', enc);
			u.set('wireless', sid, 'key', key);
			if (a.hidden) u.set('wireless', sid, 'hidden', '1');
			else u.delete('wireless', sid, 'hidden');
			if (a.isolate) u.set('wireless', sid, 'isolate', '1');
			else u.delete('wireless', sid, 'isolate');
			if (a.wmm === false) u.set('wireless', sid, 'wmm', '0');
			else u.delete('wireless', sid, 'wmm');
			if (length(ma_raw)) u.set('wireless', sid, 'maxassoc', `${+ma_raw}`);
			else u.delete('wireless', sid, 'maxassoc');

			if (a.enabled === false) {
				u.set('wireless', sid, 'disabled', '1');
			} else {
				u.delete('wireless', sid, 'disabled');
				if (s.device) u.delete('wireless', s.device, 'disabled');
			}

			if (s.device) {
				const rdev = u.get_all('wireless', s.device) ?? {};
				const is5 = lc(`${rdev.band ?? ''}`) == '5g';
				const ch = trim(`${a.channel ?? ''}`);
				if (length(ch)) {
					if (index(is5 ? ALLOWED_CH5 : ALLOWED_CH2, ch) < 0)
						return { ok: false, error: 'Invalid Wi-Fi channel for this band.' };
					u.set('wireless', s.device, 'channel', ch);
				}
				const ht = trim(`${a.htmode ?? ''}`);
				if (length(ht)) {
					if (index(is5 ? ALLOWED_HT5 : ALLOWED_HT2, ht) < 0)
						return { ok: false, error: 'Invalid channel width for this band.' };
					u.set('wireless', s.device, 'htmode', ht);
				}
				if (a.txpower != null) {
					const tp = trim(`${a.txpower}`);
					if (!length(tp)) {
						u.delete('wireless', s.device, 'txpower');
					} else if (match(tp, /^[0-9]{1,2}$/) && +tp >= 10 && +tp <= 23) {
						u.set('wireless', s.device, 'txpower', `${+tp}`);
					} else {
						return { ok: false, error: 'Tx power must be 10 to 23 dBm (or Auto).' };
					}
				}
			}

			u.commit('wireless');
			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();

			return { ok: true, sid, ssid: full_ssid };
		}
	},

	add_wifi: {
		args: {
			device: 'string',
			suffix: 'string',
			key: 'string',
			encryption: 'string',
			hidden: false,
			isolate: true,
			maxassoc: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const dev = trim(`${a.device ?? ''}`);
			const u = cursor(); u.load('wireless');
			const rdev = u.get_all('wireless', dev);
			if (!rdev || rdev['.type'] != 'wifi-device')
				return { ok: false, error: 'Select a valid Wi-Fi radio (2.4 GHz or 5 GHz).' };

			let cnt = 0;
			u.foreach('wireless', 'wifi-iface', (w) => {
				if (w.device == dev && w.mode == 'ap') cnt++;
			});
			if (cnt >= MAX_AP_PER_RADIO)
				return { ok: false, error: `Maximum ${MAX_AP_PER_RADIO} Wi-Fi networks allowed on this band.` };

			const suffix = trim(`${a.suffix ?? ''}`);
			if (length(suffix) < 1 || length(suffix) > (32 - length(SSID_PREFIX)) || has_ctrl(suffix))
				return { ok: false, error: 'Wi-Fi name after ABSNet- must be 1 to 25 printable characters.' };

			const enc = `${a.encryption ?? 'sae-mixed'}`;
			if (index(ALLOWED_ENC, enc) < 0)
				return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

			const key = `${a.key ?? ''}`;
			if (length(key) < 8 || length(key) > 63 || has_ctrl(key))
				return { ok: false, error: 'Wi-Fi password must be 8 to 63 printable characters.' };

			const ma_raw = trim(`${a.maxassoc ?? ''}`);
			if (length(ma_raw) && (!match(ma_raw, /^[0-9]{1,2}$/) || +ma_raw < 1 || +ma_raw > 64))
				return { ok: false, error: 'Max clients must be 1 to 64 (or leave blank).' };

			// Pick a clean unique section ID
			let sid = '';
			for (let i = 1; i <= 20; i++) {
				const cand = `abs_ap_${dev}_${i}`;
				if (!u.get('wireless', cand)) { sid = cand; break; }
			}
			if (!length(sid))
				return { ok: false, error: 'Could not allocate a Wi-Fi interface slot.' };

			const full_ssid = SSID_PREFIX + suffix;
			u.set('wireless', sid, 'wifi-iface');
			u.set('wireless', sid, 'device', dev);
			u.set('wireless', sid, 'network', 'lan');
			u.set('wireless', sid, 'mode', 'ap');
			u.set('wireless', sid, 'ssid', full_ssid);
			u.set('wireless', sid, 'encryption', enc);
			u.set('wireless', sid, 'key', key);
			if (a.hidden) u.set('wireless', sid, 'hidden', '1');
			if (a.isolate !== false) u.set('wireless', sid, 'isolate', '1');
			if (length(ma_raw)) u.set('wireless', sid, 'maxassoc', `${+ma_raw}`);
			u.commit('wireless');

			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid, ssid: full_ssid, device: dev };
		}
	},

	del_wifi: {
		args: { sid: 'string' },
		call: function(req) {
			const sid = trim(`${req?.args?.sid ?? ''}`);
			if (!match(sid, /^[A-Za-z0-9_]+$/))
				return { ok: false, error: 'Invalid Wi-Fi interface ID.' };
			if (index(PRIMARY_APS, sid) >= 0)
				return { ok: false, error: 'Primary 2.4 GHz and 5 GHz Wi-Fi networks cannot be deleted (turn them Off instead).' };
			const u = cursor(); u.load('wireless');
			const s = u.get_all('wireless', sid);
			if (!s || s['.type'] != 'wifi-iface' || s.mode != 'ap')
				return { ok: false, error: 'Wi-Fi network not found.' };
			u.delete('wireless', sid);
			u.commit('wireless');

			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid };
		}
	},

	get_portfwds: {
		call: function() {
			const u = cursor();
			u.load('firewall');
			const out = [];
			u.foreach('firewall', 'redirect', (s) => {
				if (s.src != 'wan' || (s.target ?? 'DNAT') != 'DNAT')
					return;
				push(out, {
					sid: s['.name'],
					name: s.name ?? 'Port Forward',
					proto: s.proto ?? 'tcp udp',
					src_dport: `${s.src_dport ?? ''}`,
					dest_ip: `${s.dest_ip ?? ''}`,
					dest_port: `${s.dest_port ?? s.src_dport ?? ''}`,
					enabled: s.enabled != '0'
				});
			});
			const lan = get_lan_info();
			return { ok: true, lan_ip: lan.ip, lan_mask: lan.mask, rules: out };
		}
	},

	add_portfwd: {
		args: {
			name: 'string',
			proto: 'string',
			src_dport: 'string',
			dest_ip: 'string',
			dest_port: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const name = trim(`${a.name ?? ''}`);
			if (!match(name, /^[A-Za-z0-9 _-]{1,32}$/))
				return { ok: false, error: 'Rule name must be 1–32 letters, numbers, spaces, _ or -.' };

			const proto = lc(trim(`${a.proto ?? 'tcp udp'}`));
			if (index(ALLOWED_PROTO, proto) < 0)
				return { ok: false, error: 'Protocol must be tcp, udp, or tcp udp.' };

			const sport = valid_port(a.src_dport);
			const dport = valid_port(a.dest_port ?? a.src_dport);
			if (!sport || !dport)
				return { ok: false, error: 'Ports must be numbers between 1 and 65535.' };
			if (index(BLOCKED_DPORT, sport) >= 0)
				return { ok: false, error: `External port ${sport} is reserved for ISP management.` };

			const dip = trim(`${a.dest_ip ?? ''}`);
			const lan = get_lan_info();
			if (!same_lan_subnet(dip, lan.ip, lan.mask))
				return { ok: false, error: `Internal IP must be a device address in the ${lan.ip} LAN subnet.` };

			const u = cursor();
			u.load('firewall');
			const sid = u.add('firewall', 'redirect');
			u.set('firewall', sid, 'name', name);
			u.set('firewall', sid, 'src', 'wan');
			u.set('firewall', sid, 'dest', 'lan');
			u.set('firewall', sid, 'target', 'DNAT');
			u.set('firewall', sid, 'proto', proto);
			u.set('firewall', sid, 'src_dport', `${sport}`);
			u.set('firewall', sid, 'dest_ip', dip);
			u.set('firewall', sid, 'dest_port', `${dport}`);
			u.set('firewall', sid, 'enabled', '1');
			u.commit('firewall');

			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();

			return { ok: true, sid };
		}
	},

	del_portfwd: {
		args: { sid: 'string' },
		call: function(req) {
			const sid = `${req?.args?.sid ?? ''}`;
			if (!match(sid, /^[A-Za-z0-9_]+$/))
				return { ok: false, error: 'Invalid rule ID.' };

			const u = cursor();
			u.load('firewall');
			const s = u.get_all('firewall', sid);
			if (!s || s['.type'] != 'redirect' || s.src != 'wan' || (s.target ?? 'DNAT') != 'DNAT')
				return { ok: false, error: 'Port forwarding rule not found.' };

			u.delete('firewall', sid);
			u.commit('firewall');

			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();

			return { ok: true, sid };
		}
	},

	get_access: {
		call: function() {
			const acc = read_access();
			return {
				ok: true,
				mode: acc.mode,
				blacklist: acc.blacklist,
				whitelist: acc.whitelist,
				family_filter: feat.get_family_filter(false),
				dev_controls: feat.get_device_controls()
			};
		}
	},

	set_access_mode: {
		args: { mode: 'string' },
		call: function(req) {
			const mode = lc(trim(`${req?.args?.mode ?? ''}`));
			if (mode != 'blacklist' && mode != 'whitelist')
				return { ok: false, error: 'Mode must be blacklist or whitelist.' };

			const acc = read_access();
			if (mode == 'whitelist' && length(acc.whitelist) == 0)
				return { ok: false, error: 'Add at least one device to the Whitelist before enabling Whitelist Mode (prevents lockout).' };

			write_and_sync_access(mode, acc.blacklist, acc.whitelist);
			return { ok: true, mode, blacklist: acc.blacklist, whitelist: acc.whitelist };
		}
	},

	set_device_access: {
		args: { mac: 'string', list: 'string', action: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const mac = norm_mac(a.mac);
			const list = lc(trim(`${a.list ?? ''}`));
			const action = lc(trim(`${a.action ?? ''}`));
			if (!valid_mac(mac))
				return { ok: false, error: 'Invalid MAC address. Use format AA:BB:CC:DD:EE:FF.' };
			if (list != 'blacklist' && list != 'whitelist')
				return { ok: false, error: 'List must be blacklist or whitelist.' };
			if (action != 'add' && action != 'remove')
				return { ok: false, error: 'Action must be add or remove.' };

			const acc = read_access();
			let bl = acc.blacklist;
			let wl = acc.whitelist;

			if (list == 'blacklist') {
				bl = filter(bl, (x) => x != mac);
				if (action == 'add') push(bl, mac);
			} else {
				wl = filter(wl, (x) => x != mac);
				if (action == 'add') push(wl, mac);
				if (action == 'remove' && acc.mode == 'whitelist' && length(wl) == 0)
					return { ok: false, error: 'Cannot remove the last device while Whitelist Mode is active. Switch to Blacklist Mode first.' };
			}

			write_and_sync_access(acc.mode, bl, wl);
			return { ok: true, mode: acc.mode, blacklist: bl, whitelist: wl };
		}
	},

	allow_all_current: {
		call: function() {
			const acc = read_access();
			const cur_clients = read_clients(acc);
			const wl = acc.whitelist;
			const seen = {};
			for (let m in wl) seen[m] = true;
			let added = 0;
			for (let cl in cur_clients) {
				const nm = norm_mac(cl.mac);
				if (valid_mac(nm) && !seen[nm]) {
					seen[nm] = true;
					push(wl, nm);
					added++;
				}
			}
			write_and_sync_access(acc.mode, acc.blacklist, wl);
			return { ok: true, added, mode: acc.mode, blacklist: acc.blacklist, whitelist: wl };
		}
	},

	get_internet: {
		call: function() {
			const opt = read_optical();
			const un = cursor(); un.load('network');
			const live = feat.read_ifaces_live(opt, un);
			const rows = feat.read_wan_rows(un, live, opt);
			const multiwan = feat.read_multiwan_cfg(un, live);
			const primary = filter(rows, (r) => r.priority == 1)[0] ?? filter(rows, (r) => r.iface == 'wan')[0] ?? rows[0] ?? null;
			const pon_row = filter(rows, (r) => r.port == 'pon0' && r.mode != 'none')[0];
			const eth_row = filter(rows, (r) => r.port != 'pon0' && r.mode != 'none')[0];
			const pon_lv = (pon_row ? live.live[pon_row.iface] : null) ?? live.live['wan'] ?? {};
			const eth_lv = (eth_row ? live.live[eth_row.iface] : null) ?? live.live['wan2'] ?? {};
			const lan = get_lan_info();
			const lan1_reserved = !!filter(rows, (r) => r.port == 'lan1')[0] || !!un.get('network', 'wan2', 'proto');
			const uw = cursor(); uw.load('wireless');
			const wifi_opts = [];
			uw.foreach('wireless', 'wifi-iface', (w) => {
				if (w.mode == 'ap' && w.network != 'abs_guest')
					push(wifi_opts, { sid: w['.name'], label: `${band_of_radio(uw, w.device)} (${w.ssid ?? ''})` });
			});

			return {
				ok: true,
				iface: primary ? primary.iface : 'wan',
				port: primary ? primary.port : 'pon0',
				service_type: primary ? primary.service_type : 'INTERNET',
				vlan: primary ? primary.vlan : '',
				pbit: primary ? primary.pbit : '',
				mtu: primary ? primary.mtu : '',
				nat: primary ? primary.nat : true,
				ip_mode: primary ? primary.ip_mode : 'ipv4',
				mode: primary ? primary.mode : 'dhcp',
				bridge_ports: primary ? primary.bridge_ports : [],
				bridge_wifi: primary ? primary.bridge_wifi : [],
				lan1_reserved,
				lan_ip: lan.ip,
				wifi_opts,
				username: primary ? primary.username : '',
				password: primary ? primary.password : '',
				service: primary ? primary.service : '',
				ipaddr: primary ? primary.ipaddr : '',
				netmask: primary ? primary.netmask : '255.255.255.0',
				gateway: primary ? primary.gateway : '',
				dns1: primary ? primary.dns1 : '',
				dns2: primary ? primary.dns2 : '',
				pon_up: !!pon_lv.up,
				pon_ip: pon_lv.ip ?? null,
				lan1_up: !!eth_lv.up,
				lan1_ip: eth_lv.ip ?? null,
				wan_up: live.wan_up,
				wan_ip: live.wan_ip,
				wan_port: live.wan_port,
				wan_iface: live.wan_iface,
				multiwan,
				profiles: rows
			};
		}
	},

	set_internet: {
		args: {
			iface: 'string',
			port: 'string',
			service_type: 'string',
			vlan: 'string',
			pbit: 'string',
			mtu: 'string',
			nat: true,
			ip_mode: 'string',
			mode: 'string',
			username: 'string',
			password: 'string',
			service: 'string',
			ipaddr: 'string',
			netmask: 'string',
			gateway: 'string',
			dns1: 'string',
			dns2: 'string',
			bridge_ports: [],
			bridge_wifi: [],
			root_password: 'string'
		},
		call: (req) => feat.apply_wan_profile(req.args, { verify_bridge_auth: verify_root_password })
	},

	del_internet: {
		args: { iface: 'string' },
		call: (req) => feat.delete_wan_profile(req?.args?.iface)
	},

	set_multiwan: {
		args: { mode: 'string', primary: 'string' },
		call: (req) => feat.apply_multiwan(req?.args?.mode, req?.args?.primary)
	},

	get_status: {
		call: function() {
			const optical = read_optical();
			const un = cursor(); un.load('network');
			const live_wan = feat.read_ifaces_live(optical, un);
			const wan_rows = feat.read_wan_rows(un, live_wan, optical);
			const multiwan = feat.read_multiwan_cfg(un, live_wan);
			const lan = get_lan_info();
			const ud = cursor(); ud.load('dhcp');
			const dl = ud.get_all('dhcp', 'lan') ?? {};
			let bridge_ports = [];
			un.foreach('network', 'device', (d) => {
				if (d.name == 'br-lan') bridge_ports = as_list(d.ports);
			});
			const uw = cursor(); uw.load('wireless');
			const wifi = [];
			uw.foreach('wireless', 'wifi-iface', (s) => {
				if (s.mode != 'ap' || s.network == 'abs_guest') return;
				const rdev = uw.get_all('wireless', s.device) ?? {};
				push(wifi, {
					band: band_of_radio(uw, s.device),
					ssid: `${s.ssid ?? ''}`,
					encryption: `${s.encryption ?? 'sae-mixed'}`,
					channel: `${rdev.channel ?? 'auto'}`,
					htmode: `${rdev.htmode ?? ''}`,
					hidden: s.hidden == '1',
					enabled: (s.disabled != '1' && rdev.disabled != '1')
				});
			});
			const us = cursor(); us.load('system');
			const rawHost = us.get('system', '@system[0]', 'hostname');
			const hostname = (rawHost && rawHost != 'OpenWrt') ? rawHost : 'ABSNet';
			const model = trim(readfile('/tmp/sysinfo/model') ?? 'ABSNet Router');
			const ports = [];
			for (let p in [ 'lan1', 'lan2', 'lan3', 'lan4' ]) {
				const car = trim(readfile(`/sys/class/net/${p}/carrier`) ?? '0');
				const spd = trim(readfile(`/sys/class/net/${p}/speed`) ?? '');
				push(ports, {
					name: p,
					label: 'LAN ' + substr(p, 3),
					up: car == '1',
					speed: (car == '1' && match(spd, /^[0-9]+$/)) ? `${spd} Mbps` : ''
				});
			}
			return {
				ok: true,
				hostname,
				model,
				uptime: read_uptime(),
				mem_pct: read_mem_pct(),
				client_count: length(read_clients(read_access())),
				optical,
				wan_rows,
				multiwan,
				active_wan_up: live_wan.wan_up,
				active_wan_ip: live_wan.wan_ip,
				active_wan_iface: live_wan.wan_iface,
				active_wan_port: live_wan.wan_port,
				wifi,
				lan: {
					ipaddr: lan.ip,
					netmask: lan.mask,
					bridge_ports,
					dhcp_enabled: dl.ignore != '1',
					start: `${dl.start ?? '100'}`,
					limit: `${dl.limit ?? '150'}`,
					leasetime: `${dl.leasetime ?? '12h'}`
				},
				ports
			};
		}
	},

	get_lan: {
		call: function() {
			const un = cursor(); un.load('network');
			const ud = cursor(); ud.load('dhcp');
			const lan = un.get_all('network', 'lan') ?? {};
			let bridge_ports = [];
			un.foreach('network', 'device', (d) => {
				if (d.name == 'br-lan')
					bridge_ports = as_list(d.ports);
			});
			const dl = ud.get_all('dhcp', 'lan') ?? {};
			const dns_list = as_list(lan.dns);
			return {
				ok: true,
				ipaddr: `${lan.ipaddr ?? '192.168.1.254'}`,
				netmask: `${lan.netmask ?? '255.255.255.0'}`,
				bridge_ports,
				dhcp_enabled: dl.ignore != '1',
				start: `${dl.start ?? '100'}`,
				limit: `${dl.limit ?? '150'}`,
				leasetime: `${dl.leasetime ?? '12h'}`,
				dns1: dns_list[0] ?? '',
				dns2: dns_list[1] ?? ''
			};
		}
	},

	set_lan: {
		args: {
			ipaddr: 'string',
			netmask: 'string',
			dhcp_enabled: true,
			start: 'string',
			limit: 'string',
			leasetime: 'string',
			dns1: 'string',
			dns2: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const ipaddr = trim(`${a.ipaddr ?? ''}`);
			const netmask = trim(`${a.netmask ?? '255.255.255.0'}`);
			const start = trim(`${a.start ?? '100'}`);
			const limit = trim(`${a.limit ?? '150'}`);
			const leasetime = trim(`${a.leasetime ?? '12h'}`);
			const dns1 = trim(`${a.dns1 ?? ''}`);
			const dns2 = trim(`${a.dns2 ?? ''}`);

			if (!valid_ipv4(ipaddr)) return { ok: false, error: 'Enter a valid LAN IPv4 address.' };
			if (!valid_ipv4(netmask)) return { ok: false, error: 'Enter a valid subnet mask.' };
			if (!match(start, /^[0-9]{1,3}$/) || +start < 1 || +start > 254)
				return { ok: false, error: 'DHCP start must be between 1 and 254.' };
			if (!match(limit, /^[0-9]{1,4}$/) || +limit < 1 || +limit > 1000)
				return { ok: false, error: 'DHCP limit must be between 1 and 1000.' };
			if (!match(leasetime, /^[0-9]+[smhd]?$/))
				return { ok: false, error: 'Lease time format example: 12h, 24h, 60m.' };
			if (length(dns1) && !valid_ipv4(dns1)) return { ok: false, error: 'Primary DNS must be a valid IPv4 address.' };
			if (length(dns2) && !valid_ipv4(dns2)) return { ok: false, error: 'Secondary DNS must be a valid IPv4 address.' };

			const un = cursor(); un.load('network');
			un.set('network', 'lan', 'ipaddr', ipaddr);
			un.set('network', 'lan', 'netmask', netmask);
			const dl = [];
			if (length(dns1)) push(dl, dns1);
			if (length(dns2)) push(dl, dns2);
			if (length(dl)) un.set('network', 'lan', 'dns', dl);
			else un.delete('network', 'lan', 'dns');
			un.commit('network');

			const ud = cursor(); ud.load('dhcp');
			if (a.dhcp_enabled === false) ud.set('dhcp', 'lan', 'ignore', '1');
			else ud.delete('dhcp', 'lan', 'ignore');
			ud.set('dhcp', 'lan', 'start', `${+start}`);
			ud.set('dhcp', 'lan', 'limit', `${+limit}`);
			ud.set('dhcp', 'lan', 'leasetime', leasetime);
			ud.commit('dhcp');

			const ph = popen('/etc/init.d/dnsmasq restart >/dev/null 2>&1; /etc/init.d/network reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();

			return { ok: true, ipaddr };
		}
	},

	set_password: {
		args: { password: 'string' },
		call: function(req) {
			const pw = `${req?.args?.password ?? ''}`;
			if (length(pw) < 6 || length(pw) > 64 || has_ctrl(pw))
				return { ok: false, error: 'Password must be 6 to 64 printable characters.' };

			// Strictly hardcoded to customer user "admin" — NEVER touches root
			const cmd = `printf '%s\\n%s\\n' ${sh_quote(pw)} ${sh_quote(pw)} | passwd admin >/dev/null 2>&1`;
			const ph = popen(cmd, 'r');
			const rc = ph ? ph.close() : 1;
			if (rc != 0)
				return { ok: false, error: 'Could not update admin password.' };

			return { ok: true };
		}
	},

	set_smart_wifi: {
		args: { band_steering: true, kv_roaming: true, fast_roaming: false },
		call: function(req) { return feat.set_smart_wifi(req.args ?? {}); }
	},

	set_guest_wifi: {
		args: { enabled: false, ssid: 'string', key: 'string', encryption: 'string', band: 'string', maxassoc: 'string', isolate: true, duration_hours: 0 },
		call: function(req) { return feat.set_guest_wifi(req.args ?? {}, true); }
	},

	set_wifi_schedule: {
		args: { enabled: false, off_time: 'string', on_time: 'string' },
		call: function(req) { return feat.set_wifi_schedule(req.args ?? {}); }
	},

	set_family_filter: {
		args: { mode: 'string' },
		call: function(req) { return feat.set_family_filter(req.args ?? {}, false); }
	},

	set_device_schedule: {
		args: { mac: 'string', name: 'string', start: 'string', stop: 'string', days: [], enabled: true },
		call: function(req) { return feat.set_device_schedule(req.args ?? {}); }
	},

	del_device_schedule: {
		args: { mac: 'string' },
		call: function(req) { return feat.del_device_schedule(req.args ?? {}); }
	},

	set_device_limit: {
		args: { mac: 'string', ip: 'string', down_mbps: 0, up_mbps: 0 },
		call: function(req) { return feat.set_device_limit(req.args ?? {}); }
	},

	del_device_limit: {
		args: { mac: 'string' },
		call: function(req) { return feat.del_device_limit(req.args ?? {}); }
	},

	speedtest_status: {
		call: function() { return feat.get_speedtest_status(); }
	},

	speedtest_start: {
		call: function() { return feat.start_speedtest(); }
	},

	set_leds: {
		args: { on: true, night_enabled: false, off_time: 'string', on_time: 'string' },
		call: function(req) { return feat.set_leds(req.args ?? {}); }
	}
};

return { 'absnet.customer': methods };
