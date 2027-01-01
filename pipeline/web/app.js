// Plants added in this browser. The main site also keeps them in data/real/species.json.
const mine = (list) => { try { if (list) localStorage.setItem('plants-' + D.name, JSON.stringify(list)); return JSON.parse(localStorage.getItem('plants-' + D.name)) || []; } catch { return []; } };
mine().forEach(learn);
function render(keepPanel) {
  $('g-plan').style.display = show.plan ? '' : 'none'; renderBeds(); renderShapes(); renderPins(); applyView(); renderShade(); if (!keepPanel) renderSpot(); if (tool === 'select') shapeBar();
  snapShapes = [...(show.beds ? D.beds.map((b) => [b.id, bedPolys(b)]) : []), ...(show.areas ? state.areas : []).map((a) => [a.id, a.polys]), ...(show.buildings ? state.buildings : []).map((b) => [b.id, b.polys])].map(([id, polys]) => ({ id, polys, box: boxOf(polys) }));
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}
function renderShade() {
  $('g-shadow').replaceChildren(); $('g-sun').replaceChildren(); $('timebox').hidden = shade !== 'now'; $('legend').hidden = shade !== 'day';
  const mins = +$('time').value; $('timeout').textContent = String(Math.floor(mins / 60)).padStart(2, '0') + '.' + String(mins % 60).padStart(2, '0'); if (shade === 'off') return;
  const [c, x] = gridCanvas(), put = (g, opacity) => $(g).append(el('image', { href: c.toDataURL(), x: BOX[0], y: BOX[1], width: GW * RES, height: GH * RES, opacity, 'pointer-events': 'none' }));
  if (shade === 'now') { const s = sun(+$('month').value, mins); if (s.up < LOW) return void ($('timeout').textContent += ' (sun too low)'); x.fillStyle = '#12233d'; drawShadows(x, s); return put('g-shadow', .5); }
  const im = x.createImageData(GW, GH); sunHours().forEach((v, i) => im.data.set(v >= 6 ? [0, 0, 0, 0] : v >= 3 ? [84, 134, 196, 130] : [22, 62, 116, 185], i * 4)); x.putImageData(im, 0, 0); put('g-sun', 1);
}

// ---- handles on the selected shape
function renderHandles() {
  const g = $('g-handles'), s = only(), o = s && s.kind !== 'point' && s.kind !== 'tree' && tool === 'select' && !lock[LIST[s.kind]] && editable(s); g.replaceChildren(); if (!o) return; const k = unit();
  const box = (p, d, cls = '') => g.append(el('rect', { class: 'h ' + cls, x: p[0] - 5 * k, y: p[1] - 5 * k, width: 10 * k, height: 10 * k, 'data-h': d })), dot = (p, d, cls, r = 5) => g.append(el('circle', { class: 'h ' + cls, cx: p[0], cy: p[1], r: r * k, 'data-h': d }));
  if (o.form?.type === 'rect') o.polys[0][0].forEach((p, i) => box(p, 'c' + i));
  else if (o.form) { box([o.form.c[0] + o.form.r, o.form.c[1]], 'r'); if (o.form.q) box([o.form.c[0] + o.form.q, o.form.c[1]], 'q'); }
  else o.polys.forEach((poly, a) => poly.forEach((r, b) => { let last = null; r.forEach((p, i) => { if (last && dist(p, last) < 11 * k) return; last = p; const q = r[(i + 1) % r.length]; if (dist(p, q) > 30 * k) dot([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], `m${a},${b},${i}`, 'mid'); box(p, `v${a},${b},${i}`); }); }));
  if (o.form?.type !== 'circle' && o.form?.type !== 'ring') { const b = boxOf(o.polys); dot([(b[0] + b[2]) / 2, b[1] - 24 * k], 'rot', 'rot', 6); }
}

// ---- snapping: corners first, then middles and centres, then edges
let snapMark = null;
function snap(p, skip) {
  snapMark = null; if (!snapOn) return p; const tol = 10 * unit(), best = [null, null, null], near = [tol, tol, tol], t = (i, q) => { const d = dist(p, q); if (d < near[i]) { near[i] = d; best[i] = q; } };
  if (draft && tool !== 'free') draft.forEach((q) => t(0, q));
  for (const s of snapShapes) { if (skip?.has(s.id) || p[0] < s.box[0] - tol || p[0] > s.box[2] + tol || p[1] < s.box[1] - tol || p[1] > s.box[3] + tol) continue; t(1, middle(s.polys));
    for (const poly of s.polys) for (const r of poly) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; t(0, a); t(1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); t(2, nearestOn(p, a, b)); } }
  const i = best.findIndex(Boolean); if (i < 0) return p; snapMark = [best[i], ['corner', 'middle', 'edge'][i]]; return best[i];
}
const straight = (p, from, stepDeg) => { const a = Math.round(Math.atan2(p[1] - from[1], p[0] - from[0]) / (stepDeg * rad)) * stepDeg * rad, d = dist(p, from); return [from[0] + d * Math.cos(a), from[1] + d * Math.sin(a)]; };
function aim(e, skip) { // the point under the cursor, after Shift and snapping
  const raw = at(e), last = draft?.at(-1); if (e.shiftKey && last) { snapMark = null; if (tool === 'rect' && !angled) { const d = Math.max(Math.abs(raw[0] - last[0]), Math.abs(raw[1] - last[1])); return [last[0] + Math.sign(raw[0] - last[0]) * d, last[1] + Math.sign(raw[1] - last[1]) * d]; } return straight(raw, last, 45); }
  return snap(raw, skip);
}

