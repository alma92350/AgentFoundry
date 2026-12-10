// Live-mode gateway (R10). It is NOT part of the GitHub Pages site: it serves the same static files and one
// small API, so the page stays same-origin and the strict CSP is unchanged. No keys live in this repository:
// an upstream model endpoint and its key come from the environment. Without them a deterministic mock answers.
import { createServer } from 'node:http';
import { readFile, appendFile, stat, rename } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fnv1a } from '../src/engine/hash.js';

export const LIMITS = { bodyBytes: 8 * 1024, promptChars: 2000, maxOutTokens: 300, perMinute: 30 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const tokensOf = (s) => Math.ceil(s.length / 4);

// Deterministic stand-in used in tests and demos.
export const mockProvider = { name: 'mock', async complete(prompt) { const text = `Mock answer to: ${prompt.slice(0, 80)}`; return { text, inTok: tokensOf(prompt), outTok: tokensOf(text) }; } };

// Forwards to an OpenAI-style chat endpoint named in the environment (never in the repo).
export function httpProvider({ url, key, model, timeoutMs = 15000 }) {
  return {
    name: 'http',
    async complete(prompt) {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ model, max_tokens: LIMITS.maxOutTokens, messages: [{ role: 'user', content: prompt }] }) });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      const text = String(j.choices?.[0]?.message?.content ?? '');
      return { text, inTok: j.usage?.prompt_tokens ?? tokensOf(prompt), outTok: j.usage?.completion_tokens ?? tokensOf(text) };
    },
  };
}

// token: one access token or a list of them. Each token has its own spending cap and rate limit, so one
// group cannot use up another's allowance. state.spentMicro is the total across tokens.
export function createGateway({ token, capMicro = 500000, rateMicroPer1k = 2000, provider = mockProvider, logPath = null, logPrompts = false, siteDir = null, now = () => Date.now(), askTimeoutMs = 20000, maxLogBytes = 5 * 1024 * 1024 }) {
  const tokens = [].concat(token ?? []);
  if (!tokens.length || tokens.some((x) => typeof x !== 'string' || x.length < 16)) throw new Error('a token of at least 16 characters is required');
  const state = { spentMicro: 0, by: Object.fromEntries(tokens.map((x) => [x, { spentMicro: 0, hits: [] }])) };
  const cost = (inTok, outTok) => Math.ceil(((inTok + outTok) * rateMicroPer1k) / 1000);
  const log = async (rec) => {
    if (!logPath) return;
    try { if ((await stat(logPath)).size > maxLogBytes) await rename(logPath, `${logPath}.1`); } catch { /* no log yet */ }
    await appendFile(logPath, `${JSON.stringify({ ts: new Date(now()).toISOString(), ...rec })}\n`);
  };
  // Which configured token was presented (constant-time per candidate), or null.
  const match = (given) => {
    const a = Buffer.from(String(given ?? ''));
    let found = null;
    for (const x of tokens) { const b = Buffer.from(x); if (a.length === b.length && timingSafeEqual(a, b)) found = x; }
    return found;
  };
  const send = (res, code, obj) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(obj));

  const readBody = (req) => new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n <= LIMITS.bodyBytes) chunks.push(c); }); // extra bytes are read and dropped
    req.on('end', () => (n > LIMITS.bodyBytes ? reject(new Error('too_large')) : resolve(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/live/status' && req.method === 'GET') { const mine = match(req.headers['x-live-token']); return send(res, 200, { live: true, provider: provider.name, capMicro, spentMicro: mine ? state.by[mine].spentMicro : 0 }); }
    if (url.pathname === '/api/live/ask' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) { await log({ event: 'refused', why: 'origin' }); return send(res, 403, { error: 'origin' }); }
      const who = match(req.headers['x-live-token']);
      if (!who) { await log({ event: 'refused', why: 'token' }); return send(res, 401, { error: 'token' }); }
      const mine = state.by[who];
      const t = now();
      mine.hits = mine.hits.filter((x) => t - x < 60000);
      if (mine.hits.length >= LIMITS.perMinute) { await log({ event: 'refused', why: 'rate' }); return send(res, 429, { error: 'rate' }); }
      mine.hits.push(t);
      let body;
      try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.message === 'too_large' ? 413 : 400, { error: e.message === 'too_large' ? 'too_large' : 'format' }); }
      const prompt = typeof body?.prompt === 'string' ? body.prompt : '';
      if (!prompt.trim() || prompt.length > LIMITS.promptChars) return send(res, 400, { error: 'prompt' });
      // Reserve the worst case first, so concurrent requests can never overshoot the cap.
      const reserve = cost(tokensOf(prompt), LIMITS.maxOutTokens);
      if (mine.spentMicro + reserve > capMicro) { await log({ event: 'refused', why: 'cap', spentMicro: mine.spentMicro }); return send(res, 402, { error: 'cap', spentMicro: mine.spentMicro, capMicro }); }
      const add = (n) => { mine.spentMicro += n; state.spentMicro += n; };
      add(reserve);
      try {
        const out = await Promise.race([provider.complete(prompt), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), askTimeoutMs).unref())]);
        const actual = Math.min(reserve, cost(out.inTok, Math.min(out.outTok, LIMITS.maxOutTokens)));
        add(actual - reserve);
        await log({ event: 'ask', promptChars: prompt.length, promptHash: fnv1a(prompt), ...(logPrompts ? { prompt } : {}), inTok: out.inTok, outTok: out.outTok, costMicro: actual });
        return send(res, 200, { text: out.text.slice(0, 4000), costMicro: actual, spentMicro: mine.spentMicro, capMicro });
      } catch (e) {
        add(-reserve);
        const timedOut = e.message === 'timeout';
        await log({ event: 'error', why: timedOut ? 'timeout' : 'upstream' });
        return send(res, timedOut ? 504 : 502, { error: timedOut ? 'timeout' : 'upstream' });
      }
    }
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
    if (!siteDir || req.method !== 'GET') return send(res, 404, { error: 'not_found' });
    let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(siteDir, p));
    if (!file.startsWith(normalize(siteDir))) return send(res, 403, { error: 'forbidden' });
    try { res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); } catch { send(res, 404, { error: 'not_found' }); }
  });
  server.state = state;
  return server;
}
