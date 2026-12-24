// rpcd ucode plugin: object "absnet.root"
// ISP super-admin (root) backend for the clean ABSNet Root Console.
// ZERO calls back into rpcd-hosted ubus objects (no session/iwinfo/slot deadlock!).
// Not granted to absnet-customer ("admin").
'use strict';

import { readfile, popen } from 'fs';
import { connect } from 'ubus';
import { cursor } from 'uci';

const ALLOWED_ENC = [ 'psk2', 'sae-mixed', 'sae' ];
const ALLOWED_PROTO = [ 'tcp', 'udp', 'tcp udp' ];
const ALLOWED_HT2 = [ 'HT20', 'HT40' ];
const ALLOWED_HT5 = [ 'HT20', 'HT40', 'VHT20', 'VHT40', 'VHT80' ];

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

function read_pon_o5() {
	const raw = readfile('/sys/devices/platform/1fb64000.gpon-rxmon/status') ?? '';
	const m = match(raw, /(^|\n)state=([^\n]+)/);
	const st = m ? trim(m[2]) : 'O1';
	return { state: st, o5: (st == 'O5') };
}

function read_ifaces_live() {
	const live = {};
	const pon = read_pon_o5();
	let wan_up = false, wan_ip = null, wan_proto = '', wan_iface = '', wan_gw = '', wan_dns = [];
	const ub = connect();
	if (ub) {
		// network.interface is hosted by netifd (separate daemon from rpcd)
		const dump = ub.call('network.interface', 'dump') ?? {};
		for (let i in (dump.interface ?? [])) {
			const a4 = i['ipv4-address'] ?? [];
			const routes = i.route ?? [];
			let gw = '';
			for (let r in routes) {
				if (r.target == '0.0.0.0' && r.nexthop) { gw = r.nexthop; break; }
			}
			const is_pon = (i.interface == 'wan');
			const lan1_carrier = (i.interface == 'wan2') ? (trim(readfile('/sys/class/net/lan1/carrier') ?? '0') == '1') : true;
			const real_up = !!i.up && length(a4) > 0 && (is_pon ? pon.o5 : lan1_carrier);
			live[i.interface] = {
				up: real_up,
				proto: i.proto ?? '',
				ip: length(a4) > 0 ? a4[0].address : null,
				gw,
				dns: i['dns-server'] ?? [],
				uptime: real_up ? (i.uptime ?? 0) : 0,
				onu_state: is_pon ? pon.state : null
			};
			if (i.interface != 'loopback' && i.interface != 'lan' && real_up && !wan_up) {
				wan_up = true;
				wan_ip = a4[0].address;
				wan_proto = i.proto ?? '';
				wan_iface = i.interface ?? '';
				wan_gw = gw;
				wan_dns = i['dns-server'] ?? [];
			}
		}
		ub.disconnect();
	}
	return { live, wan_up, wan_ip, wan_proto, wan_iface, wan_gw, wan_dns };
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

function read_wan_cfg(u, iface, def_port) {
	const s = u.get_all('network', iface) ?? {};
	const dev = `${s.device ?? def_port}`;
	let port = def_port, vlan = '';
	const dm = match(dev, /^(pon0|lan[1-4])(\.([0-9]+))?$/);
	if (dm) { port = dm[1]; vlan = dm[3] ?? ''; }
	const dns_list = as_list(s.dns);
	let mode = `${s.proto ?? (iface == 'wan' ? 'none' : 'dhcp')}`;
	if (mode != 'pppoe' && mode != 'dhcp' && mode != 'static' && mode != 'none')
		mode = 'dhcp';
	return {
		configured: !!(s && s.proto),
		iface,
		port,
		vlan,
		mode,
		username: `${s.username ?? ''}`,
		password: `${s.password ?? ''}`,
		service: `${s.service ?? ''}`,
		ipaddr: `${s.ipaddr ?? ''}`,
		netmask: `${s.netmask ?? '255.255.255.0'}`,
		gateway: `${s.gateway ?? ''}`,
		dns1: dns_list[0] ?? '',
		dns2: dns_list[1] ?? ''
	};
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

			const hostname = us.get('system', '@system[0]', 'hostname') ?? 'ABSNet-G2425G';
			const model = trim(readfile('/tmp/sysinfo/model') ?? 'Nokia G-2425G');
			const wan_info = read_ifaces_live();
			const mem = read_mem();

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

			const wifi = [];
			uw.foreach('wireless', 'wifi-iface', (s) => {
				if (s.mode != 'ap') return;
				const rdev = uw.get_all('wireless', s.device) ?? {};
				const band = band_of_radio(uw, s.device);
				const is5 = match(band, /5/) != null;
				push(wifi, {
					sid: s['.name'],
					device: s.device ?? '',
					band,
					is5,
					ssid: `${s.ssid ?? ''}`,
					key: `${s.key ?? ''}`,
					encryption: `${s.encryption ?? 'sae-mixed'}`,
					hidden: s.hidden == '1',
					enabled: (s.disabled != '1' && rdev.disabled != '1'),
					channel: `${rdev.channel ?? 'auto'}`,
					htmode: `${rdev.htmode ?? (is5 ? 'VHT80' : 'HT20')}`,
					country: `${rdev.country ?? 'IN'}`
				});
			});

			const rules = [];
			uf.foreach('firewall', 'redirect', (s) => {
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

			const leases = read_leases();
			const wmacs = read_wifi_macs();
			const acc = read_access();
			const bset = {}, wset = {};
			for (let m in acc.blacklist) bset[m] = true;
			for (let m in acc.whitelist) wset[m] = true;
			const clients = [];
			for (let l in leases) {
				const wm = wmacs[l.mac];
				const mu = uc(l.mac);
				const blocked = (acc.mode == 'whitelist') ? !wset[mu] : !!bset[mu];
				push(clients, {
					hostname: l.hostname || l.ip,
					ip: l.ip,
					mac: mu,
					type: wm ? 'wifi' : 'wired',
					signal: wm ? wm.signal : null,
					blacklisted: !!bset[mu],
					whitelisted: !!wset[mu],
					blocked
				});
			}

			const wan_cfg = read_wan_cfg(un, 'wan', 'pon0');
			const wan2_cfg = read_wan_cfg(un, 'wan2', 'lan1');
			const lan_cfg = get_lan_cfg(un, ud);

			const db = udb.get_all('dropbear', 'main') ?? {};
			const cw_main = ucw.get_all('g2425g-cwmp', 'main') ?? {};
			const cw_acs = ucw.get_all('g2425g-cwmp', 'acs') ?? {};
			const cw_cr = ucw.get_all('g2425g-cwmp', 'connreq') ?? {};

			return {
				ok: true,
				system: {
					hostname,
					model,
					kernel: read_kernel(),
					uptime: read_uptime(),
					load: read_load(),
					mem_pct: mem.pct,
					mem_used_mb: mem.used_mb,
					mem_total_mb: mem.total_mb,
					overlay: read_overlay_df()
				},
				wan_status: {
					up: wan_info.wan_up,
					ip: wan_info.wan_ip,
					gw: wan_info.wan_gw,
					dns: wan_info.wan_dns,
					proto: wan_info.wan_proto,
					iface: wan_info.wan_iface,
					pon: wan_info.live['wan'] ?? { up: false, ip: null },
					eth: wan_info.live['wan2'] ?? { up: false, ip: null }
				},
				internet: {
					wan: wan_cfg,
					wan2: wan2_cfg
				},
				lan: lan_cfg,
				ports,
				wifi,
				portfwds: rules,
				access: acc,
				clients,
				tr069: {
					mode: `${cw_main.mode ?? 'provision'}`,
					url: `${cw_acs.url ?? ''}`,
					username: `${cw_acs.username ?? ''}`,
					periodic_enable: cw_acs.periodic_enable != '0',
					periodic_interval: `${cw_acs.periodic_interval ?? '3600'}`,
					verify_tls: cw_acs.verify_tls != '0',
					cr_user: `${cw_cr.username ?? ''}`,
					cr_port: `${cw_cr.port ?? '7547'}`
				},
				services: {
					ssh_enabled: db.enable != '0',
					ssh_port: `${db.Port ?? '22'}`
				}
			};
		}
	},

	set_internet: {
		args: {
			port: 'string',
			vlan: 'string',
			mode: 'string',
			username: 'string',
			password: 'string',
			service: 'string',
			ipaddr: 'string',
			netmask: 'string',
			gateway: 'string',
			dns1: 'string',
			dns2: 'string'
		},
		call: function(req) {
			const a = req.args ?? {};
			const port = trim(`${a.port ?? 'pon0'}`);
			if (index([ 'pon0', 'lan1' ], port) < 0)
				return { ok: false, error: 'Supported WAN ports: Fibre (pon0) or Ethernet WAN (lan1).' };

			const vlan_raw = trim(`${a.vlan ?? ''}`);
			let vlan = '';
			if (length(vlan_raw)) {
				if (!match(vlan_raw, /^[0-9]{1,4}$/) || +vlan_raw < 1 || +vlan_raw > 4094)
					return { ok: false, error: 'VLAN ID must be between 1 and 4094 (or leave blank).' };
				vlan = `${+vlan_raw}`;
			}

			const mode = lc(trim(`${a.mode ?? 'dhcp'}`));
			if (index([ 'pppoe', 'dhcp', 'static', 'none' ], mode) < 0)
				return { ok: false, error: 'Invalid connection mode.' };

			const username = trim(`${a.username ?? ''}`);
			const password = `${a.password ?? ''}`;
			const service = trim(`${a.service ?? ''}`);
			const ipaddr = trim(`${a.ipaddr ?? ''}`);
			const netmask = trim(`${a.netmask ?? '255.255.255.0'}`);
			const gateway = trim(`${a.gateway ?? ''}`);
			const dns1 = trim(`${a.dns1 ?? ''}`);
			const dns2 = trim(`${a.dns2 ?? ''}`);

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
				if (length(dns1) && !valid_ipv4(dns1)) return { ok: false, error: 'Primary DNS must be a valid IPv4 address.' };
				if (length(dns2) && !valid_ipv4(dns2)) return { ok: false, error: 'Secondary DNS must be a valid IPv4 address.' };
			}

			const iface = (port == 'lan1') ? 'wan2' : 'wan';
			const device = length(vlan) ? `${port}.${vlan}` : port;

			const u = cursor();
			u.load('network');
			if (!u.get('network', iface))
				u.set('network', iface, 'interface');

			if (port == 'lan1') {
				u.foreach('network', 'device', (d) => {
					if (d.name == 'br-lan') {
						const cur_p = as_list(d.ports);
						const filtered = filter(cur_p, (p) => p != 'lan1');
						if (length(filtered) != length(cur_p))
							u.set('network', d['.name'], 'ports', filtered);
					}
				});
			}

			for (let k in [ 'username', 'password', 'service', 'ipaddr', 'netmask', 'gateway', 'dns', 'peerdns' ])
				u.delete('network', iface, k);

			u.set('network', iface, 'device', device);
			u.set('network', iface, 'proto', mode);

			if (mode == 'pppoe') {
				u.set('network', iface, 'username', username);
				u.set('network', iface, 'password', password);
				if (length(service)) u.set('network', iface, 'service', service);
				u.set('network', iface, 'peerdns', '1');
			} else if (mode == 'dhcp') {
				u.set('network', iface, 'peerdns', '1');
			} else if (mode == 'static') {
				u.set('network', iface, 'ipaddr', ipaddr);
				u.set('network', iface, 'netmask', netmask);
				u.set('network', iface, 'gateway', gateway);
				const dl = [];
				if (length(dns1)) push(dl, dns1);
				if (length(dns2)) push(dl, dns2);
				if (!length(dl)) { push(dl, '8.8.8.8'); push(dl, '1.1.1.1'); }
				u.set('network', iface, 'dns', dl);
			}
			u.commit('network');

			const fw = cursor();
			fw.load('firewall');
			let fw_changed = false;
			fw.foreach('firewall', 'zone', (z) => {
				if (z.name == 'wan') {
					const nets = as_list(z.network);
					if (index(nets, iface) < 0) {
						push(nets, iface);
						fw.set('firewall', z['.name'], 'network', nets);
						fw_changed = true;
					}
				}
			});
			if (fw_changed) fw.commit('firewall');

			const cmd = fw_changed
				? `/etc/init.d/firewall reload >/dev/null 2>&1; /sbin/ifup ${iface} >/dev/null 2>&1 &`
				: `/sbin/ifup ${iface} >/dev/null 2>&1 &`;
			const ph = popen(cmd, 'r');
			if (ph) ph.close();

			return { ok: true, iface, port, device, mode };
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
			channel: 'string',
			htmode: 'string'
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

			const ssid = trim(`${a.ssid ?? ''}`);
			if (length(ssid) < 1 || length(ssid) > 32 || has_ctrl(ssid))
				return { ok: false, error: 'Wi-Fi name (SSID) must be 1 to 32 printable characters.' };

			const enc = `${a.encryption ?? 'sae-mixed'}`;
			if (index(ALLOWED_ENC, enc) < 0)
				return { ok: false, error: 'Supported security modes: WPA2, WPA2/WPA3 Mixed, or WPA3.' };

			const key = `${a.key ?? ''}`;
			if (length(key) < 8 || length(key) > 63 || has_ctrl(key))
				return { ok: false, error: 'Wi-Fi password must be 8 to 63 printable characters.' };

			u.set('wireless', sid, 'ssid', ssid);
			u.set('wireless', sid, 'encryption', enc);
			u.set('wireless', sid, 'key', key);
			if (a.hidden) u.set('wireless', sid, 'hidden', '1');
			else u.delete('wireless', sid, 'hidden');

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
					if (ch == 'auto' || match(ch, /^[0-9]{1,3}$/))
						u.set('wireless', s.device, 'channel', ch);
				}
				const ht = trim(`${a.htmode ?? ''}`);
				if (length(ht) && index(is5 ? ALLOWED_HT5 : ALLOWED_HT2, ht) >= 0)
					u.set('wireless', s.device, 'htmode', ht);
			}

			u.commit('wireless');
			const ph = popen('/sbin/wifi reload >/dev/null 2>&1 &', 'r');
			if (ph) ph.close();

			return { ok: true, sid, ssid };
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
			if (!s || s['.type'] != 'redirect' || s.src != 'wan')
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
			const leases = read_leases();
			const wl = acc.whitelist;
			const seen = {};
			for (let m in wl) seen[m] = true;
			let added = 0;
			for (let l in leases) {
				const nm = norm_mac(l.mac);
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

	set_service: {
		args: { ssh_enabled: true, ssh_port: 'string' },
		call: function(req) {
			const a = req.args ?? {};
			const p = valid_port(a.ssh_port ?? '22');
			if (!p) return { ok: false, error: 'SSH port must be between 1 and 65535.' };
			const u = cursor(); u.load('dropbear');
			u.set('dropbear', 'main', 'enable', a.ssh_enabled === false ? '0' : '1');
			u.set('dropbear', 'main', 'Port', `${p}`);
			u.commit('dropbear');
			const ph = popen('/etc/init.d/dropbear restart >/dev/null 2>&1 &', 'r');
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
			let ips = [];
			let auth_url = '';
			let hostname = '';
			let peer_count = 0;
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
			if (!length(auth_url)) {
				const log_txt = readfile('/tmp/absnet-ts.log') ?? '';
				const m = match(log_txt, /(https:\/\/login\.tailscale\.com\/[^ \t\r\n]+)/);
				if (m) auth_url = m[1];
			}
			return {
				ok: true,
				installed: true,
				running,
				backend_state,
				ips,
				auth_url,
				hostname,
				peer_count,
				version
			};
		}
	},

	tailscale_toggle: {
		args: { enable: true },
		call: function(req) {
			const installed = (popen('test -x /usr/sbin/tailscaled', 'r').close() == 0);
			if (!installed)
				return { ok: false, error: 'Tailscale is not installed in this firmware build.' };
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
		args: {
			auth_key: 'string',
			advertise_routes: 'string',
			accept_routes: false,
			exit_node: false,
			hostname: 'string'
		},
		call: function(req) {
			const installed = (popen('test -x /usr/sbin/tailscale', 'r').close() == 0);
			if (!installed)
				return { ok: false, error: 'Tailscale is not installed in this firmware build.' };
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

			const args_cmd = [ '/usr/sbin/tailscale', 'up', '--timeout=15s' ];
			if (length(auth_key)) push(args_cmd, `--auth-key=${sh_quote(auth_key)}`);
			if (length(routes)) push(args_cmd, `--advertise-routes=${sh_quote(replace(routes, / /g, ''))}`);
			if (a.accept_routes) push(args_cmd, '--accept-routes');
			if (a.exit_node) push(args_cmd, '--advertise-exit-node');
			if (length(host)) push(args_cmd, `--hostname=${sh_quote(host)}`);

			const cmd = `/etc/init.d/tailscale enable >/dev/null 2>&1; /etc/init.d/tailscale start >/dev/null 2>&1; sleep 1; (${join(' ', args_cmd)}) >/tmp/absnet-ts.log 2>&1 &`;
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
	}
};

return { 'absnet.root': methods };