// ---- drawing tools
const SHAPES = ['rect', 'circle', 'ring', 'poly', 'free'];
function shapeFrom(p) { // the shape made by the points so far; null while it's still too early
  const [a, b, c] = p; if (!b) return null;
  if (tool === 'rect' && !angled) return { type: 'rect', c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]), a: 0 };
  if (tool === 'rect') { if (!c) return null; const w = dist(a, b), t = Math.atan2(b[1] - a[1], b[0] - a[0]), d = -(c[0] - a[0]) * Math.sin(t) + (c[1] - a[1]) * Math.cos(t); return { type: 'rect', c: [(a[0] + b[0]) / 2 - Math.sin(t) * d / 2, (a[1] + b[1]) / 2 + Math.cos(t) * d / 2], w, h: Math.abs(d), a: t }; }
  if (tool === 'circle' || (tool === 'ring' && !c)) return { type: 'circle', c: a, r: dist(a, b) };
  if (tool === 'ring') { const r = [dist(a, b), dist(a, c)].sort((x, y) => y - x); return { type: 'ring', c: a, r: r[0], q: r[1] }; }
  return null;
}
const describe = (f) => f.type === 'rect' ? `${m(f.w)} × ${m(f.h)} m · ${m(f.w * f.h)} m²` : f.type === 'circle' ? `Radius ${m(f.r)} m · ${m(Math.PI * f.r ** 2)} m²` : `Outer ${m(f.r)} m · inner ${m(f.q)} m · ${m(Math.PI * (f.r ** 2 - f.q ** 2))} m²`;
const need = () => ({ rect: angled ? 3 : 2, circle: 2, ring: 3, measure: 2, tree: treeMode === 'row' ? 2 : 1 })[tool] || Infinity;
function live(text, e) { const n = $('live'); n.hidden = !text; if (!text) return; n.textContent = tr(text); if (e) { const r = $('mapbox').getBoundingClientRect(); n.style.left = Math.min(e.clientX - r.left + 16, r.width - n.offsetWidth - 8) + 'px'; n.style.top = Math.min(e.clientY - r.top + 18, r.height - 34) + 'px'; } }
const rowTrees = (a, b) => { const L = dist(a, b), n = Math.min(300, Math.floor(L / spacing + 1e-6)); return Array.from({ length: n + 1 }, (_, i) => L ? [a[0] + (b[0] - a[0]) * i * spacing / L, a[1] + (b[1] - a[1]) * i * spacing / L] : a); };
let lastEvent = null;
function drawDraft() {
  const g = $('g-draft'), k = unit(), out = [], cut = SHAPES.includes(tool) && mode === 'hole' ? ' cut' : ''; let text = '';
  const p = draft ? [...draft, ...(cursor && draft.length < need() ? [cursor] : [])] : [];
  if (act?.type === 'free') out.push(el('path', { class: 'draft' + cut, d: 'M' + act.pts.map((q) => q.join(',')).join('L') + 'Z' }));
  else if (p.length) {
    const f = shapeFrom(p);
    if (f) { out.push(el('path', { class: 'draft' + cut, d: pathOf(polysOf(f)), 'fill-rule': 'evenodd' })); text = describe(f); if (tool === 'ring' && f.type === 'circle') text = `Outer ${m(f.r)} m`; }
    else if (p.length > 1) { if (tool === 'poly' && p.length > 2) out.push(el('path', { class: 'draft' + cut, d: 'M' + p.map((q) => q.join(',')).join('L') + 'Z' })); else out.push(el('path', { class: 'line', d: 'M' + p.map((q) => q.join(',')).join('L') })); const [a, b] = p.slice(-2); text = `${dec(dist(a, b), 2)} m · ${Math.round((Math.atan2(a[1] - b[1], b[0] - a[0]) / rad + 360) % 360)}°`; if (tool === 'poly' && p.length > 2) text += ` · ${m(ringArea(p))} m²`; }
    if (tool === 'tree' && p.length > 1) { const row = rowTrees(p[0], p[1]); out.push(...row.map((q) => treeNode({ x: q[0], y: q[1], species: tree.id, height: treeHeight, crown: treeCrown }, { opacity: .7 }))); text = `${row.length} trees, ${spacing} m apart`; }
    draft.forEach((q) => out.push(el('circle', { class: 'h', cx: q[0], cy: q[1], r: 4 * k })));
  }
  if (tool === 'tree' && cursor && !draft && treeMode !== 'fill') { const t = { x: cursor[0], y: cursor[1], species: tree.id, height: treeHeight, crown: treeCrown }; out.push(treeNode(t, { opacity: .7 })); }
  if (snapMark && cursor) { const [q, kind] = snapMark, s = 7 * k; out.push(el('path', { class: 'snap', d: kind === 'corner' ? `M${q[0] - s},${q[1] - s}h${2 * s}v${2 * s}h${-2 * s}Z` : kind === 'middle' ? `M${q[0]},${q[1] - s}l${s},${2 * s}h${-2 * s}Z` : `M${q[0] - s},${q[1] - s}l${2 * s},${2 * s}m0,${-2 * s}l${-2 * s},${2 * s}` })); }
  g.replaceChildren(...out); if (!act || act.type === 'draw' || act.type === 'free') live(text, lastEvent); $('finish').hidden = !(tool === 'poly' && draft?.length > 2);
}
function put(p) {
  if (tool === 'poly' && draft?.length > 2 && dist(p, draft[0]) < 9 * unit()) return finish();
  if (draft && dist(p, draft.at(-1)) < .01) return; (draft ||= []).push(p); if (draft.length >= need()) finish(); else { drawDraft(); hint(); }
}
function finish() {
  const p = draft || []; if (tool === 'measure') { say(`${dec(dist(p[0], p[1]), 2)} m`, true); draft = null; return drawDraft(); }
  if (tool === 'tree') { draft = null; return addTrees(rowTrees(p[0], p[1])); }
  if (tool === 'poly') return p.length > 2 && place(p);
  place(null, shapeFrom(p));
}
function place(ring, form) { // turn a finished outline into planting, a building or a hole
  let polys; cancel();
  try { polys = form ? polysOf(form) : clip('union', [ring]); } catch { polys = []; }
  if (!polys.length || areaOf(polys) < .3) return say('That shape is too small. Zoom in and draw it again.');
  if (mode === 'hole') return cutHole(polys);
  const o = { id: uid(), polys, ...(form ? { form: { ...form, c: form.c.map(r2) } } : {}) };
  if (mode === 'building') { show.buildings = true; Object.assign(o, { height: buildHeight, name: '', code: '', note: '' }); } else { show.areas = true; o.plant = plant.id; }
  sels = [{ kind: mode, id: o.id }]; commit(() => state[LIST[mode]].push(o)); setTool('select'); side('spot'); if (mode === 'building') $('f-name')?.focus();
}
function cutHole(polys) { // from the selected shape, else the top one under the hole
  const meets = (s) => { try { return shapePolys(s) && clip('intersection', shapePolys(s), polys).length; } catch { return false; } };
  const s = sels.filter((x) => x.kind !== 'tree' && x.kind !== 'point').find(meets) || [...(show.buildings && !lock.buildings ? state.buildings : []).map((o) => ({ kind: 'building', id: o.id })).reverse(), ...(show.areas && !lock.areas ? state.areas : []).map((o) => ({ kind: 'area', id: o.id })).reverse(), ...(show.beds ? [...bedOrder].reverse() : []).map((o) => ({ kind: 'bed', id: o.id }))].find(meets);
  if (!s) return say('There is no shape here to cut. Draw the hole over a shape.');
  let left; try { left = clip('difference', shapePolys(s), polys); } catch { return say('That hole could not be cut. Move it slightly and try again.'); } if (!left.length) return say('That would remove the whole shape. Select it and press Delete instead.');
  sels = [{ kind: s.kind, id: s.id }]; commit(() => { if (s.kind === 'bed') state.shapes[s.id] = { polys: left }; else { const o = get(s); o.polys = left; delete o.form; } }); setTool('select'); side('spot'); if (s.kind === 'bed') say('Hole cut in this bed. Your QGIS file is not changed.');
}
function addTrees(points) { if (state.example) say('These join the made-up example trees. Remove the examples from the To do panel.'); show.trees = true; const made = points.map((p) => ({ id: uid(), x: r2(p[0]), y: r2(p[1]), species: tree.id, height: treeHeight, ...(treeCrown ? { crown: treeCrown } : {}) })); sels = made.length === 1 ? [{ kind: 'tree', id: made[0].id }] : []; commit(() => state.trees.push(...made), tool === 'tree'); if (made.length > 1) say(`${made.length} trees added.`); }
function fillTrees(p) {
  const s = hit(p, ['area', 'bed']); if (!s) return say('Click inside a planted area to fill it.'); const polys = shapePolys(s), b = boxOf(polys), out = [], rowH = spacing * Math.sqrt(3) / 2; let j = 0;
  for (let y = b[1] + spacing / 2; y < b[3]; y += rowH, j++) for (let x = b[0] + spacing / 2 + (j % 2) * spacing / 2; x < b[2]; x += spacing) if (inPolys(polys, [x, y])) out.push([x, y]);
  if (!out.length) return say('No tree fits at this spacing.'); if (out.length > 500) return say(`That would add ${out.length} trees. Use a wider spacing.`); addTrees(out);
}
function cancel() { draft = null; act = null; snapMark = null; $('size').value = ''; live(''); drawDraft(); hint(); }
function typedSize() { // numbers typed while drawing, in metres
  const v = $('size').value.split(/[,x×; ]+/).map((t) => parseFloat(t)).filter((n) => !isNaN(n)), a = draft?.at(-1); if (!v.length) return tool === 'poly' && draft?.length > 2 ? finish() : undefined;
  if (!a) return say('Click a starting point on the map first.'); if (v[0] <= 0) return say('Use a size above 0.'); const c = cursor || [a[0] + 1, a[1] + 1], dir = (t) => [a[0] + v[0] * Math.cos(t), a[1] + v[0] * Math.sin(t)], t = Math.atan2(c[1] - a[1], c[0] - a[0]); $('size').value = '';
  if (tool === 'rect' && !angled) return put([a[0] + (c[0] < a[0] ? -1 : 1) * v[0], a[1] + (c[1] < a[1] ? -1 : 1) * (v[1] || v[0])]);
  if (tool === 'rect' && draft.length === 2) { const [p, q] = draft, w = Math.atan2(q[1] - p[1], q[0] - p[0]), side = -(c[0] - p[0]) * Math.sin(w) + (c[1] - p[1]) * Math.cos(w) < 0 ? -1 : 1; return put([q[0] - Math.sin(w) * side * v[0], q[1] + Math.cos(w) * side * v[0]]); }
  if (tool === 'ring') { const o = draft[0], given = draft.length === 2 ? [dist(o, draft[1]), v[0]] : v; if (given[1] !== undefined && given[1] >= given[0]) return say('The inner radius must be smaller than the outer radius.'); if (draft.length === 2) return put([o[0] + v[0], o[1]]); put([o[0] + v[0], o[1]]); if (v[1]) put([o[0] + v[1], o[1]]); return; }
  put(tool === 'poly' && v[1] !== undefined ? dir(-v[1] * rad) : dir(t));
}

