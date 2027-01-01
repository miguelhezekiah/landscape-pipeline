/**
 * The front door of the phone site. It runs before everything, also before the map data.
 *
 * Two ways in:
 * - Workers: one team code, then their own name. They can only be people with the role "kru".
 * - Managers: their own code in the same box. It lists people with the role "admin" or "lead".
 * - /manager still works as a spare way in for managers, if Cloudflare Access protects it with an email login.
 *
 * Without a valid sign-in, only the sign-in page itself can be seen. If something isn't set up, nobody gets in.
 *
 * Environment variables:
 *   TEAM_CODE            the workers' code (Secret). Changing it signs everyone out.
 *   MANAGER_CODE         the managers' code (Secret). Has to differ from TEAM_CODE. Changing it signs managers out.
 *   ACCESS_TEAM_DOMAIN   e.g. your-team.cloudflareaccess.com
 *   ACCESS_AUD           the Application Audience (AUD) tag of the Access application
 *   SUPABASE_URL, SUPABASE_SERVICE_KEY
 *
 * The site can also be shown at <company domain>/landscape, through phone/landscape-worker.js. That Worker proves itself with
 * a key. Only its fingerprint is here, filled in when the site is built. Without the key, its headers mean nothing.
 */
const DOOR = 'DOOR_HASH', DOOR_BASE = '/landscape', DAY = 86400, WORKER_DAYS = 90, MANAGER_DAYS = 90;
const OPEN = ['/assets/app.css', '/assets/icon-192.png']; // what the sign-in page needs. Nothing about the site is in them
const text = new TextEncoder();
const clean = (v) => String(v ?? '').trim().toLowerCase();

export async function onRequest({ request, env, data, next }) {
  const url = new URL(request.url), path = url.pathname, door = await throughDoor(request), base = door ? DOOR_BASE : '';
  try {
    if (path === '/signin' && request.method === 'POST') return await signIn(request, env, url, door);
    if (path === '/signout' && request.method === 'POST') return sameSite(request, url) ? answer({ ok: true }, 200, { 'Set-Cookie': cookie('', 0, door) }) : answer({ ok: false }, 403);
    if (request.method === 'GET' && OPEN.includes(path)) return await next();

    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    const email = token ? clean((await verifyAccessJwt(token, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD).catch(() => ({}))).email) : '';
    if (path === '/manager' || path === '/manager/') {
      if (!email) return page(env, base, 'The manager login isn\u2019t set up yet.');
      return new Response(null, { status: 302, headers: { Location: base + '/', 'Set-Cookie': await session(env, email, MANAGER_DAYS, false, door), 'Cache-Control': 'no-store' } });
    }
    data.user = email || await fromCookie(request, env, door);
  } catch (e) {
    data.user = null;
  }
  if (data.user) return next();
  return request.method === 'GET' && !path.startsWith('/api') && !/\.\w+$/.test(path) ? page(env, base) : answer({ ok: false, error: 'not_logged_in' }, 401);
}

// ---- the team code

async function signIn(request, env, url, door) {
  if (!sameSite(request, url)) return answer({ ok: false }, 403);
  const code = clean(env.TEAM_CODE);
  if (!code) return answer({ ok: false, message: 'The team code isn\u2019t set up yet.' }, 503);
  let asked; try { asked = JSON.parse((await request.text()).slice(0, 500)); } catch { return answer({ ok: false }, 400); }

  // Every try is counted before the code is looked at, so nobody can keep guessing.
  const from = await hex(env, 'from:' + (request.headers.get(door ? 'X-Door-From' : 'CF-Connecting-IP') || 'unknown'));
  let allowed; try { allowed = await database(env, 'masuk_coba', { p_dari: from }); } catch { return answer({ ok: false, message: 'Sign-in isn\u2019t working right now. Try again later.' }, 503); }
  if (allowed !== true) return answer({ ok: false, message: 'Too many tries. Wait 15 minutes.' }, 429);
  const given = await hex(env, clean(asked?.code)), lead = clean(env.MANAGER_CODE), team = given === await hex(env, code);
  const manager = !team && !!lead && given === await hex(env, lead); // the same code for both only ever opens the workers' list
  if (!team && !manager) return answer({ ok: false, message: 'That code isn\u2019t right. Ask your manager.' }, 401);

  const workers = await database(env, 'masuk_nama', { p_dari: from }); // also clears the count
  const leads = manager ? await managers(env) : [], people = manager ? leads.map((x) => ({ k: x.kode_staf, n: x.nama })) : workers;
  if (!asked.who) return answer({ ok: true, people, manager });
  if (!people.some((x) => x.k === asked.who)) return answer({ ok: false, message: 'That name isn\u2019t on the list anymore.' }, 403);
  if (manager) return answer({ ok: true }, 200, { 'Set-Cookie': await session(env, leads.find((x) => x.kode_staf === asked.who).email, MANAGER_DAYS, true, door) });
  return answer({ ok: true }, 200, { 'Set-Cookie': await session(env, 'kode:' + asked.who, WORKER_DAYS, false, door) });
}

