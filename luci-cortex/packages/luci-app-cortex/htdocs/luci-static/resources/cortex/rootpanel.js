'use strict';
'require baseclass';
'require rpc';
'require dom';
'require ui';
'require cortex.qr as qr';
'require cortex.slot as slotMod';
'require cortex.update as updMod';
'require cortex.hw as hwMod';

/*
 * ABSNet Root Console — Nokia G-2425G-A–style streamlined super-admin UI.
 * Every sidebar section and sub-option maps directly to live router settings
 * via the root-only "absnet.root" rpcd plugin (zero legacy clutter).
 * Licensed to the public under the Apache License 2.0.
 */

const callAll = rpc.declare({ object: 'absnet.root', method: 'get_all', expect: { '': {} } });
const callSlot = rpc.declare({ object: 'g2425g.slot', method: 'status', expect: { '': {} } });
const callSetInet = rpc.declare({ object: 'absnet.root', method: 'set_internet', params: [ 'iface', 'port', 'service_type', 'vlan', 'pbit', 'mtu', 'nat', 'ip_mode', 'mode', 'username', 'password', 'service', 'ipaddr', 'netmask', 'gateway', 'dns1', 'dns2', 'bridge_ports', 'bridge_wifi' ], expect: { '': {} } });
const callDelInet = rpc.declare({ object: 'absnet.root', method: 'del_internet', params: [ 'iface' ], expect: { '': {} } });
const callSetMultiwan = rpc.declare({ object: 'absnet.root', method: 'set_multiwan', params: [ 'mode', 'primary' ], expect: { '': {} } });
const callSetPortBindings = rpc.declare({ object: 'absnet.root', method: 'set_port_bindings', params: [ 'ports', 'wifi' ], expect: { '': {} } });
const callSetWifi = rpc.declare({ object: 'absnet.root', method: 'set_wifi', params: [ 'sid', 'ssid', 'key', 'encryption', 'hidden', 'enabled', 'isolate', 'wmm', 'maxassoc', 'channel', 'htmode', 'txpower' ], expect: { '': {} } });
const callAddWifi = rpc.declare({ object: 'absnet.root', method: 'add_wifi', params: [ 'device', 'ssid', 'key', 'encryption', 'hidden', 'isolate', 'maxassoc' ], expect: { '': {} } });
const callDelWifi = rpc.declare({ object: 'absnet.root', method: 'del_wifi', params: [ 'sid' ], expect: { '': {} } });
const callSetLan = rpc.declare({ object: 'absnet.root', method: 'set_lan', params: [ 'ipaddr', 'netmask', 'dhcp_enabled', 'start', 'limit', 'leasetime', 'dns1', 'dns2' ], expect: { '': {} } });
const callAddFwd = rpc.declare({ object: 'absnet.root', method: 'add_portfwd', params: [ 'name', 'proto', 'src_dport', 'dest_ip', 'dest_port' ], expect: { '': {} } });
const callDelFwd = rpc.declare({ object: 'absnet.root', method: 'del_portfwd', params: [ 'sid' ], expect: { '': {} } });
const callSetMode = rpc.declare({ object: 'absnet.root', method: 'set_access_mode', params: [ 'mode' ], expect: { '': {} } });
const callDevAccess = rpc.declare({ object: 'absnet.root', method: 'set_device_access', params: [ 'mac', 'list', 'action' ], expect: { '': {} } });
const callAllowAll = rpc.declare({ object: 'absnet.root', method: 'allow_all_current', expect: { '': {} } });
const callSetDmz = rpc.declare({ object: 'absnet.root', method: 'set_dmz', params: [ 'enabled', 'ipaddr' ], expect: { '': {} } });
const callSetFw = rpc.declare({ object: 'absnet.root', method: 'set_firewall', params: [ 'syn_flood', 'allow_ping', 'flow_offloading', 'flow_offloading_hw' ], expect: { '': {} } });
const callSetTr069 = rpc.declare({ object: 'absnet.root', method: 'set_tr069', params: [ 'mode', 'url', 'username', 'password', 'periodic_enable', 'periodic_interval', 'verify_tls' ], expect: { '': {} } });
const callSetUpnp = rpc.declare({ object: 'absnet.root', method: 'set_upnp', params: [ 'enabled', 'enable_natpmp', 'secure_mode' ], expect: { '': {} } });
const callSetDdns = rpc.declare({ object: 'absnet.root', method: 'set_ddns', params: [ 'enabled', 'service_name', 'domain', 'username', 'password' ], expect: { '': {} } });
const callSetVoice = rpc.declare({ object: 'absnet.root', method: 'set_voice', params: [ 'enabled', 'registrar', 'registrar_port', 'user', 'password', 'display_name', 'transport' ], expect: { '': {} } });
const callSetSvc = rpc.declare({ object: 'absnet.root', method: 'set_service', params: [ 'ssh_enabled', 'ssh_port' ], expect: { '': {} } });
const callSetHost = rpc.declare({ object: 'absnet.root', method: 'set_hostname', params: [ 'hostname' ], expect: { '': {} } });
const callSetPw = rpc.declare({ object: 'absnet.root', method: 'set_password', params: [ 'user', 'password' ], expect: { '': {} } });
const callDiag = rpc.declare({ object: 'absnet.root', method: 'diag_run', params: [ 'tool', 'target', 'count' ], expect: { '': {} } });
const callLogs = rpc.declare({ object: 'absnet.root', method: 'get_logs', params: [ 'lines', 'filter' ], expect: { '': {} } });
const callRestartWifi = rpc.declare({ object: 'absnet.root', method: 'restart_wifi', expect: { '': {} } });
const callReboot = rpc.declare({ object: 'absnet.root', method: 'reboot', expect: { '': {} } });
const callTsStatus = rpc.declare({ object: 'absnet.root', method: 'tailscale_status', expect: { '': {} } });
const callTsToggle = rpc.declare({ object: 'absnet.root', method: 'tailscale_toggle', params: [ 'enable' ], expect: { '': {} } });
const callTsUp = rpc.declare({ object: 'absnet.root', method: 'tailscale_up', params: [ 'auth_key', 'advertise_routes', 'accept_routes', 'exit_node', 'hostname' ], expect: { '': {} } });
const callTsDown = rpc.declare({ object: 'absnet.root', method: 'tailscale_down', expect: { '': {} } });
const callTsLogout = rpc.declare({ object: 'absnet.root', method: 'tailscale_logout', expect: { '': {} } });
const callAddHost = rpc.declare({ object: 'absnet.root', method: 'add_dhcp_host', params: [ 'name', 'mac', 'ip' ], expect: { '': {} } });
const callDelHost = rpc.declare({ object: 'absnet.root', method: 'del_dhcp_host', params: [ 'sid' ], expect: { '': {} } });
const callSetDevName = rpc.declare({ object: 'absnet.root', method: 'set_device_name', params: [ 'mac', 'name' ], expect: { '': {} } });
const callSetTime = rpc.declare({ object: 'absnet.root', method: 'set_time', params: [ 'zonename', 'ntp_enabled', 'ntp_servers' ], expect: { '': {} } });
const callSetAutoReboot = rpc.declare({ object: 'absnet.root', method: 'set_auto_reboot', params: [ 'enabled', 'freq', 'dow', 'hour', 'min' ], expect: { '': {} } });
const callRestoreBackup = rpc.declare({ object: 'absnet.root', method: 'restore_backup', expect: { '': {} } });
const callSetWanWeb = rpc.declare({ object: 'absnet.root', method: 'set_wan_web', params: [ 'ipv4', 'ipv6' ], expect: { '': {} } });
const callSetGponId = rpc.declare({ object: 'absnet.root', method: 'set_gpon_id', params: [ 'serial', 'ploam', 'hwver', 'oui', 'loid', 'loidpw', 'clear_ploam', 'clear_loidpw' ], expect: { '': {} } });
const callFlashFirmware = rpc.declare({ object: 'absnet.root', method: 'flash_firmware', params: [ 'action', 'keep_settings' ], expect: { '': {} } });
const callFactoryReset = rpc.declare({ object: 'absnet.root', method: 'factory_reset', params: [ 'confirm' ], expect: { '': {} } });
const callSetSmartWifi = rpc.declare({ object: 'absnet.root', method: 'set_smart_wifi', params: [ 'band_steering', 'kv_roaming', 'fast_roaming' ], expect: { '': {} } });
const callSetGuestWifi = rpc.declare({ object: 'absnet.root', method: 'set_guest_wifi', params: [ 'enabled', 'ssid', 'key', 'encryption', 'band', 'maxassoc', 'isolate', 'duration_hours' ], expect: { '': {} } });
const callSetWifiSched = rpc.declare({ object: 'absnet.root', method: 'set_wifi_schedule', params: [ 'enabled', 'off_time', 'on_time' ], expect: { '': {} } });
const callSetFamilyFilter = rpc.declare({ object: 'absnet.root', method: 'set_family_filter', params: [ 'mode', 'adblock_lite' ], expect: { '': {} } });
const callSetDevSched = rpc.declare({ object: 'absnet.root', method: 'set_device_schedule', params: [ 'mac', 'name', 'start', 'stop', 'days', 'enabled' ], expect: { '': {} } });
const callDelDevSched = rpc.declare({ object: 'absnet.root', method: 'del_device_schedule', params: [ 'mac' ], expect: { '': {} } });
const callSetDevLimit = rpc.declare({ object: 'absnet.root', method: 'set_device_limit', params: [ 'mac', 'ip', 'down_mbps', 'up_mbps' ], expect: { '': {} } });
const callDelDevLimit = rpc.declare({ object: 'absnet.root', method: 'del_device_limit', params: [ 'mac' ], expect: { '': {} } });
const callSpeedStatus = rpc.declare({ object: 'absnet.root', method: 'speedtest_status', expect: { '': {} } });
const callSpeedStart = rpc.declare({ object: 'absnet.root', method: 'speedtest_start', expect: { '': {} } });
const callSetLeds = rpc.declare({ object: 'absnet.root', method: 'set_leds', params: [ 'on', 'night_enabled', 'off_time', 'on_time' ], expect: { '': {} } });
const callSetSqm = rpc.declare({ object: 'absnet.root', method: 'set_sqm', params: [ 'enabled', 'interface', 'down_mbps', 'up_mbps' ], expect: { '': {} } });
const callNasSet = rpc.declare({ object: 'absnet.root', method: 'nas_set', params: [ 'enabled', 'access', 'password', 'readonly' ], expect: { '': {} } });
const callNasEject = rpc.declare({ object: 'absnet.root', method: 'nas_eject', params: [ 'device' ], expect: { '': {} } });

const DAY_CODES = [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ];
let deferredPwaPrompt = null;
if (typeof window !== 'undefined' && window.addEventListener) {
	window.addEventListener('beforeinstallprompt', (e) => {
		e.preventDefault();
		deferredPwaPrompt = e;
	});
}

const TIMEZONES = [
	[ 'Asia/Kolkata', 'India (IST · UTC+5:30)' ],
	[ 'UTC', 'UTC (GMT0)' ],
	[ 'Asia/Dubai', 'Dubai / UAE (UTC+4)' ],
	[ 'Asia/Riyadh', 'Riyadh (UTC+3)' ],
	[ 'Asia/Singapore', 'Singapore (UTC+8)' ],
	[ 'Europe/London', 'London (GMT/BST)' ],
	[ 'America/New_York', 'New York (EST/EDT)' ]
];
const DAYS = [ 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday' ];

const SIMPLE_MENU = [
	{ id: 'overview', icon: 'gauge', label: 'Home', children: [] },
	{ id: 'internet', icon: 'globe', label: 'Internet', children: [] },
	{ id: 'wifi', icon: 'wifi', label: 'Wi-Fi', children: [] },
	{ id: 'devices', icon: 'monitor-smartphone', label: 'Devices', children: [] },
	{ id: 'lanports', icon: 'network', label: 'LAN & Ports', children: [] },
	{ id: 'tailscale', icon: 'waypoints', label: 'Tailscale', children: [] },
	{ id: 'tr069', icon: 'shield', label: 'TR-069 / ACS', children: [] },
	{ id: 'voice', icon: 'phone', label: 'Voice (VoIP)', children: [] },
	{ id: 'system', icon: 'server-cog', label: 'System', children: [] }
];

const MENU = [
	{ id: 'overview', icon: 'gauge', label: 'Overview', children: [] },
	{ id: 'status', icon: 'activity', label: 'Status', children: [
		[ 'device', 'Device Info' ],
		[ 'wan', 'WAN & PON' ],
		[ 'optics', 'Optics' ],
		[ 'lanwifi', 'LAN & Wi-Fi' ],
		[ 'stats', 'Statistics' ]
	] },
	{ id: 'network', icon: 'network', label: 'Network', children: [
		[ 'wan', 'WAN' ],
		[ 'lan', 'LAN' ],
		[ 'wifi', 'Wi-Fi' ]
	] },
	{ id: 'security', icon: 'shield', label: 'Security', children: [
		[ 'access', 'Access Control' ],
		[ 'fwd', 'Port Forwarding' ],
		[ 'dmz', 'DMZ' ],
		[ 'firewall', 'Firewall' ]
	] },
	{ id: 'application', icon: 'layout-grid', label: 'Application', children: [
		[ 'tr069', 'TR-069' ],
		[ 'upnp', 'UPnP' ],
		[ 'ddns', 'DDNS' ],
		[ 'voice', 'Voice (VoIP)' ],
		[ 'tailscale', 'Tailscale' ]
	] },
	{ id: 'maintenance', icon: 'settings', label: 'Maintenance', children: [
		[ 'device', 'Password & Device' ],
		[ 'lednas', 'LED & USB NAS' ],
		[ 'ssh', 'SSH Access' ],
		[ 'diag', 'Diagnostics' ],
		[ 'logs', 'Logs' ],
		[ 'backup', 'Backup & Reboot' ]
	] }
];

const SERVICES = [
	[ 'INTERNET', 'INTERNET' ],
	[ 'TR069', 'TR069' ],
	[ 'VOICE', 'VOICE' ],
	[ 'INTERNET_TR069', 'INTERNET + TR069' ],
	[ 'INTERNET_VOICE', 'INTERNET + VOICE' ],
	[ 'TR069_VOICE', 'TR069 + VOICE' ],
	[ 'INTERNET_TR069_VOICE', 'INTERNET + TR069 + VOICE' ],
	[ 'OTHER', 'OTHER' ]
];

const DDNS_PROVIDERS = [
	[ 'dyndns.org', 'DynDNS' ],
	[ 'no-ip.com', 'No-IP' ],
	[ 'duckdns.org', 'DuckDNS' ],
	[ 'freedns.afraid.org', 'FreeDNS (afraid.org)' ],
	[ 'cloudflare.com-v4', 'Cloudflare' ],
	[ 'changeip.com', 'ChangeIP' ]
];

const PRESETS = [
	[ 'CCTV / NVR', 'tcp', '37777', '37777' ],
	[ 'Web (HTTP)', 'tcp', '80', '80' ],
	[ 'Web (HTTPS)', 'tcp', '443', '443' ],
	[ 'Remote (RDP)', 'tcp', '3389', '3389' ],
	[ 'Game Server', 'tcp udp', '27015', '27015' ]
];

const CH_2G = [ 'auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13' ];
const CH_5G = [ 'auto', '36', '40', '44', '48', '52', '56', '60', '64', '149', '153', '157', '161', '165' ];
const HT_2G = [ 'HT20', 'HT40' ];
const HT_5G = [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ];

function fmtUptime(s) {
	s = +s || 0;
	const d = Math.floor(s / 86400);
	const h = Math.floor((s % 86400) / 3600);
	const m = Math.floor((s % 3600) / 60);
	if (d > 0) return `${d}d ${h}h ${m}m`;
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
}

function fmtKb(kb) {
	kb = +kb || 0;
	if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
	return `${kb} KB`;
}

function fmtBytes(b) {
	b = +b || 0;
	if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
	if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
	if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
	return `${b} B`;
}

function fmtNum(v, d) {
	if (v == null || v === '') return '-';
	const n = Number(v);
	return isFinite(n) ? n.toFixed(d) : String(v);
}

function pwStrength(pw) {
	if (!pw || pw.length < 8) return { pct: 18, cls: 'weak', label: _('Too short') };
	let score = 1;
	if (pw.length >= 10) score++;
	if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
	if (/\d/.test(pw)) score++;
	if (/[^A-Za-z0-9]/.test(pw)) score++;
	if (score >= 4) return { pct: 100, cls: 'strong', label: _('Strong') };
	if (score >= 3) return { pct: 68, cls: 'good', label: _('Good') };
	return { pct: 40, cls: 'fair', label: _('Fair') };
}

function sigLabel(dbm) {
	if (dbm == null) return { txt: 'Wi-Fi', cls: 'wifi' };
	if (dbm >= -60) return { txt: `Excellent (${dbm} dBm)`, cls: 'strong' };
	if (dbm >= -72) return { txt: `Good (${dbm} dBm)`, cls: 'wifi' };
	return { txt: `Fair (${dbm} dBm)`, cls: 'fair' };
}

function ic(name) {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	const use = document.createElementNS(ns, 'use');
	svg.setAttribute('class', 'cx-icon');
	svg.setAttribute('aria-hidden', 'true');
	const media = document.body.getAttribute('data-media') || '/luci-static/cortex';
	use.setAttribute('href', `${media}/icons.svg?v=${L.env.resource_version}#i-${name}`);
	svg.appendChild(use);
	return svg;
}

function copyText(text, okCb) {
	if (navigator.clipboard && navigator.clipboard.writeText)
		return navigator.clipboard.writeText(text).then(okCb).catch(() => {});
	const ta = document.createElement('textarea');
	ta.value = text;
	ta.style.position = 'fixed';
	ta.style.opacity = '0';
	document.body.appendChild(ta);
	ta.select();
	try { document.execCommand('copy'); okCb(); } catch (e) {}
	ta.remove();
}

function syncHeaderPill(online, ip) {
	const pill = document.getElementById('abs-hdr-net');
	if (!pill) return;
	pill.hidden = false;
	pill.className = `abs-hdr-net is-${online ? 'ok' : 'off'}`;
	pill.textContent = online ? (ip ? `Online · ${ip}` : 'Online') : 'Offline';
}

function kvRow(k, v) {
	return E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ k ]), E('strong', {}, [ v ]) ]);
}

function togRow(chk, label) {
	return E('label', { 'class': 'abc-tog' }, [ chk, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ label ]) ]);
}

