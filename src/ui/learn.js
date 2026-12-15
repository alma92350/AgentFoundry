import { h } from './h.js';
import { recordTest, learningSummary } from '../state/learning.js';
import { playerSheet } from '../state/classsheet.js';
import { downloadText } from '../export/usecase.js';

let name = '';
let picks = [];
let shown = null; // feedback after a test: { phase, answers }

export function learnScreen(app) {
  const { t, data, store } = app;
  const qs = app.learning.questions;
  const save = store.get().save;
  const sum = learningSummary(save);
  const phase = sum.before === null ? 'before' : 'after';
  const msg = h('p', { role: 'status', 'data-fid': 'learn-msg' });
  const submit = () => {
    if (picks.length < qs.length || picks.some((x) => x === undefined)) { msg.textContent = t('learn.pick'); return; }
    app.setSave(recordTest(store.get().save, phase, qs, picks));
    shown = { phase, answers: [...picks] };
    picks = [];
    app.rerender();
  };
  const question = (q, i) => h('fieldset', {}, h('legend', {}, `${i + 1}. ${t(`learn.${q.id}.text`)}`),
    [0, 1, 2].map((o) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: `q-${q.id}`, 'data-fid': `learn-${q.id}-${o}`, checked: picks[i] === o, onchange: () => { picks[i] = o; } }), ' ', t(`learn.${q.id}.o${o}`))));
  const feedback = shown ? h('div', { class: 'card', 'data-fid': 'learn-feedback' }, h('p', {}, t('learn.saved')),
    shown.phase === 'after' ? qs.map((q, i) => h('p', {}, h('strong', {}, shown.answers[i] === q.correct ? t('learn.right') : t('learn.wrong')), ' ', t(`learn.${q.id}.why`))) : null) : null;
  const sheetName = h('input', { type: 'text', maxlength: 40, 'data-fid': 'learn-name', value: name, oninput: (e) => { name = e.target.value; } });
  const score = (v, k) => (v === null ? t('learn.none') : t(k, { n: v, max: qs.length }));
  return h('section', {}, h('h2', {}, t('learn.title')), h('p', {}, t('learn.intro')),
    h('p', { 'data-fid': 'learn-summary' }, score(sum.before, 'learn.before'), ' · ', score(sum.after, 'learn.after')),
    feedback,
    h('h3', {}, t(`learn.phase.${phase}`)),
    qs.map(question), msg,
    h('p', {}, h('button', { class: 'btn primary', type: 'button', 'data-fid': 'learn-submit', onclick: submit }, t('learn.submit'))),
    h('div', { class: 'card' }, h('h3', {}, t('class.export')),
      h('p', {}, h('label', {}, t('class.name'), ' ', sheetName)),
      h('button', { class: 'btn', type: 'button', 'data-fid': 'class-export', onclick: () => downloadText('results.json', JSON.stringify(playerSheet(store.get().save, data.missions, name), null, 1)) }, t('class.export'))));
}
