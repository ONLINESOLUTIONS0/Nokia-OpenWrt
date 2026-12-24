'use strict';
'require view';
'require rpc';
'require dom';
'require ui';

/*
 * ABSNet Customer Portal (restricted "admin" account).
 * Modern, mobile-first consumer router portal: Overview, Internet (PON/pon0 only),
 * Wi-Fi (ABSNet- locked), Port Forwarding (with presets, DNAT only), Connected Devices
 * (Block/Unblock, Blacklist/Whitelist), and own Password.
 * Enforced server-side by /usr/share/rpcd/ucode/absnet-customer.uc.
 * Licensed to the public under the Apache License 2.0.
 */

const callStatus = rpc.declare({ object: 'absnet.customer', method: 'status', expect: { '': {} } });
const callFullStatus = rpc.declare({ object: 'absnet.customer', method: 'get_status', expect: { '': {} } });
const callOverview = rpc.declare({ object: 'absnet.customer', method: 'get_overview', expect: { '': {} } });
const callWifi = rpc.declare({ object: 'absnet.customer', method: 'get_wifi', expect: { '': {} } });
const callSetWifi = rpc.declare({ object: 'absnet.customer', method: 'set_wifi', params: [ 'sid', 'suffix', 'key', 'encryption', 'hidden', 'enabled', 'isolate', 'wmm', 'maxassoc', 'channel', 'htmode', 'txpower' ], expect: { '': {} } });
const callAddWifi = rpc.declare({ object: 'absnet.customer', method: 'add_wifi', params: [ 'device', 'suffix', 'key', 'encryption', 'hidden', 'isolate', 'maxassoc' ], expect: { '': {} } });
const callDelWifi = rpc.declare({ object: 'absnet.customer', method: 'del_wifi', params: [ 'sid' ], expect: { '': {} } });
const callPortFwds = rpc.declare({ object: 'absnet.customer', method: 'get_portfwds', expect: { '': {} } });
const callAddFwd = rpc.declare({ object: 'absnet.customer', method: 'add_portfwd', params: [ 'name', 'proto', 'src_dport', 'dest_ip', 'dest_port' ], expect: { '': {} } });
const callDelFwd = rpc.declare({ object: 'absnet.customer', method: 'del_portfwd', params: [ 'sid' ], expect: { '': {} } });
const callAccess = rpc.declare({ object: 'absnet.customer', method: 'get_access', expect: { '': {} } });
const callSetMode = rpc.declare({ object: 'absnet.customer', method: 'set_access_mode', params: [ 'mode' ], expect: { '': {} } });
const callDevAccess = rpc.declare({ object: 'absnet.customer', method: 'set_device_access', params: [ 'mac', 'list', 'action' ], expect: { '': {} } });
const callAllowAll = rpc.declare({ object: 'absnet.customer', method: 'allow_all_current', expect: { '': {} } });
const callInternet = rpc.declare({ object: 'absnet.customer', method: 'get_internet', expect: { '': {} } });
const callSetInternet = rpc.declare({ object: 'absnet.customer', method: 'set_internet', params: [ 'iface', 'port', 'service_type', 'vlan', 'pbit', 'mtu', 'nat', 'ip_mode', 'mode', 'username', 'password', 'service', 'ipaddr', 'netmask', 'gateway', 'dns1', 'dns2', 'bridge_ports', 'bridge_wifi', 'root_password' ], expect: { '': {} } });
const callDelInternet = rpc.declare({ object: 'absnet.customer', method: 'del_internet', params: [ 'iface' ], expect: { '': {} } });
const callLan = rpc.declare({ object: 'absnet.customer', method: 'get_lan', expect: { '': {} } });
const callSetLan = rpc.declare({ object: 'absnet.customer', method: 'set_lan', params: [ 'ipaddr', 'netmask', 'dhcp_enabled', 'start', 'limit', 'leasetime', 'dns1', 'dns2' ], expect: { '': {} } });
const callSetPw = rpc.declare({ object: 'absnet.customer', method: 'set_password', params: [ 'password' ], expect: { '': {} } });

