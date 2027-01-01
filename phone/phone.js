// ==== The phone site: report findings, report them done, and see both on the map. Runs after map.js.
// Everything is saved on the phone first and sent when there is signal. The database keeps the names it always had.
const renderHandles = () => {}, drawDraft = () => {}; // the phone site has no drawing tools
const TO_DB = { action: { repair: 'Perbaiki', clean: 'Bersihkan', add: 'Tambah', prune: 'Pangkas', move: 'Pindahkan' }, priority: { critical: 'Tinggi', necessary: 'Sedang', note: 'Rendah' }, work: { repair: 'Perbaikan', add: 'Tanam' }, job: { water: 'Siram', prune: 'Pangkas', clean: 'Bersihkan', mow: 'Potong rumput', weed: 'Cabut gulma', feed: 'Pupuk', plant: 'Tanam', repair: 'Perbaikan', other: 'Lainnya' } };
const flip = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])), FROM_DB = { action: flip(TO_DB.action), priority: flip(TO_DB.priority), job: flip(TO_DB.job) }, RANK = Object.keys(TO_DB.priority);
const two = (n) => String(n).padStart(2, '0');
const nowIso = (d = new Date()) => { const o = -d.getTimezoneOffset(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${o < 0 ? '-' : '+'}${two(Math.floor(Math.abs(o) / 60))}:${two(Math.abs(o) % 60)}`; };
const SITE_ROOT = new URL('.', location.href).pathname, STORE_AS = SITE_ROOT === '/' ? '' : 'landscape:'; // at <company domain>/landscape the browser storage is shared with other pages
const kept = (k, d) => { try { return JSON.parse(localStorage.getItem(STORE_AS + k)) ?? d; } catch { return d; } }, keep = (k, v) => { try { localStorage.setItem(STORE_AS + k, JSON.stringify(v)); } catch { /* full */ } };
let toastTimer; const toast = (t) => { const n = $('toast'); n.textContent = tr(t); try { n.hidePopover(); if (t) n.showPopover(); } catch { /* older phones show it under a sheet */ } clearTimeout(toastTimer); if (t) toastTimer = setTimeout(() => toast(''), 4000); }; // as a popover it stays above open sheets

// ---- the map's own things, shown but never changed here
const TREE_OF = new Map(), ZONES = new Map(D.beds.map((b) => [clean(b.zone), b.zone]));
for (const f of D.trees?.features || []) { const p = f.properties, [x, y] = toXY(...f.geometry.coordinates), t = { id: p.uid, x: r2(x), y: r2(y), species: SP.has(p.species_id) ? p.species_id : 'unknown-tree', height: p.height || 4, crown: p.crown || null, zone: ZONES.get(clean(p.zone_name)) }; if (t.id) { state.trees.push(t); TREE_OF.set(t.id, t); } }
SP.set('unknown-tree', { id: 'unknown-tree', latin: 'Unknown tree', local: '', kind: 'tree', shape: 'round', crown_ratio: .6, crown_base: .3 }); $('defs').insertAdjacentHTML('beforeend', `<g id="t-unknown-tree">${treeArt({ id: '' })}</g>`);
const toEdge = (polys, p) => inPolys(polys, p) ? 0 : Math.min(...polys.flatMap((poly) => poly[0].map((a, i) => dist(p, nearestOn(p, a, poly[0][(i + 1) % poly[0].length])))));
const smallest = [...D.beds].sort((a, b) => a.area - b.area), bedAt = (p) => smallest.find((b) => inPolys(b.polys, p)), nearBed = (p) => bedAt(p) || D.beds.reduce((a, b) => { const d = toEdge(b.polys, p); return d < a[0] ? [d, b] : a; }, [Infinity, null])[1];
const bedPlace = (b, xy) => ({ kind: 'bed', id: b.id, zone: b.zone, plant: b.plant, xy: xy || middle(b.polys), polys: b.polys, area: b.area });
const treePlace = (t) => ({ kind: 'tree', id: t.id, zone: t.zone || nearBed([t.x, t.y]).zone, plant: t.species, xy: [t.x, t.y] });
const PLACES = [...D.beds.map((b) => bedPlace(b)), ...state.trees.map(treePlace)], PLACE = new Map(PLACES.map((p) => [p.id, p]));
const zonePlace = (z) => ({ kind: 'zone', id: 'zone:' + z, zone: z, text: clean(z) + ' whole zone seluruh zona', polys: D.beds.filter((b) => b.zone === z).flatMap((b) => b.polys) }), ZONE_LIST = [...ZONES.values()].map(zonePlace); for (const z of ZONE_LIST) PLACE.set(z.id, z);
const snap = (polys, q, limit) => { if (inPolys(polys, q)) return q; const n = polys.flatMap((poly) => poly[0].map((a, i) => nearestOn(q, a, poly[0][(i + 1) % poly[0].length]))).reduce((a, x) => dist(x, q) < a[0] ? [dist(x, q), x] : a, [limit, null]); return n[1]; }; // a point just outside goes to the edge
const textOf = (p) => { const s = speciesOf(p.plant); return clean([s.latin, s.local, s.also, p.zone].join(' ')); }; for (const p of PLACES) p.text = textOf(p);

state.buildings = buildingsOf(D.buildings?.features);

// ---- position
let me = null, watching = false; const listeners = new Set();
function locate() {
  if (watching || !navigator.geolocation) return; watching = true;
  navigator.geolocation.watchPosition((p) => { me = { xy: toXY(p.coords.longitude, p.coords.latitude), acc: p.coords.accuracy, at: Date.now() }; drawMe(); listeners.forEach((f) => f()); }, (e) => { if (e.code === 1) { watching = false; me = null; drawMe(); listeners.forEach((f) => f()); } }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
}
const onSite = () => me && me.acc < 60 && Date.now() - me.at < 120000 && me.xy[0] > BOX[0] - 60 && me.xy[1] > BOX[1] - 60 && me.xy[0] < BOX[0] + BOX[2] + 60 && me.xy[1] < BOX[1] + BOX[3] + 60;
const away = (p) => p.polys ? toEdge(p.polys, me.xy) : dist(p.xy, me.xy);
const gpsSpot = (p) => p.kind === 'bed' && onSite() ? snap(p.polys, me.xy, 8) : null;
function drawMe() { const q = picking?.spot ? picking.xy : shown?.tapped, k = unit(); $('g-me').replaceChildren(...(q ? [el('path', { d: `M${q[0]} ${q[1]}l${-9 * k} ${-14 * k}a${10.5 * k} ${10.5 * k} 0 1 1 ${18 * k} 0z`, fill: '#0066cc', stroke: '#fff', 'stroke-width': 2 * k, 'pointer-events': 'none' }), el('circle', { cx: q[0], cy: q[1] - 19 * k, r: 4 * k, fill: '#fff', 'pointer-events': 'none' })] : []), ...(me ? [el('circle', { cx: me.xy[0], cy: me.xy[1], r: me.acc, fill: '#0066cc', 'fill-opacity': .12, 'pointer-events': 'none' }), el('circle', { cx: me.xy[0], cy: me.xy[1], r: 7 * unit(), fill: '#0066cc', stroke: '#fff', 'stroke-width': 2.5 * unit(), 'pointer-events': 'none' })] : [])); }

// ---- records waiting on this phone. The same store as before, so nothing that was waiting is lost.
const Q = { open() { return this.db ||= new Promise((yes, no) => { const r = indexedDB.open('lanskap', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' }); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }); },
  async run(mode, fn) { const db = await this.open(); return new Promise((yes, no) => { const t = db.transaction('q', mode), r = fn(t.objectStore('q')); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); }); },
  put(...items) { return this.run('readwrite', (s) => items.map((i) => s.put(i)).at(-1)); }, drop(id) { return this.run('readwrite', (s) => s.delete(id)); }, all() { return this.run('readonly', (s) => s.getAll()); } };
const REFUSED = { not_registered: 'You aren’t registered for this site. Ask the manager to add you.', forbidden: 'Your account can’t do this.', too_large: 'This photo is too large.' };
let link = 'ok'; // ok, offline, out (signed out) or trouble (the server has a problem)
async function api(action, data = {}) {
  let r, j; try { r = await fetch(SITE_ROOT + 'api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }), redirect: 'manual' }); } catch { link = 'offline'; throw Error('No signal'); }
  if (r.type === 'opaqueredirect' || r.status === 401) { link = 'out'; throw Error('Signed out'); }
  try { j = await r.json(); } catch { link = 'trouble'; throw Error('The server isn’t answering'); }
  if (j.ok) { link = 'ok'; return j; }
  if (r.status >= 500 || /^backend|^server/.test(j.error)) { link = 'trouble'; throw Error('The server isn’t answering'); }
  link = 'ok'; throw Object.assign(Error(REFUSED[j.error] || j.error || 'Refused'), { refused: true, code: j.error });
}
let sending = null, again = false;
function send() { if (sending) { again = true; return sending; } return sending = (async () => {
  try { for (const it of (await Q.all()).sort((a, b) => a.created.localeCompare(b.created))) { if (it.err) continue; try { await api('sync', { id: it.id, type: it.type, data: it.data }); await Q.drop(it.id); } catch (e) { if (!e.refused) break; await Q.put({ ...it, err: e.message }); } } }
  catch { link = 'trouble'; } finally { sending = null; }
  await showState(); if (again) { again = false; return send(); } })(); }
async function showState() {
  const all = await Q.all().catch(() => []), main = all.filter((i) => i.type !== 'foto' && !i.id.startsWith('SL-')).length || all.length, bad = all.some((i) => i.err), b = $('state');
  b.textContent = tr(link === 'out' ? 'Sign in again' : bad ? 'Not accepted' : main ? `${main} waiting${link === 'offline' ? ' for signal' : ''}` : { ok: 'All sent', offline: 'No signal', trouble: 'Server problem' }[link]); b.className = link === 'out' || main ? 'wait' : '';
}
$('state').onclick = async () => {
  if (link === 'out') return location.reload(); const all = await Q.all().catch(() => []);
  const label = (i) => ({ foto: 'Photo', masalah: i.data.status === 'Selesai' ? 'Report done' : i.id.startsWith('ME-') ? 'Change to a finding' : 'Finding', aktivitas: 'Work', absensi: 'Team', pekerja: 'Team list', spesies: 'New plant', tanam: 'Planting status' })[i.type] || 'Record', where = (i) => { const p = PLACE.get(i.data.kode_tanaman || i.data.kode_bedeng); return p ? ' · ' + p.zone : ''; };
  sheet('Waiting to be sent', all.length ? h('div', 'group', ...all.map((i) => { const row = h('div', 'job', h('div', '', h('span', '', label(i) + where(i)), h('span', 'soft', i.created.slice(0, 16).replace('T', ' ')), i.err ? h('span', 'bad', i.err) : ''));
    if (i.err) row.append(button('Try again', async () => { await Q.put({ ...i, err: '' }); $('sheet').close(); send(); }), button('Delete', async () => { if (!confirm(tr('Delete this record? It has not been sent.'))) return; await Q.drop(i.id); $('sheet').close(); showState(); loadFindings(); })); return row; })) : h('p', 'empty', 'Everything on this phone has been sent.'), button('Send now', () => { $('sheet').close(); refresh(); }, 'wide gap'),
    who ? h('p', 'soft gap', 'Signed in as ' + who.name) : '', h('div', 'field', 'Language', seg('Language', [['en', 'English'], ['id', 'Indonesia']], LANG, (l) => { if (l !== LANG && (!(addForm?.where.get() || addForm?.photos?.length) || confirm(tr('The report you are filling in will be lost. Change the language?')))) setLang(l); })),
    button('Sign out', () => signOut(), 'wide gap'));
};
async function signOut() { // what waits here would be sent under the next person's name, so it goes first
  if ((await Q.all().catch(() => [1])).length) return toast('Some records haven’t been sent yet. Send them first, then sign out.');
  try { const r = await fetch(SITE_ROOT + 'signout', { method: 'POST' }); if (!r.ok) throw 0; } catch { return toast('No signal. Try again later.'); }
  for (const k of ['who', 'staff', 'temuan', 'temuanSelesai', 'finished', 'team', 'planting']) localStorage.removeItem(STORE_AS + k); location.replace(SITE_ROOT);
}

// ---- who is signed in, and the open findings
let who = kept('who', null), OLD = kept('old-places', {}), OLD_ZONE = kept('old-zones', {});
const average = (ring) => [0, 1].map((k) => ring.reduce((t, q) => t + q[k], 0) / ring.length), MIDDLES = D.beds.map((b) => [average(b.polys[0][0]), b.id]);
const canReport = () => !who || ['admin', 'lead', 'kru'].includes(who.role), ready = () => who?.db >= 2, canSee = () => !who || who.role !== 'kru' || ready(), leads = () => ['admin', 'lead'].includes(who?.role), canTeam = () => ready() && canReport();
kept('plants', []).forEach(learn); // plants added since this version was published
async function hello() {
  const b = await api('bootstrap'); who = { role: b.user.peran, name: b.user.nama, code: b.user.kode, db: b.db || 1 }; keep('who', who); keep('staff', b.staff.filter((x) => x.p !== 'bod').map((x) => ({ k: x.k, n: x.n })));
  const plants = (b.species || []).map(checked).filter(Boolean); plants.forEach(learn); keep('plants', [...plants, ...kept('plants', []).filter((x) => !plants.some((y) => y.id === x.id))]); notice = !ready() && leads() ? 'Some features are waiting for the database update: editing, exact spots on every phone, new plants and the team page.' : who.db < 3 && leads() ? 'Planting status is waiting for the database update.' : '';
  // Records from before both sites shared one map use older codes. They are matched by position.
  OLD = {}; OLD_ZONE = Object.fromEntries((b.zones || []).filter((z) => z.n).map((z) => [z.k, z.n]));
  for (const p of b.plants) { if (PLACE.has(p.k) || p.la == null) continue; const q = toXY(+p.lo, +p.la), t = state.trees.find((x) => Math.hypot(x.x - q[0], x.y - q[1]) < 2); OLD[p.k] = t ? t.id : nearBed(q)?.id; }
  for (const x of b.beds) { if (PLACE.has(x.k)) continue; try { const g = JSON.parse(x.g), c = toXY(...average((g.type === 'Polygon' ? g.coordinates : g.coordinates[0])[0].slice(0, -1))), near = MIDDLES.reduce((a, y) => dist(c, y[0]) < a[0] ? [dist(c, y[0]), y[1]] : a, [5, null]); OLD[x.k] = near[1] || bedAt(c)?.id; } catch { /* no outline */ } }
  keep('old-zones', OLD_ZONE); keep('old-places', OLD);
  if (b.planting) { keep('planting', b.planting); await loadPlanting(); }
}
// Planting status: what the database said last, with the marks still waiting on this phone on top.
async function loadPlanting() {
  const now = { ...kept('planting', {}) }; for (const q of (await Q.all().catch(() => [])).filter((q) => q.type === 'tanam' && !q.err).sort((a, b) => a.data.waktu.localeCompare(b.data.waktu))) now[q.data.kode_bedeng] = { s: q.data.status, p: q.data.prioritas };
  PLANTING = Object.fromEntries(Object.entries(now).map(([id, x]) => [id, { status: x.s, priority: FROM_DB.priority[x.p] || '' }])); renderBeds(); if (shown && planting) showPlace(shown);
}
const canMark = () => who?.db >= 3 && canReport();
async function markBed(id, status, priority) {
  const e = entry('tanam', { waktu: new Date().toISOString(), kode_bedeng: id, status, prioritas: status === 'not_planted' ? TO_DB.priority[priority] : null }); try { await Q.put(e); } catch { return toast('Not saved: this phone has no space left.'); }
  await loadPlanting(); showState(); await send(); if (!(await Q.all().catch(() => [e])).some((q) => q.id === e.id)) { keep('planting', { ...kept('planting', {}), [id]: { s: status, p: e.data.prioritas } }); } await loadPlanting(); showState();
}
const checked = (s) => /^x[a-z0-9]{8,20}$/.test(s?.id) && s.latin ? { ...s, color: /^#[0-9a-f]{6}$/.test(s.color) ? s.color : '#4c8a5b' } : null; // it came from a form
const doneHere = () => kept('temuanSelesai', []);
const photoList = (i) => (i.foto || []).map((x) => typeof x === 'string' ? { link: x } : x); // {id, link}, or only a link before the database update
function finding(i, waiting) { // from the database's words to the ones on screen
  const code = i.kode_tanaman || i.kode_bedeng, p = PLACE.get(code) || PLACE.get(OLD[code]), toCode = /\[([^\]]+)\]/.exec(i.catatan || '')?.[1], to = PLACE.get(toCode) || PLACE.get(OLD[toCode]), at = new Date(i.dibuka), day = (d) => new Date(d).setHours(0, 0, 0, 0), action = FROM_DB.action[i.jenis_masalah], own = i.lat != null ? toXY(+i.lon, +i.lat) : null;
  return { id: i.masalah_id, raw: i, waiting, action: action || 'repair', priority: FROM_DB.priority[i.prioritas] || 'necessary', zone_name: p?.zone || OLD_ZONE[i.zona] || i.zona || 'Place not on this map', plant: p?.plant, to_zone: action === 'move' && to?.zone, to_plant: to?.plant, place: p, bed_id: p?.kind === 'bed' ? p.id : null, tree_id: p?.kind === 'tree' ? p.id : null, spot: own, xy: own || p?.xy, add_plant: action === 'add' ? i.spesies : null,
    note: [action ? '' : i.jenis_masalah, (i.catatan || '').replace(/\s*(Pindah ke:[^[]*)?\[[^\]]*\]\.?/g, '').trim()].filter(Boolean).join('. '), photos: photoList(i), at, found_at: at.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }), days_open: Math.round((day(Date.now()) - day(at)) / 864e5) };
}
let loaded = false; const queuePhotos = (queue) => new Map(queue.filter((q) => q.type === 'foto' && q.data.dataUrl).map((q) => [q.id, { id: q.id, link: q.data.dataUrl }]));
async function loadFindings(ask) {
  let list = kept('temuan', []); if (ask && canSee()) { try { list = (await api('issues')).issues; keep('temuan', list); loaded = true; } catch { /* the kept list */ } }
  const queue = (await Q.all().catch(() => [])).sort((a, b) => a.created.localeCompare(b.created)), local = queuePhotos(queue), mine = queue.filter((q) => q.type === 'masalah'), over = mine.filter((q) => q.data.status === 'Selesai'), refused = new Set(over.filter((q) => q.err).map((q) => q.data.masalah_id));
  const done = new Set([...doneHere(), ...over.map((q) => q.data.masalah_id)].filter((k) => !refused.has(k))), rows = new Map(list.map((i) => [i.masalah_id, [i, false]]));
  for (const q of mine) { if (q.data.status === 'Selesai') continue; const old = rows.get(q.data.masalah_id)?.[0], known = photoList(old || {}); // new ones and changes that are still on this phone
    rows.set(q.data.masalah_id, [{ ...q.data, dibuka: old?.dibuka || q.data.waktu, foto: (q.data.foto_ids || '').split(',').filter(Boolean).map((k) => local.get(k) || known.find((x) => x.id === k)).filter(Boolean) }, true]); }
  const all = [...rows.values()].map(([i, w]) => finding(i, w)).filter((f) => !done.has(f.id));
  FIND.splice(0, FIND.length, ...all.sort((a, b) => RANK.indexOf(a.priority) - RANK.indexOf(b.priority) || a.at - b.at)); renderTodo(); renderPins(); applyView(); if (shown) showPlace(shown);
}
async function refresh() { await send(); try { await hello(); renderTabs(); } catch (e) { if (e.refused) notice = e.message; } await loadFindings(true); if (page === 'team') loadTeam(true); showState(); }

// ---- pages
const TABS = { todo: ['To do', '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'], add: ['Add', '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'], map: ['Map', '<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>'], team: ['Team', '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3.5 2.5-5.5 5.5-5.5s5.5 2 5.5 5.5M15.5 5.3a3 3 0 010 5.4M17 13.8c2.2.6 3.5 2.5 3.5 5.2"/>'] };
let page = 'todo', notice = '', picking = null, shown = null;
function renderTabs() { $('tabs').replaceChildren(...Object.entries(TABS).filter(([k]) => k === 'map' || (k === 'todo' ? canSee() : k === 'team' ? canTeam() : canReport())).map(([k, [name, d]]) => { const b = button('', () => { if (k !== 'map') picking = null; go(k); }); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${tr(name)}`; if (k === page) b.setAttribute('aria-current', 'page'); return b; })); }
function go(k) { page = k; for (const n in TABS) $('page-' + n).hidden = n !== k; renderTabs(); if (k === 'add' || k === 'map') locate(); if (k === 'team') { renderTeam(); loadTeam(true); } if (k === 'map') { showPlace(null); applyView(); } if (k === 'todo') loadFindings(true).then(showState); }
const plantLine = (id) => id ? nameOf(speciesOf(id)) : '', row = (f, fn, withPlace = true) => { const b = button('', fn, 'job'), d = h('div', '', h('span', '', h('b', '', ACTION_NAME[f.action]), withPlace ? ' · ' + f.zone_name : ''), withPlace ? h('span', '', plantLine(f.plant)) : ''); if (f.to_zone) d.append(h('span', '', 'To ' + f.to_zone + ', ', plantLine(f.to_plant))); if (f.add_plant) d.append(h('span', '', 'Plant: ', plantLine(f.add_plant))); if (f.note) d.append(h('span', '', f.note)); d.append(h('span', 'soft', f.waiting ? 'Not sent yet' : f.closed || foundText(f))); b.append(key(f.priority), d); return b; };
const ACTION_NAME = { repair: 'Repair', clean: 'Clean', add: 'Add plants', prune: 'Prune', move: 'Move' };
function renderTodo() {
  const box = $('page-todo'), rows = FIND.filter((f) => !hidden.has(f.priority)); box.replaceChildren(); if (notice) box.append(h('p', 'notice', notice)); if (link === 'offline') box.append(h('p', 'notice', 'No signal. This is the last list this phone received.'));
  const f = h('div', 'filters', ...Object.entries(D.priorities).map(([p, name]) => { const b = button('', () => { if (!hidden.delete(p)) hidden.add(p); renderTodo(); renderPins(); applyView(); }); b.append(key(p), `${name} ${FIND.filter((x) => x.priority === p).length}`); b.setAttribute('aria-pressed', !hidden.has(p)); return b; }));
  box.append(h('h2', '', 'Open findings'), f, rows.length ? h('div', 'group', ...rows.map((x) => row(x, () => details(x)))) : h('p', 'empty', FIND.length ? 'No findings with these priorities.' : loaded || link === 'offline' ? 'Nothing open.' : 'Loading'));
  if (ready()) box.append(button('Finished in the last 14 days', showFinished, 'wide gap'));
}

