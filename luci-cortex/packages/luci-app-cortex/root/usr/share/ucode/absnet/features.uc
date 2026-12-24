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