// ---- pointer
const touch = new Map(); let act = null, moved = 0, space = false;
function hit(p, kinds) {
  const k = unit(), want = (x) => !kinds || kinds.includes(x), last = (a, kind, test) => { const o = a.findLast(test); return o && { kind, id: o.id }; };
  return (want('tree') && show.trees && last(state.trees, 'tree', (t) => dist([t.x, t.y], p) < Math.max(Math.min(crownOf(t) * .7, 3), 8 * k))) || (want('building') && show.buildings && last(state.buildings, 'building', (b) => inPolys(b.polys, p))) || (want('area') && show.areas && last(state.areas, 'area', (a) => inPolys(a.polys, p))) || (want('bed') && show.beds && last(bedOrder, 'bed', (b) => inPolys(bedPolys(b), p))) || null;
}
const movable = (s) => s.kind === 'tree' ? !lock.trees : !!editable(s) && !lock[LIST[s.kind]];
svg.onpointerdown = (e) => {
  if (e.button > 1) return; e.preventDefault(); document.activeElement?.blur?.(); lastEvent = e; touch.set(e.pointerId, [e.clientX, e.clientY]); svg.setPointerCapture(e.pointerId); moved = 0;
  if (touch.size > 1) { if (act?.fresh) draft = null; if (act?.before) { state = JSON.parse(act.before); renderBeds(); renderShapes(); } act = { type: 'pinch' }; return drawDraft(); }
  const raw = at(e); if (space || e.button === 1) { act = { type: 'pan' }; return svg.classList.add('pan'); }
  if (tool === 'select') {
    const d = e.target.dataset?.h, s = hit(raw);
    if (d) return void (act = { type: 'handle', d, before: null, orig: copy(editable(only())) });
    if (e.shiftKey && !s) return void (act = { type: 'box', from: raw });
    if (s && isSel(s.id) && !e.shiftKey && sels.some(movable)) { const o = shapePolys(s), corner = o && o.flat(2).reduce((b, q) => dist(q, raw) < dist(b, raw) ? q : b); return void (act = { type: 'move', from: corner && dist(corner, raw) < 12 * unit() ? corner : raw, last: [0, 0], before: null, snap: corner && dist(corner, raw) < 12 * unit() }); }
    return void (act = { type: 'pan', click: true });
  }
  if (tool === 'free') return void (act = { type: 'free', pts: [raw] });
  cursor = aim(e); if (tool === 'tree' && treeMode !== 'row') return void (act = { type: 'draw' });
  act = { type: 'draw', fresh: !draft }; if (!draft) { draft = [cursor]; if (tool === 'measure') say(''); hint(); } drawDraft();
};
function begin() { if (!act.before) act.before = JSON.stringify(state); }
svg.onpointermove = (e) => {
  lastEvent = e; const a = touch.get(e.pointerId), b = [e.clientX, e.clientY];
  if (!a) { if (tool !== 'select' && tool !== 'free') { cursor = aim(e); drawDraft(); } return; }
  moved += dist(a, b); touch.set(e.pointerId, b);
  if (act?.type === 'pinch') { const o = [...touch].find((t) => t[0] !== e.pointerId)?.[1]; if (!o) return; const k = unit(); view[0] -= (b[0] - a[0]) * k / 2; view[1] -= (b[1] - a[1]) * k / 2; if (dist(b, o) > 1) zoom(dist(a, o) / dist(b, o), at({ clientX: (b[0] + o[0]) / 2, clientY: (b[1] + o[1]) / 2 })); return; }
  if (!act || (moved < 5 && act.type !== 'free' && !act.before)) return;
  if (act.type === 'pan') { const k = unit(); view[0] -= (b[0] - a[0]) * k; view[1] -= (b[1] - a[1]) * k; svg.classList.add('pan'); applyView(); }
  else if (act.type === 'free') { act.pts.push(at(e)); drawDraft(); }
  else if (act.type === 'draw') { cursor = aim(e); drawDraft(); }
  else if (act.type === 'box') { const p = at(e); act.to = p; $('g-draft').replaceChildren(el('path', { class: 'draft', d: `M${act.from}H${p[0]}V${p[1]}H${act.from[0]}Z` })); }
  else if (act.type === 'move') { begin(); const skip = new Set(sels.map((s) => s.id)); let p = act.snap ? snap(at(e), skip) : at(e); if (e.shiftKey) p = straight(p, act.from, 90); const d = [p[0] - act.from[0], p[1] - act.from[1]]; state = JSON.parse(act.before); sels.forEach((s) => movable(s) && shift(s, ...d)); live(`${dec(Math.hypot(...d), 2)} m`, e); cursor = p; refresh(); }
  else if (act.type === 'handle') { begin(); drag(e); refresh(); }
};
function refresh() { if (sels.some((s) => s.kind === 'bed')) renderBeds(); renderShapes(); renderHandles(); drawDraft(); }
function drag(e) { // one handle of the selected shape
  const o = editable(only()), was = act.orig, f = was.form, skip = new Set([only().id]), p = cursor = snap(at(e), skip), d = act.d;
  if (d === 'rot') { const c = f ? f.c : middle(was.polys); let a = Math.atan2(at(e)[1] - c[1], at(e)[0] - c[0]) + Math.PI / 2; if (e.shiftKey) a = Math.round(a / (15 * rad)) * 15 * rad; if (f) setForm(o, { ...f, a: f.a + a }); else o.polys = mapPts(was.polys, (q) => turn(q, c, a)); return live(`${Math.round(((-a / rad + 540) % 360) - 180)}°`, e); }
  if (d === 'r' || d === 'q') { let r = Math.max(.3, dist(p, f.c)); if (d === 'q') r = Math.min(r, f.r - .1); else if (f.q) r = Math.max(r, f.q + .1); setForm(o, { ...f, [d]: r }); return live(describe(o.form), e); }
  if (d[0] === 'c') { const i = +d[1], fixed = was.polys[0][0][(i + 2) % 4], q = turn(p, fixed, -f.a), w = Math.max(.3, Math.abs(q[0] - fixed[0])), hh = Math.max(.3, Math.abs(q[1] - fixed[1])), sx = i === 1 || i === 2 ? 1 : -1, sy = i > 1 ? 1 : -1; setForm(o, { ...f, w, h: hh, c: turn([fixed[0] + sx * w / 2, fixed[1] + sy * hh / 2], fixed, f.a) }); return live(describe(o.form), e); }
  const [x, y, i] = d.slice(1).split(',').map(Number); o.polys = copy(was.polys); const r = o.polys[x][y]; let j = i; if (d[0] === 'm') r.splice(j = i + 1, 0, p.map(r2)); const prev = r[(j - 1 + r.length) % r.length]; r[j] = (e.shiftKey ? straight(p, prev, 45) : p).map(r2); live(`${dec(dist(r[j], prev), 2)} m · ${dec(dist(r[j], r[(j + 1) % r.length]), 2)} m`, e);
}
let lastTap = [0, null];
svg.onpointerup = svg.onpointercancel = (e) => {
  if (!touch.delete(e.pointerId)) return; svg.classList.remove('pan'); const a = act; if (a?.type === 'pinch') { if (!touch.size) act = null; return; } act = null; const p = at(e);
  if (e.type === 'pointercancel') { if (a?.before) state = JSON.parse(a.before); draft = null; return render(); } if (!a) return;
  if (a.before) { snapMark = null; cursor = null; live(''); if (a.type === 'handle') { const o = editable(only()); if (!o.form) { try { const c = clip('union', o.polys); if (!c.length) throw 0; if (c.length !== o.polys.length || c.some((q, i) => q.length !== o.polys[i].length)) o.polys = c; } catch { state = JSON.parse(a.before); render(); return say('That would break the outline, so it was put back.'); } } } remember(a.before); store(); drawDraft(); return render(); }
  if (a.type === 'box') { drawDraft(); if (!a.to) return; const [x0, x1] = [a.from[0], a.to[0]].sort((q, w) => q - w), [y0, y1] = [a.from[1], a.to[1]].sort((q, w) => q - w), inside = (b) => b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1; sels = [...(show.areas ? state.areas : []).filter((o) => inside(boxOf(o.polys))).map((o) => ({ kind: 'area', id: o.id })), ...(show.buildings ? state.buildings : []).filter((o) => inside(boxOf(o.polys))).map((o) => ({ kind: 'building', id: o.id })), ...(show.trees ? state.trees : []).filter((t) => inside([t.x, t.y, t.x, t.y])).map((o) => ({ kind: 'tree', id: o.id }))]; render(); return side('spot'); }
  if (a.type === 'handle') { const now = Date.now(); if (a.d[0] === 'v' && lastTap[1] === a.d && now - lastTap[0] < 450) { lastTap = [0, null]; return dropCorner(a.d); } lastTap = [now, a.d]; return; }
  if (a.type === 'free') { if (moved < 12) return say('Hold and drag to draw freely, or use Polygon to click corners.'), drawDraft(); return place(simplify([...a.pts, a.pts[0]], unit() * 1.2).slice(0, -1)); }
  if (a.type === 'draw') { cursor = aim(e); if (tool === 'tree' && treeMode === 'one') { if (e.pointerType === 'touch') { const q = cursor; cursor = null; return addTrees([q]); } return addTrees([cursor]); } if (tool === 'tree' && treeMode === 'fill') return fillTrees(p); if (tool === 'poly' && !a.fresh && Date.now() - lastTap[0] < 400 && draft?.length > 2 && dist(cursor, draft.at(-1)) < 5 * unit()) return finish(); lastTap = [Date.now(), null]; if (!a.fresh || moved > 8) put(cursor); return; }
  if (moved < 6 && a.type !== 'draw') select(p, e.shiftKey);
};
svg.onpointerleave = () => { if (!touch.size) { cursor = null; snapMark = null; drawDraft(); } };
function dropCorner(d) { const [x, y, i] = d.slice(1).split(',').map(Number), r = editable(only()).polys[x][y]; if (r.length <= 3) return say('A shape needs at least three corners.'); commit(() => editable(only()).polys[x][y].splice(i, 1)); }
function select(p, more) {
  const k = unit(), pin = !editNext && show.pins && FIND.find((f) => !hidden.has(f.priority) && dist(f.xy, p) < 11 * k), s = pin ? spotOf(pin) : hit(p, editNext && SHAPED);
  if (more && s) sels = isSel(s.id) ? sels.filter((x) => x.id !== s.id) : [...sels.filter((x) => x.kind !== 'point'), s]; else sels = [s || { kind: 'point', p }]; render(); side('spot'); if (editNext && SHAPED.includes(only()?.kind)) editShape();
}
svg.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .008), at(e)); else { const k = unit(); view[0] += e.deltaX * k; view[1] += e.deltaY * k; applyView(); } }, { passive: false });

// ---- edit actions
const removeSel = () => { const own = sels.filter((s) => LIST[s.kind] && !lock[LIST[s.kind]]); if (!own.length) return say('Only things you drew can be deleted.'); commit(() => { for (const s of own) state[LIST[s.kind]] = state[LIST[s.kind]].filter((o) => o.id !== s.id); sels = []; }); say(`Deleted. Use Undo to bring ${own.length > 1 ? 'them' : 'it'} back.`); };
const duplicate = () => { const own = sels.filter((s) => LIST[s.kind]); if (!own.length) return say('Select something you drew first.'); commit(() => { sels = own.map((s) => { const o = { ...copy(get(s)), id: uid() }; if (s.kind === 'building') o.code = ''; state[LIST[s.kind]].push(o); const n = { kind: s.kind, id: o.id }; shift(n, 2, 2); return n; }); }); };
const join = () => { let out; try { out = clip('union', ...sels.map(shapePolys)); } catch { return say('These shapes could not be joined.'); } commit(() => { const [first, ...rest] = sels; get(first).polys = out; delete get(first).form; for (const s of rest) state[LIST[s.kind]] = state[LIST[s.kind]].filter((o) => o.id !== s.id); sels = [first]; }); };
document.addEventListener('keydown', (e) => {
  if ($('page-map').hidden) return; const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName), cmd = e.ctrlKey || e.metaKey;
  if (e.target === $('size')) { if (e.key === 'Enter') { e.preventDefault(); typedSize(); } else if (e.key === 'Escape') { cancel(); $('size').blur(); } return; }
  if (typing) return; const k = e.key.toLowerCase();
  if (cmd && k === 'z') { e.preventDefault(); return e.shiftKey ? step(future, past) : step(past, future); } if (cmd && k === 'y') { e.preventDefault(); return step(future, past); } if (cmd && k === 'd') { e.preventDefault(); return duplicate(); } if (cmd) return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { space = true; return e.preventDefault(); }
  if (e.key === 'Escape') { if (editNext) { editNext = false; say(''); shapeBar(); } else if (draft || act) cancel(); else if (tool !== 'select') setTool('select'); else { sels = []; render(); } return; }
  if (e.key === 'Enter' && draft && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (tool === 'poly') finish(); return; }
  if (draft && /^[0-9.]$/.test(e.key)) return $('size').focus();
  if (e.key === 'Backspace' && draft && draft.length > 1) { e.preventDefault(); draft.pop(); return drawDraft(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && sels.length) { e.preventDefault(); return removeSel(); }
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (arrow && sels.some(movable)) { e.preventDefault(); const d = e.shiftKey ? 1 : .1; return commit(() => sels.filter(movable).forEach((s) => shift(s, arrow[0] * d, arrow[1] * d))); }
  const t = TOOLS.find((x) => x[2].toLowerCase() === k); if (t) return setTool(t[0]); if (k === 'e') return editShape(); if (k === 'g') return showPlanting(!planting); if (k === 's') { snapOn = !snapOn; renderOptions(); }
});
document.addEventListener('keyup', (e) => { if (e.key === ' ') space = false; });

