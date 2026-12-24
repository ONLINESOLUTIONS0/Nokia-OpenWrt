'use strict';
'require baseclass';
'require rpc';
'require dom';
'require ui';

/*
 * ABSNet Root Console — sleek, clutter-free modern router UI for the "root"
 * super-admin account (Simple mode). Uses the same sticky left sidebar layout
 * as the customer portal with only 6 focused sections:
 * Overview, Internet, Wi-Fi, Devices, LAN & Ports, System.
 * Switch to "Advanced UI" anytime for full diagnostics & legacy modules.
 * Licensed to the public under the Apache License 2.0.
 */

const callAll = rpc.declare({ object: 'absnet.root', method: 'get_all', expect: { '': {} } });
const callSlot = rpc.declare({ object: 'g2425g.slot', method: 'status', expect: { '': {} } });
const callSetInet = rpc.declare({ object: 'absnet.root', method: 'set_internet', params: [ 'port', 'vlan', 'mode', 'username', 'password', 'service', 'ipaddr', 'netmask', 'gateway', 'dns1', 'dns2' ], expect: { '': {} } });
const callSetWifi = rpc.declare({ object: 'absnet.root', method: 'set_wifi', params: [ 'sid', 'ssid', 'key', 'encryption', 'hidden', 'enabled', 'channel', 'htmode' ], expect: { '': {} } });
const callSetLan = rpc.declare({ object: 'absnet.root', method: 'set_lan', params: [ 'ipaddr', 'netmask', 'dhcp_enabled', 'start', 'limit', 'leasetime', 'dns1', 'dns2' ], expect: { '': {} } });
const callAddFwd = rpc.declare({ object: 'absnet.root', method: 'add_portfwd', params: [ 'name', 'proto', 'src_dport', 'dest_ip', 'dest_port' ], expect: { '': {} } });
const callDelFwd = rpc.declare({ object: 'absnet.root', method: 'del_portfwd', params: [ 'sid' ], expect: { '': {} } });
const callSetMode = rpc.declare({ object: 'absnet.root', method: 'set_access_mode', params: [ 'mode' ], expect: { '': {} } });
const callDevAccess = rpc.declare({ object: 'absnet.root', method: 'set_device_access', params: [ 'mac', 'list', 'action' ], expect: { '': {} } });
const callAllowAll = rpc.declare({ object: 'absnet.root', method: 'allow_all_current', expect: { '': {} } });
const callSetTr069 = rpc.declare({ object: 'absnet.root', method: 'set_tr069', params: [ 'mode', 'url', 'username', 'password', 'periodic_enable', 'periodic_interval', 'verify_tls' ], expect: { '': {} } });
const callSetSvc = rpc.declare({ object: 'absnet.root', method: 'set_service', params: [ 'ssh_enabled', 'ssh_port' ], expect: { '': {} } });
const callSetHost = rpc.declare({ object: 'absnet.root', method: 'set_hostname', params: [ 'hostname' ], expect: { '': {} } });
const callSetPw = rpc.declare({ object: 'absnet.root', method: 'set_password', params: [ 'user', 'password' ], expect: { '': {} } });
const callRestartWifi = rpc.declare({ object: 'absnet.root', method: 'restart_wifi', expect: { '': {} } });
const callReboot = rpc.declare({ object: 'absnet.root', method: 'reboot', expect: { '': {} } });
const callTsStatus = rpc.declare({ object: 'absnet.root', method: 'tailscale_status', expect: { '': {} } });
const callTsToggle = rpc.declare({ object: 'absnet.root', method: 'tailscale_toggle', params: [ 'enable' ], expect: { '': {} } });
const callTsUp = rpc.declare({ object: 'absnet.root', method: 'tailscale_up', params: [ 'auth_key', 'advertise_routes', 'accept_routes', 'exit_node', 'hostname' ], expect: { '': {} } });
const callTsDown = rpc.declare({ object: 'absnet.root', method: 'tailscale_down', expect: { '': {} } });
const callTsLogout = rpc.declare({ object: 'absnet.root', method: 'tailscale_logout', expect: { '': {} } });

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

