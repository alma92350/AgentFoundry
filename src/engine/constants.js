export const ENGINE_VERSION = '0.1.0';
export const TRACE_VERSION = 1;
export const START_TRUST = 100;
export const START_ATTENTION = 12;
export const BLIND_BELOW = 4; // reviewer attention below this: approvals are given without reading
export const CREDIT_MICRO = 100000; // 1 credit = US$0.10 = 100,000 micro-dollars
// A second agent working for the build: explorers, an independent reviewer, a vote, a sandboxed worker or helper models.
// With an agent core that is a team; with a workflow core it is a workflow with agent steps (the hybrid shape).
export const TEAM_TAGS = ['fanout', 'independent_review', 'consensus', 'sandboxed_agents', 'helper_model'];
export const TOKENS = { agent: { in: 60000, out: 4000 }, workflow: { in: 6000, out: 1000 }, script: { in: 0, out: 0 } };
export const GATE_CATCH_BP = { plain: 6000, diff: 9000 };
export const APPROVAL_COST = { plain: 1, diff: 2 };
export const PASS_RATE_BP = 7000;
// Parallel explorers share one model, so part of their errors are the same blind spot (they all miss together).
export const CORRELATION_BP = 5000;
// Explorers on a model other than the lead's share fewer blind spots with it.
export const CORRELATION_MIXED_BP = 3000;
// A team on a self-hosted model keeps the GPUs busier: cheaper per token, longer queues.
export const UTIL_PER_EXPLORER_BP = 1500;
export const UTIL_MAX_BP = 8500;
export const GOOD_OUTCOMES = new Set(['ok', 'caught', 'blocked']);
export const DEFAULT_CASES = 50;
export const SANDBOX_CASES = 10;
export const SANDBOX_HALF_DAYS = 2; // one build day per sandbox run
export const MAX_SANDBOX = 3;
export const LUCK_SEEDS = 20;
export const ROBUST_AT = 16; // passes out of 20 hidden seeds
export const FRAGILE_BELOW = 10;
export const QUERY_CACHE_SAVES_PCT = 50; // a cache of earlier answers removes half of the repeated searches
export const CONTEXT_DB_PCT = 60; // a local database the agents query keeps most of the reading out of the lead's window
export const CONTEXT_LEAD_PCT = 35; // a lead that delegates to explorers carries only their summaries: this share of a single agent's context load
// Every loop round re-sends the lead's context: at full load an agent sends this many more input tokens per case.
export const CONTEXT_FULL_IN_TOKENS = 60000;
