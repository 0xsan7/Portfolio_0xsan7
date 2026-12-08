import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleAPI } from '../worker/index.js';
import { ordinalSuffix, chartPath } from '../js/community.js';

// Exercise the actual SQL against SQLite, rather than mocking query results.
function environment() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  const prepare = sql => {
    const statement = sqlite.prepare(sql);
    const bound = values => ({
      all: async () => ({ results: statement.all(...values) }),
      first: async () => statement.get(...values) || null,
      run: () => ({ results: statement.columns().length ? statement.all(...values) : (statement.run(...values), []) }),
    });
    return { ...bound([]), bind: (...values) => bound(values) };
  };
  const DB = { prepare, async batch(statements) {
    sqlite.exec('BEGIN');
    try { const results = statements.map(statement => statement.run()); sqlite.exec('COMMIT'); return results; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } };
  return { DB, RATE_LIMIT_SALT: 'test-only', SITE_ORIGIN: 'https://0xsan7.in', sqlite };
}
function request(path, body, extra = {}) {
  return new Request('https://api.example/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: 'https://0xsan7.in', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...extra },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
test('repeat page views preserve visitor ordinal and count a unique browser once', async () => {
  const env = environment();
  try {
    const visitorId = crypto.randomUUID();
    for (let i = 0; i < 3; i++) {
      const result = await handleAPI(request('visit', { visitorId }), env);
      assert.equal(result.status, 200); assert.equal((await result.json()).ordinal, 1);
    }
    const second = await handleAPI(request('visit', { visitorId: crypto.randomUUID() }), env);
    assert.equal((await second.json()).ordinal, 2);
    const stats = await (await handleAPI(request('insights'), env)).json();
    assert.equal(stats.visitors, 2); assert.equal(stats.views, 4);
    assert.equal(stats.days.length, 7); assert.equal(stats.days.at(-1).views, 4);
    assert.deepEqual(stats.previous, { visitors: 0, views: 0 });
    // Previous-week totals and unique counts span days without summing uniques.
    const old = new Date(Date.now() - 8 * 86400000).toISOString().slice(0, 10);
    env.sqlite.prepare('INSERT INTO visitor_days VALUES (?, ?, ?)').run(old, visitorId, 5);
    const updated = await (await handleAPI(request('insights'), env)).json();
    assert.deepEqual(updated.previous, { visitors: 1, views: 5 });
  } finally { env.sqlite.close(); }
});
test('guestbook persists plain text, paginates, validates and rate-limits atomically', async () => {
  const env = environment();
  try {
    const submitted = { name: 'A visitor', message: '<script>alert(1)</script>', website: '' };
    const response = await handleAPI(request('guestbook', submitted), env);
    assert.equal(response.status, 201);
    assert.equal((await response.json()).message, submitted.message);
    const again = await handleAPI(request('guestbook', submitted), env);
    assert.equal(again.status, 429);
    const tooLong = await handleAPI(request('guestbook', { ...submitted, message: 'a'.repeat(501) }), env);
    assert.equal(tooLong.status, 400);
    const trap = await handleAPI(request('guestbook', { ...submitted, website: 'spam' }), env);
    assert.equal(trap.status, 400);
    for (let i = 0; i < 15; i++) env.sqlite.prepare('INSERT INTO notes (name, message, created_at) VALUES (?, ?, ?)').run('Test', 'A local test note', new Date().toISOString());
    const first = await (await handleAPI(request('guestbook'), env)).json();
    assert.equal(first.notes.length, 12); assert.ok(first.nextCursor);
    const next = await (await handleAPI(request('guestbook?cursor=' + first.nextCursor), env)).json();
    assert.equal(next.notes.length, 4); assert.equal(next.nextCursor, null);
    assert.ok(next.notes.every(note => note.id < first.nextCursor));
  } finally { env.sqlite.close(); }
});
test('untrusted origins, malformed payloads and unavailable email never report success', async () => {
  const env = environment();
  try {
    assert.equal((await handleAPI(request('visit', { visitorId: crypto.randomUUID() }, { Origin: 'https://untrusted.example' }), env)).status, 403);
    assert.equal((await handleAPI(request('visit', { visitorId: 'invalid' }), env)).status, 400);
    assert.equal((await handleAPI(request('contact', { name: 'Reader', email: 'bad', message: 'A valid length message' }), env)).status, 400);
    assert.equal((await handleAPI(request('contact', { name: 'Reader', email: 'reader@example.com', message: 'A valid length message' }), env)).status, 503);
    assert.equal((await handleAPI(request('guestbook', { name: 'x', message: 'x'.repeat(21000) }), env)).status, 413);
    const preflight = await handleAPI(new Request('https://api.example/api/guestbook', { method: 'OPTIONS', headers: { Origin: 'https://0xsan7.in' } }), env);
    assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://0xsan7.in');
  } finally { env.sqlite.close(); }
});
test('ordinal edge cases and an empty or flat chart remain valid', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 101, 111].map(ordinalSuffix), ['st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'st', 'st', 'th']);
  assert.equal(chartPath([]), '');
  for (const values of [[0], [0, 0, 0], [1, 100, 0, 40, 20, 2, 1]]) {
    const path = chartPath(values);
    assert.ok(path.startsWith('M')); assert.doesNotMatch(path, /NaN|Infinity/);
  }
});
test('contact uses a verified sender and reports provider failure without sending real email', async context => {
  const env = environment();
  env.RESEND_API_KEY = 'test-key'; env.CONTACT_FROM = 'Portfolio <hello@example.com>';
  let providerStatus = 200;
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const payload = JSON.parse(options.body);
    assert.equal(payload.from, env.CONTACT_FROM);
    assert.equal(payload.reply_to, 'reader@example.com');
    assert.deepEqual(payload.to, ['santiagojerald734@gmail.com']);
    return new Response('{}', { status: providerStatus });
  });
  try {
    const message = { name: 'Reader', email: 'reader@example.com', message: 'A local test message.' };
    assert.equal((await handleAPI(request('contact', message), env)).status, 200);
    providerStatus = 503;
    assert.equal((await handleAPI(request('contact', message), env)).status, 502);
    // The documented character limit also accepts multibyte text.
    assert.equal((await handleAPI(request('contact', { ...message, message: '界'.repeat(4000) }), env)).status, 502);
  } finally { env.sqlite.close(); }
});
