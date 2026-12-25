// rpcd ucode plugin: object "absnet.root"
// ISP super-admin (root) backend for the Nokia-style ABSNet Root Console.
// ZERO calls back into rpcd-hosted ubus objects (no session/iwinfo/slot deadlock!).
// Not granted to absnet-customer ("admin").
'use strict';

import { readfile, popen, glob, stat, unlink, access } from 'fs';
import { log } from 'math';
import { connect } from 'ubus';
import { cursor } from 'uci';
import * as feat from 'absnet.features';

const ALLOWED_ENC = [ 'psk2', 'sae-mixed', 'sae' ];
const ALLOWED_PROTO = [ 'tcp', 'udp', 'tcp udp' ];
const ALLOWED_HT2 = [ 'HT20', 'HT40' ];
const ALLOWED_HT5 = [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ];
const ALLOWED_CH2 = [ 'auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13' ];
const ALLOWED_CH5 = [ 'auto', '36', '40', '44', '48', '52', '56', '60', '64', '149', '153', '157', '161', '165' ];
const ALLOWED_SERVICES = [ 'INTERNET', 'TR069', 'VOICE', 'INTERNET_TR069', 'INTERNET_VOICE', 'TR069_VOICE', 'INTERNET_TR069_VOICE', 'OTHER' ];
const ALLOWED_DDNS = [ 'dyndns.org', 'no-ip.com', 'duckdns.org', 'freedns.afraid.org', 'cloudflare.com-v4', 'changeip.com' ];
const PRIMARY_APS = [ 'default_radio0', 'default_radio1' ];
const MAX_AP_PER_RADIO = 4;
const ALLOWED_TZ = {
	'Asia/Kolkata': 'IST-5:30',
	'UTC': 'GMT0',
	'Asia/Dubai': '<+04>-4',
	'Asia/Singapore': '<+08>-8',
	'Asia/Riyadh': '<+03>-3',
	'Europe/London': 'GMT0BST,M3.5.0/1,M10.5.0',
	'America/New_York': 'EST5EDT,M3.2.0,M11.1.0'
};
const CRON_FILE = '/etc/crontabs/root';
const CRON_TAG = '# ABSNET-AUTO-REBOOT';

function dropbear_sid(u) {
	if (u.get('dropbear', 'main')) return 'main';
	let sid = null;
	u.foreach('dropbear', 'dropbear', (s) => { if (!sid) sid = s['.name']; });
	return sid;
}

function root_has_password() {
	const raw = readfile('/etc/shadow') ?? '';
	for (let line in split(raw, '\n')) {
		if (index(line, 'root:') != 0) continue;
		const parts = split(line, ':');
		const h = `${parts[1] ?? ''}`;
		return length(h) > 0 && h != '!' && h != '*' && h != '!!' && h != 'x';
	}
	return false;
}

function verify_firmware_img(p) {
	const st = stat(p);
	if (!st || st.type != 'file' || st.size < 4194304 || st.size > 67108864) {
		unlink(p);
		return { ok: false, error: 'Uploaded file is missing or not a valid firmware image size (4–64 MB).' };
	}
	const ph = popen(`/sbin/sysupgrade -T ${sh_quote(p)} 2>&1`, 'r');
	if (!ph) return { ok: false, error: 'Failed to launch sysupgrade verification.' };
	const out = trim(ph.read('all') ?? '');
	const rc = ph.close();
	if (rc != 0) {
		unlink(p);
		return { ok: false, error: length(out) ? out : 'Firmware verification failed (incompatible or corrupt image).' };
	}
	const ph_sum = popen(`sha256sum ${sh_quote(p)} 2>/dev/null`, 'r');
	const sum_raw = ph_sum ? trim(ph_sum.read('all') ?? '') : '';
	if (ph_sum) ph_sum.close();
	const m = match(sum_raw, /^([0-9a-fA-F]{64})\b/);
	return { ok: true, size: st.size, sha256: m ? lc(m[1]) : '', output: out };
}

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

function valid_ipv4(ip) {
	const m = match(`${ip ?? ''}`, /^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$/);
	if (!m) return false;
	for (let i = 1; i <= 4; i++) {
		const n = +m[i];
		if (n < 0 || n > 255) return false;
	}
	return true;
}

