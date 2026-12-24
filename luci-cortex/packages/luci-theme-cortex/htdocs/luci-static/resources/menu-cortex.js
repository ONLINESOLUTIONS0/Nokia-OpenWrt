'use strict';
'require baseclass';
'require ui';
'require rpc';
'require poll';

/*
 * ABSNet modern router navigation (derived from Cortex theme navigation).
 * Defaults to a clean labeled Simple sidebar with all standard router options,
 * plus an instant Simple/Advanced toggle revealing every advanced system page.
 * Licensed to the public under the Apache License 2.0.
 */

/* Simple mode sidebar: clean, modern consumer-router sections covering every
   everyday option without overwhelming clutter. */
const SIMPLE_NAV = [
	{ section: null, items: [
		[ 'dashboard', 'gauge', _('Overview') ],
		[ 'settings/internet', 'globe', _('Internet') ],
		[ 'settings/wifi', 'wifi', _('Wi-Fi') ],
		[ 'settings/networks', 'network', _('LAN & DHCP') ],
		[ 'clients', 'monitor-smartphone', _('Devices') ],
		[ 'ports', 'ethernet-port', _('Ports') ]
	] },
	{ section: _('Security & Services'), items: [
		[ 'settings/policy/table', 'shield', _('Firewall & NAT') ],
		[ 'settings/vpn', 'lock', _('VPN') ],
		[ 'settings/hardware/phone', 'phone', _('Phone (VoIP)') ]
	] },
	{ section: _('Management'), items: [
		[ 'settings/management', 'server-cog', _('System') ],
		[ 'settings/updates', 'hard-drive-download', _('Firmware') ],
		[ 'status/logs/events', 'scroll-text', _('Logs') ]
	] }
];

/* Full Advanced mode rail order */
const RAIL = [
	[ 'dashboard', 'gauge', _('Overview'), 0 ],
	[ 'topology', 'waypoints', _('Topology'), 0 ],
	[ 'devices', 'router', _('Hardware'), 0 ],
	[ 'clients', 'monitor-smartphone', _('Devices'), 0 ],
	[ 'ports', 'ethernet-port', _('Ports'), 0 ],
	[ 'airview', 'radio-tower', _('Channel View'), 0 ],
	[ 'insights', 'chart-column', _('Insights'), 0 ],
	[ 'admins', 'users-round', _('Account'), 0 ],
	[ 'settings', 'settings', _('Settings'), 1 ],
	[ 'status/logs', 'scroll-text', _('Logs'), 1 ]
];

const RAIL_ALIAS = {
	airview: [ 'status/channel_analysis', 'settings/wifi' ],
	admins: [ 'settings/management#password', 'system/admin' ]
};

const NOT_SETTINGS = { dashboard: 1, topology: 1, devices: 1, clients: 1, ports: 1, insights: 1, logout: 1, 'status/logs': 1 };

const GROUPS = [
	[ 'overview', 'layout-grid', _('Overview'), [ 'status/overview' ] ],
	[ 'wifi', 'wifi', _('Wi-Fi'), [ 'network/wireless', 'status/channel_analysis' ] ],
	[ 'networks', 'network', _('Networks'), [ 'network/network', 'network/switch-vlan', 'network/switch', 'network/dhcp', 'network/dns', 'network/routes', 'network' ] ],
	[ 'internet', 'globe', _('Internet'), [ 'network/diagnostics', 'services/ddns' ] ],
	[ 'vpn', 'lock', _('VPN'), [ 'status/wireguard', 'vpn' ] ],
	[ 'security', 'shield', _('Security'), [ 'network/firewall', 'services/adblock-fast', 'services/adblock', 'services/banip' ] ],
	[ 'traffic', 'chart-line', _('Traffic'), [ 'network/sqm', 'services/nlbw', 'status/realtime', 'statistics' ] ],
	[ 'services', 'layers', _('Services'), [ 'services' ] ],
	[ 'system', 'server-cog', _('System'), [ 'system' ] ],
	[ 'status', 'activity', _('Status'), [ 'status' ] ],
	[ 'other', 'puzzle', _('Other'), [] ]
];