function fmtUptime(s) {
	s = +s || 0;
	const d = Math.floor(s / 86400);
	const h = Math.floor((s % 86400) / 3600);
	const m = Math.floor((s % 3600) / 60);
	if (d > 0) return `${d}d ${h}h ${m}m`;
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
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

const PRESETS = [
	[ 'CCTV / NVR', 'tcp', '37777', '37777' ],
	[ 'Web (HTTP)', 'tcp', '80', '80' ],
	[ 'Web (HTTPS)', 'tcp', '443', '443' ],
	[ 'Remote (RDP)', 'tcp', '3389', '3389' ],
	[ 'Game Server', 'tcp udp', '27015', '27015' ]
];

const WAN_SERVICES = [
	[ 'INTERNET', 'INTERNET' ],
	[ 'TR069', 'TR069' ],
	[ 'VOICE', 'VOICE' ],
	[ 'INTERNET_TR069', 'INTERNET_TR069' ],
	[ 'INTERNET_VOICE', 'INTERNET_VOICE' ],
	[ 'TR069_VOICE', 'TR069_VOICE' ],
	[ 'INTERNET_TR069_VOICE', 'INTERNET_TR069_VOICE' ],
	[ 'OTHER', 'OTHER (IPTV / Custom)' ]
];

const WF_CH2 = [ 'auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13' ];
const WF_CH5 = [ 'auto', '36', '40', '44', '48', '52', '56', '60', '64', '149', '153', '157', '161', '165' ];
const WF_HT2 = [ 'HT20', 'HT40' ];
const WF_HT5 = [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ];
const WF_TXP = [ [ '', 'Auto (Default)' ], [ '20', '20 dBm (High)' ], [ '17', '17 dBm (Medium)' ], [ '14', '14 dBm (Low)' ], [ '10', '10 dBm (Minimum)' ] ];

return view.extend({
	load() {
		return Promise.all([ callStatus(), callOverview(), callWifi(), callPortFwds(), callAccess(), callInternet(), callLan(), callFullStatus() ]);
	},

	render([ st, ov, wf, pf, acc, inet, lan, fstat ]) {
		this.st = st || { role: 'customer', ssid_prefix: 'ABSNet-' };
		this.ov = ov || {};
		this.wf = wf || { networks: [], ssid_prefix: 'ABSNet-' };
		this.pf = pf || { rules: [] };
		this.acc = acc || { mode: 'blacklist', blacklist: [], whitelist: [] };
		this.inet = inet || { port: 'pon0', mode: 'dhcp', vlan: '' };
		this.lan = lan || { ipaddr: '192.168.1.254', netmask: '255.255.255.0', dhcp_enabled: true, start: '100', limit: '150', leasetime: '12h' };
		this.fstat = fstat || { optical: {}, wan_rows: [], wifi: [], lan: {}, ports: [] };
		this.tab = 'overview';
		this.devQuery = '';
		this.listTab = 'blacklist';
		this.editWan = null;

		document.documentElement.setAttribute('data-absnet-role', 'customer');

		this.body = E('div', { 'class': 'abc-body' });
		this.nav = E('nav', { 'class': 'abc-tabs', 'role': 'tablist', 'aria-label': _('Navigation') });
		this.headerMeta = E('div', { 'class': 'abc-subbar' });
		this.sideHead = E('div', { 'class': 'abc-side-head' });
		this.sidebar = E('aside', { 'class': 'abc-sidebar' }, [
			this.sideHead,
			this.nav,
			E('div', { 'class': 'abc-side-foot' }, [
				E('strong', {}, [ 'ABSNet OS' ]),
				E('span', {}, [ _('Customer Portal') ])
			])
		]);
		this.main = E('div', { 'class': 'abc-main' }, [ this.headerMeta, this.body ]);
		this.root = E('div', { 'class': 'abc-wrap abc-shell' }, [ this.sidebar, this.main ]);

		this.drawHeader();
		this.drawNav();
		this.drawTab();
		return this.root;
	},

	drawHeader() {
		const o = this.ov;
		const online = !!o.wan_up;
		dom.content(this.sideHead, [
			E('span', { 'class': `abc-side-ic is-${online ? 'ok' : 'off'}` }, [ ic('router') ]),
			E('div', { 'class': 'abc-side-meta' }, [
				E('strong', {}, [ o.hostname || 'ABSNet-G2425G' ]),
				E('small', {}, [ online ? _('Online') : _('Offline') ])
			])
		]);
		dom.content(this.headerMeta, [
			E('div', { 'class': 'abc-welcome' }, [
				E('div', {}, [
					E('h1', { 'class': 'abc-title' }, [ o.hostname || 'ABSNet-G2425G' ]),
					E('p', { 'class': 'abc-subtitle' }, [ _('Customer Router Portal · %s').format(o.model || 'G-2425G') ])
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
			[ 'status', 'activity', _('Status') ],
			[ 'internet', 'globe', _('Internet') ],
			[ 'wifi', 'wifi', _('Wi-Fi') ],
			[ 'lan', 'network', _('LAN & DHCP') ],
			[ 'ports', 'external-link', _('Port Forwarding') ],
			[ 'devices', 'monitor-smartphone', _('Devices') ],
			[ 'account', 'key-round', _('Account') ]
		];
		dom.content(this.nav, tabs.map(([ id, icon, label ]) => E('button', {
			'type': 'button',
			'role': 'tab',
			'aria-selected': String(this.tab == id),
			'class': `abc-tab${this.tab == id ? ' active' : ''}`,
			'click': () => { this.tab = id; this.drawNav(); this.drawTab(); }
		}, [ ic(icon), E('span', {}, [ label ]) ])));
	},

	go(tab) {
		this.tab = tab;
		this.drawNav();
		this.drawTab();
	},

	toast(msg, ok) {
		ui.addNotification(null, E('p', {}, [ msg ]), ok ? 'info' : 'error');
	},

	refreshAll() {
		return Promise.all([ callOverview(), callWifi(), callPortFwds(), callAccess(), callInternet(), callLan(), callFullStatus() ]).then(([ ov, wf, pf, acc, inet, lan, fstat ]) => {
			this.ov = ov || this.ov;
			this.wf = wf || this.wf;
			this.pf = pf || this.pf;
			this.acc = acc || this.acc;
			this.inet = inet || this.inet;
			this.lan = lan || this.lan;
			this.fstat = fstat || this.fstat;
			this.drawHeader();
			this.drawTab();
		}).catch(() => {});
	},

	drawTab() {
		if (this.tab == 'overview') return this.drawOverview();
		if (this.tab == 'status') return this.drawStatus();
		if (this.tab == 'internet') return this.drawInternet();
		if (this.tab == 'wifi') return this.drawWifi();
		if (this.tab == 'lan') return this.drawLan();
		if (this.tab == 'ports') return this.drawPorts();
		if (this.tab == 'devices') return this.drawDevices();
		if (this.tab == 'account') return this.drawAccount();
	},

	wanRowsCard(rows, editable) {
		return E('div', { 'class': 'abc-card' }, [
			E('div', { 'class': 'abc-card-h' }, [
				E('div', { 'class': 'abc-card-t' }, [ ic('globe'), E('strong', {}, [ _('Configured WAN Connections (%d)').format((rows || []).length) ]) ]),
				editable ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
					this.editWan = { iface: '', service_type: 'TR069', mode: 'dhcp', vlan: '', pbit: '', mtu: '', nat: false, ip_mode: 'ipv4', username: '', password: '', service: '', ipaddr: '', netmask: '255.255.255.0', gateway: '', dns1: '', dns2: '' };
					this.drawInternet();
				} }, [ ic('plus'), _('New WAN Profile') ]) : ''
			]),
			(rows && rows.length) ? E('div', { 'class': 'abc-table-wrap' }, [
				E('table', { 'class': 'abc-table' }, [
					E('thead', {}, [ E('tr', {}, [
						E('th', {}, [ _('Profile') ]),
						E('th', {}, [ _('Service') ]),
						E('th', {}, [ _('Type') ]),
						E('th', {}, [ _('VLAN') ]),
						E('th', {}, [ _('IP Address') ]),
						E('th', {}, [ _('Gateway') ]),
						E('th', {}, [ _('Status') ]),
						editable ? E('th', {}, [ '' ]) : ''
					]) ]),
					E('tbody', {}, rows.map((r) => E('tr', {}, [
						E('td', {}, [ E('strong', {}, [ r.label || r.device ]) ]),
						E('td', {}, [ E('span', { 'class': 'abc-badge wifi' }, [ r.service_type || 'INTERNET' ]) ]),
						E('td', {}, [ String(r.mode || '').toUpperCase() ]),
						E('td', {}, [ r.vlan ? (r.pbit !== '' ? `${r.vlan} (p${r.pbit})` : r.vlan) : _('Untagged') ]),
						E('td', {}, [ r.ip || '-' ]),
						E('td', {}, [ r.gateway || '-' ]),
						E('td', {}, [
							E('span', { 'class': `abc-badge ${r.up ? 'strong' : 'blocked'}` }, [ r.up ? _('UP') : _('DOWN') ]),
							!r.up && r.reason ? E('small', { 'style': 'display:block;font-size:11px;color:var(--u-t3);margin-top:3px' }, [ r.reason ]) : ''
						]),
						editable ? E('td', { 'class': 'abc-tr-act', 'style': 'white-space:nowrap' }, [
							E('button', { 'type': 'button', 'class': 'btn abc-act-btn', 'style': 'margin-right:6px', 'click': () => { this.editWan = Object.assign({}, r); this.drawInternet(); } }, [ _('Edit') ]),
							E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => {
								if (!window.confirm(_('Delete WAN profile %s?').format(r.label || r.iface))) return;
								callDelInternet(r.iface).then((res) => {
									if (!res?.ok) return this.toast(res?.error || _('Could not delete profile.'), false);
									this.toast(_('WAN profile deleted.'), true);
									this.editWan = null;
									this.refreshAll();
								});
							} }, [ ic('trash-2') ])
						]) : ''
					])))
				])
			]) : E('div', { 'class': 'abc-empty' }, [
				ic('globe'),
				E('strong', {}, [ _('No PON WAN profiles saved yet') ]),
				E('small', {}, [ _('Create an INTERNET, TR069, VOICE, or combined profile above and it will appear here with live UP / DOWN status.') ])
			])
		]);
	},

	drawStatus() {
		const fs = this.fstat || {};
		const op = fs.optical || {};
		const rxBad = op.rx_dbm == null || op.rx_dbm < -27 || op.rx_dbm > -8;
		const rxLbl = op.rx_dbm != null ? `${op.rx_dbm} dBm` : _('No Signal');
		const txLbl = op.tx_dbm != null ? `${op.tx_dbm} dBm` : _('Off');
		const onuUp = op.onu_state == 'O5';
		const rxHealth = op.rx_dbm == null ? { txt: _('LOS / No Signal'), cls: 'blocked' }
			: (op.rx_dbm >= -24 && op.rx_dbm <= -10) ? { txt: _('Good'), cls: 'strong' }
			: (op.rx_dbm >= -27) ? { txt: _('Weak'), cls: 'fair' } : { txt: _('Low'), cls: 'blocked' };
		const lan = fs.lan || {};
		const wifi = fs.wifi || [];
		const ports = fs.ports || [];

		dom.content(this.body, [
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('div', { 'class': `abs-kpi tone-${rxBad ? 'red' : 'green'}` }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('activity') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Optical Rx Power') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ rxLbl ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ rxHealth.txt ])
				]),
				E('div', { 'class': `abs-kpi tone-${onuUp ? 'green' : 'orange'}` }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('radio-tower') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('PON Link State') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ onuUp ? _('UP') : (op.onu_state || 'DOWN') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ op.synced ? _('Synced') : _('Searching / No Fibre') ])
				]),
				E('div', { 'class': 'abs-kpi tone-blue' }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('gauge') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Optical Tx Power') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ txLbl ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ op.laser == 'on' ? _('Laser: on') : _('Laser off until OLT registers') ])
				]),
				E('div', { 'class': 'abs-kpi tone-navy' }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('cpu') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Temperature') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ op.temp_c != null ? `${Number(op.temp_c).toFixed(1)} °C` : '-' ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ `${op.volt_v != null ? `${Number(op.volt_v).toFixed(2)} V` : '-'} · ${op.bias_ma != null ? `${Number(op.bias_ma).toFixed(1)} mA` : '-'}` ])
				])
			]),
			this.wanRowsCard(fs.wan_rows || []),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('wifi'), E('strong', {}, [ _('Running Wi-Fi Settings') ]) ]) ]),
					E('div', { 'class': 'abc-wifi-quick' }, wifi.length ? wifi.map((w) => E('div', { 'class': 'abc-wq-row' }, [
						E('span', {}, [ `${w.band} · Ch ${w.channel}` ]),
						E('strong', {}, [ `${w.ssid || '-'} `, E('span', { 'class': `abc-badge ${w.enabled ? 'strong' : 'blocked'}` }, [ w.enabled ? _('ON') : _('OFF') ]) ])
					])) : [ E('p', { 'class': 'u-muted' }, [ _('No Wi-Fi radios found.') ]) ])
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('Running LAN & System') ]) ]) ]),
					E('div', { 'class': 'abc-wifi-quick' }, [
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Router IP / Mask') ]), E('strong', {}, [ `${lan.ipaddr || '-'} / ${lan.netmask || '-'}` ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('DHCP Server') ]), E('strong', {}, [ lan.dhcp_enabled ? _('ON (start %s, %s)').format(lan.start || '100', lan.leasetime || '12h') : _('OFF') ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Connected Devices') ]), E('strong', {}, [ String(fs.client_count ?? 0) ]) ]),
						E('div', { 'class': 'abc-wq-row' }, [ E('span', {}, [ _('Uptime / Memory') ]), E('strong', {}, [ `${fmtUptime(fs.uptime)} · ${fs.mem_pct ?? 0}%` ]) ])
					])
				])
			]),
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('Physical LAN Ports') ]) ]) ]),
				E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
					E('span', { 'class': 'abc-port-led' }),
					ic('ethernet-port'),
					E('strong', {}, [ p.label ]),
					E('small', {}, [ p.up ? (p.speed || _('UP')) : _('DOWN') ])
				])))
			])
		]);
	},

	drawLan() {
		const l = this.lan || {};
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.ipaddr || '192.168.1.254' });
		const inMask = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.netmask || '255.255.255.0' });
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional (e.g. 8.8.8.8)'), 'value': l.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional (e.g. 1.1.1.1)'), 'value': l.dns2 || '' });
		const chkDhcp = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': l.dhcp_enabled !== false ? '' : null });
		const inStart = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '254', 'value': l.start || '100' });
		const inLimit = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '1000', 'value': l.limit || '150' });
		const inLease = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': l.leasetime || '12h' });
		const msg = E('span', { 'class': 'abc-msg' });

		const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			saveBtn.disabled = true;
			msg.textContent = '';
			callSetLan(inIp.value, inMask.value, chkDhcp.checked, inStart.value, inLimit.value, inLease.value, inDns1.value, inDns2.value).then((r) => {
				saveBtn.disabled = false;
				if (!r?.ok) {
					msg.className = 'abc-msg bad';
					msg.textContent = r?.error || _('Could not save LAN settings.');
					return this.toast(msg.textContent, false);
				}
				this.toast(_('LAN & DHCP saved. If you changed the Router IP, open the new address.'), true);
				window.setTimeout(() => this.refreshAll(), 2500);
			}).catch((e) => { saveBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('check'), _('Save LAN & DHCP') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('network'), E('strong', {}, [ _('LAN Network') ]) ]) ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Router IPv4 Address') ]), inIp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Subnet Mask') ]), inMask ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Primary DNS') ]), inDns1 ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Secondary DNS') ]), inDns2 ])
					]),
					E('p', { 'class': 'abc-note' }, [ _('LAN ports: %s. Reconnect using the new IP if changed.').format((l.bridge_ports || []).join(', ') || '-') ])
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
			])
		]);
	},

	drawInternet() {
		const rows = (this.fstat && this.fstat.wan_rows) || (this.inet && this.inet.profiles) || [];
		const n = this.editWan || this.inet || {};
		const isNew = this.editWan && !this.editWan.iface;
		const curIface = this.editWan ? (this.editWan.iface || '') : (n.iface || 'wan');
		const ponOnline = !!(this.inet && this.inet.pon_up);

		const selSvc = E('select', { 'class': 'cbi-input-select' }, WAN_SERVICES.map(([ val, lbl ]) =>
			E('option', { 'value': val, 'selected': (n.service_type || 'INTERNET') == val ? '' : null }, [ lbl ])));
		const wanPort = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': _('PON (pon0) — Optical Fibre'), 'disabled': '' });
		const inVlan = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '4094', 'placeholder': _('Optional (e.g. 4002)'), 'value': n.vlan || '' });
		const selPbit = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': '', 'selected': !n.pbit && n.pbit !== '0' ? '' : null }, [ _('Default') ]),
			...[ '0', '1', '2', '3', '4', '5', '6', '7' ].map((p) => E('option', { 'value': p, 'selected': String(n.pbit ?? '') === p ? '' : null }, [ p ]))
		]);
		const inMtu = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1280', 'max': '1500', 'placeholder': _('Auto (1492 / 1500)'), 'value': n.mtu || '' });
		const selIpMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'ipv4', 'selected': n.ip_mode != 'dual' ? '' : null }, [ 'IPv4' ]),
			E('option', { 'value': 'dual', 'selected': n.ip_mode == 'dual' ? '' : null }, [ 'IPv4 / IPv6' ])
		]);
		const chkNat = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.nat !== false ? '' : null });
		const selMode = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'pppoe', 'selected': n.mode == 'pppoe' ? '' : null }, [ _('PPPoE (Username & Password)') ]),
			E('option', { 'value': 'dhcp', 'selected': (!n.mode || n.mode == 'dhcp') ? '' : null }, [ _('Dynamic / IPoE (DHCP)') ]),
			E('option', { 'value': 'static', 'selected': n.mode == 'static' ? '' : null }, [ _('Static IP') ]),
			E('option', { 'value': 'none', 'selected': n.mode == 'none' ? '' : null }, [ _('Bridge Mode') ])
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
		const inDns1 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional (e.g. 8.8.8.8)'), 'value': n.dns1 || '' });
		const inDns2 = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': _('Optional (e.g. 1.1.1.1)'), 'value': n.dns2 || '' });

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
		const dhcpBox = E('p', { 'class': 'abc-note' }, [ _('IP address, gateway, and DNS are obtained automatically from your ISP.') ]);
		const selBPorts = n.bridge_ports || [];
		const selBWifi = n.bridge_wifi || [];
		const lan1Locked = !!(this.inet && this.inet.lan1_reserved);
		const bpInputs = [ 'lan1', 'lan2', 'lan3', 'lan4' ].map((p) => {
			const disabled = (p == 'lan1' && lan1Locked);
			const chk = E('input', {
				'type': 'checkbox',
				'value': p,
				'checked': (!disabled && selBPorts.indexOf(p) >= 0) ? '' : null,
				'disabled': disabled ? '' : null
			});
			return { p, chk, el: E('label', { 'class': `abc-bport${disabled ? ' is-locked' : ''}` }, [
				chk, E('span', {}, [ disabled ? `LAN 1 (${_('Locked')})` : `LAN ${p.slice(3)}` ])
			]) };
		});
		const wifiOpts = (this.inet && this.inet.wifi_opts) || [];
		const bwInputs = wifiOpts.map((w) => {
			const chk = E('input', {
				'type': 'checkbox',
				'value': w.sid,
				'checked': selBWifi.indexOf(w.sid) >= 0 ? '' : null
			});
			return { sid: w.sid, chk, el: E('label', { 'class': 'abc-bport' }, [ chk, E('span', {}, [ w.label ]) ]) };
		});
		const bridgeBox = E('div', { 'class': 'abc-wan-sec abc-bridge-box' }, [
			E('div', { 'class': 'abc-field' }, [
				E('label', {}, [ _('Select LAN Ports to Bridge') ]),
				E('div', { 'class': 'abc-bport-grid' }, bpInputs.map((x) => x.el))
			]),
			bwInputs.length ? E('div', { 'class': 'abc-field' }, [
				E('label', {}, [ _('Select Wi-Fi Networks to Bridge (Optional)') ]),
				E('div', { 'class': 'abc-bport-grid' }, bwInputs.map((x) => x.el))
			]) : '',
			E('p', { 'class': 'abc-note abr-warn-note' }, [ _('Selected ports are bridged straight to PON without NAT. Technician (root) password is required to save Bridge Mode.') ])
		]);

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
		const cancelBtn = this.editWan ? E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => { this.editWan = null; this.drawInternet(); } }, [ _('Cancel') ]) : '';
		const doSave = (rootPw, onDone) => {
			const bports = bpInputs.filter((x) => x.chk.checked && !x.chk.disabled).map((x) => x.p);
			const bwifi = bwInputs.filter((x) => x.chk.checked).map((x) => x.sid);
			callSetInternet(curIface, 'pon0', selSvc.value, inVlan.value, selPbit.value, inMtu.value, chkNat.checked, selIpMode.value, selMode.value, inUser.value, inPass.value, inSvc.value, inIp.value, inMask.value, inGw.value, inDns1.value, inDns2.value, bports, bwifi, rootPw || '').then((r) => {
				if (onDone) return onDone(r);
				saveBtn.disabled = false;
				if (!r?.ok) {
					msg.className = 'abc-msg bad';
					msg.textContent = r?.error || _('Could not save Internet settings.');
					return this.toast(msg.textContent, false);
				}
				this.editWan = null;
				this.toast(_('Saved %s (%s · %s). Updating status…').format(r.device, r.service_type, r.mode.toUpperCase()), true);
				window.setTimeout(() => this.refreshAll(), 2200);
			}).catch((e) => {
				if (onDone) return onDone({ ok: false, error: e.message });
				saveBtn.disabled = false;
				this.toast(e.message, false);
			});
		};
		const promptRootAndSave = () => {
			const bports = bpInputs.filter((x) => x.chk.checked && !x.chk.disabled).map((x) => x.p);
			const bwifi = bwInputs.filter((x) => x.chk.checked).map((x) => x.sid);
			if (!bports.length && !bwifi.length) {
				msg.className = 'abc-msg bad';
				msg.textContent = _('Select at least one LAN or Wi-Fi port to bridge.');
				return this.toast(msg.textContent, false);
			}
			const rpInp = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'off', 'placeholder': _('Enter root password') });
			const rpEye = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show / Hide'), 'click': () => { rpInp.type = rpInp.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const rpErr = E('p', { 'class': 'abc-msg bad', 'style': 'margin:6px 0 0;min-height:18px' });
			const authBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive' }, [ ic('shield'), _('Authorize & Save') ]);
			const submitAuth = () => {
				if (!rpInp.value) { rpErr.textContent = _('Enter the root password.'); rpInp.focus(); return; }
				authBtn.disabled = true; rpErr.textContent = '';
				doSave(rpInp.value, (r) => {
					authBtn.disabled = false;
					if (!r?.ok) {
						rpErr.textContent = r?.error || _('Authorization failed.');
						rpInp.value = ''; rpInp.focus();
						return;
					}
					ui.hideModal();
					this.editWan = null;
					this.toast(_('Bridge Mode saved on %s (%s). Updating status…').format(r.device, [ ...bports.map((p) => 'LAN ' + p.slice(3)), ...bwifi.map((w) => w == 'default_radio1' ? '5 GHz' : '2.4 GHz') ].join(', ')), true);
					window.setTimeout(() => this.refreshAll(), 2200);
				});
			};
			authBtn.addEventListener('click', submitAuth);
			rpInp.addEventListener('keydown', (ev) => { if (ev.key == 'Enter') submitAuth(); });
			ui.showModal(_('Root Authorization Required'), [
				E('p', { 'style': 'margin:0 0 12px;font-size:13.5px;color:var(--u-t2)' }, [
					_('Bridge Mode modifies port bridging directly to the optical fibre line. Enter the technician (root) password to authorize saving.')
				]),
				E('div', { 'class': 'abc-field', 'style': 'margin-bottom:4px' }, [
					E('label', {}, [ _('Root Password') ]),
					E('div', { 'class': 'abc-pw' }, [ rpInp, rpEye ])
				]),
				rpErr,
				E('div', { 'class': 'abc-actions', 'style': 'margin-top:14px' }, [
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
					authBtn
				])
			]);
			window.setTimeout(() => rpInp.focus(), 80);
		};
		const saveBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			msg.textContent = '';
			if (selMode.value == 'none') return promptRootAndSave();
			saveBtn.disabled = true;
			doSave('');
		} }, [ ic('check'), isNew ? _('Add WAN Profile') : _('Save & Connect') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('globe'),
						E('div', {}, [
							E('strong', {}, [ isNew ? _('New PON WAN Profile') : _('PON WAN Profile (%s)').format(n.device || 'pon0') ]),
							E('small', { 'class': 'abc-card-sub' }, [
								ponOnline ? _('PON Connected · IP %s').format(this.inet.pon_ip || '-') : _('PON currently disconnected')
							])
						])
					]),
					E('span', { 'class': `abc-state-pill is-${ponOnline ? 'ok' : 'off'}` }, [
						E('i', { 'class': 'abc-state-dot' }),
						ponOnline ? _('Online') : _('Offline')
					])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Service Type') ]), selSvc ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('WAN Port (Locked)') ]), wanPort, E('small', {}, [ _('Only optical PON (pon0) is selectable.') ]) ])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Connection Type') ]), selMode ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('VLAN ID') ]), inVlan ])
				]),
				E('details', { 'class': 'abc-details', 'style': 'margin-bottom:14px' }, [
					E('summary', {}, [ _('Advanced WAN Options (802.1p, MTU, NAT, IPv6)') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('802.1p Priority') ]), selPbit ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('MTU') ]), inMtu ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('IP Protocol') ]), selIpMode ]),
						E('div', { 'class': 'abc-field abc-chk' }, [
							E('label', { 'class': 'abc-tog' }, [ chkNat, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Enable NAT') ]) ])
						])
					])
				]),
				pppBox,
				staticBox,
				dhcpBox,
				bridgeBox,
				E('div', { 'class': 'abc-actions' }, [ msg, cancelBtn, saveBtn ])
			]),
			this.wanRowsCard(rows, true)
		]);
	},

	drawOverview() {
		const o = this.ov;
		const online = !!o.wan_up;
		const clients = o.clients || [];
		const wifiCnt = clients.filter((c) => c.type == 'wifi').length;
		const wiredCnt = clients.length - wifiCnt;
		const radios = o.radios || [];
		const ports = o.ports || [];
		const wfList = this.wf.networks || [];
		const primaryWf = wfList.find((n) => n.enabled) || wfList[0];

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
							E('h2', { 'class': 'abs-hero-title' }, [ online ? _('Your Internet is Online') : _('No Internet Connection') ]),
							E('p', { 'class': 'abs-hero-sub' }, [
								online ? _('WAN IP %s · Uptime %s').format(o.wan_ip || '-', fmtUptime(o.uptime)) :
									_('Please check your fibre/cable connection or contact ABSNet support.')
							])
						])
					]),
					E('div', { 'class': 'abs-hero-acts' }, [
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('ports') }, [ ic('external-link'), _('Port Forward') ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': () => this.go('wifi') }, [ ic('wifi'), _('Manage Wi-Fi') ])
					])
				]),
				E('div', { 'class': 'abs-topo' }, [
					tnode('globe', _('Internet'), online ? (o.wan_ip || _('Online')) : _('Offline'), online ? 'ok' : 'off', () => this.refreshAll()),
					E('span', { 'class': `abs-tline${online ? ' ok' : ''}` }),
					tnode('router', o.hostname || 'ABSNet-G2425G', `LAN ${o.lan_ip || '192.168.1.254'}`, 'main', () => this.go('overview')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('wifi', _('Wi-Fi'), primaryWf ? primaryWf.ssid : _('Off'), radios.some((r) => r.enabled) ? 'ok' : '', () => this.go('wifi')),
					E('span', { 'class': 'abs-tline ok' }),
					tnode('monitor-smartphone', _('%d Devices').format(clients.length), _('%d Wi-Fi · %d wired').format(wifiCnt, wiredCnt), clients.length ? 'ok' : '', () => this.go('devices'))
				])
			]),
			E('div', { 'class': 'abs-kpi-grid' }, [
				E('button', { 'type': 'button', 'class': `abs-kpi abc-kpibtn tone-${online ? 'green' : 'red'}`, 'click': () => this.refreshAll() }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('globe') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Internet') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ online ? _('Online') : _('Offline') ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ o.wan_ip || _('Disconnected') ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-blue', 'click': () => this.go('wifi') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('wifi') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Wi-Fi Networks') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ `${radios.filter((r) => r.enabled).length} / ${radios.length || 2} On` ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ primaryWf ? primaryWf.ssid : _('Not configured') ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-navy', 'click': () => this.go('devices') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('monitor-smartphone') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Connected Devices') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String(clients.length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('%d Wi-Fi · %d Wired').format(wifiCnt, wiredCnt) ])
				]),
				E('button', { 'type': 'button', 'class': 'abs-kpi abc-kpibtn tone-orange', 'click': () => this.go('ports') }, [
					E('div', { 'class': 'abs-kpi-top' }, [ E('span', { 'class': 'abs-kpi-ic' }, [ ic('external-link') ]), E('span', { 'class': 'abs-kpi-lbl' }, [ _('Port Forwards') ]) ]),
					E('div', { 'class': 'abs-kpi-val' }, [ String((this.pf.rules || []).length) ]),
					E('div', { 'class': 'abs-kpi-sub' }, [ _('Active rules') ])
				])
			]),
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('ethernet-port'), E('strong', {}, [ _('LAN Ports Status') ]) ]) ]),
					E('div', { 'class': 'abc-ports' }, ports.map((p) => E('div', { 'class': `abc-port${p.up ? ' up' : ''}` }, [
						E('span', { 'class': 'abc-port-led' }),
						ic('ethernet-port'),
						E('strong', {}, [ p.label ]),
						E('small', {}, [ p.up ? (p.speed || _('Connected')) : _('Empty') ])
					])))
				]),
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [
						E('div', { 'class': 'abc-card-t' }, [ ic('wifi'), E('strong', {}, [ _('Quick Wi-Fi Info') ]) ]),
						E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => this.go('wifi') }, [ _('Edit') ])
					]),
					primaryWf ? E('div', { 'class': 'abc-wifi-quick' }, [
						E('div', { 'class': 'abc-wq-row' }, [
							E('span', {}, [ _('Network Name') ]),
							E('strong', {}, [ primaryWf.ssid ])
						]),
						E('div', { 'class': 'abc-wq-row' }, [
							E('span', {}, [ _('Bands Active') ]),
							E('strong', {}, [ radios.filter((r) => r.enabled).map((r) => r.band).join(' + ') || _('Off') ])
						]),
						E('div', { 'class': 'abc-wq-row' }, [
							E('span', {}, [ _('Security') ]),
							E('strong', {}, [ primaryWf.encryption == 'sae' ? 'WPA3' : primaryWf.encryption == 'psk2' ? 'WPA2' : 'WPA2 / WPA3' ])
						]),
						E('button', {
							'type': 'button',
							'class': 'btn cbi-button-positive abc-copy-btn',
							'click': () => copyText(`Wi-Fi: ${primaryWf.ssid}\nPassword: ${primaryWf.key}`, () => this.toast(_('Wi-Fi name & password copied!'), true))
						}, [ ic('check'), _('Copy Wi-Fi Details') ])
					]) : E('p', { 'class': 'u-muted' }, [ _('No Wi-Fi networks available.') ])
				])
			])
		]);
	},

	drawWifi() {
		const pfx = this.wf.ssid_prefix || 'ABSNet-';
		const nets = this.wf.networks || [];
		const radios = this.wf.radios || [];
		const refs = [];
		const primaryNets = nets.filter((n) => n.primary);
		const syncCheck = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });

		const openAddWifi = () => {
			const selRad = E('select', { 'class': 'cbi-input-select' }, (radios.length ? radios : [ { device: 'radio0', band: '2.4 GHz' }, { device: 'radio1', band: '5 GHz' } ]).map((r) =>
				E('option', { 'value': r.device }, [ `${r.band}` ])));
			const inpSfx = E('input', { 'type': 'text', 'class': 'cbi-input-text u-ssid-inp', 'maxlength': '25', 'placeholder': 'Guest' });
			const inpKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'placeholder': _('8 to 63 characters') });
			const eyeBtn = E('button', { 'type': 'button', 'class': 'abc-eye', 'title': _('Show / Hide'), 'click': () => { inpKey.type = inpKey.type == 'password' ? 'text' : 'password'; } }, [ ic('eye') ]);
			const selEnc = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'sae-mixed' }, [ 'WPA2 / WPA3 Mixed' ]),
				E('option', { 'value': 'psk2' }, [ 'WPA2 Personal' ]),
				E('option', { 'value': 'sae' }, [ 'WPA3 Personal' ])
			]);
			const inpMax = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '64', 'placeholder': _('Unlimited') });
			const chkIso = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': '' });
			const chkHid = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp' });
			const errEl = E('p', { 'class': 'abc-msg bad', 'style': 'margin:6px 0 0;min-height:18px' });
			const createBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive' }, [ ic('plus'), _('Add Wi-Fi Network') ]);

			createBtn.addEventListener('click', () => {
				createBtn.disabled = true; errEl.textContent = '';
				callAddWifi(selRad.value, inpSfx.value, inpKey.value, selEnc.value, chkHid.checked, chkIso.checked, inpMax.value).then((r) => {
					createBtn.disabled = false;
					if (!r?.ok) { errEl.textContent = r?.error || _('Could not create Wi-Fi network.'); return; }
					ui.hideModal();
					this.toast(_('Added %s. Wi-Fi reloading…').format(r.ssid), true);
					window.setTimeout(() => this.refreshAll(), 1500);
				}).catch((e) => { createBtn.disabled = false; errEl.textContent = e.message; });
			});

			ui.showModal(_('Add Wi-Fi Network'), [
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Band') ]), selRad ]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Name (SSID)') ]),
					E('div', { 'class': 'u-ssid-lock' }, [ E('span', { 'class': 'u-ssid-pfx' }, [ pfx ]), inpSfx ]),
					E('small', {}, [ _('Prefix %s is applied automatically.').format(pfx) ])
				]),
				E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Wi-Fi Password') ]), E('div', { 'class': 'abc-pw' }, [ inpKey, eyeBtn ]) ]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security Mode') ]), selEnc ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Clients') ]), inpMax ])
				]),
				E('div', { 'class': 'abc-row2' }, [
					E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkIso, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Client Isolation') ]) ]) ]),
					E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkHid, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Hide SSID') ]) ]) ])
				]),
				errEl,
				E('div', { 'class': 'abc-actions', 'style': 'margin-top:14px' }, [
					E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': ui.hideModal }, [ _('Cancel') ]),
					createBtn
				])
			]);
			window.setTimeout(() => inpSfx.focus(), 80);
		};

		const cards = nets.map((n, idx) => {
			const is5 = !!n.is5 || /5/.test(n.band);
			const inpName = E('input', { 'type': 'text', 'class': 'cbi-input-text u-ssid-inp', 'maxlength': '25', 'value': n.suffix || '' });
			const inpKey = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'value': n.key || '' });
			const strBar = E('i');
			const strTxt = E('span');
			const strWrap = E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]);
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
					refs.forEach((r, j) => { if (j > 0 && r.n.primary) { r.inpKey.value = inpKey.value; r.updateStr(); } });
			});
			inpName.addEventListener('input', () => {
				if (idx == 0 && syncCheck.checked)
					refs.forEach((r, j) => { if (j > 0 && r.n.primary) r.inpName.value = inpName.value; });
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
			const selCh = E('select', { 'class': 'cbi-input-select' }, (is5 ? WF_CH5 : WF_CH2).map((c) =>
				E('option', { 'value': c, 'selected': String(n.channel || 'auto') == c ? '' : null }, [ c == 'auto' ? _('Auto') : `Ch ${c}` ])));
			const selHt = E('select', { 'class': 'cbi-input-select' }, (is5 ? WF_HT5 : WF_HT2).map((h) =>
				E('option', { 'value': h, 'selected': n.htmode == h ? '' : null }, [ h ])));
			const selTxp = E('select', { 'class': 'cbi-input-select' }, WF_TXP.map(([ v, l ]) =>
				E('option', { 'value': v, 'selected': String(n.txpower ?? '') === v ? '' : null }, [ l ])));
			const inpMax = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '64', 'placeholder': _('Unlimited'), 'value': n.maxassoc || '' });
			const chkOn = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.enabled ? '' : null });
			const chkHide = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.hidden ? '' : null });
			const chkIso = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.isolate ? '' : null });
			const chkWmm = E('input', { 'type': 'checkbox', 'class': 'abc-tog-inp', 'checked': n.wmm !== false ? '' : null });
			const msg = E('span', { 'class': 'abc-msg' });

			const saveOne = (targetBtn) => {
				targetBtn.disabled = true;
				msg.textContent = '';
				const jobs = (idx == 0 && syncCheck.checked && primaryNets.length > 1)
					? refs.filter((r) => r.n.primary).map((r) => callSetWifi(r.n.sid, inpName.value, inpKey.value, r.selEnc.value, r.chkHide.checked, r.chkOn.checked, r.chkIso.checked, r.chkWmm.checked, r.inpMax.value, r.selCh.value, r.selHt.value, r.selTxp.value))
					: [ callSetWifi(n.sid, inpName.value, inpKey.value, selEnc.value, chkHide.checked, chkOn.checked, chkIso.checked, chkWmm.checked, inpMax.value, selCh.value, selHt.value, selTxp.value) ];
				Promise.all(jobs).then((results) => {
					targetBtn.disabled = false;
					const bad = results.find((r) => !r?.ok);
					if (bad) {
						msg.className = 'abc-msg bad';
						msg.textContent = bad.error || _('Could not save Wi-Fi settings.');
						return this.toast(msg.textContent, false);
					}
					this.toast(jobs.length > 1 ? _('Saved primary Wi-Fi bands. Reconnecting…') : _('Saved %s. Wi-Fi will restart briefly.').format(results[0].ssid), true);
					this.refreshAll();
				}).catch((e) => { targetBtn.disabled = false; this.toast(e.message, false); });
			};

			const delBtn = !n.primary ? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => {
				if (!window.confirm(_('Delete Wi-Fi network %s?').format(n.ssid))) return;
				callDelWifi(n.sid).then((r) => {
					if (!r?.ok) return this.toast(r?.error || _('Could not delete Wi-Fi network.'), false);
					this.toast(_('Deleted %s.').format(n.ssid), true);
					window.setTimeout(() => this.refreshAll(), 1500);
				});
			} }, [ ic('trash-2'), _('Delete') ]) : '';

			const btn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => saveOne(btn) }, [
				ic('check'), idx == 0 && primaryNets.length > 1 ? _('Save Wi-Fi') : _('Save %s').format(n.band)
			]);
			refs.push({ n, inpName, inpKey, selEnc, chkHide, chkOn, chkIso, chkWmm, inpMax, selCh, selHt, selTxp, updateStr });

			return E('div', { 'class': 'abc-card abc-wf-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						E('span', { 'class': `abc-band-ic ${is5 ? 'b5' : 'b2'}` }, [ ic('wifi') ]),
						E('div', {}, [
							E('strong', {}, [ n.primary ? `${n.band} Wi-Fi` : `${n.band} · ${n.ssid}` ]),
							E('small', { 'class': 'abc-card-sub' }, [ n.primary ? (is5 ? _('High speed · Best for phones & TVs') : _('Long range · Best for all devices')) : _('Additional Wi-Fi interface · Region %s').format(n.country || 'IN') ])
						])
					]),
					E('label', { 'class': 'abc-tog' }, [ chkOn, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('On') ]) ])
				]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Name (SSID)') ]),
					E('div', { 'class': 'u-ssid-lock' }, [ E('span', { 'class': 'u-ssid-pfx' }, [ pfx ]), inpName ]),
					E('small', {}, [ _('Prefix %s is fixed. Enter 1–25 characters after it.').format(pfx) ])
				]),
				E('div', { 'class': 'abc-field' }, [
					E('label', {}, [ _('Wi-Fi Password') ]),
					E('div', { 'class': 'abc-pw' }, [ inpKey, eyeBtn, copyBtn ]),
					strWrap
				]),
				E('details', { 'class': 'abc-details', 'style': 'margin-bottom:10px' }, [
					E('summary', {}, [ _('Advanced Wi-Fi Settings (Security, Channel, Width, Tx Power, Isolation)') ]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Security Mode') ]), selEnc ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Max Clients') ]), inpMax ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Channel') ]), selCh ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Channel Width') ]), selHt ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Tx Power') ]), selTxp ]),
						E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Region / Country') ]), E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': n.country || 'IN', 'disabled': '' }) ])
					]),
					E('div', { 'class': 'abc-row2' }, [
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkHide, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Hide Wi-Fi') ]) ]) ]),
						E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkIso, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Client Isolation') ]) ]) ])
					]),
					E('div', { 'class': 'abc-field abc-chk' }, [ E('label', { 'class': 'abc-tog' }, [ chkWmm, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('WMM (QoS)') ]) ]) ])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg, delBtn, btn ])
			]);
		});

		dom.content(this.body, [
			E('div', { 'class': 'abc-sync-bar', 'style': 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap' }, [
				primaryNets.length > 1 ? E('label', { 'class': 'abc-tog' }, [ syncCheck, E('span', { 'class': 'abc-tog-trk' }), E('span', { 'class': 'abc-tog-txt' }, [ _('Apply 2.4 GHz name & password to 5 GHz too when saving') ]) ]) : E('span', {}, []),
				E('button', { 'type': 'button', 'class': 'abs-pill-btn primary', 'click': openAddWifi }, [ ic('plus'), _('Add Wi-Fi Network') ])
			]),
			E('div', { 'class': 'abc-grid2' }, cards.length ? cards : [ E('div', { 'class': 'abc-card' }, [ _('No Wi-Fi radios available.') ]) ])
		]);
	},

	drawPorts() {
		const rules = this.pf.rules || [];
		const clients = this.ov.clients || [];
		const inName = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'CCTV / Game / Web' });
		const inProto = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'tcp udp' }, [ 'TCP + UDP' ]),
			E('option', { 'value': 'tcp' }, [ 'TCP' ]),
			E('option', { 'value': 'udp' }, [ 'UDP' ])
		]);
		const inExt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '8080' });
		const inIp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'list': 'abc-lan-ips', 'placeholder': (this.pf.lan_ip || '192.168.1.254').replace(/\.\d+$/, '.100') });
		const inInt = E('input', { 'type': 'number', 'class': 'cbi-input-text', 'min': '1', 'max': '65535', 'placeholder': '80' });
		const dl = E('datalist', { 'id': 'abc-lan-ips' }, clients.map((c) => E('option', { 'value': c.ip }, [ `${c.hostname} (${c.ip})` ])));
		const msg = E('span', { 'class': 'abc-msg' });

		const addBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			addBtn.disabled = true;
			msg.textContent = '';
			callAddFwd(inName.value, inProto.value, inExt.value, inIp.value, inInt.value || inExt.value).then((r) => {
				addBtn.disabled = false;
				if (!r?.ok) {
					msg.className = 'abc-msg bad';
					msg.textContent = r?.error || _('Could not add rule.');
					return this.toast(msg.textContent, false);
				}
				this.toast(_('Port forwarding rule added.'), true);
				this.refreshAll();
			}).catch((e) => { addBtn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('plus'), _('Add Rule') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [
					E('div', { 'class': 'abc-card-t' }, [ ic('plus'), E('strong', {}, [ _('Add Port Forward') ]) ])
				]),
				E('div', { 'class': 'abc-presets' }, [
					E('span', { 'class': 'abc-preset-lbl' }, [ _('Quick presets:') ]),
					...PRESETS.map(([ label, pr, ext, intr ]) => E('button', {
						'type': 'button',
						'class': 'abc-preset-chip',
						'click': () => { inName.value = label.replace(/[^A-Za-z0-9 _-]/g, ''); inProto.value = pr; inExt.value = ext; inInt.value = intr; inIp.focus(); }
					}, [ label ]))
				]),
				E('div', { 'class': 'abc-fwd-form' }, [
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Rule Name') ]), inName ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Protocol') ]), inProto ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('External Port') ]), inExt ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Device IP') ]), inIp, dl ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Internal Port') ]), inInt ]),
					E('div', { 'class': 'abc-field abc-fwd-sub' }, [ addBtn ])
				]),
				E('div', { 'class': 'abc-actions' }, [ msg ]),
				E('p', { 'class': 'abc-note' }, [ _('Note: Port 7547 is reserved for ISP management and cannot be forwarded.') ])
			]),
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('external-link'), E('strong', {}, [ _('Active Port Forwarding Rules (%d)').format(rules.length) ]) ]) ]),
				rules.length ? E('div', { 'class': 'abc-table-wrap' }, [
					E('table', { 'class': 'abc-table' }, [
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Name') ]), E('th', {}, [ _('Protocol') ]), E('th', {}, [ _('External Port') ]), E('th', {}, [ _('Target Device') ]), E('th', {}, [ _('Internal Port') ]), E('th', {}, [ '' ]) ]) ]),
						E('tbody', {}, rules.map((r) => E('tr', {}, [
							E('td', {}, [ E('strong', {}, [ r.name ]) ]),
							E('td', {}, [ E('span', { 'class': 'abc-badge wifi' }, [ r.proto.toUpperCase() ]) ]),
							E('td', {}, [ r.src_dport ]),
							E('td', {}, [ r.dest_ip ]),
							E('td', {}, [ r.dest_port ]),
							E('td', { 'class': 'abc-tr-act' }, [ E('button', { 'type': 'button', 'class': 'btn cbi-button-negative', 'click': () => {
								callDelFwd(r.sid).then((res) => {
									if (!res?.ok) return this.toast(res?.error || _('Could not delete rule.'), false);
									this.toast(_('Rule removed.'), true);
									this.refreshAll();
								});
							} }, [ ic('trash-2'), _('Delete') ]) ])
						])))
					])
				]) : E('div', { 'class': 'abc-empty' }, [ ic('external-link'), E('strong', {}, [ _('No port forwarding rules yet') ]), E('small', {}, [ _('Use a quick preset above to expose CCTV, web, or game servers.') ]) ])
			])
		]);
	},

	drawDevices() {
		const all = this.ov.clients || [];
		const acc = this.acc || { mode: 'blacklist', blacklist: [], whitelist: [] };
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
				if (!r?.ok) return this.toast(r?.error || _('Could not change access mode.'), false);
				this.toast(m == 'whitelist' ? _('Whitelist Mode enabled. Only listed devices have internet.') : _('Blacklist Mode enabled. Selected devices are blocked.'), true);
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
			toggleDev(m, this.listTab, 'add', this.listTab == 'whitelist' ? _('Added %s to Whitelist.').format(m) : _('Blocked %s (added to Blacklist).').format(m));
		} }, [ ic('plus'), this.listTab == 'whitelist' ? _('Add to Whitelist') : _('Block MAC') ]);

		const allowAllBtn = E('button', { 'type': 'button', 'class': 'abs-pill-btn', 'click': () => {
			callAllowAll().then((r) => {
				if (!r?.ok) return this.toast(r?.error || _('Failed to add devices.'), false);
				this.toast(_('Added %d current device(s) to Whitelist.').format(r.added || 0), true);
				this.listTab = 'whitelist';
				this.refreshAll();
			}).catch((e) => this.toast(e.message, false));
		} }, [ ic('check'), _('Allow All Connected') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-card abc-mode-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-card-t' }, [
						ic('shield'),
						E('div', {}, [
							E('strong', {}, [ _('Internet Access Control') ]),
							E('small', { 'class': 'abc-card-sub' }, [ isWL ? _('Whitelist active: ONLY whitelisted devices can access the internet.') : _('Blacklist active: ALL devices allowed except blocked ones.') ])
						])
					]),
					E('div', { 'class': 'abc-mode-btns' }, [
						E('div', { 'class': 'abc-seg' }, [
							E('button', { 'type': 'button', 'class': !isWL ? 'active' : '', 'click': () => switchMode('blacklist') }, [ _('Blacklist Mode') ]),
							E('button', { 'type': 'button', 'class': isWL ? 'active wl' : '', 'click': () => switchMode('whitelist') }, [ _('Whitelist Mode') ])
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
						E('thead', {}, [ E('tr', {}, [ E('th', {}, [ _('Device') ]), E('th', {}, [ _('IP Address') ]), E('th', {}, [ _('MAC Address') ]), E('th', {}, [ _('Connection') ]), E('th', {}, [ _('Access') ]), E('th', {}, [ '' ]) ]) ]),
						E('tbody', {}, list.map((c) => {
							const sig = c.type == 'wifi' ? sigLabel(c.signal) : { txt: _('Wired'), cls: 'wired' };
							const blocked = !!c.blocked;
							const actBtn = isWL
								? (c.whitelisted
									? E('button', { 'type': 'button', 'class': 'btn cbi-button-negative abc-act-btn', 'click': () => toggleDev(c.mac, 'whitelist', 'remove', _('Removed %s from Whitelist.').format(c.hostname)) }, [ ic('ban'), _('Remove') ])
									: E('button', { 'type': 'button', 'class': 'btn cbi-button-positive abc-act-btn', 'click': () => toggleDev(c.mac, 'whitelist', 'add', _('Allowed %s on Whitelist.').format(c.hostname)) }, [ ic('check'), _('Allow') ]))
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
				]) : E('div', { 'class': 'abc-empty' }, [ ic('monitor-smartphone'), E('strong', {}, [ q ? _('No matching devices') : _('No connected devices yet') ]), E('small', {}, [ q ? _('Try a different search term.') : _('Phones and computers appear here once they connect.') ]) ])
			]),
			E('div', { 'class': 'abc-card' }, [
				E('div', { 'class': 'abc-card-h abc-dev-h' }, [
					E('div', { 'class': 'abc-seg' }, [
						E('button', { 'type': 'button', 'class': this.listTab == 'blacklist' ? 'active bl' : '', 'click': () => { this.listTab = 'blacklist'; this.drawDevices(); } }, [ _('Blacklisted Devices (%d)').format(bl.length) ]),
						E('button', { 'type': 'button', 'class': this.listTab == 'whitelist' ? 'active wl' : '', 'click': () => { this.listTab = 'whitelist'; this.drawDevices(); } }, [ _('Whitelisted Devices (%d)').format(wl.length) ])
					]),
					E('div', { 'class': 'abc-man-add' }, [ manMac, addManBtn ])
				]),
				activeList.length ? E('div', { 'class': 'abc-chip-grid' }, activeList.map((m) => E('div', { 'class': `abc-mac-chip ${this.listTab == 'whitelist' ? 'wl' : 'bl'}` }, [
					ic(this.listTab == 'whitelist' ? 'circle-check' : 'ban'),
					E('div', {}, [
						E('strong', {}, [ nameByMac[m] || m ]),
						nameByMac[m] ? E('small', {}, [ m ]) : ''
					]),
					E('button', { 'type': 'button', 'class': 'abc-chip-x', 'title': _('Remove'), 'click': () => toggleDev(m, this.listTab, 'remove', _('Removed %s.').format(m)) }, [ ic('x') ])
				]))) : E('p', { 'class': 'u-muted', 'style': 'margin:4px 0 0;font-size:13px' }, [
					this.listTab == 'whitelist'
						? _('No whitelisted devices yet. Click "Allow All Connected" above or enter a MAC address.')
						: _('No blacklisted devices. Click "Block" on any device above or enter a MAC address.')
				])
			])
		]);
		if (q) { search.focus(); search.setSelectionRange(q.length, q.length); }
	},

	drawAccount() {
		const p1 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
		const p2 = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'autocomplete': 'new-password' });
		const strBar = E('i');
		const strTxt = E('span');
		p1.addEventListener('input', () => {
			const s = pwStrength(p1.value);
			strBar.style.width = `${s.pct}%`;
			strBar.className = `is-${s.cls}`;
			strTxt.textContent = p1.value ? s.label : '';
		});
		const btn = E('button', { 'type': 'button', 'class': 'btn cbi-button-positive', 'click': () => {
			if (p1.value.length < 6) return this.toast(_('Password must be at least 6 characters.'), false);
			if (p1.value !== p2.value) return this.toast(_('Passwords do not match.'), false);
			btn.disabled = true;
			callSetPw(p1.value).then((r) => {
				btn.disabled = false;
				if (!r?.ok) return this.toast(r?.error || _('Could not update password.'), false);
				p1.value = ''; p2.value = ''; strBar.style.width = '0%'; strTxt.textContent = '';
				this.toast(_('Admin password updated successfully.'), true);
			}).catch((e) => { btn.disabled = false; this.toast(e.message, false); });
		} }, [ ic('key-round'), _('Update Password') ]);

		dom.content(this.body, [
			E('div', { 'class': 'abc-grid2' }, [
				E('div', { 'class': 'abc-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('key-round'), E('strong', {}, [ _('Change Login Password') ]) ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Account') ]), E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': 'admin', 'disabled': '' }) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('New Password') ]), p1, E('div', { 'class': 'abc-pw-str' }, [ E('div', { 'class': 'abc-pw-track' }, [ strBar ]), strTxt ]) ]),
					E('div', { 'class': 'abc-field' }, [ E('label', {}, [ _('Confirm New Password') ]), p2 ]),
					E('div', { 'class': 'abc-actions' }, [ btn ])
				]),
				E('div', { 'class': 'abc-card abc-info-card' }, [
					E('div', { 'class': 'abc-card-h' }, [ E('div', { 'class': 'abc-card-t' }, [ ic('shield'), E('strong', {}, [ _('Managed by ABSNet') ]) ]) ]),
					E('p', { 'class': 'abc-info-p' }, [ _('With this customer login you can configure PON fibre Internet, LAN & DHCP, Wi-Fi names and passwords, port forwarding, and connected device access control (Block/Unblock, Blacklist/Whitelist).') ]),
					E('p', { 'class': 'abc-info-p' }, [ _('Core ISP settings (Ethernet WAN, TR-069, SSH, firewall policies, and firmware) remain locked under the ABSNet technician account so your connection stays stable.') ])
				])
			])
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
