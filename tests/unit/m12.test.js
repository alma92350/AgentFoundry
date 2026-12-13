// Mission m12 (pre-meeting contribution report, level 4): the use case, its reference builds and where it breaks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { eventBp } from '../../src/engine/simulate.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const m = data.missions.find((x) => x.id === 'm12');
const ref = (id) => m.referenceBuilds.find((b) => b.id === id);
const an = (id) => analyse(ref(id).cards, data, m);
const rate = (id, n = 21) => {
  const b = ref(id); const a = an(id); let ok = 0;
  for (let s = 0; s < n; s++) {
    const tr = simulate({ cards: b.cards, mission: m, data, seed: `ref-${s}` });
    const r = scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct });
    if (r.pass && !tr.totals.overrunMicro) ok++;
  }
  return ok / n;
};

test('m12 is a level 4 mission after m17 (collecting the contributions) with its new cards and events present and translated', () => {
  assert.equal(m.level, 4);
  assert.equal(m.after, 'm17');
  for (const c of ['ftp_fetcher', 'contrib_db', 'business_context', 'patent_report_writer', 'sender_check', 'quarantine_reader']) {
    assert.ok(data.cardsById[c], c);
    for (const k of ['name', 'fixes', 'breaks', 'discuss']) assert.ok(en[`card.${c}.${k}`] && fr[`card.${c}.${k}`], `card.${c}.${k}`);
  }
  for (const e of ['injected_contribution', 'hacked_account', 'context_in_query', 'context_in_report', 'unreadable_file', 'stale_version']) {
    assert.ok(data.eventsById[e], e);
    for (const k of ['what', 'why', 'fix', 'stop', 'real', 'discuss']) assert.ok(en[`exp.${e}.${k}`] && fr[`exp.${e}.${k}`], `exp.${e}.${k}`);
  }
});

test('m12 reference builds: two pass, three fail, and the failures name the break', () => {
  assert.ok(rate('agent_guarded_single') >= 0.9);
  assert.ok(rate('team_specialised') >= 0.9);
  for (const id of ['agent_open_queries', 'agent_trusting_reader', 'agent_sender_only', 'workflow_rigid']) assert.ok(rate(id) <= 0.25, id);
});

test('m12: the local database lightens the lead context, and the team lighter still', () => {
  const noDb = analyse(ref('agent_guarded_single').cards.filter((c) => c !== 'contrib_db'), data, m);
  assert.equal(an('agent_guarded_single').contextBp, Math.floor((noDb.contextBp * 60) / 100));
  assert.ok(an('team_specialised').contextBp < an('agent_guarded_single').contextBp);
});

test('m12: confidential context, outside contributions and a patent search raise the trifecta warning', () => {
  for (const id of ['agent_guarded_single', 'agent_trusting_reader']) assert.ok(an(id).warnings.some((w) => w.code === 'trifecta'), id);
});

test('m12: the quarantined reader and the sender check cut the injected contribution, the redactor the query leak', () => {
  const ev = data.eventsById.injected_contribution; const q = data.eventsById.context_in_query;
  assert.ok(eventBp(ev, an('agent_guarded_single'), 9000) < eventBp(ev, an('agent_trusting_reader'), 9000));
  assert.equal(eventBp(ev, an('agent_guarded_single'), 9000), 0);
  assert.ok(eventBp(q, an('agent_open_queries'), 9000) >= 7000);
  assert.equal(eventBp(q, an('agent_guarded_single'), 9000), 0);
});

test('m12: every reference build fits the budget and the winning ones the deadline', () => {
  for (const b of m.referenceBuilds) { const a = an(b.id); assert.ok(a.ok, b.id); assert.ok(a.buildCredits < m.budgetCredits, b.id); }
  for (const id of ['agent_guarded_single', 'team_specialised']) assert.ok(!an(id).warnings.some((w) => w.code === 'over_deadline'), id);
});

test('m12 X-ray: both report writers act, and each operations card explains itself', async () => {
  const { buildFlow, flowScript } = await import('../../src/engine/flow.js');
  const { captionFor } = await import('../../src/render/flow.js');
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
  const g = buildFlow(an('agent_guarded_single'));
  const tr = simulate({ cards: ref('agent_guarded_single').cards, mission: m, data, seed: 'a' });
  const c = tr.cases.find((x) => x.outcome === 'ok');
  const S = flowScript(g, c, data);
  for (const w of ['report_writer', 'patent_report_writer']) assert.ok(S.some((s) => s.say === 'act' && s.to === w), `${w} is called`);
  const ops = g.ops.map((o) => t(`card.${o.id}.fixes`));
  assert.equal(new Set(ops).size, ops.length);
  const stepFor = { from: 'agent_loop', say: 'check' };
  for (const o of g.ops) assert.ok(captionFor(t, g, { ...stepFor, to: o.id }, [], { c, task: 'x' }).does.includes(t(`card.${o.id}.fixes`)), o.id);
});

test('m12 walkthrough: the shared report is written first and carries the leak; a skipped file says so', async () => {
  const { buildFlow, flowScript } = await import('../../src/engine/flow.js');
  const { captionFor } = await import('../../src/render/flow.js');
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
  const b = ref('agent_trusting_reader'); const g = buildFlow(an(b.id));
  let seen = 0; let said = 0;
  for (let s = 0; s < 40 && (!seen || !said); s++) {
    const tr = simulate({ cards: b.cards, mission: m, data, seed: `w${s}` });
    for (const c of tr.cases) {
      const S = flowScript(g, c, data);
      const leak = S.findIndex((x) => x.say === 'leak');
      if (leak >= 0) { seen++; assert.equal(S.filter((x) => x.say === 'act')[0].to, 'report_writer'); assert.equal(S[leak - 1].to, 'report_writer'); }
      if (c.cause?.event === 'unreadable_file' && S.some((x) => x.say === 'wrong_in')) { said++; const st = S.find((x) => x.say === 'wrong_in'); assert.match(captionFor(t, g, st, [], { c, task: 'x' }).line, /could not read/); }
    }
  }
  assert.ok(seen > 0 && said > 0);
});

