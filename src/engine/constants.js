export const ENGINE_VERSION = '0.1.0';
export const TRACE_VERSION = 1;
export const START_TRUST = 100;
export const START_ATTENTION = 12;
export const BLIND_BELOW = 4; // reviewer attention below this: approvals are given without reading
export const CREDIT_MICRO = 100000; // 1 credit = US$0.10 = 100,000 micro-dollars
export const TOKENS = { agent: { in: 60000, out: 4000 }, workflow: { in: 6000, out: 1000 }, script: { in: 0, out: 0 } };
export const GATE_CATCH_BP = { plain: 6000, diff: 9000 };
export const APPROVAL_COST = { plain: 1, diff: 2 };
export const PASS_RATE_BP = 7000;
export const GOOD_OUTCOMES = new Set(['ok', 'caught', 'blocked']);
export const DEFAULT_CASES = 50;