// ---- toolbar and options
const TOOLS = [['select', 'Select', 'V', '<path d="M6 3l12 9-6 1-3 6z"/>'], ['rect', 'Rectangle', 'R', '<rect x="4" y="6" width="16" height="12"/>'], ['circle', 'Circle', 'C', '<circle cx="12" cy="12" r="8"/>'], ['ring', 'Ring', 'O', '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>'], ['poly', 'Polygon', 'P', '<path d="M4 9l8-5 8 6-3 10H7z"/>'], ['free', 'Freehand', 'F', '<path d="M4 16c3-10 6-10 7-4s5 5 9-5"/>'], ['tree', 'Tree', 'T', '<circle cx="12" cy="9" r="6"/><path d="M12 9v12"/>'], ['measure', 'Measure', 'M', '<path d="M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2"/>']];
$('tools').append(...TOOLS.map(([id, name, key, d]) => { const b = button('', () => setTool(id)); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${tr(name)}`; b.title = `${tr(name)} (${key})`; b.dataset.tool = id; return b; }));
function setTool(t) { tool = t; editNext = false; cancel(); cursor = null; say(''); $$('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t)); svg.classList.toggle('draw', t !== 'select'); if (t === 'tree') { side('guide'); renderGuide(tree); } renderOptions(); renderHandles(); }
function number(label, value, fn, { min = .1, max = 60, step: s = .5, unit: u = 'm', placeholder = '', optional } = {}) { const i = h('input'); Object.assign(i, { type: 'number', min, max, step: s, value: value ?? '', placeholder }); i.onchange = () => { if (optional && i.value === '') return fn(null); const v = parseFloat(i.value); if (!(v >= min && v <= max)) { i.value = value ?? ''; return say(`${label} must be from ${min} to ${max} ${u}.`); } value = v; fn(v); }; return h('label', '', tr(label) + ' ', i, ' ' + u); }
let layersOpen = false, editNext = false; const SHAPED = ['bed', 'area', 'building'];
// Opens the outline of the selected shape. With nothing selected, it waits for the next click on one.
function editShape() {
  if (tool !== 'select') setTool('select'); const s = only(); editNext = false;
  if (!SHAPED.includes(s?.kind)) { editNext = true; shapeBar(); return say('Click the bed, planting or building you want to edit.', true); }
  if (lock[LIST[s.kind]]) return say('This layer is locked. Unlock it under Layers.');
  if (!editable(s)) commit(() => { state.shapes[s.id] = { polys: copy(get(s).polys) }; }); side('spot'); shapeBar(); say('Drag a corner to move it, or a dot to add one.');
}
function shapeBar() { // the top bar while the Select tool is on
  const s = only(), open = SHAPED.includes(s?.kind) && !!editable(s) && !lock[LIST[s.kind]], o = $('options'), had = o.contains(document.activeElement) ? document.activeElement.textContent : '', e = button('Edit shape', editShape); e.title = tr('Change the outline of a bed, planting or building (E)'); e.setAttribute('aria-pressed', open || editNext);
  const cut = button('Cut a hole', () => { mode = 'hole'; setTool('circle'); }); cut.disabled = !SHAPED.includes(s?.kind); o.replaceChildren(e, cut);
  if (s?.kind === 'bed' && state.shapes[s.id]) o.append(button('Use the QGIS outline', () => commit(() => { delete state.shapes[s.id]; }))); if (had) [...o.children].find((b) => b.textContent === had)?.focus();
}
function renderOptions() {
  const o = $('options'), redo = (fn) => (v) => { fn(v); cancel(); renderOptions(); }; o.replaceChildren();
  if (tool === 'select') shapeBar(); else if (SHAPES.includes(tool)) { o.append(seg('Draw as', [['area', 'Planting'], ['building', 'Building'], ['hole', 'Cut a hole'], ['edit', 'Edit shape']], mode, (v) => v === 'edit' ? editShape() : redo((x) => { mode = x; })(v))); if (tool === 'rect') o.append(seg('Rectangle', [[false, 'Straight'], [true, 'Angled']], angled, redo((v) => { angled = v; })));
    if (mode === 'area') o.append(combo('Plant', () => PLANTS, plant, (s) => { plant = s; renderGuide(s); })); if (mode === 'building') o.append(number('Height', buildHeight, (v) => { buildHeight = v; }, { max: 100 })); }
  else if (tool === 'tree') { o.append(combo('Tree', () => TREES, tree, pickTree), number('Height', treeHeight, (v) => { treeHeight = v; renderOptions(); }, { min: .5, max: 90 }), number('Crown', treeCrown, (v) => { treeCrown = v; }, { min: .3, optional: true, placeholder: (treeHeight * tree.crown_ratio).toFixed(1) }), seg('Place', [['one', 'One'], ['row', 'Row'], ['fill', 'Fill area']], treeMode, redo((v) => { treeMode = v; }))); if (treeMode !== 'one') o.append(number('Spacing', spacing, (v) => { spacing = v; }, { min: .5, max: 50 })); }
  const s = button('Snap', () => { snapOn = !snapOn; snapMark = null; renderOptions(); }); s.setAttribute('aria-pressed', snapOn); s.title = tr('Snap to corners, middles and edges (S)');
  const lay = button('Layers', () => { layersOpen = !layersOpen; renderOptions(); }), pop = h('div', 'pop', lay); lay.setAttribute('aria-expanded', layersOpen);
  if (layersOpen) { const t = h('table'), box = (map, k, name) => { const i = h('input'); i.type = 'checkbox'; i.checked = map[k]; i.setAttribute('aria-label', tr(name)); i.onchange = () => { map[k] = i.checked; if (map === lock ? i.checked : !i.checked) sels = sels.filter((x) => (LIST[x.kind] || 'beds') !== k); render(); }; return i; }; t.append(h('tr', '', h('th', '', 'Layer'), h('th', '', 'Show'), h('th', '', 'Lock')));
    for (const [k, name] of [['pins', 'Findings'], ['trees', 'Trees'], ['buildings', 'Buildings'], ['areas', 'New planting'], ['beds', 'QGIS beds'], ['plan', 'Site plan']]) if (k !== 'plan' || D.plan) t.append(h('tr', '', h('td', '', name), h('td', '', box(show, k, 'Show ' + name)), h('td', '', ...(k in lock ? [box(lock, k, 'Lock ' + name)] : [])))); pop.append(h('div', '', t)); }
  const ps = button('Planting status', () => showPlanting(!planting)); ps.setAttribute('aria-pressed', planting); ps.title = tr('Which beds are planted, and how urgent the rest are (G)');
  $('aids').replaceChildren(ps, s, pop); hint();
}
document.addEventListener('pointerdown', (e) => { if (layersOpen && !e.target.closest('.pop')) { layersOpen = false; renderOptions(); } });
function pickTree(s) { tree = s; treeHeight = s.start_height || 5; treeCrown = null; renderOptions(); renderGuide(s); }
function hint() {
  const n = draft?.length || 0, size = { rect: angled ? n > 1 ? 'depth' : 'length' : 'width, height', circle: 'radius', ring: n > 1 ? 'inner' : 'outer, inner', poly: 'length', tree: 'length', measure: 'length' }[tool]; $('sizebox').hidden = tool === 'select' || tool === 'free' || (tool === 'tree' && treeMode !== 'row'); $('size').placeholder = tr(size || '');
  const verb = mode === 'hole' ? 'The hole is cut from the selected shape, or the top one under it. ' : '';
  $('hint').textContent = tr({ select: 'Click to select. Drag a selected thing to move it. Shift-click for several. Scroll to move the map, pinch or Ctrl/Cmd-scroll to zoom.', rect: verb + (angled ? ['Click the first corner.', 'Click the second corner.', 'Click how deep it is.'][n] : n ? 'Click the opposite corner, or type width, height. Shift makes a square.' : 'Drag, or click two corners.'), circle: verb + (n ? 'Click the edge, or type the radius.' : 'Drag from the centre.'),
    ring: verb + ['Click the centre.', 'Click the outer edge, or type outer, inner.', 'Click the inner edge.'][n], poly: verb + (n ? 'Click corners. Click the first one or press Enter to finish. Shift keeps lines straight. Type a length, or length, angle.' : 'Click the first corner.'), free: verb + 'Hold and drag to draw.',
    tree: { one: 'Click to place. Keep clicking for more, Esc to stop.', row: n ? 'Click where the row ends, or type its length.' : 'Click where the row starts.', fill: 'Click inside a planted area to fill it with trees.' }[treeMode], measure: n ? 'Click the second point.' : 'Click two points to measure between them.' }[tool] || '');
}

// ---- a plant that isn't in the list. It is kept on this computer, and sent to the phones.
function addPlant(name, kind, done) {
  const d = h('dialog', 'ask'), end = () => { d.close(); d.remove(); };
  d.append(h('div', 'top', h('h2', '', 'New plant'), button('Close', end)), plantForm(name, kind, async (s, isNew) => {
    end(); if (!isNew) { say(`${s.latin} is already in the list.`); return done(s); }
    learn(s); mine([...mine(), s]); done(s); let r, j; try { r = await fetch('/plants', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }); j = await r.json(); if (!r.ok) throw Error(j.error); } catch { return say(D.live ? 'Added in this browser only. Open the main site with uv run run.py --site to keep it.' : 'Added in this browser.'); }
    if (j.facts) { D.trefle[s.id] = j.facts; renderGuide(s); } say(j.note || `${s.latin} is added. Phones have it too.`);
  })); d.oncancel = () => d.remove(); document.body.append(d); d.showModal();
}
// ---- species drop-down, used wherever a plant or tree is chosen
let combos = 0;
function combo(label, options, value, onpick) {
  const id = 'cb' + ++combos, input = h('input'), list = h('div', 'list'), root = h('div', 'combo', input, list), text = () => value ? `${value.latin} (${value.local})` : ''; let hot = 0, shown = [], typed = false;
  list.id = id; list.hidden = true; list.setAttribute('role', 'listbox'); for (const [k, v] of Object.entries({ role: 'combobox', 'aria-label': tr(label), 'aria-expanded': 'false', 'aria-controls': id, 'aria-autocomplete': 'list', autocomplete: 'off', placeholder: tr('Search Latin or local name') })) input.setAttribute(k, v); input.value = text();
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); typed = false; input.value = text(); }, choose = (s) => { value = s; close(); onpick(s); };
  const newPlant = (name) => { const b = button(`Add “${name}” as a new plant`, () => { close(); input.blur(); addPlant(name, options()[0]?.kind === 'tree' && !options().some((s) => s.kind !== 'tree') ? 'round' : 'shrubs', (s) => { const ok = options().includes(s); if (ok) choose(s); else say(`${s.latin} is added, but it isn't a ${label.toLowerCase()}.`); }); }, 'new'); b.onmousedown = (e) => e.preventDefault(); return b; };
  const open = () => { const t = typed ? clean(input.value) : ''; shown = options().filter((s) => clean([s.latin, s.local, s.also].join(' ')).includes(t)); hot = Math.min(hot, Math.max(0, shown.length - 1));
    list.replaceChildren(...(shown.length ? shown.map((s, i) => { const d = h('div', '', swatch(s), h('span', '', nameOf(s))); d.id = id + i; d.setAttribute('role', 'option'); d.setAttribute('aria-selected', i === hot); d.onmousedown = (e) => e.preventDefault(); d.onclick = () => choose(s); return d; }) : []), ...(t && !shown.some((s) => clean(s.latin) === t || clean(s.local) === t) ? [newPlant(input.value.trim())] : [])); list.hidden = false; input.setAttribute('aria-expanded', 'true'); if (shown.length) { input.setAttribute('aria-activedescendant', id + hot); list.children[hot].scrollIntoView({ block: 'nearest' }); } };
  input.onfocus = () => { input.select(); hot = Math.max(0, options().indexOf(value)); open(); }; input.onclick = () => { if (list.hidden) open(); }; input.oninput = () => { typed = true; hot = 0; open(); }; input.onblur = close;
  input.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) return open(); hot = (hot + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % (shown.length || 1); open(); } else if (e.key === 'Enter' && !list.hidden && shown[hot]) { e.preventDefault(); choose(shown[hot]); } else if (e.key === 'Escape') { close(); input.blur(); } };
  return root;
}

