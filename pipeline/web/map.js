'use strict';
// Shared by the main site and the phone site: species, symbols, geometry, shade and drawing the map.
const D = window.DATA || JSON.parse(document.getElementById('data').textContent), $ = (id) => document.getElementById(id), $$ = (q) => [...document.querySelectorAll(q)];
const [LON0, LAT0] = D.origin, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110574, NS = 'http://www.w3.org/2000/svg', rad = Math.PI / 180;
const toXY = (lon, lat) => [(lon - LON0) * KX, (LAT0 - lat) * KY], toLL = (p) => [+(LON0 + p[0] / KX).toFixed(7), +(LAT0 - p[1] / KY).toFixed(7)];
const el = (tag, attrs = {}, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text) n.textContent = text; return n; };
const h = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.map(tr)); return n; };
const button = (text, fn, cls) => { const b = h('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const copy = (o) => JSON.parse(JSON.stringify(o)), clean = (v) => String(v ?? '').trim().toLowerCase(), r2 = (v) => +v.toFixed(2), m = (v) => dec(v);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (v) => '23456789abcdefghjkmnpqrstvwxyz'[v % 30]).join('');

// ---- species. People see the Latin name with the local name beside it in grey italics.
const SP = new Map(D.species.map((s) => [s.id, s])), NAMES = new Map(D.species.flatMap((s) => [s.id, s.latin, s.local, s.also].filter(Boolean).map((n) => [clean(n), s])));
const nameOf = (s) => { const f = document.createDocumentFragment(); f.append(s.latin + ' ', h('i', 'soft', s.local)); return f; };
const speciesOf = (id) => SP.get(id) || { id, latin: id, local: '', kind: 'plant', cover: 'other', color: '#9bb58a', motif: 'blade', sun: null };
const TREES = D.species.filter((s) => s.kind === 'tree'), PLANTS = D.species.filter((s) => s.kind === 'plant');
for (const b of D.beds) if (!SP.has(b.plant) && !PLANTS.some((s) => s.id === b.plant)) PLANTS.push(speciesOf(b.plant));

// ---- state
// A shape is a list of polygons, each an outer ring followed by its holes. `form` keeps rectangles, circles and rings
// adjustable. QGIS beds are never overwritten: a new plant is kept in `swaps`, a new outline in `shapes`.
const fresh = () => ({ areas: [], trees: [], buildings: [], swaps: {}, shapes: {}, example: false });
let state = fresh(), past = [], future = [], sels = [], tool = 'select', mode = 'area', angled = false, treeMode = 'one', draft = null, cursor = null, shade = 'off', snapOn = true, spacing = 4, buildHeight = 4;
let plant = PLANTS[0], tree = TREES[0], treeHeight = tree.start_height || 5, treeCrown = null;
const show = { plan: true, beds: true, areas: true, buildings: true, trees: true, pins: true }, lock = { areas: false, buildings: false, trees: false }, hidden = new Set();
const KEY = 'planner-' + D.name, LIST = { area: 'areas', building: 'buildings', tree: 'trees' };
const upgrade = (s) => { s = { ...fresh(), ...s }; for (const o of [...s.areas, ...s.buildings]) if (o.ring) { o.polys = [[o.ring]]; delete o.ring; } return s; };
let sayTimer; const say = (t, stay) => { $('msg').textContent = tr(t); clearTimeout(sayTimer); if (t && !stay) sayTimer = setTimeout(() => { $('msg').textContent = ''; }, 7000); };
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Save still works */ } };
const remember = (snapshot) => { past.push(snapshot); if (past.length > 80) past.shift(); future = []; };
function commit(fn, keepPanel) { remember(JSON.stringify(state)); fn(); store(); render(keepPanel); }
function step(from, to) { if (!from.length) return; cancel(); to.push(JSON.stringify(state)); state = JSON.parse(from.pop()); sels = sels.filter((s) => get(s)); store(); render(); }

