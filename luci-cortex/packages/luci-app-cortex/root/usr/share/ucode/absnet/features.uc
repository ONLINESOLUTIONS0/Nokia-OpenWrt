// Shared backend features for ABSNet Simple Mode (root) and Customer Portal (admin),
// plus /usr/libexec/absnet-sync. Hardware-aware for Nokia G-2425G-A (EN7528, 231 MB RAM).
'use strict';

import { readfile, writefile, popen, access, stat, rename, unlink } from 'fs';
import { connect } from 'ubus';
import { cursor } from 'uci';

export const SSID_PREFIX = 'ABSNet-';
export const CRON_FILE = '/etc/crontabs/root';
export const NFT_POST_FILE = '/usr/share/nftables.d/ruleset-post/90-absnet-controls.nft';
export const LED_FLAG = '/var/run/leds-off';
export const MAX_CAPS = 16;

const ALLOWED_ENC = [ 'psk2', 'sae-mixed', 'sae' ];
const DAY_NAMES = [ 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday' ];
const DAY_SHORT = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const ALLOWED_GUEST_DUR = [ 0, 2, 4, 8, 24 ];

export function sh_quote(s) {
	return "'" + replace(`${s ?? ''}`, /'/g, "'\\''") + "'";
}

export function as_list(v) {
	if (type(v) == 'array') return v;
	if (type(v) == 'string' && length(trim(v))) return [ trim(v) ];
	return [];
}

export function has_ctrl(s) {
	for (let i = 0; i < length(s); i++) {
		const c = ord(s, i);
		if (c < 32 || c == 127) return true;
	}
	return false;
}

export function valid_mac(m) {
	return !!match(`${m ?? ''}`, /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/);
}

export function norm_mac(m) {
	return uc(trim(`${m ?? ''}`));
}

export function valid_ipv4(ip) {
	const m = match(`${ip ?? ''}`, /^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$/);
	if (!m) return false;
	for (let i = 1; i <= 4; i++) {
		const n = +m[i];
		if (n < 0 || n > 255) return false;
	}
	return true;
}

function valid_hhmm(s) {
	const m = match(trim(`${s ?? ''}`), /^([0-9]{1,2}):([0-9]{2})$/);
	if (!m) return null;
	const h = +m[1], mn = +m[2];
	if (h < 0 || h > 23 || mn < 0 || mn > 59) return null;
	return sprintf('%02d:%02d', h, mn);
}

function hhmm_mins(s) {
	const p = split(s, ':');
	return (+p[0] * 60) + (+p[1]);
}

function update_cron_tags(tag_map) {
	const raw = readfile(CRON_FILE) ?? '';
	const kept = [];
	const remove_tags = keys(tag_map);
	for (let line in split(raw, '\n')) {
		const t = trim(line);
		if (!length(t)) continue;
		let skip = false;
		for (let tag in remove_tags) {
			if (index(line, tag) >= 0) { skip = true; break; }
		}
		if (!skip) push(kept, line);
	}
	let added = false;
	for (let tag in remove_tags) {
		const val = tag_map[tag];
		if (type(val) == 'array') {
			for (let item in val) {
				if (length(trim(item))) { push(kept, `${item} ${tag}`); added = true; }
			}
		} else if (type(val) == 'string' && length(trim(val))) {
			push(kept, `${val} ${tag}`);
			added = true;
		}
	}
	const out = length(kept) ? (join('\n', kept) + '\n') : '';
	if (out == raw) return false;
	const cmd = `mkdir -p /etc/crontabs; printf '%s' ${sh_quote(out)} > ${CRON_FILE}; ${added ? '/etc/init.d/cron enabled || /etc/init.d/cron enable; ' : ''}/etc/init.d/cron reload >/dev/null 2>&1 || /etc/init.d/cron restart >/dev/null 2>&1`;
	const ph = popen(cmd, 'r');
	if (ph) ph.close();
	return true;
}

export function read_hw_load() {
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
	const load_raw = trim(readfile('/proc/loadavg') ?? '0 0 0');
	const load1 = split(load_raw, /[ \t]+/)[0] ?? '0.00';

	const uf = cursor(); uf.load('firewall');
	const fw_def = uf.get_all('firewall', '@defaults[0]') ?? {};
	const ppe_cfg = (fw_def.flow_offloading == '1' && fw_def.flow_offloading_hw == '1');

	const uc_ = cursor(); uc_.load('cortex');
	let capped_count = 0;
	uc_.foreach('cortex', 'dev_limit', (s) => {
		if (s.enabled != '0' && (+(s.down_mbps ?? 0) > 0 || +(s.up_mbps ?? 0) > 0))
			capped_count++;
	});
	const us = cursor();
	const sqm_on = access('/etc/config/sqm') ? (us.load('sqm'), (() => {
		let on = false;
		us.foreach('sqm', 'queue', (q) => { if (q.enabled == '1') on = true; });
		return on;
	})()) : false;

	return {
		cpu_load: load1,
		mem_total_mb: int(tot / 1024),
		mem_avail_mb: int(avail / 1024),
		mem_pct: tot > 0 ? int(((tot - avail) * 100) / tot) : 0,
		ppe_hw: ppe_cfg,
		sqm_active: sqm_on,
		capped_count
	};
}

// ==================== 1. SMART BAND STEERING & ROAMING ====================
export function get_smart_wifi() {
	const us = cursor(); us.load('usteer');
	let usteer_cfg = {};
	us.foreach('usteer', 'usteer', (s) => { usteer_cfg = s; });
	const usteer_uci_en = (usteer_cfg.enabled ?? '1') != '0';
	const ph = popen('pidof usteerd >/dev/null 2>&1', 'r');
	const usteer_running = ph ? (ph.close() == 0) : false;

	const uw = cursor(); uw.load('wireless');
	let kv = false, ft = false;
	for (let sid in [ 'default_radio0', 'default_radio1' ]) {
		const w = uw.get_all('wireless', sid);
		if (!w) continue;
		if (w.ieee80211k == '1' || w.bss_transition == '1') kv = true;
		if (w.ieee80211r == '1') ft = true;
	}
	const steered = !!(usteer_uci_en && (+(usteer_cfg.band_steering_threshold ?? 0) > 0 || usteer_cfg.assoc_steering == '1'));
	return {
		available: !!access('/etc/config/usteer'),
		band_steering: steered && (usteer_running || usteer_uci_en),
		running: usteer_running,
		kv_roaming: kv,
		fast_roaming: ft
	};
}

export function set_smart_wifi(a) {
	if (!access('/etc/config/usteer'))
		return { ok: false, error: 'usteer package is not installed.' };
	const bs = !!a.band_steering;
	const kv = !!(a.kv_roaming || bs);
	const ft = !!a.fast_roaming;

	const us = cursor(); us.load('usteer');
	let sid = null;
	us.foreach('usteer', 'usteer', (s) => { if (!sid) sid = s['.name']; });
	if (!sid) sid = us.add('usteer', 'usteer');
	us.set('usteer', sid, 'network', 'lan');
	us.set('usteer', sid, 'enabled', bs ? '1' : '0');
	us.set('usteer', sid, 'local_mode', '0');
	us.set('usteer', sid, 'syslog', '1');
	if (bs) {
		us.set('usteer', sid, 'band_steering_threshold', '5');
		us.set('usteer', sid, 'load_balancing_threshold', '0');
		us.set('usteer', sid, 'aggressiveness', '1');
		us.set('usteer', sid, 'roam_scan_snr', '-70');
		us.set('usteer', sid, 'roam_trigger_snr', '-72');
		us.set('usteer', sid, 'signal_diff_threshold', '8');
		us.set('usteer', sid, 'band_steering_min_snr', '-75');
	}
	us.commit('usteer');

	const uw = cursor(); uw.load('wireless');
	let wifi_changed = false;
	for (let ap in [ 'default_radio0', 'default_radio1' ]) {
		if (!uw.get('wireless', ap)) continue;
		const w = uw.get_all('wireless', ap) ?? {};
		const old_kv = (w.ieee80211k == '1' && w.bss_transition == '1');
		const old_ft = (w.ieee80211r == '1');
		if (old_kv != kv) {
			if (kv) {
				uw.set('wireless', ap, 'ieee80211k', '1');
				uw.set('wireless', ap, 'bss_transition', '1');
			} else {
				uw.delete('wireless', ap, 'ieee80211k');
				uw.delete('wireless', ap, 'bss_transition');
			}
			wifi_changed = true;
		}
		if (old_ft != ft) {
			if (ft) {
				uw.set('wireless', ap, 'ieee80211r', '1');
				uw.set('wireless', ap, 'ft_psk_generate_local', '1');
				uw.set('wireless', ap, 'ft_over_ds', '0');
			} else {
				uw.delete('wireless', ap, 'ieee80211r');
				uw.delete('wireless', ap, 'ft_psk_generate_local');
				uw.delete('wireless', ap, 'ft_over_ds');
			}
			wifi_changed = true;
		}
	}
	if (wifi_changed) uw.commit('wireless');

	const cmd = `${bs ? '/etc/init.d/usteer enable >/dev/null 2>&1; /etc/init.d/usteer restart >/dev/null 2>&1' : '/etc/init.d/usteer stop >/dev/null 2>&1; /etc/init.d/usteer disable >/dev/null 2>&1'}${wifi_changed ? '; /sbin/wifi reload >/dev/null 2>&1' : ''} &`;
	const ph = popen(cmd, 'r');
	if (ph) ph.close();
	return { ok: true, band_steering: bs, kv_roaming: kv, fast_roaming: ft };
}

// ==================== 2. ISOLATED GUEST WI-FI & WI-FI SCHEDULE ====================
function pick_guest_subnet(un) {
	const lan_ip = `${un.get('network', 'lan', 'ipaddr') ?? '192.168.1.254'}`;
	if (index(lan_ip, '192.168.99.') == 0) return '192.168.199.1';
	return '192.168.99.1';
}

export function get_guest_wifi() {
	const uw = cursor(); uw.load('wireless');
	const g2 = uw.get_all('wireless', 'abs_guest_2g');
	const g5 = uw.get_all('wireless', 'abs_guest_5g');
	const uc_ = cursor(); uc_.load('cortex');
	const gs = uc_.get_all('cortex', 'guest') ?? {};
	const un = cursor(); un.load('network');
	const subnet = `${un.get('network', 'abs_guest', 'ipaddr') ?? pick_guest_subnet(un)}`;

	const on2 = !!(g2 && g2.disabled != '1');
	const on5 = !!(g5 && g5.disabled != '1');
	const ref = g2 || g5 || {};
	const band = (g2 && g5 && on2 && on5) ? 'both'
		: (g5 && on5 && !on2) ? '5g'
		: (g2 && g5 && !on2 && !on5) ? `${gs.band ?? 'both'}`
		: '2g';
	const exp = +(gs.expires_at ?? 0) || 0;
	const now = time();
	const remaining_min = (exp > now) ? int((exp - now + 59) / 60) : 0;

	return {
		configured: !!(g2 || g5),
		enabled: on2 || on5,
		ssid: `${ref.ssid ?? `${SSID_PREFIX}Guest`}`,
		key: `${ref.key ?? ''}`,
		encryption: `${ref.encryption ?? 'sae-mixed'}`,
		band,
		maxassoc: `${ref.maxassoc ?? '16'}`,
		isolate: ref.isolate != '0',
		subnet,
		duration_hours: +(gs.duration_hours ?? 0) || 0,
		remaining_min
	};
}

export function set_guest_wifi(a, enforce_prefix) {
	const en = !!a.enabled;
	const ssid_in = trim(`${a.ssid ?? ''}`);
	let ssid = ssid_in;
	if (enforce_prefix) {
		const sfx = (index(ssid_in, SSID_PREFIX) == 0) ? substr(ssid_in, length(SSID_PREFIX)) : ssid_in;
		const clean_sfx = length(sfx) ? sfx : 'Guest';
		if (length(clean_sfx) < 1 || length(clean_sfx) > (32 - length(SSID_PREFIX)) || has_ctrl(clean_sfx))
			return { ok: false, error: 'Guest Wi-Fi name after ABSNet- must be 1 to 25 printable characters.' };
		ssid = SSID_PREFIX + clean_sfx;
	} else {
		if (!length(ssid)) ssid = `${SSID_PREFIX}Guest`;
		if (length(ssid) > 32 || has_ctrl(ssid))
			return { ok: false, error: 'Guest Wi-Fi name must be 1 to 32 printable characters.' };
	}

	const key = `${a.key ?? ''}`;
	if (en && (length(key) < 8 || length(key) > 63 || has_ctrl(key)))
		return { ok: false, error: 'Guest Wi-Fi password must be 8 to 63 printable characters.' };
	if (length(key) && (length(key) < 8 || length(key) > 63 || has_ctrl(key)))
		return { ok: false, error: 'Guest Wi-Fi password must be 8 to 63 printable characters.' };

	const enc = `${a.encryption ?? 'sae-mixed'}`;
	if (index(ALLOWED_ENC, enc) < 0)
		return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

	const band = lc(trim(`${a.band ?? 'both'}`));
	if (index([ '2g', '5g', 'both' ], band) < 0)
		return { ok: false, error: 'Band must be 2g, 5g, or both.' };

	const ma_raw = trim(`${a.maxassoc ?? '16'}`);
	if (length(ma_raw) && (!match(ma_raw, /^[0-9]{1,2}$/) || +ma_raw < 1 || +ma_raw > 64))
		return { ok: false, error: 'Max guest clients must be 1 to 64 (or leave blank).' };

	const dur = +(a.duration_hours ?? 0);
	if (index(ALLOWED_GUEST_DUR, dur) < 0)
		return { ok: false, error: 'Guest auto-off timer must be 0, 2, 4, 8, or 24 hours.' };

	// 1. Ensure isolated network, bridge, DHCP & firewall zone exist cleanly
	const un = cursor(); un.load('network');
	let net_changed = false;
	const guest_ip = `${un.get('network', 'abs_guest', 'ipaddr') ?? pick_guest_subnet(un)}`;
	if (!un.get('network', 'br_guest')) {
		un.set('network', 'br_guest', 'device');
		un.set('network', 'br_guest', 'name', 'br-guest');
		un.set('network', 'br_guest', 'type', 'bridge');
		un.set('network', 'br_guest', 'bridge_empty', '1');
		net_changed = true;
	}
	if (!un.get('network', 'abs_guest')) {
		un.set('network', 'abs_guest', 'interface');
		un.set('network', 'abs_guest', 'device', 'br-guest');
		un.set('network', 'abs_guest', 'proto', 'static');
		un.set('network', 'abs_guest', 'ipaddr', guest_ip);
		un.set('network', 'abs_guest', 'netmask', '255.255.255.0');
		net_changed = true;
	}
	if (net_changed) un.commit('network');

	const ud = cursor(); ud.load('dhcp');
	if (!ud.get('dhcp', 'abs_guest')) {
		ud.set('dhcp', 'abs_guest', 'dhcp');
		ud.set('dhcp', 'abs_guest', 'interface', 'abs_guest');
		ud.set('dhcp', 'abs_guest', 'start', '50');
		ud.set('dhcp', 'abs_guest', 'limit', '150');
		ud.set('dhcp', 'abs_guest', 'leasetime', '6h');
		ud.set('dhcp', 'abs_guest', 'dhcpv4', 'server');
		ud.commit('dhcp');
		net_changed = true;
	}

	const uf = cursor(); uf.load('firewall');
	let fw_changed = false;
	if (!uf.get('firewall', 'abs_guest_zone')) {
		uf.set('firewall', 'abs_guest_zone', 'zone');
		uf.set('firewall', 'abs_guest_zone', 'name', 'guest');
		uf.set('firewall', 'abs_guest_zone', 'network', [ 'abs_guest' ]);
		uf.set('firewall', 'abs_guest_zone', 'input', 'REJECT');
		uf.set('firewall', 'abs_guest_zone', 'output', 'ACCEPT');
		uf.set('firewall', 'abs_guest_zone', 'forward', 'REJECT');
		fw_changed = true;
	}
	if (!uf.get('firewall', 'abs_guest_wan')) {
		uf.set('firewall', 'abs_guest_wan', 'forwarding');
		uf.set('firewall', 'abs_guest_wan', 'src', 'guest');
		uf.set('firewall', 'abs_guest_wan', 'dest', 'wan');
		fw_changed = true;
	}
	if (!uf.get('firewall', 'abs_guest_dhcp')) {
		uf.set('firewall', 'abs_guest_dhcp', 'rule');
		uf.set('firewall', 'abs_guest_dhcp', 'name', 'Allow-Guest-DHCP');
		uf.set('firewall', 'abs_guest_dhcp', 'src', 'guest');
		uf.set('firewall', 'abs_guest_dhcp', 'proto', 'udp');
		uf.set('firewall', 'abs_guest_dhcp', 'dest_port', '67-68');
		uf.set('firewall', 'abs_guest_dhcp', 'target', 'ACCEPT');
		fw_changed = true;
	}
	if (!uf.get('firewall', 'abs_guest_dns')) {
		uf.set('firewall', 'abs_guest_dns', 'rule');
		uf.set('firewall', 'abs_guest_dns', 'name', 'Allow-Guest-DNS');
		uf.set('firewall', 'abs_guest_dns', 'src', 'guest');
		uf.set('firewall', 'abs_guest_dns', 'proto', 'tcp udp');
		uf.set('firewall', 'abs_guest_dns', 'dest_port', '53');
		uf.set('firewall', 'abs_guest_dns', 'target', 'ACCEPT');
		fw_changed = true;
	}
	const redir_on = uf.get('firewall', 'cortex_dns_redirect', 'enabled') == '1';
	if (!uf.get('firewall', 'abs_guest_dns_redir')) {
		uf.set('firewall', 'abs_guest_dns_redir', 'redirect');
		uf.set('firewall', 'abs_guest_dns_redir', 'name', 'Redirect-Guest-DNS');
		uf.set('firewall', 'abs_guest_dns_redir', 'src', 'guest');
		uf.set('firewall', 'abs_guest_dns_redir', 'src_dport', '53');
		uf.set('firewall', 'abs_guest_dns_redir', 'dest_port', '53');
		uf.set('firewall', 'abs_guest_dns_redir', 'proto', 'tcp udp');
		uf.set('firewall', 'abs_guest_dns_redir', 'family', 'any');
		uf.set('firewall', 'abs_guest_dns_redir', 'target', 'DNAT');
		uf.set('firewall', 'abs_guest_dns_redir', 'reflection', '0');
		uf.set('firewall', 'abs_guest_dns_redir', 'enabled', redir_on ? '1' : '0');
		fw_changed = true;
	}
	if (!uf.get('firewall', 'abs_guest_dot_blk')) {
		uf.set('firewall', 'abs_guest_dot_blk', 'rule');
		uf.set('firewall', 'abs_guest_dot_blk', 'name', 'Block-Guest-DoT');
		uf.set('firewall', 'abs_guest_dot_blk', 'src', 'guest');
		uf.set('firewall', 'abs_guest_dot_blk', 'dest', 'wan');
		uf.set('firewall', 'abs_guest_dot_blk', 'dest_port', '853');
		uf.set('firewall', 'abs_guest_dot_blk', 'proto', 'tcp udp');
		uf.set('firewall', 'abs_guest_dot_blk', 'family', 'any');
		uf.set('firewall', 'abs_guest_dot_blk', 'target', 'REJECT');
		uf.set('firewall', 'abs_guest_dot_blk', 'enabled', redir_on ? '1' : '0');
		fw_changed = true;
	}
	if (fw_changed) uf.commit('firewall');

	// 2. Configure Guest Wi-Fi AP(s) on radio0 / radio1
	const uw = cursor(); uw.load('wireless');
	const has_r0 = !!uw.get('wireless', 'radio0');
	const has_r1 = !!uw.get('wireless', 'radio1');
	const specs = [];
	if (has_r0) push(specs, [ 'abs_guest_2g', 'radio0', en && (band == '2g' || band == 'both') ]);
	if (has_r1) push(specs, [ 'abs_guest_5g', 'radio1', en && (band == '5g' || band == 'both') ]);

	for (let sp in specs) {
		const sid = sp[0], dev = sp[1], ap_on = sp[2];
		if (!uw.get('wireless', sid)) uw.set('wireless', sid, 'wifi-iface');
		uw.set('wireless', sid, 'device', dev);
		uw.set('wireless', sid, 'network', 'abs_guest');
		uw.set('wireless', sid, 'mode', 'ap');
		uw.set('wireless', sid, 'ssid', ssid);
		uw.set('wireless', sid, 'encryption', enc);
		if (length(key)) uw.set('wireless', sid, 'key', key);
		uw.set('wireless', sid, 'isolate', a.isolate === false ? '0' : '1');
		if (length(ma_raw)) uw.set('wireless', sid, 'maxassoc', `${+ma_raw}`);
		else uw.delete('wireless', sid, 'maxassoc');
		if (ap_on) uw.delete('wireless', sid, 'disabled');
		else uw.set('wireless', sid, 'disabled', '1');
	}
	uw.commit('wireless');

	// 3. Persist auto-expire timer cleanly
	const uc_ = cursor(); uc_.load('cortex');
	if (!uc_.get('cortex', 'guest')) uc_.set('cortex', 'guest', 'guest');
	uc_.set('cortex', 'guest', 'band', band);
	uc_.set('cortex', 'guest', 'duration_hours', `${dur}`);
	const exp_at = (en && dur > 0) ? (time() + (dur * 3600)) : 0;
	if (exp_at > 0) uc_.set('cortex', 'guest', 'expires_at', `${exp_at}`);
	else uc_.delete('cortex', 'guest', 'expires_at');
	uc_.commit('cortex');

	update_cron_tags({ '# ABSNET-GUEST-OFF': exp_at > 0 ? '*/5 * * * * /usr/libexec/absnet-sync' : '' });

	const cmd = `${net_changed ? '/etc/init.d/network reload >/dev/null 2>&1; /etc/init.d/dnsmasq reload >/dev/null 2>&1; ' : ''}${fw_changed ? '/etc/init.d/firewall reload >/dev/null 2>&1; ' : ''}/sbin/wifi reload >/dev/null 2>&1 &`;
	const ph = popen(cmd, 'r');
	if (ph) ph.close();
	return { ok: true, enabled: en, ssid, subnet: guest_ip };
}

export function get_wifi_schedule() {
	const raw = readfile(CRON_FILE) ?? '';
	let off_h = '23', off_m = '30', on_h = '06', on_m = '30', off_found = false, on_found = false;
	for (let line in split(raw, '\n')) {
		if (index(line, '# ABSNET-WIFI-OFF') >= 0) {
			const m = match(trim(line), /^([0-9]{1,2})[ \t]+([0-9]{1,2})[ \t]/);
			if (m) { off_m = sprintf('%02d', +m[1]); off_h = sprintf('%02d', +m[2]); off_found = true; }
		} else if (index(line, '# ABSNET-WIFI-ON') >= 0) {
			const m = match(trim(line), /^([0-9]{1,2})[ \t]+([0-9]{1,2})[ \t]/);
			if (m) { on_m = sprintf('%02d', +m[1]); on_h = sprintf('%02d', +m[2]); on_found = true; }
		}
	}
	return {
		enabled: off_found && on_found,
		off_time: `${off_h}:${off_m}`,
		on_time: `${on_h}:${on_m}`
	};
}

export function set_wifi_schedule(a) {
	const en = !!a.enabled;
	if (!en) {
		update_cron_tags({ '# ABSNET-WIFI-OFF': '', '# ABSNET-WIFI-ON': '' });
		return { ok: true, enabled: false };
	}
	const off_t = valid_hhmm(a.off_time);
	const on_t = valid_hhmm(a.on_time);
	if (!off_t || !on_t || off_t == on_t)
		return { ok: false, error: 'Enter distinct HH:MM Wi-Fi Off and On times.' };

	const op = split(off_t, ':'), np = split(on_t, ':');
	const off_cmd = `${+op[1]} ${+op[0]} * * * uci -q set wireless.radio0.disabled=1; uci -q set wireless.radio1.disabled=1; uci commit wireless; /sbin/wifi reload >/dev/null 2>&1`;
	const on_cmd = `${+np[1]} ${+np[0]} * * * uci -q delete wireless.radio0.disabled; uci -q delete wireless.radio1.disabled; uci commit wireless; /sbin/wifi reload >/dev/null 2>&1`;
	update_cron_tags({ '# ABSNET-WIFI-OFF': off_cmd, '# ABSNET-WIFI-ON': on_cmd });
	return { ok: true, enabled: true, off_time: off_t, on_time: on_t };
}

// ==================== 3. FAMILY SAFE DNS / ADBLOCK LITE ====================
export function get_family_filter(is_root) {
	const uc_ = cursor(); uc_.load('cortex');
	const doh_on = uc_.get('cortex', 'doh', 'enabled') != '0';
	const uh = cursor(); uh.load('https-dns-proxy');
	let urls = [];
	uh.foreach('https-dns-proxy', 'https-dns-proxy', (s) => {
		if (s.resolver_url) push(urls, lc(`${s.resolver_url}`));
	});
	const joined = join(' ', urls);
	let mode = 'off';
	if (doh_on) {
		if (index(joined, 'family') >= 0) mode = 'family';
		else if (index(joined, 'adguard') >= 0 || index(joined, 'security.cloudflare') >= 0) mode = 'adblock';
		else mode = 'standard_doh';
	}
	const uf = cursor(); uf.load('firewall');
	const redirect_dns = uf.get('firewall', 'cortex_dns_redirect', 'enabled') == '1';

	let adblock_lite = false;
	if (is_root && access('/etc/config/adblock-fast')) {
		const ua = cursor(); ua.load('adblock-fast');
		adblock_lite = (ua.get('adblock-fast', 'config', 'enabled') == '1');
	}
	return { mode, doh_enabled: doh_on, redirect_dns, adblock_lite };
}

export function set_family_filter(a, is_root) {
	const mode = lc(trim(`${a.mode ?? 'off'}`));
	if (index([ 'off', 'adblock', 'family' ], mode) < 0)
		return { ok: false, error: 'Filter mode must be off, adblock, or family.' };

	const uc_ = cursor(); uc_.load('cortex');
	if (!uc_.get('cortex', 'doh')) uc_.set('cortex', 'doh', 'doh');
	uc_.set('cortex', 'doh', 'enabled', mode == 'off' ? '0' : '1');
	uc_.commit('cortex');

	if (access('/etc/config/https-dns-proxy')) {
		const uh = cursor(); uh.load('https-dns-proxy');
		const sids = [];
		uh.foreach('https-dns-proxy', 'https-dns-proxy', (s) => push(sids, s['.name']));
		while (length(sids) < 2) {
			const ns = uh.add('https-dns-proxy', 'https-dns-proxy');
			uh.set('https-dns-proxy', ns, 'listen_port', `${5053 + length(sids)}`);
			push(sids, ns);
		}
		if (mode == 'adblock') {
			uh.set('https-dns-proxy', sids[0], 'resolver_url', 'https://dns.adguard-dns.com/dns-query');
			uh.set('https-dns-proxy', sids[0], 'bootstrap_dns', '94.140.14.14,94.140.15.15,2a10:50c0::ad1:ff,2a10:50c0::ad2:ff');
			uh.set('https-dns-proxy', sids[1], 'resolver_url', 'https://security.cloudflare-dns.com/dns-query');
			uh.set('https-dns-proxy', sids[1], 'bootstrap_dns', '1.1.1.2,1.0.0.2,2606:4700:4700::1112,2606:4700:4700::1002');
		} else if (mode == 'family') {
			uh.set('https-dns-proxy', sids[0], 'resolver_url', 'https://family.cloudflare-dns.com/dns-query');
			uh.set('https-dns-proxy', sids[0], 'bootstrap_dns', '1.1.1.3,1.0.0.3,2606:4700:4700::1113,2606:4700:4700::1003');
			uh.set('https-dns-proxy', sids[1], 'resolver_url', 'https://family.adguard-dns.com/dns-query');
			uh.set('https-dns-proxy', sids[1], 'bootstrap_dns', '94.140.14.15,94.140.15.16,2a10:50c0::bad1:ff,2a10:50c0::bad2:ff');
		} else {
			uh.set('https-dns-proxy', sids[0], 'resolver_url', 'https://cloudflare-dns.com/dns-query');
			uh.set('https-dns-proxy', sids[0], 'bootstrap_dns', '1.1.1.1,1.0.0.1,2606:4700:4700::1111,2606:4700:4700::1001');
			uh.set('https-dns-proxy', sids[1], 'resolver_url', 'https://dns.google/dns-query');
			uh.set('https-dns-proxy', sids[1], 'bootstrap_dns', '8.8.8.8,8.8.4.4,2001:4860:4860::8888,2001:4860:4860::8844');
		}
		uh.commit('https-dns-proxy');
	}

	const redir = (mode != 'off');
	const uf = cursor(); uf.load('firewall');
	let fw_changed = false;
	for (let rsid in [ 'cortex_dns_redirect', 'cortex_dot_block', 'abs_guest_dns_redir', 'abs_guest_dot_blk' ]) {
		if (uf.get('firewall', rsid)) {
			uf.set('firewall', rsid, 'enabled', redir ? '1' : '0');
			fw_changed = true;
		}
	}
	if (fw_changed) uf.commit('firewall');

	let adb_cmd = '';
	if (is_root && a.adblock_lite != null && access('/etc/config/adblock-fast')) {
		const want_adb = !!a.adblock_lite;
		const hw = read_hw_load();
		if (want_adb && hw.mem_avail_mb < 45)
			return { ok: false, error: `Low free RAM (${hw.mem_avail_mb} MB available). Using DoH filter instead is recommended.` };
		const ua = cursor(); ua.load('adblock-fast');
		ua.set('adblock-fast', 'config', 'enabled', want_adb ? '1' : '0');
		if (want_adb) {
			ua.foreach('adblock-fast', 'file_url', (f) => {
				const nm = lc(`${f.name ?? ''}`);
				const keep_lite = (index(nm, 'adaway') >= 0 || index(nm, 'yoyo') >= 0);
				ua.set('adblock-fast', f['.name'], 'enabled', keep_lite ? '1' : '0');
			});
		}
		ua.commit('adblock-fast');
		adb_cmd = want_adb
			? '/etc/init.d/adblock-fast enable >/dev/null 2>&1; /etc/init.d/adblock-fast restart >/dev/null 2>&1;'
			: '/etc/init.d/adblock-fast stop >/dev/null 2>&1; /etc/init.d/adblock-fast disable >/dev/null 2>&1;';
	}

	const cmd = `${fw_changed ? '/etc/init.d/firewall reload >/dev/null 2>&1; ' : ''}/etc/init.d/cortex-doh reload >/dev/null 2>&1${redir ? '; /etc/init.d/https-dns-proxy restart >/dev/null 2>&1' : ''}${length(adb_cmd) ? `; ${adb_cmd}` : ''} &`;
	const ph = popen(cmd, 'r');
	if (ph) ph.close();
	return { ok: true, mode, redirect_dns: redir };
}

// ==================== 4. DEVICE SCHEDULES & SPEED LIMITS ====================
function resolve_known_ip(mac) {
	const ml = lc(norm_mac(mac));
	const ud = cursor(); ud.load('dhcp');
	let ip = '';
	ud.foreach('dhcp', 'host', (h) => {
		const hm = lc(`${type(h.mac) == 'array' ? h.mac[0] : (h.mac ?? '')}`);
		if (hm == ml && valid_ipv4(h.ip)) ip = `${h.ip}`;
	});
	if (length(ip)) return ip;

	const raw = readfile('/tmp/dhcp.leases') ?? '';
	for (let line in split(raw, '\n')) {
		const p = split(trim(line), /[ \t]+/);
		if (length(p) >= 3 && lc(p[1]) == ml && valid_ipv4(p[2]))
			return p[2];
	}
	const ph = popen('ip -4 neigh show 2>/dev/null', 'r');
	if (ph) {
		for (let line = ph.read('line'); length(line); line = ph.read('line')) {
			const m = match(trim(line), /^([0-9.]+)[ \t]+.*lladdr[ \t]+([0-9a-fA-F:]{17})[ \t]+([A-Z]+)/);
			if (m && lc(m[2]) == ml && m[3] != 'FAILED') { ip = m[1]; break; }
		}
		ph.close();
	}
	return ip;
}

function pin_dhcp_ip(mac, ip) {
	const mu = norm_mac(mac);
	if (!valid_mac(mu) || !valid_ipv4(ip)) return;
	const ud = cursor(); ud.load('dhcp');
	let found = null;
	ud.foreach('dhcp', 'host', (h) => {
		const hm = uc(`${type(h.mac) == 'array' ? h.mac[0] : (h.mac ?? '')}`);
		if (hm == mu) found = h;
	});
	if (found && found.ip == ip) return;
	const sid = found ? found['.name'] : ud.add('dhcp', 'host');
	if (!found) ud.set('dhcp', sid, 'name', 'cap_' + replace(lc(mu), /:/g, ''));
	ud.set('dhcp', sid, 'mac', mu);
	ud.set('dhcp', sid, 'ip', ip);
	ud.commit('dhcp');
	const ph = popen('/etc/init.d/dnsmasq reload >/dev/null 2>&1 &', 'r');
	if (ph) ph.close();
}

function schedule_active_now(s, lt) {
	if (s.enabled == '0') return false;
	const start_t = valid_hhmm(s.start);
	const stop_t = valid_hhmm(s.stop);
	if (!start_t || !stop_t || start_t == stop_t) return false;
	const now_min = (lt.hour * 60) + lt.min;
	const sm = hhmm_mins(start_t);
	const em = hhmm_mins(stop_t);
	const days = as_list(s.days);
	let day_set = null;
	if (length(days)) {
		day_set = {};
		for (let d in days) {
			if (DAY_SHORT[d] != null) day_set[DAY_SHORT[d]] = true;
		}
	}
	const today = lt.wday; // 0 = Sun
	const yday = (today + 6) % 7;

	if (sm < em) {
		if (day_set && !day_set[today]) return false;
		return now_min >= sm && now_min < em;
	}
	// Overnight window: [sm..24:00) on listed day, [00:00..em) on day after listed day
	if (now_min >= sm) return !day_set || !!day_set[today];
	if (now_min < em) return !day_set || !!day_set[yday];
	return false;
}

export function get_device_controls() {
	const uc_ = cursor(); uc_.load('cortex');
	const lt = localtime();
	const schedules = [];
	uc_.foreach('cortex', 'dev_schedule', (s) => {
		push(schedules, {
			sid: s['.name'],
			mac: norm_mac(s.mac),
			name: `${s.name ?? ''}`,
			start: `${s.start ?? '23:00'}`,
			stop: `${s.stop ?? '06:00'}`,
			days: length(as_list(s.days)) ? as_list(s.days) : [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ],
			enabled: s.enabled != '0',
			active_now: schedule_active_now(s, lt)
		});
	});
	const limits = [];
	uc_.foreach('cortex', 'dev_limit', (s) => {
		push(limits, {
			sid: s['.name'],
			mac: norm_mac(s.mac),
			ip: `${s.ip ?? ''}`,
			down_mbps: +(s.down_mbps ?? 0) || 0,
			up_mbps: +(s.up_mbps ?? 0) || 0,
			enabled: s.enabled != '0'
		});
	});
	return { schedules, limits };
}

export function sync_controls(force_fw_reload) {
	const uc_ = cursor(); uc_.load('cortex');
	const lt = localtime();
	const blk_macs = [];
	const blk_seen = {};
	const blk_ips = [];
	const ip_seen = {};
	const cron_lines = [];
	const point_seen = {};

	uc_.foreach('cortex', 'dev_schedule', (s) => {
		if (s.enabled == '0') return;
		const mac = lc(norm_mac(s.mac));
		if (!valid_mac(mac)) return;
		const start_t = valid_hhmm(s.start);
		const stop_t = valid_hhmm(s.stop);
		if (!start_t || !stop_t || start_t == stop_t) return;

		for (let t in [ start_t, stop_t ]) {
			if (!point_seen[t]) {
				point_seen[t] = true;
				const p = split(t, ':');
				push(cron_lines, `${+p[1]} ${+p[0]} * * * /usr/libexec/absnet-sync`);
			}
		}
		if (schedule_active_now(s, lt)) {
			if (!blk_seen[mac]) {
				blk_seen[mac] = true;
				push(blk_macs, mac);
			}
			const ip = resolve_known_ip(mac);
			if (valid_ipv4(ip) && !ip_seen[ip]) {
				ip_seen[ip] = true;
				push(blk_ips, ip);
			}
		}
	});

	update_cron_tags({ '# ABSNET-SCHED': cron_lines });

	const caps = [];
	const cap_ips = [];
	const cap_seen = {};
	uc_.foreach('cortex', 'dev_limit', (s) => {
		if (s.enabled == '0') return;
		const down = +(s.down_mbps ?? 0) || 0;
		const up = +(s.up_mbps ?? 0) || 0;
		if (down <= 0 && up <= 0) return;
		const mac = norm_mac(s.mac);
		const ip = valid_ipv4(s.ip) ? `${s.ip}` : resolve_known_ip(mac);
		if (!valid_ipv4(ip)) return;
		if (cap_seen[ip] || length(caps) >= MAX_CAPS) return;
		cap_seen[ip] = true;
		push(caps, { ip, down, up });
		push(cap_ips, ip);
	});

	const lines = [];
	if (length(blk_macs) || length(caps)) {
		push(lines, '# Auto-generated by ABSNet OS (bedtime schedules & per-device QoS)');
		push(lines, 'add chain inet fw4 absnet_fwd_ctrl');
		push(lines, 'flush chain inet fw4 absnet_fwd_ctrl');
		if (length(blk_macs)) {
			push(lines, `add set inet fw4 absnet_blk_mac { type ether_addr; elements = { ${join(', ', blk_macs)} }; }`);
			push(lines, 'add rule inet fw4 absnet_fwd_ctrl ether saddr @absnet_blk_mac drop');
			if (length(blk_ips)) {
				push(lines, `add set inet fw4 absnet_blk_ip4 { type ipv4_addr; elements = { ${join(', ', blk_ips)} }; }`);
				push(lines, 'add rule inet fw4 absnet_fwd_ctrl ip daddr @absnet_blk_ip4 drop');
			}
		}
		if (length(caps)) {
			push(lines, `add set inet fw4 absnet_cap4 { type ipv4_addr; elements = { ${join(', ', cap_ips)} }; }`);
			for (let c in caps) {
				if (c.up > 0) {
					const kbps = int(c.up * 125);
					const br = kbps > 512 ? 256 : (kbps > 64 ? int(kbps / 2) : 32);
					push(lines, `add rule inet fw4 absnet_fwd_ctrl ip saddr ${c.ip} limit rate over ${kbps} kbytes/second burst ${br} kbytes drop`);
				}
				if (c.down > 0) {
					const kbps = int(c.down * 125);
					const br = kbps > 512 ? 256 : (kbps > 64 ? int(kbps / 2) : 32);
					push(lines, `add rule inet fw4 absnet_fwd_ctrl ip daddr ${c.ip} limit rate over ${kbps} kbytes/second burst ${br} kbytes drop`);
				}
			}
			push(lines, 'add rule inet fw4 absnet_fwd_ctrl ct state vmap { established : accept, related : accept, invalid : drop }');
		}
		push(lines, 'add rule inet fw4 absnet_fwd_ctrl return');
		if (length(caps)) {
			push(lines, 'insert rule inet fw4 forward position 0 ip daddr @absnet_cap4 jump absnet_fwd_ctrl');
			push(lines, 'insert rule inet fw4 forward position 0 ip saddr @absnet_cap4 jump absnet_fwd_ctrl');
		}
		if (length(blk_macs)) {
			if (length(blk_ips))
				push(lines, 'insert rule inet fw4 forward position 0 ip daddr @absnet_blk_ip4 drop');
			push(lines, 'insert rule inet fw4 forward position 0 ether saddr @absnet_blk_mac drop');
		}
	}

	const next_txt = length(lines) ? (join('\n', lines) + '\n') : '';
	const prev_txt = readfile(NFT_POST_FILE) ?? '';
	const changed = (next_txt != prev_txt);
	if (changed || !access(NFT_POST_FILE)) {
		popen('mkdir -p /usr/share/nftables.d/ruleset-post', 'r')?.close();
		writefile(NFT_POST_FILE, next_txt);
	}
	if (changed || force_fw_reload) {
		const ph = popen('/etc/init.d/firewall reload >/dev/null 2>&1 &', 'r');
		if (ph) ph.close();
	}
	return { active_blocks: length(blk_macs), active_caps: length(caps), fw_reloaded: !!(changed || force_fw_reload) };
}

export function set_device_schedule(a) {
	const mac = norm_mac(a.mac);
	if (!valid_mac(mac))
		return { ok: false, error: 'Invalid MAC address. Use AA:BB:CC:DD:EE:FF.' };
	const start_t = valid_hhmm(a.start ?? '23:00');
	const stop_t = valid_hhmm(a.stop ?? '06:00');
	if (!start_t || !stop_t || start_t == stop_t)
		return { ok: false, error: 'Enter distinct Start and Stop HH:MM times.' };
	const en = (a.enabled !== false);
	const name = trim(`${a.name ?? ''}`);
	if (length(name) > 40 || has_ctrl(name))
		return { ok: false, error: 'Invalid device label.' };

	const days = [];
	const seen = {};
	for (let d in as_list(a.days)) {
		const ds = substr(trim(`${d}`), 0, 3);
		const canon = length(ds) == 3 ? (uc(substr(ds, 0, 1)) + lc(substr(ds, 1, 2))) : '';
		if (DAY_SHORT[canon] != null && !seen[canon]) { seen[canon] = true; push(days, canon); }
	}
	if (!length(days)) {
		for (let d in [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ]) push(days, d);
	}

	const uc_ = cursor(); uc_.load('cortex');
	let sid = 'ds_' + replace(lc(mac), /:/g, '');
	uc_.set('cortex', sid, 'dev_schedule');
	uc_.set('cortex', sid, 'mac', mac);
	if (length(name)) uc_.set('cortex', sid, 'name', name);
	uc_.set('cortex', sid, 'start', start_t);
	uc_.set('cortex', sid, 'stop', stop_t);
	uc_.set('cortex', sid, 'days', days);
	uc_.set('cortex', sid, 'enabled', en ? '1' : '0');
	uc_.commit('cortex');

	sync_controls(true);
	return { ok: true, sid, mac, start: start_t, stop: stop_t, enabled: en };
}

export function del_device_schedule(a) {
	const mac = norm_mac(a.mac);
	if (!valid_mac(mac)) return { ok: false, error: 'Invalid MAC address.' };
	const sid = 'ds_' + replace(lc(mac), /:/g, '');
	const uc_ = cursor(); uc_.load('cortex');
	if (uc_.get('cortex', sid)) {
		uc_.delete('cortex', sid);
		uc_.commit('cortex');
		sync_controls(true);
	}
	return { ok: true, mac };
}

export function set_device_limit(a) {
	const mac = norm_mac(a.mac);
	if (!valid_mac(mac))
		return { ok: false, error: 'Invalid MAC address. Use AA:BB:CC:DD:EE:FF.' };
	const down = +(a.down_mbps ?? 0);
	const up = +(a.up_mbps ?? 0);
	if (down < 0 || down > 1000 || up < 0 || up > 1000)
		return { ok: false, error: 'Speed limit must be 0 to 1000 Mbps (0 = unlimited).' };

	const sid = 'dl_' + replace(lc(mac), /:/g, '');
	const uc_ = cursor(); uc_.load('cortex');

	if (down <= 0 && up <= 0) {
		if (uc_.get('cortex', sid)) {
			uc_.delete('cortex', sid);
			uc_.commit('cortex');
			sync_controls(true);
		}
		return { ok: true, mac, down_mbps: 0, up_mbps: 0 };
	}

	let cnt = 0;
	uc_.foreach('cortex', 'dev_limit', (s) => {
		if (s['.name'] != sid && s.enabled != '0' && (+(s.down_mbps ?? 0) > 0 || +(s.up_mbps ?? 0) > 0)) cnt++;
	});
	if (cnt >= MAX_CAPS)
		return { ok: false, error: `Maximum ${MAX_CAPS} simultaneous speed-limited devices allowed to protect router CPU.` };

	let ip = trim(`${a.ip ?? ''}`);
	if (!valid_ipv4(ip)) ip = resolve_known_ip(mac);
	if (!valid_ipv4(ip))
		return { ok: false, error: 'Connect the device or assign a static LAN IP before setting a speed limit.' };

	// Pin static DHCP lease so limit survives device reconnects
	pin_dhcp_ip(mac, ip);

	uc_.set('cortex', sid, 'dev_limit');
	uc_.set('cortex', sid, 'mac', mac);
	uc_.set('cortex', sid, 'ip', ip);
	uc_.set('cortex', sid, 'down_mbps', `${int(down)}`);
	uc_.set('cortex', sid, 'up_mbps', `${int(up)}`);
	uc_.set('cortex', sid, 'enabled', '1');
	uc_.commit('cortex');

	sync_controls(true);
	return { ok: true, mac, ip, down_mbps: int(down), up_mbps: int(up) };
}

export function del_device_limit(a) {
	return set_device_limit({ mac: a.mac, down_mbps: 0, up_mbps: 0 });
}

// ==================== 5. SPEED TEST, LEDS, GUEST EXPIRE SYNC ====================
export function get_speedtest_status() {
	if (!access('/usr/sbin/cortex-speedtest'))
		return { installed: false, state: 'idle', history: [] };
	let cur = null;
	try { cur = json(readfile('/tmp/cortex-speedtest/status.json') ?? ''); } catch (e) { cur = null; }
	if (type(cur) != 'object') cur = { state: 'idle' };

	if (cur.state == 'running') {
		const pid = +(readfile('/tmp/cortex-speedtest/pid') ?? 0);
		const cmd = pid > 0 ? (readfile(`/proc/${pid}/cmdline`) ?? '') : '';
		if (pid > 0 && index(cmd, 'cortex-speedtest') < 0 && time() - (cur.updated ?? 0) > 15) {
			cur.state = 'failed';
			cur.error = 'Speed test stopped unexpectedly';
		}
	}

	const hist_raw = readfile('/etc/cortex/speedtest.jsonl') ?? '';
	const hist = [];
	for (let line in split(hist_raw, '\n')) {
		const t = trim(line);
		if (!length(t)) continue;
		try {
			const row = json(t);
			if (type(row) == 'object') push(hist, row);
		} catch (e) {}
	}
	const rev = [];
	for (let i = length(hist) - 1; i >= 0 && length(rev) < 5; i--)
		push(rev, hist[i]);

	return { installed: true, ...cur, history: rev };
}

export function start_speedtest() {
	if (!access('/usr/sbin/cortex-speedtest'))
		return { ok: false, error: 'Speed test tool is not installed.' };
	const st = get_speedtest_status();
	if (st.state == 'running')
		return { ok: true, running: true };
	const ph = popen('/usr/sbin/cortex-speedtest start --trigger manual >/tmp/absnet-st.log 2>&1', 'r');
	const out = ph ? trim(ph.read('all') ?? '') : '';
	const rc = ph ? ph.close() : 1;
	try {
		const r = json(out);
		if (type(r) == 'object') return r;
	} catch (e) {}
	return (rc == 0) ? { ok: true, started: true } : { ok: false, error: 'Could not start speed test (check Internet connection).' };
}

export function apply_leds_state(on) {
	const cur_off = !!access(LED_FLAG);
	if (on && cur_off) {
		popen('ACTION=pressed /etc/rc.button/lights_toggle >/dev/null 2>&1', 'r')?.close();
	} else if (!on && !cur_off) {
		popen('ACTION=pressed /etc/rc.button/lights_toggle >/dev/null 2>&1', 'r')?.close();
	}
}

export function get_leds() {
	const uc_ = cursor(); uc_.load('cortex');
	const lc_ = uc_.get_all('cortex', 'leds') ?? {};
	const raw = readfile(CRON_FILE) ?? '';
	let nh = '23', nm = '00', dh = '07', dm = '00', found_off = false, found_on = false;
	for (let line in split(raw, '\n')) {
		if (index(line, '# ABSNET-LED-OFF') >= 0) {
			const m = match(trim(line), /^([0-9]{1,2})[ \t]+([0-9]{1,2})[ \t]/);
			if (m) { nm = sprintf('%02d', +m[1]); nh = sprintf('%02d', +m[2]); found_off = true; }
		} else if (index(line, '# ABSNET-LED-ON') >= 0) {
			const m = match(trim(line), /^([0-9]{1,2})[ \t]+([0-9]{1,2})[ \t]/);
			if (m) { dm = sprintf('%02d', +m[1]); dh = sprintf('%02d', +m[2]); found_on = true; }
		}
	}
	return {
		on: !access(LED_FLAG),
		persistent_on: lc_.enabled != '0',
		night_enabled: found_off && found_on,
		off_time: `${nh}:${nm}`,
		on_time: `${dh}:${dm}`
	};
}

export function set_leds(a) {
	const on = (a.on !== false);
	const night = !!a.night_enabled;
	const off_t = valid_hhmm(a.off_time ?? '23:00');
	const on_t = valid_hhmm(a.on_time ?? '07:00');
	if (night && (!off_t || !on_t || off_t == on_t))
		return { ok: false, error: 'Enter distinct LED Off and On HH:MM times.' };

	const uc_ = cursor(); uc_.load('cortex');
	if (!uc_.get('cortex', 'leds')) uc_.set('cortex', 'leds', 'leds');
	uc_.set('cortex', 'leds', 'enabled', on ? '1' : '0');
	uc_.commit('cortex');

	apply_leds_state(on);

	if (night) {
		const op = split(off_t, ':'), np = split(on_t, ':');
		const off_cmd = `${+op[1]} ${+op[0]} * * * [ ! -e /var/run/leds-off ] && ACTION=pressed /etc/rc.button/lights_toggle >/dev/null 2>&1`;
		const on_cmd = `${+np[1]} ${+np[0]} * * * [ -e /var/run/leds-off ] && ACTION=pressed /etc/rc.button/lights_toggle >/dev/null 2>&1`;
		update_cron_tags({ '# ABSNET-LED-OFF': off_cmd, '# ABSNET-LED-ON': on_cmd });
	} else {
		update_cron_tags({ '# ABSNET-LED-OFF': '', '# ABSNET-LED-ON': '' });
	}
	return { ok: true, on, night_enabled: night };
}

export function sync_boot_and_timers() {
	// 1. Check guest Wi-Fi auto-expiry
	const uc_ = cursor(); uc_.load('cortex');
	const exp = +(uc_.get('cortex', 'guest', 'expires_at') ?? 0) || 0;
	if (exp > 0 && time() >= exp) {
		const uw = cursor(); uw.load('wireless');
		let changed = false;
		for (let sid in [ 'abs_guest_2g', 'abs_guest_5g' ]) {
			if (uw.get('wireless', sid) && uw.get('wireless', sid, 'disabled') != '1') {
				uw.set('wireless', sid, 'disabled', '1');
				changed = true;
			}
		}
		if (changed) uw.commit('wireless');
		uc_.delete('cortex', 'guest', 'expires_at');
		uc_.commit('cortex');
		update_cron_tags({ '# ABSNET-GUEST-OFF': '' });
		if (changed) popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r')?.close();
	}

	// 2. Restore persistent LED preference if set to Off
	const led_en = uc_.get('cortex', 'leds', 'enabled');
	if (led_en == '0' && !access(LED_FLAG))
		apply_leds_state(false);

	// 3. Recompute active bedtime blocks & per-device QoS nftables rules
	return sync_controls(false);
}

// =========================================================================
// Shared WAN / Ethernet WAN (lan1) / Bridge / Multi-WAN helpers (root + admin)
// =========================================================================

export const ALLOWED_SERVICES = [ 'INTERNET', 'TR069', 'VOICE', 'INTERNET_TR069', 'INTERNET_VOICE', 'TR069_VOICE', 'INTERNET_TR069_VOICE', 'OTHER' ];
export const LAN_PORTS = [ 'lan1', 'lan2', 'lan3', 'lan4' ];

export function is_bridge_proto(p) {
	return p == 'none';
}

export function valid_wan_iface(iface) {
	return iface == 'wan' || iface == 'wan2' || match(iface, /^wan2?_[a-z0-9_]{1,12}$/) != null;
}

export function ip_to_int(ip) {
	const p = split(`${ip}`, '.');
	if (length(p) != 4) return null;
	return ((+p[0] * 16777216) + (+p[1] * 65536) + (+p[2] * 256) + (+p[3]));
}

export function prefix_to_mask_int(bits) {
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

export function ip4_subnet_overlap(ip_a, mask_a, ip_b, mask_b) {
	if (!valid_ipv4(ip_a) || !valid_ipv4(ip_b))
		return false;
	const ia = ip_to_int(ip_a), ib = ip_to_int(ip_b);
	const ma = valid_ipv4(mask_a) ? ip_to_int(mask_a) : prefix_to_mask_int(match(`${mask_a ?? ''}`, /^[0-9]+$/) ? +mask_a : 24);
	const mb = valid_ipv4(mask_b) ? ip_to_int(mask_b) : prefix_to_mask_int(match(`${mask_b ?? ''}`, /^[0-9]+$/) ? +mask_b : 24);
	if (ia == null || ib == null || ma == null || mb == null)
		return false;
	const common = ma & mb;
	if (common == 0) return false;
	return ((ia & common) == (ib & common));
}

export function port_of_wan_cfg(un, name, live_obj) {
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

export function read_sys_mac(path) {
	const raw = lc(trim(readfile(path) ?? ''));
	return match(raw, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/) ? raw : '';
}

export function pick_bridge_mac(up_dev, used_macs) {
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

export function pick_wan_iface(un, port, service_type, vlan, mode) {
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

export function read_multiwan_cfg(un, live_info) {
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

export function read_ifaces_live(opt, un) {
	const live = {};
	const onu_st = opt?.onu_state ?? 'O1';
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

export function read_wan_rows(un, live_info, opt) {
	const onu_st = opt?.onu_state ?? 'O1';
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

export function queue_net_reload(opt) {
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

export function sync_multiwan_and_metrics(un, primary_iface) {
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

export function rebuild_bridge_members(un, uw, port_ov, wifi_ov, check_lockout) {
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

export function apply_wan_profile(a, opts) {
	a = a ?? {};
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

	if (mode == 'none' && opts?.verify_bridge_auth) {
		if (!opts.verify_bridge_auth(`${a.root_password ?? ''}`))
			return { ok: false, need_root: true, error: 'Incorrect root password. Bridge Mode was NOT saved.' };
	}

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

	return { ok: true, iface, port, device, mode, service_type, bridge_ports: bports, bridge_wifi: bwifi };
}

export function delete_wan_profile(raw_iface) {
	const iface = trim(`${raw_iface ?? ''}`);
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

export function apply_multiwan(raw_mode, raw_primary) {
	const mode = lc(trim(`${raw_mode ?? ''}`));
	const primary = trim(`${raw_primary ?? ''}`);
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
