# Running the live gateway

The gateway (`server/`) is separate from the GitHub Pages site. It is for a class run by an instructor, never for the public internet without the steps below.

## Start it

```bash
LIVE_TOKEN=group-a-token-1234,group-b-token-5678 LIVE_CAP_MICRO=500000 npm run live
```

- `LIVE_TOKEN`: one or more tokens (16 characters or more), separated by commas. Each token has its own spending cap and rate limit. If unset, one token is generated and printed.
- `LIVE_CAP_MICRO`: the cap per token in millionths of a dollar (500000 = $0.50).
- `LIVE_UPSTREAM_URL`, `LIVE_UPSTREAM_KEY`, `LIVE_UPSTREAM_MODEL`: an OpenAI-style chat endpoint. Keep the key in the environment of the server, never in a file in the repository. Without them a mock model answers.
- `LIVE_LOG`: audit log path (default `live-audit.jsonl`, rotated to `.1` at 5 MB). `LIVE_LOG_PROMPTS=1` also writes prompt text; leave it off unless your policy allows it.
- `LIVE_HOST`: bind address. The default `127.0.0.1` is reachable only from the same machine.

## Before others connect

1. Put it behind HTTPS (a reverse proxy such as Caddy or nginx that terminates TLS and forwards to `127.0.0.1:8787`). The token is sent in a header and must not travel in clear text.
2. Hand each group its own token; revoke by restarting without it.
3. Have the security review done (see "P7 as built" in the development plan).
4. Remind players not to type real company, customer or personal data. The log keeps who asked what size and when.

Open the game from the gateway at `/?live=1`; the "Live mode" link then appears.
