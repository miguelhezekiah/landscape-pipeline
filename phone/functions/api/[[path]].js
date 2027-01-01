/**
 * Cloudflare Pages Function: the only door between the website and the database.
 *
 * - Only answers people that ../_middleware.js has let in, and takes who they are from there.
 * - Supabase mode (when SUPABASE_URL is set): calls the database function api(email, action, data)
 *   with the service key. Photos are stored in Supabase Storage (bucket "foto").
 * - Otherwise falls back to the old Google Apps Script backend (so nothing breaks before the switch).
 * - Photos are also read through here, so they need the login too, and the bucket can be private.
 * - Keys never reach the browser.
 *
 * Environment variables (Pages project → Settings → Variables and secrets):
 *   (sign-in)              see ../_middleware.js
 *   SUPABASE_URL           https://<project>.supabase.co                      (type: Text)
 *   SUPABASE_SERVICE_KEY   the service_role / secret key from Supabase          (type: Secret)
 *   APPS_SCRIPT_URL        old backend, only used if Supabase is not set up          (optional)
 *   APPS_SCRIPT_SECRET     old backend secret                                    (optional, Secret)
 */

export async function onRequestGet({ request, env, data: session }) {
  const photo = /^\/api\/photo\/([\w-]+\/[\w-]+\.(?:jpg|png|webp))$/.exec(new URL(request.url).pathname);
  if (photo) {
    if (!session?.user) return json({ ok: false, error: 'not_logged_in' }, 401);
    const r = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/foto/${photo[1]}`, { headers: sbHeaders(env) });
    if (!r.ok) return json({ ok: false, error: 'not_found' }, 404);
    return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
  }
  return json({ ok: true, service: 'landscape-api', backend: env.SUPABASE_URL ? 'supabase' : 'apps-script' });
}

export async function onRequestPost({ request, env, data: session }) {
  const supa = !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY);
  if (!supa && !(env.APPS_SCRIPT_URL && env.APPS_SCRIPT_SECRET)) return json({ ok: false, error: 'server_not_configured' }, 500);

  // 1. Who is this? The middleware has checked it.
  const email = session?.user;
  if (!email) return json({ ok: false, error: 'not_logged_in' }, 401);

  const raw = await request.text();
  if (raw.length > 6 * 1024 * 1024) return json({ ok: false, error: 'too_large' }, 413);
  if (!raw.startsWith('{')) return json({ ok: false, error: 'bad_request' }, 400);

  if (!supa) return appsScript(env, email, raw);

  let req;
  try { req = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'bad_request' }, 400); }
  const action = String(req.action || '');
  let data = req.data && typeof req.data === 'object' ? req.data : {};

  // 2. Photos: upload the picture to Storage first, then save only its link.
  if (action === 'sync' && data.type === 'foto' && data.data && typeof data.data.dataUrl === 'string') {
    const up = await uploadPhoto(env, data);
    if (!up.ok) return json(up, up.status || 502);
    const d = { ...data.data };
    delete d.dataUrl;
    data = { ...data, data: { ...d, link: up.link, path: up.path } };
  }

  // 3. Ask the database.
  let res;
  try {
    res = await fetch(env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/api', {
      method: 'POST',
      headers: sbHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_email: email, p_action: action, p_data: data }),
    });
  } catch (e) {
    return json({ ok: false, error: 'backend_unreachable' }, 502);
  }
  const text = await res.text();
  if (res.ok) return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  // Database refused: turn its message into the same {ok:false,error} the website knows.
  let msg = '';
  try { msg = JSON.parse(text).message || ''; } catch (e) { /* not json */ }
  if (res.status >= 500 || !msg) return json({ ok: false, error: 'backend_error', status: res.status }, 502);
  return json({ ok: false, error: msg.replace(/^ERROR:\s*/, '') }, 400);
}

// ---------------------------------------------------------------------------------------------
function sbHeaders(env, extra = {}) {
  const h = { apikey: env.SUPABASE_SERVICE_KEY, ...extra };
  // Legacy JWT keys (eyJ…) also go in Authorization; the new sb_secret_… keys only in apikey.
  if (env.SUPABASE_SERVICE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + env.SUPABASE_SERVICE_KEY;
  return h;
}

async function uploadPhoto(env, entry) {
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(entry.data.dataUrl);
  if (!m) return { ok: false, error: 'foto tidak valid', status: 400 };
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(entry.id || ''))) return { ok: false, error: 'bad_id', status: 400 };
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes.length > 4 * 1024 * 1024) return { ok: false, error: 'Foto terlalu besar (maks. 4 MB).', status: 413 };
  const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
  const when = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7); // WIB month, e.g. 2026-12
  const path = `${when}/${entry.id}.${ext}`;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  let r;
  try {
    r = await fetch(`${base}/storage/v1/object/foto/${path}`, {
      method: 'POST',
      headers: sbHeaders(env, { 'Content-Type': m[1], 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' }),
      body: bytes,
    });
  } catch (e) {
    return { ok: false, error: 'backend_unreachable', status: 502 };
  }
  if (!r.ok) return { ok: false, error: 'Foto gagal disimpan (' + r.status + ').', status: 502 };
  return { ok: true, path, link: `${base}/storage/v1/object/public/foto/${path}` };
}

async function appsScript(env, email, raw) {
  if (!env.APPS_SCRIPT_URL || !env.APPS_SCRIPT_SECRET) return json({ ok: false, error: 'server_not_configured' }, 500);
  const body = '{"secret":' + JSON.stringify(env.APPS_SCRIPT_SECRET) + ',"email":' + JSON.stringify(email) + ',"req":' + raw + '}';
  let res;
  try {
    res = await fetch(env.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' });
  } catch (e) {
    return json({ ok: false, error: 'backend_unreachable' }, 502);
  }
  const text = await res.text();
  if (!text.startsWith('{')) return json({ ok: false, error: 'backend_error', status: res.status }, 502);
  return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
