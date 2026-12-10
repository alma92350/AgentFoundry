import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../helpers/load-data.mjs';
import { analyse } from '../../src/engine/index.js';

const { data } = await loadData();
const codes = (cards, m) => analyse(cards, data, data.missionsById[m]).errors.map((e) => e.code);

test('typed slots: one core, model rules', () => {
  assert.deepEqual(codes([], 'm00'), ['no_core']);
  assert.ok(codes(['script_app', 'agent_loop'], 'm00').includes('many_core'));
  assert.ok(codes(['script_app', 'model_small'], 'm00').includes('script_model'));
  assert.ok(codes(['agent_loop'], 'm00').includes('agent_no_model'));
  assert.ok(codes(['agent_loop', 'model_small', 'model_workhorse'], 'm00').includes('many_model'));
});
test('workflow without a model is allowed and behaves as a script', () => {
  const a = analyse(['workflow_engine', 'file_reader', 'file_writer'], data, data.missionsById.m00);
  assert.equal(a.ok, true); assert.equal(a.effCore, 'script'); assert.equal(a.core, 'workflow');
});
test('conflicts, offers, limits and budget are enforced', () => {
  assert.ok(codes(['agent_loop', 'model_small', 'chat_adapter_rw', 'chat_reader'], 'm10').includes('conflict'));
  assert.ok(codes(['script_app', 'chat_reader'], 'm00').includes('not_offered'));
  assert.ok(codes(['agent_loop', 'model_small', 'system_prompt', 'file_reader', 'file_writer', 'budget_limit', 'workflow_engine', 'script_app', 'model_frontier'], 'm00').includes('card_limit'));
});
test('the read / change / send panel reports capabilities', () => {
  const a = analyse(['agent_loop', 'model_small', 'chat_adapter_rw'], data, data.missionsById.m10);
  assert.deepEqual([a.caps.reads, a.caps.sends], [['chat'], ['chat']]);
  assert.equal(a.flags.untrusted, true); assert.equal(a.flags.outbound, true); assert.equal(a.flags.trifecta, false);
});
test('red state needs private data, untrusted input and an outbound channel together', () => {
  const m = 'm10';
  const red = analyse(['agent_loop', 'model_small', 'chat_adapter_rw', 'credentials_in_context'], data, data.missionsById[m]);
  assert.equal(red.flags.trifecta, true);
  const vault = analyse(['agent_loop', 'model_small', 'chat_adapter_rw', 'secret_vault'], data, data.missionsById[m]);
  assert.equal(vault.flags.trifecta, false);
  const noPost = analyse(['agent_loop', 'model_small', 'chat_reader', 'credentials_in_context'], data, data.missionsById[m]);
  assert.equal(noPost.flags.trifecta, false);
});
test('missing needs are warned about', () => {
  const a = analyse(['script_app', 'file_reader'], data, data.missionsById.m00);
  assert.deepEqual(a.missing, ['changes:files']);
  assert.ok(a.warnings.some((w) => w.code === 'missing_need'));
});