// ---- geometry
const ringArea = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const areaOf = (polys) => polys.reduce((s, [a, ...holes]) => s + ringArea(a) - holes.reduce((t, r) => t + ringArea(r), 0), 0);
const inRing = (r, [x, y]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const inPolys = (polys, p) => polys.reduce((c, poly) => poly.reduce((k, r) => k !== inRing(r, p), c), false);
const pathOf = (polys) => polys.map((poly) => poly.map((r) => 'M' + r.map((p) => p.join(',')).join('L') + 'Z').join('')).join('');
const boxOf = (polys) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const poly of polys) for (const [x, y] of poly[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const middle = (polys) => { const b = boxOf(polys); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
const mapPts = (polys, f) => polys.map((poly) => poly.map((r) => r.map((p) => f(p).map(r2))));
const turn = ([x, y], [cx, cy], a) => { const c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
const nearestOn = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return [a[0] + t * dx, a[1] + t * dy]; };
const tidy = (out) => out.map((poly) => poly.map((r) => r.slice(0, -1).map((p) => p.map(r2))).filter((r) => r.length > 2 && ringArea(r) > .05)).filter((poly) => poly.length && ringArea(poly[0]) > .3);
const clip = (how, a, ...b) => tidy(polygonClipping[how](a, ...b));
function simplify(r, tol) { if (r.length < 3) return r; let far = 0, k = 0; const a = r[0], b = r.at(-1); for (let i = 1; i < r.length - 1; i++) { const d = dist(r[i], nearestOn(r[i], a, b)); if (d > far) { far = d; k = i; } } return far > tol ? simplify(r.slice(0, k + 1), tol).slice(0, -1).concat(simplify(r.slice(k), tol)) : [a, b]; }
const roundRing = (c, r) => Array.from({ length: 64 }, (_, i) => [c[0] + r * Math.cos(i / 32 * Math.PI), c[1] + r * Math.sin(i / 32 * Math.PI)]);
const polysOf = (f) => mapPts([f.type === 'rect' ? [[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => turn([f.c[0] + x * f.w / 2, f.c[1] + y * f.h / 2], f.c, f.a))] : f.type === 'ring' ? [roundRing(f.c, f.r), roundRing(f.c, f.q)] : [roundRing(f.c, f.r)]], (p) => p);
const setForm = (o, f) => { o.form = f; o.polys = polysOf(f); };

// ---- objects
const bedPlant = (b) => state.swaps[b.id] || b.plant, bedPolys = (b) => state.shapes[b.id]?.polys || b.polys, BED = new Map(D.beds.map((b) => [b.id, b])), bedOrder = [...D.beds].sort((a, b) => b.area - a.area);
const get = (s) => s.kind === 'point' ? s : s.kind === 'bed' ? BED.get(s.id) : state[LIST[s.kind]].find((o) => o.id === s.id);
// What can be reshaped: your own shapes, and a QGIS bed only after "Edit shape".
const editable = (s) => s.kind === 'bed' ? state.shapes[s.id] : s.kind === 'area' || s.kind === 'building' ? get(s) : null;
const shapePolys = (s) => s.kind === 'bed' ? bedPolys(get(s)) : get(s)?.polys;
const isSel = (id) => sels.some((s) => s.id === id), only = () => sels.length === 1 ? sels[0] : null;
function shift(s, dx, dy) { const o = s.kind === 'tree' ? get(s) : editable(s); if (!o) return; if (s.kind === 'tree') { o.x = r2(o.x + dx); o.y = r2(o.y + dy); } else if (o.form) setForm(o, { ...o.form, c: [o.form.c[0] + dx, o.form.c[1] + dy] }); else o.polys = mapPts(o.polys, (p) => [p[0] + dx, p[1] + dy]); }
function rotate(o, a) { if (o.form) setForm(o, { ...o.form, a: (o.form.a || 0) + a }); else { const c = middle(o.polys); o.polys = mapPts(o.polys, (p) => turn(p, c, a)); } }
function mirror(o, axis) { if (o.form) return setForm(o, { ...o.form, a: -(o.form.a || 0) }); const c = middle(o.polys); o.polys = mapPts(o.polys, (p) => axis === 'x' ? [2 * c[0] - p[0], p[1]] : [p[0], 2 * c[1] - p[1]]); }

// ---- sun: direction towards the sun (east, north) and its elevation, in Jakarta time
const MID = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
function sun(month, minutes) {
  const g = 2 * Math.PI / 365 * (MID[month] - 1 + (minutes / 60 - 7 - 12) / 24);
  const eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g);
  const ha = ((minutes + eq + 4 * LON0 - 420) / 4 - 180) * rad, la = LAT0 * rad;
  return { up: Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha), east: -Math.cos(dec) * Math.sin(ha), north: Math.cos(la) * Math.sin(dec) - Math.sin(la) * Math.cos(dec) * Math.cos(ha) };
}
const cast = (s) => [-s.east / s.up, s.north / s.up]; // how far a point 1 m up moves on the ground; map y points south
const crownOf = (t) => (t.crown || t.height * (speciesOf(t.species).crown_ratio || .6)) / 2;
function traceShadow(c, t, v) {
  const s = speciesOf(t.species), r = crownOf(t), base = t.height * (s.crown_base ?? .3), len = Math.hypot(...v), a = Math.atan2(v[1], v[0]);
  c.beginPath();
  if (s.shape === 'cone') { // base circle and tip, joined by tangents
    const d = (t.height - base) * len, x = t.x + v[0] * base, y = t.y + v[1] * base;
    if (d <= r) c.arc(x, y, r, 0, 7); else { const k = Math.acos(r / d); c.arc(x, y, r, a + k, a - k + 2 * Math.PI); c.lineTo(t.x + v[0] * t.height, t.y + v[1] * t.height); c.closePath(); }
  } else { const b = (t.height - base) / 2, mid = base + b; c.ellipse(t.x + v[0] * mid, t.y + v[1] * mid, Math.hypot(r, b * len), r, a, 0, 7); }
  c.fill();
}
function drawShadows(c, s) { // a building's shadow is its footprint swept along the ground, so courtyards stay open
  const v = cast(s), trace = (r) => { r.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.closePath(); };
  for (const t of state.trees) traceShadow(c, t, v);
  for (const b of state.buildings) { const d = [v[0] * b.height, v[1] * b.height], far = (p) => [p[0] + d[0], p[1] + d[1]];
    for (const poly of b.polys) { for (const f of [(p) => p, far]) { c.beginPath(); poly.forEach((r) => trace(r.map(f))); c.fill('evenodd'); }
      for (const r of poly) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; c.beginPath(); trace([p, q, far(q), far(p)]); c.fill(); }); } }
}
const LOW = Math.sin(5 * rad), STEP = 20, bb = D.beds.map((b) => boxOf(b.polys)), lo = (i) => bb.reduce((k, b) => Math.min(k, b[i]), Infinity), hi = (i) => bb.reduce((k, b) => Math.max(k, b[i]), -Infinity), pad = (hi(2) - lo(0)) * .06;
const BOX = [lo(0) - pad, lo(1) - pad, hi(2) - lo(0) + 2 * pad, hi(3) - lo(1) + 2 * pad], RES = Math.max(.5, Math.max(BOX[2], BOX[3]) / 700), GW = Math.ceil(BOX[2] / RES), GH = Math.ceil(BOX[3] / RES);
function gridCanvas() { const c = document.createElement('canvas'); c.width = GW; c.height = GH; const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(1 / RES, 0, 0, 1 / RES, -BOX[0] / RES, -BOX[1] / RES); return [c, x]; }
let hours = null, hoursKey = '';
function sunHours() { // hours of direct sun in every cell, for one day in the chosen month
  const month = +$('month').value, k = month + JSON.stringify([state.trees, state.buildings.map((b) => [b.polys, b.height])]); if (k === hoursKey) return hours;
  const out = new Float32Array(GW * GH), [, x] = gridCanvas();
  for (let t = 340 + STEP / 2; t < 1100; t += STEP) { const s = sun(month, t); if (s.up < LOW) continue; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, GW, GH); x.restore(); drawShadows(x, s);
    const px = x.getImageData(0, 0, GW, GH).data; for (let i = 0; i < out.length; i++) out[i] += (1 - px[i * 4 + 3] / 255) * STEP / 60; }
  hoursKey = k; return (hours = out);
}
const hoursAt = (p) => { const i = Math.floor((p[0] - BOX[0]) / RES), j = Math.floor((p[1] - BOX[1]) / RES); return i < 0 || j < 0 || i >= GW || j >= GH ? null : sunHours()[j * GW + i]; };
function hoursIn(polys) { const b = boxOf(polys); let s = 0, n = 0; for (let y = b[1] + RES / 2; y <= b[3]; y += RES) for (let x = b[0] + RES / 2; x <= b[2]; x += RES) if (inPolys(polys, [x, y])) { const v = hoursAt([x, y]); if (v !== null) { s += v; n++; } } return n ? s / n : hoursAt(polys[0][0][0]); }
const lightName = (v) => v >= 6 ? 'full sun' : v >= 3 ? 'part shade' : 'shade', fits = (s, v) => s.sun && v >= s.sun[0] - .25 && v <= s.sun[1] + .25;

