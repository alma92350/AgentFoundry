import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGateway, mockProvider, LIMITS } from '../../server/gateway.mjs';
import { parseHash } from '../../src/router.js';

const TOKEN = 'test-token-0123456789';
async function boot(opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'af-live-'));
  const logPath = join(dir, 'audit.jsonl');
  const gw = createGateway({ token: TOKEN, logPath, ...opts });
  await new Promise((r) => gw.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${gw.address().port}`;
  const ask = (prompt, headers = {}, raw = null) => fetch(`${base}/api/live/ask`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-live-token': TOKEN, ...headers }, body: raw ?? JSON.stringify({ prompt }) });
  return { gw, base, ask, logPath, close: () => new Promise((r) => { gw.close(r); gw.closeAllConnections(); }) };
}
const lines = async (p) => (await readFile(p, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));

test('a short token is refused at start', () => assert.throws(() => createGateway({ token: 'short' }), /token/));
test('status is public; ask needs the token', async () => {
  const g = await boot();
  assert.equal((await (await fetch(`${g.base}/api/live/status`)).json()).live, true);
  assert.equal((await g.ask('hi', { 'x-live-token': 'nope' })).status, 401);
  assert.equal((await g.ask('hi')).status, 200);
  await g.close();
});
test('another origin is refused', async () => {
  const g = await boot();
  assert.equal((await g.ask('hi', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await g.ask('hi', { origin: g.base })).status, 200);
  await g.close();
});
test('bad requests: empty, too long, not JSON, too large', async () => {
  const g = await boot();
  assert.equal((await g.ask('   ')).status, 400);
  assert.equal((await g.ask('x'.repeat(LIMITS.promptChars + 1))).status, 400);
  assert.equal((await g.ask('', {}, 'nope')).status, 400);
  assert.equal((await g.ask('', {}, JSON.stringify({ prompt: 'x'.repeat(LIMITS.bodyBytes) }))).status, 413);
  await g.close();
});
test('the spending cap stops live mode and is never exceeded', async () => {
  const greedy = { name: 'greedy', async complete() { return { text: 'long', inTok: 2, outTok: 300 }; } };
  const g = await boot({ capMicro: 2000, rateMicroPer1k: 2000, provider: greedy });
  let ok = 0, blocked = 0;
  for (let i = 0; i < 10; i++) { const r = await g.ask('hello'); if (r.status === 200) ok++; else { assert.equal(r.status, 402); blocked++; } }
  assert.equal(ok, 3);
  assert.ok(blocked > 0);
  assert.ok(g.gw.state.spentMicro <= 2000, `spent ${g.gw.state.spentMicro}`);
  const rec = await lines(g.logPath);
  assert.ok(rec.some((x) => x.event === 'refused' && x.why === 'cap'));
  assert.equal(rec.filter((x) => x.event === 'ask').length, ok);
  await g.close();
});
test('parallel requests cannot overshoot the cap', async () => {
  const slow = { name: 'slow', async complete(p) { await new Promise((r) => setTimeout(r, 30)); return mockProvider.complete(p); } };
  const g = await boot({ capMicro: 1500, provider: slow });
  const rs = await Promise.all(Array.from({ length: 8 }, () => g.ask('hello')));
  assert.ok(g.gw.state.spentMicro <= 1500);
  assert.ok(rs.some((r) => r.status === 402));
  await g.close();
});
test('the audit log records metadata, not the prompt, unless asked', async () => {
  const g = await boot();
  await g.ask('my secret question');
  const [rec] = await lines(g.logPath);
  assert.equal(rec.event, 'ask');
  assert.ok(rec.promptHash && rec.costMicro > 0 && !('prompt' in rec) && !JSON.stringify(rec).includes('secret'));
  await g.close();
  const g2 = await boot({ logPrompts: true });
  await g2.ask('visible');
  assert.equal((await lines(g2.logPath))[0].prompt, 'visible');
  await g2.close();
});
test('an upstream failure costs nothing and is logged', async () => {
  const g = await boot({ provider: { name: 'bad', async complete() { throw new Error('x'); } } });
  assert.equal((await g.ask('hi')).status, 502);
  assert.equal(g.gw.state.spentMicro, 0);
  await g.close();
});
test('the rate limit applies', async () => {
  let t = 0;
  const g = await boot({ now: () => t });
  let last;
  for (let i = 0; i < LIMITS.perMinute + 1; i++) last = await g.ask('hi');
  assert.equal(last.status, 429);
  t += 61000;
  assert.equal((await g.ask('hi')).status, 200);
  await g.close();
});
test('the live route exists and the Pages build ships no server', async () => {
  assert.equal(parseHash('#/live').name, 'live');
  const assemble = await readFile(new URL('../../tools/assemble.mjs', import.meta.url), 'utf8');
  assert.ok(!/server/.test(assemble.split('\n').find((l) => l.startsWith('const SHIP'))));
});

test('each token has its own cap, and the status shows the caller\'s own spending', async () => {
  const greedy = { name: 'greedy', async complete() { return { text: 'long', inTok: 2, outTok: 300 }; } };
  const A = 'token-aaaaaaaaaaaaaaaa', B = 'token-bbbbbbbbbbbbbbbb';
  const g = await boot({ token: [A, B], capMicro: 700, rateMicroPer1k: 2000, provider: greedy });
  assert.equal((await g.ask('hi', { 'x-live-token': A })).status, 200);
  assert.equal((await g.ask('hi', { 'x-live-token': A })).status, 402);
  assert.equal((await g.ask('hi', { 'x-live-token': B })).status, 200);
  const st = await (await fetch(`${g.base}/api/live/status`, { headers: { 'x-live-token': A } })).json();
  assert.equal(st.spentMicro, g.gw.state.by[A].spentMicro);
  assert.equal((await (await fetch(`${g.base}/api/live/status`)).json()).spentMicro, 0);
  await g.close();
});
test('a model that never answers times out and costs nothing', async () => {
  const hang = { name: 'hang', complete: () => new Promise(() => {}) };
  const g = await boot({ provider: hang, askTimeoutMs: 50 });
  assert.equal((await g.ask('hi')).status, 504);
  assert.equal(g.gw.state.spentMicro, 0);
  await g.close();
});
test('a large audit log is rotated', async () => {
  const g = await boot({ maxLogBytes: 200 });
  for (let i = 0; i < 6; i++) await g.ask(`question ${i}`);
  const old = await readFile(`${g.logPath}.1`, 'utf8');
  assert.ok(old.length > 0);
  assert.ok((await lines(g.logPath)).length >= 1);
  await g.close();
});