const SEP_AFTER = { overview: 1, traffic: 1 };

const NATIVE_SECTION = { overview: 0, policy: 2, updates: 3, management: 3, hardware: 3 };
const NATIVE_ICON = { overview: 'binoculars', wifi: 'wifi', networks: 'network', internet: 'globe', vpn: 'monitor-check', cybersecure: 'shield',
	policy: 'list', zones: 'grid-2x2', objects: 'box', table: 'list-checks', routing: 'route',
	updates: 'hard-drive-download', management: 'server-cog', phone: 'phone' };
const MODEL = 'cortex.model';

function media() {
	return document.body.getAttribute('data-media') || '';
}

function icon(name, cls) {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	const use = document.createElementNS(ns, 'use');

	svg.setAttribute('class', cls || 'cx-icon');
	svg.setAttribute('aria-hidden', 'true');
	use.setAttribute('href', `${media()}/icons.svg?v=${L.env.resource_version}#i-${name}`);
	svg.appendChild(use);

	return svg;
}

function byId(id) {
	return document.getElementById(id);
}

const callSetupStatus = rpc.declare({ object: 'cortex.setup', method: 'status', expect: { '': {} } });
const callBoard = rpc.declare({ object: 'system', method: 'board', expect: { '': {} } });

function store(k, v) {
	try {
		if (v === undefined)
			return localStorage.getItem(k);
		localStorage.setItem(k, v);
	}
	catch (e) {}
	return null;
}

function uiMode() {
	return document.documentElement.getAttribute('data-absnet-mode') === 'advanced' ? 'advanced' : 'simple';
}

function modelName(m) {
	const w = String(m || '').trim().split(/\s+/);

	return w.length > 1 ? w.slice(1).join(' ') : w[0] || '';
}
const SETUP_SEEN = 'cortex.setup.checked';