// ---- plant patterns: one colour and motif per species
const MOTIF = { blade: (c) => `<path d="M3 11q1-5-1-8M6 11V2M9 11q-1-5 2-8" stroke="${c}" fill="none" stroke-width="1.3"/>`,
  pea: (c) => `<path d="M6 9q-5-1-4-5 2-2 4 1 2-3 4-1 1 4-4 5z" fill="${c}"/>`, daisy: (c) => [0, 60, 120].map((a) => `<ellipse cx="6" cy="6" rx="4.6" ry="1.4" fill="${c}" transform="rotate(${a} 6 6)"/>`).join('') + '<circle cx="6" cy="6" r="1.5" fill="#7a4b00"/>',
  star: (c) => [0, 72, 144, 216, 288].map((a) => `<ellipse cx="6" cy="3.6" rx="1.7" ry="2.6" fill="${c}" transform="rotate(${a} 6 6)"/>`).join('') + '<circle cx="6" cy="6" r="1" fill="#fff"/>',
  globe: (c) => [[6, 3.4], [3.6, 5], [8.4, 5], [4.6, 7.8], [7.4, 7.8], [6, 5.8]].map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="1.7" fill="${c}" stroke="#fff" stroke-width=".4"/>`).join(''),
  trumpet: (c) => `<path d="M6 11L2 3q4 2 8 0z" fill="${c}"/>`, spike: (c) => `<path d="M6 11V1" stroke="#4c7a34"/><path d="M6 1l2 2-2 1 2 2-2 1-2-1 2-2-2-1z" fill="${c}"/>`,
  finger: (c) => [-50, -25, 0, 25, 50].map((a) => `<path d="M6 10V2" stroke="${c}" stroke-width="1.5" transform="rotate(${a} 6 10)"/>`).join('') };
const GROUND = { lawn: '#d5ebbd', groundcover: '#dcebc0', shrubs: '#cfe0bf', flowers: '#e3edcf' }, patId = (s) => 'p-' + s.id.replace(/\W/g, '_'), motif = (s) => MOTIF[s.motif || 'blade'](s.color || '#3b7a3f');

// ---- tree symbols, seen from above, in a circle of radius 1. One per species, scaled to the crown.
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)].map((v) => v.toFixed(3)).join(','), around = (n, f, off = 0) => Array.from({ length: n }, (_, i) => f((i + off) / n * 2 * Math.PI, i)).join('');
const T = {
  star: (n, inner) => 'M' + Array.from({ length: n * 2 }, (_, i) => polar(i % 2 ? inner : 1, i / n * Math.PI)).join('L') + 'Z',
  cloud: (n, r = .84) => 'M' + polar(r, 0) + around(n, (a) => `A${(r * Math.sin(Math.PI / n) * 1.12).toFixed(3)},${(r * Math.sin(Math.PI / n) * 1.12).toFixed(3)} 0 0 1 ${polar(r, a)}`, 1) + 'Z',
  rays: (n, a0, a1, off) => around(n, (a) => `M${polar(a0, a)}L${polar(a1, a)}`, off),
  petals: (n, a0, a1, w) => around(n, (a) => `M${polar(a0, a)}Q${polar((a0 + a1) / 2, a - w)} ${polar(a1, a)}Q${polar((a0 + a1) / 2, a + w)} ${polar(a0, a)}Z`),
  dots: (n, r, size, c, off) => around(n, (a) => `<circle cx="${polar(r, a).split(',')[0]}" cy="${polar(r, a).split(',')[1]}" r="${size}" fill="${c}" stroke="none"/>`, off),
};
const leaf = (d, c, o = .5) => `<path d="${d}" fill="${c}" fill-opacity="${o}" stroke="${c}"/>`, ink = (d, c) => `<path d="${d}" fill="none" stroke="${c}"/>`, disc = (r, c, o = .4) => `<circle r="${r}" fill="${c}" fill-opacity="${o}" stroke="${c}"/>`;
const TREE = {
  PM: () => leaf(T.star(22, .72), '#2c6638') + ink(T.rays(11, .12, .66), '#2c6638'),
  AH: () => disc(.98, '#2f7d6d', .22) + ink(T.rays(6, 0, .98) + around(6, (a) => [.4, .68].map((r) => `M${polar(r, a)}L${polar(r + .24, a + .3)}M${polar(r, a)}L${polar(r + .24, a - .3)}`).join('')), '#1d5c50'),
  TS: () => leaf(T.cloud(8), '#5b8f3a') + T.dots(8, .62, .13, '#f5bd00') + T.dots(4, .26, .13, '#f5bd00'),
  LI: () => leaf(T.cloud(10), '#6a9c5c', .4) + T.dots(10, .7, .12, '#ee6fa8') + T.dots(6, .38, .12, '#ee6fa8') + T.dots(1, 0, .12, '#ee6fa8'),
  LS: () => leaf(T.cloud(6, .74), '#4d8550') + T.dots(6, .6, .16, '#8a4bc4', .5) + T.dots(3, .24, .16, '#8a4bc4'),
  ED: () => disc(.98, '#5aa05a', .3) + ['#d9534f', '#e79a2b', '#3f8fd0', '#8a4bc4'].map((c, i) => `<path d="M${polar(.72 - i * .16, i * 1.3)}A${.72 - i * .16},${.72 - i * .16} 0 1 1 ${polar(.72 - i * .16, i * 1.3 + 4)}" fill="none" stroke="${c}" stroke-width=".09"/>`).join(''),
  MR: () => leaf(T.star(32, .84), '#c79a0a', .45) + ink(T.rays(16, .3, .8), '#a17a00'),
  TP: () => leaf(T.cloud(5, .7), '#6b9440') + around(5, (a) => `<path transform="translate(${polar(.56, a)}) scale(.24)" d="${T.star(6, .4)}" fill="#ffc400" stroke="none"/>`) + `<path transform="scale(.24)" d="${T.star(6, .4)}" fill="#ffc400" stroke="none"/>`,
  BB: () => disc(.98, '#5f9a68', .22) + around(6, (a) => `<path transform="rotate(${(a / rad).toFixed(1)}) translate(.6 0)" d="M-.34 0C-.2-.42.3-.4.32-.16.32-.06.2 0 .1 0 .2 0 .32.06.32.16.3.4-.2.42-.34 0Z" fill="#c04c9c" fill-opacity=".65" stroke="#8c2f70"/>`),
  MC: () => disc(.98, '#5d9150', .3) + leaf(T.petals(9, .16, .94, .42), '#e8923a', .55),
  FR: () => leaf(T.cloud(9, .8), '#33704a') + around(5, (a) => `<path transform="rotate(${(a / rad + 90).toFixed(1)}) translate(0 -.48) scale(.3)" d="M0 1C-1 .2-1-.8-.4-.8-.1-.8 0-.5 0-.4 0-.5.1-.8.4-.8 1-.8 1 .2 0 1Z" fill="#dff0d8" stroke="#1f5232"/>`),
  AD: () => leaf(T.star(12, .86), '#3f7f8c', .35) + disc(.58, '#3f7f8c', .3) + disc(.2, '#3f7f8c', .6),
  DR: () => leaf(T.star(18, .82), '#7aa04a', .3) + T.dots(14, .76, .11, '#df3626') + T.dots(9, .48, .11, '#df3626') + T.dots(4, .2, .11, '#df3626'),
  MG: () => disc(.98, '#2f6b4a', .5) + `<path d="${T.petals(6, .06, .72, .62)}" fill="#fffaf0" stroke="#6d7a55"/>` + disc(.12, '#d9a92c', 1),
  PN: () => disc(.98, '#4b8a3f', .18) + leaf(T.petals(16, .2, .98, .14), '#4b8a3f', .6),
  SS: () => leaf(T.cloud(15, .89), '#6d9f62', .35) + ink(T.cloud(9, .5), '#3f7040') + T.dots(9, .7, .07, '#f08fb0'),
};
// an added tree: its own colour, and a pattern picked from its ID
const added = (s) => { const n = [...s.id].reduce((t, c) => t + c.charCodeAt(0), 0); return s.shape === 'cone' ? leaf(T.star(12 + n % 5 * 3, .78), s.color) + ink(T.rays(6 + n % 4, .1, .7), s.color) : leaf(T.cloud(6 + n % 6), '#5f9a68', .35) + T.dots(5 + n % 5, .62, .14, s.color) + T.dots(3 + n % 3, .28, .14, s.color); };
const treeArt = (s) => (TREE[s.id] || (() => s.color ? added(s) : leaf(T.cloud(9), '#4c8a5b')))() + '<circle r=".06" fill="#4a3420" stroke="none"/>', treeId = (s) => 't-' + s.id;
const swatch = (s) => { const b = h('span'); b.innerHTML = s.kind === 'tree' ? `<svg class="sw tree" viewBox="-1.1 -1.1 2.2 2.2">${treeArt(s)}</svg>` : `<svg class="sw" viewBox="0 0 12 12"><rect width="12" height="12" rx="2" fill="${GROUND[s.cover] || '#ddd'}"/>${motif(s)}</svg>`; return b.firstChild; };
const patternOf = (s) => `<pattern id="${patId(s)}" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="${GROUND[s.cover] || '#ddd'}"/>${motif(s)}<g transform="translate(12 12)">${motif(s)}</g></pattern>`;
$('defs').innerHTML = PLANTS.map(patternOf).join('') + TREES.map((s) => `<g id="${treeId(s)}">${treeArt(s)}</g>`).join('');
const fillOf = (id) => `url(#${patId(speciesOf(id))})`, treeNode = (t, extra = {}) => el('use', { href: '#' + treeId(speciesOf(t.species)), class: 'tree', transform: `translate(${t.x} ${t.y}) scale(${crownOf(t)})`, ...extra });

// ---- view
const svg = $('map'); let view = [...BOX];
if (D.plan) { const [[s, w], [n, e]] = D.plan.bounds, a = toXY(w, n), b = toXY(e, s); $('g-plan').append(el('image', { href: D.plan.href, x: a[0], y: a[1], width: b[0] - a[0], height: b[1] - a[1], preserveAspectRatio: 'none', opacity: D.plan.opacity })); }
const unit = () => { const r = svg.getBoundingClientRect(); return Math.max(view[2] / (r.width || 1), view[3] / (r.height || 1)); }; // metres per screen pixel
const placed = (f) => ({ ...f, xy: f.lat != null ? toXY(f.lon, f.lat) : middle(BED.get(f.bed_id).polys) }), FIND = D.findings.map(placed);
// Names that would lie over each other wait until you zoom in. The largest building goes first.
function spreadLabels(k) { const put = []; for (const n of $('g-labels').children) { const w = n.textContent.length * 3.6 * k, x = +n.getAttribute('x'), y = +n.getAttribute('y'), hit = put.some((q) => Math.abs(x - q[0]) < w + q[2] && Math.abs(y - q[1]) < 16 * k); n.style.display = hit ? 'none' : ''; if (!hit) put.push([x, y, w]); } }
function applyView() {
  svg.setAttribute('viewBox', view.join(' ')); const k = unit(); $$('#defs pattern').forEach((p) => p.setAttribute('patternTransform', `scale(${k * .8})`));
  $$('#g-pins path').forEach((n) => n.setAttribute('transform', `translate(${n.dataset.x} ${n.dataset.y}) scale(${k})`)); $('g-labels').setAttribute('font-size', k * 13); spreadLabels(k);
  const len = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((v) => v / k > 60) || 1000; $('scale').firstChild.style.width = len / k + 'px'; $('scale').firstChild.textContent = len + ' m'; renderHandles(); drawDraft();
}
function zoom(f, p = [view[0] + view[2] / 2, view[1] + view[3] / 2]) { const w = Math.min(BOX[2] * 3, Math.max(4, view[2] * f)); f = w / view[2]; view = [p[0] - (p[0] - view[0]) * f, p[1] - (p[1] - view[1]) * f, w, view[3] * f]; applyView(); }
function goTo(polys) { const b = boxOf(polys), w = Math.max((b[2] - b[0]) * 3, (b[3] - b[1]) * 3 * BOX[2] / BOX[3], 30), c = middle(polys); view = [c[0] - w / 2, c[1] - w * BOX[3] / BOX[2] / 2, w, w * BOX[3] / BOX[2]]; applyView(); }
const at = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };

// ---- drawing the map
let snapShapes = [];
function renderShapes() {
  const cls = (base, id) => base + (isSel(id) ? ' sel' : '');
  $('g-areas').replaceChildren(...(show.areas ? state.areas.map((a) => el('path', { class: cls('area', a.id), d: pathOf(a.polys), 'fill-rule': 'evenodd', fill: fillOf(a.plant) })) : []));
  $('g-build').replaceChildren(...(show.buildings ? state.buildings.map((b) => el('path', { class: cls('build', b.id), d: pathOf(b.polys), 'fill-rule': 'evenodd' })) : []));
  $('g-trees').replaceChildren(...(show.trees ? state.trees.flatMap((t) => [treeNode(t), ...(isSel(t.id) ? [el('circle', { class: 'halo', cx: t.x, cy: t.y, r: crownOf(t) })] : [])]) : []));
  $('g-labels').replaceChildren(...(show.buildings ? state.buildings.filter((b) => b.name || b.code).sort((a, b) => areaOf(b.polys) - areaOf(a.polys)).map((b) => { const c = middle(b.polys); return el('text', { x: c[0], y: boxOf(b.polys)[3], dy: '1.7em' }, b.name || b.code); }) : [])); spreadLabels(unit());
}
function renderBeds() { const on = planting; $('mapbox').classList.toggle('planting', on); $('g-beds').replaceChildren(...(show.beds ? bedOrder.map((b) => el('path', { class: 'bed' + (on ? ' ps-' + statusOf(b.id) : '') + (isSel(b.id) ? ' sel' : ''), d: pathOf(bedPolys(b)), 'fill-rule': 'evenodd', ...(on ? {} : { fill: fillOf(bedPlant(b)), 'fill-opacity': .9 }) })) : [])); renderPlantingKey(); }
function renderPins() { $('g-pins').replaceChildren(...(show.pins ? [...FIND].reverse().filter((f) => f.xy && !hidden.has(f.priority)).map((f) => el('path', { class: `pin ${f.priority}-c`, d: D.shapes[f.priority], 'data-x': f.xy[0], 'data-y': f.xy[1] })) : [])); }

// ---- shapes from a file
const ringsOf = (f) => (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]).map((poly) => poly.map((r) => r.slice(0, -1).map((p) => toXY(p[0], p[1]).map(r2))));
const formOf = (p) => { try { const f = JSON.parse(p.form); return { form: { ...f, c: toXY(...f.c).map(r2) } }; } catch { return {}; } };
const buildingsOf = (features) => (features || []).map((f) => ({ id: f.properties.uid || uid(), polys: ringsOf(f), ...formOf(f.properties), height: +f.properties.height || 4, name: f.properties.name || '', code: f.properties.identifier || '', note: f.properties.description || '' }));