// ---- side panel
function side(name) { $$('[data-side]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === name)); for (const k of ['todo', 'spot', 'guide']) $(k).hidden = k !== name; }
const spotOf = (f) => f.tree_id && state.trees.some((t) => t.id === f.tree_id) ? { kind: 'tree', id: f.tree_id } : { kind: 'bed', id: f.bed_id };
const photoOf = (f) => { if (!f.photo || !fromPhones) return ''; return h('div', 'shots', ...f.photo.split(',').map((p) => { const a = h('a', 'shot'), i = h('img'); i.src = a.href = '/photo/' + p; i.alt = tr('Photo of this finding'); i.loading = 'lazy'; a.target = '_blank'; a.append(i); return a; })); };
function job(f, full) { const d = h('div', '', h('span', '', h('b', '', ACTION[f.action] || f.action), full ? ' · ' + f.zone_name : ''), full ? h('span', '', named(f.plant)) : ''); if (f.to_zone) d.append(h('span', '', 'To ' + f.to_zone + ', ', named(f.to_plant))); if (f.add_plant) d.append(h('span', '', named(f.add_plant))); if (f.note) d.append(h('span', '', f.note)); d.append(h('span', 'soft', foundText(f)));
  const b = button('', () => { sels = [spotOf(f)]; if (tool !== 'select') setTool('select'); render(); if (sels[0].kind === 'tree') goNear(f.xy); else goTo(bedPolys(BED.get(f.bed_id))); side('spot'); }, 'job'); b.append(key(f.priority), d); return b; }
function renderTodo() {
  const box = $('todo'); box.replaceChildren(h('h2', '', 'Open findings')); if (D.report) { const a = h('a', '', 'Report from a phone'); a.href = D.report; a.target = '_blank'; a.rel = 'noopener'; box.append(h('p', '', a), h('p', '', '\u00a0')); } const f = h('div', 'filters'); f.append(...Object.entries(D.priorities).map(([p, name]) => { const b = button('', () => { if (!hidden.delete(p)) hidden.add(p); renderTodo(); renderPins(); applyView(); }); b.append(key(p), `${name} ${FIND.filter((x) => x.priority === p).length}`); b.setAttribute('aria-pressed', !hidden.has(p)); return b; })); box.append(f);
  if (state.example) box.append(h('p', 'soft', 'The trees on the map are made-up examples. Open your QGIS tree layer to replace them.'), h('div', 'row', button('Remove example trees', () => { commit(() => { state.trees = []; state.example = false; }); renderTodo(); })), h('p', '', '\u00a0'));
  const rows = FIND.filter((x) => !hidden.has(x.priority)); box.append(...(rows.length ? rows.map((x) => job(x, true)) : [h('p', 'soft', FIND.length ? 'No findings with these priorities.' : 'Nothing open.')]));
  if (!fromPhones) return; const now = TEAM.filter((w) => !w.left);
  box.append(h('h3', '', `On site now: ${now.length}`), ...(TEAM.length ? TEAM.map((w) => h('p', w.left ? 'soft' : '', w.name + ' ', h('span', 'soft', w.left ? `${w.since} to ${w.left}` : `since ${w.since}`))) : [h('p', 'soft', 'No arrivals reported today.')]));
  box.append(h('h3', '', 'Other work today'), ...(DONE.length ? DONE.map((w) => h('p', '', h('b', '', D.work[w.type]), ' · ' + w.zone, w.plant ? h('span', '', ', ', named(w.plant)) : '', h('span', 'soft', ` ${w.at}, ${w.people} ${w.people === 1 ? 'person' : 'people'}${w.minutes ? `, ${w.minutes} min` : ''}`))) : [h('p', 'soft', 'Nothing reported yet.')]));
}
const monthName = () => $('month').selectedOptions[0].textContent;
function field(label, value, fn, { id, area } = {}) { const i = h(area ? 'textarea' : 'input'); if (id) i.id = id; if (area) i.rows = 2; i.value = value || ''; i.maxLength = area ? 500 : 80; i.onchange = () => fn(i.value.trim()); return h('label', 'field', label, i); }
function amount(label, value, fn, min, max, s = .1) { const i = h('input'); Object.assign(i, { type: 'number', min, max, step: s, value: +(+value).toFixed(2) }); i.style.width = '100%'; i.onchange = () => { const v = parseFloat(i.value); if (!(v >= min && v <= max)) { i.value = +(+value).toFixed(2); return say(`${label} must be from ${min} to ${max}.`); } value = v; fn(v); }; return h('label', 'field', label, i); }
function renderSpot() {
  const box = $('spot'); box.replaceChildren(); const add = (...n) => box.append(h('p', '', ...n)); sels = sels.filter((s) => get(s)); if (!sels.length) return void box.append(h('p', 'soft', 'Click a bed, tree, building or any spot on the map.'));
  if (sels.length > 1) { const own = sels.filter((s) => LIST[s.kind]), kind = sels[0].kind; box.append(h('h2', '', `${sels.length} selected`)); if (sels.every((s) => s.kind === 'bed')) { box.append(h('p', 'soft', `${count(sels.reduce((t, s) => t + get(s).area, 0))} m²`), markSelected()); return; } const row = h('div', 'row', button('Duplicate', duplicate), button('Delete', removeSel)); if ((kind === 'area' || kind === 'building') && sels.every((s) => s.kind === kind)) row.prepend(button('Join into one', join)); if (own.length) box.append(row); return; }
  const s = sels[0], o = get(s), mine = FIND.filter((f) => s.kind === 'tree' ? f.tree_id === s.id : s.kind === 'bed' && f.bed_id === s.id && spotOf(f).kind === 'bed'), openHere = () => { if (mine.length) box.append(h('h3', '', 'Open findings'), ...mine.flatMap((f) => [job(f), photoOf(f)])); }, change = (fn, keep) => commit(() => fn(get(s)), keep);
  if (s.kind === 'tree') { const sp = speciesOf(o.species); box.append(h('h2', '', nameOf(sp))); if (o.unknown) add('The file had no known species for this tree.'); openHere();
    box.append(h('div', 'field', 'Species', combo('Species', () => TREES, sp, (x) => { change((t) => { t.species = x.id; delete t.unknown; }); renderGuide(x); })), h('div', 'two', amount('Height in metres', o.height, (v) => change((t) => { t.height = v; }), .5, 90, .5), amount('Crown width in metres', crownOf(o) * 2, (v) => change((t) => { t.crown = v; }), .3, 60, .5)));
    add(h('span', 'soft', o.crown ? 'Crown width was measured.' : 'Crown width is estimated from height. Type a value if you measured it.')); box.append(h('div', 'row', button('Duplicate', duplicate), button('Delete', removeSel))); return; }
  const polys = s.kind === 'point' ? null : shapePolys(s), ed = s.kind === 'point' ? null : editable(s);
  if (s.kind === 'building') {
    box.append(h('h2', '', 'Building')); const dup = h('p', 'bad'), check = () => { const c = clean(get(s).code); dup.textContent = c && state.buildings.some((b) => b.id !== s.id && clean(b.code) === c) ? tr('Another building already uses this identifier.') : ''; };
    box.append(field('Name', o.name, (v) => change((b) => { b.name = v; }, true), { id: 'f-name' }), field('Your identifier', o.code, (v) => { change((b) => { b.code = v; }, true); check(); }), dup, amount('Height in metres', o.height, (v) => { buildHeight = v; change((b) => { b.height = v; }, true); }, .1, 100, .5), field('Description', o.note, (v) => change((b) => { b.note = v; }, true), { area: true })); check(); add(h('span', 'soft', `Floor area ${m(areaOf(polys))} m²`));
  } else {
    let now = null, v = polys ? hoursIn(polys) : hoursAt(s.p);
    if (polys) { now = speciesOf(s.kind === 'bed' ? bedPlant(o) : o.plant); box.append(h('h2', '', nameOf(now))); const m2 = s.kind === 'bed' && !state.shapes[o.id] ? o.area : areaOf(polys);
      add((s.kind === 'bed' ? o.zone + ' · ' : 'New planting · ') + (m2 < 100 ? m(m2) : count(m2)) + ' m²' + (now.spacing_cm ? ` · about ${count(m2 / (now.spacing_cm / 100) ** 2)} plants at ${now.spacing_cm} cm apart` : ''));
      openHere(); if (s.kind === 'bed') { const zone = D.beds.filter((b) => b.zone === o.zone); box.append(markSelected()); if (planting && zone.length > 1) box.append(button(`Select all ${zone.length} beds in ${o.zone}`, () => { sels = zone.map((b) => ({ kind: 'bed', id: b.id })); render(); }, 'link')); }
      box.append(h('div', 'field', 'Plant', combo('Plant', () => PLANTS, now, usePlant))); if (s.kind === 'bed' && state.swaps[o.id]) add(h('span', 'soft', 'In QGIS: ', nameOf(speciesOf(o.plant)))); } else box.append(h('h2', '', 'This spot'));
    if (v === null) add('Outside the mapped site.'); else { add(`${dec(v)} hours of direct sun a day in ${monthName()}: ${lightName(v)}.`); if (now?.sun) box.append(h('p', fits(now, v) ? 'ok' : 'bad', fits(now, v) ? 'The light suits this plant.' : v < now.sun[0] ? `Too shady. It needs at least ${now.sun[0]} hours.` : `Too sunny. It prefers ${now.sun[1]} hours or less.`));
      box.append(h('h3', '', 'Plants that suit this light'), h('div', 'fit', ...PLANTS.filter((x) => fits(x, v)).map((x) => { const b = button('', () => polys ? usePlant(x) : (renderGuide(x), side('guide'))); b.append(nameOf(x)); return b; }))); }
  }
  function usePlant(x) { plant = x; renderGuide(x); commit(() => { if (s.kind === 'bed') { if (x.id === o.plant) delete state.swaps[o.id]; else state.swaps[o.id] = x.id; } else get(s).plant = x.id; }); }
  if (s.kind === 'point') return;
  if (!ed) return void box.append(h('p', 'soft', 'To change the outline, choose Edit shape above the map. Your QGIS file stays as it is.'));
  box.append(h('h3', '', 'Shape')); const f = ed.form, form = (x) => commit(() => { const e2 = editable(s); setForm(e2, { ...e2.form, ...x }); });
  if (f?.type === 'rect') box.append(h('div', 'two', amount('Width in metres', f.w, (v) => form({ w: v }), .3, 1000), amount('Depth in metres', f.h, (v) => form({ h: v }), .3, 1000))); else if (f) box.append(h('div', 'two', amount(f.q ? 'Outer radius' : 'Radius', f.r, (v) => form({ r: v }), f.q ? r2(f.q + .1) : .3, 500), ...(f.q ? [amount('Inner radius', f.q, (v) => form({ q: v }), .1, r2(f.r - .1))] : [])));
  else add(h('span', 'soft', 'Drag a corner to move it, or a dot to add one. Double-click a corner to remove it. Zoom in if corners are close together.'));
  const row = h('div', 'row'), edit = (fn) => () => commit(() => fn(editable(s))); if (s.kind !== 'bed') row.append(button('Duplicate', duplicate)); if (!f || f.type === 'rect') row.append(button('Rotate 90°', edit((x) => rotate(x, Math.PI / 2))), button('Mirror left–right', edit((x) => mirror(x, 'x'))), button('Mirror up–down', edit((x) => mirror(x, 'y')))); if (f) row.append(button('Edit corners', edit((x) => { delete x.form; })));
  if (s.kind !== 'bed') row.append(button('Delete', removeSel)); if (row.children.length) box.append(row);
}
function renderGuide(s) {
  const g = $('guide'); g.replaceChildren(); if (tool === 'tree') { const p = h('div', 'palette'); p.append(...TREES.map((t) => { const b = button('', () => pickTree(t)); b.append(swatch(t), t.local); b.title = t.latin; b.setAttribute('aria-pressed', t === tree); return b; })); g.append(h('h2', '', 'Choose a tree'), p); } else g.append(h('div', 'field', 'Look up', combo('Look up', () => [...PLANTS, ...TREES], s, renderGuide)), h('p', '', '\u00a0'));
  g.append(h('h2', '', nameOf(s))); if (s.also) g.append(h('p', 'soft', 'Also called ' + s.also)); const put = (t, v) => { if (v) g.append(h('h3', '', t), h('p', '', v)); }, link = (t, u) => { const a = h('a', '', t); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; };
  if (s.sun) put('Light', s.sun[1] >= 12 ? `At least ${s.sun[0]} hours of direct sun a day` : `${s.sun[0]}–${s.sun[1]} hours of direct sun a day`); put('Flowers', s.bloom); put('Fertiliser', s.feed); put('Care', s.care); put('Watch out', s.watch);
  if (s.sources?.length) { const p = h('p', ''); s.sources.forEach(([t, u], i) => p.append(i ? ', ' : '', link(t, u))); g.append(h('h3', '', 'Sources'), p); } else g.append(h('p', 'soft', 'No source checked yet. Confirm with your nursery.'));
  const t = D.trefle[s.id]; if (t) { g.append(h('h3', '', 'From Trefle')); const facts = Object.entries(t.facts); g.append(...(facts.length ? facts.map(([k, v]) => h('p', '', h('span', 'soft', k + ': '), String(v))) : [h('p', 'soft', 'Trefle knows this species but has no details for it.')]), h('p', 'soft', 'Data: ', link('Trefle.io', t.url), ' (CC-BY-4.0)')); }
}

// ---- planting status on this site. On localhost it is saved in the same database the phones use.
const MARKS = 'planting-' + D.name; let marking = 0; if (!D.live) { try { PLANTING = { ...PLANTING, ...JSON.parse(localStorage.getItem(MARKS)) }; } catch { /* only the marks in the page */ } }
function showPlanting(on) { planting = on; if (on) show.beds = true; renderOptions(); render(); if (on && !sels.some((s) => s.kind === 'bed')) say('Shift-click marks several beds at once.'); }
async function mark(ids, status, priority) {
  const before = PLANTING; PLANTING = { ...PLANTING }; for (const id of ids) { if (status === 'unset') delete PLANTING[id]; else PLANTING[id] = { status, priority }; } const now = PLANTING; render();
  if (!D.live) { try { localStorage.setItem(MARKS, JSON.stringify(Object.fromEntries(D.beds.map((b) => [b.id, PLANTING[b.id] || null])))); } catch { /* full */ } return say('Kept in this browser.'); }
  marking++; try {
    if (location.protocol === 'file:') throw Error('Not saved. Open the main site with uv run run.py --site to mark beds.');
    const r = await fetch('/planting', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beds: ids, status, priority }) }), j = await r.json(); if (!r.ok) throw Error(j.error); say(ids.length > 1 ? `${ids.length} beds marked.` : 'Saved.');
  } catch (e) { if (PLANTING === now) PLANTING = before; render(); say(e instanceof TypeError || e instanceof SyntaxError ? 'Not saved: the local site has stopped.' : e.message); } finally { marking--; }
}
const markSelected = () => { const ids = sels.filter((s) => s.kind === 'bed').map((s) => s.id); return plantingBox(ids, (status, priority) => mark(ids, status, priority)); };