function call(env, path, options = {}) {
  const key = env.SUPABASE_SERVICE_KEY, headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
  return fetch(env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/' + path, { headers, ...options }).then((r) => { if (!r.ok) throw new Error('database ' + r.status); return r.json(); });
}
const database = (env, name, body) => call(env, 'rpc/' + name, { method: 'POST', body: JSON.stringify(body) });
const managers = async (env) => (await call(env, 'personel?select=kode_staf,nama,email&peran=in.(admin,lead)&aktif=is.true&order=nama')).filter((x) => x.email);

// ---- the signed cookie. The team code is part of the key, so a new code ends every session.
async function hmac(env) {
  if (!env.TEAM_CODE || !env.SUPABASE_SERVICE_KEY) throw new Error('not set up');
  return crypto.subtle.importKey('raw', text.encode(JSON.stringify([clean(env.TEAM_CODE), env.SUPABASE_SERVICE_KEY])), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const hex = async (env, v) => [...new Uint8Array(await crypto.subtle.sign('HMAC', await hmac(env), text.encode(v)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const named = (door) => door ? '__Secure-landscape' : '__Host-who'; // the other pages of the company domain never get it
const cookie = (value, seconds, door) => `${named(door)}=${value}; Path=${door ? DOOR_BASE : '/'}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const signed = (env, body, manager) => (manager ? 'manager:' + JSON.stringify(clean(env.MANAGER_CODE)) : 'session:') + body; // so a new manager code ends the managers' sessions
async function session(env, user, days, manager, door) {
  const body = encodeURIComponent(JSON.stringify({ user, until: Date.now() + days * DAY * 1000, ...(manager ? { manager } : {}) }));
  return cookie(body + '.' + await hex(env, signed(env, body, manager)), days * DAY, door);
}
async function throughDoor(request) {
  const key = request.headers.get('X-Door'); if (!key || DOOR.length !== 64) return false;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(key)))].map((b) => b.toString(16).padStart(2, '0')).join('') === DOOR;
}
async function fromCookie(request, env, door) {
  const COOKIE = named(door), value = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1), cut = value?.lastIndexOf('.');
  if (!(cut > 0)) return null;
  const body = value.slice(0, cut), given = new Uint8Array((value.slice(cut + 1).match(/../g) || []).map((x) => parseInt(x, 16)));
  const { user, until, manager } = JSON.parse(decodeURIComponent(body));
  if (manager && !clean(env.MANAGER_CODE)) return null;
  if (!await crypto.subtle.verify('HMAC', await hmac(env), given, text.encode(signed(env, body, manager)))) return null;
  return until > Date.now() ? user : null;
}

// ---- answers
const sameSite = (request, url) => request.headers.get('Origin') === url.origin;
const answer = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const page = (env, base = '', message = '') => new Response(PAGE.replaceAll('BASE/', base + '/').replace('MESSAGE', message).replace('SPARE', clean(env.MANAGER_CODE) ? 'hidden' : ''), { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Sign-In': 'required', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' } });
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Landscape</title><link rel="icon" href="BASE/assets/icon-192.png"><link rel="apple-touch-icon" href="BASE/assets/icon-192.png"><link rel="stylesheet" href="BASE/assets/app.css"></head>
<body class="signin"><main><h1 id="title">Landscape</h1><p id="about" class="soft">Enter your code. You only do this once on this phone.</p>
<form id="form"><input id="code" type="password" aria-label="Code" placeholder="Code" autocomplete="current-password" autocapitalize="none" required><button id="go" class="main wide">Continue</button></form>
<div id="people"></div><p id="message" class="bad" role="alert">MESSAGE</p><a id="manager" href="BASE/manager" SPARE>Manager login</a>
<div class="seg" role="group" aria-label="Language / Bahasa"><button type="button" data-lang="en">English</button><button type="button" data-lang="id">Indonesia</button></div></main>
<script>
const $ = (id) => document.getElementById(id), LANG_AT = ('BASE/' === '/' ? '' : 'landscape:') + 'lang'; // the same choice as inside the site
let lang; try { lang = localStorage.getItem(LANG_AT); } catch { /* the phone's language */ } if (lang !== 'id' && lang !== 'en') lang = /^(id|in)\\b/i.test(navigator.language) ? 'id' : 'en';
const WORDS = { 'Landscape': 'Lanskap', 'Enter your code. You only do this once on this phone.': 'Masukkan kode Anda. Cukup sekali di HP ini.', 'Code': 'Kode', 'Continue': 'Lanjut', 'Manager login': 'Masuk untuk manajer', 'Who are you?': 'Siapa Anda?',
  'Your reports are saved under this name. Not on the list? Ask your manager to add you.': 'Laporan Anda disimpan dengan nama ini. Tidak ada di daftar? Minta manajer menambahkan Anda.', 'No names yet. Ask your manager to add you on the Team page.': 'Belum ada nama. Minta manajer menambahkan Anda di halaman Tim.',
  'That didn\u2019t work. Try again.': 'Tidak berhasil. Coba lagi.', 'No signal. Try again when you have signal.': 'Tidak ada sinyal. Coba lagi saat ada sinyal.', 'The manager login isn\u2019t set up yet.': 'Masuk untuk manajer belum disiapkan.', 'The team code isn\u2019t set up yet.': 'Kode tim belum disiapkan.',
  'Sign-in isn\u2019t working right now. Try again later.': 'Sedang tidak bisa masuk. Coba lagi nanti.', 'Too many tries. Wait 15 minutes.': 'Terlalu banyak percobaan. Tunggu 15 menit.', 'That code isn\u2019t right. Ask your manager.': 'Kode itu salah. Tanyakan ke manajer.', 'That name isn\u2019t on the list anymore.': 'Nama itu sudah tidak ada di daftar.' };
const tr = (t) => lang === 'id' && WORDS[t] || t;
document.documentElement.lang = lang; document.title = tr(document.title); for (const k of ['title', 'about', 'go', 'message', 'manager']) $(k).textContent = tr($(k).textContent); $('code').placeholder = tr('Code'); $('code').setAttribute('aria-label', tr('Code'));
for (const b of document.querySelectorAll('[data-lang]')) { b.setAttribute('aria-pressed', b.dataset.lang === lang); b.onclick = () => { try { localStorage.setItem(LANG_AT, b.dataset.lang); } catch { /* only this page */ } location.reload(); }; }
async function ask(body) {
  $('message').textContent = ''; for (const b of document.querySelectorAll('button')) b.disabled = true;
  try { const r = await fetch('BASE/signin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (j.ok) return j; $('message').textContent = tr(j.message || 'That didn\\u2019t work. Try again.'); }
  catch { $('message').textContent = tr('No signal. Try again when you have signal.'); } finally { for (const b of document.querySelectorAll('button')) b.disabled = false; }
}
$('form').onsubmit = async (e) => {
  e.preventDefault(); const code = $('code').value, j = await ask({ code }); if (!j) return;
  if (j.manager && j.people.length === 1) { if (await ask({ code, who: j.people[0].k })) location.replace('BASE/'); return; }
  $('form').hidden = $('manager').hidden = true; $('title').textContent = tr('Who are you?'); $('about').textContent = tr(j.people.length ? 'Your reports are saved under this name. Not on the list? Ask your manager to add you.' : 'No names yet. Ask your manager to add you on the Team page.');
  $('people').replaceChildren(...j.people.map((x) => { const b = document.createElement('button'); b.textContent = x.n; b.onclick = async () => { if (await ask({ code, who: x.k })) location.replace('BASE/'); }; return b; }));
};
</script></body></html>`;

// ---- Cloudflare Access token check (RS256), keys cached for an hour
let keyCache = { at: 0, keys: [] };

async function verifyAccessJwt(token, teamDomain, aud) {
  if (!teamDomain || !aud) throw new Error('access not configured');
  const [h, p, s] = token.split('.');
  const header = JSON.parse(b64urlText(h));
  const payload = JSON.parse(b64urlText(p));
  if (Date.now() - keyCache.at > 3600_000 || !keyCache.keys.some((k) => k.kid === header.kid)) {
    const r = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
    keyCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = keyCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(s), new TextEncoder().encode(h + '.' + p));
  if (!ok) throw new Error('bad signature');
  if (!payload.exp || payload.exp * 1000 < Date.now()) throw new Error('expired');
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) throw new Error('wrong audience');
  if (payload.iss !== `https://${teamDomain}`) throw new Error('wrong issuer');
  return payload;
}

function b64urlBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64urlText(str) { return new TextDecoder().decode(b64urlBytes(str)); }