// ---- planting status: one mark per bed, {status: planted | not_planted, priority}. A bed without one isn't marked yet.
if (ID) for (const list of [D.priorities, D.work || {}]) for (const k in list) list[k] = list === D.priorities ? tr(list[k]) : WORK_ID[list[k]] || list[k];
let PLANTING = D.planting || {}, planting = false;
const STATUS = { critical: 'Not planted: critical', necessary: 'Not planted: necessary', note: 'Not planted: note', planted: 'Planted', unmarked: 'Not marked yet' };
const statusOf = (id) => { const s = PLANTING[id]; return s?.status === 'planted' ? 'planted' : s?.status === 'not_planted' ? (s.priority in D.priorities ? s.priority : 'necessary') : 'unmarked'; };
function renderPlantingKey() {
  let box = $('plantkey'); if (!box) { box = h('div', ''); box.id = 'plantkey'; $('mapbox').append(box); } box.hidden = !planting; if (!planting) return;
  const n = {}, area = {}; for (const b of D.beds) { const s = statusOf(b.id); n[s] = (n[s] || 0) + 1; area[s] = (area[s] || 0) + b.area; }
  box.replaceChildren(h('b', '', 'Planting status'), ...Object.entries(STATUS).map(([k, t]) => { const i = h('i', 'ps-' + k); return h('span', '', i, h('span', '', t), h('span', 'soft', n[k] ? `${n[k]} ${n[k] === 1 ? 'bed' : 'beds'}` : '–', n[k] ? h('span', 'area', ` · ${count(area[k])} m²`) : '')); }), h('p', 'soft', 'Click or tap a bed to mark it.'));
}
// The buttons that mark one or more beds. `mark(status, priority)` saves it.
function plantingBox(ids, mark) {
  const all = new Set(ids.map(statusOf)), one = all.size === 1 ? [...all][0] : null, bare = one in D.priorities || [...all].every((s) => s in D.priorities), box = h('div', 'field', 'Planting status');
  box.append(seg('Planting status', [['planted', 'Planted'], ['not_planted', 'Not planted']], one === 'planted' ? 'planted' : bare ? 'not_planted' : null, (v) => mark(v, v === 'planted' ? '' : one in D.priorities ? one : 'necessary')));
  if (bare) box.append(h('div', 'field', 'Urgency', seg('Urgency', Object.entries(D.priorities), one, (p) => mark('not_planted', p))));
  if (all.size > 1) box.append(h('p', 'soft', 'These beds have different marks. Choosing one changes them all.')); if (!all.has('unmarked') || all.size > 1) box.append(button('Clear the mark', () => mark('unset', ''), 'link')); return box;
}

