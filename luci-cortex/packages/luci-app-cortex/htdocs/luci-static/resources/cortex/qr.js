'use strict';
'require baseclass';

/*
 * Self-contained ISO/IEC 18004 QR Code SVG generator (byte mode, EC level L,
 * versions 1..6, up to 134 UTF-8 bytes — fits every WPA2/WPA3 Wi-Fi payload).
 * Zero external dependencies, zero router RAM/flash overhead.
 * Licensed to the public under the Apache License 2.0.
 */

// [version, size, totalDataCodewords, ecCodewordsPerBlock, numBlocks, alignmentCenters]
const VERS = [
	null,
	[ 1, 21, 19,  7, 1, [] ],
	[ 2, 25, 34, 10, 1, [ 6, 18 ] ],
	[ 3, 29, 55, 15, 1, [ 6, 22 ] ],
	[ 4, 33, 80, 20, 1, [ 6, 26 ] ],
	[ 5, 37, 108, 26, 1, [ 6, 30 ] ],
	[ 6, 41, 136, 18, 2, [ 6, 34 ] ]
];

// GF(256) log / antilog tables with primitive polynomial 0x11d
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function() {
	let x = 1;
	for (let i = 0; i < 255; i++) {
		EXP[i] = x;
		LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
	return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(deg) {
	let poly = [ 1 ];
	for (let i = 0; i < deg; i++) {
		const next = new Array(poly.length + 1).fill(0);
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j];
			next[j + 1] ^= gfMul(poly[j], EXP[i]);
		}
		poly = next;
	}
	return poly;
}

function rsEncode(data, ecLen) {
	const gen = rsGenerator(ecLen);
	const msg = new Uint8Array(data.length + ecLen);
	msg.set(data, 0);
	for (let i = 0; i < data.length; i++) {
		const coef = msg[i];
		if (coef !== 0) {
			for (let j = 0; j < gen.length; j++)
				msg[i + j] ^= gfMul(gen[j], coef);
		}
	}
	return Array.from(msg.slice(data.length));
}

function utf8Bytes(str) {
	const out = [];
	const s = String(str || '');
	for (let i = 0; i < s.length; i++) {
		let c = s.charCodeAt(i);
		if (c < 0x80) out.push(c);
		else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
		else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
			const c2 = s.charCodeAt(++i);
			c = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
			out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
		} else {
			out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
		}
	}
	return out;
}

function encodeData(bytes, vinfo) {
	const totalData = vinfo[2];
	const bits = [];
	const pushBits = (val, len) => {
		for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
	};
	pushBits(0b0100, 4); // byte mode
	pushBits(bytes.length, 8); // char count (8 bits for versions 1..9)
	for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

	const maxBits = totalData * 8;
	const term = Math.min(4, maxBits - bits.length);
	pushBits(0, term);
	while (bits.length % 8 !== 0) bits.push(0);

	const cw = [];
	for (let i = 0; i < bits.length; i += 8) {
		let b = 0;
		for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
		cw.push(b);
	}
	let pad = 0xec;
	while (cw.length < totalData) {
		cw.push(pad);
		pad = (pad === 0xec) ? 0x11 : 0xec;
	}
	return cw;
}

function buildCodewords(bytes, vinfo) {
	const ecLen = vinfo[3];
	const nBlocks = vinfo[4];
	const dataCw = encodeData(bytes, vinfo);
	const blockSize = dataCw.length / nBlocks;
	const dataBlocks = [], ecBlocks = [];
	for (let i = 0; i < nBlocks; i++) {
		const blk = dataCw.slice(i * blockSize, (i + 1) * blockSize);
		dataBlocks.push(blk);
		ecBlocks.push(rsEncode(blk, ecLen));
	}
	const out = [];
	for (let j = 0; j < blockSize; j++)
		for (let i = 0; i < nBlocks; i++) out.push(dataBlocks[i][j]);
	for (let j = 0; j < ecLen; j++)
		for (let i = 0; i < nBlocks; i++) out.push(ecBlocks[i][j]);
	return out;
}

function formatBits(mask) {
	// EC level L = 01 (binary) -> 5 data bits: (01 << 3) | mask
	const data = (0b01 << 3) | mask;
	let rem = data << 10;
	for (let i = 14; i >= 10; i--) {
		if ((rem >> i) & 1) rem ^= (0x537 << (i - 10));
	}
	return ((data << 10) | rem) ^ 0x5412;
}