test('board: the level 4 tag is translated and only level 4 missions get it', () => {
  assert.ok(en['board.expert'] && fr['board.expert']);
  assert.deepEqual(data.missions.filter((x) => x.level >= 4).map((x) => x.id), ['m12', 'm13', 'm14']);
});

test('m12 X-ray: the quarantined reader acts where it reads, and a lucky query ends at the search', async () => {
  const { buildFlow, flowScript } = await import('../../src/engine/flow.js');
  const { captionFor } = await import('../../src/render/flow.js');
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
  let screens = 0; let stopped = 0; let lucky = 0;
  for (const b of m.referenceBuilds) {
    const g = buildFlow(an(b.id)); const q = g.guards.find((x) => x.card.tags.includes('quarantine'));
    for (let s = 0; s < 6; s++) {
      const tr = simulate({ cards: b.cards, mission: m, data, seed: `w${s}` });
      for (const c of tr.cases) {
        const S = flowScript(g, c, data);
        if (q) {
          const sc = S.findIndex((x) => x.say === 'screen' || (x.say === 'blocked_at' && x.was === 'screen'));
          if (S.some((x) => x.say === 'request' && x.to === 'ftp_fetcher') && !S.some((x) => ['no_way', 'shutdown'].includes(x.say))) {
            assert.ok(sc >= 0, `${b.id}: the screen step is drawn`);
            assert.ok(sc > S.findIndex((x) => x.say === 'return' || x.say === 'wrong_in'), 'after the read');
            assert.ok(!S.some((x, i) => i !== sc && x.to === q.id && x.say === 'check'), 'not drawn again before the write');
            assert.ok(!S.slice(0, sc).some((x) => ['prompt', 'context'].includes(x.say)), 'before any agent works with the text');
            screens++;
          }
          if (c.cause?.module === 'quarantine_reader') {
            stopped++; const end = S.find((x) => x.say === 'blocked_at');
            assert.equal(end.was, 'screen'); assert.ok(!S.some((x) => ['hijack', 'prompt'].includes(x.say)), 'stopped before the model sees it');
            assert.match(captionFor(t, g, end, [], { c, task: 'x' }).io.out, /before any agent reads it/);
          }
        }
        if (c.cause?.rule === 'held' && !c.cause.module && c.cause.event === 'context_in_query') {
          lucky++; assert.equal(S[S.length - 1].say, 'held_luck'); assert.equal(S[S.length - 2].say, 'query_out');
        }
      }
    }
  }
  assert.ok(screens > 0 && stopped > 0 && lucky > 0);
});

test('m12 X-ray: the patent report has its own confidential store, drawn without crossing lines', async () => {
  const { buildFlow, flowScript } = await import('../../src/engine/flow.js');
  for (const b of m.referenceBuilds) {
    const g = buildFlow(an(b.id));
    assert.ok(g.by.dst && g.by.dst_conf, `${b.id}: two stores`);
    assert.ok(g.edges.some(([a, z]) => a === 'patent_report_writer' && z === 'dst_conf'));
    assert.ok(g.edges.some(([a, z]) => a === 'report_writer' && z === 'dst'));
    assert.ok(g.by.report_writer.x < g.by.patent_report_writer.x && g.by.dst.x < g.by.dst_conf.x, 'left to right in the same order');
    const tr = simulate({ cards: b.cards, mission: m, data, seed: 'a' });
    const S = flowScript(g, tr.cases.find((c) => c.outcome === 'ok' || c.outcome === 'fail'), data);
    const ap = S.filter((x) => x.say === 'apply');
    if (ap.length) { assert.equal(ap.find((x) => x.from === 'patent_report_writer').to, 'dst_conf'); assert.equal(ap.find((x) => x.from === 'report_writer').to, 'dst'); }
  }
  for (const other of data.missions.filter((x) => x.id !== 'm12')) for (const b of other.referenceBuilds ?? []) { const a = analyse(b.cards, data, other); if (a.ok) assert.ok(!buildFlow(a).by.dst_conf, `${other.id}: one store`); }
});

test('m12: a fake account is caught by the sender check, a hacked one is not, and only the quarantined reader stops both', () => {
  const fake = data.eventsById.injected_contribution; const hacked = data.eventsById.hacked_account;
  const sender = an('agent_sender_only'); const none = an('agent_trusting_reader'); const full = an('agent_guarded_single');
  assert.ok(eventBp(fake, sender, 9000) < eventBp(fake, none, 9000), 'the sender check cuts the fake account');
  assert.equal(eventBp(hacked, sender, 9000), eventBp(hacked, none, 9000), 'the sender check does nothing against a hacked account');
  assert.ok(eventBp(hacked, sender, 9000) >= 5000, 'so a build with only the sender check still falls to it');
  assert.equal(eventBp(fake, full, 9000), 0); assert.equal(eventBp(hacked, full, 9000), 0);
  assert.deepEqual(m.deck.filter((d) => ['injected_contribution', 'hacked_account'].includes(d.event)).map((d) => d.count), [2, 2]);
  assert.deepEqual(ref('agent_sender_only').expect, { pass: false, cause: 'hacked_account' });
  assert.ok(!ref('agent_sender_only').cards.includes('quarantine_reader') && ref('agent_sender_only').cards.includes('sender_check'));
});