return baseclass.extend({
	load() {
		return Promise.all([
			callAll().catch(() => null),
			callSlot().catch(() => null),
			callTsStatus().catch(() => null)
		]);
	},

	render([ data, slot, ts ]) {
		this.d = data || { system: {}, wan_status: {}, internet: {}, lan: {}, ports: [], wifi: [], portfwds: [], access: { mode: 'blacklist', blacklist: [], whitelist: [] }, clients: [], tr069: {}, services: {} };
		this.slot = slot || null;
		this.ts = ts || { installed: false };
		this.tab = 'overview';
		this.lanSub = 'lan';
		this.sysSub = 'device';
		this.devQuery = '';
		this.listTab = 'blacklist';
		this.wanSel = (this.d.wan_status?.iface == 'wan2' || (this.d.internet?.wan2?.configured && !this.d.internet?.wan?.configured)) ? 'lan1' : 'pon0';

		document.body.classList.add('abs-root-clean');

		this.sideHead = E('div', { 'class': 'abc-side-head' });
		this.nav = E('nav', { 'class': 'abc-tabs', 'role': 'tablist', 'aria-label': _('Navigation') });
		this.sidebar = E('aside', { 'class': 'abc-sidebar' }, [
			this.sideHead,
			this.nav,
			E('button', {
				'type': 'button',
				'class': 'abr-side-adv',
				'click': () => window.absnetSetUiMode && window.absnetSetUiMode('advanced')
			}, [ ic('layers'), E('span', {}, [ _('Advanced UI') ]) ]),
			E('div', { 'class': 'abc-side-foot' }, [
				E('strong', {}, [ 'ABSNet OS' ]),
				E('span', {}, [ _('Super-Admin Console') ])
			])
		]);
		this.headerMeta = E('div', { 'class': 'abc-subbar' });
		this.body = E('div', { 'class': 'abc-body' });
		this.main = E('div', { 'class': 'abc-main' }, [ this.headerMeta, this.body ]);
		this.root = E('div', { 'class': 'abc-wrap abc-shell abr-wrap' }, [ this.sidebar, this.main ]);

		this.drawHeader();
		this.drawNav();
		this.drawTab();
		return this.root;
	},

	toast(msg, ok) {
		ui.addNotification(null, E('p', {}, [ msg ]), ok ? 'info' : 'error');
	},

	go(tab, sub) {
		this.tab = tab;
		if (tab == 'lanports' && sub) this.lanSub = sub;
		if (tab == 'system' && sub) this.sysSub = sub;
		this.drawNav();
		this.drawTab();
	},

	refreshAll() {
		return Promise.all([ callAll().catch(() => null), callSlot().catch(() => null), callTsStatus().catch(() => null) ]).then(([ d, sl, ts ]) => {
			if (d && d.ok) this.d = d;
			if (sl) this.slot = sl;
			if (ts) this.ts = ts;
			this.drawHeader();
			this.drawTab();
		});
	},

	drawHeader() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const online = !!ws.up;
		const slotTxt = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '';
		syncHeaderPill(online, ws.ip);

		dom.content(this.sideHead, [
			E('span', { 'class': `abc-side-ic is-${online ? 'ok' : 'off'}` }, [ ic('router') ]),
			E('div', { 'class': 'abc-side-meta' }, [
				E('strong', {}, [ sys.hostname || 'ABSNet-G2425G' ]),
				E('small', {}, [ online ? _('Online') : _('Offline') ])
			])
		]);

		dom.content(this.headerMeta, [
			E('div', { 'class': 'abc-welcome' }, [
				E('div', {}, [
					E('h1', { 'class': 'abc-title' }, [ sys.hostname || 'ABSNet-G2425G' ]),
					E('p', { 'class': 'abc-subtitle' }, [
						`${sys.model || 'Nokia G-2425G'} · Super-Admin${slotTxt ? ` · ${slotTxt}` : ''}`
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
	},

	drawNav() {
		const tabs = [
			[ 'overview', 'gauge', _('Overview') ],
			[ 'internet', 'globe', _('Internet') ],
			[ 'wifi', 'wifi', _('Wi-Fi') ],
			[ 'devices', 'monitor-smartphone', _('Devices') ],
			[ 'lanports', 'network', _('LAN & Ports') ],
			[ 'system', 'server-cog', _('System') ]
		];
		dom.content(this.nav, tabs.map(([ id, icon, label ]) => E('button', {
			'type': 'button',
			'role': 'tab',
			'aria-selected': String(this.tab == id),
			'class': `abc-tab${this.tab == id ? ' active' : ''}`,
			'click': () => this.go(id)
		}, [ ic(icon), E('span', {}, [ label ]) ])));
	},

	drawTab() {
		if (this.tab == 'overview') return this.drawOverview();
		if (this.tab == 'internet') return this.drawInternet();
		if (this.tab == 'wifi') return this.drawWifi();
		if (this.tab == 'devices') return this.drawDevices();
		if (this.tab == 'lanports') return this.drawLanPorts();
		if (this.tab == 'system') return this.drawSystem();
	},

	drawOverview() {
		const sys = this.d.system || {};
		const ws = this.d.wan_status || {};
		const lan = this.d.lan || {};
		const wifi = this.d.wifi || [];
		const clients = this.d.clients || [];
		const ports = this.d.ports || [];
		const tr = this.d.tr069 || {};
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
							E('h2', { 'class': 'abs-hero-title' }, [ online ? _('Router is Online') : _('No Internet Connection') ]),
							E('p', { 'class': 'abs-hero-sub' }, [
								online
									? _('WAN %s · Uptime %s').format(ws.ip || '-', fmtUptime(sys.uptime))
									: _('Configure PON Fibre or Ethernet WAN to get online.')
							])
						])
					]),
					E('div', { 'class': 'abs-hero-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('internet') }, [ ic('globe'), _('Internet') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.go('wifi') }, [ ic('wifi'), _('Manage Wi-Fi') ])
					])
				]),
				E('div', { 'class': 'abs-topo' }, [
					tnode('globe', _('Internet'), online ? (ws.ip || _('Online')) : _('Offline'), online ? 'ok' : 'off', () => this.go('internet')),
					E('span', { 'class': `abs-tline${online ? ' ok' : ''}` }),
					tnode('router', sys.hostname || 'ABSNet-G2425G', `LAN ${lan.ipaddr || '192.168.1.254'}`, 'main', () => this.go('lanports', 'lan')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('wifi', _('Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off'), wifi.some((w) => w.enabled) ? 'ok' : '', () => this.go('wifi')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('monitor-smartphone', _('%d Devices').format(clients.length), _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt), clients.length ? 'ok' : '', () => this.go('devices'))
				])
			]),
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${online ? 'green' : 'red'}`, 'click': () => this.go('internet') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('globe') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('WAN Status') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ online ? _('Online') : _('Offline') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ online ? `${ws.ip} · ${ws.iface == 'wan2' ? 'LAN 1' : 'PON'}` : _('Disconnected') ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-blue', 'click': () => this.go('wifi') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('wifi') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Wi-Fi Bands') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${wifi.filter((w) => w.enabled).length} / ${wifi.length || 2} On` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ primaryWf ? primaryWf.ssid : _('Disabled') ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-navy', 'click': () => this.go('devices') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('monitor-smartphone') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Devices') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String(clients.length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('%d Wi-Fi · %d Wired').format(wifiCnt, wiredCnt) ])
				]),
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${(sys.mem_pct || 0) > 80 ? 'orange' : 'green'}`, 'click': () => this.go('system', 'device') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('cpu') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('System Memory') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${sys.mem_pct || 0}%` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `Load ${sys.load || '0.00'} · ${fmtUptime(sys.uptime)}` ]),
					E('div', { 'class': 'abs-mem' }, [ E('i', { 'style': `width:${Math.min(100, sys.mem_pct || 0)}%` }) ])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('LAN Ports') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('lanports', 'fwd') }, [ _('Port Rules') ])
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
						E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('Router Summary') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('system', 'isp') }, [ _('Settings') ])
					]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Wi-Fi Network') ]), E('strong', {}, [ primaryWf ? primaryWf.ssid : _('Off') ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Boot Slot') ]), E('strong', {}, [ `${slotName} · ${slotState}` ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('TR-069 / ACS') ]), E('strong', {}, [ tr.mode == 'disabled' ? _('Disabled') : _('Active') ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('DNS Mode') ]), E('strong', {}, [ lan.doh_enabled ? _('DoH') : _('Standard DNS') ]) ])
					])
				])
			])
		]);
	},

	drawInternet() {
		const inet = this.d.internet || {};
		const ws = this.d.wan_status || {};
		const isLan1 = this.wanSel == 'lan1';
		const n = isLan1 ? (inet.wan2 || {}) : (inet.wan || {});
		const liveObj = isLan1 ? (ws.eth || {}) : (ws.pon || {});
		const online = !!liveObj.up;

		const inVlan = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '4094', 'placeholder': _('Optional (e.g. 100)'), 'value': n.vlan || '' });
		const selMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'pppoe', 'selected': n.mode == 'pppoe' ? '' : null }, [ _('PPPoE (Username & Password)') ]),
			E('option', { 'value': 'dhcp', 'selected': n.mode == 'dhcp' ? '' : null }, [ _('Dynamic / IPoE (DHCP)') ]),
			E('option', { 'value': 'static', 'selected': n.mode == 'static' ? '' : null }, [ _('Static IP') ]),
			E('option', { 'value': 'none', 'selected': n.mode == 'none' ? '' : null }, [ _('Bridge / Disabled') ])
		]);

		const inUser = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('ISP PPPoE Username'), 'value': n.username || '' });
		const inPass = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'placeholder': _('ISP PPPoE Password'), 'value': n.password || '' });
		const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show / Hide password'), 'click': () => {
			inPass.type = (inPass.type == 'password') ? 'text' : 'password';
		} }, [ ic('eye') ]);
		const inSvc = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional'), 'value': n.service || '' });

		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '192.168.66.10', 'value': n.ipaddr || '' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '255.255.255.0', 'value': n.netmask || '255.255.255.0' });
		const inGw = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '192.168.66.1', 'value': n.gateway || '' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '8.8.8.8', 'value': n.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '1.1.1.1', 'value': n.dns2 || '' });

		const pppBox = E('div', { 'class': 'abc-wan-sec' }, [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('PPPoE Username') ]), inUser ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('PPPoE Password') ]), E('div', { 'class': 'abc-pw' }, [ inPass, eyeBtn ]) ])
			]),
			E('div', { 'class': 'abc-field', 'style': 'max-width:320px' }, [ E('label', {}, [ _('Service Name') ]), inSvc ])
		]);
		const staticBox = E('div', { 'class': 'abc-wan-sec' }, [
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('IPv4 Address') ]), inIp ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
			]),
			E('div', { 'class': 'abc-row2' }, [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Default Gateway') ]), inGw ]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ])
			]),
			E('div', { 'class': 'abc-field', 'style': 'max-width:320px' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
		]);
		const dhcpBox = E('p', { 'class': 'abc-note' }, [ _('IP address, gateway, and DNS are assigned automatically by your ISP.') ]);
		const bridgeBox = E('p', { 'class': 'abc-note' }, [ _('Interface is bridged or disabled (no router NAT on this uplink).') ]);

		const syncMode = () => {
			const m = selMode.value;
			pppBox.hidden = (m != 'pppoe');
			staticBox.hidden = (m != 'static');
			dhcpBox.hidden = (m != 'dhcp');
			bridgeBox.hidden = (m != 'none');
		};
		selMode.addEventListener('change', syncMode);
		syncMode();

		const msg = E('span', { 'class': 'abc-msg' });
		const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			saveBtn.disabled = true;
			msg.textContent = '';
			callSetInet(this.wanSel, inVlan.value, selMode.value, inUser.value, inPass.value, inSvc.value, inIp.value, inMask.value, inGw.value, inDns1.value, inDns2.value).then((r) => {
				saveBtn.disabled = false;
				if (!r?.ok) {
					msg.className = 'abc-msg bad';
					msg.textContent = r?.error || _('Could not save Internet settings.');
					return this.toast(msg.textContent, false);
				}
				this.toast(_('Saved %s (%s). Reconnecting…').format(r.device, r.mode.toUpperCase()), true);
				window.setTimeout(() => this.refreshAll(), 3000);
			}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('check'), _('Save & Connect') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('globe'),
						E('div', {}, [
							E('strong', {}, [ isLan1 ? _('Ethernet WAN (LAN 1)') : _('GPON Fibre WAN (PON)') ]),
							E('small', { 'class': 'abc-card-sub' }, [ online ? _('Connected · IP %s').format(liveObj.ip || '-') : _('Currently disconnected') ])
						])
					]),
					E('div', { 'class': 'abc-seg' }, [
						E('button', { 'type': 'button', 'class': !isLan1 ? 'active' : '', 'click': () => { this.wanSel = 'pon0'; this.drawInternet(); } }, [ _('PON Fibre') ]),
						E('button', { 'type': 'button', 'class': isLan1 ? 'active' : '', 'click': () => { this.wanSel = 'lan1'; this.drawInternet(); } }, [ _('LAN 1') ])
					])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Connection Type') ]), selMode ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('VLAN ID') ]), inVlan ])
				]),
				pppBox,
				staticBox,
				dhcpBox,
				bridgeBox,
				E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ])
			])
		]);
	},

	drawWifi() {
		const nets = this.d.wifi || [];
		const refs = [];
		const syncCheck = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

		const cards = nets.map((n, idx) => {
			const is5 = !!n.is5;
			const inpName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'value': n.ssid || '' });
			const inpKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'value': n.key || '' });
			const strBar = E('i');
			const strTxt = E('span');
			const updateStr = () => {
				const s = pwStrength(inpKey.value);
				strBar.style.width = `${s.pct}%`;
				strBar.className = `is-${s.cls}`;
				strTxt.textContent = s.label;
			};
			updateStr();
			inpKey.addEventListener('input', () => {
				updateStr();
				if (idx == 0 && syncCheck.checked)
					refs.forEach((r, j) => { if (j > 0) { r.inpKey.value = inpKey.value; r.updateStr(); } });
			});
			inpName.addEventListener('input', () => {
				if (idx == 0 && syncCheck.checked)
					refs.forEach((r, j) => { if (j > 0) r.inpName.value = inpName.value; });
			});

			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show / Hide password'), 'click': () => {
				inpKey.type = (inpKey.type == 'password') ? 'text' : 'password';
			} }, [ ic('eye') ]);
			const copyBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Copy password'), 'click': () => {
				copyText(inpKey.value, () => this.toast(_('Wi-Fi password copied.'), true));
			} }, [ ic('check') ]);

			const selEnc = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'sae-mixed', 'selected': n.encryption == 'sae-mixed' ? '' : null }, [ 'WPA2 / WPA3 Mixed' ]),
				E('option', { 'value': 'psk2', 'selected': n.encryption == 'psk2' ? '' : null }, [ 'WPA2 Personal' ]),
				E('option', { 'value': 'sae', 'selected': n.encryption == 'sae' ? '' : null }, [ 'WPA3 Personal' ])
			]);
			const chList = is5 ? CH_5G : CH_2G;
			const htList = is5 ? HT_5G : HT_2G;
			const selCh = E('select', { 'class': 'cbi-input-select' }, chList.map((c) => E('option', { 'value': c, 'selected': String(n.channel) == c ? '' : null }, [ c == 'auto' ? _('Auto') : `Ch ${c}` ])));
			const selHt = E('select', { 'class': 'cbi-input-select' }, htList.map((h) => E('option', { 'value': h, 'selected': n.htmode == h ? '' : null }, [ h ])));
			const chkOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.enabled ? '' : null });
			const chkHide = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.hidden ? '' : null });
			const msg = E('span', { 'class': 'abc-msg' });

			const btn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				btn.disabled = true;
				msg.textContent = '';
				const jobs = (idx == 0 && syncCheck.checked && refs.length > 1)
					? refs.map((r) => callSetWifi(r.n.sid, inpName.value, inpKey.value, r.selEnc.value, r.chkHide.checked, r.chkOn.checked, r.selCh.value, r.selHt.value))
					: [ callSetWifi(n.sid, inpName.value, inpKey.value, selEnc.value, chkHide.checked, chkOn.checked, selCh.value, selHt.value) ];
				Promise.all(jobs).then((results) => {
					btn.disabled = false;
					const bad = results.find((r) => !r?.ok);
					if (bad) {
						msg.className = 'abc-msg bad';
						msg.textContent = bad.error || _('Could not save Wi-Fi.');
						return this.toast(msg.textContent, false);
					}
					this.toast(jobs.length > 1 ? _('Saved all Wi-Fi bands. Reloading…') : _('Saved %s. Reloading Wi-Fi…').format(results[0].ssid), true);
					this.refreshAll();
				}).catch((e) => { btn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), idx == 0 && nets.length > 1 ? _('Save Wi-Fi') : _('Save %s').format(n.band) ]);

			refs.push({ n, inpName, inpKey, selEnc, chkHide, chkOn, selCh, selHt, updateStr });

			return E('div', { 'class': 'abc-card abc-wf-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						E('span', { 'class': `abc-band-ic ${is5 ? 'b5' : 'b2'}` }, [ ic('wifi') ]),
						E('div', {}, [
							E('strong', {}, [ `${n.band} Wi-Fi` ]),
							E('small', { 'class': 'abc-card-sub' }, [ is5 ? _('High speed · Best for phones & TVs') : _('Long range · Best for all devices') ])
						])
					]),
					E('label', { 'class': 'abc-tog' }, [ chkOn, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('On') ]) ])
				]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Wi-Fi Name (SSID)') ]), inpName ]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Password') ]),
					E('div', { 'class': 'abc-pw' }, [ inpKey, eyeBtn, copyBtn ]),
					E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ])
				]),
				E('details', { 'class': 'abc-details' }, [
					E('summary', {}, [ _('Advanced Radio Settings') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security Mode') ]), selEnc ]),
						E('div', { 'class': 'abc-field abc-chk' }, [
							E('label', { 'class': 'abc-tog' }, [ chkHide, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Hide Wi-Fi') ]) ])
						])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Channel') ]), selCh ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Bandwidth') ]), selHt ])
					])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg, btn ])
			]);
		});

		dom.content(this.body, [
			nets.length > 1 ? E('div', { 'class': 'abc-sync-bar' }, [
				E('label', { 'class': 'abc-tog' }, [ syncCheck, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Apply 2.4 GHz name & password to 5 GHz too when saving') ]) ])
			]) : '',
			E('div', { 'class': 'abc-grid2' }, cards.length ? cards : [ E('div', { 'class': 'abc-card' }, [ _('No Wi-Fi radios available.') ]) ])
		]);
	},

	drawDevices() {
		const all = this.d.clients || [];
		const acc = this.d.access || { mode: 'blacklist', blacklist: [], whitelist: [] };
		const isWL = acc.mode == 'whitelist';
		const bl = acc.blacklist || [];
		const wl = acc.whitelist || [];
		const nameByMac = {};
		all.forEach((c) => { nameByMac[String(c.mac || '').toUpperCase()] = c.hostname; });

		const q = this.devQuery.trim().toLowerCase();
		const list = q ? all.filter((c) => `${c.hostname} ${c.ip} ${c.mac}`.toLowerCase().indexOf(q) >= 0) : all;
		const search = E('input', { 'type': 'search', 'class': 'cbi-input-text abc-search', 'placeholder': _('Search name, IP, or MAC…'), 'value': this.devQuery });
		search.addEventListener('input', () => { this.devQuery = search.value; this.drawDevices(); });

		const switchMode = (m) => {
			if (m == acc.mode) return;
			callSetMode(m).then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Could not switch mode.'), false);
				this.toast(m == 'whitelist' ? _('Whitelist Mode enabled.') : _('Blacklist Mode enabled.'), true);
				this.listTab = m;
				this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		};

		const toggleDev = (mac, lst, act, okMsg) => {
			callDevAccess(mac, lst, act).then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Action failed.'), false);
				this.toast(okMsg, true);
				this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		};

		const activeList = this.listTab == 'whitelist' ? wl : bl;
		const manMac = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'AA:BB:CC:DD:EE:FF' });
		const addManBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			const m = manMac.value.trim().toUpperCase();
			toggleDev(m, this.listTab, 'add', this.listTab == 'whitelist' ? _('Added %s to Whitelist.').format(m) : _('Blocked %s.').format(m));
		} }, [ ic('plus'), this.listTab == 'whitelist' ? _('Add') : _('Block') ]);

		const allowAllBtn = E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
			callAllowAll().then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Failed to add devices.'), false);
				this.toast(_('Added %d current device(s) to Whitelist.').format(r.added || 0), true);
				this.listTab = 'whitelist';
				this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		} }, [ ic('check'), _('Allow All Connected') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('shield'),
						E('div', {}, [
							E('strong', {}, [ _('Access Control') ]),
							E('small', { 'class': 'abc-card-sub' }, [ isWL ? _('Only whitelisted devices can go online.') : _('All devices allowed except blacklisted ones.') ])
						])
					]),
					E('div', { 'class': 'abc-mode-btns' }, [
						E('div', { 'class': 'abc-seg' }, [
							E('button', { 'type': 'button', 'class': !isWL ? 'active' : '', 'click': () => switchMode('blacklist') }, [ _('Blacklist') ]),
							E('button', { 'type': 'button', 'class': isWL ? 'active wl' : '', 'click': () => switchMode('whitelist') }, [ _('Whitelist') ])
						]),
						allowAllBtn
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
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Device') ]), E('th', {}, [ _('IP Address') ]), E('th', {}, [ _('MAC Address') ]), E('th', {}, [ _('Signal') ]), E('th', {}, [ _('Status') ]), E('th', {}, [ '' ]) ]) ]),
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
								E('td', {}, [ E('div', { 'class': 'abc-dev-name' }, [ ic(c.type == 'wifi' ? 'wifi' : 'ethernet-port'), E('strong', {}, [ c.hostname ]) ]) ]),
								E('td', {}, [ c.ip ]),
								E('td', {}, [ c.mac ]),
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
						E('button', { 'type': 'button', 'class': this.listTab == 'blacklist' ? 'active bl' : '', 'click': () => { this.listTab = 'blacklist'; this.drawDevices(); } }, [ _('Blacklist (%d)').format(bl.length) ]),
						E('button', { 'type': 'button', 'class': this.listTab == 'whitelist' ? 'active wl' : '', 'click': () => { this.listTab = 'whitelist'; this.drawDevices(); } }, [ _('Whitelist (%d)').format(wl.length) ])
					]),
					E('div', { 'class': 'abc-man-add' }, [ manMac, addManBtn ])
				]),
				activeList.length ? E('div', { 'class': 'abc-chip-grid' }, activeList.map((m) => E('div', { 'class': `abc-mac-chip ${this.listTab == 'whitelist' ? 'wl' : 'bl'}` }, [
					ic(this.listTab == 'whitelist' ? 'circle-check' : 'ban'),
					E('div', {}, [ E('strong', {}, [ nameByMac[m] || m ]), nameByMac[m] ? E('small', {}, [ m ]) : '' ]),
					E('button', { 'type': 'button', 'class': 'abc-chip-x', 'title': _('Remove'), 'click': () => toggleDev(m, this.listTab, 'remove', _('Removed %s.').format(m)) }, [ ic('x') ])
				]))) : E('p', { 'class': 'u-muted', 'style': 'margin:4px 0 0;font-size:13px' }, [ _('No entries yet.') ])
			])
		]);
		if (q) { search.focus(); search.setSelectionRange(q.length, q.length); }
	},

	drawLanPorts() {
		const sub = this.lanSub;
		const subNav = E('div', { 'class': 'abc-seg abr-subnav' }, [
			E('button', { 'type': 'button', 'class': sub == 'lan' ? 'active' : '', 'click': () => { this.lanSub = 'lan'; this.drawLanPorts(); } }, [ _('LAN & DHCP') ]),
			E('button', { 'type': 'button', 'class': sub == 'fwd' ? 'active' : '', 'click': () => { this.lanSub = 'fwd'; this.drawLanPorts(); } }, [ _('Port Forwarding') ]),
			E('button', { 'type': 'button', 'class': sub == 'ports' ? 'active' : '', 'click': () => { this.lanSub = 'ports'; this.drawLanPorts(); } }, [ _('Port Status') ])
		]);

		let pane;
		if (sub == 'lan') {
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
					if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not save.'); return this.toast(msg.textContent, false); }
					this.toast(_('LAN & DHCP saved.'), true);
					window.setTimeout(() => this.refreshAll(), 2500);
				}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), _('Save LAN & DHCP') ]);
			pane = E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('LAN Address') ]) ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Router IP') ]), inIp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
					]),
					E('p', { 'class': 'abc-note' }, [ _('Bridged ports: %s').format((l.bridge_ports || []).join(', ') || 'none') ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('server-cog'), E('strong', {}, [ _('DHCP Server') ]) ]),
						E('label', { 'class': 'abc-tog' }, [ chkDhcp, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('On') ]) ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Start Offset') ]), inStart ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Leases') ]), inLimit ])
					]),
					E('div', { 'class': 'abc-field', 'style': 'max-width:200px' }, [ E('label', {}, [ _('Lease Time') ]), inLease ]),
					E('div', { 'class': 'abc-actions' }, [ msg, saveBtn ])
				])
			]);
		} else if (sub == 'fwd') {
			const rules = this.d.portfwds || [];
			const clients = this.d.clients || [];
			const inName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'CCTV / Game / Web' });
			const inProto = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'tcp udp' }, [ 'TCP + UDP' ]),
				E('option', { 'value': 'tcp' }, [ 'TCP' ]),
				E('option', { 'value': 'udp' }, [ 'UDP' ])
			]);
			const inExt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '8080' });
			const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'abr-lan-ips', 'placeholder': (this.d.lan?.ipaddr || '192.168.1.254').replace(/\.\d+$/, '.100') });
			const inInt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '80' });
			const dl = E('datalist', { 'id': 'abr-lan-ips' }, clients.map((c) => E('option', { 'value': c.ip }, [ `${c.hostname} (${c.ip})` ])));
			const msg = E('span', { 'class': 'abc-msg' });
			const addBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				addBtn.disabled = true; msg.textContent = '';
				callAddFwd(inName.value, inProto.value, inExt.value, inIp.value, inInt.value || inExt.value).then((r) => {
					addBtn.disabled = false;
					if (!r?.ok) { msg.className = 'abc-msg bad'; msg.textContent = r?.error || _('Could not add rule.'); return this.toast(msg.textContent, false); }
					this.toast(_('Rule added.'), true);
					this.refreshAll();
				}).catch((e) => { addBtn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('plus'), _('Add') ]);
			pane = E('div', { 'class': 'abc-body' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-presets' }, [
						E('span', { 'class': 'abc-preset-lbl' }, [ _('Presets:') ]),
						...PRESETS.map(([ label, pr, ext, intr ]) => E('button', {
							'type': 'button',
							'class': 'abc-preset-chip',
							'click': () => { inName.value = label.replace(/[^A-Za-z0-9 _-]/g, ''); inProto.value = pr; inExt.value = ext; inInt.value = intr; inIp.focus(); }
						}, [ label ]))
					]),
					E('div', { 'class': 'abc-fwd-form' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Name') ]), inName ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Protocol') ]), inProto ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('External Port') ]), inExt ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Device IP') ]), inIp, dl ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Internal Port') ]), inInt ]),
						E('div', { 'class': 'abc-field abc-fwd-sub' }, [ addBtn ])
					]),
					E('div', { 'class': 'abc-actions' }, [ msg ]),
					E('p', { 'class': 'abc-note abr-warn-note' }, [ _('Avoid port 7547 if TR-069 management is active.') ])
				]),
				E('div', { 'class': 'abc-card' }, [
					rules.length ? E('div', { 'class': 'abc-table-wrap' }, [
						E('table', { 'class': 'abc-table' }, [
							E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Name') ]), E('th', {}, [ _('Protocol') ]), E('th', {}, [ _('External') ]), E('th', {}, [ _('Target IP') ]), E('th', {}, [ _('Internal') ]), E('th', {}, [ '' ]) ]) ]),
							E('tbody', {}, rules.map((r) => E('tr', {}, [
								E('td', {}, [ E('strong', {}, [ r.name ]) ]),
								E('td', {}, [ E('span', { 'class': 'abc-badge wifi' }, [ r.proto.toUpperCase() ]) ]),
								E('td', {}, [ r.src_dport ]),
								E('td', {}, [ r.dest_ip ]),
								E('td', {}, [ r.dest_port ]),
								E('td', { 'class': 'abc-tr-act' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => {
									callDelFwd(r.sid).then((res) => {
										if (!res?.ok) return this.toast(res?.error || _('Delete failed.'), false);
										this.toast(_('Rule removed.'), true);
										this.refreshAll();
									});
								} }, [ ic('trash-2'), _('Delete') ]) ])
							])))
						])
					]) : E('div', { 'class': 'abc-empty' }, [ ic('external-link'), E('strong', {}, [ _('No port forwarding rules yet') ]) ])
				])
			]);
		} else {
			const ports = this.d.ports || [];
			pane = E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('Physical Ethernet Ports') ]) ]) ]),
				E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
					E('span', { 'class': 'abc-port-led' }),
					ic('ethernet-port'),
					E('strong', {}, [ p.label ]),
					E('small', {}, [ p.up ? (p.speed || _('Linked')) : _('Empty') ])
				])))
			]);
		}

		dom.content(this.body, [ E('div', {}, [ subNav ]), pane ]);
	},

	drawSystem() {
		const sub = this.sysSub;
		const subNav = E('div', { 'class': 'abc-seg abr-subnav' }, [
			E('button', { 'type': 'button', 'class': sub == 'device' ? 'active' : '', 'click': () => { this.sysSub = 'device'; this.drawSystem(); } }, [ _('Device & Passwords') ]),
			E('button', { 'type': 'button', 'class': sub == 'isp' ? 'active' : '', 'click': () => { this.sysSub = 'isp'; this.drawSystem(); } }, [ _('TR-069 & SSH') ]),
			E('button', { 'type': 'button', 'class': sub == 'tailscale' ? 'active' : '', 'click': () => { this.sysSub = 'tailscale'; this.drawSystem(); } }, [ 'Tailscale' ]),
			E('button', { 'type': 'button', 'class': sub == 'tools' ? 'active' : '', 'click': () => { this.sysSub = 'tools'; this.drawSystem(); } }, [ _('More Tools') ])
		]);

		let pane;
		if (sub == 'device') {
			const sys = this.d.system || {};
			const ov = sys.overlay || {};
			const slotName = this.slot?.available ? `Slot ${this.slot.record?.active === 1 ? 'B' : 'A'}` : '-';
			const slotState = this.slot?.state == 'committed' ? _('Permanent') : (this.slot?.state || '-');

			const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': sys.hostname || '' });
			const saveHost = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				callSetHost(inHost.value).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Invalid hostname.'), false);
					this.toast(_('Hostname updated.'), true);
					this.refreshAll();
				});
			} }, [ ic('check'), _('Save') ]);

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
			const savePw = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				if (p1.value.length < 6) return this.toast(_('Password must be at least 6 characters.'), false);
				if (p1.value !== p2.value) return this.toast(_('Passwords do not match.'), false);
				savePw.disabled = true;
				callSetPw(selUser.value, p1.value).then((r) => {
					savePw.disabled = false;
					if (!r?.ok) return this.toast(r?.error || _('Update failed.'), false);
					p1.value = ''; p2.value = ''; strBar.style.width = '0%'; strTxt.textContent = '';
					this.toast(_('Updated password for %s.').format(r.user), true);
				}).catch((e) => { savePw.disabled = false; this.toast(e.message, false); });
			} }, [ ic('key-round'), _('Update Password') ]);

			pane = E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('key-round'), E('strong', {}, [ _('Passwords') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Account') ]), selUser ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('New Password') ]), p1, E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirm Password') ]), p2 ]),
					E('div', { 'class': 'abc-actions' }, [ savePw ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('server-cog'), E('strong', {}, [ _('Router & Firmware') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Hostname') ]), E('div', { 'class': 'abc-pw' }, [ inHost, saveHost ]) ]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Model') ]), E('strong', {}, [ sys.model || '-' ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Boot Slot') ]), E('strong', {}, [ `${slotName} · ${slotState}` ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Storage Free') ]), E('strong', {}, [ `${fmtKb(ov.avail_kb)} / ${fmtKb(ov.size_kb)}` ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Uptime / Load') ]), E('strong', {}, [ `${fmtUptime(sys.uptime)} · ${sys.load || '0.00'}` ]) ])
					]),
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => callRestartWifi().then(() => this.toast(_('Reloading Wi-Fi…'), true)) }, [ ic('wifi'), _('Restart Wi-Fi') ]),
						E('a', { 'class': 'abs-pill-btn', 'href': L.url('admin/settings/updates') }, [ ic('hard-drive-download'), _('Firmware') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'click': () => {
							if (!window.confirm(_('Reboot the router now?'))) return;
							callReboot().then(() => this.toast(_('Router is rebooting…'), true));
						} }, [ ic('power'), _('Reboot') ])
					])
				])
			]);
		} else if (sub == 'isp') {
			const tr = this.d.tr069 || {};
			const sv = this.d.services || {};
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
			const saveTr = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				saveTr.disabled = true;
				callSetTr069(selMode.value, inUrl.value, inUser.value, inPass.value, chkPer.checked, inIv.value, chkTls.checked).then((r) => {
					saveTr.disabled = false;
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					inPass.value = ''; this.toast(_('TR-069 saved.'), true); this.refreshAll();
				}).catch((e) => { saveTr.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), _('Save ACS') ]);

			const chkSsh = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': sv.ssh_enabled !== false ? '' : null });
			const inSshPort = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'value': sv.ssh_port || '22' });
			const saveSsh = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
				saveSsh.disabled = true;
				callSetSvc(chkSsh.checked, inSshPort.value).then((r) => {
					saveSsh.disabled = false;
					if (!r?.ok) return this.toast(r?.error || _('Save failed.'), false);
					this.toast(_('SSH updated.'), true); this.refreshAll();
				}).catch((e) => { saveSsh.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), _('Save SSH') ]);

			pane = E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('TR-069 / ACS') ]) ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Mode') ]), selMode ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Inform (sec)') ]), inIv ])
					]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('ACS URL') ]), inUrl ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Username') ]), inUser ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Password') ]), inPass ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkPer, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Periodic Inform') ]) ]) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkTls, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Verify TLS') ]) ]) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ saveTr ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('terminal'), E('strong', {}, [ _('SSH Access') ]) ]),
						E('label', { 'class': 'abc-tog' }, [ chkSsh, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Enabled') ]) ])
					]),
					E('div', { 'class': 'abc-field', 'style': 'max-width:200px' }, [ E('label', {}, [ _('Port') ]), inSshPort ]),
					E('div', { 'class': 'abc-actions' }, [ saveSsh ])
				])
			]);
		} else if (sub == 'tailscale') {
			const ts = this.ts || {};
			const inst = !!ts.installed;
			const running = !!ts.running;
			const connected = ts.backend_state == 'Running';
			const stBadge = !inst ? { txt: _('Not in Firmware'), cls: 'fair' }
				: connected ? { txt: _('Connected'), cls: 'strong' }
				: ts.backend_state == 'NeedsLogin' ? { txt: _('Needs Login'), cls: 'fair' }
				: running ? { txt: ts.backend_state || _('Starting'), cls: 'wifi' }
				: { txt: _('Stopped'), cls: 'blocked' };
			const inKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'off', 'placeholder': 'tskey-auth-...' });
			const keyEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'click': () => { inKey.type = inKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const inRoutes = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': '192.168.1.0/24', 'value': '192.168.1.0/24' });
			const inHost = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': this.d.system?.hostname || '' });
			const chkAcc = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });
			const chkExit = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

			const connectBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'disabled': inst ? null : '', 'click': () => {
				connectBtn.disabled = true;
				callTsUp(inKey.value, inRoutes.value, chkAcc.checked, chkExit.checked, inHost.value).then((r) => {
					connectBtn.disabled = false;
					if (!r?.ok) return this.toast(r?.error || _('Could not start Tailscale.'), false);
					inKey.value = '';
					this.toast(_('Connecting Tailscale… refreshing status.'), true);
					window.setTimeout(() => this.refreshAll(), 3500);
				}).catch((e) => { connectBtn.disabled = false; this.toast(e.message, false); });
			} }, [ ic('check'), _('Connect') ]);

			pane = E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('waypoints'), E('strong', {}, [ 'Tailscale VPN' ]) ]),
						E('span', { 'class': `abc-badge ${stBadge.cls}` }, [ stBadge.txt ])
					]),
					!inst ? E('p', { 'class': 'abc-info-p' }, [ _('Tailscale is enabled in the next firmware build (absnet-v2026.12.58). Flash that image to activate built-in Tailscale right here without needing extra flash space.') ]) : '',
					E('div', { 'class': 'abc-wifi-quick' }, [
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Version') ]), E('strong', {}, [ ts.version || '-' ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Tailscale IP') ]), E('strong', {}, [ (ts.ips || []).join(', ') || '-' ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Hostname / Peers') ]), E('strong', {}, [ `${ts.hostname || '-'} · ${ts.peer_count ?? 0} peers` ]) ])
					]),
					ts.auth_url ? E('div', { 'style': 'margin-top:12px' }, [
						E('a', { 'class': 'abs-pill-btn primary', 'href': ts.auth_url, 'target': '_blank', 'rel': 'noopener' }, [ ic('external-link'), _('Open Tailscale Login') ])
					]) : '',
					E('div', { 'class': 'abr-sys-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'disabled': inst ? null : '', 'click': () => callTsToggle(!running).then(() => { this.toast(running ? _('Stopping Tailscale…') : _('Starting Tailscale…'), true); window.setTimeout(() => this.refreshAll(), 2000); }) }, [ running ? _('Stop Service') : _('Start Service') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'disabled': (inst && running) ? null : '', 'click': () => callTsDown().then(() => { this.toast(_('Disconnected Tailscale.'), true); window.setTimeout(() => this.refreshAll(), 1500); }) }, [ _('Disconnect') ]),
						E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abr-danger-btn', 'disabled': (inst && running) ? null : '', 'click': () => { if (window.confirm(_('Log out from Tailscale on this router?'))) callTsLogout().then(() => { this.toast(_('Logged out from Tailscale.'), true); window.setTimeout(() => this.refreshAll(), 1500); }); } }, [ _('Logout') ])
					])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('lock'), E('strong', {}, [ _('Connect & Routes') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Auth Key (Optional)') ]), E('div', { 'class': 'abc-pw' }, [ inKey, keyEye ]), E('small', {}, [ _('Leave blank to get a browser login URL.') ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Advertise LAN Subnet') ]), inRoutes ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Node Hostname') ]), inHost ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkAcc, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Accept Routes') ]) ]) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkExit, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Exit Node') ]) ]) ])
					]),
					E('div', { 'class': 'abc-actions' }, [ connectBtn ])
				])
			]);
		} else {
			pane = E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('layers'), E('strong', {}, [ _('Additional Router Tools') ]) ]) ]),
				E('div', { 'class': 'abr-link-grid' }, [
					[ 'globe', _('Multi-WAN'), L.url('admin/settings/internet') ],
					[ 'lock', _('VPN / WireGuard'), L.url('admin/settings/vpn') ],
					[ 'phone', _('Phone (VoIP)'), L.url('admin/settings/hardware/phone') ],
					[ 'waypoints', _('Topology'), L.url('admin/topology') ],
					[ 'shield', _('Firewall / Policy'), L.url('admin/settings/policy/table') ],
					[ 'scroll-text', _('System Logs'), L.url('admin/status/logs/events') ]
				].map(([ icon, label, href ]) => E('a', { 'class': 'abr-link-tile', 'href': href }, [
					E('span', { 'class': 'abs-qic' }, [ ic(icon) ]),
					E('span', {}, [ label ])
				])))
			]);
		}

		dom.content(this.body, [ E('div', {}, [ subNav ]), pane ]);
	}
});