function makeMatrix(text) {
	const bytes = utf8Bytes(text);
	let vinfo = null;
	for (let v = 1; v < VERS.length; v++) {
		if (bytes.length + 2 <= VERS[v][2]) { vinfo = VERS[v]; break; }
	}
	if (!vinfo) return null;

	const N = vinfo[1];
	const aligns = vinfo[5];
	const mod = Array.from({ length: N }, () => new Int8Array(N).fill(-1));
	const func = Array.from({ length: N }, () => new Uint8Array(N));

	const setF = (r, c, v) => {
		if (r >= 0 && r < N && c >= 0 && c < N) { mod[r][c] = v ? 1 : 0; func[r][c] = 1; }
	};
	const finder = (r0, c0) => {
		for (let r = -1; r <= 7; r++) {
			for (let c = -1; c <= 7; c++) {
				const onEdge = (r === -1 || r === 7 || c === -1 || c === 7);
				const outer = (r === 0 || r === 6 || c === 0 || c === 6);
				const inner = (r >= 2 && r <= 4 && c >= 2 && c <= 4);
				setF(r0 + r, c0 + c, !onEdge && (outer || inner));
			}
		}
	};
	finder(0, 0);
	finder(0, N - 7);
	finder(N - 7, 0);

	// Timing patterns
	for (let i = 8; i < N - 8; i++) {
		setF(6, i, i % 2 === 0);
		setF(i, 6, i % 2 === 0);
	}
	// Alignment patterns
	for (const ar of aligns) {
		for (const ac of aligns) {
			if ((ar < 9 && ac < 9) || (ar < 9 && ac > N - 10) || (ar > N - 10 && ac < 9)) continue;
			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++)
					setF(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
			}
		}
	}
	// Dark module
	setF(N - 8, 8, true);

	// Reserve format info areas
	for (let i = 0; i < 9; i++) {
		if (!func[8][i]) setF(8, i, false);
		if (!func[i][8]) setF(i, 8, false);
	}
	for (let i = 0; i < 8; i++) {
		if (!func[8][N - 1 - i]) setF(8, N - 1 - i, false);
		if (!func[N - 1 - i][8]) setF(N - 1 - i, 8, false);
	}

	// Place data + EC bits
	const cw = buildCodewords(bytes, vinfo);
	let bi = 0, up = true;
	for (let col = N - 1; col > 0; col -= 2) {
		if (col === 6) col--;
		for (let i = 0; i < N; i++) {
			const r = up ? (N - 1 - i) : i;
			for (let j = 0; j < 2; j++) {
				const c = col - j;
				if (func[r][c]) continue;
				const bit = bi < cw.length * 8 ? ((cw[bi >> 3] >> (7 - (bi & 7))) & 1) : 0;
				mod[r][c] = bit;
				bi++;
			}
		}
		up = !up;
	}

	// Pick best mask (0..7) using penalty score
	const maskFn = [
		(r, c) => (r + c) % 2 === 0,
		(r) => r % 2 === 0,
		(r, c) => c % 3 === 0,
		(r, c) => (r + c) % 3 === 0,
		(r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
		(r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
		(r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
		(r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
	];
	const applyFormat = (g, m) => {
		const fb = formatBits(m);
		for (let i = 0; i <= 5; i++) g[8][i] = (fb >> i) & 1;
		g[8][7] = (fb >> 6) & 1;
		g[8][8] = (fb >> 7) & 1;
		g[7][8] = (fb >> 8) & 1;
		for (let i = 9; i < 15; i++) g[14 - i][8] = (fb >> i) & 1;
		for (let i = 0; i < 7; i++) g[N - 1 - i][8] = (fb >> i) & 1;
		for (let i = 7; i < 15; i++) g[8][N - 15 + i] = (fb >> i) & 1;
		g[N - 8][8] = 1;
	};
	const score = (g) => {
		let p = 0;
		for (let r = 0; r < N; r++) {
			let run = 1;
			for (let c = 1; c < N; c++) {
				if (g[r][c] === g[r][c - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; }
				else run = 1;
			}
		}
		for (let c = 0; c < N; c++) {
			let run = 1;
			for (let r = 1; r < N; r++) {
				if (g[r][c] === g[r - 1][c]) { run++; if (run === 5) p += 3; else if (run > 5) p++; }
				else run = 1;
			}
		}
		for (let r = 0; r < N - 1; r++) {
			for (let c = 0; c < N - 1; c++) {
				const v = g[r][c];
				if (g[r][c + 1] === v && g[r + 1][c] === v && g[r + 1][c + 1] === v) p += 3;
			}
		}
		return p;
	};

	let best = null, bestScore = 1e9;
	for (let m = 0; m < 8; m++) {
		const g = mod.map((row) => Int8Array.from(row));
		for (let r = 0; r < N; r++)
			for (let c = 0; c < N; c++)
				if (!func[r][c] && maskFn[m](r, c)) g[r][c] ^= 1;
		applyFormat(g, m);
		const sc = score(g);
		if (sc < bestScore) { bestScore = sc; best = g; }
	}
	return best;
}

function escWifi(s) {
	return String(s || '').replace(/([\\;,:"])/g, '\\$1');
}

return baseclass.extend({
	wifiPayload(ssid, password, hidden, encryption) {
		const t = (encryption == 'none' || !password) ? 'nopass' : 'WPA';
		return `WIFI:T:${t};S:${escWifi(ssid)};${t === 'WPA' ? `P:${escWifi(password)};` : ''}${hidden ? 'H:true;' : ''};`;
	},

	svg(text, px) {
		const m = makeMatrix(text);
		if (!m) return document.createTextNode('');
		const N = m.length;
		const pad = 4;
		const sz = N + pad * 2;
		const size = px || 196;
		const ns = 'http://www.w3.org/2000/svg';
		const el = document.createElementNS(ns, 'svg');
		el.setAttribute('viewBox', `0 0 ${sz} ${sz}`);
		el.setAttribute('width', String(size));
		el.setAttribute('height', String(size));
		el.setAttribute('shape-rendering', 'crispEdges');
		el.setAttribute('role', 'img');
		el.setAttribute('aria-label', 'QR Code');
		el.setAttribute('style', 'background:#fff;border-radius:10px;border:1px solid rgba(15,23,42,.1)');
		const bg = document.createElementNS(ns, 'rect');
		bg.setAttribute('width', String(sz));
		bg.setAttribute('height', String(sz));
		bg.setAttribute('fill', '#fff');
		el.appendChild(bg);
		let d = '';
		for (let r = 0; r < N; r++) {
			for (let c = 0; c < N; c++) {
				if (m[r][c] === 1) d += `M${c + pad},${r + pad}h1v1h-1z`;
			}
		}
		const path = document.createElementNS(ns, 'path');
		path.setAttribute('d', d);
		path.setAttribute('fill', '#0b172a');
		el.appendChild(path);
		return el;
	},

	_makeMatrix: makeMatrix
});