// ---- sheets
function sheet(title, ...kids) { const s = $('sheet'); s.replaceChildren(h('div', 'in', h('div', 'top', h('h2', '', title), button('Close', () => s.close())), ...kids)); if (!s.open) s.showModal(); s.scrollTop = 0; }
$('sheet').onclick = (e) => { if (e.target === $('sheet')) $('sheet').close(); };
const summary = (f) => { const d = h('div', 'info', h('span', '', key(f.priority), ' ', h('b', '', ACTION_NAME[f.action]), ' · ' + f.zone_name), h('span', '', plantLine(f.plant))); if (f.to_zone) d.append(h('span', '', 'To ' + f.to_zone + ', ', plantLine(f.to_plant))); if (f.add_plant) d.append(h('span', '', 'Plant: ', plantLine(f.add_plant))); if (f.note) d.append(h('span', '', f.note)); d.append(h('span', 'soft', f.waiting ? 'Not sent yet' : f.closed || foundText(f))); return d; };
const photoUrl = (u) => { const p = /\/object\/(?:public\/)?foto\/(.+)$/.exec(u); return p ? SITE_ROOT + 'api/photo/' + p[1] : u; };
const pictures = (list) => list.map((x) => { const i = h('img', 'big-photo'); i.src = photoUrl(x.link); i.alt = tr('Photo'); i.onerror = () => i.replaceWith(h('p', 'soft', 'The photo can’t be shown right now.')); return i; });
function details(f) {
  const edit = canReport() && (ready() || f.waiting) && f.photos.every((x) => x.id);
  sheet('Finding', summary(f), ...pictures(f.photos), canReport() ? button('Report done', () => reportDone(f), 'main wide') : '',
    edit ? h('div', 'pair', button('Add photos', () => addPhotos(f)), button('Edit', () => { $('sheet').close(); renderAdd('finding', f.place && { ...f.place, tapped: f.place.kind === 'bed' ? f.spot : null }, f); go('add'); $('page-add').scrollTop = 0; })) : '', f.xy ? button('Show on map', () => { $('sheet').close(); picking = null; go('map'); goNear(f.xy); if (f.place) showPlace(f.spot && f.place.kind === 'bed' ? { ...f.place, tapped: f.spot } : f.place); }, 'wide gap') : '');
}
// An edit is a new record with everything the finding says now. The old ones stay in the database.
const FIELDS = ['masalah_id', 'kode_tanaman', 'kode_bedeng', 'zona', 'jenis_masalah', 'prioritas', 'catatan', 'lat', 'lon', 'spesies', 'foto_ids'];
const editEntry = (f, changes) => entry('masalah', { ...Object.fromEntries(FIELDS.map((k) => [k, f.raw[k] ?? null])), status: f.raw.status || 'Baru', ...changes, waktu: nowIso() }, 'ME-' + crypto.randomUUID());
const idsOf = (list) => list.map((x) => x.id).join(',');
function addPhotos(f) {
  const photos = [], b = button('Save photos', () => { if (!photos.length) return toast('Take or choose a photo first.'); save(b, [...photoEntries(photos, f.place, 'masalah'), editEntry(f, { foto_ids: idsOf([...f.photos, ...photos]) })], () => { $('sheet').close(); toast('Photos added.'); loadFindings(); }); }, 'main wide');
  sheet('Add photos', summary(f), photoBox('New photos', photos), b);
}
async function showFinished() {
  sheet('Finished', h('p', 'empty', 'Loading')); let list; try { list = (await api('recent')).recent; keep('finished', list); } catch { list = kept('finished', []); } if (!$('sheet').open) return;
  const rows = list.map((i) => ({ ...finding(i), closed: `Done ${dayName(i.ditutup)}`, work: i.kerja })), open = (f) => { const w = f.work, m = w && facts(w); sheet('Finished', summary(f), ...pictures(f.photos), h('h2', 'after', 'Work done'), w ? h('div', 'info', h('span', '', [w.durasi_menit ? `${+w.durasi_menit} min` : '', m.people ? `${m.people} ${+m.people === 1 ? 'person' : 'people'}` : '', w.jumlah ? `${+w.jumlah} plants or polybags` : ''].filter(Boolean).join(' · ') || 'No details filled in'), w.catatan ? h('span', '', w.catatan) : '', h('span', 'soft', 'By ' + (w.oleh || 'unknown'))) : h('p', 'soft', 'Closed without a report.'), ...(w ? pictures(photoList(w)) : []), canReport() && w ? button('Edit report or add photos', () => reportDone(f, w), 'main wide') : ''); };
  sheet('Finished in 14 days', rows.length ? h('div', 'group', ...rows.map((f) => row(f, () => open(f)))) : h('p', 'empty', 'Nothing finished yet.'));
}
const dayName = (t) => new Date(t).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }), hour = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
const facts = (w) => Object.fromEntries((w.produk || '').split(';').filter((x) => x.includes('=')).map((x) => x.split('=')));
const input = (label, value = '') => { const i = h('input'); Object.assign(i, { type: 'text', inputMode: 'numeric', autocomplete: 'off', value: value ? +value : '' }); return [h('label', 'field', label, i), () => { const v = parseFloat(i.value.replace(/[.\s](?=\d{3}\b)/g, '').replace(',', '.')); return v > 0 ? v : ''; }, i]; };
const noteBox = (text = '') => { const t = h('textarea'); t.rows = 2; t.value = text; t.maxLength = 500; return [h('label', 'field', 'Note (optional)', t), () => t.value.trim().replace(/[[\]]/g, '')]; };
async function shrink(file) { const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = h('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .72); }
function photoBox(label, list) { // list holds new photos {id, url} and saved ones {id, link}
  const camera = h('input'), album = h('input'), prev = h('div', 'photos'); for (const f of [camera, album]) Object.assign(f, { type: 'file', accept: 'image/*', hidden: true }); camera.setAttribute('capture', 'environment'); album.multiple = true;
  const paint = () => prev.replaceChildren(...list.map((p, i) => { const b = button('', () => { if (p.link && !confirm(tr('Remove this photo from the report?'))) return; list.splice(i, 1); paint(); }), im = h('img'); im.src = p.url || photoUrl(p.link); im.alt = ''; b.setAttribute('aria-label', tr('Remove photo ' + (i + 1))); b.append(im); return b; }));
  camera.onchange = album.onchange = async (e) => { const files = [...e.target.files]; for (const f of files) { if (list.length >= 12) { toast('12 photos is the most for one report.'); break; } try { list.push({ id: crypto.randomUUID(), url: await shrink(f) }); paint(); } catch { toast('That photo could not be read.'); } } e.target.value = ''; };
  paint(); return h('div', 'field', label, camera, album, h('div', 'pair', button('Take a photo', () => camera.click()), button('Choose photos', () => album.click())), prev);
}
const target = (p) => ({ kode_tanaman: p?.kind === 'tree' ? p.id : null, kode_bedeng: p?.kind === 'bed' ? p.id : null, zona: p?.zone || null }), entry = (type, data, id = crypto.randomUUID()) => ({ id, type, data, created: nowIso(), err: '' });
const photoEntries = (list, p, kind) => list.filter((x) => x.url).map((x) => entry('foto', { dataUrl: x.url, waktu: nowIso(), ...target(p), jenis_foto: kind }, x.id)), extras = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${v}`).join(';');
async function save(b, items, after) { b.disabled = true; try { await Q.put(...items); } catch { b.disabled = false; return toast('Not saved: this phone has no space left.'); } after(); showState(); send().then(() => loadFindings(true)).then(showState); }

function reportDone(f, was) {
  const old = was ? facts(was) : {}, [mBox, minutes] = input('Minutes', was?.durasi_menit), people = peopleBox((old.who || '').split(',').filter(Boolean), old.people), photos = was ? photoList(was) : [], [nBox, note] = noteBox(was?.catatan || ''), kids = [mBox], get = {};
  const more = (k, label, v) => { const [n, g] = input(label, v); kids.push(n); get[k] = g; };
  if (f.action === 'prune') more('bags', 'Polybags made from the cuttings', was?.jumlah); if (f.action === 'move') more('bags', 'Plants moved', was?.jumlah); if (f.action === 'add') { more('bags', 'Plants taken from the nursery', was?.jumlah); more('bought', 'Plants bought', old.bought); more('cost', 'Cost of plants bought, in rupiah', old.cost); }
  const b = button(was ? 'Save changes' : 'Report done', () => {
    const base = { waktu: was ? nowIso(new Date(was.waktu)) : nowIso(), foto_ids: idsOf(photos), catatan: note(), ...(f.place ? target(f.place) : { kode_tanaman: f.raw.kode_tanaman, kode_bedeng: f.raw.kode_bedeng, zona: f.raw.zona }) }, bags = get.bags?.() || '';
    const safe = /^[A-Za-z0-9-]{8,60}$/.test(f.id), id = (k) => safe ? k + f.id : crypto.randomUUID(); // the same IDs each time, so a finding can't be closed twice
    const work = { ...base, jenis_aktivitas: TO_DB.work[f.action] || TO_DB.action[f.action], jumlah: bags, satuan: bags ? 'polybag' : '', durasi_menit: minutes(), produk: extras({ ...people.get(), bought: get.bought?.(), cost: get.cost?.() }) }, shots = photoEntries(photos, f.place, 'standar');
    if (was) return save(b, [...shots, entry('aktivitas', { ...work, koreksi_dari: was.id })], () => { $('sheet').close(); toast('Report changed.'); });
    save(b, [...shots, entry('aktivitas', work, id('SL-')), entry('masalah', { ...base, masalah_id: f.id, jenis_masalah: f.raw.jenis_masalah, prioritas: f.raw.prioritas, status: 'Selesai' }, id('SM-'))],
      () => { keep('temuanSelesai', [...doneHere(), f.id].slice(-300)); $('sheet').close(); toast('Reported done.'); loadFindings(); });
  }, 'main wide');
  sheet(was ? 'Edit report' : 'Report done', summary(f), people.box, ...kids, photoBox('Photos after (optional)', photos), nBox, b);
}
// Who did the work: names from the team, or only a number.
function peopleBox(chosen = [], count = '') {
  const staff = canTeam() ? kept('staff', []) : [], on = new Set(chosen.length ? chosen : who?.role === 'kru' && !count ? [who.code] : []), [nBox, number, field] = input('Number of people', count || on.size), names = h('div', 'chips');
  const paint = () => names.replaceChildren(...staff.map((w) => { const b = button(w.n, () => { if (!on.delete(w.k)) on.add(w.k); if (on.size) field.value = on.size; paint(); }); b.setAttribute('aria-pressed', on.has(w.k)); return b; })); paint();
  return { box: staff.length ? h('div', 'field', 'Who worked', names, nBox) : nBox, get: () => ({ people: Math.max(on.size, number() || 0) || '', who: [...on].join(',') }) };
}

// ---- choosing a place: nearest first, by name, or on the map
function placePicker(label, { trees = true, zones = false, onset } = {}) {
  let place = null; const box = h('div', 'field'), search = h('input'), list = h('div', 'group pick'), all = [...(zones ? ZONE_LIST : []), ...PLACES.filter((p) => trees || p.kind === 'bed')], spot = h('div', ''); search.placeholder = tr('Search plant or zone'); search.type = 'search'; search.setAttribute('aria-label', tr(label + ': search plant or zone')); search.autocomplete = 'off';
  const line = (p) => p.kind === 'zone' ? h('div', '', h('span', '', p.zone), h('span', 'soft', 'Whole zone')) : h('div', '', h('span', '', plantLine(p.plant)), h('span', 'soft', [p.zone, p.area ? Math.round(p.area) + ' m²' : 'Tree', onSite() ? Math.round(away(p)) + ' m away' : ''].filter(Boolean).join(' · ')));
  const rows = () => { if (!box.isConnected) return; if (place) return paintSpot(); const words = clean(search.value).split(/\s+/).filter(Boolean); let hits = all.filter((p) => words.every((w) => p.text.includes(w))); if (onSite()) hits = hits.map((p) => [p.kind === 'zone' ? words.length ? -1 : 1e9 : away(p), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); else if (!words.length) hits = zones ? ZONE_LIST : []; const more = hits.length, top = words.length || !onSite() ? 12 : 3; hits = hits.slice(0, top);
    list.replaceChildren(...hits.map((p) => { const b = button('', () => set(p), 'job'); b.append(p.kind === 'zone' ? '' : swatch(speciesOf(p.plant)), line(p)); return b; }), ...(words.length && more > 12 ? [h('p', 'soft empty', `${more - 12} more. Type more, or choose on the map.`)] : words.length && !more ? [h('p', 'empty', 'No match')] : [])); list.hidden = !list.children.length; };
  function paintSpot() { // in a large bed, the bed alone doesn't say where
    if (place.kind !== 'bed') return spot.replaceChildren(); const g = !place.tapped && !place.fixed && gpsSpot(place);
    spot.replaceChildren(h('p', place.tapped ? 'ok' : 'soft', place.tapped ? 'Exact spot marked' : g ? `Your position is used as the spot, give or take ${Math.max(1, Math.round(me.acc))} m` : 'No exact spot yet'), button(place.tapped ? 'Move the spot' : 'Mark the exact spot', () => { const p = place; picking = { spot: true, place: p, xy: p.tapped || g || null, done: (q) => { picking = null; go('add'); set({ ...p, tapped: q }); } }; go('map'); goTo(p.polys); if (picking.xy) goNear(picking.xy); }, 'wide'));
  }
  const paint = () => { if (place) { const c = h('div', 'chosen', line(place), button('Change', () => set(null))); box.replaceChildren(tr(label), c, spot); return paintSpot(); }
    box.replaceChildren(tr(label), search, list, button('Choose on the map', () => { picking = { trees, zones, label, done: (p) => { picking = null; go('add'); set(p); } }; go('map'); if (onSite()) goNear(me.xy); }, 'wide')); rows(); };
  function set(p) { place = p; if (!p) search.value = ''; paint(); onset?.(p); } search.oninput = rows; listeners.add(() => { if (!search.value) rows(); }); paint();
  return { box, get: () => place, set, paint: rows, spot: () => place?.tapped || (place && !place.fixed && gpsSpot(place)) || null };
}
// Which plant to add. One that isn't in the list can be added right here.
function plantPicker(label, id) {
  let plant = id && SP.has(id) ? speciesOf(id) : null; const box = h('div', 'field'), search = h('input'), list = h('div', 'group pick'); search.type = 'search'; search.placeholder = tr('Search Latin or local name'); search.setAttribute('aria-label', tr(label)); search.autocomplete = 'off';
  const rows = () => { const t = clean(search.value), hits = t ? [...PLANTS, ...TREES].filter((s) => clean([s.latin, s.local, s.also].join(' ')).includes(t)).slice(0, 6) : []; list.replaceChildren(...hits.map((s) => { const b = button('', () => set(s), 'job'); b.append(swatch(s), h('div', '', h('span', '', nameOf(s)))); return b; }));
    if (t && ready() && !hits.some((s) => clean(s.latin) === t || clean(s.local) === t)) list.append(button(`Add “${search.value.trim()}” as a new plant`, () => sheet('New plant', plantForm(search.value.trim(), 'shrubs', async (s, isNew) => { if (isNew) { learn(s); keep('plants', [...kept('plants', []), s]); const { id: key, ...data } = s; try { await Q.put(entry('spesies', { plant: data }, key)); } catch { return toast('Not saved: this phone has no space left.'); } send().then(showState); } $('sheet').close(); toast(isNew ? 'Plant added.' : 'This plant is already in the list.'); set(s); })), 'job new')); list.hidden = !list.children.length; };
  const paint = () => { if (plant) { const c = h('div', 'chosen', h('div', '', nameOf(plant)), button('Change', () => set(null))); return box.replaceChildren(tr(label), c); } box.replaceChildren(tr(label), search, list); rows(); };
  function set(s) { plant = s; if (!s) search.value = ''; paint(); } search.oninput = rows; paint(); return { box, get: () => plant };
}
const one = (label, items, value, onpick, cls) => { const d = h('div', cls); const paint = () => d.replaceChildren(...items.map(([v, t, k]) => { const b = button('', () => { value = v; paint(); onpick?.(v); }); if (k) b.append(key(k)); b.append(tr(t)); b.setAttribute('aria-pressed', v === value); return b; })); paint(); d.setAttribute('role', 'group'); d.setAttribute('aria-label', tr(label)); return [d, () => value]; };
let addForm = null;
function renderAdd(kind = 'finding', at, edit) { // edit: a finding, or a piece of work, to change
  const box = $('page-add'); listeners.clear(); box.replaceChildren(); const work = kind === 'work', openHere = h('div', ''), where = placePicker('Where', { zones: work, onset: work && !edit ? (p) => paintOpen(p) : null }), body = h('div', ''), leave = () => { renderAdd(); go(work ? 'team' : 'todo'); }; addForm = { kind, where, edit };
  if (edit) box.append(h('div', 'head', h('h2', '', work ? 'Edit work' : 'Edit finding'), button('Cancel', leave))); else box.append(one('What to add', [['finding', 'Finding'], ['work', 'Work done']], kind, (k) => renderAdd(k, k === 'finding' && where.get()?.kind === 'zone' ? null : where.get()), 'seg')[0]);
  box.append(where.box, openHere, body); const photos = edit ? [...(edit.photos || photoList(edit))] : []; addForm.photos = photos;
  const spotOf = () => { const q = where.spot(); if (!q) return { lat: null, lon: null }; const [lon, lat] = toLL(q); return { lat, lon }; };
  function paintOpen(p) { const list = p && p.kind !== 'zone' ? FIND.filter((f) => f.place?.id === p.id) : []; openHere.replaceChildren(...(list.length ? [h('div', 'field', 'Open here. Tap one if this work finishes it.', h('div', 'group', ...list.map((f) => row(f, () => reportDone(f), false))))] : [])); }
  if (work) {
    const old = edit ? facts(edit) : {}, people = peopleBox((old.who || '').split(',').filter(Boolean), old.people), [mBox, minutes] = input('Minutes', edit?.durasi_menit), amounts = h('div', ''), [nBox, note] = noteBox(edit?.catatan || ''); let get = {};
    const [kBox, job] = one('What was done', Object.entries(D.work), edit ? FROM_DB.job[edit.jenis_aktivitas] || 'other' : null, (k) => ask(k, true), 'chips');
    const ask = (k, fresh) => { get = {}; const n = (key, label, v) => { const [f, g] = input(label, fresh ? '' : v); get[key] = g; return f; }; amounts.replaceChildren(...({ water: () => [n('amount', 'Litres', edit?.jumlah)], prune: () => [n('amount', 'Polybags made from the cuttings', edit?.jumlah)], plant: () => [n('amount', 'Plants taken from the nursery', edit?.jumlah), n('bought', 'Plants bought', old.bought), n('cost', 'Cost of plants bought, in rupiah', old.cost)] }[k]?.() || [])); }; if (edit) ask(job());
    const b = button(edit ? 'Save changes' : 'Save work', () => { const p = where.get(), k = job(); if (!p) return toast('Choose where first.'); if (!k) return toast('Choose what was done.'); const amount = get.amount?.() || '';
      const data = { waktu: edit ? nowIso(new Date(edit.waktu)) : nowIso(), jenis_aktivitas: edit && FROM_DB.job[edit.jenis_aktivitas] === k ? edit.jenis_aktivitas : TO_DB.job[k], jumlah: amount, satuan: amount ? k === 'water' ? 'liter' : 'polybag' : '', durasi_menit: minutes(), produk: extras({ ...people.get(), bought: get.bought?.(), cost: get.cost?.() }), catatan: note(), foto_ids: idsOf(photos), ...target(p), ...spotOf(), ...(edit ? { koreksi_dari: edit.id } : {}) };
      save(b, [...photoEntries(photos, p, 'standar'), entry('aktivitas', data)], () => { toast(edit ? 'Work changed.' : 'Work saved.'); if (edit) return leave(); renderAdd('work'); box.scrollTop = 0; }); }, 'main wide');
    body.append(h('div', 'field', 'What was done', kBox), amounts, people.box, mBox, photoBox('Photos (optional)', photos), nBox, b);
  } else {
    const [nBox, note] = noteBox(edit?.note || ''), to = placePicker('Move to', { trees: false }), dest = h('div', 'field', to.box), plant = plantPicker('Plant to add (optional)', edit?.add_plant), show = (a) => { dest.hidden = a !== 'move'; plant.box.hidden = a !== 'add' || !(ready() || edit?.waiting); }, [aBox, action] = one('What it needs', Object.entries(ACTION_NAME), edit?.action || null, show, 'chips'), [pBox, priority] = one('Priority', Object.entries(D.priorities).map(([k, t]) => [k, t, k]), edit?.priority || 'necessary', null, 'seg'); show(edit?.action); const toCode = /\[([^\]]+)\]/.exec(edit?.raw.catatan || '')?.[1], toPlace = PLACE.get(toCode) || PLACE.get(OLD[toCode]); if (toPlace?.kind === 'bed') to.set({ ...toPlace, fixed: true });
    const b = button(edit ? 'Save changes' : 'Save finding', () => { const p = where.get(), a = action(), t = to.get(); if (!p) return toast('Choose where first.'); if (!a) return toast('Choose what it needs.'); if (a === 'move' && !t) return toast('Choose where it moves to.'); if (a === 'move' && t.id === p.id) return toast('Choose a different place to move to.'); if (!photos.length) return toast('Take at least one photo.');
      const id = crypto.randomUUID(), data = { jenis_masalah: TO_DB.action[a], prioritas: TO_DB.priority[priority()], foto_ids: idsOf(photos), catatan: [note(), a === 'move' ? `[${t.id}]` : ''].filter(Boolean).join(' '), spesies: a === 'add' ? plant.get()?.id || null : null, ...target(p), ...spotOf() }, shots = photoEntries(photos, p, 'masalah');
      save(b, [...shots, edit ? editEntry(edit, data) : entry('masalah', { waktu: nowIso(), masalah_id: id, status: 'Baru', ...data }, id)], () => { toast(edit ? 'Finding changed.' : 'Finding saved.'); if (edit) return leave(); renderAdd(); box.scrollTop = 0; loadFindings(); }); }, 'main wide');
    body.append(h('div', 'field', 'What it needs', aBox), dest, plant.box, h('div', 'field', 'Priority', pBox), h('p', 'soft', 'Critical means danger to visitors, or a plant close to dying.'), photoBox('Photos', photos), nBox, b);
  }
  if (at) where.set(edit && at.kind === 'bed' ? { ...at, fixed: true } : at); else where.paint(); // when editing, today's position says nothing about the finding
}

// ---- the team: who is on site, and today's work
let team = kept('team', null);
async function loadTeam(ask) { if (ask) { try { team = (await api('team')).team; keep('team', team); keep('staff', team.workers.length > 1 || leads() ? team.workers.map((w) => ({ k: w.k, n: w.n })) : kept('staff', [])); } catch { /* the kept list */ } } await renderTeam(); showState(); }
async function renderTeam() {
  const box = $('page-team'), queue = (await Q.all().catch(() => [])).filter((q) => !q.err).sort((a, b) => a.created.localeCompare(b.created)), now = team && team.date === nowIso().slice(0, 10) ? team : { me: who?.code, workers: (team?.workers || []).map(({ in: a, out, ...w }) => w), work: [] };
  let people = now.workers.map((w) => ({ ...w })); for (const q of queue) { if (q.type === 'pekerja') { if (q.data.hapus) people = people.filter((w) => w.k !== q.data.kode); else if (!people.some((w) => w.k === q.id)) people.push({ k: q.id, n: q.data.nama, p: 'kru' }); } if (q.type === 'absensi') { const w = people.find((x) => x.k === q.data.kode_staf); if (w) { if (q.data.jenis === 'masuk') { w.in ||= q.data.waktu; w.out = null; } else w.out = q.data.waktu; } } }
  const here = people.filter((w) => w.in && !w.out), sign = async (jenis, ...ws) => { try { await Q.put(...ws.map((w) => entry('absensi', { waktu: nowIso(), jenis, kode_staf: w.k }))); } catch { return toast('Not saved: this phone has no space left.'); } await renderTeam(); showState(); send().then(() => loadTeam(true)); };
  const state = (w) => !w.in ? 'Not here yet' : w.out ? `${hour(w.in)} to ${hour(w.out)}` : `On site since ${hour(w.in)}`, line = (w) => { const b = button(w.in && !w.out ? 'Leaving' : w.out ? 'Back' : 'Here', () => sign(w.in && !w.out ? 'keluar' : 'masuk', w)); b.setAttribute('aria-label', tr(`${w.n}: ${b.textContent}`)); return h('div', 'person', h('div', '', h('b', '', w.n), h('span', 'soft', state(w))), b); };
  const self = people.find((w) => w.k === now.me), late = people.filter((w) => !w.in && w.p === 'kru'); box.replaceChildren();
  if (leads()) box.append(h('h2', '', `On site now: ${here.length}`), h('div', 'group', ...people.map(line)), h('div', 'pair', button('Add a worker', addWorker), late.length > 1 ? button('Everyone is here', () => { if (confirm(tr(`Mark ${late.length} workers as here now?`))) sign('masuk', ...late); }) : ''), people.some((w) => w.p === 'kru' && !w.login) ? button('Remove a worker', () => removeWorker(people.filter((w) => w.p === 'kru' && !w.login)), 'link') : '');
  else if (self) box.append(h('h2', '', self.n), h('p', 'soft', state(self)), button(self.in && !self.out ? 'I’m leaving' : 'I’m here', () => sign(self.in && !self.out ? 'keluar' : 'masuk', self), 'main wide'));
  const names = new Map(kept('staff', []).map((w) => [w.k, w.n])), did = (w) => { const m = facts(w), list = (m.who || '').split(',').map((k) => names.get(k)).filter(Boolean), p = PLACE.get(w.kode_tanaman || w.kode_bedeng); return h('div', '', h('b', '', D.work[FROM_DB.job[w.jenis_aktivitas] || 'other'], ' · ' + (p?.zone || OLD_ZONE[w.zona] || w.zona || '')), p ? h('span', '', plantLine(p.plant)) : '', h('span', 'soft', [list.join(', ') || (m.people ? m.people + (+m.people === 1 ? ' person' : ' people') : w.oleh), w.durasi_menit ? `${+w.durasi_menit} min` : '', w.waiting ? 'not sent yet' : hour(w.waktu)].filter(Boolean).join(' · '))); };
  const waiting = queue.filter((q) => q.type === 'aktivitas'), fixed = new Set(waiting.map((q) => q.data.koreksi_dari).filter(Boolean)), work = [...waiting.map((q) => ({ ...q.data, id: q.data.koreksi_dari || q.id, waiting: true })), ...now.work.filter((w) => !fixed.has(w.id) && !waiting.some((q) => q.id === w.id))];
  box.append(h('h2', 'after', leads() ? 'Work today' : 'Your work today'), work.length ? h('div', 'group', ...work.map((w) => { const own = !w.id.startsWith('SL-') && !w.waiting, b = button('', () => { if (!own) return toast(w.waiting ? 'You can edit this once it is sent.' : 'Edit this in To do, under Finished.'); const p = PLACE.get(w.kode_tanaman || w.kode_bedeng) || PLACE.get('zone:' + w.zona); renderAdd('work', p && { ...p, tapped: p.kind === 'bed' && w.lat != null ? toXY(+w.lon, +w.lat) : null }, w); go('add'); $('page-add').scrollTop = 0; }, 'job'); b.append(did(w)); return b; })) : h('p', 'empty', 'Nothing reported yet.'), button('Report work', () => { renderAdd('work'); go('add'); }, 'main wide'));
}
function addWorker() {
  const n = h('input'); n.maxLength = 80; n.autocapitalize = 'words'; const b = button('Add', async () => { const nama = n.value.trim(); if (!nama) return toast('Fill in a name.'); b.disabled = true; const e = entry('pekerja', { nama }, 'W-' + crypto.randomUUID().slice(0, 8)); try { await Q.put(e); } catch { b.disabled = false; return toast('Not saved: this phone has no space left.'); } keep('staff', [...kept('staff', []), { k: e.id, n: nama }]); $('sheet').close(); toast(`${nama} is added.`); await renderTeam(); send().then(() => loadTeam(true)); }, 'main wide');
  sheet('Add a worker', h('label', 'field', 'Name', n), h('p', 'soft gap', 'You can report for them, or they sign in with the team code and choose their name.'), b); n.focus();
}
function removeWorker(list) { sheet('Remove a worker', h('p', 'soft', 'Their past work and days on site are kept.'), h('div', 'group gap', ...list.map((w) => h('div', 'person', h('div', '', h('b', '', w.n)), button('Remove', async () => { if (!confirm(tr(`Remove ${w.n} from the team?`))) return; await Q.put(entry('pekerja', { hapus: true, kode: w.k })); keep('staff', kept('staff', []).filter((x) => x.k !== w.k)); $('sheet').close(); await renderTeam(); send().then(() => loadTeam(true)); }))))); }

// ---- the map
function render() { renderBeds(); renderShapes(); renderPins(); applyView(); drawMe(); }
const baseView = applyView; let drawing = false; // draw at most once per frame while fingers move
const soon = () => { if (drawing) return; drawing = true; requestAnimationFrame(() => { drawing = false; baseView(); drawMe(); }); };
const fingers = new Map(); let start = null, moved = 0;
const begin = () => { const p = [...fingers.values()]; start = { view: [...view], k: unit(), p: p.map((q) => [...q]) }; };
svg.onpointerdown = (e) => { svg.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; begin(); };
svg.onpointermove = (e) => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); const p = [...fingers.values()], mid = (q) => q.length > 1 ? [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2] : q[0], a = mid(start.p), b = mid(p); moved = Math.max(moved, dist(p[0], start.p[0]), p.length > 1 ? 20 : 0); if (moved < 8) return;
  const f = p.length > 1 ? dist(start.p[0], start.p[1]) / Math.max(20, dist(p[0], p[1])) : 1, w = Math.min(BOX[2] * 3, Math.max(4, start.view[2] * f)), g = w / start.view[2], r = svg.getBoundingClientRect(), cx = start.view[0] + start.view[2] / 2 + (a[0] - r.left - r.width / 2) * start.k, cy = start.view[1] + start.view[3] / 2 + (a[1] - r.top - r.height / 2) * start.k, k = start.k * g; // cx, cy: the place under the fingers
  view = [cx - (b[0] - r.left - r.width / 2) * k - w / 2, cy - (b[1] - r.top - r.height / 2) * k - start.view[3] * g / 2, w, start.view[3] * g]; soon(); };
svg.onpointerup = svg.onpointercancel = (e) => { if (!fingers.delete(e.pointerId)) return; if (fingers.size) return begin(); if (e.type === 'pointerup' && moved < 8) tap(at(e)); };
svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .006), at(e)); drawMe(); }, { passive: false });
function showSpot() { // marking the exact spot in one bed
  const { place: p, xy } = picking, box = $('place'); shown = null; sels = [{ kind: 'bed', id: p.id }]; renderBeds(); renderShapes(); $('mapbox').classList.add('has-place'); box.hidden = false; $('hint')?.remove(); const n = h('p', '', xy ? 'Tap again to move it.' : 'Tap the exact spot. Pinch to zoom in.'); n.id = 'hint'; $('mapbox').append(n); drawMe();
  box.replaceChildren(h('div', 'top', h('div', '', h('b', '', plantLine(p.plant)), h('p', 'soft', p.zone))), xy ? button('Use this spot', () => picking.done(xy), 'main wide') : '', button('Cancel', () => picking.done(p.tapped || null), 'wide gap'));
}
function tap(p) {
  if (picking?.spot) { const q = snap(picking.place.polys, p, 14 * unit()); if (!q) return toast('Tap inside this bed.'); picking.xy = q; toast(''); return showSpot(); }
  const k = unit(), pin = !picking && FIND.filter((f) => f.xy && f.place && !hidden.has(f.priority)).map((f) => [dist(f.xy, p), f]).sort((a, b) => a[0] - b[0])[0]; if (pin && pin[0] < 20 * k) return showPlace(pin[1].place);
  const t = (!picking || picking.trees) && state.trees.map((x) => [dist([x.x, x.y], p) - Math.min(crownOf(x), 16 * k), x]).sort((a, b) => a[0] - b[0])[0]; if (t && t[0] < 6 * k) return showPlace(PLACE.get(t[1].id));
  const b = bedAt(p) || smallest.find((x) => toEdge(x.polys, p) < 12 * k); showPlace(b ? { ...PLACE.get(b.id), tapped: inPolys(b.polys, p) ? p : null } : null);
}
function showPlace(p) {
  if (picking?.spot) return showSpot();
  shown = p; sels = p ? [{ kind: p.kind, id: p.id }] : []; renderBeds(); renderShapes(); drawMe(); const box = $('place'); $('mapbox').classList.toggle('has-place', !!p); box.hidden = !p; $('hint')?.remove(); if (picking && !p) { const n = h('p', '', picking.trees ? 'Tap a bed or tree.' : 'Tap a bed.'); n.id = 'hint'; $('mapbox').append(n); } if (!p) return;
  const open = FIND.filter((f) => f.place?.id === p.id), x = button('×', () => showPlace(null), 'x'); x.setAttribute('aria-label', tr('Close'));
  box.replaceChildren(h('div', 'top', h('div', '', h('b', '', plantLine(p.plant)), h('p', 'soft', p.zone + (p.area ? ` · ${Math.round(p.area)} m²` : ''))), x), ...(planting && !picking && p.kind === 'bed' ? [canMark() ? plantingBox([p.id], (status, priority) => markBed(p.id, status, priority)) : h('p', 'soft', STATUS[statusOf(p.id)])] : []), ...(picking ? [] : open.map((f) => row(f, () => details(f), false))), picking ? h('div', '', button('Choose this', () => picking.done(p), 'main wide'), picking.zones ? button('Choose all of ' + p.zone, () => picking.done(PLACE.get('zone:' + p.zone)), 'wide gap') : '') : canReport() ? button('Add a finding here', () => { renderAdd('finding', p); go('add'); $('page-add').scrollTop = 0; }, 'main wide') : '');
}
$('in').onclick = () => { zoom(1 / 1.5); drawMe(); }; $('out').onclick = () => { zoom(1.5); drawMe(); }; $('all').onclick = () => { view = [...BOX]; applyView(); drawMe(); };
$('status').onclick = () => { planting = !planting; $('status').setAttribute('aria-pressed', planting); if (shown) showPlace(shown); else renderBeds(); };
$('me').onclick = () => { locate(); if (!me) return toast('Looking for your position. Allow location if your phone asks.'); if (!onSite()) return toast('You seem to be away from the site, or the position isn’t precise yet.'); goNear(me.xy); drawMe(); };
new ResizeObserver(() => { if (page === 'map') { applyView(); drawMe(); } }).observe(svg);

// ---- start
render(); loadPlanting(); renderTabs(); renderAdd(); if (!canSee()) go('add'); else { renderTodo(); loadFindings(); } showState(); refresh();
setInterval(() => { if (!document.hidden) send(); }, 30000); addEventListener('online', refresh); document.addEventListener('visibilitychange', () => { if (!document.hidden) { send(); if (page === 'todo') loadFindings(true).then(showState); } });
if ('serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register(SITE_ROOT + 'sw.js').catch(() => {}); // a new version loads by itself, but never while someone is filling in a report
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !$('sheet').open && page !== 'add' && !addForm?.edit && !addForm?.where.get() && !addForm?.photos?.length) location.reload(); }); }
