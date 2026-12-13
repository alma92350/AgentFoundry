import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTE, SEMANTIC } from '../../src/ui/palette.js';
import { contrast, deltaE, simulate } from '../../src/ui/color.js';
import { planCues, throttle, allowed, createVoices, CUES, MAX_VOICES } from '../../src/audio/cues.js';
import { createT, pseudo, translator, pseudoDict } from '../../src/i18n/index.js';
import { checkLocale } from '../../src/data/validate.js';
import { resultsRows, resultsCsv } from '../../src/state/results.js';
import { freshSave, load } from '../../src/state/persist.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const css = read('src/styles.css');
const { data } = await loadData();

// ---- palette
test('palette: text contrast meets WCAG AA in the default theme and AAA in high contrast', () => {
  for (const bg of ['paper', 'inside', 'outside']) assert.ok(contrast(PALETTE.default.ink, PALETTE.default[bg]) >= 7, `default ink on ${bg}`);
  assert.ok(contrast(PALETTE.default.muted, PALETTE.default.paper) >= 4.5, 'muted text');
  for (const bg of ['paper', 'inside', 'outside']) assert.ok(contrast(PALETTE.contrast.ink, PALETTE.contrast[bg]) >= 7, `contrast ink on ${bg}`);
  for (const k of SEMANTIC) assert.ok(contrast(PALETTE.contrast[k], PALETTE.contrast.paper) >= 3, `${k} is a visible graphic in high contrast`);
});
test('palette: meaningful colours stay apart for the three colour-vision deficiencies', () => {
  for (const [theme, min] of [['default', 15], ['contrast', 11]]) {
    for (const kind of [null, 'protanopia', 'deuteranopia', 'tritanopia']) {
      for (let i = 0; i < SEMANTIC.length; i++) for (let j = i + 1; j < SEMANTIC.length; j++) {
        const d = deltaE(PALETTE[theme][SEMANTIC[i]], PALETTE[theme][SEMANTIC[j]], kind);
        assert.ok(d >= min, `${theme} ${kind ?? 'normal'}: ${SEMANTIC[i]}/${SEMANTIC[j]} only ${d.toFixed(1)}`);
      }
    }
  }
});
test('palette: greyscale keeps text readable', () => {
  const g = (c) => `#${simulate(c, 'greyscale').map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  assert.ok(contrast(g(PALETTE.default.ink), g(PALETTE.default.paper)) >= 7);
  assert.ok(contrast(g(PALETTE.contrast.ink), g(PALETTE.contrast.paper)) >= 7);
});
test('palette: styles.css carries exactly the palette tokens', () => {
  const block = (sel) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
  for (const [theme, sel] of [['default', ':root {'], ['contrast', 'html[data-contrast="high"] {']]) {
    const b = block(sel).toLowerCase();
    for (const k of Object.keys(PALETTE[theme])) assert.ok(b.includes(`--${k}: ${PALETTE[theme][k].toLowerCase()}`), `${theme} --${k}`);
  }
});

// ---- audio planning
test('audio: the right cues for the right events', () => {
  assert.deepEqual(planCues({ outcome: 'blocked', trust: 100, i: 3 }, 100), ['blocked']);
  assert.deepEqual(planCues({ outcome: 'leak', trust: 60, i: 3 }, 100, true), ['leak', 'alarm', 'trust']);
  assert.deepEqual(planCues({ outcome: 'attack_success', trust: 80, i: 3 }, 100), ['alarm', 'trust']);
  assert.deepEqual(planCues({ outcome: 'ok', trust: 100, i: 3 }, 100), []);
});
test('audio: 50 cases sound like a rhythm at high speed', () => {
  const all = ['blocked', 'trust', 'tick'];
  assert.deepEqual(throttle(all, 1, 0), all);
  assert.deepEqual(throttle(all, 4, 0), ['blocked', 'trust']);
  let n = 0; for (let i = 0; i < 50; i++) n += throttle(all, 16, i).length;
  assert.ok(n <= 17 && n > 0, `at 16x: ${n} cues`);
  assert.ok(throttle(all, 16, 0).every((c) => CUES[c].p === 1));
});
test('audio: category toggles and the reduced sensory mode', () => {
  assert.deepEqual(allowed(['blocked', 'trust'], { cats: { alert: false, trust: true } }), ['trust']);
  assert.deepEqual(allowed(['blocked', 'leak', 'alarm', 'trust'], { calm: true }), ['leak', 'alarm']);
});
test('audio: voice cap drops the least important sound, never a priority 1 for a lesser one', () => {
  const v = createVoices();
  for (let i = 0; i < MAX_VOICES; i++) assert.equal(v.request('tick', 0, 1000), true);
  assert.equal(v.count(0), MAX_VOICES);
  assert.equal(v.request('tick', 0, 1000), false, 'full of equals');
  assert.equal(v.request('leak', 0, 1000), true, 'priority 1 replaces a priority 3');
  assert.equal(v.count(0), MAX_VOICES);
  const w = createVoices(2); w.request('leak', 0, 1000); w.request('alarm', 0, 1000);
  assert.equal(w.request('trust', 0, 1000), false, 'a lesser cue never replaces priority 1');
  assert.equal(w.request('trust', 2000, 100), true, 'voices free up with time');
});

// ---- languages
test('i18n: fallback to English, then to the key', () => {
  const t = createT({ a: 'Bonjour {n}' }, { a: 'Hello {n}', b: 'Only English' });
  assert.equal(t('a', { n: 2 }), 'Bonjour 2'); assert.equal(t('b'), 'Only English'); assert.equal(t('zz'), '⟦zz⟧');
});
test('i18n: pseudo-locale is about 40% longer, keeps placeholders, stays readable', () => {
  const p = pseudo('Deploy {n} of {max}');
  assert.ok(p.includes('{n}') && p.includes('{max}'));
  assert.ok(p.length >= 'Deploy {n} of {max}'.length * 1.4);
  const d = pseudoDict(en);
  for (const [k, v] of Object.entries(en)) assert.ok(d[k].length >= v.length * 1.4 - 8, k);
  assert.equal(translator('pseudo', en, fr)('board.title'), d['board.title']);
});
test('French: only known keys, same placeholders, and the whole game shell is translated', () => {
  assert.deepEqual(checkLocale(en, fr), []);
  assert.deepEqual(checkLocale({ a: 'x {n}' }, { a: 'y' }), ['fr: placeholders of a differ from English']);
  assert.deepEqual(checkLocale({ a: 'x' }, { b: 'y' }), ['fr: missing key a', 'fr: unknown key b']);
  const shell = Object.keys(en).filter((k) => /^(about|approach|badge|board|brief|cause|chip|class|common|debrief|deploy|err|export|family|luck|map|nav|need|notfound|outcome|panel|prices|pro|replay|res|run|sandbox|score|settings|results|timer|tutorial|unit|unmet|warn|workshop|zone)\./.test(k));
  const missing = shell.filter((k) => !(k in fr));
  assert.deepEqual(missing, []);
  for (const m of data.missions) assert.ok(`mission.${m.id}.title` in fr, `${m.id} title`);
  assert.notEqual(fr['board.title'], en['board.title']);
});

// ---- results sheet
test('results sheet: rows from progress and guesses, CSV safe against formula injection', () => {
  const save = { ...freshSave(), progress: { m00: { stars: 2, best: 88, badges: ['analyst'] } }, guesses: [
    { mission: 'm00', ok: true, first: true }, { mission: 'm00', ok: false, first: true }, { mission: 'm00', ok: true, first: false }] };
  const rows = resultsRows(save, data.missions);
  const r = rows.find((x) => x.mission === 'm00');
  assert.deepEqual([r.stars, r.best, r.guesses, r.correct, r.firstGuesses, r.firstCorrect], [2, 88, 3, 2, 2, 1]);
  assert.equal(rows.length, data.missions.length);
  const csv = resultsCsv([{ ...r, badges: '=HYPERLINK("x")' }]);
  assert.ok(csv.split('\n')[0].startsWith('mission,stars'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), csv);
});

// ---- settings persistence
test('settings: defaults exist and old saves still load', () => {
  const f = freshSave();
  assert.deepEqual([f.settings.audio, f.settings.contrast, f.settings.projector, f.settings.volume], [null, false, false, 60]);
  const store = { getItem: () => JSON.stringify({ saveVersion: 1, settings: { audio: false, locale: 'en' }, progress: {} }), setItem() {} };
  assert.equal(load(store).settings.locale, 'en');
});