// ---- files
const feature = (type, coordinates, properties) => ({ type: 'Feature', geometry: { type, coordinates }, properties }), names = (id) => { const s = speciesOf(id); return { species_id: s.id, species_la: s.latin, species_lo: s.local }; };
const outline = (polys, props) => { const c = polys.map((poly) => poly.map((r) => [...r, r[0]].map(toLL))); return feature(c.length > 1 ? 'MultiPolygon' : 'Polygon', c.length > 1 ? c : c[0], props); }, formLL = (f) => f ? { form: JSON.stringify({ ...f, c: toLL(f.c) }) } : {};
function exportDesign() { return { type: 'FeatureCollection', features: [
  ...D.beds.filter((b) => state.swaps[b.id] || state.shapes[b.id]).map((b) => outline(bedPolys(b), { layer: 'changed_bed', uid: b.id, zone_name: b.zone, reshaped: !!state.shapes[b.id], area_m2: +areaOf(bedPolys(b)).toFixed(1), ...names(bedPlant(b)), ...formLL(state.shapes[b.id]?.form) })),
  ...state.areas.map((a) => outline(a.polys, { layer: 'new_planting', uid: a.id, area_m2: +areaOf(a.polys).toFixed(1), ...names(a.plant), ...formLL(a.form) })),
  ...(state.example ? [] : state.trees.map((t) => feature('Point', toLL([t.x, t.y]), { layer: 'tree', uid: t.id, height: t.height, crown: t.crown || null, ...names(t.species) }))),
  ...state.buildings.map((b) => outline(b.polys, { layer: 'building', uid: b.id, name: b.name, identifier: b.code, description: b.note, height: b.height, ...formLL(b.form) }))] }; }