// ---- small parts used by both sites
const key = (p) => { const s = el('svg', { class: 'key', viewBox: '-10 -10 20 20', role: 'img', 'aria-label': D.priorities[p] }); s.append(el('path', { class: p + '-c', d: D.shapes[p] })); return s; };
const named = (n) => { const s = NAMES.get(clean(n)); return s ? nameOf(s) : String(n); }, ACTION = { repair: 'Repair', clean: 'Clean', add: 'Add plants', prune: 'Prune', move: 'Move' };
const seg = (label, items, value, fn) => { const d = h('div', 'seg', ...items.map(([v, t]) => { const b = button(t, () => fn(v)); b.setAttribute('aria-pressed', v === value); return b; })); d.setAttribute('role', 'group'); d.setAttribute('aria-label', tr(label)); return d; };
const foundText = (f) => { const n = Math.round(f.days_open); return n < 1 ? 'Found today' : `Found ${f.found_at}, open ${n} ${n === 1 ? 'day' : 'days'}`; };
const goNear = ([x, y]) => goTo([[[[x - 6, y - 6], [x + 6, y - 6], [x + 6, y + 6], [x - 6, y + 6]]]]);

// ---- a plant that isn't in the list yet
function learn(s) {
  if (SP.has(s.id)) return; SP.set(s.id, s); for (const n of [s.id, s.latin, s.local].filter(Boolean)) if (!NAMES.has(clean(n))) NAMES.set(clean(n), s); (s.kind === 'tree' ? TREES : PLANTS).push(s); D.species.push(s);
  $('defs').insertAdjacentHTML('beforeend', s.kind === 'tree' ? `<g id="${treeId(s)}">${treeArt(s)}</g>` : patternOf(s));
}
const KINDS = [['shrubs', 'Shrub'], ['flowers', 'Flowers'], ['groundcover', 'Ground cover'], ['lawn', 'Lawn'], ['round', 'Tree'], ['cone', 'Conifer']], COLORS = ['#d9468f', '#8a4bc4', '#3f6fd0', '#1f9aa8', '#e0533d', '#e79a2b', '#c9a400', '#4c8a5b'];
// The form is the same on both sites. done(plant) gets a complete plant with a permanent random ID.
function plantForm(name, start, done) {
  const box = h('div', 'newplant'), latin = h('input'), local = h('input'), note = h('p', 'bad'); let kind = start, color = COLORS[Math.floor(Math.random() * COLORS.length)];
  latin.maxLength = local.maxLength = 80; latin.autocapitalize = 'sentences'; latin.value = ''; local.value = name; const pick = h('div', 'chips'), paints = h('div', 'chips');
  const paint = () => { pick.replaceChildren(...KINDS.map(([k, t]) => { const b = button(t, () => { kind = k; paint(); }); b.setAttribute('aria-pressed', k === kind); return b; })); paints.replaceChildren(...COLORS.map((c, i) => { const b = button('', () => { color = c; paint(); }, 'paint'); b.style.background = c; b.setAttribute('aria-label', tr('Colour ' + (i + 1))); b.setAttribute('aria-pressed', c === color); return b; })); }; paint();
  box.append(h('label', 'field', 'Local name', local), h('label', 'field', 'Latin name, if you know it', latin), h('div', 'field', 'Kind', pick), h('div', 'field', 'Colour on the map', paints), note, button('Add this plant', () => {
    const l = latin.value.trim(), o = local.value.trim(); if (!l && !o) { note.textContent = tr('Fill in at least one name.'); return; } const known = NAMES.get(clean(l)) || NAMES.get(clean(o)); if (known) return done(known, false);
    const id = 'x' + Array.from(crypto.getRandomValues(new Uint8Array(11)), (v) => 'abcdefghjkmnpqrstvwxyz23456789'[v % 30]).join(''), tree = kind === 'round' || kind === 'cone';
    done({ id, latin: l || o, local: l ? o : '', color, ...(tree ? { kind: 'tree', shape: kind, crown_ratio: kind === 'round' ? .6 : .35, crown_base: .35, start_height: 4 } : { kind: 'plant', cover: kind, motif: { shrubs: 'globe', flowers: 'star', groundcover: 'pea', lawn: 'blade' }[kind] }) }, true);
  }, 'main'));
  return box;
}
