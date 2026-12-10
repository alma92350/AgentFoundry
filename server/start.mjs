// Usage: LIVE_TOKEN=... node server/start.mjs [siteDir] [port]. Binds to 127.0.0.1 unless LIVE_HOST is set.
// Upstream (optional): LIVE_UPSTREAM_URL, LIVE_UPSTREAM_KEY, LIVE_UPSTREAM_MODEL. Cap: LIVE_CAP_MICRO (default $0.50).
import { randomBytes } from 'node:crypto';
import { createGateway, httpProvider, mockProvider } from './gateway.mjs';

const env = process.env;
// LIVE_TOKEN may list several tokens separated by commas; each gets its own cap and rate limit.
const token = env.LIVE_TOKEN ? env.LIVE_TOKEN.split(',').map((x) => x.trim()) : [randomBytes(12).toString('hex')];
const provider = env.LIVE_UPSTREAM_URL && env.LIVE_UPSTREAM_KEY ? httpProvider({ url: env.LIVE_UPSTREAM_URL, key: env.LIVE_UPSTREAM_KEY, model: env.LIVE_UPSTREAM_MODEL ?? 'default' }) : mockProvider;
const gw = createGateway({ token, provider, capMicro: Number(env.LIVE_CAP_MICRO ?? 500000), logPath: env.LIVE_LOG ?? 'live-audit.jsonl', logPrompts: env.LIVE_LOG_PROMPTS === '1', siteDir: process.argv[2] ?? '_site' });
gw.listen(Number(process.argv[3] ?? 8787), env.LIVE_HOST ?? '127.0.0.1', () => {
  console.log(`live gateway (${provider.name}) on port ${process.argv[3] ?? 8787}. Open /?live=1 and enter this token: ${token.join(', ')}`);
});
