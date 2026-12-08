const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function json(data, status = 200, origin = '') {
  return new Response(JSON.stringify(data), {
    status, headers: { ...JSON_HEADERS, ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}) },
  });
}
function invalid(message, status = 400) { throw Object.assign(new Error(message), { status }); }
async function bodyJSON(request) {
  if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) invalid('Expected JSON.', 415);
  const reader = request.body?.getReader();
  if (!reader) invalid('A request body is required.');
  const chunks = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 20000) { await reader.cancel(); invalid('Message is too large.', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { invalid('Invalid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Expected an object.');
  return body;
}
function text(value, min, max, label, singleLine = false) {
  if (typeof value !== 'string') invalid(`${label} is required.`);
  const clean = value.trim();
  if (clean.length < min || clean.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(clean) || (singleLine && /[\r\n]/.test(clean))) invalid(`Please check your ${label.toLowerCase()}.`);
  return clean;
}
async function rateLimit(request, env, scope, limit, seconds) {
  const now = Math.floor(Date.now() / 1000), bucket = Math.floor(now / seconds);
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  // Only a rotating keyed hash is retained; raw IP addresses are never stored.
  if (!env.RATE_LIMIT_SALT) invalid('The service is not connected yet.', 503);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.RATE_LIMIT_SALT), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${scope}:${bucket}:${ip}`));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const result = await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO rate_limits (key, count, expires_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count').bind(hash, now + seconds),
  ]);
  if (result[1].results[0].count > limit) invalid('A little too fast. Please try again in a few minutes.', 429);
}
export async function handleAPI(request, env) {
  const url = new URL(request.url), origin = request.headers.get('Origin') || '';
  const allowed = [env.SITE_ORIGIN || 'https://0xsan7.in', url.origin];
  const cors = allowed.includes(origin) ? origin : '';
  if (origin && !cors) return json({ error: 'Origin not allowed.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
    ...(cors ? { 'Access-Control-Allow-Origin': cors, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
  } });
  try {
    if (!env.DB) invalid('The service is not connected yet.', 503);
    if (request.method === 'POST' && !cors) invalid('An allowed origin is required.', 403);
    if (url.pathname === '/api/visit' && request.method === 'POST') {
      const body = await bodyJSON(request);
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.visitorId || '')) invalid('Invalid visitor ID.');
      if (/bot|crawl|spider|headless/i.test(request.headers.get('User-Agent') || '')) return json({ ignored: true }, 200, cors);
      await rateLimit(request, env, 'visit', 60, 60);
      const day = new Date().toISOString().slice(0, 10);
      const result = await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO visitors (visitor_id) VALUES (?)').bind(body.visitorId),
        env.DB.prepare('INSERT INTO visitor_days (day, visitor_id, views) VALUES (?, ?, 1) ON CONFLICT(day, visitor_id) DO UPDATE SET views = views + 1').bind(day, body.visitorId),
        env.DB.prepare('SELECT ordinal FROM visitors WHERE visitor_id = ?').bind(body.visitorId),
      ]);
      return json(result[2].results[0], 200, cors);
    }
    if (url.pathname === '/api/insights' && request.method === 'GET') {
      const today = new Date(); today.setUTCHours(0, 0, 0, 0);
      const day = offset => new Date(today.getTime() + offset * 86400000).toISOString().slice(0, 10);
      const rows = await env.DB.prepare('SELECT day, COUNT(*) AS visitors, SUM(views) AS views FROM visitor_days WHERE day >= ? AND day <= ? GROUP BY day').bind(day(-13), day(0)).all();
      const values = new Map(rows.results.map(row => [row.day, row]));
      const days = Array.from({ length: 7 }, (_, i) => ({ date: day(i - 6), visitors: values.get(day(i - 6))?.visitors || 0, views: values.get(day(i - 6))?.views || 0 }));
      const totals = await env.DB.batch([
        env.DB.prepare('SELECT COUNT(DISTINCT visitor_id) AS visitors, COALESCE(SUM(views), 0) AS views FROM visitor_days WHERE day BETWEEN ? AND ?').bind(day(-6), day(0)),
        env.DB.prepare('SELECT COUNT(DISTINCT visitor_id) AS visitors, COALESCE(SUM(views), 0) AS views FROM visitor_days WHERE day BETWEEN ? AND ?').bind(day(-13), day(-7)),
      ]);
      return json({ ...totals[0].results[0], previous: totals[1].results[0], days }, 200, cors);
    }
    if (url.pathname === '/api/guestbook' && request.method === 'GET') {
      const cursorText = url.searchParams.get('cursor'), cursor = cursorText === null ? Number.MAX_SAFE_INTEGER : Number(cursorText);
      if (!Number.isSafeInteger(cursor) || cursor < 1) invalid('Invalid page.');
      const { results } = await env.DB.prepare('SELECT id, name, message, created_at FROM notes WHERE id < ? ORDER BY id DESC LIMIT 13').bind(cursor).all();
      return json({ notes: results.slice(0, 12), nextCursor: results.length > 12 ? results[11].id : null }, 200, cors);
    }
    if (url.pathname === '/api/guestbook' && request.method === 'POST') {
      const body = await bodyJSON(request);
      if (body.website) invalid('Please leave the website field empty.');
      const name = text(body.name, 1, 60, 'Name', true), message = text(body.message, 2, 500, 'Note');
      await rateLimit(request, env, 'guestbook', 1, 60);
      const note = await env.DB.prepare('INSERT INTO notes (name, message, created_at) VALUES (?, ?, ?) RETURNING id, name, message, created_at').bind(name, message, new Date().toISOString()).first();
      return json(note, 201, cors);
    }
    if (url.pathname === '/api/contact' && request.method === 'POST') {
      const body = await bodyJSON(request);
      if (body.website) invalid('Please leave the website field empty.');
      const name = text(body.name, 1, 100, 'Name', true), email = text(body.email, 3, 254, 'Email', true), message = text(body.message, 10, 4000, 'Message');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('Please check your email address.');
      if (!env.RESEND_API_KEY || !env.CONTACT_FROM) invalid('Direct sending is not connected yet. Please use email.', 503);
      await rateLimit(request, env, 'contact', 3, 600);
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.CONTACT_FROM, to: [env.CONTACT_TO || 'santiagojerald734@gmail.com'], reply_to: email, subject: `Portfolio message from ${name}`, text: `${message}\n\nFrom: ${name}\nEmail: ${email}` }),
        signal: AbortSignal.timeout(10000),
      });
      if (!result.ok) invalid('The message could not be sent. Please use email.', 502);
      return json({ sent: true }, 200, cors);
    }
    return json({ error: 'Not found.' }, 404, cors);
  } catch (error) {
    return json({ error: error.status ? error.message : 'The service is temporarily unavailable. Please try again later.' }, error.status || 500, cors);
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) return handleAPI(request, env);
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  },
};