function valid_port(p) {
	const s = `${p ?? ''}`;
	if (!match(s, /^[0-9]{1,5}$/)) return null;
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

function prefix_to_mask_int(bits) {
	const b = +bits;
	if (b <= 0) return 0;
	if (b >= 32) return 4294967295;
	let m = 0, step = 2147483648;
	for (let i = 0; i < b; i++) {
		m += step;
		step = int(step / 2);
	}
	return m;
}

function ip4_subnet_overlap(ip_a, mask_a, ip_b, mask_b) {
	if (!valid_ipv4(ip_a) || !valid_ipv4(ip_b))
		return false;
	const ia = ip_to_int(ip_a), ib = ip_to_int(ip_b);
	const ma = valid_ipv4(mask_a) ? ip_to_int(mask_a) : prefix_to_mask_int(match(`${mask_a ?? ''}`, /^[0-9]+$/) ? +mask_a : 24);
	const mb = valid_ipv4(mask_b) ? ip_to_int(mask_b) : prefix_to_mask_int(match(`${mask_b ?? ''}`, /^[0-9]+$/) ? +mask_b : 24);
	if (ia == null || ib == null || ma == null || mb == null) return false;
	const common = ma & mb;
	if (common == 0) return false;
	return ((ia & common) == (ib & common));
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

function band_of_radio(u, dev) {
	const r = u.get_all('wireless', dev) ?? {};
	const b = lc(`${r.band ?? ''}`);
	if (b == '2g') return '2.4 GHz';
	if (b == '5g') return '5 GHz';
	if (b == '6g') return '6 GHz';
	return r.band ?? dev;
}

function read_mem() {
	const raw = readfile('/proc/meminfo') ?? '';
	let tot = 0, avail = 0, free = 0, buf = 0, cached = 0;
	for (let line in split(raw, '\n')) {
		let m;
		if ((m = match(line, /^MemTotal:[ \t]+([0-9]+)/))) tot = +m[1];
		else if ((m = match(line, /^MemAvailable:[ \t]+([0-9]+)/))) avail = +m[1];
		else if ((m = match(line, /^MemFree:[ \t]+([0-9]+)/))) free = +m[1];
		else if ((m = match(line, /^Buffers:[ \t]+([0-9]+)/))) buf = +m[1];
		else if ((m = match(line, /^Cached:[ \t]+([0-9]+)/))) cached = +m[1];
	}
	if (!avail) avail = free + buf + cached;
	const used = tot > avail ? (tot - avail) : 0;
	return {
		total_mb: int(tot / 1024),
		used_mb: int(used / 1024),
		avail_mb: int(avail / 1024),
		pct: tot > 0 ? int((used * 100) / tot) : 0
	};
}

function read_uptime() {
	const raw = trim(readfile('/proc/uptime') ?? '0');
	const m = match(raw, /^([0-9]+)/);
	return m ? +m[1] : 0;
}

function read_load() {
	const raw = trim(readfile('/proc/loadavg') ?? '0 0 0');
	const p = split(raw, /[ \t]+/);
	return p[0] ?? '0.00';
}

function read_overlay_df() {
	const ph = popen('df -k /overlay 2>/dev/null | tail -n 1', 'r');
	if (!ph) return { size_kb: 0, used_kb: 0, avail_kb: 0, pct: 0 };
	const line = trim(ph.read('all') ?? '');
	ph.close();
	const p = split(line, /[ \t]+/);
	if (length(p) < 5) return { size_kb: 0, used_kb: 0, avail_kb: 0, pct: 0 };
	const pct_m = match(p[4], /^([0-9]+)/);
	return {
		size_kb: +p[1] || 0,
		used_kb: +p[2] || 0,
		avail_kb: +p[3] || 0,
		pct: pct_m ? +pct_m[1] : 0
	};
}

function read_kernel() {
	const ph = popen('uname -r 2>/dev/null', 'r');
	if (!ph) return '';
	const k = trim(ph.read('all') ?? '');
	ph.close();
	return k;
}

function read_release() {
	const raw = readfile('/etc/openwrt_release') ?? '';
	let rev = '', target = '', arch = '';
	for (let line in split(raw, '\n')) {
		let m;
		if ((m = match(line, /^DISTRIB_REVISION='([^']*)'/))) rev = m[1];
		else if ((m = match(line, /^DISTRIB_TARGET='([^']*)'/))) target = m[1];
		else if ((m = match(line, /^DISTRIB_ARCH='([^']*)'/))) arch = m[1];
	}
	return { rev: rev || 'ABSNet', target: target || 'en7528', arch: arch || 'mipsel_24kc' };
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

function read_ifstats() {
	const out = [];
	const labels = {
		pon0: 'PON (Fibre)',
		'br-lan': 'LAN Bridge',
		lan1: 'LAN 1',
		lan2: 'LAN 2',
		lan3: 'LAN 3',
		lan4: 'LAN 4'
	};
	for (let dev in [ 'pon0', 'br-lan', 'lan1', 'lan2', 'lan3', 'lan4' ]) {
		const base = `/sys/class/net/${dev}`;
		const state = trim(readfile(`${base}/operstate`) ?? '');
		if (!length(state)) continue;
		const st = `${base}/statistics`;
		push(out, {
			dev,
			label: labels[dev] ?? dev,
			state,
			mac: uc(trim(readfile(`${base}/address`) ?? '')),
			rx_bytes: +(trim(readfile(`${st}/rx_bytes`) ?? '0')) || 0,
			tx_bytes: +(trim(readfile(`${st}/tx_bytes`) ?? '0')) || 0,
			rx_packets: +(trim(readfile(`${st}/rx_packets`) ?? '0')) || 0,
			tx_packets: +(trim(readfile(`${st}/tx_packets`) ?? '0')) || 0,
			rx_errors: +(trim(readfile(`${st}/rx_errors`) ?? '0')) || 0,
			tx_errors: +(trim(readfile(`${st}/tx_errors`) ?? '0')) || 0
		});
	}
	return out;
}

function read_leases() {
	const raw = readfile('/tmp/dhcp.leases') ?? '';
	const out = [];
	for (let line in split(raw, '\n')) {
		const p = split(trim(line), /[ \t]+/);
		if (length(p) >= 4)
			push(out, { mac: lc(p[1]), ip: p[2], hostname: (p[3] == '*' ? '' : p[3]) });
	}
	return out;
}

function read_wifi_macs() {
	const macs = {};
	const ph = popen('for d in /sys/class/net/phy*-ap* /sys/class/net/wlan*; do [ -d "$d" ] && iw dev "$(basename "$d")" station dump 2>/dev/null; done', 'r');
	if (!ph) return macs;
	let cur = null;
	for (let line = ph.read('line'); length(line); line = ph.read('line')) {
		let m;
		if ((m = match(line, /^Station[ \t]+([0-9a-fA-F:]{17})/))) {
			cur = lc(m[1]);
			macs[cur] = { signal: null };
		} else if (cur && (m = match(line, /signal:[ \t]*(-?[0-9]+)/))) {
			macs[cur].signal = +m[1];
		}
	}
	ph.close();
	return macs;
}

function mac_key(mac) {
	return 'm_' + replace(lc(`${mac}`), /:/g, '');
}

function read_dev_names() {
	const u = cursor(); u.load('cortex');
	const s = u.get_all('cortex', 'devnames') ?? {};
	const out = {};
	for (let k in keys(s)) {
		if (match(k, /^m_[0-9a-f]{12}$/)) {
			const h = substr(k, 2);
			const mac = uc(`${substr(h, 0, 2)}:${substr(h, 2, 2)}:${substr(h, 4, 2)}:${substr(h, 6, 2)}:${substr(h, 8, 2)}:${substr(h, 10, 2)}`);
			out[mac] = `${s[k]}`;
		}
	}
	return out;
}

function read_auto_reboot() {
	const raw = readfile(CRON_FILE) ?? '';
	for (let line in split(raw, '\n')) {
		if (index(line, CRON_TAG) >= 0) {
			const m = match(trim(line), /^([0-9]{1,2})[ \t]+([0-9]{1,2})[ \t]+\*[ \t]+\*[ \t]+(\*|[0-6])[ \t]+\/sbin\/reboot/);
			if (m) {
				return {
					enabled: true,
					min: `${+m[1]}`,
					hour: `${+m[2]}`,
					freq: m[3] == '*' ? 'daily' : 'weekly',
					dow: m[3] == '*' ? '0' : m[3]
				};
			}
		}
	}
	return { enabled: false, min: '0', hour: '4', freq: 'daily', dow: '0' };
}

function read_sqm_cfg() {
	const available = !!access('/etc/config/sqm');
	let qsid = 'eth1', q = {};
	if (available) {
		const us = cursor(); us.load('sqm');
		us.foreach('sqm', 'queue', (s) => { qsid = s['.name']; q = s; });
	}
	let auto_iface = '';
	const ub = connect();
	if (ub) {
		const dump = ub.call('network.interface', 'dump') ?? {};
		for (let i in (dump.interface ?? [])) {
			if (i.interface == 'wan' && i.up && (i.l3_device || i.device)) {
				auto_iface = i.l3_device ?? i.device;
				break;
			}
			if (!length(auto_iface) && (i.interface == 'wan2' || match(i.interface, /^wan2?_/) != null) && i.interface != 'wan_6' && i.proto != 'dhcpv6' && i.up && (i.l3_device || i.device))
				auto_iface = i.l3_device ?? i.device;
		}
		ub.disconnect();
	}
	return {
		available,
		sid: qsid,
		enabled: q.enabled == '1',
		interface: `${q.interface ?? ''}`,
		auto_iface: auto_iface || 'pon0',
		down_mbps: int((+(q.download ?? 0) || 0) / 1000),
		up_mbps: int((+(q.upload ?? 0) || 0) / 1000),
		qdisc: `${q.qdisc ?? 'cake'}`
	};
}

function read_nas_status(lan_cfg) {
	if (!access('/usr/sbin/cortex-nas')) {
		return {
			installed: false,
			enabled: false,
			running: false,
			access: 'password',
			username: 'nas',
			password: '',
			readonly: false,
			hostname: '',
			address: lan_cfg?.ipaddr ?? '',
			disks: []
		};
	}
	const ph = popen('/usr/sbin/cortex-nas status 2>/dev/null', 'r');
	const raw = ph ? (ph.read('all') ?? '') : '';
	if (ph) ph.close();
	let st = null;
	try { st = json(raw); } catch (e) { st = null; }
	const cfg = (st && type(st.settings) == 'object') ? st.settings : {};
	return {
		installed: true,
		enabled: !!cfg.enabled,
		running: !!(st && st.running),
		access: `${cfg.access ?? 'password'}`,
		username: `${cfg.username ?? 'nas'}`,
		password: `${cfg.password ?? ''}`,
		readonly: !!cfg.readonly,
		hostname: trim(readfile('/proc/sys/kernel/hostname') ?? ''),
		address: lan_cfg?.ipaddr ?? '',
		disks: (st && type(st.disks) == 'array') ? st.disks : []
	};
}

function read_local_time() {
	const ph = popen('date "+%Y-%m-%d %H:%M:%S %Z" 2>/dev/null', 'r');
	if (!ph) return '';
	const t = trim(ph.read('all') ?? '');
	ph.close();
	return t;
}

function read_clients(acc, dnames) {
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
		const nick = dnames ? (dnames[mu] ?? '') : '';
		const orig = (l && length(l.hostname)) ? l.hostname : (ip != '-' ? ip : mu);
		const blocked = (acc?.mode == 'whitelist') ? !wset[mu] : !!bset[mu];
		push(out, {
			hostname: length(nick) ? nick : orig,
			orig_hostname: orig,
			nickname: nick,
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

function is_bridge_proto(p) {
	return p == 'none';
}

function port_of_wan_cfg(un, name, live_obj) {
	const s = (un && name) ? (un.get_all('network', name) ?? {}) : {};
	const candidates = [ `${s.absnet_pon_dev ?? ''}`, `${s.device ?? ''}`, `${live_obj?.device ?? ''}`, `${live_obj?.l3_device ?? ''}` ];
	for (let raw in candidates) {
		const m = match(raw, /^(pon0|lan[1-4])(\.|$)/);
		if (m) return m[1];
		const bm = match(raw, /^br-(wan.*)$/);
		if (bm && un) {
			const br = un.get_all('network', `br_${bm[1]}`) ?? {};
			for (let mp in as_list(br.ports)) {
				const pm = match(`${mp}`, /^(pon0|lan[1-4])(\.|$)/);
				if (pm) return pm[1];
			}
		}
	}
	if (name == 'usb') return 'usb';
	if (name == 'wan2' || match(name, /^wan2_/)) return 'lan1';
	if (name == 'wan' || match(name, /^wan_/)) return 'pon0';
	return '';
}

function read_multiwan_cfg(un, live_info) {
	const enabled = !!access('/etc/config/cortex-multiwan');
	const out = { installed: enabled, mode: 'failover', steering: false, active: null, wans: [] };
	if (!enabled) return out;
	const um = cursor(); um.load('cortex-multiwan');
	const main = um.get_all('cortex-multiwan', 'main') ?? {};
	out.mode = `${main.mode ?? 'failover'}`;
	let st = null;
	try { st = json(readfile('/tmp/cortex-multiwan/status.json') ?? ''); } catch (e) { st = null; }
	const st_live = {};
	if (type(st) == 'object') {
		out.steering = !!st.steering;
		out.active = st.active ?? null;
		for (let w in (st.wans ?? [])) st_live[w.name] = w;
	}
	const list = [];
	um.foreach('cortex-multiwan', 'wan', (s) => {
		const nm = s['.name'];
		if (!nm || !un.get('network', nm)) return;
		const lv = live_info?.live?.[nm] ?? {};
		const sl = st_live[nm] ?? {};
		push(list, {
			name: nm,
			port: port_of_wan_cfg(un, nm, null),
			priority: +(s.priority ?? 99) || 99,
			weight: +(s.weight ?? 50) || 50,
			enabled: s.enabled != '0',
			up: !!(sl.up ?? lv.up),
			healthy: sl.healthy ?? (lv.up ? true : false),
			rtt: sl.rtt ?? null,
			share: sl.share ?? 0
		});
	});
	sort(list, (a, b) => a.priority - b.priority);
	out.wans = list;
	return out;
}

function read_ifaces_live(opt, un) {
	const live = {};
	const onu_st = opt.onu_state ?? 'O1';
	const onu_o5 = (onu_st == 'O5');
	const lan_cfg = un ? (un.get_all('network', 'lan') ?? {}) : {};
	const lan_ip = `${lan_cfg.ipaddr ?? '192.168.1.254'}`;
	const lan_mask = `${lan_cfg.netmask ?? '255.255.255.0'}`;
	let mw_st = null;
	try { mw_st = json(readfile('/tmp/cortex-multiwan/status.json') ?? ''); } catch (e) { mw_st = null; }
	const mw_active = (type(mw_st) == 'object' && mw_st.steering && mw_st.active) ? `${mw_st.active}` : '';

	let wan_up = false, wan_ip = null, wan_proto = '', wan_iface = '', wan_gw = '', wan_dns = [], wan_port = '';
	const candidates = [];
	const ub = connect();
	if (ub) {
		const dump = ub.call('network.interface', 'dump') ?? {};
		for (let i in (dump.interface ?? [])) {
			const nm = `${i.interface ?? ''}`;
			const a4 = i['ipv4-address'] ?? [];
			const routes = i.route ?? [];
			let gw = '';
			for (let r in routes) {
				if (r.target == '0.0.0.0' && r.nexthop) { gw = r.nexthop; break; }
			}
			const port = port_of_wan_cfg(un, nm, i);
			const is_pon = (port == 'pon0');
			const is_lan_eth = (match(port, /^lan[1-4]$/) != null);
			const lan_carrier = is_lan_eth ? (trim(readfile(`/sys/class/net/${port}/carrier`) ?? '0') == '1') : true;
			const ipr = trim(`${i.proto ?? ''}`);
			const svc = uc(trim(`${un ? (un.get('network', nm, 'absnet_service') ?? 'INTERNET') : 'INTERNET'}`));
			const is_internet = (index(svc, 'INTERNET') >= 0) || (nm == 'usb');
			const conflict = (length(a4) > 0 && ip4_subnet_overlap(a4[0].address, `${a4[0].mask ?? '24'}`, lan_ip, lan_mask))
				|| (length(gw) > 0 && ip4_subnet_overlap(gw, '255.255.255.0', lan_ip, lan_mask));
			const real_up = !is_bridge_proto(ipr) && (ipr != 'dhcpv6') && !!i.up && length(a4) > 0 && (is_pon ? onu_o5 : lan_carrier);
			const info = {
				up: real_up,
				iface: nm,
				port,
				proto: i.proto ?? '',
				ip: length(a4) > 0 ? a4[0].address : null,
				gw,
				dns: i['dns-server'] ?? [],
				metric: +(i.metric ?? 0) || 0,
				is_internet,
				subnet_conflict: conflict,
				uptime: real_up ? (i.uptime ?? 0) : 0,
				onu_state: is_pon ? onu_st : null
			};
			live[nm] = info;
			if (nm != 'loopback' && nm != 'lan' && nm != 'wan6' && nm != 'wan_6' && ipr != 'dhcpv6' && !match(nm, /^tailscale/) && real_up) {
				push(candidates, info);
			}
		}
		ub.disconnect();
	}
	if (length(candidates)) {
		sort(candidates, (a, b) => {
			const am = (length(mw_active) && a.iface == mw_active) ? 0 : 1;
			const bm = (length(mw_active) && b.iface == mw_active) ? 0 : 1;
			if (am != bm) return am - bm;
			const ac = a.subnet_conflict ? 1 : 0, bc = b.subnet_conflict ? 1 : 0;
			if (ac != bc) return ac - bc;
			const ai = (a.is_internet && length(a.gw)) ? 0 : (a.is_internet ? 1 : 2);
			const bi = (b.is_internet && length(b.gw)) ? 0 : (b.is_internet ? 1 : 2);
			if (ai != bi) return ai - bi;
			return a.metric - b.metric;
		});
		const best = candidates[0];
		wan_up = true;
		wan_ip = best.ip;
		wan_proto = best.proto;
		wan_iface = best.iface;
		wan_port = best.port;
		wan_gw = best.gw;
		wan_dns = best.dns;
	}
	return { live, wan_up, wan_ip, wan_proto, wan_iface, wan_port, wan_gw, wan_dns };
}

function read_wan_rows(un, live_info, opt) {
	const onu_st = opt.onu_state ?? 'O1';
	const onu_o5 = (onu_st == 'O5');
	const lan_cfg = un.get_all('network', 'lan') ?? {};
	const lan_ip = `${lan_cfg.ipaddr ?? '192.168.1.254'}`;
	const lan_mask = `${lan_cfg.netmask ?? '255.255.255.0'}`;
	const mwan_prio = {};
	if (access('/etc/config/cortex-multiwan')) {
		const um = cursor(); um.load('cortex-multiwan');
		um.foreach('cortex-multiwan', 'wan', (m) => {
			mwan_prio[m['.name']] = +(m.priority ?? 99) || 99;
		});
	}
	const rows = [];
	un.foreach('network', 'interface', (s) => {
		const name = s['.name'];
		if (!name || name == 'lan' || name == 'loopback' || name == 'wan6' || name == 'wan_6' || !s.proto || s.proto == 'dhcpv6')
			return;
		const dev = `${s.absnet_pon_dev ?? s.device ?? ''}`;
		const dm = match(dev, /^(pon0|lan[1-4])(\.([0-9]+))?$/);
		if (!dm) return;
		const port = dm[1];
		const is_pon = (port == 'pon0');
		const port_up = is_pon ? onu_o5 : (trim(readfile(`/sys/class/net/${port}/carrier`) ?? '0') == '1');
		const lv = live_info.live[name] ?? { up: false, ip: null, gw: '', dns: [], uptime: 0, subnet_conflict: false };
		const dns_cfg = as_list(s.dns);
		const mode = `${s.proto ?? 'dhcp'}`;
		const bports = as_list(s.absnet_bridge_ports);
		const bwifi = as_list(s.absnet_bridge_wifi);
		const bnames = [];
		for (let p in bports) push(bnames, 'LAN ' + substr(p, 3));
		for (let w in bwifi) push(bnames, w == 'default_radio1' ? '5 GHz' : (w == 'default_radio0' ? '2.4 GHz' : w));
		const real_up = !!lv.up && port_up && mode != 'none';
		const static_conflict = (mode == 'static') && (ip4_subnet_overlap(s.ipaddr, s.netmask ?? '255.255.255.0', lan_ip, lan_mask) || ip4_subnet_overlap(s.gateway, s.netmask ?? '255.255.255.0', lan_ip, lan_mask));
		const subnet_conflict = !!lv.subnet_conflict || static_conflict;
		const btag = length(bnames) ? ` · Bridge: ${join(', ', bnames)}` : '';
		const reason = subnet_conflict ? `Subnet Conflict with LAN (${lan_ip})`
			: (real_up ? ''
			: (mode == 'none' ? (is_pon && !onu_o5 ? `ONU ${onu_st} · Bridge${btag}` : `Bridge Mode${btag}`)
			: (is_pon && !onu_o5 ? `ONU ${onu_st} · Waiting for OLT`
			: (!is_pon && !port_up ? 'Cable Disconnected' : 'Disconnected'))));
		const svc = `${s.absnet_service ?? 'INTERNET'}`;
		push(rows, {
			iface: name,
			port,
			label: is_pon ? `PON (${dev})` : `LAN ${substr(port, 3)} (${dev})`,
			device: dev,
			vlan: dm[3] ?? '',
			service_type: index(ALLOWED_SERVICES, svc) >= 0 ? svc : 'INTERNET',
			pbit: `${s.absnet_pbit ?? ''}`,
			mtu: `${s.mtu ?? ''}`,
			nat: s.absnet_nat != '0' && mode != 'none',
			ip_mode: s.ipv6 == '1' ? 'dual' : 'ipv4',
			mode,
			metric: `${s.metric ?? '0'}`,
			priority: mwan_prio[name] ?? 99,
			subnet_conflict,
			bridge_ports: bports,
			bridge_wifi: bwifi,
			username: `${s.username ?? ''}`,
			password: `${s.password ?? ''}`,
			service: `${s.service ?? ''}`,
			ip: lv.ip || `${s.ipaddr ?? ''}`,
			ipaddr: `${s.ipaddr ?? ''}`,
			netmask: `${s.netmask ?? '255.255.255.0'}`,
			gateway: lv.gw || `${s.gateway ?? ''}`,
			dns: length(lv.dns) ? lv.dns : dns_cfg,
			dns1: dns_cfg[0] ?? '',
			dns2: dns_cfg[1] ?? '',
			uptime: real_up ? (lv.uptime ?? 0) : 0,
			up: real_up,
			onu_state: is_pon ? onu_st : null,
			reason
		});
	});
	return rows;
}

const LAN_PORTS = [ 'lan1', 'lan2', 'lan3', 'lan4' ];

function read_sys_mac(path) {
	const raw = lc(trim(readfile(path) ?? ''));
	return match(raw, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/) ? raw : '';
}

// Each WAN bridge needs a MAC distinct from br-lan (and from every other bridge)
// so a bridge sharing lan1-4 never inherits eth0's MAC and flaps upstream switches.
function pick_bridge_mac(up_dev, used_macs) {
	const pon_mac = read_sys_mac('/sys/class/net/pon0/address');
	if (substr(`${up_dev ?? ''}`, 0, 4) == 'pon0' && pon_mac && !used_macs[pon_mac]) {
		used_macs[pon_mac] = true;
		return pon_mac;
	}
	const base = pon_mac || read_sys_mac('/sys/class/net/eth0/address') || 'ac:37:28:99:91:00';
	const octs = map(split(base, ':'), (x) => hex(x) ?? 0);
	octs[0] = (octs[0] | 0x02) & 0xfe;
	for (let step = 1; step <= 250; step++) {
		const last = (octs[5] + step) & 0xff;
		const cand = sprintf('%02x:%02x:%02x:%02x:%02x:%02x', octs[0], octs[1], octs[2], octs[3], octs[4], last);
		if (!used_macs[cand]) {
			used_macs[cand] = true;
			return cand;
		}
	}
	return 'ae:37:28:99:91:fe';
}

function valid_wan_iface(iface) {
	return iface == 'wan' || iface == 'wan2' || match(iface, /^wan2?_[a-z0-9_]{1,12}$/) != null;
}

function pick_wan_iface(un, port, service_type, vlan, mode) {
	const free = (id) => valid_wan_iface(id) && !un.get('network', id);
	if (port == 'lan1') {
		if (free('wan2')) return 'wan2';
		for (let i = 2; i <= 20; i++)
			if (free(`wan2_${i}`)) return `wan2_${i}`;
	}
	if (mode == 'none') {
		if (free('wan_br')) return 'wan_br';
		for (let i = 2; i <= 30; i++)
			if (free(`wan_b${i}`)) return `wan_b${i}`;
	}
	if (index(service_type, 'INTERNET') >= 0) {
		if (free('wan')) return 'wan';
		for (let i = 2; i <= 30; i++)
			if (free(`wan_${i}`)) return `wan_${i}`;
	}
	const fixed = service_type == 'TR069' ? [ 'wan_tr069', 'wan_tr' ]
		: (service_type == 'VOICE' ? [ 'wan_voice', 'wan_vo' ]
		: (service_type == 'TR069_VOICE' ? [ 'wan_mgmt', 'wan_mg' ]
		: [ length(vlan) && length(vlan) <= 4 ? `wan_v${vlan}` : 'wan_oth', 'wan_o' ]));
	if (free(fixed[0])) return fixed[0];
	for (let i = 2; i <= 20; i++)
		if (free(`${fixed[1]}${i}`)) return `${fixed[1]}${i}`;
	return '';
}

function queue_net_reload(opt) {
	const parts = [];
	if (opt?.down_iface) push(parts, `/sbin/ifdown ${sh_quote(opt.down_iface)} >/dev/null 2>&1`);
	push(parts, '/etc/init.d/network reload >/dev/null 2>&1');
	if (type(opt?.ifup_list) == 'array') {
		for (let ix in opt.ifup_list) {
			if (length(`${ix ?? ''}`))
				push(parts, `/sbin/ifup ${sh_quote(ix)} >/dev/null 2>&1`);
		}
	}
	push(parts, 'sleep 1');
	if (opt?.fw_changed || opt?.down_iface || length(opt?.ifup_list ?? []))
		push(parts, '/etc/init.d/firewall reload >/dev/null 2>&1');
	if (opt?.dns_changed)
		push(parts, '/etc/init.d/dnsmasq reload >/dev/null 2>&1');
	if (access('/etc/init.d/cortex-multiwan'))
		push(parts, '/etc/init.d/cortex-multiwan reload >/dev/null 2>&1');
	if (opt?.wifi_changed)
		push(parts, '/sbin/wifi reload >/dev/null 2>&1');
	const ph = popen(`(${join('; ', parts)}) &`, 'r');
	if (ph) ph.close();
}

function sync_multiwan_and_metrics(un, primary_iface) {
	const cands = [];
	un.foreach('network', 'interface', (s) => {
		const nm = s['.name'];
		if (!nm || nm == 'lan' || nm == 'loopback' || nm == 'wan6' || nm == 'wan_6' || !s.proto || s.proto == 'dhcpv6')
			return;
		if (is_bridge_proto(s.proto)) {
			un.delete('network', nm, 'metric');
			return;
		}
		if (valid_wan_iface(nm)) {
			const svc = uc(trim(`${s.absnet_service ?? 'INTERNET'}`));
			if (index(svc, 'INTERNET') >= 0) push(cands, nm);
		} else if (nm == 'usb') {
			push(cands, nm);
		}
	});

	const has_mw = !!access('/etc/config/cortex-multiwan');
	const old_prio = {};
	const old_cfg = {};
	let um = null;
	if (has_mw) {
		um = cursor();
		um.load('cortex-multiwan');
		if (!um.get('cortex-multiwan', 'main')) {
			um.set('cortex-multiwan', 'main', 'settings');
			um.set('cortex-multiwan', 'main', 'mode', 'failover');
		}
		um.foreach('cortex-multiwan', 'wan', (m) => {
			old_prio[m['.name']] = +(m.priority ?? 99) || 99;
			old_cfg[m['.name']] = m;
		});
	}

	const wired_count = length(filter(cands, (c) => c != 'usb'));
	sort(cands, (a, b) => {
		if (primary_iface) {
			if (a == primary_iface && b != primary_iface) return -1;
			if (b == primary_iface && a != primary_iface) return 1;
		}
		const pa = (a == 'usb' && wired_count > 0 && primary_iface != 'usb') ? 90 : (old_prio[a] ?? (a == 'wan' ? 1 : 50));
		const pb = (b == 'usb' && wired_count > 0 && primary_iface != 'usb') ? 90 : (old_prio[b] ?? (b == 'wan' ? 1 : 50));
		if (pa != pb) return pa - pb;
		return a == 'wan' ? -1 : (b == 'wan' ? 1 : (a < b ? -1 : (a > b ? 1 : 0)));
	});

	let main_idx = 0;
	for (let i = 0; i < length(cands); i++) {
		const nm = cands[i];
		const mval = (nm == 'usb' && !primary_iface && !(old_prio['usb'] != null && old_prio['usb'] < 2)) ? '20'
			: (main_idx == 0 ? '0' : `${main_idx * 10}`);
		if (nm != 'usb') main_idx++;
		un.set('network', nm, 'metric', mval);
		if (um) {
			if (!old_cfg[nm]) um.set('cortex-multiwan', nm, 'wan');
			um.set('cortex-multiwan', nm, 'priority', `${i + 1}`);
			if (!old_cfg[nm]?.weight) um.set('cortex-multiwan', nm, 'weight', '50');
		}
	}

	if (um) {
		for (let old_nm in keys(old_cfg)) {
			if (index(cands, old_nm) < 0)
				um.delete('cortex-multiwan', old_nm);
		}
		um.commit('cortex-multiwan');
	}
}

function rebuild_bridge_members(un, uw, port_ov, wifi_ov, check_lockout) {
	const uplink_ports = {};
	const bridge_wans = {};
	const bridge_list = [];

	un.foreach('network', 'interface', (s) => {
		const nm = s['.name'];
		if (!nm || nm == 'lan' || nm == 'loopback' || nm == 'wan6' || !s.proto)
			return;
		const dev = `${s.absnet_pon_dev ?? s.device ?? ''}`;
		const lm = match(dev, /^(lan[1-4])(\.([0-9]+))?$/);
		if (lm && valid_wan_iface(nm))
			uplink_ports[lm[1]] = nm;
		if (is_bridge_proto(s.proto) && valid_wan_iface(nm)) {
			let up_dev = match(dev, /^(pon0|lan[1-4])(\.[0-9]+)?$/) ? dev : '';
			if (!length(up_dev)) {
				const br_d = un.get_all('network', `br_${nm}`) ?? {};
				for (let mp in as_list(br_d.ports)) {
					if (match(mp, /^(pon0|lan[1-4])(\.[0-9]+)?$/) && index(LAN_PORTS, mp) < 0) {
						up_dev = mp;
						break;
					}
				}
			}
			if (length(up_dev)) {
				bridge_wans[nm] = up_dev;
				push(bridge_list, nm);
			}
		}
	});

	const port_target = {};
	for (let p in LAN_PORTS) {
		if (uplink_ports[p]) {
			if (port_ov && port_ov[p] != null)
				return { ok: false, error: `LAN ${substr(p, 3)} is used as WAN uplink '${uplink_ports[p]}'.` };
			continue;
		}
		let tgt = (port_ov && port_ov[p] != null) ? trim(`${port_ov[p]}`) : '';
		if (!length(tgt)) {
			tgt = 'lan';
			for (let bi in bridge_list) {
				const bp = as_list(un.get('network', bi, 'absnet_bridge_ports'));
				if (index(bp, p) >= 0) { tgt = bi; break; }
			}
		}
		if (tgt != 'lan' && !bridge_wans[tgt])
			return { ok: false, error: `Target Bridge WAN '${tgt}' was not found.` };
		port_target[p] = tgt;
	}

	const wifi_target = {};
	const wifi_ids = [];
	uw.foreach('wireless', 'wifi-iface', (w) => {
		if (w.mode != 'ap' || w.network == 'abs_guest')
			return;
		const sid = w['.name'];
		push(wifi_ids, sid);
		let tgt = (wifi_ov && wifi_ov[sid] != null) ? trim(`${wifi_ov[sid]}`) : trim(`${w.network ?? 'lan'}`);
		if (!length(tgt)) tgt = 'lan';
		if (tgt != 'lan' && !bridge_wans[tgt]) {
			if (wifi_ov && wifi_ov[sid] != null)
				return;
			tgt = 'lan';
		}
		wifi_target[sid] = tgt;
	});

	for (let sid in wifi_ids) {
		if (wifi_target[sid] == null)
			return { ok: false, error: `Target Bridge WAN '${wifi_ov[sid]}' was not found for Wi-Fi.` };
	}

	if (check_lockout) {
		let lan_ports_cnt = 0;
		for (let p in LAN_PORTS)
			if (port_target[p] == 'lan') lan_ports_cnt++;
		let lan_wifi_cnt = 0;
		for (let sid in wifi_ids) {
			if (wifi_target[sid] != 'lan') continue;
			const w = uw.get_all('wireless', sid) ?? {};
			const r = uw.get_all('wireless', w.device) ?? {};
			if (w.disabled != '1' && r.disabled != '1')
				lan_wifi_cnt++;
		}
		if (lan_ports_cnt == 0 && lan_wifi_cnt == 0)
			return { ok: false, error: 'Keep at least one LAN port or enabled Wi-Fi SSID in Router Mode so you can access the router.' };
	}

	un.foreach('network', 'device', (d) => {
		if (d.name == 'br-lan') {
			const next = [];
			for (let ep in as_list(d.ports)) {
				if (index(LAN_PORTS, ep) < 0 && !uplink_ports[ep] && index(next, ep) < 0)
					push(next, ep);
			}
			for (let p in LAN_PORTS) {
				if (port_target[p] == 'lan' && index(next, p) < 0)
					push(next, p);
			}
			un.set('network', d['.name'], 'ports', next);
			return;
		}
		const bm = match(d['.name'] ?? '', /^br_(wan.*)$/);
		if (bm && !bridge_wans[bm[1]])
			un.delete('network', d['.name']);
	});

	const used_macs = {};
	for (let sp in [ '/sys/class/net/br-lan/address', '/sys/class/net/eth0/address' ]) {
		const sm = read_sys_mac(sp);
		if (sm) used_macs[sm] = true;
	}
	un.foreach('network', 'device', (d) => {
		const dn = d['.name'] ?? '';
		if (dn != 'dev_lan1' && !match(dn, /^br_wan/) && valid_mac(d.macaddr))
			used_macs[lc(norm_mac(d.macaddr))] = true;
	});
	if (!length(used_macs)) used_macs['ac:37:28:99:91:00'] = true;

	// Give Ethernet WAN ports (e.g. lan1) their own MAC distinct from br-lan/eth0
	// so router LAN and Ethernet WAN never share an L2 address on switches/upstreams.
	for (let p in keys(uplink_ports)) {
		const dsec = `dev_${p}`;
		const cur = un.get_all('network', dsec) ?? {};
		const cur_mac = valid_mac(cur.macaddr) ? lc(norm_mac(cur.macaddr)) : '';
		const wan_mac = (cur_mac && !used_macs[cur_mac]) ? cur_mac : pick_bridge_mac(p, used_macs);
		used_macs[wan_mac] = true;
		un.set('network', dsec, 'device');
		un.set('network', dsec, 'name', p);
		un.set('network', dsec, 'macaddr', wan_mac);
	}
	for (let p in LAN_PORTS) {
		if (!uplink_ports[p]) {
			const dsec = `dev_${p}`;
			if (un.get('network', dsec))
				un.delete('network', dsec);
		}
	}

	const bridge_by_dev = {};
	for (let bi in bridge_list) {
		const bp = [];
		for (let p in LAN_PORTS)
			if (port_target[p] == bi) push(bp, p);
		const bw = [];
		for (let sid in wifi_ids)
			if (wifi_target[sid] == bi) push(bw, sid);
		if (length(bp)) un.set('network', bi, 'absnet_bridge_ports', bp);
		else un.delete('network', bi, 'absnet_bridge_ports');
		if (length(bw)) un.set('network', bi, 'absnet_bridge_wifi', bw);
		else un.delete('network', bi, 'absnet_bridge_wifi');

		const br_sec = `br_${bi}`;
		const br_name = `br-${bi}`;
		const members = [ bridge_wans[bi] ];
		for (let p in bp) push(members, p);
		un.set('network', br_sec, 'device');
		un.set('network', br_sec, 'name', br_name);
		un.set('network', br_sec, 'type', 'bridge');
		un.set('network', br_sec, 'macaddr', pick_bridge_mac(bridge_wans[bi], used_macs));
		un.set('network', br_sec, 'stp', '0');
		un.set('network', br_sec, 'igmp_snooping', '0');
		un.set('network', br_sec, 'bridge_empty', '1');
		un.set('network', br_sec, 'ipv6', '0');
		un.set('network', br_sec, 'ports', members);
		un.set('network', bi, 'device', br_name);
		bridge_by_dev[bridge_wans[bi]] = br_name;
	}

	// If a routed WAN and a Bridge WAN share the same physical/VLAN uplink (e.g. pon0.4002),
	// bind the routed WAN directly to the bridge netdev so both run simultaneously without L2 master conflicts.
	un.foreach('network', 'interface', (s) => {
		const nm = s['.name'];
		if (!nm || nm == 'lan' || nm == 'loopback' || nm == 'wan6' || !s.proto || is_bridge_proto(s.proto) || !valid_wan_iface(nm))
			return;
		const up_dev = `${s.absnet_pon_dev ?? s.device ?? ''}`;
		if (!length(up_dev)) return;
		const tgt_dev = bridge_by_dev[up_dev] ?? up_dev;
		if (s.device != tgt_dev)
			un.set('network', nm, 'device', tgt_dev);
	});

	let wifi_changed = false;
	for (let sid in wifi_ids) {
		const w = uw.get_all('wireless', sid) ?? {};
		const cur = `${w.network ?? 'lan'}`;
		if (cur != wifi_target[sid]) {
			uw.set('wireless', sid, 'network', wifi_target[sid]);
			wifi_changed = true;
		}
	}
	return { ok: true, wifi_changed, bridge_list };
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

function get_lan_cfg(un, ud) {
	const lan = un.get_all('network', 'lan') ?? {};
	let bridge_ports = [];
	un.foreach('network', 'device', (d) => {
		if (d.name == 'br-lan')
			bridge_ports = as_list(d.ports);
	});
	const dl = ud.get_all('dhcp', 'lan') ?? {};
	const dm = ud.get_all('dhcp', '@dnsmasq[0]') ?? {};
	const dns_list = as_list(lan.dns);
	return {
		ipaddr: `${lan.ipaddr ?? '192.168.1.254'}`,
		netmask: `${lan.netmask ?? '255.255.255.0'}`,
		bridge_ports,
		dhcp_enabled: dl.ignore != '1',
		start: `${dl.start ?? '100'}`,
		limit: `${dl.limit ?? '150'}`,
		leasetime: `${dl.leasetime ?? '12h'}`,
		dns1: dns_list[0] ?? '',
		dns2: dns_list[1] ?? '',
		doh_enabled: length(as_list(dm.doh_server)) > 0 || dm.noresolv == '1'
	};
}

const methods = {
	get_all: {
		call: function() {
			const us = cursor(); us.load('system');
			const un = cursor(); un.load('network');
			const uw = cursor(); uw.load('wireless');
			const ud = cursor(); ud.load('dhcp');
			const uf = cursor(); uf.load('firewall');
			const udb = cursor(); udb.load('dropbear');
			const ucw = cursor(); ucw.load('g2425g-cwmp');
			const uup = cursor(); uup.load('upnpd');
			const udd = cursor(); udd.load('ddns');
			const uvc = cursor(); uvc.load('g2425g-voice');

			const hostname = us.get('system', '@system[0]', 'hostname') ?? 'ABSNet-G2425G';
			const model = trim(readfile('/tmp/sysinfo/model') ?? 'Nokia G-2425G');
			const board_name = trim(readfile('/tmp/sysinfo/board_name') ?? 'nokia,g-2425g');
			const rel = read_release();
			const optical = read_optical();
			const wan_info = read_ifaces_live(optical, un);
			const wan_rows = read_wan_rows(un, wan_info, optical);
			const multiwan = read_multiwan_cfg(un, wan_info);
			const mem = read_mem();

			const ports = [];
			for (let p in [ 'lan1', 'lan2', 'lan3', 'lan4' ]) {
				const car = trim(readfile(`/sys/class/net/${p}/carrier`) ?? '0');
				const spd = trim(readfile(`/sys/class/net/${p}/speed`) ?? '');
				push(ports, {
					name: p,
					label: 'LAN ' + substr(p, 3),
					up: car == '1',
					speed: (car == '1' && match(spd, /^[0-9]+$/)) ? `${spd} Mbps` : '',
					mac: uc(trim(readfile(`/sys/class/net/${p}/address`) ?? ''))
				});
			}

			const radios = [];
			uw.foreach('wireless', 'wifi-device', (r) => {
				const rn = r['.name'];
				const band = band_of_radio(uw, rn);
				push(radios, { device: rn, band, is5: match(band, /5/) != null, country: `${r.country ?? 'IN'}` });
			});

			const wifi = [];
			uw.foreach('wireless', 'wifi-iface', (s) => {
				if (s.mode != 'ap' || s.network == 'abs_guest') return;
				const sid = s['.name'];
				const rdev = uw.get_all('wireless', s.device) ?? {};
				const band = band_of_radio(uw, s.device);
				const is5 = match(band, /5/) != null;
				push(wifi, {
					sid,
					device: s.device ?? '',
					band,
					is5,
					primary: index(PRIMARY_APS, sid) >= 0,
					network: `${s.network ?? 'lan'}`,
					ssid: `${s.ssid ?? ''}`,
					key: `${s.key ?? ''}`,
					encryption: `${s.encryption ?? 'sae-mixed'}`,
					hidden: s.hidden == '1',
					isolate: s.isolate == '1',
					wmm: s.wmm != '0',
					maxassoc: `${s.maxassoc ?? ''}`,
					enabled: (s.disabled != '1' && rdev.disabled != '1'),
					channel: `${rdev.channel ?? 'auto'}`,
					htmode: `${rdev.htmode ?? (is5 ? 'VHT80' : 'HT20')}`,
					txpower: `${rdev.txpower ?? ''}`,
					country: `${rdev.country ?? 'IN'}`
				});
			});

			const rules = [];
			let dmz_enabled = false, dmz_ip = '';
			uf.foreach('firewall', 'redirect', (s) => {
				if (s.absnet_dmz == '1') {
					dmz_enabled = s.enabled != '0';
					dmz_ip = `${s.dest_ip ?? ''}`;
					return;
				}
				if (s.src != 'wan' || (s.target ?? 'DNAT') != 'DNAT') return;
				push(rules, {
					sid: s['.name'],
					name: `${s.name ?? 'Port Forward'}`,
					proto: `${s.proto ?? 'tcp udp'}`,
					src_dport: `${s.src_dport ?? ''}`,
					dest_ip: `${s.dest_ip ?? ''}`,
					dest_port: `${s.dest_port ?? s.src_dport ?? ''}`,
					enabled: s.enabled != '0'
				});
			});

			const fw_def = uf.get_all('firewall', '@defaults[0]') ?? {};
			let allow_ping = false;
			uf.foreach('firewall', 'rule', (r) => {
				if (r.name == 'Allow-Ping' && r.src == 'wan')
					allow_ping = (r.target == 'ACCEPT' && r.enabled != '0');
			});

			const acc = read_access();
			const dnames = read_dev_names();
			const clients = read_clients(acc, dnames);
			const dhcp_hosts = [];
			ud.foreach('dhcp', 'host', (h) => {
				if (h.mac && h.ip) {
					push(dhcp_hosts, {
						sid: h['.name'],
						name: `${h.name ?? ''}`,
						mac: uc(`${type(h.mac) == 'array' ? h.mac[0] : h.mac}`),
						ip: `${h.ip}`
					});
				}
			});
			const uuh = cursor(); uuh.load('uhttpd');
			const fw_w4 = uf.get_all('firewall', 'cortex_wan_web4');
			const fw_w6 = uf.get_all('firewall', 'cortex_wan_web6');
			const wan_web_v4 = !!(fw_w4 && fw_w4.enabled != '0');
			const wan_web_v6 = !!(fw_w6 && fw_w6.enabled != '0');
			const wan_web_open = wan_web_v4 || wan_web_v6;
			const remote_web_blocked = !wan_web_open && (uuh.get('uhttpd', 'main', 'rfc1918_filter') != '0');
			const ug = cursor();
			const has_gpon_cfg = !!access('/etc/config/g2425g-gpon');
			if (has_gpon_cfg) ug.load('g2425g-gpon');
			const gid = has_gpon_cfg ? (ug.get_all('g2425g-gpon', 'identity') ?? {}) : {};
			const sys_s = us.get_all('system', '@system[0]') ?? {};
			const ntp_s = us.get_all('system', 'ntp') ?? {};
			const ph_cw = popen('pidof easycwmpd >/dev/null 2>&1', 'r');
			const tr_running = ph_cw ? (ph_cw.close() == 0) : false;
			const primary_wan = filter(wan_rows, (r) => r.iface == (wan_info.wan_iface || 'wan'))[0]
				?? filter(wan_rows, (r) => r.mode != 'none' && index(r.service_type ?? '', 'INTERNET') >= 0)[0]
				?? wan_rows[0];
			const wan_reason = wan_info.wan_up ? ''
				: (primary_wan ? (primary_wan.reason || 'Disconnected') : 'No WAN configured');
			const pon_row = filter(wan_rows, (r) => r.port == 'pon0' && r.mode != 'none')[0];
			const eth_row = filter(wan_rows, (r) => r.port != 'pon0' && r.mode != 'none')[0];

			const lan_cfg = get_lan_cfg(un, ud);
			const db_sid = dropbear_sid(udb);
			const db = (db_sid ? udb.get_all('dropbear', db_sid) : null) ?? {};
			const cw_main = ucw.get_all('g2425g-cwmp', 'main') ?? {};
			const cw_acs = ucw.get_all('g2425g-cwmp', 'acs') ?? {};
			const cw_cr = ucw.get_all('g2425g-cwmp', 'connreq') ?? {};
			const up_cfg = uup.get_all('upnpd', 'config') ?? {};
			const dd_cfg = udd.get_all('ddns', 'myddns_ipv4') ?? {};
			const vc_main = uvc.get_all('g2425g-voice', 'main') ?? {};
			const vc_line = uvc.get_all('g2425g-voice', 'line0') ?? {};
			const vc_sip = uvc.get_all('g2425g-voice', 'sip0') ?? {};

			return {
				ok: true,
				system: {
					hostname,
					model,
					board_name,
					revision: rel.rev,
					target: rel.target,
					arch: rel.arch,
					kernel: read_kernel(),
					uptime: read_uptime(),
					load: read_load(),
					mem_pct: mem.pct,
					mem_used_mb: mem.used_mb,
					mem_avail_mb: mem.avail_mb,
					mem_total_mb: mem.total_mb,
					overlay: read_overlay_df()
				},
				optical,
				ifstats: read_ifstats(),
				wan_status: {
					up: wan_info.wan_up,
					ip: wan_info.wan_ip,
					gw: wan_info.wan_gw,
					dns: wan_info.wan_dns,
					proto: wan_info.wan_proto,
					iface: wan_info.wan_iface,
					port: wan_info.wan_port,
					reason: wan_reason,
					pon: (pon_row ? wan_info.live[pon_row.iface] : null) ?? wan_info.live['wan'] ?? { up: false, ip: null, onu_state: optical.onu_state },
					eth: (eth_row ? wan_info.live[eth_row.iface] : null) ?? wan_info.live['wan2'] ?? { up: false, ip: null }
				},
				wan_rows,
				multiwan,
				lan: lan_cfg,
				dhcp_hosts,
				device_names: dnames,
				time: {
					zonename: `${sys_s.zonename ?? 'UTC'}`,
					timezone: `${sys_s.timezone ?? 'GMT0'}`,
					ntp_enabled: ntp_s.enabled != '0',
					ntp_servers: as_list(ntp_s.server),
					local_time: read_local_time()
				},
				cron_reboot: read_auto_reboot(),
				root_has_password: root_has_password(),
				wan_web: { ipv4: wan_web_v4, ipv6: wan_web_v6 },
				gpon_id: {
					available: has_gpon_cfg,
					serial: `${gid.serial ?? ''}`,
					hwver: `${gid.hw_version ?? ''}`,
					oui: `${gid.oui ?? ''}`,
					loid: `${gid.loid ?? ''}`,
					ploam_set: length(`${gid.ploam_password ?? ''}`) > 0,
					loidpw_set: length(`${gid.loid_password ?? ''}`) > 0
				},
				remote_web_blocked,
				ports,
				radios,
				wifi,
				portfwds: rules,
				access: acc,
				security: {
					dmz: { enabled: dmz_enabled, ipaddr: dmz_ip },
					firewall: {
						syn_flood: fw_def.syn_flood != '0',
						allow_ping,
						flow_offloading: fw_def.flow_offloading == '1',
						flow_offloading_hw: fw_def.flow_offloading_hw == '1'
					}
				},
				clients,
				tr069: {
					mode: `${cw_main.mode ?? 'provision'}`,
					running: tr_running,
					url: `${cw_acs.url ?? ''}`,
					username: `${cw_acs.username ?? ''}`,
					periodic_enable: cw_acs.periodic_enable != '0',
					periodic_interval: `${cw_acs.periodic_interval ?? '3600'}`,
					verify_tls: cw_acs.verify_tls != '0',
					cr_user: `${cw_cr.username ?? ''}`,
					cr_port: `${cw_cr.port ?? '7547'}`
				},
				apps: {
					upnp: {
						enabled: up_cfg.enabled == '1',
						enable_natpmp: up_cfg.enable_natpmp != '0',
						secure_mode: up_cfg.secure_mode != '0'
					},
					ddns: {
						enabled: dd_cfg.enabled == '1',
						service_name: `${dd_cfg.service_name ?? 'dyndns.org'}`,
						domain: `${dd_cfg.domain ?? dd_cfg.lookup_host ?? ''}`,
						username: `${dd_cfg.username ?? ''}`,
						password_set: length(`${dd_cfg.password ?? ''}`) > 0
					},
					voice: {
						enabled: vc_main.enabled == '1',
						line_enabled: vc_line.enabled != '0',
						callerid_number: `${vc_line.callerid_number ?? ''}`,
						registrar: `${vc_sip.registrar ?? ''}`,
						registrar_port: `${vc_sip.registrar_port ?? '5060'}`,
						user: `${vc_sip.user ?? ''}`,
						display_name: `${vc_sip.display_name ?? ''}`,
						transport: `${vc_sip.transport ?? 'udp'}`,
						password_set: length(`${vc_sip.password ?? ''}`) > 0
					}
				},
				services: {
					ssh_enabled: db.enable != '0',
					ssh_port: `${db.Port ?? '22'}`
				},
				hw_load: feat.read_hw_load(),
				smart_wifi: feat.get_smart_wifi(),
				guest_wifi: feat.get_guest_wifi(),
				wifi_schedule: feat.get_wifi_schedule(),
				family_filter: feat.get_family_filter(true),
				dev_controls: feat.get_device_controls(),
				leds: feat.get_leds(),
				speedtest: feat.get_speedtest_status(),
				sqm: read_sqm_cfg(),
				nas: read_nas_status(lan_cfg)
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
			bridge_wifi: []
		},
		call: function(req) {
			const a = req.args ?? {};
			const port = trim(`${a.port ?? 'pon0'}`);
			if (index([ 'pon0', 'lan1' ], port) < 0)
				return { ok: false, error: 'Supported WAN ports: Fibre (pon0) or Ethernet WAN (lan1).' };

			const service_type = uc(trim(`${a.service_type ?? 'INTERNET'}`));
			if (index(ALLOWED_SERVICES, service_type) < 0)
				return { ok: false, error: 'Invalid service type.' };

			const vlan_raw = trim(`${a.vlan ?? ''}`);
			let vlan = '';
			if (length(vlan_raw)) {
				if (!match(vlan_raw, /^[0-9]{1,4}$/) || +vlan_raw < 1 || +vlan_raw > 4094)
					return { ok: false, error: 'VLAN ID must be between 1 and 4094 (or leave blank).' };
				vlan = `${+vlan_raw}`;
			}

			const pbit_raw = trim(`${a.pbit ?? ''}`);
			let pbit = '';
			if (length(pbit_raw)) {
				if (!match(pbit_raw, /^[0-7]$/))
					return { ok: false, error: '802.1p Priority must be 0 to 7.' };
				pbit = pbit_raw;
			}

			const mtu_raw = trim(`${a.mtu ?? ''}`);
			let mtu = '';
			if (length(mtu_raw)) {
				if (!match(mtu_raw, /^[0-9]{4}$/) || +mtu_raw < 1280 || +mtu_raw > 1500)
					return { ok: false, error: 'MTU must be between 1280 and 1500.' };
				mtu = `${+mtu_raw}`;
			}

			const ip_mode = (trim(`${a.ip_mode ?? 'ipv4'}`) == 'dual') ? 'dual' : 'ipv4';
			const mode = lc(trim(`${a.mode ?? 'dhcp'}`));
			if (index([ 'pppoe', 'dhcp', 'static', 'none' ], mode) < 0)
				return { ok: false, error: 'Invalid connection mode.' };

			const bports = [], bwifi = [];
			const seen_p = {};
			for (let p in as_list(a.bridge_ports)) {
				const pn = lc(trim(`${p}`));
				if (index(LAN_PORTS, pn) < 0)
					return { ok: false, error: 'Invalid LAN port selected.' };
				if (mode == 'none' && pn == port)
					return { ok: false, error: `LAN ${substr(pn, 3)} cannot bridge to itself when used as the WAN uplink.` };
				if (!seen_p[pn]) { seen_p[pn] = true; push(bports, pn); }
			}
			const uw_chk = cursor(); uw_chk.load('wireless');
			const seen_w = {};
			for (let sid in as_list(a.bridge_wifi)) {
				const ws = trim(`${sid}`);
				const wcfg = uw_chk.get_all('wireless', ws);
				if (!wcfg || wcfg['.type'] != 'wifi-iface' || wcfg.mode != 'ap' || wcfg.network == 'abs_guest')
					return { ok: false, error: 'Invalid Wi-Fi SSID selected.' };
				if (!seen_w[ws]) { seen_w[ws] = true; push(bwifi, ws); }
			}

			const username = trim(`${a.username ?? ''}`);
			const password = `${a.password ?? ''}`;
			const service = trim(`${a.service ?? ''}`);
			const ipaddr = trim(`${a.ipaddr ?? ''}`);
			const netmask = trim(`${a.netmask ?? '255.255.255.0'}`);
			const gateway = trim(`${a.gateway ?? ''}`);
			const dns1 = trim(`${a.dns1 ?? ''}`);
			const dns2 = trim(`${a.dns2 ?? ''}`);

			const u = cursor(); u.load('network');
			const uw = cursor(); uw.load('wireless');
			const lan_cfg = u.get_all('network', 'lan') ?? {};
			const lan_ip = `${lan_cfg.ipaddr ?? '192.168.1.254'}`;
			const lan_mask = `${lan_cfg.netmask ?? '255.255.255.0'}`;

			if (mode == 'pppoe') {
				if (!length(username) || length(username) > 128 || has_ctrl(username))
					return { ok: false, error: 'PPPoE username is required.' };
				if (!length(password) || length(password) > 128 || has_ctrl(password))
					return { ok: false, error: 'PPPoE password is required.' };
				if (length(service) > 64 || has_ctrl(service))
					return { ok: false, error: 'Invalid PPPoE service name.' };
			} else if (mode == 'static') {
				if (!valid_ipv4(ipaddr)) return { ok: false, error: 'Enter a valid IPv4 address.' };
				if (!valid_ipv4(netmask)) return { ok: false, error: 'Enter a valid subnet mask.' };
				if (!valid_ipv4(gateway)) return { ok: false, error: 'Enter a valid gateway IP.' };
				if (ip4_subnet_overlap(ipaddr, netmask, lan_ip, lan_mask) || ip4_subnet_overlap(gateway, netmask, lan_ip, lan_mask))
					return { ok: false, error: `WAN IP/gateway cannot overlap Router LAN (${lan_ip}/${lan_mask}). Use a different subnet.` };
				if (length(dns1) && !valid_ipv4(dns1)) return { ok: false, error: 'Primary DNS must be a valid IPv4 address.' };
				if (length(dns2) && !valid_ipv4(dns2)) return { ok: false, error: 'Secondary DNS must be a valid IPv4 address.' };
			} else if (mode == 'dhcp') {
				if (length(dns1) && !valid_ipv4(dns1)) return { ok: false, error: 'Primary DNS must be a valid IPv4 address.' };
				if (length(dns2) && !valid_ipv4(dns2)) return { ok: false, error: 'Secondary DNS must be a valid IPv4 address.' };
			}

			const device = length(vlan) ? `${port}.${vlan}` : port;

			let iface = trim(`${a.iface ?? ''}`);
			if (!length(iface)) {
				iface = pick_wan_iface(u, port, service_type, vlan, mode);
				if (!length(iface))
					return { ok: false, error: 'Maximum WAN profile limit reached.' };
			}
			if (!valid_wan_iface(iface))
				return { ok: false, error: 'Invalid WAN profile identifier.' };

			let conflict_iface = '';
			const want_br = (mode == 'none');
			u.foreach('network', 'interface', (s) => {
				const nm = s['.name'];
				if (!nm || nm == iface || nm == 'lan' || nm == 'loopback' || nm == 'wan6' || !s.proto)
					return;
				const d = `${s.absnet_pon_dev ?? s.device ?? ''}`;
				if (d == device && (is_bridge_proto(s.proto) == want_br))
					conflict_iface = nm;
			});
			if (length(conflict_iface))
				return { ok: false, error: `${device} already has a ${want_br ? 'Bridge' : 'Router'} profile ('${conflict_iface}'). Edit '${conflict_iface}' or choose a different VLAN ID.` };

			const existing = u.get_all('network', iface);
			const prev_bports = as_list(existing?.absnet_bridge_ports);
			const prev_bwifi = as_list(existing?.absnet_bridge_wifi);
			const need_bounce = !!existing && (
				`${existing.proto ?? ''}` != mode ||
				`${existing.absnet_pon_dev ?? existing.device ?? ''}` != device ||
				`${existing.device ?? ''}` != device
			);
			if (!existing) u.set('network', iface, 'interface');

			for (let k in [ 'username', 'password', 'service', 'ipaddr', 'netmask', 'gateway', 'dns', 'peerdns', 'mtu', 'ipv6', 'metric', 'absnet_pbit', 'absnet_nat', 'absnet_service', 'absnet_pon_dev', 'absnet_bridge_ports', 'absnet_bridge_wifi', 'defaultroute' ])
				u.delete('network', iface, k);

			u.set('network', iface, 'absnet_pon_dev', device);
			u.set('network', iface, 'proto', mode);
			u.set('network', iface, 'absnet_service', service_type);
			u.set('network', iface, 'absnet_nat', (a.nat === false || mode == 'none') ? '0' : '1');
			if (length(pbit)) u.set('network', iface, 'absnet_pbit', pbit);
			if (length(mtu)) u.set('network', iface, 'mtu', mtu);
			u.set('network', iface, 'ipv6', (mode == 'none' || ip_mode != 'dual') ? '0' : '1');

			if (index(service_type, 'INTERNET') < 0 || mode == 'none')
				u.set('network', iface, 'defaultroute', '0');

			const port_ov = {};
			const wifi_ov = {};
			if (mode == 'none') {
				for (let p in prev_bports)
					if (index(bports, p) < 0) port_ov[p] = 'lan';
				for (let p in bports)
					port_ov[p] = iface;
				for (let sid in prev_bwifi)
					if (index(bwifi, sid) < 0) wifi_ov[sid] = 'lan';
				for (let sid in bwifi)
					wifi_ov[sid] = iface;
			} else {
				for (let p in bports)
					if (p != port) port_ov[p] = 'lan';
				for (let sid in bwifi)
					wifi_ov[sid] = 'lan';
				u.set('network', iface, 'device', device);
				const dl = [];
				if (length(dns1)) push(dl, dns1);
				if (length(dns2)) push(dl, dns2);
				if (mode == 'pppoe') {
					u.set('network', iface, 'username', username);
					u.set('network', iface, 'password', password);
					if (length(service)) u.set('network', iface, 'service', service);
					if (length(dl)) { u.set('network', iface, 'peerdns', '0'); u.set('network', iface, 'dns', dl); }
					else u.set('network', iface, 'peerdns', '1');
				} else if (mode == 'dhcp') {
					if (length(dl)) { u.set('network', iface, 'peerdns', '0'); u.set('network', iface, 'dns', dl); }
					else u.set('network', iface, 'peerdns', '1');
				} else if (mode == 'static') {
					u.set('network', iface, 'ipaddr', ipaddr);
					u.set('network', iface, 'netmask', netmask);
					u.set('network', iface, 'gateway', gateway);
					if (!length(dl)) { push(dl, '8.8.8.8'); push(dl, '1.1.1.1'); }
					u.set('network', iface, 'dns', dl);
				}
			}

			const rb = rebuild_bridge_members(u, uw, port_ov, wifi_ov, mode == 'none');
			if (!rb.ok)
				return rb;
			const wifi_changed = !!rb.wifi_changed;
			sync_multiwan_and_metrics(u, null);
			u.commit('network');
			if (wifi_changed) uw.commit('wireless');

			const ud = cursor(); ud.load('dhcp');
			let dns_changed = false;
			if (mode != 'none') {
				if (ud.get('dhcp', iface, 'ignore') != '1') {
					ud.set('dhcp', iface, 'dhcp');
					ud.set('dhcp', iface, 'interface', iface);
					ud.set('dhcp', iface, 'ignore', '1');
					dns_changed = true;
				}
			} else if (ud.get('dhcp', iface)) {
				ud.delete('dhcp', iface);
				dns_changed = true;
			}
			if (dns_changed) ud.commit('dhcp');

			const fw = cursor(); fw.load('firewall');
			let fw_changed = false;
			fw.foreach('firewall', 'zone', (z) => {
				if (z.name == 'wan') {
					const nets = as_list(z.network);
					if (mode != 'none' && index(nets, iface) < 0) {
						push(nets, iface);
						fw.set('firewall', z['.name'], 'network', nets);
						fw_changed = true;
					} else if (mode == 'none' && index(nets, iface) >= 0) {
						fw.set('firewall', z['.name'], 'network', filter(nets, (x) => x != iface));
						fw_changed = true;
					}
				}
			});
			if (fw_changed) fw.commit('firewall');

			queue_net_reload({ down_iface: need_bounce ? iface : null, fw_changed, ifup_list: [ iface ], wifi_changed, dns_changed: true });

			return { ok: true, iface, port, device, mode, service_type };
		}
	},

	del_internet: {
		args: { iface: 'string' },
		call: function(req) {
			const iface = trim(`${req?.args?.iface ?? ''}`);
			if (!valid_wan_iface(iface))
				return { ok: false, error: 'Invalid WAN profile.' };
			const u = cursor(); u.load('network');
			const uw = cursor(); uw.load('wireless');
			const s = u.get_all('network', iface);
			if (!s) return { ok: false, error: 'WAN profile not found.' };
			u.delete('network', iface);
			const rb = rebuild_bridge_members(u, uw, {}, {}, false);
			if (!rb.ok) return rb;
			const wifi_changed = !!rb.wifi_changed;
			sync_multiwan_and_metrics(u, null);
			u.commit('network');
			if (wifi_changed) uw.commit('wireless');

			const ud = cursor(); ud.load('dhcp');
			if (ud.get('dhcp', iface) && ud.get('dhcp', iface, 'ignore') == '1') {
				ud.delete('dhcp', iface);
				ud.commit('dhcp');
			}

			const fw = cursor(); fw.load('firewall');
			let fw_changed = false;
			fw.foreach('firewall', 'zone', (z) => {
				if (z.name == 'wan') {
					const nets = as_list(z.network);
					const filt = filter(nets, (x) => x != iface);
					if (length(filt) != length(nets)) {
						fw.set('firewall', z['.name'], 'network', filt);
						fw_changed = true;
					}
				}
			});
			if (fw_changed) fw.commit('firewall');

			queue_net_reload({ down_iface: iface, fw_changed, wifi_changed, dns_changed: true });
			return { ok: true, iface };
		}
	},

	set_multiwan: {
		args: { mode: 'string', primary: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const mode = lc(trim(`${a.mode ?? ''}`));
			const primary = trim(`${a.primary ?? ''}`);
			if (length(mode) && index([ 'failover', 'balance', 'off' ], mode) < 0)
				return { ok: false, error: 'WAN mode must be failover, balance, or off.' };
			const u = cursor(); u.load('network');
			if (length(primary) && (!u.get('network', primary) || is_bridge_proto(u.get('network', primary, 'proto'))))
				return { ok: false, error: 'Selected primary WAN interface was not found.' };
			if (length(mode) && access('/etc/config/cortex-multiwan')) {
				const um = cursor(); um.load('cortex-multiwan');
				if (!um.get('cortex-multiwan', 'main')) um.set('cortex-multiwan', 'main', 'settings');
				um.set('cortex-multiwan', 'main', 'mode', mode);
				um.commit('cortex-multiwan');
			}
			sync_multiwan_and_metrics(u, length(primary) ? primary : null);
			u.commit('network');
			queue_net_reload({});
			return { ok: true, mode: length(mode) ? mode : 'failover', primary };
		}
	},

	set_port_bindings: {
		args: { ports: {}, wifi: {} },
		call: function(req) {
			const a = req.args ?? {};
			const port_ov = {};
			if (type(a.ports) == 'object') {
				for (let p in LAN_PORTS) {
					if (a.ports[p] != null) {
						const v = trim(`${a.ports[p]}`);
						port_ov[p] = length(v) ? v : 'lan';
					}
				}
			}
			const wifi_ov = {};
			if (type(a.wifi) == 'object') {
				for (let sid in keys(a.wifi)) {
					if (!match(sid, /^[A-Za-z0-9_]+$/))
						return { ok: false, error: 'Invalid Wi-Fi SSID identifier.' };
					const v = trim(`${a.wifi[sid]}`);
					wifi_ov[sid] = length(v) ? v : 'lan';
				}
			}
			const u = cursor(); u.load('network');
			const uw = cursor(); uw.load('wireless');
			const rb = rebuild_bridge_members(u, uw, port_ov, wifi_ov, true);
			if (!rb.ok) return rb;
			u.commit('network');
			if (rb.wifi_changed) uw.commit('wireless');
			queue_net_reload({ ifup_list: rb.bridge_list ?? [], wifi_changed: !!rb.wifi_changed });
			return { ok: true, wifi_changed: !!rb.wifi_changed, bridges: rb.bridge_list ?? [] };
		}
	},

	set_wifi: {
		args: {
			sid: 'string',
			ssid: 'string',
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

			const u = cursor(); u.load('wireless');
			const s = u.get_all('wireless', sid);
			if (!s || s['.type'] != 'wifi-iface' || s.mode != 'ap')
				return { ok: false, error: 'Wi-Fi access point not found.' };

			const ssid = trim(`${a.ssid ?? ''}`);
			if (length(ssid) < 1 || length(ssid) > 32 || has_ctrl(ssid))
				return { ok: false, error: 'Wi-Fi name (SSID) must be 1 to 32 printable characters.' };

			const enc = `${a.encryption ?? 'sae-mixed'}`;
			if (index(ALLOWED_ENC, enc) < 0)
				return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

			const key = `${a.key ?? ''}`;
			if (length(key) < 8 || length(key) > 63 || has_ctrl(key))
				return { ok: false, error: 'Wi-Fi password must be 8 to 63 printable characters.' };

			const ma_raw = trim(`${a.maxassoc ?? ''}`);
			if (length(ma_raw) && (!match(ma_raw, /^[0-9]{1,2}$/) || +ma_raw < 1 || +ma_raw > 64))
				return { ok: false, error: 'Max clients must be 1 to 64 (or leave blank).' };

			u.set('wireless', sid, 'ssid', ssid);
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
						return { ok: false, error: 'Invalid bandwidth for this band.' };
					u.set('wireless', s.device, 'htmode', ht);
				}
				if (a.txpower != null) {
					const tp = trim(`${a.txpower}`);
					if (!length(tp)) u.delete('wireless', s.device, 'txpower');
					else if (match(tp, /^[0-9]{1,2}$/) && +tp >= 10 && +tp <= 23) u.set('wireless', s.device, 'txpower', `${+tp}`);
					else return { ok: false, error: 'Tx power must be 10 to 23 dBm (or Auto).' };
				}
			}

			u.commit('wireless');
			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid, ssid };
		}
	},

	add_wifi: {
		args: {
			device: 'string',
			ssid: 'string',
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
				if (w.device == dev && w.mode == 'ap' && w.network != 'abs_guest') cnt++;
			});
			if (cnt >= MAX_AP_PER_RADIO)
				return { ok: false, error: `Maximum ${MAX_AP_PER_RADIO} Wi-Fi networks allowed on this band.` };

			const ssid = trim(`${a.ssid ?? ''}`);
			if (length(ssid) < 1 || length(ssid) > 32 || has_ctrl(ssid))
				return { ok: false, error: 'Wi-Fi name (SSID) must be 1 to 32 printable characters.' };

			const enc = `${a.encryption ?? 'sae-mixed'}`;
			if (index(ALLOWED_ENC, enc) < 0)
				return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

			const key = `${a.key ?? ''}`;
			if (length(key) < 8 || length(key) > 63 || has_ctrl(key))
				return { ok: false, error: 'Wi-Fi password must be 8 to 63 printable characters.' };

			const ma_raw = trim(`${a.maxassoc ?? ''}`);
			if (length(ma_raw) && (!match(ma_raw, /^[0-9]{1,2}$/) || +ma_raw < 1 || +ma_raw > 64))
				return { ok: false, error: 'Max clients must be 1 to 64 (or leave blank).' };

			let sid = '';
			for (let i = 1; i <= 20; i++) {
				const cand = `abs_ap_${dev}_${i}`;
				if (!u.get('wireless', cand)) { sid = cand; break; }
			}
			if (!length(sid))
				return { ok: false, error: 'Could not allocate a Wi-Fi interface slot.' };

			u.set('wireless', sid, 'wifi-iface');
			u.set('wireless', sid, 'device', dev);
			u.set('wireless', sid, 'network', 'lan');
			u.set('wireless', sid, 'mode', 'ap');
			u.set('wireless', sid, 'ssid', ssid);
			u.set('wireless', sid, 'encryption', enc);
			u.set('wireless', sid, 'key', key);
			if (a.hidden) u.set('wireless', sid, 'hidden', '1');
			if (a.isolate !== false) u.set('wireless', sid, 'isolate', '1');
			if (length(ma_raw)) u.set('wireless', sid, 'maxassoc', `${+ma_raw}`);
			u.commit('wireless');

			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid, ssid, device: dev };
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
			const un = cursor(); un.load('network');
			const rb = rebuild_bridge_members(un, u, {}, {}, false);
			if (rb.ok) un.commit('network');
			queue_net_reload({ wifi_changed: true, ifup_list: rb?.bridge_list ?? [] });
			return { ok: true, sid };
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

	add_portfwd: {
		args: { name: 'string', proto: 'string', src_dport: 'string', dest_ip: 'string', dest_port: 'string' },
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

			const un = cursor(); un.load('network');
			const lan = un.get_all('network', 'lan') ?? {};
			const lip = `${lan.ipaddr ?? '192.168.1.254'}`;
			const lmask = `${lan.netmask ?? '255.255.255.0'}`;
			const dip = trim(`${a.dest_ip ?? ''}`);
			if (!same_lan_subnet(dip, lip, lmask))
				return { ok: false, error: `Internal IP must be a device address in the ${lip} LAN subnet.` };

			const u = cursor(); u.load('firewall');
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
			const u = cursor(); u.load('firewall');
			const s = u.get_all('firewall', sid);
			if (!s || s['.type'] != 'redirect' || s.src != 'wan' || s.absnet_dmz == '1')
				return { ok: false, error: 'Port forwarding rule not found.' };
			u.delete('firewall', sid);
			u.commit('firewall');
			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid };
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
				return { ok: false, error: 'Add at least one device to the Whitelist before enabling Whitelist Mode.' };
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
			if (!valid_mac(mac)) return { ok: false, error: 'Invalid MAC address. Use AA:BB:CC:DD:EE:FF.' };
			if (list != 'blacklist' && list != 'whitelist') return { ok: false, error: 'List must be blacklist or whitelist.' };
			if (action != 'add' && action != 'remove') return { ok: false, error: 'Action must be add or remove.' };

			const acc = read_access();
			let bl = acc.blacklist, wl = acc.whitelist;
			if (list == 'blacklist') {
				bl = filter(bl, (x) => x != mac);
				if (action == 'add') push(bl, mac);
			} else {
				wl = filter(wl, (x) => x != mac);
				if (action == 'add') push(wl, mac);
				if (action == 'remove' && acc.mode == 'whitelist' && length(wl) == 0)
					return { ok: false, error: 'Cannot remove the last device while Whitelist Mode is active.' };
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

	set_dmz: {
		args: { enabled: false, ipaddr: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const enabled = !!a.enabled;
			const ip = trim(`${a.ipaddr ?? ''}`);
			if (enabled) {
				const un = cursor(); un.load('network');
				const lan = un.get_all('network', 'lan') ?? {};
				const lip = `${lan.ipaddr ?? '192.168.1.254'}`;
				const lmask = `${lan.netmask ?? '255.255.255.0'}`;
				if (!same_lan_subnet(ip, lip, lmask))
					return { ok: false, error: `DMZ host must be a device IP in the ${lip} LAN subnet.` };
			}

			const uf = cursor(); uf.load('firewall');
			const to_del = [];
			uf.foreach('firewall', 'redirect', (r) => {
				if (r.absnet_dmz == '1') push(to_del, r['.name']);
			});
			for (let sid in to_del) uf.delete('firewall', sid);

			if (enabled) {
				const sid = uf.add('firewall', 'redirect');
				uf.set('firewall', sid, 'name', 'ABSNet-DMZ');
				uf.set('firewall', sid, 'src', 'wan');
				uf.set('firewall', sid, 'dest', 'lan');
				uf.set('firewall', sid, 'target', 'DNAT');
				uf.set('firewall', sid, 'proto', 'all');
				uf.set('firewall', sid, 'dest_ip', ip);
				uf.set('firewall', sid, 'enabled', '1');
				uf.set('firewall', sid, 'absnet_dmz', '1');
			}
			uf.commit('firewall');
			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, enabled, ipaddr: enabled ? ip : '' };
		}
	},

	set_firewall: {
		args: { syn_flood: true, allow_ping: false, flow_offloading: true, flow_offloading_hw: true },
		call: function(req) {
			const a = req.args ?? {};
			const uf = cursor(); uf.load('firewall');
			uf.set('firewall', '@defaults[0]', 'syn_flood', a.syn_flood === false ? '0' : '1');
			const sw = a.flow_offloading !== false;
			const hw = sw && a.flow_offloading_hw !== false;
			uf.set('firewall', '@defaults[0]', 'flow_offloading', sw ? '1' : '0');
			uf.set('firewall', '@defaults[0]', 'flow_offloading_hw', hw ? '1' : '0');
			uf.foreach('firewall', 'rule', (r) => {
				if (r.name == 'Allow-Ping' && r.src == 'wan')
					uf.set('firewall', r['.name'], 'enabled', a.allow_ping ? '1' : '0');
			});
			uf.commit('firewall');
			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	set_tr069: {
		args: {
			mode: 'string',
			url: 'string',
			username: 'string',
			password: 'string',
			periodic_enable: true,
			periodic_interval: 'string',
			verify_tls: true
		},
		call: function(req) {
			const a = req.args ?? {};
			const mode = lc(trim(`${a.mode ?? 'provision'}`));
			if (index([ 'provision', 'monitor', 'disabled' ], mode) < 0)
				return { ok: false, error: 'Mode must be provision, monitor, or disabled.' };
			const url = trim(`${a.url ?? ''}`);
			if (length(url) && !match(url, /^https?:\/\/[^ \t\r\n]+$/))
				return { ok: false, error: 'ACS URL must start with http:// or https://.' };
			const iv = trim(`${a.periodic_interval ?? '3600'}`);
			if (!match(iv, /^[0-9]{2,6}$/) || +iv < 30 || +iv > 86400)
				return { ok: false, error: 'Periodic inform interval must be 30 to 86400 seconds.' };

			const u = cursor(); u.load('g2425g-cwmp');
			if (!u.get('g2425g-cwmp', 'main')) u.set('g2425g-cwmp', 'main', 'cwmp');
			if (!u.get('g2425g-cwmp', 'acs')) u.set('g2425g-cwmp', 'acs', 'acs');
			u.set('g2425g-cwmp', 'main', 'mode', mode);
			u.set('g2425g-cwmp', 'acs', 'url', url);
			if (a.username != null && length(`${a.username}`) && !has_ctrl(`${a.username}`))
				u.set('g2425g-cwmp', 'acs', 'username', trim(`${a.username}`));
			if (a.password != null && length(`${a.password}`) && !has_ctrl(`${a.password}`))
				u.set('g2425g-cwmp', 'acs', 'password', `${a.password}`);
			u.set('g2425g-cwmp', 'acs', 'periodic_enable', a.periodic_enable === false ? '0' : '1');
			u.set('g2425g-cwmp', 'acs', 'periodic_interval', `${+iv}`);
			u.set('g2425g-cwmp', 'acs', 'verify_tls', a.verify_tls === false ? '0' : '1');
			u.commit('g2425g-cwmp');

			const cmd = mode == 'disabled'
				? '/etc/init.d/easycwmpd stop >/dev/null 2>&1 &'
				: '/etc/init.d/easycwmpd restart >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	set_upnp: {
		args: { enabled: false, enable_natpmp: true, secure_mode: true },
		call: function(req) {
			const a = req.args ?? {};
			const on = !!a.enabled;
			const u = cursor(); u.load('upnpd');
			if (!u.get('upnpd', 'config')) u.set('upnpd', 'config', 'upnpd');
			u.set('upnpd', 'config', 'enabled', on ? '1' : '0');
			u.set('upnpd', 'config', 'enable_upnp', on ? '1' : '0');
			u.set('upnpd', 'config', 'enable_natpmp', a.enable_natpmp === false ? '0' : '1');
			u.set('upnpd', 'config', 'secure_mode', a.secure_mode === false ? '0' : '1');
			u.commit('upnpd');
			const cmd = on
				? '/etc/init.d/miniupnpd enable >/dev/null 2>&1; /etc/init.d/miniupnpd restart >/dev/null 2>&1 &'
				: '/etc/init.d/miniupnpd stop >/dev/null 2>&1; /etc/init.d/miniupnpd disable >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: on };
		}
	},

	set_ddns: {
		args: { enabled: false, service_name: 'string', domain: 'string', username: 'string', password: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const on = !!a.enabled;
			const svc = trim(`${a.service_name ?? 'dyndns.org'}`);
			if (index(ALLOWED_DDNS, svc) < 0)
				return { ok: false, error: 'Unsupported DDNS provider.' };
			const domain = trim(`${a.domain ?? ''}`);
			if (on && (!match(domain, /^[A-Za-z0-9][A-Za-z0-9.-]{1,126}$/) || index(domain, '.') < 0))
				return { ok: false, error: 'Enter a valid DDNS hostname (example: home.duckdns.org).' };
			const user = trim(`${a.username ?? ''}`);
			if (has_ctrl(user) || length(user) > 128)
				return { ok: false, error: 'Invalid DDNS username.' };

			const u = cursor(); u.load('ddns');
			if (!u.get('ddns', 'myddns_ipv4')) u.set('ddns', 'myddns_ipv4', 'service');
			u.set('ddns', 'myddns_ipv4', 'enabled', on ? '1' : '0');
			u.set('ddns', 'myddns_ipv4', 'service_name', svc);
			if (length(domain)) {
				u.set('ddns', 'myddns_ipv4', 'domain', domain);
				u.set('ddns', 'myddns_ipv4', 'lookup_host', domain);
			}
			if (length(user)) u.set('ddns', 'myddns_ipv4', 'username', user);
			if (a.password != null && length(`${a.password}`) && !has_ctrl(`${a.password}`))
				u.set('ddns', 'myddns_ipv4', 'password', `${a.password}`);
			u.set('ddns', 'myddns_ipv4', 'interface', 'wan');
			u.set('ddns', 'myddns_ipv4', 'ip_source', 'network');
			u.set('ddns', 'myddns_ipv4', 'ip_network', 'wan');
			u.commit('ddns');

			const cmd = on
				? '/etc/init.d/ddns enable >/dev/null 2>&1; /etc/init.d/ddns restart >/dev/null 2>&1 &'
				: '/etc/init.d/ddns stop >/dev/null 2>&1; /etc/init.d/ddns disable >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: on };
		}
	},

	set_voice: {
		args: {
			enabled: false,
			registrar: 'string',
			registrar_port: 'string',
			user: 'string',
			password: 'string',
			display_name: 'string',
			transport: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const on = !!a.enabled;
			const reg = trim(`${a.registrar ?? ''}`);
			const rport = trim(`${a.registrar_port ?? '5060'}`);
			const user = trim(`${a.user ?? ''}`);
			const disp = trim(`${a.display_name ?? ''}`);
			const tr = lc(trim(`${a.transport ?? 'udp'}`));
			if (index([ 'udp', 'tcp', 'tls' ], tr) < 0)
				return { ok: false, error: 'Transport must be UDP, TCP, or TLS.' };
			if (length(reg) && !match(reg, /^[A-Za-z0-9][A-Za-z0-9.-]{0,126}$/))
				return { ok: false, error: 'Enter a valid SIP registrar hostname or IP.' };
			if (length(rport) && !valid_port(rport))
				return { ok: false, error: 'SIP port must be 1 to 65535.' };
			if (has_ctrl(user) || has_ctrl(disp))
				return { ok: false, error: 'Invalid characters in SIP account fields.' };

			const u = cursor(); u.load('g2425g-voice');
			u.set('g2425g-voice', 'main', 'enabled', on ? '1' : '0');
			u.set('g2425g-voice', 'sip0', 'enabled', (on && length(reg) && length(user)) ? '1' : '0');
			u.set('g2425g-voice', 'sip0', 'registrar', reg);
			u.set('g2425g-voice', 'sip0', 'registrar_port', rport || '5060');
			u.set('g2425g-voice', 'sip0', 'user', user);
			u.set('g2425g-voice', 'sip0', 'display_name', disp);
			u.set('g2425g-voice', 'sip0', 'transport', tr);
			if (a.password != null && length(`${a.password}`) && !has_ctrl(`${a.password}`))
				u.set('g2425g-voice', 'sip0', 'password', `${a.password}`);
			u.commit('g2425g-voice');

			const cmd = on
				? '/etc/init.d/g2425g-voice restart >/dev/null 2>&1 &'
				: '/etc/init.d/g2425g-voice stop >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: on };
		}
	},

	set_service: {
		args: { ssh_enabled: true, ssh_port: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const p = valid_port(a.ssh_port ?? '22');
			if (!p) return { ok: false, error: 'SSH port must be between 1 and 65535.' };
			const u = cursor(); u.load('dropbear');
			const sid = dropbear_sid(u) ?? u.add('dropbear', 'dropbear');
			u.set('dropbear', sid, 'enable', a.ssh_enabled === false ? '0' : '1');
			u.set('dropbear', sid, 'Port', `${p}`);
			u.commit('dropbear');
			const ph = popen('(/etc/init.d/dropbear enabled || /etc/init.d/dropbear enable; /etc/init.d/dropbear restart) >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, ssh_enabled: a.ssh_enabled !== false, ssh_port: `${p}` };
		}
	},

	set_hostname: {
		args: { hostname: 'string' },
		call: function(req) {
			const h = trim(`${req?.args?.hostname ?? ''}`);
			if (!match(h, /^[A-Za-z0-9][A-Za-z0-9-]{0,30}$/))
				return { ok: false, error: 'Hostname must be 1–31 letters, numbers, or hyphens.' };
			const u = cursor(); u.load('system');
			u.set('system', '@system[0]', 'hostname', h);
			u.commit('system');
			const ph = popen(`echo ${sh_quote(h)} > /proc/sys/kernel/hostname 2>/dev/null &`, 'r');
			if (ph) ph.close();
			return { ok: true, hostname: h };
		}
	},

	set_password: {
		args: { user: 'string', password: 'string' },
		call: function(req) {
			const user = `${req?.args?.user ?? ''}`;
			if (user != 'root' && user != 'admin')
				return { ok: false, error: 'Only root or admin passwords can be updated here.' };
			const pw = `${req?.args?.password ?? ''}`;
			if (length(pw) < 6 || length(pw) > 64 || has_ctrl(pw))
				return { ok: false, error: 'Password must be 6 to 64 printable characters.' };
			const cmd = `printf '%s\\n%s\\n' ${sh_quote(pw)} ${sh_quote(pw)} | passwd ${user} >/dev/null 2>&1`;
			const ph = popen(cmd, 'r');
			const rc = ph ? ph.close() : 1;
			if (rc != 0)
				return { ok: false, error: `Could not update ${user} password.` };
			return { ok: true, user };
		}
	},

	diag_run: {
		args: { tool: 'string', target: 'string', count: 4 },
		call: function(req) {
			const a = req.args ?? {};
			const tool = lc(trim(`${a.tool ?? 'ping'}`));
			if (index([ 'ping', 'traceroute', 'nslookup' ], tool) < 0)
				return { ok: false, error: 'Tool must be ping, traceroute, or nslookup.' };
			const target = trim(`${a.target ?? ''}`);
			if (!match(target, /^[A-Za-z0-9][A-Za-z0-9.:-]{0,126}$/))
				return { ok: false, error: 'Enter a valid IP address or hostname.' };
			let cnt = +a.count || 4;
			if (cnt < 1) cnt = 1;
			if (cnt > 8) cnt = 8;

			let cmd;
			if (tool == 'ping') cmd = `/bin/ping -c ${cnt} -W 2 ${sh_quote(target)} 2>&1`;
			else if (tool == 'traceroute') cmd = `/bin/traceroute -n -m 10 -w 1 ${sh_quote(target)} 2>&1`;
			else cmd = `/usr/bin/nslookup ${sh_quote(target)} 2>&1`;

			const ph = popen(cmd, 'r');
			if (!ph) return { ok: false, error: 'Failed to launch diagnostic command.' };
			const out = substr(ph.read('all') ?? '', 0, 16384);
			const rc = ph.close();
			return { ok: true, tool, target, rc, output: out };
		}
	},

	get_logs: {
		args: { lines: 80, filter: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			let n = +a.lines || 80;
			if (n < 20) n = 20;
			if (n > 200) n = 200;
			const flt = lc(trim(`${a.filter ?? ''}`));
			const ph = popen(`/sbin/logread -l ${n} 2>/dev/null`, 'r');
			if (!ph) return { ok: true, lines: [] };
			const raw = ph.read('all') ?? '';
			ph.close();
			const out = [];
			for (let line in split(raw, '\n')) {
				if (!length(line)) continue;
				if (!length(flt) || index(lc(line), flt) >= 0)
					push(out, line);
			}
			return { ok: true, lines: out };
		}
	},

	restart_wifi: {
		call: function() {
			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	reboot: {
		call: function() {
			const ph = popen('(sleep 1; /sbin/reboot) >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	tailscale_status: {
		call: function() {
			const installed = (popen('test -x /usr/sbin/tailscale', 'r').close() == 0);
			if (!installed) {
				return {
					ok: true,
					installed: false,
					running: false,
					backend_state: 'NotInstalled',
					ips: [],
					auth_url: '',
					hostname: '',
					peer_count: 0,
					version: ''
				};
			}
			const ph_run = popen('pidof tailscaled >/dev/null 2>&1', 'r');
			const running = ph_run ? (ph_run.close() == 0) : false;
			const ph_ver = popen('/usr/sbin/tailscale version 2>/dev/null | head -n 1', 'r');
			const version = ph_ver ? trim(ph_ver.read('all') ?? '') : '';
			if (ph_ver) ph_ver.close();
			let backend_state = running ? 'Unknown' : 'Stopped';
			let ips = [], auth_url = '', hostname = '', peer_count = 0;
			if (running) {
				const ph_st = popen('/usr/sbin/tailscale status --json 2>/dev/null', 'r');
				const raw = ph_st ? (ph_st.read('all') ?? '') : '';
				if (ph_st) ph_st.close();
				try {
					const st = json(raw);
					if (st) {
						backend_state = `${st.BackendState ?? 'Unknown'}`;
						ips = st.Self?.TailscaleIPs ?? [];
						auth_url = `${st.AuthURL ?? ''}`;
						hostname = `${st.Self?.HostName ?? ''}`;
						peer_count = length(keys(st.Peer ?? {}));
					}
				} catch (e) {}
			}
			let last_log = '';
			const log_txt = readfile('/tmp/absnet-ts.log') ?? '';
			if (length(log_txt)) {
				const lns = filter(split(log_txt, '\n'), (l) => length(trim(l)) > 0);
				if (length(lns))
					last_log = join('\n', length(lns) > 6 ? slice(lns, length(lns) - 6) : lns);
				if (!length(auth_url)) {
					const m = match(log_txt, /(https:\/\/login\.tailscale\.com\/[^ \t\r\n]+)/);
					if (m) auth_url = m[1];
				}
			}
			return { ok: true, installed: true, running, backend_state, ips, auth_url, hostname, peer_count, version, last_log };
		}
	},

	tailscale_toggle: {
		args: { enable: true },
		call: function(req) {
			const installed = (popen('test -x /usr/sbin/tailscaled', 'r').close() == 0);
			if (!installed) return { ok: false, error: 'Tailscale is not installed in this firmware build.' };
			const on = req?.args?.enable !== false;
			const cmd = on
				? '/etc/init.d/tailscale enable >/dev/null 2>&1; /etc/init.d/tailscale start >/dev/null 2>&1 &'
				: '/etc/init.d/tailscale stop >/dev/null 2>&1; /etc/init.d/tailscale disable >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: on };
		}
	},

	tailscale_up: {
		args: { auth_key: 'string', advertise_routes: 'string', accept_routes: false, exit_node: false, hostname: 'string' },
		call: function(req) {
			const installed = (popen('test -x /usr/sbin/tailscale', 'r').close() == 0);
			if (!installed) return { ok: false, error: 'Tailscale is not installed in this firmware build.' };
			const a = req.args ?? {};
			const auth_key = trim(`${a.auth_key ?? ''}`);
			const routes = trim(`${a.advertise_routes ?? ''}`);
			const host = trim(`${a.hostname ?? ''}`);
			if (length(auth_key) && (has_ctrl(auth_key) || !match(auth_key, /^tskey-[A-Za-z0-9_-]{8,160}$/)))
				return { ok: false, error: 'Invalid Tailscale auth key format (must start with tskey-).' };
			if (length(routes) && !match(routes, /^[0-9.,\/ ]{3,128}$/))
				return { ok: false, error: 'Invalid CIDR routes format (example: 192.168.1.0/24).' };
			if (length(host) && !match(host, /^[A-Za-z0-9][A-Za-z0-9-]{0,30}$/))
				return { ok: false, error: 'Hostname must be 1–31 letters, numbers, or hyphens.' };

			const args_cmd = [ '/usr/sbin/tailscale', 'up', '--timeout=25s' ];
			if (length(auth_key)) push(args_cmd, `--auth-key=${sh_quote(auth_key)}`);
			if (length(routes)) push(args_cmd, `--advertise-routes=${sh_quote(replace(routes, / /g, ''))}`);
			if (a.accept_routes) push(args_cmd, '--accept-routes');
			if (a.exit_node) push(args_cmd, '--advertise-exit-node');
			if (length(host)) push(args_cmd, `--hostname=${sh_quote(host)}`);

			const cmd = `(/etc/init.d/tailscale enable >/dev/null 2>&1; /etc/init.d/tailscale start >/dev/null 2>&1; i=0; while [ $i -lt 15 ] && [ ! -S /var/run/tailscale/tailscaled.sock ]; do sleep 1; i=$((i+1)); done; ${join(' ', args_cmd)}) >/tmp/absnet-ts.log 2>&1 &`;
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	tailscale_down: {
		call: function() {
			const installed = (popen('test -x /usr/sbin/tailscale', 'r').close() == 0);
			if (!installed) return { ok: false, error: 'Tailscale is not installed.' };
			const ph = popen('/usr/sbin/tailscale down >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	tailscale_logout: {
		call: function() {
			const installed = (popen('test -x /usr/sbin/tailscale', 'r').close() == 0);
			if (!installed) return { ok: false, error: 'Tailscale is not installed.' };
			const ph = popen('/usr/sbin/tailscale logout >/dev/null 2>&1; rm -f /tmp/absnet-ts.log &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	add_dhcp_host: {
		args: { name: 'string', mac: 'string', ip: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const name = trim(`${a.name ?? ''}`);
			const mac = norm_mac(a.mac);
			const ip = trim(`${a.ip ?? ''}`);
			if (!valid_mac(mac)) return { ok: false, error: 'Invalid MAC address. Use AA:BB:CC:DD:EE:FF.' };
			if (length(name) && !match(name, /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/))
				return { ok: false, error: 'Name must use only letters, numbers, _ or - (max 32).' };
			const un = cursor(); un.load('network');
			const lan = un.get_all('network', 'lan') ?? {};
			const lip = `${lan.ipaddr ?? '192.168.1.254'}`;
			const lmask = `${lan.netmask ?? '255.255.255.0'}`;
			if (!same_lan_subnet(ip, lip, lmask))
				return { ok: false, error: `Reserved IP must be in the ${lip} LAN subnet.` };

			const ud = cursor(); ud.load('dhcp');
			let old_sid = null;
			ud.foreach('dhcp', 'host', (h) => {
				const hm = uc(`${type(h.mac) == 'array' ? h.mac[0] : (h.mac ?? '')}`);
				if (hm == mac) old_sid = h['.name'];
			});
			const sid = old_sid || ud.add('dhcp', 'host');
			if (length(name)) ud.set('dhcp', sid, 'name', name);
			else ud.delete('dhcp', sid, 'name');
			ud.set('dhcp', sid, 'mac', mac);
			ud.set('dhcp', sid, 'ip', ip);
			ud.commit('dhcp');
			const ph = popen('/etc/init.d/dnsmasq reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid, mac, ip, name };
		}
	},

	del_dhcp_host: {
		args: { sid: 'string' },
		call: function(req) {
			const sid = trim(`${req?.args?.sid ?? ''}`);
			if (!match(sid, /^[A-Za-z0-9_]+$/)) return { ok: false, error: 'Invalid reservation ID.' };
			const ud = cursor(); ud.load('dhcp');
			const h = ud.get_all('dhcp', sid);
			if (!h || h['.type'] != 'host') return { ok: false, error: 'Reservation not found.' };
			ud.delete('dhcp', sid);
			ud.commit('dhcp');
			const ph = popen('/etc/init.d/dnsmasq reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, sid };
		}
	},

	set_device_name: {
		args: { mac: 'string', name: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const mac = norm_mac(a.mac);
			const name = trim(`${a.name ?? ''}`);
			if (!valid_mac(mac)) return { ok: false, error: 'Invalid MAC address.' };
			if (length(name) > 40 || has_ctrl(name))
				return { ok: false, error: 'Device name must be up to 40 printable characters.' };
			const u = cursor(); u.load('cortex');
			if (!u.get('cortex', 'devnames')) u.set('cortex', 'devnames', 'devnames');
			const k = mac_key(mac);
			if (length(name)) u.set('cortex', 'devnames', k, name);
			else u.delete('cortex', 'devnames', k);
			u.commit('cortex');
			return { ok: true, mac, name };
		}
	},

	set_time: {
		args: { zonename: 'string', ntp_enabled: true, ntp_servers: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const zn = trim(`${a.zonename ?? 'Asia/Kolkata'}`);
			const tz = ALLOWED_TZ[zn];
			if (!tz) return { ok: false, error: 'Unsupported time zone.' };
			const raw_srv = trim(`${a.ntp_servers ?? ''}`);
			const srvs = [];
			if (length(raw_srv)) {
				for (let p in split(raw_srv, /[ ,]+/)) {
					const s = trim(p);
					if (!length(s)) continue;
					if (!match(s, /^[A-Za-z0-9][A-Za-z0-9.-]{1,62}$/))
						return { ok: false, error: `Invalid NTP server: ${s}` };
					push(srvs, s);
				}
			}
			if (!length(srvs)) push(srvs, '0.pool.ntp.org', '1.pool.ntp.org', 'in.pool.ntp.org');

			const u = cursor(); u.load('system');
			u.set('system', '@system[0]', 'zonename', zn);
			u.set('system', '@system[0]', 'timezone', tz);
			if (!u.get('system', 'ntp')) u.set('system', 'ntp', 'timeserver');
			u.set('system', 'ntp', 'enabled', a.ntp_enabled === false ? '0' : '1');
			u.set('system', 'ntp', 'server', srvs);
			u.commit('system');

			const ph = popen(`[ -L /tmp/TZ ] && rm -f /tmp/TZ; printf '%s\\n' ${sh_quote(tz)} > /tmp/TZ; chmod 644 /tmp/TZ 2>/dev/null; [ -e /etc/TZ ] || ln -sf /tmp/TZ /etc/TZ 2>/dev/null; /etc/init.d/system reload >/dev/null 2>&1; (/etc/init.d/sysntpd restart >/dev/null 2>&1 &)`, 'r');
			if (ph) { ph.read('all'); ph.close(); }
			return { ok: true, zonename: zn, timezone: tz, local_time: read_local_time() };
		}
	},

	set_auto_reboot: {
		args: { enabled: false, freq: 'string', dow: 'string', hour: 'string', min: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const en = !!a.enabled;
			const freq = (a.freq == 'weekly') ? 'weekly' : 'daily';
			const dow = trim(`${a.dow ?? '0'}`);
			const hr = trim(`${a.hour ?? '4'}`);
			const mn = trim(`${a.min ?? '0'}`);
			if (!match(dow, /^[0-6]$/)) return { ok: false, error: 'Day of week must be 0 (Sun) to 6 (Sat).' };
			if (!match(hr, /^[0-9]{1,2}$/) || +hr > 23) return { ok: false, error: 'Hour must be 0 to 23.' };
			if (!match(mn, /^[0-9]{1,2}$/) || +mn > 59) return { ok: false, error: 'Minute must be 0 to 59.' };

			const raw = readfile(CRON_FILE) ?? '';
			const kept = [];
			for (let line in split(raw, '\n')) {
				if (index(line, CRON_TAG) >= 0) continue;
				if (length(trim(line))) push(kept, line);
			}
			if (en)
				push(kept, `${+mn} ${+hr} * * ${freq == 'weekly' ? dow : '*'} /sbin/reboot ${CRON_TAG}`);
			const content = length(kept) ? (join('\n', kept) + '\n') : '';
			const cmd = `mkdir -p /etc/crontabs; printf '%s' ${sh_quote(content)} > ${CRON_FILE}; /etc/init.d/cron reload >/dev/null 2>&1 || /etc/init.d/cron restart >/dev/null 2>&1`;
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: en, freq, dow, hour: `${+hr}`, min: `${+mn}` };
		}
	},

	restore_backup: {
		call: function() {
			const p = '/tmp/absnet-backup.tar.gz';
			const ph_chk = popen(`test -s ${p} && tar -tzf ${p} 2>/dev/null`, 'r');
			if (!ph_chk) return { ok: false, error: 'Uploaded backup file not found.' };
			const list = ph_chk.read('all') ?? '';
			const rc = ph_chk.close();
			if (rc != 0 || index(list, 'etc/config/') < 0 || index(list, '..') >= 0) {
				const ph_rm = popen(`rm -f ${p}`, 'r'); if (ph_rm) ph_rm.close();
				return { ok: false, error: 'Invalid backup archive (expected a router config .tar.gz).' };
			}
			const ph = popen(`(sleep 1; /sbin/sysupgrade -r ${p} && rm -f ${p} && /sbin/reboot) >/dev/null 2>&1 &`, 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	set_wan_web: {
		args: { ipv4: false, ipv6: false },
		call: function(req) {
			const a = req.args ?? {};
			const v4 = !!a.ipv4;
			const v6 = !!a.ipv6;
			if ((v4 || v6) && !root_has_password())
				return { ok: false, error: 'Set a root password before enabling WAN web login.' };

			const uf = cursor(); uf.load('firewall');
			for (let pair in [ [ 4, v4 ], [ 6, v6 ] ]) {
				const n = pair[0];
				const want = pair[1];
				const sid = `cortex_wan_web${n}`;
				if (!want) {
					if (uf.get('firewall', sid)) uf.delete('firewall', sid);
					continue;
				}
				if (!uf.get('firewall', sid)) uf.set('firewall', sid, 'rule');
				uf.set('firewall', sid, 'name', `Allow-Cortex-Web-WAN-IPv${n}`);
				uf.set('firewall', sid, 'src', 'wan');
				uf.set('firewall', sid, 'proto', 'tcp');
				uf.set('firewall', sid, 'dest_port', '80 443');
				uf.set('firewall', sid, 'family', `ipv${n}`);
				uf.set('firewall', sid, 'target', 'ACCEPT');
				uf.delete('firewall', sid, 'enabled');
			}
			uf.commit('firewall');
			const uuh = cursor(); uuh.load('uhttpd');
			if (uuh.get('uhttpd', 'main')) {
				const want_rfc = (v4 || v6) ? '0' : '1';
				if (uuh.get('uhttpd', 'main', 'rfc1918_filter') != want_rfc) {
					uuh.set('uhttpd', 'main', 'rfc1918_filter', want_rfc);
					uuh.commit('uhttpd');
					const uh = popen('/etc/init.d/uhttpd reload >/dev/null 2>&1 &', 'r');
					if (uh) uh.close();
				}
			}
			const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true, ipv4: v4, ipv6: v6 };
		}
	},

	set_gpon_id: {
		args: {
			serial: 'string',
			ploam: 'string',
			hwver: 'string',
			oui: 'string',
			loid: 'string',
			loidpw: 'string',
			clear_ploam: false,
			clear_loidpw: false
		},
		call: function(req) {
			if (!access('/etc/config/g2425g-gpon'))
				return { ok: false, error: 'GPON identity config is not present on this firmware.' };
			const a = req.args ?? {};
			const serial = uc(trim(`${a.serial ?? ''}`));
			const ploam = `${a.ploam ?? ''}`;
			const hwver = trim(`${a.hwver ?? ''}`);
			const oui = uc(trim(`${a.oui ?? ''}`));
			const loid = trim(`${a.loid ?? ''}`);
			const loidpw = `${a.loidpw ?? ''}`;

			if (length(serial) && !match(serial, /^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$/))
				return { ok: false, error: 'ONU Serial must be 4 letters/digits followed by 8 hex digits (e.g. ALCL1234ABCD).' };
			if (length(ploam) && !match(ploam, /^[\x20-\x7e]{1,36}$/) && !match(ploam, /^[0-9A-Fa-f]{1,72}$/))
				return { ok: false, error: 'PLOAM password must be up to 36 ASCII characters or 72 hex digits.' };
			if (length(hwver) && !match(hwver, /^[A-Za-z0-9._-]{1,14}$/))
				return { ok: false, error: 'Hardware Version must be up to 14 letters, digits, dots, dashes, or underscores.' };
			if (length(oui) && !match(oui, /^[0-9A-Fa-f]{6}$/))
				return { ok: false, error: 'OUI must be exactly 6 hexadecimal digits.' };
			if (length(loid) && !match(loid, /^[\x21-\x7e]{1,24}$/))
				return { ok: false, error: 'LOID must be up to 24 printable characters with no spaces.' };
			if (length(loidpw) && !match(loidpw, /^[\x20-\x7e]{1,12}$/))
				return { ok: false, error: 'LOID password must be up to 12 printable characters.' };

			const u = cursor(); u.load('g2425g-gpon');
			if (!u.get('g2425g-gpon', 'identity')) u.set('g2425g-gpon', 'identity', 'identity');
			if (length(serial)) u.set('g2425g-gpon', 'identity', 'serial', serial);
			else u.delete('g2425g-gpon', 'identity', 'serial');
			if (length(hwver)) u.set('g2425g-gpon', 'identity', 'hw_version', hwver);
			else u.delete('g2425g-gpon', 'identity', 'hw_version');
			if (length(oui)) u.set('g2425g-gpon', 'identity', 'oui', oui);
			else u.delete('g2425g-gpon', 'identity', 'oui');
			if (length(loid)) u.set('g2425g-gpon', 'identity', 'loid', loid);
			else u.delete('g2425g-gpon', 'identity', 'loid');
			if (a.clear_ploam) u.delete('g2425g-gpon', 'identity', 'ploam_password');
			else if (length(ploam)) u.set('g2425g-gpon', 'identity', 'ploam_password', ploam);
			if (a.clear_loidpw) u.delete('g2425g-gpon', 'identity', 'loid_password');
			else if (length(loidpw)) u.set('g2425g-gpon', 'identity', 'loid_password', loidpw);
			u.commit('g2425g-gpon');

			const cmd = 'chmod 600 /etc/config/g2425g-gpon 2>/dev/null; ([ -x /etc/init.d/g2425g-omci ] && /etc/init.d/g2425g-omci reload; [ -x /etc/init.d/g2425g-fibre ] && /etc/init.d/g2425g-fibre reload; [ -x /etc/init.d/g2425g-cwmp ] && /etc/init.d/g2425g-cwmp reload) >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, serial, hwver, oui, loid };
		}
	},

	flash_firmware: {
		args: { action: 'string', keep_settings: true },
		call: function(req) {
			const a = req.args ?? {};
			const p = '/tmp/absnet-firmware.bin';
			const act = lc(trim(`${a.action ?? 'verify'}`));
			if (act == 'cancel') {
				unlink(p);
				return { ok: true };
			}
			if (act == 'verify')
				return verify_firmware_img(p);
			if (act == 'flash') {
				const v = verify_firmware_img(p);
				if (!v.ok) return v;
				const keep = (a.keep_settings !== false);
				const fargs = keep ? `-v ${sh_quote(p)}` : `-n -v ${sh_quote(p)}`;
				const ph = popen(`/sbin/start-stop-daemon -S -b -x /sbin/sysupgrade -- ${fargs} >/dev/null 2>&1`, 'r');
				const rc = ph ? ph.close() : 1;
				if (rc != 0)
					return { ok: false, error: 'Failed to start sysupgrade.' };
				return { ok: true, flashing: true, keep_settings: keep, sha256: v.sha256 };
			}
			return { ok: false, error: 'Invalid action (use verify, flash, or cancel).' };
		}
	},

	factory_reset: {
		args: { confirm: 'string' },
		call: function(req) {
			if (trim(`${req?.args?.confirm ?? ''}`) != 'RESET')
				return { ok: false, error: 'Type RESET to confirm factory reset.' };
			const ph = popen('(sleep 1; /sbin/firstboot -y && /sbin/reboot) >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	set_smart_wifi: {
		args: { band_steering: true, kv_roaming: true, fast_roaming: false },
		call: function(req) { return feat.set_smart_wifi(req.args ?? {}); }
	},

	set_guest_wifi: {
		args: { enabled: false, ssid: 'string', key: 'string', encryption: 'string', band: 'string', maxassoc: 'string', isolate: true, duration_hours: 0 },
		call: function(req) { return feat.set_guest_wifi(req.args ?? {}, false); }
	},

	set_wifi_schedule: {
		args: { enabled: false, off_time: 'string', on_time: 'string' },
		call: function(req) { return feat.set_wifi_schedule(req.args ?? {}); }
	},

	set_family_filter: {
		args: { mode: 'string', adblock_lite: false },
		call: function(req) { return feat.set_family_filter(req.args ?? {}, true); }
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
	},

	set_sqm: {
		args: { enabled: false, interface: 'string', down_mbps: 0, up_mbps: 0 },
		call: function(req) {
			if (!access('/etc/config/sqm'))
				return { ok: false, error: 'SQM QoS package is not installed on this firmware.' };
			const a = req.args ?? {};
			const en = !!a.enabled;
			const us = cursor(); us.load('sqm');
			let qsid = null;
			us.foreach('sqm', 'queue', (s) => { if (!qsid) qsid = s['.name']; });
			if (!qsid) { qsid = 'eth1'; us.set('sqm', qsid, 'queue'); }

			let iface = trim(`${a.interface ?? ''}`);
			if (!length(iface) || iface == 'auto')
				iface = read_sqm_cfg().auto_iface;
			if (!match(iface, /^[a-z0-9._-]{1,20}$/))
				return { ok: false, error: 'Invalid WAN interface name for SQM.' };

			const down = +(a.down_mbps ?? 0);
			const up = +(a.up_mbps ?? 0);
			if (en && (down < 1 || down > 1000 || up < 1 || up > 1000))
				return { ok: false, error: 'SQM Download & Upload speeds must be 1 to 1000 Mbps.' };

			us.set('sqm', qsid, 'enabled', en ? '1' : '0');
			us.set('sqm', qsid, 'interface', iface);
			if (down > 0) us.set('sqm', qsid, 'download', `${int(down * 1000)}`);
			if (up > 0) us.set('sqm', qsid, 'upload', `${int(up * 1000)}`);
			us.set('sqm', qsid, 'qdisc', 'cake');
			us.set('sqm', qsid, 'script', 'piece_of_cake.qos');
			us.set('sqm', qsid, 'linklayer', 'none');
			us.commit('sqm');

			// CAKE cannot shape packets bypassed to EN7528 Hardware PPE; disable/restore offload cleanly
			const uf = cursor(); uf.load('firewall');
			uf.set('firewall', '@defaults[0]', 'flow_offloading', en ? '0' : '1');
			uf.set('firewall', '@defaults[0]', 'flow_offloading_hw', en ? '0' : '1');
			uf.commit('firewall');

			const cmd = en
				? '/etc/init.d/firewall reload >/dev/null 2>&1; /etc/init.d/sqm enable >/dev/null 2>&1; /etc/init.d/sqm restart >/dev/null 2>&1 &'
				: '/etc/init.d/sqm stop >/dev/null 2>&1; /etc/init.d/sqm disable >/dev/null 2>&1; /etc/init.d/firewall reload >/dev/null 2>&1 &';
			const ph = popen(cmd, 'r');
			if (ph) ph.close();
			return { ok: true, enabled: en, interface: iface, down_mbps: int(down), up_mbps: int(up), ppe_hw: !en };
		}
	},

	nas_set: {
		args: { enabled: false, access: 'string', password: 'string', readonly: false },
		call: function(req) {
			if (!access('/usr/sbin/cortex-nas'))
				return { ok: false, error: 'USB file sharing is not installed.' };
			const a = req.args ?? {};
			const acc = lc(trim(`${a.access ?? 'password'}`));
			if (acc != 'password' && acc != 'guest')
				return { ok: false, error: 'Access mode must be password or guest.' };
			const pw = `${a.password ?? ''}`;
			if (length(pw) && (length(pw) < 8 || length(pw) > 64 || feat.has_ctrl(pw)))
				return { ok: false, error: 'NAS password must be 8 to 64 printable characters.' };

			const c = cursor(); c.load('cortex-nas');
			if (!c.get('cortex-nas', 'main')) c.set('cortex-nas', 'main', 'settings');
			c.set('cortex-nas', 'main', 'enabled', a.enabled ? '1' : '0');
			c.set('cortex-nas', 'main', 'access', acc);
			if (length(pw)) c.set('cortex-nas', 'main', 'password', pw);
			c.set('cortex-nas', 'main', 'readonly', a.readonly ? '1' : '0');
			c.save('cortex-nas');
			c.commit('cortex-nas');

			const ph = popen('/usr/sbin/cortex-nas sync >/dev/null 2>&1', 'r');
			if (ph) ph.close();
			return { ok: true };
		}
	},

	nas_eject: {
		args: { device: 'string' },
		call: function(req) {
			if (!access('/usr/sbin/cortex-nas'))
				return { ok: false, error: 'USB file sharing is not installed.' };
			const d = trim(`${req?.args?.device ?? ''}`);
			if (!match(d, /^\/dev\/sd[a-z]+[0-9]*$/))
				return { ok: false, error: 'Invalid USB storage partition.' };
			const ph = popen(`/usr/sbin/cortex-nas eject ${feat.sh_quote(d)} 2>/dev/null`, 'r');
			const out = ph ? (ph.read('all') ?? '') : '';
			if (ph) ph.close();
			try {
				const r = json(out);
				if (type(r) == 'object') return r;
			} catch (e) {}
			return { ok: false, error: 'Could not safely eject USB drive.' };
		}
	}
};

return { 'absnet.root': methods };