$('download').onclick = () => { const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(exportDesign())], { type: 'application/geo+json' })); a.download = 'design.geojson'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
// Save puts new beds, new outlines and new plants into the real map. The server keeps a copy of the old map first.
const zoneNear = (polys) => zoneAt(middle(polys)), zoneAt = (p) => { let best = null, far = Infinity; for (const b of D.beds) { let d = inPolys(b.polys, p) ? 0 : Infinity; if (d) for (const poly of b.polys) { const r = poly[0]; for (let i = 0; i < r.length; i++) d = Math.min(d, dist(p, nearestOn(p, r[i], r[(i + 1) % r.length]))); } if (d < far) { far = d; best = b.zone; } } return best; };
const onTop = (a) => { const box = boxOf(a.polys), hit = []; for (const b of D.beds) { const c = boxOf(b.polys); if (c[0] > box[2] || c[2] < box[0] || c[1] > box[3] || c[3] < box[1]) continue; let s = 0; try { s = areaOf(clip('intersection', a.polys, bedPolys(b))); } catch { /* an outline that crosses itself */ } if (s > .1 * areaOf(a.polys) && s > .5) hit.push([s, b]); } return hit.sort((x, y) => y[0] - x[0])[0]; };
// What differs from the real map's trees and buildings.
const sameTree = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .05 && a.species === b.species && Math.abs(a.height - b.height) < .05 && (a.crown || null) === (b.crown || null), plain = (b) => JSON.stringify([b.id, b.name, b.code, b.note, +b.height, b.polys.map((p) => p.map((q) => q.length))]);
const sameBuilding = (a, b) => plain(a) === plain(b) && a.polys.every((p, i) => p.every((q, j) => q.every((v, k) => dist(v, b.polys[i][j][k]) < .05)));
function treeChanges() { const real = new Map(D.trees ? readTrees(D.trees.features)[0].map((t) => [t.id, t]) : []), mine = state.example ? [] : state.trees, here = new Set(mine.map((t) => t.id)); return state.example ? { added: [], moved: [], gone: [] } : { added: mine.filter((t) => !real.has(t.id)), moved: mine.filter((t) => real.has(t.id) && !sameTree(t, real.get(t.id))), gone: [...real.keys()].filter((id) => !here.has(id)) }; }
function buildingChanges() { const real = new Map(buildingsOf(D.buildings?.features).map((b) => [b.id, b])), here = new Set(state.buildings.map((b) => b.id)); return { added: state.buildings.filter((b) => !real.has(b.id)), moved: state.buildings.filter((b) => real.has(b.id) && !sameBuilding(b, real.get(b.id))), gone: [...real.keys()].filter((id) => !here.has(id)) }; }
const some = (c) => c.added.length + c.moved.length + c.gone.length, mark4 = () => JSON.stringify([state.trees, state.buildings]).split('').reduce((v, c) => (v * 31 + c.charCodeAt(0)) | 0, 7);
// Nothing unsaved here, but the real map has changed, for example from another browser: take the real one.
function syncReal() { if (!D.own_map) return; const differs = () => some(treeChanges()) + some(buildingChanges()); if (differs() && state.synced === mark4()) { if (D.trees) state.trees = readTrees(D.trees.features)[0]; state.buildings = buildingsOf(D.buildings?.features); } if (!differs()) { state.synced = mark4(); store(); } }
function saveMap() {
  if (location.protocol === 'file:') return say('Open the main site with uv run run.py --site to save to the real map.');
  const outlines = D.beds.filter((b) => state.shapes[b.id]), plants = D.beds.filter((b) => state.swaps[b.id] && state.swaps[b.id] !== b.plant);
  const trees = treeChanges(), houses = buildingChanges();
  if (!state.areas.length && !outlines.length && !plants.length && !some(trees) && !some(houses)) return say('Everything here is already on the real map.');
  const d = h('dialog', 'ask wide'), end = () => { d.close(); d.remove(); }, zones = [...new Set(D.beds.map((b) => b.zone))].sort(), rows = [], list = h('div', 'rows'), n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const zonePick = (value, label) => { const s = h('select'); s.setAttribute('aria-label', tr(label)); const fill = (v) => { s.replaceChildren(...zones.map((z) => new Option(z)), new Option(tr('New zone…'), '+')); s.value = v; }; fill(value); let was = value; s.onchange = () => { if (s.value === '+') { const t = (prompt(tr('Name of the new zone')) || '').trim(), z = t && t[0].toUpperCase() + t.slice(1).toLowerCase(); if (z && !zones.includes(z)) zones.push(z); fill(z || was); } was = s.value; s.onpick?.(); }; s.set = (z) => { fill(z); was = z; }; return s; };
  const tick = (label) => { const i = h('input'); i.type = 'checkbox'; i.checked = true; i.setAttribute('aria-label', tr(label)); return i; };
  // A small map in each row, so beds with the same plant can be told apart.
  const all4 = boxOf([...D.beds, ...state.areas].flatMap((b) => b.polys)), pad = 12, mini = el('path', { id: 'mini-beds', d: D.beds.map((b) => pathOf(b.polys)).join(''), fill: '#8d9c86', 'fill-rule': 'evenodd' }), box4 = [all4[0] - pad, all4[1] - pad, all4[2] - all4[0] + 2 * pad, all4[3] - all4[1] + 2 * pad];
  const where = (a) => { const v = el('svg', { class: 'where', viewBox: box4.join(' '), 'aria-hidden': 'true' }), [x, y] = middle(a.polys); v.append(rows.length === 1 ? mini : el('use', { href: '#mini-beds' }), el('path', { d: pathOf(a.polys), fill: '#d70015' }), el('circle', { cx: x, cy: y, r: box4[2] / 22, fill: 'none', stroke: '#d70015', 'stroke-width': box4[2] / 90 })); return v; };
  state.areas.forEach((a, i) => { const s = speciesOf(a.plant), t = tick(`Save ${s.latin}`), z = zonePick(zoneNear(a.polys), `Zone of ${s.latin}`), info = h('div', '', nameOf(s), h('p', 'soft', `${count(areaOf(a.polys))} m²`)), over = onTop(a); if (over) info.append(h('p', 'bad', `Lies on top of ${speciesOf(bedPlant(over[1])).latin}, so that ground would count twice.`)); rows.push({ a, t, z }); list.append(h('div', 'bedrow', t, where(a), info, z)); });
  d.append(h('div', 'top', h('h2', '', 'Save to the real map'), button('Close', end)));
  if (rows.length) { const all = zonePick(rows[0].z.value, 'Zone for all new beds'); all.onpick = () => rows.forEach((r) => r.z.set(all.value)); all.prepend(new Option(tr('Set all to…'), '')); all.value = ''; d.append(h('p', '', `${n(rows.length, 'new bed')}. The zone is a guess from the nearest bed, so check it.`), rows.length > 1 ? h('label', 'field', 'Zone for all new beds', all) : '', list); }
  const group = (beds, one, many) => { if (!beds.length) return null; const t = tick(many); d.append(h('label', 'bedrow', t, h('div', '', `${beds.length} ${beds.length === 1 ? one : many}`, h('p', 'soft', [...new Set(beds.map((b) => b.zone))].join(', '))))); return t; };
  const counts = (title, c) => { if (!some(c)) return null; const t = tick(title); d.append(h('label', 'bedrow', t, h('div', '', title, h('p', 'soft', `${c.added.length} new, ${c.moved.length} moved or changed, ${c.gone.length} removed`)))); return t; };
  const o = group(outlines, 'changed outline', 'changed outlines'), p = group(plants, 'changed plant', 'changed plants'), tt = counts('Trees', trees), bb = counts('Buildings', houses), msg = h('p', 'soft', 'The old map is kept in data/real/backups.'), go = button('Save to the real map', null, 'main'); msg.setAttribute('role', 'status');
  go.onclick = async () => {
    const add = rows.filter((r) => r.t.checked), deg = (polys) => polys.map((poly) => poly.map((r) => r.map(toLL))), change = {}; if (o?.checked) for (const b of outlines) change[b.id] = { id: b.id, polys: deg(state.shapes[b.id].polys) }; if (p?.checked) for (const b of plants) change[b.id] = { ...change[b.id], id: b.id, plant: state.swaps[b.id] };
    if (!add.length && !Object.keys(change).length && !tt?.checked && !bb?.checked) return void (msg.textContent = tr('Nothing is ticked.')); go.disabled = true; msg.textContent = tr('Saving. This can take half a minute…');
    try {
      const r = await fetch('/beds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ add: add.map(({ a, z }) => ({ id: a.id, polys: deg(a.polys), plant: a.plant, zone: z.value })), change: Object.values(change),
        ...(tt?.checked ? { trees: { put: [...trees.added, ...trees.moved].map((t) => ({ id: t.id, at: toLL([t.x, t.y]), species: t.species, height: t.height, crown: t.crown || null, zone: zoneAt([t.x, t.y]) })), remove: trees.gone } } : {}), ...(bb?.checked ? { buildings: state.buildings.map((b) => ({ id: b.id, polys: deg(b.polys), name: b.name, code: b.code, note: b.note, height: b.height, ...formLL(b.form) })) } : {}) }) }), j = await r.json(); if (!r.ok) throw Error(j.error);
      const gone = new Set(add.map((x) => x.a.id)); state.areas = state.areas.filter((a) => !gone.has(a.id)); for (const c of Object.values(change)) { if (c.polys) delete state.shapes[c.id]; if (c.plant) delete state.swaps[c.id]; } past = []; future = []; store();
      try { sessionStorage.setItem('saved-beds', JSON.stringify({ ids: j.added, text: 'Saved: ' + [add.length ? `${n(add.length, 'bed')} added` : '', Object.keys(change).length ? `${n(Object.keys(change).length, 'bed')} changed` : '', tt?.checked ? 'trees' : '', bb?.checked ? 'buildings' : ''].filter(Boolean).join(', ') + '. Publish to update the phones. ' + j.note })); } catch { /* only the message */ } location.reload();
    } catch (e) { go.disabled = false; msg.textContent = tr(e instanceof TypeError || e instanceof SyntaxError ? 'Not saved: the local site has stopped. Your drawings are still here.' : e.message); }
  };
  d.append(msg, h('div', 'end', go)); d.oncancel = () => d.remove(); document.body.append(d); d.showModal();
}
$('save').onclick = saveMap; $('save').hidden = !D.own_map;
const first = (p, keys) => { for (const k of keys) if (p[k] !== undefined && p[k] !== null && p[k] !== '') return p[k]; };
function readTrees(features) {
  const out = [], used = new Set(), bad = { place: 0, height: 0, species: 0 };
  // A tree keeps its permanent ID: from the file, or from the same tree already here (within half a metre).
  const keep = (p, x, y) => { let id = p.uid; if (!id || used.has(id)) id = state.example ? null : state.trees.find((t) => !used.has(t.id) && Math.hypot(t.x - x, t.y - y) < .5)?.id; id ||= uid(); used.add(id); return id; };
  for (const f of features) { const c = f.geometry?.type === 'MultiPoint' ? f.geometry.coordinates[0] : f.geometry?.coordinates, p = f.properties || {}; if (!c || (!c[0] && !c[1])) { bad.place++; continue; }
    if (Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) throw Error('This layer isn’t in degrees. Export it from QGIS again with CRS EPSG:4326.');
    const [x, y] = toXY(c[0], c[1]); if (x < BOX[0] - 500 || x > BOX[0] + BOX[2] + 500 || y < BOX[1] - 500 || y > BOX[1] + BOX[3] + 500) { bad.place++; continue; }
    const s = [p.species_id, p.species_la, p.species_lo, p.nama, p.spesies, p.species].map((n) => NAMES.get(clean(n))).find((n) => n?.kind === 'tree'); if (!s) bad.species++;
    let t = parseFloat(first(p, ['height', 'tinggi', 'height_m', 'design_height_m'])); if (!(t > 0 && t <= 90)) { t = 4; bad.height++; }
    const w = parseFloat(first(p, ['crown', 'crown_m', 'canopy', 'tajuk'])); out.push({ id: keep(p, x, y), x: r2(x), y: r2(y), species: s?.id || 'unknown-tree', height: t, ...(w > 0 && w < 60 ? { crown: w } : {}), ...(s ? {} : { unknown: true }) }); }
  return [out, bad]; }