return baseclass.extend({
	load() {
		return Promise.all([
			callAll().catch(() => null),
			slotMod.status().catch(() => null),
			callTsStatus().catch(() => null),
			hwMod.gpon().catch(() => null),
			hwMod.gponStatus().catch(() => null),
			updMod.status().catch(() => null)
		]);
	},

	render([ data, slot, ts, gponHw, gponSt, upd ], mode) {
		this.d = data || { system: {}, optical: {}, ifstats: [], wan_status: {}, wan_rows: [], lan: {}, ports: [], radios: [], wifi: [], portfwds: [], access: { mode: 'blacklist', blacklist: [], whitelist: [] }, security: { dmz: {}, firewall: {} }, clients: [], tr069: {}, apps: { upnp: {}, ddns: {}, voice: {} }, services: {}, wan_web: { ipv4: false, ipv6: false }, gpon_id: { available: false } };
		this.slot = slot || null;
		this.ts = ts || { installed: false };
		this.gponHw = gponHw || null;
		this.gponSt = gponSt || null;
		this.upd = upd || null;
		this.simple = (mode !== 'advanced');
		this.tab = 'overview';
		this.sub = '';
		this.simpleLanSub = 'lan';
		this.simpleSysSub = 'status';
		this.expanded = 'overview';
		this.devQuery = '';
		this.listTab = 'blacklist';
		this.wanSel = (this.d.wan_status?.port == 'lan1' || this.d.wan_status?.iface == 'wan2') ? 'lan1' : 'pon0';
		this.wanEdit = null;
		this.diagOut = '';
		this.diagMeta = '';
		this.logLines = null;
		this.logFilter = '';

		document.body.classList.add('abs-root-clean');

		this.sideHead = E('div', { 'class': 'abc-side-head' });
		this.nav = E('nav', { 'class': 'abc-tabs nk-nav', 'role': 'tablist', 'aria-label': _('Navigation') });
		this.sidebar = E('aside', { 'class': 'abc-sidebar nk-sidebar' }, [
			this.sideHead,
			this.nav,
			E('div', { 'class': 'abc-side-foot' }, [
				E('strong', {}, [ 'ABSNet OS' ]),
				E('span', {}, [ this.simple ? _('Simple Mode') : `${this.d.system?.model || 'ABSNet OS'} · ${_('Root')}` ])
			])
		]);
		this.headerMeta = E('div', { 'class': 'abc-subbar' });
		this.mobSub = E('div', { 'class': 'nk-mob-sub' });
		this.slotBanner = E('div', { 'class': 'abr-slot-banner', 'hidden': '' });
		this.body = E('div', { 'class': 'abc-body' });
		this.main = E('div', { 'class': 'abc-main' }, [ this.headerMeta, this.mobSub, this.slotBanner, this.body ]);
		this.root = E('div', { 'class': 'abc-wrap abc-shell abr-wrap' }, [ this.sidebar, this.main ]);

		this.drawHeader();
		this.drawNav();
		this.drawBody();
		return this.root;
	},

	toast(msg, ok) {
		ui.addNotification(null, E('p', {}, [ msg ]), ok ? 'info' : 'error');
	},

	menuList() {
		return this.simple ? SIMPLE_MENU : MENU;
	},

	sectionDef(id) {
		const list = this.menuList();
		return list.find((m) => m.id == id) || list[0];
	},

	go(tab, sub) {
		const def = this.sectionDef(tab);
		this.tab = def.id;
		this.expanded = def.id;
		if (def.children.length) {
			const valid = def.children.find(([ cid ]) => cid == sub);
			this.sub = valid ? sub : def.children[0][0];
		} else {
			this.sub = '';
		}
		if (this.simple) {
			if (tab == 'lanports' && sub) this.simpleLanSub = sub;
			if (tab == 'system' && sub) this.simpleSysSub = sub;
			if (this.tab == 'system' && this.simpleSysSub == 'diag' && this.logLines === null)
				this.fetchLogs();
		} else if (this.tab == 'maintenance' && this.sub == 'logs' && this.logLines === null) {
			this.fetchLogs();
		}
		this.drawHeader();
		this.drawNav();
		this.drawBody();
	},

	refreshAll() {
		return Promise.all([
			callAll().catch(() => null),
			slotMod.status().catch(() => null),
			callTsStatus().catch(() => null),
			hwMod.gpon().catch(() => null),
			hwMod.gponStatus().catch(() => null),
			updMod.status().catch(() => null)
		]).then(([ d, sl, ts, gponHw, gponSt, upd ]) => {
			if (d && d.ok) this.d = d;
			if (sl) this.slot = sl;
			if (ts) this.ts = ts;
			if (gponHw) this.gponHw = gponHw;
			if (gponSt) this.gponSt = gponSt;
			if (upd) this.upd = upd;
			this.drawHeader();
			this.drawBody();
		});
	},

	drawSlotBanner() {
		if (!this.slotBanner) return;
		if (this.slotBanner._tick) {
			window.clearInterval(this.slotBanner._tick);
			this.slotBanner._tick = null;
		}
		if (!slotMod.isTrial(this.slot)) {
			dom.content(this.slotBanner, []);
			this.slotBanner.hidden = true;
			return;
		}
		const msgEl = E('p', { 'class': 'abc-info-p', 'style': 'margin:4px 0 0' }, [ slotMod.countdown(this.slot) ]);
		const onSlotChange = (s) => {
			if (s) this.slot = s;
			this.drawHeader();
			this.drawBody();
		};
		dom.content(this.slotBanner, [
			E('div', { 'class': 'abc-card abc-bridge-box', 'style': 'margin-bottom:14px' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('triangle-alert'), E('strong', {}, [ _('Trial Boot Active — ABSNet OS (Slot B)') ]) ]),
					E('span', { 'class': 'abc-badge fair' }, [ _('Trial Boot') ])
				]),
				msgEl,
				E('div', { 'class': 'abr-sys-acts' }, [
					E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => slotMod.keep(onSlotChange) }, [ ic('check'), _('Keep ABSNet OS') ]),
					this.slot?.deadman?.armed ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => slotMod.more(onSlotChange) }, [ ic('clock'), _('More Time') ]) : '',
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => slotMod.revert() }, [ ic('rotate-ccw'), _('Return to Stock') ]),
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('system', 'backup') }, [ ic('hard-drive'), _('Slot Details') ])
				])
			])
		]);
		this.slotBanner.hidden = false;
		this.slotBanner._tick = window.setInterval(() => {
			if (!this.slotBanner.isConnected || !slotMod.isTrial(this.slot)) {
				window.clearInterval(this.slotBanner._tick);
				this.slotBanner._tick = null;
				return;
			}
			msgEl.textContent = slotMod.countdown(this.slot);
		}, 15000);
	},

	drawHeader() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const online = !!ws.up;
		const slotTxt = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '';
		const def = this.sectionDef(this.tab);
		const subObj = def.children.find(([ cid ]) => cid == this.sub);
		const pageTitle = subObj ? `${def.label} · ${_(subObj[1])}` : _(def.label);
		const hostName = (sys.hostname && sys.hostname !== 'OpenWrt') ? sys.hostname : 'ABSNet';
		const modelName = sys.model || 'ABSNet Router';
		syncHeaderPill(online, ws.ip);

		dom.content(this.sideHead, [
			E('span', { 'class': `abc-side-ic is-${online ? 'ok' : 'off'}` }, [ ic('router') ]),
			E('div', { 'class': 'abc-side-meta' }, [
				E('strong', {}, [ hostName ]),
				E('small', {}, [ online ? _('Online') : _('Offline') ])
			])
		]);

		dom.content(this.headerMeta, [
			E('div', { 'class': 'abc-welcome' }, [
				E('div', {}, [
					E('h1', { 'class': 'abc-title' }, [ pageTitle ]),
					E('p', { 'class': 'abc-subtitle' }, [
						this.simple
							? `${modelName} · ${hostName}`
							: `${modelName} · ${hostName}${slotTxt ? ` · ${slotTxt}` : ''}`
					])
				]),
				E('div', { 'class': 'abc-top-right' }, [
					E('span', { 'class': `abc-state-pill is-${online ? 'ok' : 'off'}` }, [
						E('i', { 'class': 'abc-state-dot' }),
						online ? _('Connected') : _('Offline')
					]),
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.refreshAll() }, [ ic('refresh-cw'), _('Refresh') ])
				])
			])
		]);

		if (def.children.length) {
			dom.content(this.mobSub, [
				E('div', { 'class': 'abc-seg' }, def.children.map(([ cid, clabel ]) => E('button', {
					'type': 'button',
					'class': this.sub == cid ? 'active' : '',
					'click': () => this.go(def.id, cid)
				}, [ _(clabel) ])))
			]);
			this.mobSub.hidden = false;
		} else {
			dom.content(this.mobSub, []);
			this.mobSub.hidden = true;
		}
		this.drawSlotBanner();
	},

	drawNav() {
		dom.content(this.nav, this.menuList().map((sec) => {
			const isActive = (this.tab == sec.id);
			const isOpen = (this.expanded == sec.id) && sec.children.length > 0;
			const headBtn = E('button', {
				'type': 'button',
				'role': 'tab',
				'aria-selected': String(isActive),
				'aria-expanded': sec.children.length ? String(isOpen) : null,
				'class': `abc-tab nk-head${isActive ? ' active' : ''}`,
				'click': () => {
					if (!sec.children.length) return this.go(sec.id, '');
					if (this.tab != sec.id) return this.go(sec.id, sec.children[0][0]);
					this.expanded = (this.expanded == sec.id) ? '' : sec.id;
					this.drawNav();
				}
			}, [
				ic(sec.icon),
				E('span', { 'class': 'nk-lbl' }, [ _(sec.label) ]),
				sec.children.length ? E('span', { 'class': 'nk-chev' }, [ ic(isOpen ? 'chevron-down' : 'chevron-right') ]) : ''
			]);

			if (!sec.children.length)
				return headBtn;

			return E('div', { 'class': `nk-group${isOpen ? ' open' : ''}` }, [
				headBtn,
				isOpen ? E('div', { 'class': 'nk-sub' }, sec.children.map(([ cid, clabel ]) => E('button', {
					'type': 'button',
					'class': `nk-sub-item${isActive && this.sub == cid ? ' active' : ''}`,
					'click': () => this.go(sec.id, cid)
				}, [ _(clabel) ]))) : ''
			]);
		}));
	},

	drawBody() {
		if (this.simple) {
			if (this.tab == 'overview') return this.drawSimpleHome();
			if (this.tab == 'internet') return this.drawNetWan();
			if (this.tab == 'wifi') { this.drawNetWifi(); this.appendWifiEnhancements(); return; }
			if (this.tab == 'devices') { this.drawSecAccess(); this.appendDeviceControls(); return; }
			if (this.tab == 'lanports') return this.drawSimpleLanPorts();
			if (this.tab == 'tailscale') { this.sub = 'tailscale'; return this.drawApplication(); }
			if (this.tab == 'tr069') { this.sub = 'tr069'; return this.drawApplication(); }
			if (this.tab == 'voice') { this.sub = 'voice'; return this.drawApplication(); }
			if (this.tab == 'system') return this.drawSimpleSystemModern();
			return this.drawSimpleHome();
		}
		if (this.tab == 'overview') return this.drawOverview();
		if (this.tab == 'status') return this.drawStatus();
		if (this.tab == 'network') {
			this.drawNetwork();
			if (this.sub == 'wifi') this.appendWifiEnhancements();
			return;
		}
		if (this.tab == 'security') {
			this.drawSecurity();
			if (this.sub == 'access') this.appendDeviceControls();
			if (this.sub == 'firewall') this.body.appendChild(this.drawSqmCard());
			return;
		}
		if (this.tab == 'application') return this.drawApplication();
		if (this.tab == 'maintenance') return this.drawMaintenance();
	},

	/* ==================== MODERN SIMPLE MODE (ALL EVERYDAY ESSENTIALS) ==================== */
	drawSimpleHome() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const opt = this.d.optical || {};
		const lan = this.d.lan || {};
		const wifi = this.d.wifi || [];
		const wfPrimary = wifi.filter((w) => w.primary);
		const wfList = wfPrimary.length ? wfPrimary : wifi;
		const clients = this.d.clients || [];
		const ports = this.d.ports || [];
		const online = !!ws.up;
		const wifiCnt = clients.filter((c) => c.type == 'wifi').length;
		const wiredCnt = clients.length - wifiCnt;
		const primaryWf = wfList.find((w) => w.enabled) || wfList[0];
		const slotName = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '-';
		const slotState = this.slot?.state == 'committed' ? _('Permanent') : (this.slot?.state || '-');

		const tnode = (icon, title, sub, cls, onclick) => E('button', {
			'type': 'button',
			'class': `abs-tnode abc-tnbtn${cls ? ` ${cls}` : ''}`,
			'click': onclick
		}, [
			E('span', { 'class': 'abs-tic' }, [ ic(icon) ]),
			E('span', { 'class': 'abs-tmeta' }, [ E('strong', {}, [ title ]), E('small', {}, [ sub ]) ])
		]);

		dom.content(this.body, [
			E('section', { 'class': `abs-hero abc-hero is-${online ? 'ok' : 'off'}` }, [
				E('div', { 'class': 'abs-hero-top' }, [
					E('div', { 'class': 'abs-hero-id' }, [
						E('span', { 'class': `abs-dot is-${online ? 'ok' : 'off'}` }),
						E('div', {}, [
							E('h2', { 'class': 'abs-hero-title' }, [ online ? _('You are Online') : _('No Internet Connection') ]),
							E('p', { 'class': 'abs-hero-sub' }, [
								online
									? _('IP %s · Uptime %s').format(ws.ip || '-', fmtUptime(sys.uptime))
									: _('%s · Open Internet to configure PON or Ethernet WAN.').format(ws.reason || _('Disconnected'))
							])
						])
					]),
					E('div', { 'class': 'abs-hero-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('internet') }, [ ic('globe'), _('Internet') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.go('wifi') }, [ ic('wifi'), _('Wi-Fi') ])
					])
				]),
				E('div', { 'class': 'abs-topo' }, [
					tnode('globe', _('Internet'), online ? (ws.ip || _('Connected')) : _('Offline'), online ? 'ok' : 'off', () => this.go('internet')),
					E('span', { 'class': `abs-tline${online ? ' ok' : ''}` }),
					tnode('router', (sys.hostname && sys.hostname !== 'OpenWrt') ? sys.hostname : 'ABSNet', lan.ipaddr || '192.168.1.254', 'main', () => this.go('lanports', 'lan')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('wifi', _('Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off'), wifi.some((w) => w.enabled) ? 'ok' : '', () => this.go('wifi')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('monitor-smartphone', clients.length == 1 ? _('1 Device') : _('%d Devices').format(clients.length), _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt), clients.length ? 'ok' : '', () => this.go('devices'))
				])
			]),
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${online ? 'green' : 'red'}`, 'click': () => this.go('internet') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('globe') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Internet') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ online ? _('Online') : _('Offline') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ online ? (ws.ip || _('Connected')) : (ws.reason || _('Disconnected')) ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-blue', 'click': () => this.go('system', 'status') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('zap') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Optical RX') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ opt.rx_dbm != null ? `${fmtNum(opt.rx_dbm, 2)} dBm` : _('No Light') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `ONU ${opt.onu_state || 'O1'} · TX ${opt.tx_dbm != null ? `${fmtNum(opt.tx_dbm, 2)} dBm` : _('Off')}` ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-navy', 'click': () => this.go('devices') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('monitor-smartphone') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Devices') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String(clients.length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt) ])
				]),
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${(sys.mem_pct || 0) > 80 ? 'orange' : 'green'}`, 'click': () => this.go('system', 'status') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('cpu') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Memory') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${sys.mem_pct || 0}%` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `${sys.mem_avail_mb ?? 0} MB free · ${fmtUptime(sys.uptime)}` ]),
					E('div', { 'class': 'abs-mem' }, [ E('i', { 'style': `width:${Math.min(100, sys.mem_pct || 0)}%` }) ])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('wifi'), E('strong', {}, [ _('Quick Wi-Fi') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('wifi') }, [ _('Edit Wi-Fi') ])
					]),
					E('div', { 'class': 'abc-wifi-quick' }, wfList.map((w) => kvRow(`${w.band} · ${w.enabled ? _('On') : _('Off')}`, w.ssid || '-'))),
					primaryWf ? E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.openWifiQr(primaryWf) }, [ ic('scan'), _('QR Code') ]),
						primaryWf.key ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => copyText(primaryWf.key, () => this.toast(_('Wi-Fi password copied.'), true)) }, [ ic('check'), _('Copy Password') ]) : ''
					]) : ''
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('LAN Ports & System') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('lanports', 'fwd') }, [ _('Port Rules') ])
					]),
					E('div', { 'class': 'abc-ports', 'style': 'margin-bottom:12px' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Connected')) : _('Empty') ])
					]))),
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Boot Slot'), `${slotName} · ${slotState}`),
						kvRow(_('TR-069 / ACS'), (this.d.tr069?.mode == 'disabled') ? _('Disabled') : (online ? _('Enabled · Running') : _('Enabled · Offline')))
					])
				])
			]),
			E('div', { 'class': 'abc-grid2', 'style': 'margin-top:16px' }, [
				this.drawSpeedTestCard(),
				this.drawHomeSmartCard()
			])
		]);
	},

	openWifiQr(w) {
		const payload = qr.wifiPayload(w.ssid, w.key, w.hidden, w.encryption);
		const svgEl = qr.svg(payload, 224);
		ui.showModal(_('Wi-Fi QR Code · %s').format(w.ssid || w.band), [
			E('div', { 'style': 'display:flex;flex-direction:column;align-items:center;gap:12px;padding:6px 0' }, [
				svgEl,
				E('div', { 'style': 'text-align:center;font-size:13px' }, [
					E('strong', { 'style': 'display:block;font-size:15px' }, [ w.ssid || '-' ]),
					E('span', { 'style': 'color:var(--u-t3)' }, [ `${w.band || ''} · ${_('Scan with your phone camera to connect')}` ])
				]),
				w.key ? E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [
					E('code', { 'style': 'padding:4px 10px;border-radius:8px;background:var(--abs-surface-soft);font-size:13px' }, [ w.key ]),
					E('button', { 'type': 'button', 'class': 'abs-pill-btn nk-sm-btn', 'click': () => copyText(w.key, () => this.toast(_('Password copied.'), true)) }, [ ic('check'), _('Copy') ])
				]) : ''
			]),
			E('div', { 'class': 'abc-actions', 'style': 'margin-top:10px' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': ui.hideModal }, [ _('Close') ])
			])
		]);
	},

	openRenameDevice(c) {
		const inp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '40', 'placeholder': _('e.g. Office PC, CCTV NVR'), 'value': c.nickname || '' });
		const err = E('p', { 'class': 'abc-msg bad', 'style': 'margin:8px 0 0' });
		ui.showModal(_('Rename Device'), [
			E('p', { 'class': 'abc-note', 'style': 'margin:0 0 10px' }, [ `${c.ip} · ${c.mac}` ]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Friendly Name (leave blank to reset)') ]), inp ]),
			err,
			E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					callSetDevName(c.mac, inp.value).then((r) => {
						if (!r?.ok) { err.textContent = r?.error || _('Could not save name.'); return; }
						ui.hideModal();
						this.toast(_('Device name updated.'), true);
						this.refreshAll();
					});
				} }, [ ic('check'), _('Save') ])
			])
		]);
	},

	drawDhcpResCard() {
		const hosts = this.d.dhcp_hosts || [];
		const clients = this.d.clients || [];
		const inName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'CCTV-NVR' });
		const inMac = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'nk-res-macs', 'placeholder': 'AA:BB:CC:DD:EE:FF' });
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': (this.d.lan?.ipaddr || '192.168.1.254').replace(/\.\d+$/, '.50') });
		const dl = E('datalist', { 'id': 'nk-res-macs' }, clients.map((c) => E('option', { 'value': c.mac }, [ `${c.hostname} (${c.ip})` ])));
		inMac.addEventListener('change', () => {
			const hit = clients.find((c) => c.mac == inMac.value.trim().toUpperCase());
			if (hit) {
				if (!inIp.value && hit.ip && hit.ip != '-') inIp.value = hit.ip;
				if (!inName.value && hit.hostname && hit.hostname != hit.ip) inName.value = hit.hostname.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 32);
			}
		});
		const msg = E('span', { 'class': 'abc-msg' });
		return E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('pin'), E('strong', {}, [ _('Static IP Reservations (DHCP)') ]) ]) ]),
			E('div', { 'class': 'nk-diag-row', 'style': 'grid-template-columns:1fr 1.2fr 1fr auto' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Name') ]), inName ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('MAC Address') ]), inMac, dl ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Fixed IP') ]), inIp ]),
				E('div', { 'class': 'abc-field abc-fwd-sub' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					msg.textContent = '';
					callAddHost(inName.value, inMac.value, inIp.value).then((r) => {
						if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not save.'); return this.toast(msg.textContent, false); }
						this.toast(_('Reserved %s for %s.').format(r.ip, r.mac), true);
						this.refreshAll();
					});
				} }, [ ic('plus'), _('Reserve') ]) ])
			]),
			E('div', { 'class': 'abc-actions' }, [ msg ]),
			hosts.length ? E('div', { 'class': 'abc-table-wrap', 'style': 'margin-top:8px' }, [
				E('table', { 'class': 'abc-table' }, [
					E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Name') ]), E('th', {}, [ _('MAC') ]), E('th', {}, [ _('Fixed IP') ]), E('th', {}, [ '' ]) ]) ]),
					E('tbody', {}, hosts.map((h) => E('tr', {}, [
						E('td', {}, [ E('strong', {}, [ h.name || '-' ]) ]),
						E('td', {}, [ h.mac ]),
						E('td', {}, [ h.ip ]),
						E('td', { 'class': 'abc-tr-act' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => callDelHost(h.sid).then((r) => { if (!r?.ok) return this.toast(r?.error || _('Delete failed.'), false); this.toast(_('Reservation removed.'), true); this.refreshAll(); }) }, [ ic('trash-2'), _('Delete') ]) ])
					])))
				])
			]) : E('p', { 'class': 'abc-note' }, [ _('No static IP reservations yet. Pick a device MAC to lock its IP for CCTV, printers, or port forwarding.') ])
		]);
	},

	drawSimpleLanPorts() {
		const sub = this.simpleLanSub || 'lan';
		const bar = E('div', { 'class': 'abc-seg abr-subnav' }, [
			E('button', { 'type': 'button', 'class': sub == 'lan' ? 'active' : '', 'click': () => { this.simpleLanSub = 'lan'; this.drawSimpleLanPorts(); } }, [ _('LAN & DHCP') ]),
			E('button', { 'type': 'button', 'class': sub == 'fwd' ? 'active' : '', 'click': () => { this.simpleLanSub = 'fwd'; this.drawSimpleLanPorts(); } }, [ _('Port Forwarding') ]),
			E('button', { 'type': 'button', 'class': sub == 'sec' ? 'active' : '', 'click': () => { this.simpleLanSub = 'sec'; this.drawSimpleLanPorts(); } }, [ _('Firewall & DMZ') ]),
			E('button', { 'type': 'button', 'class': sub == 'upnp' ? 'active' : '', 'click': () => { this.simpleLanSub = 'upnp'; this.drawSimpleLanPorts(); } }, [ _('UPnP & Ports') ]),
			E('button', { 'type': 'button', 'class': sub == 'ddns' ? 'active' : '', 'click': () => { this.simpleLanSub = 'ddns'; this.drawSimpleLanPorts(); } }, [ _('DDNS') ])
		]);

		if (sub == 'lan') {
			this.drawNetLan();
			this.body.insertBefore(E('div', {}, [ bar ]), this.body.firstChild);
			this.body.appendChild(this.drawDhcpResCard());
			return;
		}
		if (sub == 'fwd') {
			this.drawSecFwd();
			this.body.insertBefore(E('div', {}, [ bar ]), this.body.firstChild);
			return;
		}
		if (sub == 'sec') {
			const fw = this.d.security?.firewall || {};
			const dmz = this.d.security?.dmz || {};
			const clients = this.d.clients || [];
			const chkSyn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.syn_flood !== false ? '' : null });
			const chkPing = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.allow_ping ? '' : null });
			const chkSw = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.flow_offloading !== false ? '' : null });
			const chkHw = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.flow_offloading_hw !== false ? '' : null });
			const chkDmz = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': dmz.enabled ? '' : null });
			const inDmzIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'nk-sdmz-ips', 'placeholder': (this.d.lan?.ipaddr || '192.168.1.254').replace(/\.\d+$/, '.100'), 'value': dmz.ipaddr || '' });
			const dl = E('datalist', { 'id': 'nk-sdmz-ips' }, clients.map((c) => E('option', { 'value': c.ip }, [ `${c.hostname} (${c.ip})` ])));
			return dom.content(this.body, [
				E('div', {}, [ bar ]),
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('Firewall & Acceleration') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('SYN Flood Protection') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Drops WAN TCP SYN floods') ]) ]), togRow(chkSyn, '') ]),
							E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Respond to WAN Ping') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Allow external ICMP ping') ]) ]), togRow(chkPing, '') ]),
							E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Software Flow Offload') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Faster NAT throughput') ]) ]), togRow(chkSw, '') ]),
							E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Hardware PPE Offload') ]), E('small', { 'class': 'abc-card-sub' }, [ _('EN7528 hardware NAT') ]) ]), togRow(chkHw, '') ])
						]),
						E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetFw(chkSyn.checked, chkPing.checked, chkSw.checked, chkHw.checked).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
							this.toast(_('Firewall settings saved.'), true); this.refreshAll();
						}) }, [ ic('check'), _('Save Firewall') ]) ])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('DMZ Host') ]) ]), togRow(chkDmz, _('Enabled')) ]),
						E('p', { 'class': 'abc-info-p' }, [ _('Exposes one trusted LAN device directly to unmatched inbound WAN traffic. Leave Off unless required.') ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('DMZ Device IP') ]), inDmzIp, dl ]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetDmz(chkDmz.checked, inDmzIp.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
							this.toast(r.enabled ? _('DMZ enabled for %s.').format(r.ipaddr) : _('DMZ disabled.'), true); this.refreshAll();
						}) }, [ ic('check'), _('Save DMZ') ]) ])
					])
				]),
				this.drawSqmCard()
			]);
		}

		if (sub == 'ddns') {
			const dd = this.d.apps?.ddns || {};
			const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': dd.enabled ? '' : null });
			const selSvc = E('select', { 'class': 'cbi-input-select' }, DDNS_PROVIDERS.map(([ v, l ]) => E('option', { 'value': v, 'selected': dd.service_name == v ? '' : null }, [ l ])));
			const inDom = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'home.duckdns.org', 'value': dd.domain || '' });
			const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': dd.username || '' });
			const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': dd.password_set ? _('Keep existing') : _('Password / Token') });
			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show password'), 'click': () => { inPass.type = inPass.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			return dom.content(this.body, [
				E('div', {}, [ bar ]),
				E('div', { 'class': 'abc-card', 'style': 'max-width:660px' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('globe'), E('strong', {}, [ _('Dynamic DNS (DDNS)') ]) ]),
						E('div', { 'style': 'display:flex;gap:10px;align-items:center' }, [
							E('span', { 'class': `abc-badge ${dd.enabled ? 'strong' : 'fair'}` }, [ dd.enabled ? _('Enabled') : _('Disabled') ]),
							togRow(chkEn, _('Enabled'))
						])
					]),
					E('p', { 'class': 'abc-info-p' }, [ _('Maps your changing public WAN IP to a fixed hostname for CCTV, Port Forwarding, or remote access.') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Service Provider') ]), selSvc ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hostname / Domain') ]), inDom ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Username') ]), inUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Password / Token') ]), E('div', { 'class': 'abc-pw' }, [ inPass, eyeBtn ]) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetDdns(chkEn.checked, selSvc.value, inDom.value, inUser.value, inPass.value).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						inPass.value = ''; this.toast(r.enabled ? _('DDNS saved and enabled.') : _('DDNS disabled.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save DDNS') ]) ])
				])
			]);
		}

		const ports = this.d.ports || [];
		const up = this.d.apps?.upnp || {};
		const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.enabled ? '' : null });
		const chkNat = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.enable_natpmp !== false ? '' : null });
		const chkSec = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.secure_mode !== false ? '' : null });
		dom.content(this.body, [
			E('div', {}, [ bar ]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('Physical LAN Ports') ]) ]) ]),
					E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Connected')) : _('Empty') ])
					])))
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('plug'), E('strong', {}, [ _('UPnP & NAT-PMP') ]) ]), togRow(chkEn, _('Enabled')) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Lets consoles, cameras, and apps open temporary ports automatically without manual forwarding.') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkNat, _('Enable NAT-PMP')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkSec, _('Secure Mode')) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetUpnp(chkEn.checked, chkNat.checked, chkSec.checked).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						this.toast(r.enabled ? _('UPnP enabled.') : _('UPnP disabled.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save UPnP') ]) ])
				])
			])
		]);
	},

	drawSimpleSystemModern() {
		const sub = this.simpleSysSub || 'status';
		const bar = E('div', { 'class': 'abc-seg abr-subnav' }, [
			E('button', { 'type': 'button', 'class': sub == 'status' ? 'active' : '', 'click': () => { this.simpleSysSub = 'status'; this.drawSimpleSystemModern(); } }, [ _('Status & Optics') ]),
			E('button', { 'type': 'button', 'class': sub == 'hw' ? 'active' : '', 'click': () => { this.simpleSysSub = 'hw'; this.drawSimpleSystemModern(); } }, [ _('LED & USB NAS') ]),
			E('button', { 'type': 'button', 'class': sub == 'account' ? 'active' : '', 'click': () => { this.simpleSysSub = 'account'; this.drawSimpleSystemModern(); } }, [ _('Password & Access') ]),
			E('button', { 'type': 'button', 'class': sub == 'diag' ? 'active' : '', 'click': () => { this.simpleSysSub = 'diag'; if (this.logLines === null) this.fetchLogs(); this.drawSimpleSystemModern(); } }, [ _('Diagnostics & Logs') ]),
			E('button', { 'type': 'button', 'class': sub == 'backup' ? 'active' : '', 'click': () => { this.simpleSysSub = 'backup'; this.drawSimpleSystemModern(); } }, [ _('Backup & Reboot') ])
		]);

		if (sub == 'hw') return this.drawSimpleHwModern(bar);

		if (sub == 'status') {
			const sys = this.d.system || {};
			const ov = sys.overlay || {};
			const opt = this.d.optical || {};
			const stats = this.d.ifstats || [];
			const slotName = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '-';
			const slotState = this.slot?.state == 'committed' ? _('Permanent') : (this.slot?.state || '-');
			const o5 = opt.onu_state == 'O5';
			return dom.content(this.body, [
				E('div', {}, [ bar ]),
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('router'), E('strong', {}, [ _('Device Information') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							kvRow(_('Model'), sys.model || 'ABSNet Router'),
							kvRow(_('Hostname'), sys.hostname || '-'),
							kvRow(_('Firmware Build'), sys.revision || 'ABSNet OS'),
							kvRow(_('Kernel'), sys.kernel || '-'),
							kvRow(_('Boot Slot'), `${slotName} · ${slotState}`)
						])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('cpu'), E('strong', {}, [ _('System Health') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							kvRow(_('Uptime'), fmtUptime(sys.uptime)),
							kvRow(_('CPU Load (1m)'), sys.load || '0.00'),
							kvRow(_('Memory Usage'), `${sys.mem_used_mb || 0} / ${sys.mem_total_mb || 0} MB (${sys.mem_pct || 0}% · ${sys.mem_avail_mb ?? 0} MB free)`),
							kvRow(_('Overlay Storage'), `${fmtKb(ov.avail_kb)} free / ${fmtKb(ov.size_kb)}`),
							kvRow(_('Connected Devices'), String((this.d.clients || []).length))
						])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('zap'), E('strong', {}, [ _('GPON Optical Power') ]) ]),
						E('span', { 'class': `abc-badge ${o5 ? 'strong' : 'fair'}` }, [ `ONU ${opt.onu_state || 'O1'}${o5 ? ' · Registered' : ' · Standby'}` ])
					]),
					E('div', { 'class': 'nk-opt-grid' }, [
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('RX Power') ]), E('strong', {}, [ opt.rx_dbm != null ? `${fmtNum(opt.rx_dbm, 2)} dBm` : _('No Signal') ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('TX Power') ]), E('strong', {}, [ opt.tx_dbm != null ? `${fmtNum(opt.tx_dbm, 2)} dBm` : _('Off') ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Temperature') ]), E('strong', {}, [ opt.temp_c != null ? `${fmtNum(opt.temp_c, 1)} °C` : '-' ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Voltage') ]), E('strong', {}, [ opt.volt_v != null ? `${fmtNum(opt.volt_v, 2)} V` : '-' ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Bias Current') ]), E('strong', {}, [ `${fmtNum(opt.bias_ma ?? 0, 2)} mA` ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Laser / Sync') ]), E('strong', {}, [ `${opt.laser || 'off'} · ${opt.synced ? _('Synced') : _('Unsynced')}` ]) ])
					])
				]),
				(() => {
					const ri = this.gponHw?.ri || {};
					const gid = this.d.gpon_id || {};
					const idsrc = this.gponSt?.onu?.identity_source || '';
					const idBadge = (idsrc == 'uci' || idsrc == 'uci+ri' || idsrc == 'mixed') ? { txt: _('Custom Override'), cls: 'wifi' }
						: idsrc == 'ri' ? { txt: _('Factory (RI)'), cls: 'strong' }
						: idsrc == 'none' ? { txt: _('Not Loaded'), cls: 'blocked' }
						: { txt: (gid.serial || gid.ploam_set || gid.loid) ? _('Override Saved') : _('Factory (RI)'), cls: (gid.serial || gid.ploam_set || gid.loid) ? 'wifi' : 'strong' };
					const serCode = E('code', { 'style': 'padding:2px 8px;border-radius:6px;background:var(--abs-surface-soft);font-size:12.5px' }, [ ri.serial_masked || '-' ]);
					let serShown = false;
					const serBtn = ri.serial_masked ? E('button', { 'type': 'button', 'class': 'abs-pill-btn nk-sm-btn', 'click': () => {
						if (serShown) {
							serCode.textContent = ri.serial_masked;
							serShown = false;
							dom.content(serBtn, [ ic('eye'), _('Show') ]);
							return;
						}
						hwMod.gponSerial().then((s) => {
							if (!s) return this.toast(_('Could not read factory serial.'), false);
							serCode.textContent = s;
							serShown = true;
							dom.content(serBtn, [ ic('eye-off'), _('Hide') ]);
						});
					} }, [ ic('eye'), _('Show') ]) : '';
					const inSer = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '12', 'placeholder': _('Use factory serial (e.g. ALCL1234ABCD)'), 'value': gid.serial || '' });
					const inPloam = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': gid.ploam_set ? _('Saved — leave blank to keep') : _('Use factory / optional') });
					const ploamEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show PLOAM password'), 'click': () => { inPloam.type = inPloam.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
					const chkClrPloam = gid.ploam_set ? E('input', { 'type': 'checkbox', 'style': 'margin-right:6px' }) : null;
					const inLoid = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '24', 'placeholder': _('Optional — for LOID OLTs'), 'value': gid.loid || '' });
					const inLoidPw = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': gid.loidpw_set ? _('Saved — leave blank to keep') : _('Optional') });
					const loidEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show LOID password'), 'click': () => { inLoidPw.type = inLoidPw.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
					const chkClrLoidPw = gid.loidpw_set ? E('input', { 'type': 'checkbox', 'style': 'margin-right:6px' }) : null;
					const inHw = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '14', 'placeholder': _('Use factory'), 'value': gid.hwver || '' });
					const inOui = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '6', 'placeholder': _('Use factory'), 'value': gid.oui || '' });
					return E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [
							E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('ONT Identity & GPON Auth') ]) ]),
							E('span', { 'class': `abc-badge ${idBadge.cls}` }, [ idBadge.txt ])
						]),
						ri.readable ? E('div', { 'class': 'abc-wifi-quick', 'style': 'margin-bottom:12px' }, [
							kvRow(_('Vendor / Model'), `${ri.vendor_id || '-'} · ${ri.model || '-'}`),
							kvRow(_('Hardware / Part'), `${ri.hardware || '-'}${ri.part_number ? ` · ${ri.part_number}` : ''}`),
							E('div', { 'class': 'abc-wq-row' }, [
								E('span', {}, [ _('Factory GPON Serial') ]),
								E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [ serCode, serBtn ])
							])
						]) : '',
						gid.available !== false ? E('div', {}, [
							E('p', { 'class': 'abc-info-p' }, [ _('Leave fields blank to use this router\'s own factory identity. Saving reloads OMCI and restarts fibre registration if changed.') ]),
							E('div', { 'class': 'abc-row2' }, [
								E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('ONU Serial Number') ]), inSer ]),
								E('div', { 'class': 'abc-field' }, [
									E('label', {}, [ _('PLOAM Password / Reg ID') ]),
									E('div', { 'class': 'abc-pw' }, [ inPloam, ploamEye ]),
									chkClrPloam ? E('label', { 'class': 'abc-note', 'style': 'display:inline-flex;align-items:center;margin-top:4px;cursor:pointer' }, [ chkClrPloam, _('Clear saved PLOAM') ]) : ''
								])
							]),
							E('div', { 'class': 'abc-row2' }, [
								E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('LOID') ]), inLoid ]),
								E('div', { 'class': 'abc-field' }, [
									E('label', {}, [ _('LOID Password') ]),
									E('div', { 'class': 'abc-pw' }, [ inLoidPw, loidEye ]),
									chkClrLoidPw ? E('label', { 'class': 'abc-note', 'style': 'display:inline-flex;align-items:center;margin-top:4px;cursor:pointer' }, [ chkClrLoidPw, _('Clear saved LOID password') ]) : ''
								])
							]),
							E('div', { 'class': 'abc-row2' }, [
								E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hardware Version (Optional)') ]), inHw ]),
								E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('OUI (6 Hex Digits, Optional)') ]), inOui ])
							]),
							E('div', { 'class': 'abr-sys-acts' }, [
								E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetGponId(inSer.value, inPloam.value, inHw.value, inOui.value, inLoid.value, inLoidPw.value, !!chkClrPloam?.checked, !!chkClrLoidPw?.checked).then((r) => {
									if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
									inPloam.value = ''; inLoidPw.value = '';
									this.toast(_('GPON identity saved. Reloading OMCI…'), true);
									this.refreshAll();
								}) }, [ ic('check'), _('Save GPON Identity') ]),
								E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
									if (!window.confirm(_('Clear all GPON identity overrides and revert to factory RI identity?'))) return;
									callSetGponId('', '', '', '', '', '', true, true).then((r) => {
										if (!r?.ok) return this.toast(r?.error || _('Reset failed.'), false);
										this.toast(_('Reverted to factory GPON identity.'), true);
										this.refreshAll();
									});
								} }, [ ic('rotate-ccw'), _('Reset to Factory') ])
							])
						]) : E('p', { 'class': 'abc-note' }, [ _('GPON identity override config is not installed on this firmware.') ])
					]);
				})(),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('chart-column'), E('strong', {}, [ _('Interface Traffic Statistics') ]) ]) ]),
					E('div', { 'class': 'abc-table-wrap' }, [
						E('table', { 'class': 'abc-table' }, [
							E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Interface') ]), E('th', {}, [ _('State') ]), E('th', {}, [ _('RX Bytes') ]), E('th', {}, [ _('TX Bytes') ]), E('th', {}, [ _('Errors (R/T)') ]) ]) ]),
							E('tbody', {}, stats.map((s) => E('tr', {}, [
								E('td', {}, [ E('strong', {}, [ s.label ]), E('small', { 'class': 'abc-card-sub' }, [ s.dev ]) ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${s.state == 'up' ? 'strong' : 'fair'}` }, [ s.state.toUpperCase() ]) ]),
								E('td', {}, [ fmtBytes(s.rx_bytes) ]),
								E('td', {}, [ fmtBytes(s.tx_bytes) ]),
								E('td', {}, [ `${s.rx_errors} / ${s.tx_errors}` ])
							])))
						])
					])
				])
			]);
		}

		if (sub == 'account') {
			const sys = this.d.system || {};
			const sv = this.d.services || {};
			const ww = this.d.wan_web || { ipv4: false, ipv6: false };
			const wwOpen = !!(ww.ipv4 || ww.ipv6);
			const hasPw = this.d.root_has_password !== false;
			const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': sys.hostname || '' });
			const selUser = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'root' }, [ _('root (Admin)') ]),
				E('option', { 'value': 'admin' }, [ _('admin (Customer Portal)') ])
			]);
			const p1 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
			const p2 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
			const strBar = E('i'); const strTxt = E('span');
			p1.addEventListener('input', () => {
				const s = pwStrength(p1.value);
				strBar.style.width = `${s.pct}%`; strBar.className = `is-${s.cls}`; strTxt.textContent = p1.value ? s.label : '';
			});
			const chkSsh = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sv.ssh_enabled !== false ? '' : null });
			const inPort = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'value': sv.ssh_port || '22' });
			const chkWanV4 = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': ww.ipv4 ? '' : null, 'disabled': hasPw ? null : '' });
			const chkWanV6 = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': ww.ipv6 ? '' : null, 'disabled': hasPw ? null : '' });
			return dom.content(this.body, [
				E('div', {}, [ bar ]),
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('key-round'), E('strong', {}, [ _('Change Password') ]) ]) ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Account') ]), selUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('New Password') ]), p1, E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]) ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirm Password') ]), p2 ]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
							if (p1.value.length < 6) return this.toast(_('Password must be at least 6 characters.'), false);
							if (p1.value !== p2.value) return this.toast(_('Passwords do not match.'), false);
							callSetPw(selUser.value, p1.value).then((r) => {
								if (!r?.ok) return this.toast(r?.error || _('Update failed.'), false);
								p1.value = ''; p2.value = ''; strBar.style.width = '0%'; strTxt.textContent = '';
								this.toast(_('Password updated for %s.').format(r.user), true);
								this.refreshAll();
							});
						} }, [ ic('key-round'), _('Update Password') ]) ])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('router'), E('strong', {}, [ _('Device & SSH Access') ]) ]) ]),
						E('div', { 'class': 'abc-field' }, [
							E('label', {}, [ _('Hostname') ]),
							E('div', { 'class': 'abc-pw' }, [ inHost, E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetHost(inHost.value).then((r) => {
								if (!r?.ok) return this.toast(r?.error || _('Invalid name.'), false);
								this.toast(_('Hostname updated.'), true); this.refreshAll();
							}) }, [ ic('check'), _('Save') ]) ])
						]),
						E('div', { 'class': 'abc-row2', 'style': 'margin-top:8px' }, [
							E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkSsh, _('SSH Enabled (root)')) ]),
							E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SSH Port') ]), inPort ])
						]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callSetSvc(chkSsh.checked, inPort.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
							this.toast(_('SSH updated.'), true); this.refreshAll();
						}) }, [ ic('check'), _('Save SSH') ]) ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('globe'), E('strong', {}, [ _('Remote & Bridged-WAN Web Access') ]) ]),
						E('span', { 'class': `abc-badge ${wwOpen ? 'fair' : 'strong'}` }, [ wwOpen ? _('Open on WAN') : _('Blocked (Recommended)') ])
					]),
					!hasPw ? E('p', { 'class': 'abc-info-p abr-warn-note' }, [ _('Set a root password above before enabling WAN web login.') ]) : '',
					E('p', { 'class': 'abc-info-p' }, [ _('Opens Web UI login (HTTPS 443 + HTTP→HTTPS redirect on 80) on WAN and bridged WAN interfaces. SSH stays LAN-only unless configured. Needs a reachable WAN/bridge IP.') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkWanV4, _('Allow WAN Web Login over IPv4')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkWanV6, _('Allow WAN Web Login over IPv6')) ])
					]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetWanWeb(chkWanV4.checked, chkWanV6.checked).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
							this.toast((r.ipv4 || r.ipv6) ? _('WAN web login enabled.') : _('WAN web login blocked.'), true);
							this.refreshAll();
						}) }, [ ic('check'), _('Save WAN Access') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('tailscale') }, [ ic('waypoints'), _('Open Tailscale') ])
					])
				]),
				(() => {
					const tm = this.d.time || {};
					const selTz = E('select', { 'class': 'cbi-input-select' }, TIMEZONES.map(([ v, l ]) => E('option', { 'value': v, 'selected': (tm.zonename || 'UTC') == v ? '' : null }, [ l ])));
					const chkNtp = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': tm.ntp_enabled !== false ? '' : null });
					const inNtp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '0.pool.ntp.org 1.pool.ntp.org in.pool.ntp.org', 'value': (tm.ntp_servers || []).join(' ') });
					return E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [
							E('div', { 'class': 'abc-card-t' }, [ ic('clock'), E('strong', {}, [ _('Time Zone & NTP Sync') ]) ])
						]),
						E('p', { 'class': 'abc-note', 'style': 'margin:0 0 10px' }, [ _('Current router clock: %s').format(tm.local_time || '-') ]),
						E('div', { 'class': 'abc-row2' }, [
							E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Time Zone') ]), selTz ]),
							E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkNtp, _('Auto Time Sync (NTP)')) ])
						]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('NTP Servers') ]), inNtp ]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetTime(selTz.value, chkNtp.checked, inNtp.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
							this.toast(_('Time zone set to %s.').format(r.zonename), true);
							window.setTimeout(() => this.refreshAll(), 800);
						}) }, [ ic('check'), _('Save Time Zone') ]) ])
					]);
				})()
			]);
		}

		if (sub == 'diag') {
			const selTool = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'ping' }, [ 'Ping' ]),
				E('option', { 'value': 'traceroute' }, [ 'Traceroute' ]),
				E('option', { 'value': 'nslookup' }, [ 'DNS Lookup (nslookup)' ])
			]);
			const inTarget = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8 or google.com', 'value': 'google.com' });
			const inCnt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '8', 'value': '4' });
			const pre = E('pre', { 'class': 'nk-pre' }, [ this.diagOut || _('Run Ping, Traceroute, or DNS Lookup to test connectivity.') ]);
			const meta = E('small', { 'class': 'abc-card-sub' }, [ this.diagMeta ]);
			const runBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				runBtn.disabled = true;
				pre.textContent = _('Running %s on %s…').format(selTool.value, inTarget.value);
				callDiag(selTool.value, inTarget.value, +inCnt.value || 4).then((r) => {
					runBtn.disabled = false;
					if (!r?.ok) { this.diagOut = r?.error || _('Failed.'); this.diagMeta = ''; pre.textContent = this.diagOut; return; }
					this.diagOut = r.output || _('(no output)');
					this.diagMeta = `${r.tool} ${r.target} · exit ${r.rc}`;
					pre.textContent = this.diagOut; meta.textContent = this.diagMeta;
				}).catch((e) => { runBtn.disabled = false; pre.textContent = e.message; });
			} }, [ ic('activity'), _('Run Test') ]);
			const inFlt = E('input', { 'type': 'search', 'class': 'cbi-input-text abc-search', 'placeholder': _('Filter logs…'), 'value': this.logFilter });
			const lines = this.logLines || [];
			return dom.content(this.body, [
				E('div', {}, [ bar ]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('activity'), E('strong', {}, [ _('Network Diagnostics') ]) ]), meta ]),
					E('div', { 'class': 'nk-diag-row' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Tool') ]), selTool ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Target IP / Hostname') ]), inTarget ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Count') ]), inCnt ]),
						E('div', { 'class': 'abc-field abc-fwd-sub' }, [ runBtn ])
					]),
					pre
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h abc-dev-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('scroll-text'), E('strong', {}, [ _('System Logs (%d)').format(lines.length) ]) ]),
						E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [
							inFlt,
							E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => { this.logFilter = inFlt.value; this.fetchLogs(); } }, [ ic('refresh-cw'), _('Refresh') ])
						])
					]),
					E('pre', { 'class': 'nk-pre nk-log-pre' }, [ this.logLines === null ? _('Loading logs…') : (lines.length ? lines.join('\n') : _('No matching log entries.')) ])
				])
			]);
		}

		// Backup & Reboot
		const sid = L.env.sessionid || '';
		const cr = this.d.cron_reboot || { enabled: false, freq: 'daily', dow: '0', hour: '4', min: '0' };
		const chkAuto = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': cr.enabled ? '' : null });
		const selFreq = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'daily', 'selected': cr.freq != 'weekly' ? '' : null }, [ _('Daily') ]),
			E('option', { 'value': 'weekly', 'selected': cr.freq == 'weekly' ? '' : null }, [ _('Weekly') ])
		]);
		const selDow = E('select', { 'class': 'cbi-input-select' }, DAYS.map((d, i) => E('option', { 'value': String(i), 'selected': String(cr.dow) == String(i) ? '' : null }, [ d ])));
		const dowWrap = E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Day of Week') ]), selDow ]);
		const syncDow = () => { dowWrap.hidden = (selFreq.value != 'weekly'); };
		selFreq.addEventListener('change', syncDow); syncDow();
		const inHr = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '23', 'value': cr.hour || '4' });
		const inMn = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '59', 'value': cr.min || '0' });
		const upd = this.upd;
		const updStatus = !upd ? { txt: _('Unavailable'), cls: 'fair' }
			: upd.checking ? { txt: _('Checking…'), cls: 'wifi' }
			: upd.compare == 'upgrade' ? { txt: _('Update Available'), cls: 'wifi' }
			: upd.error ? { txt: _('Check Failed'), cls: 'fair' }
			: (upd.compare == 'current' || upd.compare == 'newer') ? { txt: _('Up to Date'), cls: 'strong' }
			: { txt: _('Not Checked'), cls: 'fair' };
		const chkBtn = E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'disabled': upd ? null : '', 'click': () => {
			chkBtn.disabled = true;
			dom.content(chkBtn, [ ic('refresh-cw'), _('Checking…') ]);
			updMod.checkNow().then((s) => {
				if (s) this.upd = s;
				this.drawSimpleSystemModern();
			}).catch((e) => {
				chkBtn.disabled = false;
				dom.content(chkBtn, [ ic('refresh-cw'), _('Check for Updates') ]);
				this.toast(e?.message || _('Update check failed.'), false);
			});
		} }, [ ic('refresh-cw'), _('Check for Updates') ]);
		const chkKeep = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': '' });
		const sl = this.slot;
		const isTrial = slotMod.isTrial(sl);
		const onSlotChange = (s) => { if (s) this.slot = s; this.drawHeader(); this.drawSimpleSystemModern(); };

		return dom.content(this.body, [
			E('div', {}, [ bar ]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('download'), E('strong', {}, [ _('Backup & Restore') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Download a snapshot of your configuration or restore a saved .tar.gz backup.') ]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('form', { 'method': 'post', 'action': '/cgi-bin/cgi-backup', 'style': 'display:inline' }, [
							E('input', { 'type': 'hidden', 'name': 'sessionid', 'value': sid }),
							E('button', { 'type': 'submit', 'class': 'btn cbi-button-positive nk-form-btn' }, [ ic('download'), _('Download Backup') ])
						]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': (ev) => {
							ui.uploadFile('/tmp/absnet-backup.tar.gz', ev.target).then(() => {
								if (!window.confirm(_('Restore uploaded configuration and reboot now?'))) return;
								callRestoreBackup().then((r) => {
									if (!r?.ok) return this.toast(r?.error || _('Invalid backup archive.'), false);
									this.toast(_('Restoring backup and rebooting…'), true);
								});
							}).catch(() => {});
						} }, [ ic('upload'), _('Restore Backup') ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('power'), E('strong', {}, [ _('Restart & Reset') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Reload Wi-Fi without dropping Ethernet, reboot (~45 seconds), or reset to factory defaults.') ]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callRestartWifi().then(() => this.toast(_('Reloading Wi-Fi…'), true)) }, [ ic('wifi'), _('Restart Wi-Fi') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
							if (!window.confirm(_('Reboot the router now?'))) return;
							callReboot().then(() => this.toast(_('Router is rebooting…'), true));
						} }, [ ic('power'), _('Reboot') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'click': () => {
							const inp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'RESET', 'autocomplete': 'off' });
							const err = E('p', { 'class': 'abc-msg bad', 'style': 'margin:8px 0 0' });
							ui.showModal(_('Confirm Factory Reset'), [
								E('p', { 'class': 'abc-info-p' }, [ _('This erases all custom settings and reboots the router. Type RESET below to confirm.') ]),
								E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirmation') ]), inp ]),
								err,
								E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [
									E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
									E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => {
										callFactoryReset(inp.value).then((r) => {
											if (!r?.ok) { err.textContent = r?.error || _('Type RESET to confirm.'); return; }
											ui.hideModal();
											this.toast(_('Factory reset started. Rebooting…'), true);
										});
									} }, [ _('Erase & Reset') ])
								])
							]);
						} }, [ ic('rotate-ccw'), _('Factory Reset') ])
					])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('download'), E('strong', {}, [ _('Online Firmware Update (OTA)') ]) ]),
						E('span', { 'class': `abc-badge ${updStatus.cls}` }, [ updStatus.txt ])
					]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Repository'), upd?.repo || 'ABSNet Official'),
						kvRow(_('Installed'), upd?.installed?.release || this.d.system?.revision || 'ABSNet OS'),
						kvRow(_('Latest Release'), upd?.latest?.tag ? `${upd.latest.tag}${upd.latest.published ? ` · ${upd.latest.published.slice(0, 10)}` : ''}` : _('Not checked yet'))
					]),
					upd?.error ? E('p', { 'class': 'abc-note', 'style': 'margin:8px 0 0' }, [ upd.error ]) : '',
					E('div', { 'class': 'abr-sys-acts' }, [
						chkBtn,
						upd?.latest ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => updMod.show(upd) }, [ ic('scroll-text'), _('Release Notes') ]) : '',
						(upd && updMod.mayInstall(upd)) ? E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => updMod.start(upd) }, [ ic('download'), _('Update to %s').format(upd.latest.tag) ]) : ''
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('hard-drive-download'), E('strong', {}, [ _('Manual Firmware Upload (.bin)') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Upload a sysupgrade .bin image for %s. The image is verified with sysupgrade -T before writing.').format(sys.model || 'this router') ]),
					E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkKeep, _('Keep current settings')) ]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': (ev) => {
							const keep = chkKeep.checked;
							ui.uploadFile('/tmp/absnet-firmware.bin', ev.currentTarget).then(() => {
								this.toast(_('Verifying uploaded firmware…'), true);
								return callFlashFirmware('verify', keep);
							}).then((r) => {
								if (!r) return;
								if (!r.ok) return this.toast(r.error || _('Invalid firmware image.'), false);
								const flashBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => {
									flashBtn.disabled = true;
									callFlashFirmware('flash', keep).then((f) => {
										if (!f?.ok) {
											flashBtn.disabled = false;
											return this.toast(f?.error || _('Could not start firmware flash.'), false);
										}
										ui.showModal(_('Flashing Firmware…'), [
											E('p', { 'class': 'spinning' }, [ _('Flashing firmware — do not power off router (~2–3 minutes). The page will reconnect automatically.') ])
										]);
										window.setTimeout(() => ui.awaitReconnect(window.location.host), 12000);
									}).catch((e) => {
										flashBtn.disabled = false;
										this.toast(e?.message || _('Flash request failed.'), false);
									});
								} }, [ ic('hard-drive-download'), _('Flash Firmware Now') ]);
								ui.showModal(_('Confirm Firmware Flash'), [
									E('div', { 'class': 'abc-wifi-quick', 'style': 'margin-bottom:10px' }, [
										kvRow(_('Image Size'), fmtBytes(r.size)),
										kvRow(_('Verification'), _('Passed (sysupgrade -T)')),
										kvRow(_('Settings'), keep ? _('Keep current settings') : _('Erase settings — reset to defaults')),
										E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('SHA-256') ]), E('code', { 'style': 'font-size:11px;word-break:break-all' }, [ r.sha256 || '-' ]) ])
									]),
									E('p', { 'class': 'abc-info-p abr-warn-note' }, [ _('Do not power off the router while flashing (~2–3 minutes). The page will reconnect automatically.') ]),
									E('div', { 'class': 'abr-sys-acts' }, [
										E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
											callFlashFirmware('cancel', true).catch(() => {});
											ui.hideModal();
										} }, [ _('Cancel') ]),
										flashBtn
									])
								]);
							}).catch(() => {});
						} }, [ ic('upload'), _('Upload & Flash .bin') ])
					])
				])
			]),
			sl?.available ? E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('hard-drive'), E('strong', {}, [ _('Boot Slot & Stock Fallback') ]) ]),
					E('span', { 'class': `abc-badge ${isTrial ? 'fair' : 'strong'}` }, [ isTrial ? _('Trial Boot') : _('Permanent') ])
				]),
				E('div', { 'class': 'abc-wifi-quick' }, [
					kvRow(_('Running'), sl.record?.active === 1 ? _('Slot B · ABSNet OS') : _('Slot A · Stock')),
					kvRow(_('Default Firmware'), sl.default_slot == 'B' ? _('Slot B (ABSNet OS)') : _('Slot A (Stock)')),
					kvRow(_('Stock Fallback'), sl.record?.image0_is_valid == 1 ? _('Slot A · Valid') : _('Not marked valid')),
					kvRow(_('Failed Starts'), `${sl.record?.boot_fail_num ?? 0} / ${sl.max_fail || 9}`),
					kvRow(_('Auto-Return Timer'), sl.deadman?.armed ? slotMod.countdown(sl) : _('Off'))
				]),
				E('div', { 'class': 'abr-sys-acts' }, [
					isTrial ? E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => slotMod.keep(onSlotChange) }, [ ic('check'), _('Keep ABSNet OS') ]) : '',
					sl.deadman?.armed ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => slotMod.more(onSlotChange) }, [ ic('clock'), _('More Time') ]) : '',
					sl.record?.image0_is_valid == 1 ? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'click': () => slotMod.revert() }, [ ic('rotate-ccw'), _('Return to Stock (Slot A)') ]) : ''
				])
			]) : '',
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('history'), E('strong', {}, [ _('Scheduled Auto-Reboot') ]) ]), togRow(chkAuto, _('Enabled')) ]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Frequency') ]), selFreq ]),
					dowWrap
				]),
				E('div', { 'class': 'abc-row2', 'style': 'max-width:340px' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hour (0–23)') ]), inHr ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Minute (0–59)') ]), inMn ])
				]),
				E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetAutoReboot(chkAuto.checked, selFreq.value, selDow.value, inHr.value, inMn.value).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(r.enabled ? _('Auto-reboot scheduled.') : _('Auto-reboot disabled.'), true); this.refreshAll();
				}) }, [ ic('check'), _('Save Schedule') ]) ])
			]),
			E('div', { 'class': 'abc-card abc-info-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('layers'), E('strong', {}, [ _('Power-User Tools') ]) ]),
					E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => window.absnetSetUiMode && window.absnetSetUiMode('advanced') }, [ ic('layers'), _('Switch to Advanced Mode') ])
				]),
				E('p', { 'class': 'abc-info-p', 'style': 'margin:0' }, [ _('Switch to Advanced mode for live throughput charts, Topology, Channel AI, VLANs, VPN / WireGuard, Firewall Zones, and Multi-WAN policy routing.') ])
			])
		]);
	},

	/* Legacy minimal helper kept unused */
	_unusedSimpleHome() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const lan = this.d.lan || {};
		const wifi = (this.d.wifi || []).filter((w) => w.primary);
		const wfList = wifi.length ? wifi : (this.d.wifi || []);
		const clients = this.d.clients || [];
		const ports = this.d.ports || [];
		const online = !!ws.up;
		const wifiCnt = clients.filter((c) => c.type == 'wifi').length;
		const wiredCnt = clients.length - wifiCnt;
		const upPorts = ports.filter((p) => p.up).length;
		const primaryWf = wfList.find((w) => w.enabled) || wfList[0];

		const tnode = (icon, title, sub, cls, onclick) => E('button', {
			'type': 'button',
			'class': `abs-tnode abc-tnbtn${cls ? ` ${cls}` : ''}`,
			'click': onclick
		}, [
			E('span', { 'class': 'abs-tic' }, [ ic(icon) ]),
			E('span', { 'class': 'abs-tmeta' }, [ E('strong', {}, [ title ]), E('small', {}, [ sub ]) ])
		]);

		dom.content(this.body, [
			E('section', { 'class': `abs-hero abc-hero is-${online ? 'ok' : 'off'}` }, [
				E('div', { 'class': 'abs-hero-top' }, [
					E('div', { 'class': 'abs-hero-id' }, [
						E('span', { 'class': `abs-dot is-${online ? 'ok' : 'off'}` }),
						E('div', {}, [
							E('h2', { 'class': 'abs-hero-title' }, [ online ? _('You are Online') : _('No Internet Connection') ]),
							E('p', { 'class': 'abs-hero-sub' }, [
								online
									? _('IP %s · Uptime %s').format(ws.ip || '-', fmtUptime(sys.uptime))
									: _('Connect your internet cable or open Internet settings to get online.')
							])
						])
					]),
					E('div', { 'class': 'abs-hero-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('internet') }, [ ic('globe'), _('Internet') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.go('wifi') }, [ ic('wifi'), _('Wi-Fi') ])
					])
				]),
				E('div', { 'class': 'abs-topo' }, [
					tnode('globe', _('Internet'), online ? (ws.ip || _('Connected')) : _('Offline'), online ? 'ok' : 'off', () => this.go('internet')),
					E('span', { 'class': `abs-tline${online ? ' ok' : ''}` }),
					tnode('router', (sys.hostname && sys.hostname !== 'OpenWrt') ? sys.hostname : 'ABSNet', lan.ipaddr || '192.168.1.254', 'main', () => this.go('lan')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('wifi', _('Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off'), wfList.some((w) => w.enabled) ? 'ok' : '', () => this.go('wifi')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('monitor-smartphone', clients.length == 1 ? _('1 Device') : _('%d Devices').format(clients.length), _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt), clients.length ? 'ok' : '', () => this.go('devices'))
				])
			]),
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${online ? 'green' : 'red'}`, 'click': () => this.go('internet') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('globe') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Internet') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ online ? _('Online') : _('Offline') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ online ? (ws.ip || _('Connected')) : (ws.reason || _('Disconnected')) ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-blue', 'click': () => this.go('wifi') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('wifi') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Wi-Fi') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${wfList.filter((w) => w.enabled).length} / ${wfList.length || 2} On` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ primaryWf ? primaryWf.ssid : _('Off') ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-navy', 'click': () => this.go('devices') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('monitor-smartphone') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Devices') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String(clients.length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt) ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-green', 'click': () => this.go('lan') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('ethernet-port') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('LAN Ports') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${upPorts} / ${ports.length || 4} Up` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ lan.ipaddr || '192.168.1.254' ])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('wifi'), E('strong', {}, [ _('Quick Wi-Fi') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('wifi') }, [ _('Edit Wi-Fi') ])
					]),
					E('div', { 'class': 'abc-wifi-quick' }, wfList.map((w) => kvRow(`${w.band} · ${w.enabled ? _('On') : _('Off')}`, w.ssid || '-'))),
					primaryWf ? E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.openWifiQr(primaryWf) }, [ ic('scan'), _('QR Code') ]),
						primaryWf.key ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => copyText(primaryWf.key, () => this.toast(_('Wi-Fi password copied.'), true)) }, [ ic('check'), _('Copy Password') ]) : ''
					]) : ''
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('LAN Ports') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('lan') }, [ _('LAN Settings') ])
					]),
					E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Connected')) : _('Empty') ])
					])))
				])
			])
		]);
	},

	drawSimpleInternet() {
		const rows = this.d.wan_rows || [];
		const isLan1 = this.wanSel == 'lan1';
		const cur = isLan1
			? (rows.find((r) => r.port == 'lan1') || { iface: 'wan2', port: 'lan1', service_type: 'INTERNET', vlan: '', pbit: '', mtu: '', nat: true, ip_mode: 'ipv4', mode: 'dhcp', bridge_ports: [], bridge_wifi: [] })
			: (rows.find((r) => r.iface == 'wan') || rows.find((r) => r.port == 'pon0') || { iface: 'wan', port: 'pon0', service_type: 'INTERNET', vlan: '', pbit: '', mtu: '', nat: true, ip_mode: 'ipv4', mode: 'pppoe', bridge_ports: [], bridge_wifi: [] });

		const initMode = (cur.mode == 'pppoe' || cur.mode == 'static' || cur.mode == 'dhcp') ? cur.mode : 'dhcp';
		const isBridge = cur.mode == 'none';

		const selMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'pppoe', 'selected': initMode == 'pppoe' ? '' : null }, [ _('PPPoE (Username & Password)') ]),
			E('option', { 'value': 'dhcp', 'selected': initMode == 'dhcp' ? '' : null }, [ _('Dynamic IP (DHCP)') ]),
			E('option', { 'value': 'static', 'selected': initMode == 'static' ? '' : null }, [ _('Static IP') ])
		]);
		const inVlan = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '4094', 'placeholder': _('Optional (e.g. 100)'), 'value': cur.vlan || '' });
		const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('ISP Username'), 'value': cur.username || '' });
		const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'placeholder': _('ISP Password'), 'value': cur.password || '' });
		const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inPass.type = inPass.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.ipaddr || '' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.netmask || '255.255.255.0' });
		const inGw = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.gateway || '' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8', 'value': cur.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '1.1.1.1', 'value': cur.dns2 || '' });

		const pppBox = E('div', { 'class': 'abc-row2' }, [
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Username') ]), inUser ]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Password') ]), E('div', { 'class': 'abc-pw' }, [ inPass, eyeBtn ]) ])
		]);
		const staticBox = E('div', {}, [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('IP Address') ]), inIp ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
			]),
			E('div', { 'class': 'abc-field', 'style': 'max-width:320px' }, [ E('label', {}, [ _('Default Gateway') ]), inGw ])
		]);
		const dnsBox = E('div', { 'class': 'abc-row2' }, [
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
		]);
		const syncMode = () => {
			const m = selMode.value;
			pppBox.hidden = (m != 'pppoe');
			staticBox.hidden = (m != 'static');
			dnsBox.hidden = !(m == 'static' || m == 'dhcp');
		};
		selMode.addEventListener('change', syncMode);
		syncMode();

		const msg = E('span', { 'class': 'abc-msg' });
		const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			if (isBridge && !window.confirm(_('This connection is currently in Bridge Mode. Switching it to %s will replace Bridge Mode. Continue?').format(selMode.value.toUpperCase())))
				return;
			saveBtn.disabled = true; msg.textContent = '';
			// Preserve Advanced WAN settings (service_type, pbit, mtu, nat, ip_mode) untouched
			callSetInet(cur.iface || '', this.wanSel, cur.service_type || 'INTERNET', inVlan.value, cur.pbit || '', cur.mtu || '', cur.nat !== false, cur.ip_mode || 'ipv4', selMode.value, inUser.value, inPass.value, cur.service || '', inIp.value, inMask.value, inGw.value, inDns1.value, inDns2.value, [], []).then((r) => {
				saveBtn.disabled = false;
				if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not save settings.'); return this.toast(msg.textContent, false); }
				this.toast(_('Internet settings saved. Connecting…'), true);
				window.setTimeout(() => this.refreshAll(), 2200);
			}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('check'), _('Save & Connect') ]);

		const hasAdv = isBridge || rows.length > 1 || (cur.service_type && cur.service_type != 'INTERNET') || !!cur.pbit || !!cur.mtu;

		dom.content(this.body, [
			E('div', { 'class': 'abc-card', 'style': 'max-width:760px' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('globe'),
						E('div', {}, [
							E('strong', {}, [ isLan1 ? _('Ethernet Internet (LAN 1)') : _('Fiber Internet (PON)') ]),
							E('small', { 'class': 'abc-card-sub' }, [ cur.up ? _('Connected · %s').format(cur.ip || '-') : (cur.reason || _('Not connected')) ])
						])
					]),
					E('div', { 'class': 'abc-seg' }, [
						E('button', { 'type': 'button', 'class': !isLan1 ? 'active' : '', 'click': () => { this.wanSel = 'pon0'; this.drawSimpleInternet(); } }, [ _('Fiber') ]),
						E('button', { 'type': 'button', 'class': isLan1 ? 'active' : '', 'click': () => { this.wanSel = 'lan1'; this.drawSimpleInternet(); } }, [ _('LAN 1') ])
					])
				]),
				hasAdv ? E('p', { 'class': 'abc-note', 'style': 'margin:0 0 12px' }, [
					_('Advanced profile settings (multi-WAN, TR-069, VLAN priority, MTU) are preserved automatically. Switch to Advanced mode to edit them.')
				]) : '',
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Connection Type') ]), selMode ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('VLAN ID') ]), inVlan ])
				]),
				pppBox, staticBox, dnsBox,
				E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ])
			])
		]);
	},

	drawSimpleWifi() {
		const all = this.d.wifi || [];
		const nets = all.filter((w) => w.primary);
		const shown = nets.length ? nets : all.slice(0, 2);
		const refs = [];
		const syncCheck = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

		const cards = shown.map((n, idx) => {
			const is5 = !!n.is5;
			const inpName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'value': n.ssid || '' });
			const inpKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'value': n.key || '' });
			const strBar = E('i'); const strTxt = E('span');
			const updateStr = () => {
				const s = pwStrength(inpKey.value);
				strBar.style.width = `${s.pct}%`; strBar.className = `is-${s.cls}`; strTxt.textContent = s.label;
			};
			updateStr();
			inpKey.addEventListener('input', () => {
				updateStr();
				if (idx == 0 && syncCheck.checked) refs.forEach((r, j) => { if (j > 0) { r.inpKey.value = inpKey.value; r.updateStr(); } });
			});
			inpName.addEventListener('input', () => {
				if (idx == 0 && syncCheck.checked) refs.forEach((r, j) => { if (j > 0) r.inpName.value = inpName.value; });
			});
			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inpKey.type = inpKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const copyBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => copyText(inpKey.value, () => this.toast(_('Wi-Fi password copied.'), true)) }, [ ic('check') ]);
			const chkOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.enabled ? '' : null });
			const chkHide = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.hidden ? '' : null });
			const msg = E('span', { 'class': 'abc-msg' });

			const saveLbl = E('span', {}, [ _('Save %s').format(n.band) ]);
			const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				saveBtn.disabled = true; msg.textContent = '';
				// Preserve Advanced radio settings (encryption, isolate, wmm, maxassoc, channel, htmode, txpower)
				const jobs = (idx == 0 && syncCheck.checked && refs.length > 1)
					? refs.map((r) => callSetWifi(r.n.sid, inpName.value, inpKey.value, r.n.encryption || 'sae-mixed', r.chkHide.checked, r.chkOn.checked, !!r.n.isolate, r.n.wmm !== false, r.n.maxassoc || '', r.n.channel || '', r.n.htmode || '', r.n.txpower || ''))
					: [ callSetWifi(n.sid, inpName.value, inpKey.value, n.encryption || 'sae-mixed', chkHide.checked, chkOn.checked, !!n.isolate, n.wmm !== false, n.maxassoc || '', n.channel || '', n.htmode || '', n.txpower || '') ];
				Promise.all(jobs).then((results) => {
					saveBtn.disabled = false;
					const bad = results.find((r) => !r?.ok);
					if (bad) { msg.className = 'abc-msg bad'; msg.textContent = bad.error || _('Could not save Wi-Fi.'); return this.toast(msg.textContent, false); }
					this.toast(_('Wi-Fi saved. Reloading…'), true);
					window.setTimeout(() => this.refreshAll(), 1800);
				}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), saveLbl ]);

			if (idx == 0) {
				syncCheck.addEventListener('change', () => {
					saveLbl.textContent = (syncCheck.checked && refs.length > 1) ? _('Save Both Bands') : _('Save %s').format(n.band);
				});
			}

			refs.push({ n, inpName, inpKey, chkOn, chkHide, updateStr });

			return E('div', { 'class': 'abc-card abc-wf-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						E('span', { 'class': `abc-band-ic ${is5 ? 'b5' : 'b2'}` }, [ ic('wifi') ]),
						E('div', {}, [
							E('strong', {}, [ `${n.band} Wi-Fi` ]),
							E('small', { 'class': 'abc-card-sub' }, [ is5 ? _('Faster speed') : _('Wider coverage') ])
						])
					]),
					togRow(chkOn, _('On'))
				]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Wi-Fi Name') ]), inpName ]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Password') ]),
					E('div', { 'class': 'abc-pw' }, [ inpKey, eyeBtn, copyBtn ]),
					E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ])
				]),
				E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkHide, _('Hide Wi-Fi name')) ]),
				E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ])
			]);
		});

		dom.content(this.body, [
			shown.length > 1 ? E('div', { 'class': 'abc-sync-bar' }, [
				togRow(syncCheck, _('Use the same name & password for both 2.4 GHz and 5 GHz'))
			]) : '',
			E('div', { 'class': 'abc-grid2' }, cards.length ? cards : [ E('div', { 'class': 'abc-card' }, [ _('No Wi-Fi radios available.') ]) ]),
			E('p', { 'class': 'abc-note' }, [ _('Need channels, bandwidth, extra guest networks, or Tx power? Switch to Advanced mode.') ])
		]);
	},

	drawSimpleDevices() {
		const all = this.d.clients || [];
		const acc = this.d.access || { mode: 'blacklist', blacklist: [], whitelist: [] };
		const isWL = acc.mode == 'whitelist';
		const q = this.devQuery.trim().toLowerCase();
		const list = q ? all.filter((c) => `${c.hostname} ${c.ip} ${c.mac}`.toLowerCase().indexOf(q) >= 0) : all;
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text abc-search', 'placeholder': _('Search devices…'), 'value': this.devQuery });
		search.addEventListener('input', () => { this.devQuery = search.value; this.drawSimpleDevices(); });

		const toggleBlock = (c) => {
			const act = c.blacklisted ? 'remove' : 'add';
			callDevAccess(c.mac, 'blacklist', act).then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Action failed.'), false);
				this.toast(act == 'add' ? _('Blocked %s.').format(c.hostname) : _('Unblocked %s.').format(c.hostname), true);
				this.refreshAll();
			});
		};

		dom.content(this.body, [
			isWL ? E('div', { 'class': 'abc-card' }, [
				E('p', { 'class': 'abc-info-p', 'style': 'margin:0' }, [ _('Whitelist Mode is currently active from Advanced mode. Switch to Advanced mode to manage allowed devices.') ])
			]) : '',
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('monitor-smartphone'), E('strong', {}, [ _('Connected Devices (%d)').format(list.length) ]) ]),
					E('div', { 'class': 'abc-dev-tools' }, [ search ])
				]),
				list.length ? E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Device') ]), E('th', {}, [ _('IP Address') ]), E('th', {}, [ _('Connection') ]), E('th', {}, [ _('Status') ]), !isWL ? E('th', {}, [ '' ]) : '' ]) ]),
						E('tbody', {}, list.map((c) => {
							const sig = c.type == 'wifi' ? sigLabel(c.signal) : { txt: _('Cable'), cls: 'wired' };
							const blocked = !!c.blocked;
							return E('tr', { 'class': blocked ? 'abc-row-blocked' : '' }, [
								E('td', {}, [ E('div', { 'class': 'abc-dev-name' }, [ ic(c.type == 'wifi' ? 'wifi' : 'ethernet-port'), E('div', {}, [ E('strong', {}, [ c.hostname ]), E('small', { 'class': 'abc-card-sub' }, [ c.mac ]) ]) ]) ]),
								E('td', {}, [ c.ip ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${sig.cls}` }, [ sig.txt ]) ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${blocked ? 'blocked' : 'strong'}` }, [ blocked ? _('Blocked') : _('Online') ]) ]),
								!isWL ? E('td', { 'class': 'abc-tr-act' }, [
									E('button', { 'type': 'button', 'class': `btn abc-act-btn ${blocked ? 'abc-unblock-btn' : 'cbi-button-negative'}`, 'click': () => toggleBlock(c) }, [ ic(blocked ? 'check' : 'ban'), blocked ? _('Unblock') : _('Block') ])
								]) : ''
							]);
						}))
					])
				]) : E('div', { 'class': 'abc-empty' }, [ ic('monitor-smartphone'), E('strong', {}, [ q ? _('No matching devices') : _('No devices connected') ]) ])
			])
		]);
		if (q) { search.focus(); search.setSelectionRange(q.length, q.length); }
	},

	drawSimpleLan() {
		const l = this.d.lan || {};
		const ports = this.d.ports || [];
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.ipaddr || '192.168.1.254' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.netmask || '255.255.255.0' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8', 'value': l.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '1.1.1.1', 'value': l.dns2 || '' });
		const chkDhcp = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': l.dhcp_enabled !== false ? '' : null });
		const msg = E('span', { 'class': 'abc-msg' });

		dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('Local Network (LAN)') ]) ]),
						togRow(chkDhcp, _('DHCP On'))
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Router IP') ]), inIp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
					]),
					E('div', { 'class': 'abc-actions' }, [ msg, E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
						msg.textContent = '';
						// Preserve existing DHCP pool start/limit/leasetime
						callSetLan(inIp.value, inMask.value, chkDhcp.checked, l.start || '100', l.limit || '150', l.leasetime || '12h', inDns1.value, inDns2.value).then((r) => {
							if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not save.'); return this.toast(msg.textContent, false); }
							this.toast(_('LAN settings saved.'), true);
							window.setTimeout(() => this.refreshAll(), 2200);
						});
					} }, [ ic('check'), _('Save LAN') ]) ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('Ethernet Ports') ]) ]) ]),
					E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Connected')) : _('Empty') ])
					])))
				])
			])
		]);
	},

	drawSimpleSystem() {
		const sys = this.d.system || {};
		const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': sys.hostname || '' });
		const selUser = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'root' }, [ _('root (Admin)') ]),
			E('option', { 'value': 'admin' }, [ _('admin (Customer Portal)') ])
		]);
		const p1 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
		const p2 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
		const strBar = E('i'); const strTxt = E('span');
		p1.addEventListener('input', () => {
			const s = pwStrength(p1.value);
			strBar.style.width = `${s.pct}%`; strBar.className = `is-${s.cls}`; strTxt.textContent = p1.value ? s.label : '';
		});

		dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('key-round'), E('strong', {}, [ _('Change Password') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Account') ]), selUser ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('New Password') ]), p1, E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirm Password') ]), p2 ]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
						if (p1.value.length < 6) return this.toast(_('Password must be at least 6 characters.'), false);
						if (p1.value !== p2.value) return this.toast(_('Passwords do not match.'), false);
						callSetPw(selUser.value, p1.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Update failed.'), false);
							p1.value = ''; p2.value = ''; strBar.style.width = '0%'; strTxt.textContent = '';
							this.toast(_('Password updated for %s.').format(r.user), true);
						});
					} }, [ ic('key-round'), _('Update Password') ]) ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('router'), E('strong', {}, [ _('Router Controls') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [
						E('label', {}, [ _('Router Name') ]),
						E('div', { 'class': 'abc-pw' }, [ inHost, E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetHost(inHost.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Invalid name.'), false);
							this.toast(_('Router name saved.'), true); this.refreshAll();
						}) }, [ ic('check'), _('Save') ]) ])
					]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callRestartWifi().then(() => this.toast(_('Reloading Wi-Fi…'), true)) }, [ ic('wifi'), _('Restart Wi-Fi') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'click': () => {
							if (!window.confirm(_('Reboot the router now?'))) return;
							callReboot().then(() => this.toast(_('Router is rebooting…'), true));
						} }, [ ic('power'), _('Reboot') ])
					])
				])
			]),
			E('div', { 'class': 'abc-card abc-info-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('layers'), E('strong', {}, [ _('Need Advanced Settings?') ]) ]),
					E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => window.absnetSetUiMode && window.absnetSetUiMode('advanced') }, [ ic('layers'), _('Switch to Advanced Mode') ])
				]),
				E('p', { 'class': 'abc-info-p', 'style': 'margin:0' }, [ _('Simple mode keeps only everyday settings visible. Switch to Advanced mode for port forwarding, VLANs, TR-069, optical power, VPN, diagnostics, firewall, and full firmware tools.') ])
			])
		]);
	},

	/* ==================== OVERVIEW ==================== */
	drawOverview() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const opt = this.d.optical || {};
		const lan = this.d.lan || {};
		const wifi = this.d.wifi || [];
		const clients = this.d.clients || [];
		const ports = this.d.ports || [];
		const online = !!ws.up;
		const wifiCnt = clients.filter((c) => c.type == 'wifi').length;
		const wiredCnt = clients.length - wifiCnt;
		const primaryWf = wifi.find((w) => w.enabled) || wifi[0];
		const slotName = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '-';
		const slotState = this.slot?.state == 'committed' ? _('Permanent') : (this.slot?.state || '-');

		const tnode = (icon, title, sub, cls, onclick) => E('button', {
			'type': 'button',
			'class': `abs-tnode abc-tnbtn${cls ? ` ${cls}` : ''}`,
			'click': onclick
		}, [
			E('span', { 'class': 'abs-tic' }, [ ic(icon) ]),
			E('span', { 'class': 'abs-tmeta' }, [ E('strong', {}, [ title ]), E('small', {}, [ sub ]) ])
		]);

		dom.content(this.body, [
			E('section', { 'class': `abs-hero abc-hero is-${online ? 'ok' : 'off'}` }, [
				E('div', { 'class': 'abs-hero-top' }, [
					E('div', { 'class': 'abs-hero-id' }, [
						E('span', { 'class': `abs-dot is-${online ? 'ok' : 'off'}` }),
						E('div', {}, [
							E('h2', { 'class': 'abs-hero-title' }, [ online ? _('Gateway is Online') : _('No Internet Connection') ]),
							E('p', { 'class': 'abs-hero-sub' }, [
								online
									? _('WAN %s · ONU %s · Uptime %s').format(ws.ip || '-', opt.onu_state || '-', fmtUptime(sys.uptime))
									: _('ONU %s · Configure PON or Ethernet WAN under Network → WAN.').format(opt.onu_state || 'O1')
							])
						])
					]),
					E('div', { 'class': 'abs-hero-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('network', 'wan') }, [ ic('globe'), _('WAN Settings') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.go('network', 'wifi') }, [ ic('wifi'), _('Wi-Fi Settings') ])
					])
				]),
				E('div', { 'class': 'abs-topo' }, [
					tnode('globe', _('Internet'), online ? (ws.ip || _('Online')) : _('Offline'), online ? 'ok' : 'off', () => this.go('status', 'wan')),
					E('span', { 'class': `abs-tline${online ? ' ok' : ''}` }),
					tnode('router', (sys.hostname && sys.hostname !== 'OpenWrt') ? sys.hostname : 'ABSNet', `LAN ${lan.ipaddr || '192.168.1.254'}`, 'main', () => this.go('network', 'lan')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('wifi', _('Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off'), wifi.some((w) => w.enabled) ? 'ok' : '', () => this.go('network', 'wifi')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('monitor-smartphone', _('%d Devices').format(clients.length), _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt), clients.length ? 'ok' : '', () => this.go('security', 'access'))
				])
			]),
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${online ? 'green' : 'red'}`, 'click': () => this.go('status', 'wan') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('globe') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('WAN Status') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ online ? _('Online') : _('Offline') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ online ? `${ws.ip} · ${ws.port == 'pon0' ? 'PON' : (ws.port && ws.port.indexOf('lan') == 0 ? ('LAN ' + ws.port.slice(3)) : (ws.iface == 'wan2' ? 'LAN 1' : 'PON'))}` : `ONU ${opt.onu_state || 'O1'}` ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-blue', 'click': () => this.go('status', 'optics') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('zap') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Optical RX') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ opt.rx_dbm != null ? `${fmtNum(opt.rx_dbm, 2)} dBm` : _('No Light') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `TX ${opt.tx_dbm != null ? `${fmtNum(opt.tx_dbm, 2)} dBm` : _('Off')} · ${opt.temp_c != null ? `${fmtNum(opt.temp_c, 1)} °C` : '-'}` ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-navy', 'click': () => this.go('security', 'access') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('monitor-smartphone') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Devices') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String(clients.length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('%d Wi-Fi · %d Wired').format(wifiCnt, wiredCnt) ])
				]),
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${(sys.mem_pct || 0) > 80 ? 'orange' : 'green'}`, 'click': () => this.go('status', 'device') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('cpu') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Memory') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${sys.mem_pct || 0}%` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `${sys.mem_used_mb || 0} / ${sys.mem_total_mb || 0} MB · ${fmtUptime(sys.uptime)}` ]),
					E('div', { 'class': 'abs-mem' }, [ E('i', { 'style': `width:${Math.min(100, sys.mem_pct || 0)}%` }) ])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('LAN Ports') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('status', 'stats') }, [ _('Statistics') ])
					]),
					E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Linked')) : _('Empty') ])
					])))
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('info'), E('strong', {}, [ _('Device Summary') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('status', 'device') }, [ _('Details') ])
					]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Model'), sys.model || 'Nokia G-2425G'),
						kvRow(_('Primary Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off')),
						kvRow(_('Boot Slot'), `${slotName} · ${slotState}`),
						kvRow(_('TR-069 / ACS'), (this.d.tr069?.mode == 'disabled') ? _('Disabled') : (online ? _('Enabled · Running') : _('Enabled · Offline')))
					])
				])
			]),
			E('div', { 'class': 'abc-grid2', 'style': 'margin-top:16px' }, [
				this.drawSpeedTestCard(),
				this.drawHomeSmartCard()
			])
		]);
	},

	/* ==================== STATUS ==================== */
	drawStatus() {
		const sys = this.d.system || {};
		const ov = sys.overlay || {};
		const opt = this.d.optical || {};
		const lan = this.d.lan || {};
		const wifi = this.d.wifi || [];
		const ports = this.d.ports || [];
		const wanRows = this.d.wan_rows || [];
		const stats = this.d.ifstats || [];
		const slotName = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '-';
		const slotState = this.slot?.state == 'committed' ? _('Permanent') : (this.slot?.state || '-');

		if (this.sub == 'device') {
			return dom.content(this.body, [
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('router'), E('strong', {}, [ _('Device Information') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							kvRow(_('Model'), sys.model || 'ABSNet Router'),
							kvRow(_('Board'), sys.board_name || '-'),
							kvRow(_('Hostname'), sys.hostname || '-'),
							kvRow(_('Firmware Build'), sys.revision || 'ABSNet OS'),
							kvRow(_('Target / Arch'), `${sys.target || '-'} (${sys.arch || '-'})`),
							kvRow(_('Kernel'), sys.kernel || '-')
						])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('cpu'), E('strong', {}, [ _('System Health') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							kvRow(_('Boot Slot'), `${slotName} · ${slotState}`),
							kvRow(_('Uptime'), fmtUptime(sys.uptime)),
							kvRow(_('CPU Load (1m)'), sys.load || '0.00'),
							kvRow(_('Memory Usage'), `${sys.mem_used_mb || 0} / ${sys.mem_total_mb || 0} MB (${sys.mem_pct || 0}% · ${sys.mem_avail_mb ?? 0} MB free)`),
							kvRow(_('Overlay Storage'), `${fmtKb(ov.avail_kb)} free / ${fmtKb(ov.size_kb)}`),
							kvRow(_('Connected Clients'), String((this.d.clients || []).length))
						])
					])
				])
			]);
		}

		if (this.sub == 'wan') {
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('globe'), E('strong', {}, [ _('WAN & PON Connections') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('network', 'wan') }, [ _('Configure WAN') ])
					]),
					wanRows.length ? E('div', { 'class': 'abc-table-wrap' }, [
						E('table', { 'class': 'abc-table' }, [
							E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Interface') ]), E('th', {}, [ _('Service') ]), E('th', {}, [ _('Mode') ]), E('th', {}, [ _('Status') ]), E('th', {}, [ _('IP Address') ]), E('th', {}, [ _('Gateway') ]), E('th', {}, [ _('DNS') ]) ]) ]),
							E('tbody', {}, wanRows.map((r) => E('tr', {}, [
								E('td', {}, [ E('strong', {}, [ r.label ]) ]),
								E('td', {}, [ r.service_type ]),
								E('td', {}, [ r.mode == 'none' ? _('Bridge') : r.mode.toUpperCase() ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${r.up ? 'strong' : 'blocked'}` }, [ r.up ? _('UP') : _('DOWN') ]), r.reason ? E('small', { 'class': 'abc-card-sub' }, [ r.reason ]) : '' ]),
								E('td', {}, [ r.ip || '-' ]),
								E('td', {}, [ r.gateway || '-' ]),
								E('td', {}, [ (r.dns || []).join(', ') || '-' ])
							])))
						])
					]) : E('div', { 'class': 'abc-empty' }, [ ic('globe'), E('strong', {}, [ _('No WAN interfaces configured') ]) ])
				])
			]);
		}

		if (this.sub == 'optics') {
			const o5 = opt.onu_state == 'O5';
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('zap'), E('strong', {}, [ _('GPON Optical Transceiver') ]) ]),
						E('span', { 'class': `abc-badge ${o5 ? 'strong' : 'fair'}` }, [ `ONU ${opt.onu_state || 'O1'}${o5 ? ' · Registered' : ' · Standby'}` ])
					]),
					E('div', { 'class': 'nk-opt-grid' }, [
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('RX Optical Power') ]), E('strong', {}, [ opt.rx_dbm != null ? `${fmtNum(opt.rx_dbm, 2)} dBm` : _('No Signal') ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('TX Optical Power') ]), E('strong', {}, [ opt.tx_dbm != null ? `${fmtNum(opt.tx_dbm, 2)} dBm` : _('Off') ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Temperature') ]), E('strong', {}, [ opt.temp_c != null ? `${fmtNum(opt.temp_c, 1)} °C` : '-' ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Supply Voltage') ]), E('strong', {}, [ opt.volt_v != null ? `${fmtNum(opt.volt_v, 2)} V` : '-' ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Bias Current') ]), E('strong', {}, [ `${fmtNum(opt.bias_ma ?? 0, 2)} mA` ]) ]),
						E('div', { 'class': 'nk-opt-tile' }, [ E('span', {}, [ _('Laser / Sync') ]), E('strong', {}, [ `${opt.laser || 'off'} · ${opt.synced ? _('Synced') : _('Unsynced')}` ]) ])
					]),
					E('p', { 'class': 'abc-note', 'style': 'margin-top:12px' }, [
						opt.tx_fault ? _('Warning: Optical TX fault reported by hardware.') : _('TX Power showing Off while ONU is in O1 is normal GPON behavior — the laser stays off until the OLT ranges and registers this ONU (O5).')
					])
				])
			]);
		}

		if (this.sub == 'lanwifi') {
			return dom.content(this.body, [
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('LAN Status') ]) ]) ]),
						E('div', { 'class': 'abc-wifi-quick' }, [
							kvRow(_('LAN IP / Mask'), `${lan.ipaddr || '-'} / ${lan.netmask || '-'}`),
							kvRow(_('DHCP Server'), lan.dhcp_enabled !== false ? _('Enabled') : _('Disabled')),
							kvRow(_('DHCP Pool'), `Start ${lan.start || '100'} · Limit ${lan.limit || '150'} · ${lan.leasetime || '12h'}`),
							kvRow(_('Bridged Ports'), (lan.bridge_ports || []).join(', ') || '-')
						])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('Physical Ethernet Ports') ]) ]) ]),
						E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
							E('span', { 'class': 'abc-port-led' }),
							ic('ethernet-port'),
							E('strong', {}, [ p.label ]),
							E('small', {}, [ p.up ? (p.speed || _('Linked')) : _('Empty') ])
						])))
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('wifi'), E('strong', {}, [ _('Wireless Status') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('network', 'wifi') }, [ _('Edit Wi-Fi') ])
					]),
					E('div', { 'class': 'abc-table-wrap' }, [
						E('table', { 'class': 'abc-table' }, [
							E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Band') ]), E('th', {}, [ _('SSID') ]), E('th', {}, [ _('Security') ]), E('th', {}, [ _('Channel / Width') ]), E('th', {}, [ _('Status') ]) ]) ]),
							E('tbody', {}, wifi.map((w) => E('tr', {}, [
								E('td', {}, [ w.band ]),
								E('td', {}, [ E('strong', {}, [ w.ssid ]) ]),
								E('td', {}, [ w.encryption ]),
								E('td', {}, [ `${w.channel} / ${w.htmode}` ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${w.enabled ? 'strong' : 'blocked'}` }, [ w.enabled ? (w.hidden ? _('Hidden') : _('Active')) : _('Off') ]) ])
							])))
						])
					])
				])
			]);
		}

		// Statistics
		return dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('chart-column'), E('strong', {}, [ _('Interface Traffic Statistics') ]) ]) ]),
				E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Interface') ]), E('th', {}, [ _('State') ]), E('th', {}, [ _('MAC Address') ]), E('th', {}, [ _('RX Bytes / Pkts') ]), E('th', {}, [ _('TX Bytes / Pkts') ]), E('th', {}, [ _('Errors (R/T)') ]) ]) ]),
						E('tbody', {}, stats.map((s) => E('tr', {}, [
							E('td', {}, [ E('strong', {}, [ s.label ]), E('small', { 'class': 'abc-card-sub' }, [ s.dev ]) ]),
							E('td', {}, [ E('span', { 'class': `abc-badge ${s.state == 'up' ? 'strong' : 'fair'}` }, [ s.state.toUpperCase() ]) ]),
							E('td', {}, [ s.mac || '-' ]),
							E('td', {}, [ `${fmtBytes(s.rx_bytes)}`, E('small', { 'class': 'abc-card-sub' }, [ `${s.rx_packets} pkts` ]) ]),
							E('td', {}, [ `${fmtBytes(s.tx_bytes)}`, E('small', { 'class': 'abc-card-sub' }, [ `${s.tx_packets} pkts` ]) ]),
							E('td', {}, [ `${s.rx_errors} / ${s.tx_errors}` ])
						])))
					])
				])
			])
		]);
	},

	/* ==================== NETWORK ==================== */
	drawNetwork() {
		if (this.sub == 'wan') return this.drawNetWan();
		if (this.sub == 'lan') return this.drawNetLan();
		return this.drawNetWifi();
	},

	renderPortMatrixCard() {
		const rows = this.d.wan_rows || [];
		const bridges = rows.filter((r) => r.mode == 'none');
		const uplinkByPort = {};
		rows.forEach((r) => {
			if (r.port && r.port.indexOf('lan') === 0)
				uplinkByPort[r.port] = r.iface;
		});

		const ports = (this.d.ports && this.d.ports.length) ? this.d.ports
			: [ 'lan1', 'lan2', 'lan3', 'lan4' ].map((p) => ({ name: p, label: `LAN ${p.slice(3)}`, up: false, speed: '' }));
		const wifiList = this.d.wifi || [];

		const portOwner = (pname) => {
			for (let i = 0; i < bridges.length; i++) {
				if ((bridges[i].bridge_ports || []).indexOf(pname) >= 0)
					return bridges[i].iface;
			}
			return 'lan';
		};
		const wifiOwner = (w) => {
			const net = w.network || 'lan';
			return bridges.some((b) => b.iface == net) ? net : 'lan';
		};

		const makeRoleSelect = (curVal) => E('select', { 'class': 'cbi-input-select', 'style': 'min-width:210px', 'disabled': bridges.length ? null : '' }, [
			E('option', { 'value': 'lan', 'selected': curVal == 'lan' ? '' : null }, [ _('Router Mode (NAT · br-lan)') ])
		].concat(bridges.map((b) => E('option', {
			'value': b.iface,
			'selected': curVal == b.iface ? '' : null
		}, [ _('Bridge Mode · %s (%s)').format(b.label || b.iface, b.iface) ]))));

		const portRefs = [];
		const wifiRefs = [];

		const trs = ports.map((p) => {
			const upIface = uplinkByPort[p.name] || '';
			const cur = portOwner(p.name);
			const sel = (!upIface && bridges.length) ? makeRoleSelect(cur) : null;
			if (sel) portRefs.push({ name: p.name, sel });
			return E('tr', {}, [
				E('td', {}, [
					E('strong', {}, [ p.label || `LAN ${p.name.slice(3)}` ]),
					' ',
					E('span', { 'class': `abc-badge ${p.up ? 'strong' : ''}` }, [ p.up ? (p.speed || _('UP')) : _('Unplugged') ])
				]),
				E('td', {}, [
					upIface
						? E('span', { 'class': 'abc-badge blocked' }, [ _('WAN Uplink · %s').format(upIface) ])
						: E('span', { 'class': `abc-badge ${cur == 'lan' ? 'strong' : 'fair'}` }, [ cur == 'lan' ? _('Router Mode') : _('Bridge · %s').format(cur) ])
				]),
				E('td', {}, [
					upIface ? E('small', { 'class': 'abc-card-sub' }, [ _('Assigned as WAN port') ])
						: (sel || E('small', { 'class': 'abc-card-sub' }, [ _('Router Mode (br-lan)') ]))
				])
			]);
		}).concat(wifiList.map((w) => {
			const cur = wifiOwner(w);
			const sel = bridges.length ? makeRoleSelect(cur) : null;
			if (sel) wifiRefs.push({ sid: w.sid, sel });
			return E('tr', {}, [
				E('td', {}, [
					E('strong', {}, [ `${w.band} · ${w.ssid || w.sid}` ]),
					' ',
					E('span', { 'class': `abc-badge ${w.enabled ? 'strong' : 'blocked'}` }, [ w.enabled ? _('ON') : _('OFF') ])
				]),
				E('td', {}, [
					E('span', { 'class': `abc-badge ${cur == 'lan' ? 'strong' : 'fair'}` }, [ cur == 'lan' ? _('Router Mode') : _('Bridge · %s').format(cur) ])
				]),
				E('td', {}, [ sel || E('small', { 'class': 'abc-card-sub' }, [ _('Router Mode (br-lan)') ]) ])
			]);
		}));

		const msg = E('span', { 'class': 'abc-msg' });
		const saveBtn = bridges.length ? E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			const movedUp = portRefs.filter((x) => {
				const po = ports.find((k) => k.name == x.name);
				return po && po.up && portOwner(x.name) == 'lan' && x.sel.value != 'lan';
			});
			const stayingUpLan = portRefs.filter((x) => {
				const po = ports.find((k) => k.name == x.name);
				return po && po.up && x.sel.value == 'lan';
			});
			if (movedUp.length && !stayingUpLan.length) {
				const lbls = movedUp.map((x) => `LAN ${x.name.slice(3)}`).join(', ');
				if (!window.confirm(_('%s currently has a plugged-in cable. Moving it to Bridge Mode removes 192.168.1.254 router access from %s — use another Router-Mode LAN port or Wi-Fi to access the router. Continue?').format(lbls, lbls)))
					return;
			}
			saveBtn.disabled = true; msg.textContent = '';
			const pMap = {};
			portRefs.forEach((x) => { pMap[x.name] = x.sel.value; });
			const wMap = {};
			wifiRefs.forEach((x) => { wMap[x.sid] = x.sel.value; });
			callSetPortBindings(pMap, wMap).then((r) => {
				saveBtn.disabled = false;
				if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not update bindings.'); return this.toast(msg.textContent, false); }
				this.toast(_('Port & Wi-Fi Router/Bridge roles applied.'), true);
				window.setTimeout(() => this.refreshAll(), 1800);
			}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('check'), _('Save Port & Wi-Fi Roles') ]) : '';

		return E('div', { 'class': 'abc-card', 'id': 'abc-port-matrix' }, [
			E('div', { 'class': 'abc-card-h abc-dev-h' }, [
				E('div', { 'class': 'abc-card-t' }, [
					ic('sliders'),
					E('div', {}, [
						E('strong', {}, [ _('Port & Wi-Fi Mode Assignment (Router vs Bridge)') ]),
						E('small', { 'class': 'abc-card-sub' }, [ _('Run any LAN port or Wi-Fi SSID in Router Mode (NAT) or Bridged to a Bridge WAN simultaneously.') ])
					])
				]),
				E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [
					!bridges.length ? E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => {
						this.wanEdit = 'new';
						this.wanNewMode = 'none';
						if (this.simple) this.go('internet');
						else if (this.tab == 'network' && this.sub == 'wan') this.drawNetWan();
						else this.go('network', 'wan');
						window.scrollTo({ top: 0, behavior: 'smooth' });
					} }, [ ic('plus'), _('Create Bridge WAN') ]) : '',
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go(this.simple ? 'wifi' : 'network', 'wifi') }, [ ic('wifi'), _('Manage / Add Wi-Fi SSIDs') ])
				])
			]),
			!bridges.length ? E('p', { 'class': 'abc-note', 'style': 'margin:0 0 10px' }, [
				_('No Bridge Mode WAN profile exists yet. Click "+ Create Bridge WAN" (your existing Router Mode internet stays safe), then switch any LAN port or Wi-Fi SSID to Bridge Mode here.')
			]) : E('p', { 'class': 'abc-note', 'style': 'margin:0 0 10px' }, [
				_('Need both Router Wi-Fi and Bridge Wi-Fi on the same band? Add an extra SSID in Wi-Fi Settings, then assign each SSID independently below.')
			]),
			E('div', { 'class': 'abc-table-wrap' }, [
				E('table', { 'class': 'abc-table' }, [
					E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Port / Wi-Fi SSID') ]), E('th', {}, [ _('Current Mode') ]), E('th', {}, [ _('Assigned Network') ]) ]) ]),
					E('tbody', {}, trs)
				])
			]),
			saveBtn ? E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ]) : ''
		]);
	},

	drawNetWan() {
		const rows = this.d.wan_rows || [];
		const isNew = (this.wanEdit === 'new');
		const defNewMode = this.wanNewMode || 'pppoe';
		const cur = isNew ? { iface: '', port: 'pon0', service_type: 'INTERNET', vlan: '', pbit: '', mtu: '', nat: true, ip_mode: 'ipv4', mode: defNewMode, bridge_ports: [], bridge_wifi: [] }
			: (rows.find((r) => r.iface == this.wanEdit) || rows.find((r) => r.iface == 'wan') || rows[0] || { iface: '', port: 'pon0', service_type: 'INTERNET', vlan: '', pbit: '', mtu: '', nat: true, ip_mode: 'ipv4', mode: defNewMode, bridge_ports: [], bridge_wifi: [] });
		const editingExisting = !isNew && !!cur.iface && rows.some((r) => r.iface == cur.iface);

		const selPort = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'pon0', 'selected': (cur.port || 'pon0') == 'pon0' ? '' : null }, [ 'PON Fibre (pon0)' ]),
			E('option', { 'value': 'lan1', 'selected': cur.port == 'lan1' ? '' : null }, [ 'Ethernet WAN (LAN 1)' ])
		]);
		const selSvc = E('select', { 'class': 'cbi-input-select' }, SERVICES.map(([ v, l ]) => E('option', { 'value': v, 'selected': (cur.service_type || 'INTERNET') == v ? '' : null }, [ l ])));
		const selMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'pppoe', 'selected': cur.mode == 'pppoe' ? '' : null }, [ _('PPPoE (Username & Password)') ]),
			E('option', { 'value': 'dhcp', 'selected': cur.mode == 'dhcp' ? '' : null }, [ _('Dynamic / IPoE (DHCP)') ]),
			E('option', { 'value': 'static', 'selected': cur.mode == 'static' ? '' : null }, [ _('Static IP') ]),
			E('option', { 'value': 'none', 'selected': cur.mode == 'none' ? '' : null }, [ _('Bridge Mode (Layer-2)') ])
		]);
		const inVlan = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '4094', 'placeholder': _('Optional (e.g. 4002)'), 'value': cur.vlan || '' });
		const inPbit = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '7', 'placeholder': '0–7', 'value': cur.pbit || '' });
		const inMtu = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1280', 'max': '1500', 'placeholder': '1492 / 1500', 'value': cur.mtu || '' });
		const selIpMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'ipv4', 'selected': cur.ip_mode != 'dual' ? '' : null }, [ 'IPv4' ]),
			E('option', { 'value': 'dual', 'selected': cur.ip_mode == 'dual' ? '' : null }, [ 'IPv4 / IPv6' ])
		]);
		const chkNat = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': cur.nat !== false ? '' : null });

		const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.username || '' });
		const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'value': cur.password || '' });
		const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inPass.type = inPass.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const inSvc = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional'), 'value': cur.service || '' });

		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.ipaddr || '' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.netmask || '255.255.255.0' });
		const inGw = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.gateway || '' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cur.dns2 || '' });

		const portByName = {};
		(this.d.ports || []).forEach((p) => { portByName[p.name] = p; });
		const portBridgeOwner = {};
		const wifiBridgeOwner = {};
		rows.forEach((r) => {
			if (r.mode == 'none') {
				(r.bridge_ports || []).forEach((p) => { portBridgeOwner[p] = r.iface; });
				(r.bridge_wifi || []).forEach((w) => { wifiBridgeOwner[w] = r.iface; });
			}
		});

		const bpSet = {}; (cur.bridge_ports || []).forEach((p) => { bpSet[p] = true; });
		const bwSet = {}; (cur.bridge_wifi || []).forEach((w) => { bwSet[w] = true; });
		const bpChks = [ 'lan1', 'lan2', 'lan3', 'lan4' ].map((p) => {
			const pi = portByName[p] || {};
			const brOwn = portBridgeOwner[p] || '';
			const chk = E('input', { 'type': 'checkbox', 'checked': bpSet[p] ? '' : null });
			const tagEl = E('small', { 'class': 'abc-card-sub', 'style': 'display:inline;margin-left:4px' }, []);
			return {
				p, chk, up: !!pi.up, brOwn, tagEl,
				el: E('label', { 'class': 'abc-bport' }, [ chk, `LAN ${p.slice(3)}`, pi.up ? ' (Connected)' : '', tagEl ])
			};
		});
		const bwChks = (this.d.wifi || []).map((w) => {
			const brOwn = wifiBridgeOwner[w.sid] || '';
			const chk = E('input', { 'type': 'checkbox', 'checked': bwSet[w.sid] ? '' : null });
			const tagEl = E('small', { 'class': 'abc-card-sub', 'style': 'display:inline;margin-left:4px' }, []);
			return {
				sid: w.sid, chk, brOwn, tagEl,
				el: E('label', { 'class': 'abc-bport' }, [ chk, `${w.band} (${w.ssid})`, tagEl ])
			};
		});

		const pppBox = E('div', {}, [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('PPPoE Username') ]), inUser ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('PPPoE Password') ]), E('div', { 'class': 'abc-pw' }, [ inPass, eyeBtn ]) ])
			]),
			E('div', { 'class': 'abc-field', 'style': 'max-width:320px' }, [ E('label', {}, [ _('Service Name') ]), inSvc ])
		]);
		const staticBox = E('div', {}, [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('IPv4 Address') ]), inIp ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
			]),
			E('div', { 'class': 'abc-field', 'style': 'max-width:320px' }, [ E('label', {}, [ _('Default Gateway') ]), inGw ])
		]);
		const dnsBox = E('div', { 'class': 'abc-row2' }, [
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
		]);
		const bridgeTitle = E('strong', { 'style': 'display:block;font-size:13px;margin-bottom:4px' }, [ _('LAN & Wi-Fi Ports for this Profile') ]);
		const bridgeSub = E('small', { 'class': 'abc-card-sub', 'style': 'display:block;margin-bottom:8px' }, []);
		const bridgeAccessTip = E('p', { 'class': 'abc-note', 'style': 'margin:8px 0 0' }, []);
		const hasBridges = rows.some((r) => r.mode == 'none');
		const routerActionsRow = E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, [
			!hasBridges ? E('button', { 'type': 'button', 'class': 'abs-pill-btn primary nk-sm-btn', 'click': () => {
				this.wanEdit = 'new';
				this.wanNewMode = 'none';
				this.drawNetWan();
				window.scrollTo({ top: 0, behavior: 'smooth' });
			} }, [ ic('plus'), _('Create Bridge WAN to Split Ports') ]) : E('button', { 'type': 'button', 'class': 'abs-pill-btn nk-sm-btn', 'click': () => {
				const el = document.getElementById('abc-port-matrix');
				if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
			} }, [ ic('sliders'), _('Move Ports Between Router & Bridge Below') ])
		]);
		const bridgeBox = E('div', { 'class': 'abc-bridge-box' }, [
			bridgeTitle,
			bridgeSub,
			E('div', { 'class': 'abc-bport-grid' }, bpChks.map((x) => x.el)),
			bwChks.length ? E('div', { 'style': 'margin-top:10px' }, [
				E('small', { 'class': 'abc-card-sub', 'style': 'margin-bottom:6px' }, [ _('Wi-Fi SSIDs') ]),
				E('div', { 'class': 'abc-bport-grid' }, bwChks.map((x) => x.el))
			]) : '',
			bridgeAccessTip,
			routerActionsRow
		]);

		let createAsNew = false;
		const headTitle = E('strong', {}, [ isNew ? _('New WAN Connection (Kept Separate from Existing)') : _('WAN Connection · %s (%s)').format(cur.label || cur.iface, cur.iface) ]);
		const warnTitle = E('strong', { 'style': 'display:block;font-size:13px;margin-bottom:4px' }, []);
		const warnDesc = E('p', { 'class': 'abc-note', 'style': 'margin:0 0 8px' }, []);
		const warnNewLbl = E('span', {}, []);
		const warnNewBtn = E('button', { 'type': 'button', 'class': 'abs-pill-btn primary nk-sm-btn', 'click': () => {
			createAsNew = true;
			headTitle.textContent = _('New WAN Connection (Existing %s Kept Active)').format(cur.iface);
			warnBox.hidden = true;
			if (saveAsNewBtn) saveAsNewBtn.hidden = true;
			if (saveBtnLbl) saveBtnLbl.textContent = _('Create New WAN Profile');
		} }, [ ic('plus'), warnNewLbl ]);
		const warnBox = E('div', { 'class': 'abc-bridge-box', 'style': 'margin-bottom:10px;border-color:rgba(245,158,11,0.45)', 'hidden': '' }, [
			warnTitle,
			warnDesc,
			warnNewBtn
		]);
		const lan1Hint = E('p', { 'class': 'abc-note', 'style': 'margin:8px 0 0;color:var(--abc-warn,#b45309)', 'hidden': '' }, [
			_('LAN 1 Ethernet WAN: plug upstream ISP/modem cable into the LAN 1 port (isolated from the LAN switch) and use a different subnet from Router LAN (%s).').format(this.d.lan?.ipaddr || '192.168.1.254')
		]);

		let prevSelMode = cur.mode || defNewMode;
		const syncMode = () => {
			const m = selMode.value;
			if (prevSelMode == 'none' && m != 'none')
				chkNat.checked = true;
			prevSelMode = m;
			pppBox.hidden = (m != 'pppoe');
			staticBox.hidden = (m != 'static');
			dnsBox.hidden = !(m == 'static' || m == 'dhcp');
			lan1Hint.hidden = (selPort.value != 'lan1' || m == 'none');
			bridgeBox.hidden = false;
			routerActionsRow.hidden = (m == 'none');
			if (m == 'none') {
				bridgeTitle.textContent = _('LAN & Wi-Fi Ports to Run in This Bridge Profile');
				bridgeSub.textContent = _('Checked ports/Wi-Fi are bridged transparently to this WAN VLAN/port. Leave your management port unchecked to keep 192.168.1.254 access.');
				bridgeAccessTip.textContent = _('Important: A Bridge Mode port connects straight through to the ISP/OLT and does NOT serve 192.168.1.254. Access router UI from another Router-Mode LAN port or Wi-Fi.');
			} else {
				bridgeTitle.textContent = _('LAN & Wi-Fi Ports Running in Router Mode (NAT · 192.168.1.254)');
				bridgeSub.textContent = hasBridges
					? _('Ports currently in Router Mode are active below; check any Bridged port to pull it back to Router Mode.')
					: _('All LAN ports & Wi-Fi SSIDs currently run in Router Mode. Create a Bridge WAN to dedicate specific ports to Bridge Mode.');
				bridgeAccessTip.textContent = '';
			}
			bpChks.forEach((x) => {
				const sameUplink = (x.p == selPort.value);
				const otherBr = (x.brOwn && x.brOwn != cur.iface) ? x.brOwn : '';
				if (sameUplink) {
					x.chk.hidden = false;
					x.chk.disabled = true;
					x.chk.checked = false;
					x.tagEl.textContent = _(' (WAN Uplink)');
				} else if (m == 'none') {
					x.chk.hidden = false;
					x.chk.disabled = false;
					x.tagEl.textContent = otherBr ? _(' [in %s]').format(otherBr) : '';
				} else if (x.brOwn) {
					x.chk.hidden = false;
					x.chk.checked = false;
					x.chk.disabled = false;
					x.tagEl.textContent = _(' [Bridged: %s — check to restore Router Mode]').format(x.brOwn);
				} else {
					x.chk.hidden = true;
					x.chk.checked = true;
					x.chk.disabled = true;
					x.tagEl.textContent = _(' [Router Mode]');
				}
			});
			bwChks.forEach((x) => {
				const otherBr = (x.brOwn && x.brOwn != cur.iface) ? x.brOwn : '';
				if (m == 'none') {
					x.chk.hidden = false;
					x.chk.disabled = false;
					x.tagEl.textContent = otherBr ? _(' [in %s]').format(otherBr) : '';
				} else if (x.brOwn) {
					x.chk.hidden = false;
					x.chk.checked = false;
					x.chk.disabled = false;
					x.tagEl.textContent = _(' [Bridged: %s — check to restore Router Mode]').format(x.brOwn);
				} else {
					x.chk.hidden = true;
					x.chk.checked = true;
					x.chk.disabled = true;
					x.tagEl.textContent = _(' [Router Mode]');
				}
			});
			const modeCrossed = editingExisting && !createAsNew && ((cur.mode != 'none' && m == 'none') || (cur.mode == 'none' && m != 'none'));
			const portCrossed = editingExisting && !createAsNew && !!cur.port && selPort.value != cur.port;
			if (modeCrossed) {
				const fromKind = (cur.mode == 'none') ? _('Bridge') : _('Router');
				const toKind = (m == 'none') ? _('Bridge') : _('Router');
				warnTitle.textContent = _('Editing existing %s Mode profile: %s').format(fromKind, cur.iface);
				warnDesc.textContent = _('Updating will convert %s to %s Mode. To keep %s running as %s and ADD a separate %s profile (even on the same VLAN %s):').format(cur.iface, toKind, cur.iface, fromKind, toKind, inVlan.value || 'port');
				warnNewLbl.textContent = _('Keep %s & Add New %s Instead').format(cur.iface, toKind);
			} else if (portCrossed) {
				warnTitle.textContent = _('Changing WAN Port of existing profile: %s').format(cur.iface);
				warnDesc.textContent = _('Saving will move %s from %s to %s. To keep %s active and ADD a second WAN profile on %s:').format(cur.iface, cur.port, selPort.value, cur.iface, selPort.value);
				warnNewLbl.textContent = _('Keep %s & Add New WAN on %s').format(cur.iface, selPort.value);
			}
			warnBox.hidden = !(modeCrossed || portCrossed);
		};
		selMode.addEventListener('change', () => {
			if (selMode.value == 'none') {
				bpChks.forEach((x) => { x.chk.checked = !!bpSet[x.p]; });
				bwChks.forEach((x) => { x.chk.checked = !!bwSet[x.sid]; });
			}
			syncMode();
		});
		selPort.addEventListener('change', syncMode);
		syncMode();

		const msg = E('span', { 'class': 'abc-msg' });
		const saveBtnLbl = E('span', {}, [ isNew ? _('Create New WAN Profile') : _('Update %s').format(cur.iface || 'WAN') ]);
		let saveBtn = null;
		let saveAsNewBtn = null;
		const submitProfile = (forceNew) => {
			const bports = bpChks.filter((x) => x.chk.checked && !x.chk.disabled).map((x) => x.p);
			const bwifi = bwChks.filter((x) => x.chk.checked && !x.chk.disabled).map((x) => x.sid);
			if (selMode.value == 'none') {
				const movingUp = bpChks.filter((x) => x.up && bports.indexOf(x.p) >= 0);
				const stayingUpLan = bpChks.filter((x) => x.up && x.p != selPort.value && bports.indexOf(x.p) < 0 && (!x.brOwn || x.brOwn == cur.iface));
				if (movingUp.length && !stayingUpLan.length) {
					const lbls = movingUp.map((x) => `LAN ${x.p.slice(3)}`).join(', ');
					if (!window.confirm(_('%s currently has a plugged-in cable! Bridging %s disconnects router web access (192.168.1.254) on that port (you will need another Router-Mode LAN port or Wi-Fi). Continue?').format(lbls, lbls)))
						return;
				}
			}
			if (saveBtn) saveBtn.disabled = true;
			if (saveAsNewBtn) saveAsNewBtn.disabled = true;
			msg.textContent = '';
			const targetIface = (forceNew || isNew || createAsNew) ? '' : (cur.iface || '');
			callSetInet(targetIface, selPort.value, selSvc.value, inVlan.value, inPbit.value, inMtu.value, chkNat.checked, selIpMode.value, selMode.value, inUser.value, inPass.value, inSvc.value, inIp.value, inMask.value, inGw.value, inDns1.value, inDns2.value, bports, bwifi).then((r) => {
				if (saveBtn) saveBtn.disabled = false;
				if (saveAsNewBtn) saveAsNewBtn.disabled = false;
				if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Save failed.'); return this.toast(msg.textContent, false); }
				this.wanNewMode = '';
				this.wanEdit = r.iface;
				this.toast(_('Saved %s on %s (%s).').format(r.iface, r.device, r.mode == 'none' ? 'BRIDGE' : r.mode.toUpperCase()), true);
				window.setTimeout(() => this.refreshAll(), 2200);
			}).catch((e) => {
				if (saveBtn) saveBtn.disabled = false;
				if (saveAsNewBtn) saveAsNewBtn.disabled = false;
				this.toast(e.message, false);
			});
		};
		saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => submitProfile(false) }, [ ic('check'), saveBtnLbl ]);
		saveAsNewBtn = editingExisting ? E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => submitProfile(true) }, [ ic('plus'), _('Save as New Profile') ]) : null;

		const mw = this.d.multiwan || {};
		const routerRows = rows.filter((r) => r.mode != 'none');
		let mwCard = null;
		if (mw.installed && (routerRows.length > 0 || (mw.wans || []).length > 0)) {
			const selMwMode = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'failover', 'selected': (mw.mode || 'failover') == 'failover' ? '' : null }, [ _('Failover (Primary + Backup)') ]),
				E('option', { 'value': 'balance', 'selected': mw.mode == 'balance' ? '' : null }, [ _('Load Balance (Split Traffic)') ]),
				E('option', { 'value': 'off', 'selected': mw.mode == 'off' ? '' : null }, [ _('Manual Metric Only (Off)') ])
			]);
			const mwMsg = E('span', { 'class': 'abc-msg' });
			const actIface = mw.active || this.d.wan_status?.iface || '';
			mwCard = E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('git-branch'), E('strong', {}, [ _('Multi-WAN & Failover Policy') ]) ]),
					E('span', { 'class': `abc-badge ${actIface ? 'strong' : 'fair'}` }, [ actIface ? _('Active Uplink: %s').format(actIface) : _('Waiting for Uplink') ])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Multi-WAN Mode') ]), selMwMode ]),
					E('div', { 'class': 'abc-field', 'style': 'display:flex;align-items:flex-end;gap:10px' }, [
						E('button', { 'type': 'button', 'class': 'btn cbi-button-action', 'click': () => {
							mwMsg.textContent = _('Applying Multi-WAN policy…');
							callSetMultiwan(selMwMode.value, '').then((res) => {
								if (!res?.ok) { mwMsg.textContent = res?.error || _('Failed.'); return this.toast(res?.error || _('Failed.'), false); }
								this.toast(_('Multi-WAN mode updated to %s.').format(res.mode), true);
								window.setTimeout(() => this.refreshAll(), 1500);
							});
						} }, [ _('Apply Policy') ]),
						mwMsg
					])
				]),
				E('p', { 'class': 'abc-note', 'style': 'margin:6px 0 0' }, [
					_('Use "Make Primary" on any Router WAN row below to route internet through that WAN first; when failover is enabled, traffic automatically switches if the primary drops.')
				])
			]);
		}

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('globe'), headTitle ]),
					E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => { this.wanEdit = 'new'; this.wanNewMode = 'none'; this.drawNetWan(); } }, [ ic('plus'), _('New Bridge WAN') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => { this.wanEdit = 'new'; this.wanNewMode = ''; this.drawNetWan(); } }, [ ic('plus'), _('New WAN Profile') ])
					])
				]),
				isNew ? E('p', { 'class': 'abc-note', 'style': 'margin:0 0 10px' }, [
					_('Creates a separate profile without overwriting existing connections. You can run 1 Router profile and 1 Bridge profile on the same VLAN (e.g. 4002), or pick another VLAN ID.')
				]) : '',
				warnBox,
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('WAN Port') ]), selPort ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Service Type') ]), selSvc ])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Connection Mode') ]), selMode ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('VLAN ID') ]), inVlan ])
				]),
				lan1Hint, pppBox, staticBox, dnsBox, bridgeBox,
				E('details', { 'class': 'abc-details', 'style': 'margin-top:10px' }, [
					E('summary', {}, [ _('Advanced WAN Options') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('802.1p Priority') ]), inPbit ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('MTU') ]), inMtu ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('IP Stack') ]), selIpMode ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkNat, _('Enable NAT')) ])
					])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg, saveAsNewBtn || '', saveBtn ])
			]),
			mwCard || '',
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('list'), E('strong', {}, [ _('Configured WAN Connections') ]) ]) ]),
				rows.length ? E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Profile / Port') ]), E('th', {}, [ _('Service') ]), E('th', {}, [ _('Mode') ]), E('th', {}, [ _('Status') ]), E('th', {}, [ _('IP') ]), E('th', {}, [ '' ]) ]) ]),
						E('tbody', {}, rows.map((r) => E('tr', {}, [
							E('td', {}, [ E('strong', {}, [ r.label ]), E('small', { 'class': 'abc-card-sub' }, [ r.iface + (r.mode != 'none' && r.priority < 99 ? ` · Prio #${r.priority}` : '') ]) ]),
							E('td', {}, [ r.service_type ]),
							E('td', {}, [ r.mode == 'none' ? _('Bridge Mode') : r.mode.toUpperCase() ]),
							E('td', {}, [ E('span', { 'class': `abc-badge ${r.mode == 'none' ? 'fair' : (r.up ? 'strong' : 'blocked')}` }, [ r.mode == 'none' ? _('BRIDGE') : (r.up ? _('UP') : _('DOWN')) ]), r.reason ? E('small', { 'class': 'abc-card-sub' }, [ r.reason ]) : '' ]),
							E('td', {}, [ r.ip || '-' ]),
							E('td', { 'class': 'abc-tr-act' }, [
								(r.mode != 'none' && routerRows.length > 1) ? E('button', { 'type': 'button', 'class': `abs-pill-btn nk-sm-btn${r.priority == 1 ? ' primary' : ''}`, 'click': () => {
									callSetMultiwan('', r.iface).then((res) => {
										if (!res?.ok) return this.toast(res?.error || _('Failed to set primary WAN.'), false);
										this.toast(_('%s set as Primary WAN.').format(r.iface), true);
										window.setTimeout(() => this.refreshAll(), 1500);
									});
								} }, [ r.priority == 1 ? _('Primary') : _('Make Primary') ]) : '',
								(r.mode != 'none' && routerRows.length > 1) ? ' ' : '',
								E('button', { 'type': 'button', 'class': `abs-pill-btn nk-sm-btn${(cur.iface == r.iface && !isNew) ? ' primary' : ''}`, 'click': () => {
									this.wanEdit = r.iface;
									this.wanNewMode = '';
									this.drawNetWan();
									window.scrollTo({ top: 0, behavior: 'smooth' });
								} }, [ ic('pencil'), (cur.iface == r.iface && !isNew) ? _('Editing Above') : _('Edit') ]),
								' ',
								E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => {
									if (!window.confirm(_('Delete WAN profile %s (%s)?').format(r.label, r.iface))) return;
									callDelInet(r.iface).then((res) => {
										if (!res?.ok) return this.toast(res?.error || _('Delete failed.'), false);
										if (this.wanEdit == r.iface) this.wanEdit = null;
										this.toast(_('Deleted %s.').format(r.iface), true);
										window.setTimeout(() => this.refreshAll(), 1500);
									});
								} }, [ ic('trash-2') ])
							])
						])))
					])
				]) : E('div', { 'class': 'abc-empty' }, [ ic('globe'), E('strong', {}, [ _('No WAN profiles configured yet') ]) ])
			]),
			this.renderPortMatrixCard()
		]);
	},

	drawNetLan() {
		const l = this.d.lan || {};
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.ipaddr || '192.168.1.254' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.netmask || '255.255.255.0' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8', 'value': l.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '1.1.1.1', 'value': l.dns2 || '' });
		const chkDhcp = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': l.dhcp_enabled !== false ? '' : null });
		const inStart = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '254', 'value': l.start || '100' });
		const inLimit = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '1000', 'value': l.limit || '150' });
		const inLease = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.leasetime || '12h' });
		const msg = E('span', { 'class': 'abc-msg' });
		const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			saveBtn.disabled = true; msg.textContent = '';
			callSetLan(inIp.value, inMask.value, chkDhcp.checked, inStart.value, inLimit.value, inLease.value, inDns1.value, inDns2.value).then((r) => {
				saveBtn.disabled = false;
				if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Save failed.'); return this.toast(msg.textContent, false); }
				this.toast(_('LAN & DHCP saved.'), true);
				window.setTimeout(() => this.refreshAll(), 2200);
			}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('check'), _('Save LAN & DHCP') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('LAN Interface') ]) ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Router IPv4 Address') ]), inIp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
					]),
					E('p', { 'class': 'abc-note' }, [ _('Router Mode (br-lan) ports: %s').format((l.bridge_ports || []).map((p) => `LAN ${p.slice(3)}`).join(', ') || 'none') ]),
					E('div', { 'class': 'abc-actions', 'style': 'justify-content:flex-start;margin-top:6px' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn nk-sm-btn', 'click': () => this.simple ? this.go('internet') : this.go('network', 'wan') }, [ ic('sliders'), _('Assign Ports / Wi-Fi (Router vs Bridge)') ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('server-cog'), E('strong', {}, [ _('DHCP Server') ]) ]),
						togRow(chkDhcp, _('Enabled'))
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Start Offset') ]), inStart ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Leases') ]), inLimit ])
					]),
					E('div', { 'class': 'abc-field', 'style': 'max-width:200px' }, [ E('label', {}, [ _('Lease Time') ]), inLease ]),
					E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ])
				])
			])
		]);
	},

	openAddWifiModal() {
		const radios = this.d.radios || [];
		const selDev = E('select', { 'class': 'cbi-input-select' }, radios.map((r) => E('option', { 'value': r.device }, [ r.band ])));
		const inSsid = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'placeholder': 'ABSNet-Guest' });
		const inKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'placeholder': _('Min 8 characters') });
		const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inKey.type = inKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const selEnc = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'sae-mixed' }, [ 'WPA2 / WPA3 Mixed' ]),
			E('option', { 'value': 'psk2' }, [ 'WPA2 Personal' ]),
			E('option', { 'value': 'sae' }, [ 'WPA3 Personal' ])
		]);
		const inMax = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '64', 'placeholder': _('Optional') });
		const chkIso = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': '' });
		const chkHid = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });
		const errP = E('p', { 'class': 'abc-msg bad', 'style': 'margin:8px 0 0' });
		ui.showModal(_('Add Wi-Fi Network'), [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Radio Band') ]), selDev ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security Mode') ]), selEnc ])
			]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Wi-Fi Name (SSID)') ]), inSsid ]),
			E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Password') ]), E('div', { 'class': 'abc-pw' }, [ inKey, eyeBtn ]) ]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Clients') ]), inMax ]),
				E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkIso, _('Client Isolation')) ])
			]),
			E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkHid, _('Hide Wi-Fi')) ]),
			errP,
			E('div', { 'class': 'abc-actions', 'style': 'margin-top:14px' }, [
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					errP.textContent = '';
					callAddWifi(selDev.value, inSsid.value, inKey.value, selEnc.value, chkHid.checked, chkIso.checked, inMax.value).then((r) => {
						if (!r?.ok) { errP.textContent = r?.error || _('Could not create Wi-Fi network.'); return; }
						ui.hideModal();
						this.toast(_('Added Wi-Fi %s.').format(r.ssid), true);
						window.setTimeout(() => this.refreshAll(), 1800);
					}).catch((e) => { errP.textContent = e.message; });
				} }, [ ic('plus'), _('Create Wi-Fi') ])
			])
		]);
	},

	drawNetWifi() {
		const nets = this.d.wifi || [];
		const refs = [];
		const syncCheck = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

		const cards = nets.map((n, idx) => {
			const is5 = !!n.is5;
			const inpName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'value': n.ssid || '' });
			const inpKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'value': n.key || '' });
			const strBar = E('i'); const strTxt = E('span');
			const updateStr = () => {
				const s = pwStrength(inpKey.value);
				strBar.style.width = `${s.pct}%`; strBar.className = `is-${s.cls}`; strTxt.textContent = s.label;
			};
			updateStr();
			inpKey.addEventListener('input', () => {
				updateStr();
				if (idx == 0 && syncCheck.checked) refs.forEach((r, j) => { if (j > 0 && r.n.primary) { r.inpKey.value = inpKey.value; r.updateStr(); } });
			});
			inpName.addEventListener('input', () => {
				if (idx == 0 && syncCheck.checked) refs.forEach((r, j) => { if (j > 0 && r.n.primary) r.inpName.value = inpName.value; });
			});

			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show / Hide password'), 'click': () => { inpKey.type = inpKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const copyBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Copy password'), 'click': () => copyText(inpKey.value, () => this.toast(_('Copied password.'), true)) }, [ ic('check') ]);
			const qrBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show QR Code'), 'click': () => this.openWifiQr({ ssid: inpName.value || n.ssid, key: inpKey.value || n.key, hidden: chkHide.checked, encryption: selEnc.value, band: n.band }) }, [ ic('scan') ]);
			const selEnc = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'sae-mixed', 'selected': n.encryption == 'sae-mixed' ? '' : null }, [ 'WPA2 / WPA3 Mixed' ]),
				E('option', { 'value': 'psk2', 'selected': n.encryption == 'psk2' ? '' : null }, [ 'WPA2 Personal' ]),
				E('option', { 'value': 'sae', 'selected': n.encryption == 'sae' ? '' : null }, [ 'WPA3 Personal' ])
			]);
			const selCh = E('select', { 'class': 'cbi-input-select' }, (is5 ? CH_5G : CH_2G).map((c) => E('option', { 'value': c, 'selected': String(n.channel) == c ? '' : null }, [ c == 'auto' ? _('Auto') : `Ch ${c}` ])));
			const selHt = E('select', { 'class': 'cbi-input-select' }, (is5 ? HT_5G : HT_2G).map((h) => E('option', { 'value': h, 'selected': n.htmode == h ? '' : null }, [ h ])));
			const inTx = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '10', 'max': '23', 'placeholder': _('Auto (dBm)'), 'value': n.txpower || '' });
			const inMax = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '64', 'placeholder': _('Unlimited'), 'value': n.maxassoc || '' });
			const chkOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.enabled ? '' : null });
			const chkHide = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.hidden ? '' : null });
			const chkIso = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.isolate ? '' : null });
			const chkWmm = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.wmm !== false ? '' : null });
			const msg = E('span', { 'class': 'abc-msg' });

			const btn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				btn.disabled = true; msg.textContent = '';
				const jobs = (idx == 0 && syncCheck.checked)
					? refs.filter((r) => r.n.primary).map((r) => callSetWifi(r.n.sid, inpName.value, inpKey.value, r.selEnc.value, r.chkHide.checked, r.chkOn.checked, r.chkIso.checked, r.chkWmm.checked, r.inMax.value, r.selCh.value, r.selHt.value, r.inTx.value))
					: [ callSetWifi(n.sid, inpName.value, inpKey.value, selEnc.value, chkHide.checked, chkOn.checked, chkIso.checked, chkWmm.checked, inMax.value, selCh.value, selHt.value, inTx.value) ];
				Promise.all(jobs).then((results) => {
					btn.disabled = false;
					const bad = results.find((r) => !r?.ok);
					if (bad) { msg.className = 'abc-msg bad'; msg.textContent = bad.error || _('Save failed.'); return this.toast(msg.textContent, false); }
					this.toast(_('Wi-Fi saved. Reloading…'), true);
					window.setTimeout(() => this.refreshAll(), 1800);
				}).catch((e) => { btn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), _('Save %s').format(n.primary ? n.band : n.ssid) ]);

			refs.push({ n, inpName, inpKey, selEnc, chkHide, chkOn, chkIso, chkWmm, inMax, selCh, selHt, inTx, updateStr });

			return E('div', { 'class': 'abc-card abc-wf-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						E('span', { 'class': `abc-band-ic ${is5 ? 'b5' : 'b2'}` }, [ ic('wifi') ]),
						E('div', {}, [
							E('strong', {}, [ n.primary ? `${n.band} Wi-Fi` : `${n.ssid} (${n.band})` ]),
							E('small', { 'class': 'abc-card-sub' }, [ n.primary ? (is5 ? _('High speed') : _('Long range')) : _('Additional SSID') ])
						])
					]),
					E('div', { 'style': 'display:flex;align-items:center;gap:8px' }, [
						!n.primary ? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => {
							if (!window.confirm(_('Delete Wi-Fi %s?').format(n.ssid))) return;
							callDelWifi(n.sid).then((r) => {
								if (!r?.ok) return this.toast(r?.error || _('Delete failed.'), false);
								this.toast(_('Deleted %s.').format(n.ssid), true);
								window.setTimeout(() => this.refreshAll(), 1500);
							});
						} }, [ ic('trash-2') ]) : '',
						togRow(chkOn, _('On'))
					])
				]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Wi-Fi Name (SSID)') ]), inpName ]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Password') ]),
					E('div', { 'class': 'abc-pw' }, [ inpKey, eyeBtn, copyBtn, qrBtn ]),
					E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ])
				]),
				E('details', { 'class': 'abc-details' }, [
					E('summary', {}, [ _('Advanced Radio Settings') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security Mode') ]), selEnc ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Clients') ]), inMax ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Channel') ]), selCh ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Bandwidth') ]), selHt ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Tx Power (dBm)') ]), inTx ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Region') ]), E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': n.country || 'IN', 'readonly': '' }) ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkHide, _('Hide Wi-Fi')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkIso, _('Client Isolation')) ])
					]),
					E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkWmm, _('WMM / QoS')) ])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg, btn ])
			]);
		});

		dom.content(this.body, [
			E('div', { 'class': 'abc-sync-bar', 'style': 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap' }, [
				togRow(syncCheck, _('Apply 2.4 GHz name & password to primary 5 GHz too')),
				E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.openAddWifiModal() }, [ ic('plus'), _('Add Wi-Fi Network') ])
			]),
			E('div', { 'class': 'abc-grid2' }, cards.length ? cards : [ E('div', { 'class': 'abc-card' }, [ _('No Wi-Fi radios available.') ]) ])
		]);
	},

	/* ==================== SECURITY ==================== */
	drawSecurity() {
		if (this.sub == 'access') return this.drawSecAccess();
		if (this.sub == 'fwd') return this.drawSecFwd();
		if (this.sub == 'dmz') return this.drawSecDmz();
		return this.drawSecFirewall();
	},

	drawSecAccess() {
		const all = this.d.clients || [];
		const acc = this.d.access || { mode: 'blacklist', blacklist: [], whitelist: [] };
		const isWL = acc.mode == 'whitelist';
		const bl = acc.blacklist || [];
		const wl = acc.whitelist || [];
		const nameByMac = {}; all.forEach((c) => { nameByMac[String(c.mac || '').toUpperCase()] = c.hostname; });

		const q = this.devQuery.trim().toLowerCase();
		const list = q ? all.filter((c) => `${c.hostname} ${c.ip} ${c.mac}`.toLowerCase().indexOf(q) >= 0) : all;
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text abc-search', 'placeholder': _('Search name, IP, or MAC…'), 'value': this.devQuery });
		search.addEventListener('input', () => { this.devQuery = search.value; this.drawSecAccess(); });

		const switchMode = (m) => {
			if (m == acc.mode) return;
			callSetMode(m).then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Could not switch mode.'), false);
				this.toast(m == 'whitelist' ? _('Whitelist Mode enabled.') : _('Blacklist Mode enabled.'), true);
				this.listTab = m; this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		};
		const toggleDev = (mac, lst, act, okMsg) => {
			callDevAccess(mac, lst, act).then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Action failed.'), false);
				this.toast(okMsg, true); this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		};
		const activeList = this.listTab == 'whitelist' ? wl : bl;
		const manMac = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'AA:BB:CC:DD:EE:FF' });

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('shield'),
						E('div', {}, [
							E('strong', {}, [ _('MAC Access Control') ]),
							E('small', { 'class': 'abc-card-sub' }, [ isWL ? _('Only whitelisted devices allowed.') : _('All devices allowed except blacklisted ones.') ])
						])
					]),
					E('div', { 'class': 'abc-mode-btns' }, [
						E('div', { 'class': 'abc-seg' }, [
							E('button', { 'type': 'button', 'class': !isWL ? 'active' : '', 'click': () => switchMode('blacklist') }, [ _('Blacklist') ]),
							E('button', { 'type': 'button', 'class': isWL ? 'active wl' : '', 'click': () => switchMode('whitelist') }, [ _('Whitelist') ])
						]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callAllowAll().then((r) => { if (!r?.ok) return this.toast(r?.error || _('Failed.'), false); this.toast(_('Added %d device(s) to Whitelist.').format(r.added || 0), true); this.listTab = 'whitelist'; this.refreshAll(); }) }, [ ic('check'), _('Allow All Connected') ])
					])
				])
			]),
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('monitor-smartphone'), E('strong', {}, [ _('Connected Devices (%d)').format(list.length) ]) ]),
					E('div', { 'class': 'abc-dev-tools' }, [ search ])
				]),
				list.length ? E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Device') ]), E('th', {}, [ _('IP') ]), E('th', {}, [ _('MAC') ]), E('th', {}, [ _('Signal') ]), E('th', {}, [ _('Status') ]), E('th', {}, [ '' ]) ]) ]),
						E('tbody', {}, list.map((c) => {
							const sig = c.type == 'wifi' ? sigLabel(c.signal) : { txt: _('Wired'), cls: 'wired' };
							const blocked = !!c.blocked;
							const actBtn = isWL
								? (c.whitelisted
									? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => toggleDev(c.mac, 'whitelist', 'remove', _('Removed %s.').format(c.hostname)) }, [ ic('ban'), _('Remove') ])
									: E('button', { 'type': 'button', 'class': 'btn cbi-button-positive abc-act-btn', 'click': () => toggleDev(c.mac, 'whitelist', 'add', _('Allowed %s.').format(c.hostname)) }, [ ic('check'), _('Allow') ]))
								: (c.blacklisted
									? E('button', { 'type': 'button', 'class': 'btn abc-unblock-btn abc-act-btn', 'click': () => toggleDev(c.mac, 'blacklist', 'remove', _('Unblocked %s.').format(c.hostname)) }, [ ic('check'), _('Unblock') ])
									: E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => toggleDev(c.mac, 'blacklist', 'add', _('Blocked %s.').format(c.hostname)) }, [ ic('ban'), _('Block') ]));
							return E('tr', { 'class': blocked ? 'abc-row-blocked' : '' }, [
								E('td', {}, [ E('div', { 'class': 'abc-dev-name' }, [
									ic(c.type == 'wifi' ? 'wifi' : 'ethernet-port'),
									E('div', {}, [ E('strong', {}, [ c.hostname ]), (c.nickname && c.orig_hostname && c.orig_hostname != c.nickname) ? E('small', { 'class': 'abc-card-sub' }, [ c.orig_hostname ]) : '' ]),
									E('button', { 'type': 'button', 'class': 'abc-chip-x', 'title': _('Rename device'), 'click': () => this.openRenameDevice(c) }, [ ic('pencil') ])
								]) ]),
								E('td', {}, [ c.ip ]), E('td', {}, [ c.mac ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${sig.cls}` }, [ sig.txt ]) ]),
								E('td', {}, [ E('span', { 'class': `abc-badge ${blocked ? 'blocked' : 'strong'}` }, [ blocked ? _('Blocked') : _('Allowed') ]) ]),
								E('td', { 'class': 'abc-tr-act' }, [ actBtn ])
							]);
						}))
					])
				]) : E('div', { 'class': 'abc-empty' }, [ ic('monitor-smartphone'), E('strong', {}, [ q ? _('No matching devices') : _('No connected devices') ]) ])
			]),
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-seg' }, [
						E('button', { 'type': 'button', 'class': this.listTab == 'blacklist' ? 'active bl' : '', 'click': () => { this.listTab = 'blacklist'; this.drawSecAccess(); } }, [ _('Blacklist (%d)').format(bl.length) ]),
						E('button', { 'type': 'button', 'class': this.listTab == 'whitelist' ? 'active wl' : '', 'click': () => { this.listTab = 'whitelist'; this.drawSecAccess(); } }, [ _('Whitelist (%d)').format(wl.length) ])
					]),
					E('div', { 'class': 'abc-man-add' }, [
						manMac,
						E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => { const m = manMac.value.trim().toUpperCase(); toggleDev(m, this.listTab, 'add', _('Updated %s.').format(m)); } }, [ ic('plus'), this.listTab == 'whitelist' ? _('Add') : _('Block') ])
					])
				]),
				activeList.length ? E('div', { 'class': 'abc-chip-grid' }, activeList.map((m) => E('div', { 'class': `abc-mac-chip ${this.listTab == 'whitelist' ? 'wl' : 'bl'}` }, [
					ic(this.listTab == 'whitelist' ? 'circle-check' : 'ban'),
					E('div', {}, [ E('strong', {}, [ nameByMac[m] || m ]), nameByMac[m] ? E('small', {}, [ m ]) : '' ]),
					E('button', { 'type': 'button', 'class': 'abc-chip-x', 'click': () => toggleDev(m, this.listTab, 'remove', _('Removed %s.').format(m)) }, [ ic('x') ])
				]))) : E('p', { 'class': 'abc-note' }, [ _('No entries yet.') ])
			])
		]);
		if (q) { search.focus(); search.setSelectionRange(q.length, q.length); }
	},

	drawSecFwd() {
		const rules = this.d.portfwds || [];
		const clients = this.d.clients || [];
		const inName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'CCTV / Game / Web' });
		const inProto = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'tcp udp' }, [ 'TCP + UDP' ]),
			E('option', { 'value': 'tcp' }, [ 'TCP' ]),
			E('option', { 'value': 'udp' }, [ 'UDP' ])
		]);
		const inExt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '8080' });
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'nk-lan-ips', 'placeholder': (this.d.lan?.ipaddr || '192.168.1.254').replace(/\.\d+$/, '.100') });
		const inInt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '80' });
		const dl = E('datalist', { 'id': 'nk-lan-ips' }, clients.map((c) => E('option', { 'value': c.ip }, [ `${c.hostname} (${c.ip})` ])));
		const msg = E('span', { 'class': 'abc-msg' });

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-presets' }, [
					E('span', { 'class': 'abc-preset-lbl' }, [ _('Presets:') ]),
					...PRESETS.map(([ label, pr, ext, intr ]) => E('button', {
						'type': 'button', 'class': 'abc-preset-chip',
						'click': () => { inName.value = label.replace(/[^A-Za-z0-9 _-]/g, ''); inProto.value = pr; inExt.value = ext; inInt.value = intr; inIp.focus(); }
					}, [ label ]))
				]),
				E('div', { 'class': 'abc-fwd-form' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Name') ]), inName ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Protocol') ]), inProto ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('External Port') ]), inExt ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Device IP') ]), inIp, dl ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Internal Port') ]), inInt ]),
					E('div', { 'class': 'abc-field abc-fwd-sub' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
						msg.textContent = '';
						callAddFwd(inName.value, inProto.value, inExt.value, inIp.value, inInt.value || inExt.value).then((r) => {
							if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not add rule.'); return this.toast(msg.textContent, false); }
							this.toast(_('Rule added.'), true); this.refreshAll();
						});
					} }, [ ic('plus'), _('Add') ]) ])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg ]),
				E('p', { 'class': 'abc-note abr-warn-note' }, [ _('Avoid port 7547 if TR-069 ACS management is active.') ])
			]),
			E('div', { 'class': 'abc-card' }, [
				rules.length ? E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Name') ]), E('th', {}, [ _('Protocol') ]), E('th', {}, [ _('External') ]), E('th', {}, [ _('Target IP') ]), E('th', {}, [ _('Internal') ]), E('th', {}, [ '' ]) ]) ]),
						E('tbody', {}, rules.map((r) => E('tr', {}, [
							E('td', {}, [ E('strong', {}, [ r.name ]) ]),
							E('td', {}, [ E('span', { 'class': 'abc-badge wifi' }, [ r.proto.toUpperCase() ]) ]),
							E('td', {}, [ r.src_dport ]), E('td', {}, [ r.dest_ip ]), E('td', {}, [ r.dest_port ]),
							E('td', { 'class': 'abc-tr-act' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => callDelFwd(r.sid).then((res) => { if (!res?.ok) return this.toast(res?.error || _('Delete failed.'), false); this.toast(_('Rule removed.'), true); this.refreshAll(); }) }, [ ic('trash-2'), _('Delete') ]) ])
						])))
					])
				]) : E('div', { 'class': 'abc-empty' }, [ ic('external-link'), E('strong', {}, [ _('No port forwarding rules yet') ]) ])
			])
		]);
	},

	drawSecDmz() {
		const dmz = this.d.security?.dmz || {};
		const clients = this.d.clients || [];
		const chkOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': dmz.enabled ? '' : null });
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'nk-dmz-ips', 'placeholder': (this.d.lan?.ipaddr || '192.168.1.254').replace(/\.\d+$/, '.100'), 'value': dmz.ipaddr || '' });
		const dl = E('datalist', { 'id': 'nk-dmz-ips' }, clients.map((c) => E('option', { 'value': c.ip }, [ `${c.hostname} (${c.ip})` ])));
		const msg = E('span', { 'class': 'abc-msg' });

		dom.content(this.body, [
			E('div', { 'class': 'abc-card', 'style': 'max-width:620px' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('DMZ Host') ]) ]),
					togRow(chkOn, _('Enabled'))
				]),
				E('p', { 'class': 'abc-info-p' }, [ _('Forwards unmatched inbound WAN traffic to a single LAN device. Use only for trusted servers or consoles behind their own firewall.') ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('DMZ Host IP Address') ]), inIp, dl ]),
				E('div', { 'class': 'abc-actions' }, [ msg, E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					msg.textContent = '';
					callSetDmz(chkOn.checked, inIp.value).then((r) => {
						if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Save failed.'); return this.toast(msg.textContent, false); }
						this.toast(r.enabled ? _('DMZ enabled for %s.').format(r.ipaddr) : _('DMZ disabled.'), true);
						this.refreshAll();
					});
				} }, [ ic('check'), _('Save DMZ') ]) ])
			])
		]);
	},

	drawSecFirewall() {
		const fw = this.d.security?.firewall || {};
		const chkSyn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.syn_flood !== false ? '' : null });
		const chkPing = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.allow_ping ? '' : null });
		const chkSw = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.flow_offloading !== false ? '' : null });
		const chkHw = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': fw.flow_offloading_hw !== false ? '' : null });

		dom.content(this.body, [
			E('div', { 'class': 'abc-card', 'style': 'max-width:620px' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('Firewall & Acceleration') ]) ]) ]),
				E('div', { 'class': 'abc-wifi-quick' }, [
					E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('SPI / SYN Flood Protection') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Drops malformed TCP SYN floods on WAN') ]) ]), togRow(chkSyn, '') ]),
					E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Respond to WAN Ping (ICMP)') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Allow external ping tests to WAN IP') ]) ]), togRow(chkPing, '') ]),
					E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Software Flow Offloading') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Accelerates NAT routing throughput') ]) ]), togRow(chkSw, '') ]),
					E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Hardware PPE Offloading') ]), E('small', { 'class': 'abc-card-sub' }, [ _('EN7528 hardware NAT offload (requires software offload)') ]) ]), togRow(chkHw, '') ])
				]),
				E('div', { 'class': 'abc-actions', 'style': 'margin-top:14px' }, [
					E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetFw(chkSyn.checked, chkPing.checked, chkSw.checked, chkHw.checked).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						this.toast(_('Firewall settings applied.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save Firewall') ])
				])
			])
		]);
	},

	/* ==================== APPLICATION ==================== */
	drawApplication() {
		if (this.sub == 'tr069') {
			const tr = this.d.tr069 || {};
			const selMode = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'provision', 'selected': tr.mode == 'provision' ? '' : null }, [ _('Active (Provision)') ]),
				E('option', { 'value': 'monitor', 'selected': tr.mode == 'monitor' ? '' : null }, [ _('Monitor Only') ]),
				E('option', { 'value': 'disabled', 'selected': tr.mode == 'disabled' ? '' : null }, [ _('Disabled') ])
			]);
			const inUrl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': tr.url || '' });
			const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': tr.username || '' });
			const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'placeholder': _('Keep existing') });
			const inIv = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '30', 'max': '86400', 'value': tr.periodic_interval || '3600' });
			const chkPer = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': tr.periodic_enable !== false ? '' : null });
			const chkTls = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': tr.verify_tls !== false ? '' : null });
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card', 'style': 'max-width:680px' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('TR-069 / ACS Management') ]) ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Mode') ]), selMode ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Inform Interval (sec)') ]), inIv ])
					]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('ACS URL') ]), inUrl ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('ACS Username') ]), inUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('ACS Password') ]), inPass ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkPer, _('Periodic Inform')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkTls, _('Verify TLS')) ])
					]),
					E('p', { 'class': 'abc-note' }, [ _('Connection Request Port: %s · User: %s').format(tr.cr_port || '7547', tr.cr_user || '-') ]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetTr069(selMode.value, inUrl.value, inUser.value, inPass.value, chkPer.checked, inIv.value, chkTls.checked).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						inPass.value = ''; this.toast(_('TR-069 settings saved.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save ACS') ]) ])
				])
			]);
		}

		if (this.sub == 'upnp') {
			const up = this.d.apps?.upnp || {};
			const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.enabled ? '' : null });
			const chkNat = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.enable_natpmp !== false ? '' : null });
			const chkSec = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': up.secure_mode !== false ? '' : null });
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card', 'style': 'max-width:620px' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('plug'), E('strong', {}, [ _('UPnP & NAT-PMP') ]) ]), togRow(chkEn, _('Enabled')) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Allows games, consoles, and media apps on your LAN to request temporary port mappings automatically.') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkNat, _('Enable NAT-PMP')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkSec, _('Secure Mode (own IP only)')) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetUpnp(chkEn.checked, chkNat.checked, chkSec.checked).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						this.toast(r.enabled ? _('UPnP enabled.') : _('UPnP disabled.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save UPnP') ]) ])
				])
			]);
		}

		if (this.sub == 'ddns') {
			const dd = this.d.apps?.ddns || {};
			const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': dd.enabled ? '' : null });
			const selSvc = E('select', { 'class': 'cbi-input-select' }, DDNS_PROVIDERS.map(([ v, l ]) => E('option', { 'value': v, 'selected': dd.service_name == v ? '' : null }, [ l ])));
			const inDom = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'home.duckdns.org', 'value': dd.domain || '' });
			const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': dd.username || '' });
			const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'placeholder': dd.password_set ? _('Keep existing') : _('Password / Token') });
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card', 'style': 'max-width:620px' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('globe'), E('strong', {}, [ _('Dynamic DNS (DDNS)') ]) ]), togRow(chkEn, _('Enabled')) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Service Provider') ]), selSvc ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hostname / Domain') ]), inDom ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Username') ]), inUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Password / Token') ]), inPass ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetDdns(chkEn.checked, selSvc.value, inDom.value, inUser.value, inPass.value).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						inPass.value = ''; this.toast(r.enabled ? _('DDNS saved and enabled.') : _('DDNS disabled.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save DDNS') ]) ])
				])
			]);
		}

		if (this.sub == 'voice') {
			const vc = this.d.apps?.voice || {};
			const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': vc.enabled ? '' : null });
			const inReg = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'ims.example.com', 'value': vc.registrar || '' });
			const inPort = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'value': vc.registrar_port || '5060' });
			const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '+91...', 'value': vc.user || '' });
			const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': vc.password_set ? _('Keep existing') : _('SIP Password') });
			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show password'), 'click': () => { inPass.type = inPass.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const inDisp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': vc.display_name || '' });
			const selTr = E('select', { 'class': 'cbi-input-select' }, [ 'udp', 'tcp', 'tls' ].map((t) => E('option', { 'value': t, 'selected': (vc.transport || 'udp') == t ? '' : null }, [ t.toUpperCase() ])));
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card', 'style': 'max-width:660px' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('phone'), E('strong', {}, [ _('Voice / VoIP (FXS Line 1)') ]) ]),
						E('div', { 'style': 'display:flex;gap:10px;align-items:center' }, [
							E('span', { 'class': `abc-badge ${vc.enabled ? 'strong' : 'fair'}` }, [ vc.enabled ? _('Enabled') : _('Disabled') ]),
							togRow(chkEn, _('Enabled'))
						])
					]),
					E('p', { 'class': 'abc-info-p' }, [ _('Configure SIP credentials for the FXS Phone Port (Line 1).') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SIP Registrar / Proxy') ]), inReg ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SIP Port') ]), inPort ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SIP Username / Number') ]), inUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SIP Password') ]), E('div', { 'class': 'abc-pw' }, [ inPass, eyeBtn ]) ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Display Name') ]), inDisp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Transport') ]), selTr ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetVoice(chkEn.checked, inReg.value, inPort.value, inUser.value, inPass.value, inDisp.value, selTr.value).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						inPass.value = ''; this.toast(r.enabled ? _('Voice settings saved.') : _('Voice service disabled.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save Voice') ]) ])
				])
			]);
		}

		// Tailscale
		const ts = this.ts || {};
		const inst = !!ts.installed;
		const running = !!ts.running;
		const connected = ts.backend_state == 'Running';
		const stBadge = !inst ? { txt: _('Next Build'), cls: 'fair' }
			: connected ? { txt: _('Connected'), cls: 'strong' }
			: ts.backend_state == 'NeedsLogin' ? { txt: _('Needs Login'), cls: 'fair' }
			: running ? { txt: ts.backend_state || _('Starting'), cls: 'wifi' }
			: { txt: _('Stopped'), cls: 'blocked' };
		const inKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'off', 'placeholder': 'tskey-auth-...' });
		const keyEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inKey.type = inKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const inRoutes = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': '192.168.1.0/24' });
		const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': this.d.system?.hostname || '' });
		const chkAcc = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });
		const chkExit = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

		return dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('waypoints'), E('strong', {}, [ 'Tailscale VPN' ]) ]), E('span', { 'class': `abc-badge ${stBadge.cls}` }, [ stBadge.txt ]) ]),
					!inst ? E('p', { 'class': 'abc-info-p' }, [ _('Tailscale is built into firmware absnet-v2026.12.58 (SquashFS). Flash that build to activate Tailscale right here without using overlay space.') ]) : '',
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Version'), ts.version || '-'),
						kvRow(_('Tailscale IP'), (ts.ips || []).join(', ') || '-'),
						kvRow(_('Node / Peers'), `${ts.hostname || '-'} · ${ts.peer_count ?? 0} peers`)
					]),
					ts.auth_url ? E('div', { 'style': 'margin-top:12px' }, [ E('a', { 'class': 'abs-pill-btn primary', 'href': ts.auth_url, 'target': '_blank', 'rel': 'noopener' }, [ ic('external-link'), _('Open Tailscale Login') ]) ]) : '',
					ts.last_log ? E('pre', { 'class': 'nk-pre', 'style': 'margin-top:10px' }, [ ts.last_log ]) : '',
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'disabled': inst ? null : '', 'click': () => callTsToggle(!running).then(() => { this.toast(running ? _('Stopping…') : _('Starting…'), true); window.setTimeout(() => this.refreshAll(), 2000); }) }, [ running ? _('Stop Service') : _('Start Service') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'disabled': (inst && running) ? null : '', 'click': () => callTsDown().then(() => { this.toast(_('Disconnected.'), true); window.setTimeout(() => this.refreshAll(), 1500); }) }, [ _('Disconnect') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'disabled': (inst && running) ? null : '', 'click': () => { if (window.confirm(_('Log out from Tailscale?'))) callTsLogout().then(() => { this.toast(_('Logged out.'), true); window.setTimeout(() => this.refreshAll(), 1500); }); } }, [ _('Logout') ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('lock'), E('strong', {}, [ _('Connect & Routes') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Auth Key (Optional)') ]), E('div', { 'class': 'abc-pw' }, [ inKey, keyEye ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Advertise LAN Subnet') ]), inRoutes ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Node Hostname') ]), inHost ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkAcc, _('Accept Routes')) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkExit, _('Exit Node')) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'disabled': inst ? null : '', 'click': () => callTsUp(inKey.value, inRoutes.value, chkAcc.checked, chkExit.checked, inHost.value).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Could not connect.'), false);
						inKey.value = ''; this.toast(_('Connecting Tailscale…'), true); window.setTimeout(() => this.refreshAll(), 3500);
					}) }, [ ic('check'), _('Connect') ]) ])
				])
			])
		]);
	},

	/* ==================== MAINTENANCE ==================== */
	fetchLogs() {
		callLogs(100, this.logFilter).then((r) => {
			this.logLines = (r && r.lines) ? r.lines : [];
			if (this.simple && this.tab == 'system' && this.simpleSysSub == 'diag') this.drawSimpleSystemModern();
			else if (this.tab == 'maintenance' && this.sub == 'logs') this.drawMaintenance();
		}).catch(() => { this.logLines = []; });
	},

	drawMaintenance() {
		if (this.sub == 'lednas')
			return dom.content(this.body, this.buildLedNasCards());

		if (this.sub == 'device') {
			const sys = this.d.system || {};
			const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': sys.hostname || '' });
			const selUser = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'root' }, [ _('root (Super-Admin)') ]),
				E('option', { 'value': 'admin' }, [ _('admin (Customer Portal)') ])
			]);
			const p1 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
			const p2 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
			const strBar = E('i'); const strTxt = E('span');
			p1.addEventListener('input', () => {
				const s = pwStrength(p1.value);
				strBar.style.width = `${s.pct}%`; strBar.className = `is-${s.cls}`; strTxt.textContent = p1.value ? s.label : '';
			});
			return dom.content(this.body, [
				E('div', { 'class': 'abc-grid2' }, [
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('key-round'), E('strong', {}, [ _('Change Password') ]) ]) ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Account') ]), selUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('New Password') ]), p1, E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]) ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirm Password') ]), p2 ]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
							if (p1.value.length < 6) return this.toast(_('Password must be at least 6 characters.'), false);
							if (p1.value !== p2.value) return this.toast(_('Passwords do not match.'), false);
							callSetPw(selUser.value, p1.value).then((r) => {
								if (!r?.ok) return this.toast(r?.error || _('Update failed.'), false);
								p1.value = ''; p2.value = ''; strBar.style.width = '0%'; strTxt.textContent = '';
								this.toast(_('Updated password for %s.').format(r.user), true);
							});
						} }, [ ic('key-round'), _('Update Password') ]) ])
					]),
					E('div', { 'class': 'abc-card' }, [
						E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('router'), E('strong', {}, [ _('Device Hostname') ]) ]) ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hostname') ]), inHost ]),
						E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetHost(inHost.value).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Invalid hostname.'), false);
							this.toast(_('Hostname updated.'), true); this.refreshAll();
						}) }, [ ic('check'), _('Save Hostname') ]) ])
					])
				])
			]);
		}

		if (this.sub == 'ssh') {
			const sv = this.d.services || {};
			const chkSsh = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sv.ssh_enabled !== false ? '' : null });
			const inPort = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'value': sv.ssh_port || '22' });
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card', 'style': 'max-width:520px' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('square-terminal'), E('strong', {}, [ _('SSH Access (Dropbear)') ]) ]), togRow(chkSsh, _('Enabled')) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('SSH login is allowed only for the super-admin root account. The customer admin account is always blocked.') ]),
					E('div', { 'class': 'abc-field', 'style': 'max-width:200px' }, [ E('label', {}, [ _('SSH Port') ]), inPort ]),
					E('div', { 'class': 'abc-actions' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetSvc(chkSsh.checked, inPort.value).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						this.toast(_('SSH settings updated.'), true); this.refreshAll();
					}) }, [ ic('check'), _('Save SSH') ]) ])
				])
			]);
		}

		if (this.sub == 'diag') {
			const selTool = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'ping' }, [ 'Ping' ]),
				E('option', { 'value': 'traceroute' }, [ 'Traceroute' ]),
				E('option', { 'value': 'nslookup' }, [ 'DNS Lookup (nslookup)' ])
			]);
			const inTarget = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8 or google.com', 'value': 'google.com' });
			const inCnt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '8', 'value': '4' });
			const pre = E('pre', { 'class': 'nk-pre' }, [ this.diagOut || _('Run Ping, Traceroute, or DNS Lookup to inspect network reachability.') ]);
			const meta = E('small', { 'class': 'abc-card-sub' }, [ this.diagMeta ]);
			const runBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				runBtn.disabled = true;
				pre.textContent = _('Running %s on %s…').format(selTool.value, inTarget.value);
				callDiag(selTool.value, inTarget.value, +inCnt.value || 4).then((r) => {
					runBtn.disabled = false;
					if (!r?.ok) { this.diagOut = r?.error || _('Failed.'); this.diagMeta = ''; pre.textContent = this.diagOut; return; }
					this.diagOut = r.output || _('(no output)');
					this.diagMeta = `${r.tool} ${r.target} · exit ${r.rc}`;
					pre.textContent = this.diagOut;
					meta.textContent = this.diagMeta;
				}).catch((e) => { runBtn.disabled = false; pre.textContent = e.message; });
			} }, [ ic('activity'), _('Run Test') ]);

			return dom.content(this.body, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('activity'), E('strong', {}, [ _('Network Diagnostics') ]) ]), meta ]),
					E('div', { 'class': 'nk-diag-row' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Tool') ]), selTool ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Target IP / Hostname') ]), inTarget ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Count') ]), inCnt ]),
						E('div', { 'class': 'abc-field abc-fwd-sub' }, [ runBtn ])
					]),
					pre
				])
			]);
		}

		if (this.sub == 'logs') {
			const inFlt = E('input', { 'type': 'search', 'class': 'cbi-input-text abc-search', 'placeholder': _('Filter logs…'), 'value': this.logFilter });
			const lines = this.logLines || [];
			return dom.content(this.body, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h abc-dev-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('scroll-text'), E('strong', {}, [ _('System Log (%d lines)').format(lines.length) ]) ]),
						E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [
							inFlt,
							E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => { this.logFilter = inFlt.value; this.fetchLogs(); } }, [ ic('refresh-cw'), _('Refresh') ])
						])
					]),
					E('pre', { 'class': 'nk-pre nk-log-pre' }, [ this.logLines === null ? _('Loading logs…') : (lines.length ? lines.join('\n') : _('No matching log entries.')) ])
				])
			]);
		}

		// Backup & Reboot
		const sid = L.env.sessionid || '';
		return dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('download'), E('strong', {}, [ _('Backup & Firmware') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Download a snapshot of your current router configuration, or open firmware upgrade management.') ]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('form', { 'method': 'post', 'action': '/cgi-bin/cgi-backup', 'style': 'display:inline' }, [
							E('input', { 'type': 'hidden', 'name': 'sessionid', 'value': sid }),
							E('button', { 'type': 'submit', 'class': 'btn cbi-button-positive nk-form-btn' }, [ ic('download'), _('Download Backup') ])
						]),
						E('a', { 'class': 'abs-pill-btn', 'href': L.url('admin/settings/updates') }, [ ic('hard-drive-download'), _('Firmware Upgrade') ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('power'), E('strong', {}, [ _('Restart & Reboot') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Reload Wi-Fi radios without dropping Ethernet, or perform a full router reboot (~45 seconds).') ]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callRestartWifi().then(() => this.toast(_('Reloading Wi-Fi…'), true)) }, [ ic('wifi'), _('Restart Wi-Fi') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'click': () => {
							if (!window.confirm(_('Reboot the router now?'))) return;
							callReboot().then(() => this.toast(_('Router is rebooting…'), true));
						} }, [ ic('power'), _('Reboot Router') ])
					])
				])
			])
		]);
	},

	/* ==================== SMART FEATURES (BAND STEERING, GUEST WI-FI, PARENTAL, SPEEDTEST, SQM, LED, NAS, PWA) ==================== */
	drawHwStrip() {
		const hw = this.d.hw_load || {};
		const ppeTxt = hw.sqm_active ? _('HW PPE Bypassed (Global SQM)')
			: (hw.ppe_hw !== false ? _('HW PPE Active (Line Rate)') : _('Software NAT'));
		const ppeCls = (hw.ppe_hw !== false && !hw.sqm_active) ? 'strong' : 'fair';
		const memAvail = hw.mem_avail_mb ?? this.d.system?.mem_avail_mb ?? 0;
		const memCls = (memAvail > 0 && memAvail < 45) ? 'fair' : 'strong';
		return E('div', { 'class': 'abc-card', 'style': 'padding:12px 16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between' }, [
			E('div', { 'style': 'display:flex;align-items:center;gap:8px' }, [
				ic('cpu'),
				E('strong', { 'style': 'font-size:13px' }, [ _('Hardware Protection') ]),
				E('small', { 'class': 'abc-card-sub' }, [ `CPU Load ${hw.cpu_load || '0.00'}` ])
			]),
			E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' }, [
				E('span', { 'class': `abc-badge ${ppeCls}` }, [ ppeTxt ]),
				E('span', { 'class': `abc-badge ${memCls}` }, [ `Free RAM ${memAvail} MB` ]),
				(hw.capped_count > 0) ? E('span', { 'class': 'abc-badge wifi' }, [ _('%d/16 Capped · Others HW PPE').format(hw.capped_count) ]) : ''
			])
		]);
	},

	drawSpeedTestCard() {
		const st0 = this.d.speedtest || { installed: true, state: 'idle', history: [] };
		const card = E('div', { 'class': 'abc-card' });
		let polling = null;

		const stopPoll = () => {
			if (polling) { window.clearInterval(polling); polling = null; }
		};

		const renderSt = (s) => {
			const running = (s.state == 'running');
			const pct = Math.max(0, Math.min(100, Math.round((+(s.progress ?? 0)) * 100)));
			const last = (s.state == 'done' && s.down != null) ? s : ((s.history && s.history[0]) ? s.history[0] : null);
			const badge = running ? { txt: _('Testing…'), cls: 'wifi' }
				: (s.state == 'done') ? { txt: _('Complete'), cls: 'strong' }
				: (s.state == 'failed') ? { txt: _('Failed'), cls: 'fair' }
				: { txt: _('Ready'), cls: 'fair' };

			const runBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button-positive',
				'disabled': (!s.installed || running) ? '' : null,
				'click': () => {
					runBtn.disabled = true;
					callSpeedStart().then((r) => {
						if (!r?.ok && r?.error != 'running') {
							runBtn.disabled = false;
							return this.toast(r?.error || _('Could not start speed test.'), false);
						}
						renderSt({ ...s, state: 'running', phase: 'start', progress: 0.02 });
						startPoll();
					}).catch((e) => { runBtn.disabled = false; this.toast(e?.message || _('Failed.'), false); });
				}
			}, [ ic(running ? 'refresh-cw' : 'gauge'), running ? _('Testing…') : _('Run Speed Test') ]);

			const histRows = (s.history || []).slice(0, 3);
			dom.content(card, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('gauge'), E('strong', {}, [ _('Internet Speed Test') ]) ]),
					E('span', { 'class': `abc-badge ${badge.cls}` }, [ badge.txt ])
				]),
				running ? E('div', { 'style': 'margin:8px 0 12px' }, [
					E('div', { 'style': 'display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;color:var(--u-t3)' }, [
						E('span', {}, [ s.phase ? _('%s phase…').format(String(s.phase).toUpperCase()) : _('Starting…') ]),
						E('strong', {}, [ s.mbps != null ? `${fmtNum(s.mbps, 1)} Mbps` : `${pct}%` ])
					]),
					E('div', { 'class': 'abs-mem' }, [ E('i', { 'style': `width:${pct}%` }) ])
				]) : (last ? E('div', { 'class': 'abc-row2', 'style': 'margin-bottom:10px' }, [
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Download'), last.down != null ? `${fmtNum(last.down, 1)} Mbps` : '-'),
						kvRow(_('Upload'), last.up != null ? `${fmtNum(last.up, 1)} Mbps` : '-')
					]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						kvRow(_('Ping / Jitter'), last.latency != null ? `${fmtNum(last.latency, 1)} ms${last.jitter != null ? ` · ${fmtNum(last.jitter, 1)}` : ''}` : '-'),
						kvRow(_('Server'), last.server?.sponsor || last.server?.name || '-')
					])
				]) : E('p', { 'class': 'abc-info-p' }, [ _('Measure live fiber throughput directly from the router WAN port without Wi-Fi bottlenecks.') ])),
				s.state == 'failed' && s.error ? E('p', { 'class': 'abc-note abr-warn-note', 'style': 'margin:0 0 8px' }, [ s.error ]) : '',
				histRows.length > 1 ? E('p', { 'class': 'abc-note', 'style': 'margin:0 0 8px' }, [
					_('Recent: ') + histRows.map((h) => `${fmtNum(h.down, 0)}/${fmtNum(h.up, 0)} Mbps`).join(' · ')
				]) : '',
				E('div', { 'class': 'abc-actions' }, [ runBtn ])
			]);
		};

		const startPoll = () => {
			if (polling) return;
			polling = window.setInterval(() => {
				if (!card.isConnected) { stopPoll(); return; }
				callSpeedStatus().then((r) => {
					if (!r) return;
					this.d.speedtest = r;
					renderSt(r);
					if (r.state != 'running') stopPoll();
				}).catch(() => {});
			}, 1100);
		};

		renderSt(st0);
		if (st0.state == 'running') window.setTimeout(startPoll, 200);
		return card;
	},

	openPwaModal() {
		const isHttps = (window.location.protocol == 'https:');
		const hostUrl = window.location.origin;
		const instBtn = deferredPwaPrompt ? E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			const p = deferredPwaPrompt;
			deferredPwaPrompt = null;
			p.prompt();
			p.userChoice?.catch(() => {});
			ui.hideModal();
		} }, [ ic('download'), _('Install App Now') ]) : '';

		ui.showModal(_('Install ABSNet Mobile App'), [
			E('p', { 'class': 'abc-info-p' }, [
				_('Add this router console to your phone Home Screen so it launches full-screen just like an app — no Play Store or extra RAM needed.')
			]),
			!isHttps ? E('p', { 'class': 'abc-note abr-warn-note' }, [ _('Tip: Open using https://%s for app installation support.').format(window.location.host) ]) : '',
			E('div', { 'class': 'abc-wifi-quick', 'style': 'margin-bottom:12px' }, [
				kvRow(_('Android (Chrome)'), _('Tap Menu (⋮) → Install app / Add to Home screen')),
				kvRow(_('iPhone / iPad (Safari)'), _('Tap Share (↑) → Add to Home Screen')),
				kvRow(_('Router URL'), hostUrl)
			]),
			E('div', { 'class': 'abc-actions' }, [
				instBtn,
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => copyText(hostUrl, () => this.toast(_('App URL copied.'), true)) }, [ ic('check'), _('Copy Link') ]),
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': ui.hideModal }, [ _('Close') ])
			])
		]);
	},

	drawHomeSmartCard() {
		const gw = this.d.guest_wifi || {};
		const ff = this.d.family_filter || {};
		const leds = this.d.leds || { on: true };
		const sw = this.d.smart_wifi || {};
		const ffLabel = ff.mode == 'family' ? _('Family Safe (Ad + Adult)')
			: ff.mode == 'adblock' ? _('Ad Block (DoH)') : _('Standard ISP DNS');
		const ledBtn = E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
			ledBtn.disabled = true;
			callSetLeds(!leds.on, !!leds.night_enabled, leds.off_time || '23:00', leds.on_time || '07:00').then((r) => {
				if (!r?.ok) { ledBtn.disabled = false; return this.toast(r?.error || _('Failed.'), false); }
				this.toast(r.on ? _('Front LEDs turned On.') : _('Front LEDs turned Off.'), true);
				this.refreshAll();
			});
		} }, [ ic(leds.on !== false ? 'moon' : 'sun'), leds.on !== false ? _('Turn LEDs Off') : _('Turn LEDs On') ]);

		return E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('sparkles'), E('strong', {}, [ _('Smart Home & Mobile App') ]) ]),
				E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.openPwaModal() }, [ ic('download'), _('Mobile App') ])
			]),
			E('div', { 'class': 'abc-wifi-quick', 'style': 'margin-bottom:12px' }, [
				kvRow(_('Band Steering'), sw.band_steering ? _('Active (2.4 ↔ 5 GHz)') : _('Off')),
				kvRow(_('Guest Wi-Fi'), gw.enabled ? `${gw.ssid}${gw.remaining_min > 0 ? ` (${gw.remaining_min}m left)` : ''}` : _('Off')),
				kvRow(_('Family Protection'), ffLabel + (ff.adblock_lite ? ' + AdBlock-Lite' : '')),
				kvRow(_('Front Panel LEDs'), (leds.on !== false ? _('On') : _('Off')) + (leds.night_enabled ? ` · Night ${leds.off_time}–${leds.on_time}` : ''))
			]),
			E('div', { 'class': 'abr-sys-acts' }, [
				ledBtn,
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go(this.simple ? 'wifi' : 'network', 'wifi') }, [ ic('wifi'), _('Guest Wi-Fi') ]),
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go(this.simple ? 'devices' : 'security', 'access') }, [ ic('shield'), _('Family & Limits') ])
			])
		]);
	},

	appendWifiEnhancements() {
		const sw = this.d.smart_wifi || {};
		const gw = this.d.guest_wifi || {};
		const ws = this.d.wifi_schedule || {};

		// 1. Smart Band Steering & Roaming
		const chkBs = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sw.band_steering ? '' : null, 'disabled': sw.available === false ? '' : null });
		const chkKv = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': (sw.kv_roaming || sw.band_steering) ? '' : null });
		const chkFt = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sw.fast_roaming ? '' : null });
		chkBs.addEventListener('change', () => { if (chkBs.checked) chkKv.checked = true; });

		const smartCard = E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('radio-tower'), E('strong', {}, [ _('Smart Band Steering & Roaming') ]) ]),
				E('span', { 'class': `abc-badge ${sw.band_steering ? 'strong' : 'fair'}` }, [ sw.band_steering ? _('Active') : _('Off') ])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Guides dual-band phones onto fast 5 GHz nearby and smoothly back to 2.4 GHz through walls (0% CPU/PPE forwarding overhead).') ]),
			E('div', { 'class': 'abc-wifi-quick' }, [
				E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('Smart Band Steering (usteer)') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Gentle signal-based 2.4 ↔ 5 GHz steering') ]) ]), togRow(chkBs, '') ]),
				E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('802.11k/v Assisted Roaming') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Needed for modern iPhone/Android seamless switching') ]) ]), togRow(chkKv, '') ]),
				E('div', { 'class': 'abc-wq-row' }, [ E('div', {}, [ E('strong', {}, [ _('802.11r Fast Roaming (2+ Routers)') ]), E('small', { 'class': 'abc-card-sub' }, [ _('Fast handoff across two ABSNet routers with the same SSID/password') ]) ]), togRow(chkFt, '') ])
			]),
			E('div', { 'class': 'abc-actions', 'style': 'margin-top:12px' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetSmartWifi(chkBs.checked, chkKv.checked, chkFt.checked).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(_('Smart Wi-Fi settings saved.'), true);
					this.refreshAll();
				}) }, [ ic('check'), _('Save Smart Wi-Fi') ])
			])
		]);

		// 2. Wi-Fi Night Schedule
		const chkSch = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': ws.enabled ? '' : null });
		const inWOff = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': ws.off_time || '23:30' });
		const inWOn = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': ws.on_time || '06:30' });
		const schedCard = E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('moon'), E('strong', {}, [ _('Wi-Fi Night Schedule') ]) ]),
				togRow(chkSch, _('Enabled'))
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Automatically powers down Wi-Fi radios overnight while keeping LAN ports connected.') ]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Turn Wi-Fi Off') ]), inWOff ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Turn Wi-Fi On') ]), inWOn ])
			]),
			E('div', { 'class': 'abc-actions' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetWifiSched(chkSch.checked, inWOff.value, inWOn.value).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(r.enabled ? _('Wi-Fi Night Schedule saved (%s–%s).').format(r.off_time, r.on_time) : _('Wi-Fi Night Schedule disabled.'), true);
					this.refreshAll();
				}) }, [ ic('check'), _('Save Schedule') ])
			])
		]);

		// 3. Isolated Guest Wi-Fi Card
		const chkG = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': gw.enabled ? '' : null });
		const inGSsid = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'placeholder': 'ABSNet-Guest', 'value': gw.ssid || 'ABSNet-Guest' });
		const inGKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': _('8–63 characters'), 'value': gw.key || '' });
		const gEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show password'), 'click': () => { inGKey.type = inGKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const selGEnc = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'sae-mixed', 'selected': (gw.encryption || 'sae-mixed') == 'sae-mixed' ? '' : null }, [ 'WPA2 / WPA3 Mixed' ]),
			E('option', { 'value': 'psk2', 'selected': gw.encryption == 'psk2' ? '' : null }, [ 'WPA2-PSK' ]),
			E('option', { 'value': 'sae', 'selected': gw.encryption == 'sae' ? '' : null }, [ 'WPA3-SAE Only' ])
		]);
		const selGBand = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'both', 'selected': (gw.band || 'both') == 'both' ? '' : null }, [ _('Both (2.4 + 5 GHz)') ]),
			E('option', { 'value': '5g', 'selected': gw.band == '5g' ? '' : null }, [ _('5 GHz Only') ]),
			E('option', { 'value': '2g', 'selected': gw.band == '2g' ? '' : null }, [ _('2.4 GHz Only') ])
		]);
		const selGDur = E('select', { 'class': 'cbi-input-select' }, [
			[ '0', _('Always On (until turned off)') ],
			[ '2', _('Auto-Off after 2 hours') ],
			[ '4', _('Auto-Off after 4 hours') ],
			[ '8', _('Auto-Off after 8 hours') ],
			[ '24', _('Auto-Off after 24 hours') ]
		].map(([ v, l ]) => E('option', { 'value': v, 'selected': String(gw.duration_hours || 0) == v ? '' : null }, [ l ])));
		const inGMax = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '64', 'value': gw.maxassoc || '16' });
		const chkGIso = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': gw.isolate !== false ? '' : null });

		const guestCard = E('div', { 'class': 'abc-card', 'style': 'margin-top:16px' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('users'), E('strong', {}, [ _('Isolated Guest Wi-Fi (%s/24)').format(gw.subnet || '192.168.99.1') ]) ]),
				E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [
					gw.enabled ? E('span', { 'class': 'abc-badge strong' }, [ gw.remaining_min > 0 ? _('Active · %d min left').format(gw.remaining_min) : _('Active') ]) : E('span', { 'class': 'abc-badge fair' }, [ _('Off') ]),
					togRow(chkG, _('Enabled'))
				])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Runs on a separate firewall zone & bridge (br-guest). Guests get Internet access only — your main LAN devices, cameras, and router console stay unreachable.') ]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Guest Network Name (SSID)') ]), inGSsid ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Guest Password') ]), E('div', { 'class': 'abc-pw' }, [ inGKey, gEye ]) ])
			]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Band') ]), selGBand ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security') ]), selGEnc ])
			]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Auto-Off Timer') ]), selGDur ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Guests (1–64)') ]), inGMax ])
			]),
			E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkGIso, _('Client Isolation (prevent guests from seeing each other)')) ]),
			E('div', { 'class': 'abr-sys-acts' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					if (chkG.checked && inGKey.value.length < 8)
						return this.toast(_('Guest Wi-Fi password must be at least 8 characters.'), false);
					callSetGuestWifi(chkG.checked, inGSsid.value, inGKey.value, selGEnc.value, selGBand.value, inGMax.value, chkGIso.checked, +selGDur.value || 0).then((r) => {
						if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
						this.toast(r.enabled ? _('Guest Wi-Fi "%s" active on %s/24.').format(r.ssid, r.subnet) : _('Guest Wi-Fi disabled.'), true);
						this.refreshAll();
					});
				} }, [ ic('check'), _('Save Guest Wi-Fi') ]),
				inGKey.value.length >= 8 ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.openWifiQr({ ssid: inGSsid.value || 'ABSNet-Guest', key: inGKey.value, band: _('Guest Wi-Fi'), hidden: false, encryption: selGEnc.value }) }, [ ic('scan'), _('Guest QR Code') ]) : '',
				inGKey.value.length >= 8 ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => copyText(inGKey.value, () => this.toast(_('Guest password copied.'), true)) }, [ ic('check'), _('Copy Password') ]) : ''
			])
		]);

		this.body.appendChild(E('div', { 'class': 'abc-grid2', 'style': 'margin-top:16px' }, [ smartCard, schedCard ]));
		this.body.appendChild(guestCard);
	},

	openLimitModal(dev) {
		const inDown = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '1000', 'value': String(dev.limit?.down_mbps ?? 0) });
		const inUp = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '0', 'max': '1000', 'value': String(dev.limit?.up_mbps ?? 0) });
		const err = E('p', { 'class': 'abc-msg bad', 'style': 'margin:8px 0 0' });
		const presets = [ [ 0, 0, _('Unlimited') ], [ 5, 2, '5 / 2 Mbps' ], [ 10, 5, '10 / 5 Mbps' ], [ 25, 10, '25 / 10 Mbps' ], [ 50, 20, '50 / 20 Mbps' ] ];
		ui.showModal(_('Per-Device Speed Limit · %s').format(dev.hostname || dev.mac), [
			E('p', { 'class': 'abc-info-p' }, [ _('%s (%s) · Pins a static LAN IP and throttles ONLY this device in nftables so all other devices keep 100% Hardware PPE line rate.').format(dev.ip || '-', dev.mac) ]),
			E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px' }, presets.map(([ d, u, l ]) => E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => { inDown.value = String(d); inUp.value = String(u); } }, [ l ]))),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Download Max (Mbps · 0=off)') ]), inDown ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Upload Max (Mbps · 0=off)') ]), inUp ])
			]),
			err,
			E('div', { 'class': 'abr-sys-acts', 'style': 'margin-top:12px' }, [
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				dev.limit ? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => callDelDevLimit(dev.mac).then((r) => {
					if (!r?.ok) { err.textContent = r?.error || _('Failed.'); return; }
					ui.hideModal(); this.toast(_('Speed limit removed (Hardware PPE restored).'), true); this.refreshAll();
				}) }, [ ic('trash-2'), _('Remove Limit') ]) : '',
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetDevLimit(dev.mac, dev.ip || '', +inDown.value || 0, +inUp.value || 0).then((r) => {
					if (!r?.ok) { err.textContent = r?.error || _('Save failed.'); return; }
					ui.hideModal();
					this.toast((r.down_mbps > 0 || r.up_mbps > 0) ? _('Limited %s to %d↓ / %d↑ Mbps.').format(dev.hostname || dev.mac, r.down_mbps, r.up_mbps) : _('Speed limit removed.'), true);
					this.refreshAll();
				}) }, [ ic('check'), _('Apply Limit') ])
			])
		]);
	},

	openScheduleModal(dev) {
		const s = dev.sched || {};
		const chkEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': s.enabled !== false ? '' : null });
		const inStart = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': s.start || '22:30' });
		const inStop = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': s.stop || '06:30' });
		const selDays = new Set(Array.isArray(s.days) && s.days.length ? s.days : DAY_CODES);
		const dayBtns = DAY_CODES.map((d) => {
			const b = E('button', { 'type': 'button', 'class': `abs-pill-btn${selDays.has(d) ? ' primary' : ''}`, 'click': () => {
				if (selDays.has(d)) selDays.delete(d); else selDays.add(d);
				b.className = `abs-pill-btn${selDays.has(d) ? ' primary' : ''}`;
			} }, [ d ]);
			return b;
		});
		const err = E('p', { 'class': 'abc-msg bad', 'style': 'margin:8px 0 0' });
		ui.showModal(_('Bedtime Internet Schedule · %s').format(dev.hostname || dev.mac), [
			E('p', { 'class': 'abc-info-p' }, [ _('Drops new & active WAN connections for MAC %s during blocked hours (using router local clock).').format(dev.mac) ]),
			E('div', { 'class': 'abc-field abc-chk', 'style': 'margin-bottom:8px' }, [ togRow(chkEn, _('Schedule Enabled')) ]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Pause Internet At') ]), inStart ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Resume At') ]), inStop ])
			]),
			E('div', { 'class': 'abc-field' }, [
				E('label', {}, [ _('Active Days') ]),
				E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:6px' }, dayBtns)
			]),
			err,
			E('div', { 'class': 'abr-sys-acts', 'style': 'margin-top:12px' }, [
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
				dev.sched ? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => callDelDevSched(dev.mac).then((r) => {
					if (!r?.ok) { err.textContent = r?.error || _('Failed.'); return; }
					ui.hideModal(); this.toast(_('Bedtime schedule deleted.'), true); this.refreshAll();
				}) }, [ ic('trash-2'), _('Delete') ]) : '',
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
					const daysArr = DAY_CODES.filter((d) => selDays.has(d));
					callSetDevSched(dev.mac, dev.hostname || '', inStart.value, inStop.value, daysArr, chkEn.checked).then((r) => {
						if (!r?.ok) { err.textContent = r?.error || _('Save failed.'); return; }
						ui.hideModal(); this.toast(_('Bedtime schedule saved (%s–%s).').format(r.start, r.stop), true); this.refreshAll();
					});
				} }, [ ic('check'), _('Save Schedule') ])
			])
		]);
	},

	appendDeviceControls() {
		const ff = this.d.family_filter || { mode: 'off', adblock_lite: false };
		const hw = this.d.hw_load || {};
		const dc = this.d.dev_controls || { schedules: [], limits: [] };
		const clients = this.d.clients || [];

		// 1. Top Hardware Bar + Family Safe Card
		let selMode = (ff.mode == 'adblock' || ff.mode == 'family') ? ff.mode : 'off';
		const chkAdb = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': ff.adblock_lite ? '' : null });
		const modeBtns = [
			[ 'off', _('Off (ISP DNS)') ],
			[ 'adblock', _('Ad Block (AdGuard DoH)') ],
			[ 'family', _('Family Safe (Ad + Adult Block)') ]
		].map(([ m, lbl ]) => {
			const b = E('button', { 'type': 'button', 'class': selMode == m ? 'active' : '', 'click': () => {
				selMode = m;
				modeBtns.forEach(([ k, btn ]) => { btn.className = (k == m) ? 'active' : ''; });
			} }, [ lbl ]);
			return [ m, b ];
		});

		const famCard = E('div', { 'class': 'abc-card', 'style': 'margin-bottom:16px' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('1-Tap Family Safe & Ad Protection') ]) ]),
				E('span', { 'class': `abc-badge ${selMode != 'off' ? 'strong' : 'fair'}` }, [ selMode == 'family' ? _('Family Safe') : (selMode == 'adblock' ? _('Ad Block') : _('Standard')) ])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Uses encrypted DoH + DNS redirect to block ads, trackers, and adult sites across main LAN & Guest Wi-Fi with ~0 MB extra RAM.') ]),
			E('div', { 'class': 'abc-seg', 'style': 'margin-bottom:12px' }, modeBtns.map((x) => x[1])),
			E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between' }, [
				E('div', { 'class': 'abc-field abc-chk', 'style': 'margin:0' }, [ togRow(chkAdb, _('AdBlock-Lite local list (Yoyo + AdAway · needs ≥45 MB free RAM; currently %d MB)').format(hw.mem_avail_mb ?? 0)) ]),
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetFamilyFilter(selMode, chkAdb.checked).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(_('Family & DNS protection updated.'), true);
					this.refreshAll();
				}) }, [ ic('check'), _('Apply Protection') ])
			])
		]);

		const topWrap = E('div', { 'style': 'margin-bottom:16px' }, [ this.drawHwStrip(), E('div', { 'style': 'margin-top:12px' }, [ famCard ]) ]);
		if (this.body.firstChild) this.body.insertBefore(topWrap, this.body.firstChild);
		else this.body.appendChild(topWrap);

		// 2. Merged Device Speed Limits & Bedtime Schedules
		const schByMac = {}; for (const s of (dc.schedules || [])) schByMac[s.mac] = s;
		const limByMac = {}; for (const l of (dc.limits || [])) limByMac[l.mac] = l;
		const devMap = {};
		const devs = [];
		const addDev = (mac, ip, hostname, extra) => {
			const m = String(mac || '').toUpperCase();
			if (!m || devMap[m]) return;
			devMap[m] = true;
			devs.push({ mac: m, ip: ip || limByMac[m]?.ip || '-', hostname: hostname || m, guest: !!extra?.guest, sched: schByMac[m] || null, limit: limByMac[m] || null });
		};
		for (const c of clients) addDev(c.mac, c.ip, c.hostname, c);
		for (const l of (dc.limits || [])) addDev(l.mac, l.ip, l.mac, {});
		for (const s of (dc.schedules || [])) addDev(s.mac, '-', s.name || s.mac, {});

		// Decorate existing rows if present with inline guest / limit / bedtime chips
		const byMac = {}; for (const d of devs) byMac[d.mac] = d;
		for (const tr of this.body.querySelectorAll('tr')) {
			const txt = String(tr.textContent || '').toUpperCase();
			const hit = devs.find((d) => txt.includes(d.mac));
			if (!hit) continue;
			const tds = tr.querySelectorAll('td');
			if (tds.length >= 2) {
				const cell = tds[tds.length - 1];
				const tags = [];
				if (hit.guest) tags.push(E('span', { 'class': 'abc-badge fair', 'style': 'margin-left:4px' }, [ 'Guest' ]));
				if (hit.limit && (hit.limit.down_mbps > 0 || hit.limit.up_mbps > 0))
					tags.push(E('span', { 'class': 'abc-badge wifi', 'style': 'margin-left:4px' }, [ `${hit.limit.down_mbps}/${hit.limit.up_mbps}M` ]));
				if (hit.sched?.enabled)
					tags.push(E('span', { 'class': `abc-badge ${hit.sched.active_now ? 'fair' : 'strong'}`, 'style': 'margin-left:4px' }, [ hit.sched.active_now ? _('Bedtime Now') : `${hit.sched.start}–${hit.sched.stop}` ]));
				tags.forEach((t) => cell.appendChild(t));
			}
		}

		this.body.appendChild(E('div', { 'class': 'abc-card', 'style': 'margin-top:16px' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('gauge'), E('strong', {}, [ _('Speed Limits & Bedtime Schedules') ]) ]),
				E('span', { 'class': 'abc-badge wifi' }, [ _('%d Capped · %d Scheduled').format((dc.limits || []).length, (dc.schedules || []).length) ])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Only speed-limited IPs exit Hardware PPE (max 16); every uncapped device keeps full 1 Gbps hardware offload.') ]),
			devs.length ? E('div', { 'class': 'abc-table-wrap' }, [
				E('table', { 'class': 'abc-table' }, [
					E('thead', {}, [ E('tr', {}, [
						E('th', {}, [ _('Device') ]),
						E('th', {}, [ _('Speed Cap') ]),
						E('th', {}, [ _('Bedtime') ]),
						E('th', { 'class': 'abc-tr-act' }, [ _('Controls') ])
					]) ]),
					E('tbody', {}, devs.map((d) => E('tr', {}, [
						E('td', {}, [
							E('strong', { 'class': 'abc-dev-name' }, [ d.hostname ]),
							E('small', { 'class': 'abc-card-sub', 'style': 'display:block' }, [ `${d.ip} · ${d.mac}${d.guest ? ' · Guest Wi-Fi' : ''}` ])
						]),
						E('td', {}, [
							d.limit && (d.limit.down_mbps > 0 || d.limit.up_mbps > 0)
								? E('span', { 'class': 'abc-badge wifi' }, [ `${d.limit.down_mbps}↓ / ${d.limit.up_mbps}↑ Mbps` ])
								: E('span', { 'class': 'abc-badge strong' }, [ _('Unlimited (PPE)') ])
						]),
						E('td', {}, [
							d.sched
								? E('span', { 'class': `abc-badge ${d.sched.active_now ? 'fair' : (d.sched.enabled ? 'strong' : 'fair')}` }, [
									!d.sched.enabled ? _('Off') : (d.sched.active_now ? _('Paused (%s–%s)').format(d.sched.start, d.sched.stop) : `${d.sched.start}–${d.sched.stop}`)
								])
								: E('span', { 'class': 'abc-note' }, [ _('Always Allowed') ])
						]),
						E('td', { 'class': 'abc-tr-act', 'style': 'display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap' }, [
							E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.openLimitModal(byMac[d.mac]) }, [ ic('gauge'), _('Limit') ]),
							E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.openScheduleModal(byMac[d.mac]) }, [ ic('clock'), _('Bedtime') ])
						])
					])))
				])
			]) : E('p', { 'class': 'abc-note' }, [ _('Connect a device on LAN or Wi-Fi to assign speed caps or bedtime rules.') ])
		]));
	},

	drawSqmCard() {
		const sq = this.d.sqm || {};
		if (!sq.available) {
			return E('div', { 'class': 'abc-card', 'style': 'margin-top:16px' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('activity'), E('strong', {}, [ _('Global SQM QoS (Cake)') ]) ]) ]),
				E('p', { 'class': 'abc-note' }, [ _('SQM scripts package is not installed on this firmware.') ])
			]);
		}
		const chkSqm = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sq.enabled ? '' : null });
		const inIface = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': `auto (${sq.auto_iface || 'pon0'})`, 'value': sq.interface || sq.auto_iface || 'pon0' });
		const inDown = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '1000', 'value': String(sq.down_mbps || 85) });
		const inUp = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '1000', 'value': String(sq.up_mbps || 85) });
		return E('div', { 'class': 'abc-card', 'style': 'margin-top:16px' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('activity'), E('strong', {}, [ _('Global SQM QoS (Cake Anti-Bufferbloat)') ]) ]),
				togRow(chkSqm, _('Enabled'))
			]),
			E('p', { 'class': 'abc-info-p abr-warn-note' }, [
				_('Hardware Notice: Enabling Global CAKE disables EN7528 Hardware PPE (~150–250 Mbps CPU ceiling). For 300+ Mbps plans, leave Global SQM Off and use Per-Device Speed Limits on the Devices tab instead.')
			]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('WAN Interface (or "auto")') ]), inIface ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Download Shaper (Mbps · ~90% line)') ]), inDown ])
			]),
			E('div', { 'class': 'abc-row2', 'style': 'max-width:340px' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Upload Shaper (Mbps · ~90% line)') ]), inUp ])
			]),
			E('div', { 'class': 'abc-actions' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetSqm(chkSqm.checked, inIface.value || 'auto', +inDown.value || 0, +inUp.value || 0).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(r.enabled ? _('Global SQM Cake enabled on %s (HW PPE disabled).').format(r.interface) : _('Global SQM disabled (Hardware PPE restored).'), true);
					this.refreshAll();
				}) }, [ ic('check'), _('Save SQM Settings') ])
			])
		]);
	},

	buildLedNasCards() {
		const leds = this.d.leds || { on: true, night_enabled: false, off_time: '23:00', on_time: '07:00' };
		const nas = this.d.nas || { installed: false, enabled: false, running: false, access: 'password', username: 'nas', password: '', readonly: false, disks: [] };

		const chkLedOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': leds.on !== false ? '' : null });
		const chkNight = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': leds.night_enabled ? '' : null });
		const inLOff = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': leds.off_time || '23:00' });
		const inLOn = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': leds.on_time || '07:00' });

		const ledCard = E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('moon'), E('strong', {}, [ _('Front Panel LEDs & Night Mode') ]) ]),
				E('span', { 'class': `abc-badge ${leds.on !== false ? 'strong' : 'fair'}` }, [ leds.on !== false ? _('LEDs On') : _('Lights Out') ])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Turns off all bright front-panel indicator lights manually or every night automatically (ideal for bedrooms).') ]),
			E('div', { 'class': 'abc-wifi-quick', 'style': 'margin-bottom:10px' }, [
				E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Front Panel Lights') ]), togRow(chkLedOn, _('On')) ]),
				E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Night Auto-Off Schedule') ]), togRow(chkNight, _('Enabled')) ])
			]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Dim Lights At') ]), inLOff ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Restore Lights At') ]), inLOn ])
			]),
			E('div', { 'class': 'abc-actions' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callSetLeds(chkLedOn.checked, chkNight.checked, inLOff.value, inLOn.value).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(_('LED settings saved.'), true); this.refreshAll();
				}) }, [ ic('check'), _('Save LED Settings') ])
			])
		]);

		const lanIp = nas.address || this.d.lan?.ipaddr || '192.168.1.254';
		const chkNasEn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': nas.enabled ? '' : null });
		const selNasAcc = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'password', 'selected': nas.access != 'guest' ? '' : null }, [ _('Password Protected (Recommended)') ]),
			E('option', { 'value': 'guest', 'selected': nas.access == 'guest' ? '' : null }, [ _('Open Guest Access on LAN') ])
		]);
		const inNasPw = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password', 'placeholder': _('8–64 characters'), 'value': nas.password || '' });
		const nasEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'aria-label': _('Show password'), 'click': () => { inNasPw.type = inNasPw.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
		const chkNasRo = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': nas.readonly ? '' : null });
		const disks = nas.disks || [];

		const nasCard = !nas.installed ? E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('hard-drive'), E('strong', {}, [ _('USB Storage Sharing (NAS / SMB)') ]) ]) ]),
			E('p', { 'class': 'abc-note' }, [ _('USB NAS service (cortex-nas) is not installed on this firmware.') ])
		]) : E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('hard-drive'), E('strong', {}, [ _('USB Storage Sharing (NAS / SMB)') ]) ]),
				E('div', { 'style': 'display:flex;gap:8px;align-items:center' }, [
					E('span', { 'class': `abc-badge ${nas.running ? 'strong' : 'fair'}` }, [ nas.running ? _('Sharing Live') : (nas.enabled ? _('Waiting for USB') : _('Off')) ]),
					togRow(chkNasEn, _('Enabled'))
				])
			]),
			E('p', { 'class': 'abc-info-p' }, [ _('Plug any USB drive into the rear USB port to share files over Windows / Mac / Phone SMB at \\\\%s (User: %s).').format(lanIp, nas.username || 'nas') ]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Access Mode') ]), selNasAcc ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('SMB Password (%s)').format(nas.username || 'nas') ]), E('div', { 'class': 'abc-pw' }, [ inNasPw, nasEye ]) ])
			]),
			E('div', { 'class': 'abc-field abc-chk' }, [ togRow(chkNasRo, _('Read-Only Mode (protect files from accidental edits/deletion)')) ]),
			E('div', { 'class': 'abr-sys-acts', 'style': 'margin-bottom:12px' }, [
				E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => callNasSet(chkNasEn.checked, selNasAcc.value, inNasPw.value, chkNasRo.checked).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(_('USB NAS settings saved.'), true); this.refreshAll();
				}) }, [ ic('check'), _('Save NAS Settings') ]),
				E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => copyText(`\\\\${lanIp}`, () => this.toast(_('Share address copied.'), true)) }, [ ic('check'), _('Copy \\\\%s').format(lanIp) ])
			]),
			disks.length ? E('div', { 'class': 'abc-table-wrap' }, [
				E('table', { 'class': 'abc-table' }, [
					E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Share / Disk') ]), E('th', {}, [ _('Free / Total') ]), E('th', { 'class': 'abc-tr-act' }, [ _('Eject') ]) ]) ]),
					E('tbody', {}, disks.map((dk) => E('tr', {}, [
						E('td', {}, [ E('strong', {}, [ dk.share || dk.label || dk.device ]), E('small', { 'class': 'abc-card-sub', 'style': 'display:block' }, [ `${dk.device} (${dk.type || 'fs'})` ]) ]),
						E('td', {}, [ `${fmtBytes(dk.avail)} free / ${fmtBytes(dk.size)}` ]),
						E('td', { 'class': 'abc-tr-act' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => callNasEject(dk.device).then((r) => {
							if (!r?.ok) return this.toast(r?.error || _('Eject failed.'), false);
							this.toast(_('%s safely ejected.').format(dk.device), true); this.refreshAll();
						}) }, [ ic('trash-2'), _('Eject') ]) ])
					])))
				])
			]) : E('p', { 'class': 'abc-note', 'style': 'margin:0' }, [ _('No USB flash drives or disks currently plugged in.') ])
		]);

		return E('div', { 'class': 'abc-grid2' }, [ ledCard, nasCard ]);
	},

	drawSimpleHwModern(bar) {
		return dom.content(this.body, [
			E('div', {}, [ bar ]),
			this.buildLedNasCards()
		]);
	}
});