return baseclass.extend({
	__init__() {
		this._tree = null;
		this.bindChrome();
		this.quietApply();
		ui.menu.load().then((tree) => { this._tree = tree; this.render(tree); return this.setupGate(tree); })
			.then((wizard) => (wizard || document.documentElement.getAttribute('data-absnet-role') == 'customer') ? null : L.require('cortex.update').then((u) => u.popup())).catch(() => {});
	},

	setupGate(tree) {
		const path = L.env.dispatchpath || [];
		const node = tree?.children?.admin?.children?.setup;

		if (path[0] != 'admin' || !L.env.sessionid)
			return Promise.resolve(false);
		if (path[1] == 'setup')
			return Promise.resolve(true);
		if (!node?.satisfied)
			return Promise.resolve(false);

		try {
			if (sessionStorage.getItem(`${SETUP_SEEN}.${L.env.sessionid}`))
				return Promise.resolve(false);
			sessionStorage.setItem(`${SETUP_SEEN}.${L.env.sessionid}`, '1');
		}
		catch (e) {
			return Promise.resolve(false);
		}

		return L.resolveDefault(callSetupStatus(), null).then((st) => {
			if (st?.done !== false)
				return false;

			location.href = L.url('admin/setup');
			return true;
		});
	},

	quietApply() {
		const ch = ui.changes;
		const orig = ch.displayStatus;
		const pre = (s) => s.split('%')[0].replace(/[\s…]+$/, '');
		const MAP = [
			[ pre(_('Starting configuration apply…')), 'busy', _('Applying changes…') ],
			[ pre(_('Applying configuration changes… %ds')), 'busy', _('Applying changes…') ],
			[ pre(_('Configuration changes applied.')), 'ok', _('Changes applied') ],
			[ pre(_('Reverting configuration…')), 'busy', _('Reverting changes…') ],
			[ pre(_('Changes have been reverted.')), 'ok', _('Changes reverted') ],
			[ pre(_('There are no changes to apply')), 'info', _('No changes to apply') ]
		];
		let box = null;
		const show = (kind, text) => {
			if (!box) {
				box = E('div', { 'id': 'u-toast', 'class': 'u-toast', 'role': 'status', 'aria-live': 'polite' }, [ E('span', { 'class': 'u-toast-i', 'aria-hidden': 'true' }), E('span', { 'class': 'u-toast-t' }) ]);
				document.body.appendChild(box);
				requestAnimationFrame(() => box && box.classList.add('in'));
			}
			box.dataset.kind = kind;
			if (box.lastChild.textContent != text)
				box.lastChild.textContent = text;
			try { kind == 'ok' ? sessionStorage.setItem('u-toast', text) : sessionStorage.removeItem('u-toast'); } catch (e) {}
		};
		const hide = () => {
			if (!box)
				return;
			const b = box;
			box = null;
			b.classList.remove('in');
			window.setTimeout(() => b.remove(), 250);
		};

		let carried = null;
		try { carried = sessionStorage.getItem('u-toast'); sessionStorage.removeItem('u-toast'); } catch (e) {}
		if (carried) {
			show('ok', carried);
			try { sessionStorage.removeItem('u-toast'); } catch (e) {}
			window.setTimeout(() => box?.dataset.kind == 'ok' && hide(), 2500);
		}

		ch.displayStatus = function(type, content) {
			const t = String(type || '');
			const text = (Array.isArray(content) ? '' : content?.textContent || '').trim();
			const hit = /^notice\b/.test(t) && (!content ? [ '', 'busy', _('Applying changes…') ] : MAP.find((m) => m[0] && text.indexOf(m[0]) == 0));

			if (hit) {
				if (!this.was_polling) {
					this.was_polling = poll.active();
					poll.stop();
				}
				ui.hideModal();
				show(hit[1], hit[2]);
				return;
			}

			hide();
			return orig.call(this, type, content);
		};
	},

	bindChrome() {
		const body = document.body;
		const user = byId('u-user');
		const menu = byId('u-usermenu');
		const scrim = byId('u-scrim');
		const burger = byId('u-burger');
		const uiSwitch = byId('u-uimode');
		const root = document.documentElement;

		const closeMenu = () => {
			if (!menu || menu.hidden)
				return;

			menu.hidden = true;
			user.setAttribute('aria-expanded', 'false');
		};

		const closeRail = () => {
			body.classList.remove('u-rail-open');
			burger?.setAttribute('aria-expanded', 'false');
		};

		const syncMode = () => {
			const m = root.getAttribute('data-cx-mode') || 'auto';

			menu?.querySelectorAll('[data-mode]').forEach((b) =>
				b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') == m)));
		};

		const syncUiSwitch = () => {
			const um = uiMode();

			uiSwitch?.querySelectorAll('[data-uimode]').forEach((b) =>
				b.setAttribute('aria-pressed', String(b.getAttribute('data-uimode') == um)));
		};

		window.absnetOnUiMode = () => {
			const p = L.env.dispatchpath || [];
			if (p[0] == 'admin' && (!p[1] || p[1] == 'dashboard')) {
				location.reload();
				return;
			}
			syncUiSwitch();
			closeRail();
			if (this._tree)
				this.render(this._tree);
		};

		uiSwitch?.addEventListener('click', (ev) => {
			const b = ev.target.closest('[data-uimode]');

			if (b && typeof window.absnetSetUiMode == 'function')
				window.absnetSetUiMode(b.getAttribute('data-uimode'));
		});

		burger?.addEventListener('click', (ev) => {
			ev.stopPropagation();
			const open = body.classList.toggle('u-rail-open');
			burger.setAttribute('aria-expanded', String(open));
		});

		user?.addEventListener('click', (ev) => {
			ev.stopPropagation();
			menu.hidden = !menu.hidden;
			user.setAttribute('aria-expanded', String(!menu.hidden));
			syncMode();
		});

		menu?.addEventListener('click', (ev) => {
			const b = ev.target.closest('[data-mode]');

			ev.stopPropagation();

			if (b && typeof window.cortexSetMode == 'function') {
				window.cortexSetMode(b.getAttribute('data-mode'));
				syncMode();
			}
		});

		document.addEventListener('click', closeMenu);
		scrim?.addEventListener('click', () => {
			body.classList.remove('u-side-open');
			closeRail();
		});
		document.addEventListener('keydown', (ev) => {
			if (ev.key == 'Escape') {
				closeMenu();
				body.classList.remove('u-side-open');
				closeRail();
			}
		});

		byId('u-rail')?.addEventListener('click', (ev) => {
			if (ev.target.closest('a'))
				closeRail();
		});

		syncUiSwitch();
	},

	render(tree) {
		const admin = ui.menu.getChildren(tree).filter((m) => m.name == 'admin')[0];

		if (!admin)
			return;

		const path = L.env.dispatchpath || [];
		const cats = ui.menu.getChildren(admin);
		const isCustomer = !this.hasNode(admin, 'settings') && this.hasNode(admin, 'customer');

		if (isCustomer) {
			document.documentElement.setAttribute('data-absnet-role', 'customer');
			return;
		}
		const pages = this.settingsPages(cats);
		const native = pages.filter((p) => p.cat == 'settings');
		const groups = this.groupPages(pages.filter((p) => p.cat != 'settings'));
		const first = native[0] || (groups.length ? groups[0].pages[0] : null);

		this.renderRail(cats, path, first, admin);

		if (document.body.classList.contains('u-k-set'))
			this.renderSettingsNav(groups, path, native);

		this.renderTabs(tree, path);
	},

	settingsPages(cats) {
		const out = [];

		cats.forEach((cat) => {
			if (NOT_SETTINGS[cat.name])
				return;

			const kids = ui.menu.getChildren(cat);

			if (!kids.length) {
				out.push({ key: cat.name, cat: cat.name, url: L.url('admin', cat.name), title: _(cat.title) });
				return;
			}

			kids.forEach((kid) => {
				const key = `${cat.name}/${kid.name}`;
				const sub = cat.name == 'settings' ? ui.menu.getChildren(kid).map((k) => ({
					key: `${key}/${k.name}`, name: k.name, url: L.url('admin', cat.name, kid.name, k.name), title: _(k.title) })) : [];

				if (!NOT_SETTINGS[key])
					out.push({ key: key, cat: cat.name, url: L.url('admin', cat.name, kid.name), title: _(kid.title), kids: sub.length ? sub : null });
			});
		});

		return out;
	},

	groupPages(pages) {
		const groups = GROUPS.map(([ name, ic, title, keys ]) => ({ name, icon: ic, title, keys, pages: [] }));
		const byGroup = (p) =>
			groups.filter((g) => g.keys.indexOf(p.key) >= 0)[0] ||
			groups.filter((g) => g.keys.indexOf(p.cat) >= 0)[0] ||
			groups[groups.length - 1];

		pages.forEach((p) => byGroup(p).pages.push(p));

		groups.forEach((g) => {
			const rank = (p) => { const i = g.keys.indexOf(p.key); return i < 0 ? 999 : i; };
			g.pages = g.pages.map((p, i) => [ rank(p), i, p ]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
		});

		return groups.filter((g) => g.pages.length);
	},

	hasNode(admin, key) {
		const parts = key.split('/');
		let n = admin;

		for (let i = 0; i < parts.length; i++) {
			n = n?.children?.[parts[i]];
			if (!n || n.satisfied === false)
				return false;
		}

		return true;
	},

	renderSimpleRail(admin, path, top, bot) {
		top.replaceChildren();
		bot.replaceChildren();

		const curJoined = path.slice(1).join('/');

		SIMPLE_NAV.forEach((grp) => {
			const visible = grp.items.filter(([ key ]) => this.hasNode(admin, key));

			if (!visible.length)
				return;

			if (grp.section)
				top.appendChild(E('li', { 'class': 'u-rail-sec' }, [ grp.section ]));

			visible.forEach(([ key, ic, label ]) => {
				const parts = key.split('/');
				const href = L.url.apply(L, [ 'admin' ].concat(parts));
				const active = curJoined == key || curJoined.indexOf(`${key}/`) == 0 ||
					(key == 'settings/policy/table' && (path[1] == 'settings' && path[2] == 'policy' || path[2] == 'cybersecure')) ||
					(key == 'settings/management' && path[1] == 'system');

				top.appendChild(E('li', {}, E('a', {
					'class': `u-rail-i${active ? ' active' : ''}`,
					'href': href,
					'aria-label': label,
					'aria-current': active ? 'page' : null
				}, [ icon(ic), E('span', { 'class': 'u-rail-lbl' }, [ label ]) ])));
			});
		});

		bot.appendChild(E('li', {}, E('button', {
			'type': 'button',
			'class': 'u-rail-i abs-rail-mode-btn',
			'click': () => window.absnetSetUiMode && window.absnetSetUiMode('advanced')
		}, [ icon('layers'), E('span', { 'class': 'u-rail-lbl' }, [ _('All Advanced Options') ]) ])));

		bot.appendChild(E('li', { 'class': 'abs-rail-foot' }, [
			E('strong', {}, [ 'ABSNet OS' ]),
			' · ',
			store(MODEL) || _('Smart Router')
		]));
	},

	renderRail(cats, path, firstSettings, admin) {
		const top = byId('u-railtop');
		const bot = byId('u-railbot');
		const has = {};

		if (!top || !bot)
			return;

		if (uiMode() == 'simple' && admin)
			return this.renderSimpleRail(admin, path, top, bot);

		top.replaceChildren();
		bot.replaceChildren();

		cats.forEach((c) => {
			has[c.name] = c;

			const logs = c.name == 'status' ? ui.menu.getChildren(c).filter((k) => k.name == 'logs')[0] : null;

			if (logs)
				has['status/logs'] = c.children?.logs?.children?.events ? 'status/logs/events' : 'status/logs';
		});

		const node = (key) => key.split('/').reduce((n, k) => n?.children?.[k], { children: has });

		RAIL.forEach(([ name, ic, label, group ]) => {
			let href, active;

			if (RAIL_ALIAS[name]) {
				const to = RAIL_ALIAS[name].filter((k) => node(k.split('#')[0]))[0];

				if (!to)
					return;

				const [ key, frag ] = to.split('#');

				href = L.url.apply(L, [ 'admin' ].concat(key.split('/'))) + (frag ? `#${frag}` : '');
				active = !frag && key.split('/').every((p, i) => path[i + 1] == p);
			}
			else if (name == 'settings') {
				if (!firstSettings)
					return;

				href = firstSettings.url;
				active = document.body.classList.contains('u-k-set') &&
					!(path[1] == 'status' && path[2] == 'channel_analysis') && !(path[1] == 'system' && path[2] == 'admin');
			}
			else if (!has[name]) {
				return;
			}
			else {
				const parts = name.split('/');

				href = L.url.apply(L, [ 'admin' ].concat(typeof has[name] == 'string' ? has[name].split('/') : parts));
				active = parts.every((p, i) => path[i + 1] == p);
			}

			(group ? bot : top).appendChild(E('li', {}, E('a', {
				'class': `u-rail-i${active ? ' active' : ''}`,
				'href': href,
				'data-label': label,
				'aria-label': label,
				'aria-current': active ? 'page' : null
			}, [ icon(ic) ])));
		});
	},

	renderSettingsNav(groups, path, native) {
		const list = byId('u-snav-list');
		const query = byId('u-snav-q');
		const cur = (p) => (p.key == path[1] && path.length <= 3) || p.key == `${path[1]}/${path[2]}` || p.key == path.slice(1, 4).join('/');
		let current = null;

		if (!list)
			return;

		const draw = (q) => {
			const nodes = [];

			q = (q || '').trim().toLowerCase();

			if (native.length)
				return list.replaceChildren(...this.nativeNav(groups, native, cur, q, (c) => current = current || c));

			groups.forEach((g) => {
				const hit = (p) => !q || g.title.toLowerCase().indexOf(q) >= 0 || p.title.toLowerCase().indexOf(q) >= 0;
				const shown = g.pages.filter(hit);
				const isCur = g.pages.some(cur);

				if (!shown.length)
					return;

				if (isCur && !current)
					current = { group: g, page: g.pages.filter(cur)[0] };

				const subs = (q || isCur) && g.pages.length > 1;

				nodes.push(E('li', {}, [
					E('a', {
						'class': `u-snav-i${isCur ? ' active' : ''}`,
						'href': shown[0].url
					}, [ icon(g.icon), E('span', {}, [ g.title ]) ]),
					subs ? E('ul', { 'class': 'u-snav-sub' }, shown.map((p) => E('li', {}, E('a', {
						'class': cur(p) ? 'active' : null,
						'href': p.url
					}, [ p.title ])))) : ''
				]));

				if (SEP_AFTER[g.name] && !q)
					nodes.push(E('li', { 'class': 'u-snav-sep', 'role': 'separator' }));
			});

			list.replaceChildren(...nodes);
		};

		draw('');
		if (query && !query._absBound) {
			query._absBound = true;
			query.addEventListener('input', () => draw(query.value));
		}

		const main = byId('maincontent');

		if (main && !main.querySelector('.u-setbar')) {
			const crumbs = current ? [ current.group.title ].concat(current.page && current.group.pages.length > 1 ? [ current.page.title ] : []) : [];

			main.insertBefore(E('button', {
				'type': 'button',
				'class': 'u-setbar',
				'aria-label': crumbs.length ? `${_('Settings')} › ${crumbs.join(' › ')}` : _('Settings'),
				'click': () => document.body.classList.add('u-side-open')
			}, [ icon('menu') ]), main.firstChild);
		}

		if (!list._absBound) {
			list._absBound = true;
			list.addEventListener('click', (ev) => {
				if (ev.target.closest('a'))
					document.body.classList.remove('u-side-open');
			});
		}
	},

	nativeNav(groups, native, cur, q, setCur) {
		const hit = (t) => !q || t.toLowerCase().indexOf(q) >= 0;
		const nodes = [];
		const advCur = groups.some((g) => g.pages.some(cur));
		const sections = [ [], [], [], [] ];
		const sep = () => E('li', { 'class': 'u-snav-sep', 'role': 'separator' });
		const row = (p, name, crumb) => {
			const c = cur(p);

			if (c)
				setCur({ group: crumb, page: p });

			return E('li', {}, E('a', { 'class': `u-snav-i${c ? ' active' : ''}`, 'href': p.url, 'aria-current': c ? 'page' : null },
				[ icon(NATIVE_ICON[name] || 'settings'), E('span', {}, [ p.title ]) ]));
		};

		native.forEach((p) => {
			const name = p.key.split('/')[1];

			sections[NATIVE_SECTION[name] ?? 1].push(Object.assign({ name }, p));
		});

		sections.forEach((sec, i) => {
			const items = [];

			sec.forEach((p) => {
				const kids = (p.kids || []).filter((k) => hit(k.title) || hit(p.title));

				if (p.kids && i == 3)
					return kids.forEach((k) => items.push(row(k, k.name, { title: k.title, pages: [ k ] })));

				if (!p.kids)
					return hit(p.title) ? items.push(row(p, p.name, { title: p.title, pages: [ p ] })) : null;

				if (!kids.length)
					return;

				const id = `u-snav-${p.name}`;
				let shut = !q && !p.kids.some(cur) && store(`cortex.snav.${p.name}`) == '1';
				const sub = E('ul', { 'class': 'u-snav-kids', 'id': id, 'hidden': shut ? '' : null },
					kids.map((k) => row(k, k.name, { title: p.title, pages: p.kids })));
				const btn = E('button', { 'type': 'button', 'class': 'u-snav-i u-snav-par', 'aria-expanded': String(!shut), 'aria-controls': id, 'click': () => {
					shut = !shut;
					sub.hidden = shut;
					btn.setAttribute('aria-expanded', String(!shut));
					store(`cortex.snav.${p.name}`, shut ? '1' : '');
				} }, [ icon(NATIVE_ICON[p.name] || 'list'), E('span', {}, [ p.title ]), icon('chevron-up', 'cx-icon u-snav-chev') ]);

				items.push(E('li', {}, [ btn, sub ]));
			});

			if (!items.length)
				return;

			if (nodes.length)
				nodes.push(sep());

			if (i == 3)
				nodes.push(this.modelCap());

			nodes.push(...items);
		});

		const adv = groups.map((g) => {
			const shown = g.pages.filter((p) => hit(p.title) || hit(g.title));
			const isCur = g.pages.some(cur);

			if (!shown.length)
				return '';

			if (isCur)
				setCur({ group: { title: `${_('Advanced')} › ${g.title}`, pages: g.pages }, page: g.pages.filter(cur)[0] });

			return E('li', {}, [
				E('a', { 'class': isCur ? 'cur' : null, 'href': shown[0].url }, [ g.title ]),
				(isCur || q) && g.pages.length > 1 ? E('ul', { 'class': 'u-snav-sub' }, shown.map((p) => E('li', {}, E('a', {
					'class': cur(p) ? 'active' : null, 'href': p.url }, [ p.title ])))) : ''
			]);
		}).filter(Boolean);

		if (adv.length) {
			if (nodes.length && !nodes[nodes.length - 1].classList.contains('u-snav-sep'))
				nodes.push(sep());

			nodes.push(E('li', {}, [
				E('a', { 'class': `u-snav-i${advCur ? ' active' : ''}`, 'href': groups[0].pages[0].url },
					[ icon('layers'), E('span', {}, [ _('Advanced Settings') ]) ]),
				advCur || q ? E('ul', { 'class': 'u-snav-sub u-snav-adv' }, adv) : ''
			]));
		}

		return nodes;
	},

	modelCap() {
		const cap = E('li', { 'class': 'u-snav-cap' }, [ store(MODEL) || _('Router') ]);

		this.board = this.board || L.resolveDefault(callBoard(), {});
		this.board.then((b) => {
			const m = modelName(b?.model);

			if (m) {
				cap.textContent = m;
				store(MODEL, m);
			}
		});

		return cap;
	},

	renderTabs(tree, path) {
		const container = byId('tabmenu');
		if (container) {
			container.replaceChildren();
			container.style.display = 'none';
		}

		let node = tree;

		for (let i = 0; node && i < 3; i++)
			node = node.children?.[path[i]];

		const events = path[1] == 'status' && path[2] == 'logs' && path[3] == 'events';

		if (node && path.length >= 3 && path[1] != 'settings' && !events)
			this.renderTabMenu(node, path.slice(0, 3).join('/'), 0);
	},

	renderTabMenu(node, url, level) {
		const container = byId('tabmenu');
		const children = ui.menu.getChildren(node);
		const ul = E('ul', { 'class': 'tabs' });
		let activeNode = null;

		if (!container)
			return;

		children.forEach((child) => {
			const isActive = (L.env.dispatchpath[3 + level] == child.name);

			ul.appendChild(E('li', { 'class': `tabmenu-item-${child.name}${isActive ? ' active' : ''}` }, [
				E('a', { 'href': L.url(url, child.name) }, [ _(child.title) ])
			]));

			if (isActive)
				activeNode = child;
		});

		if (!ul.children.length)
			return;

		container.appendChild(ul);
		container.style.display = '';

		if (activeNode)
			this.renderTabMenu(activeNode, `${url}/${activeNode.name}`, level + 1);
	}
});