SP.set('unknown-tree', { id: 'unknown-tree', latin: 'Unknown tree', local: '', kind: 'tree', shape: 'round', crown_ratio: .6, crown_base: .3 }); $('defs').insertAdjacentHTML('beforeend', `<g id="t-unknown-tree">${treeArt({ id: '' })}</g>`);
function load(text) {
  const j = JSON.parse(text), fs = j.features; if (!Array.isArray(fs) || !fs.length) throw Error('This file has no map features.');
  const own = fs.some((f) => f.properties?.layer), pts = fs.filter((f) => /Point/.test(f.geometry?.type || '')), next = copy(state); let note = '';
  if (!own && !pts.length) throw Error('This file has no trees. Export the tree points layer, or open a design saved here.');
  if (pts.length) { const [t, bad] = readTrees(pts); if (!t.length) throw Error('None of these trees are on this site.'); next.trees = t; next.example = false; note = `Loaded ${t.length} trees.` + (bad.place ? ` ${bad.place} skipped: no position on this site.` : '') + (bad.height ? ` ${bad.height} have no height, so 4 m is used.` : '') + (bad.species ? ` ${bad.species} have no known species, so a round crown is assumed.` : ''); }
  if (own) { const of = (l) => fs.filter((f) => f.properties?.layer === l), base = (f) => ({ id: f.properties.uid || uid(), polys: ringsOf(f), ...formOf(f.properties) });
    if (!pts.length && !state.example) next.trees = [];
    next.areas = of('new_planting').map((f) => ({ ...base(f), plant: f.properties.species_id })); next.buildings = buildingsOf(of('building'));
    const beds = of('changed_bed').filter((f) => BED.has(f.properties.uid)); next.swaps = Object.fromEntries(beds.filter((f) => f.properties.species_id !== BED.get(f.properties.uid).plant).map((f) => [f.properties.uid, f.properties.species_id])); next.shapes = Object.fromEntries(beds.filter((f) => f.properties.reshaped).map((f) => [f.properties.uid, { polys: ringsOf(f), ...formOf(f.properties) }])); note = 'Design opened. ' + note; }
  sels = []; commit(() => { state = next; }); renderTodo(); return note;
}
$('open').onclick = () => $('file').click();
$('file').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { say(load(await f.text())); } catch (err) { say(err instanceof SyntaxError ? 'This isn’t a GeoJSON file.' : err.message); } };

// ---- reports
const tip = $('tip'), showTip = (e, t) => { tip.textContent = tr(t); tip.style.display = 'block'; tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = e.clientY + 14 + 'px'; };
$$('[data-tip]').forEach((n) => { n.onmousemove = (e) => showTip(e, n.dataset.tip); n.onmouseleave = () => { tip.style.display = 'none'; }; });
if ($('stock')) { const s = $('stock'), P = JSON.parse(s.dataset.points), c = $('cross'), d = $('dot'); s.onmousemove = (e) => { const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 480, p = P.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a); c.setAttribute('x1', p[0]); c.setAttribute('x2', p[0]); d.setAttribute('cx', p[0]); d.setAttribute('cy', p[1]); c.style.display = d.style.display = 'block'; showTip(e, p[2]); }; s.onmouseleave = () => { c.style.display = d.style.display = tip.style.display = 'none'; }; }

// ---- start
$$('[data-lang]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.lang === LANG); b.onclick = () => b.dataset.lang !== LANG && setLang(b.dataset.lang); });
$('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past); $('finish').onclick = () => finish(); $('in').onclick = () => zoom(1 / 1.5); $('out').onclick = () => zoom(1.5); $('all').onclick = () => { view = [...BOX]; applyView(); };
$$('[data-page]').forEach((b) => b.onclick = () => { const map = b.dataset.page === 'map'; $$('[data-page]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('page-map').hidden = !map; $('page-reports').hidden = map; $$('.acts').forEach((a) => { a.style.visibility = map ? '' : 'hidden'; }); if (map) applyView(); });
$$('[data-side]').forEach((b) => b.onclick = () => side(b.dataset.side)); $$('[data-shade]').forEach((b) => b.onclick = () => { shade = b.dataset.shade; $$('[data-shade]').forEach((x) => x.setAttribute('aria-pressed', x === b)); renderShade(); });
$('time').oninput = renderShade; 'January February March April May June July August September October November December'.split(' ').forEach((n, i) => $('month').append(new Option(tr(n), i))); $('month').value = new Date().getMonth(); $('month').onchange = () => { renderShade(); renderSpot(); };
// On localhost, findings come straight from the phones. Opened as a file, the page shows the last daily run.
let fromPhones = false, TEAM = [], DONE = [];
async function fetchOpen() {
  try {
    const r = await fetch('/open.json'), j = await r.json(); if (!r.ok) throw Error(j.error); fromPhones = true; (j.species || []).forEach(learn); if (!marking && j.planting) { PLANTING = j.planting; renderBeds(); } TEAM = j.team || []; DONE = j.work || []; FIND.splice(0, FIND.length, ...j.findings.filter((f) => BED.has(f.bed_id)).map(placed)); renderTodo(); renderPins(); applyView(); if (!$('spot').contains(document.activeElement)) renderSpot();
    $('note').textContent = tr(`Findings from phones, updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}`);
  } catch (e) { $('note').textContent = tr((fromPhones ? 'Not up to date: ' : 'Showing the last daily run: ') + (e instanceof TypeError || e instanceof SyntaxError ? 'the local site has stopped. Start it again with uv run run.py --site' : e.message)); }
}
let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* start fresh */ }
if (saved?.trees && D.trees && saved.example) { state = upgrade(saved); state.trees = readTrees(D.trees.features)[0]; state.example = false; } // keep what was drawn, replace the example trees
else if (saved?.trees) state = upgrade(saved);
else { if (D.trees) state.trees = readTrees(D.trees.features)[0]; else { state.example = true; state.trees = D.examples.map((t) => { const [x, y] = toXY(t.lon, t.lat); return { id: uid(), x: r2(x), y: r2(y), species: t.species, height: t.height }; }); } if (D.buildings) state.buildings = buildingsOf(D.buildings.features); if (D.design) { try { load(JSON.stringify(D.design)); past = []; } catch { say('data/real/design.geojson could not be read.'); } } }
state.areas = state.areas.filter((a) => !BED.has(a.id)); // saved to the real map from another tab
syncReal();
renderGuide(plant); setTool('select'); renderTodo(); render();
try { const done = JSON.parse(sessionStorage.getItem('saved-beds')); sessionStorage.removeItem('saved-beds'); if (done) { sels = done.ids.filter((id) => BED.has(id)).map((id) => ({ kind: 'bed', id })); if (sels.length) { side('spot'); showPlanting(true); } say(done.text, true); } } catch { /* nothing to tell */ }
// When the map changes size, keep its scale and centre.
let size = null; new ResizeObserver(() => { const r = svg.getBoundingClientRect(); if (!r.width || !r.height) return; if (size && (size[0] !== r.width || size[1] !== r.height)) { const k = Math.max(view[2] / size[0], view[3] / size[1]); view = [view[0] + view[2] / 2 - k * r.width / 2, view[1] + view[3] / 2 - k * r.height / 2, k * r.width, k * r.height]; } size = [r.width, r.height]; applyView(); }).observe(svg);
if (D.live && location.protocol !== 'file:') { fetchOpen(); setInterval(fetchOpen, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) fetchOpen(); }); }
