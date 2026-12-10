import { fnv1a } from './hash.js';

// raw = { cards, events, prices, missions: [..] } parsed JSON; rawTexts = same files as strings (for the hash).
export function prepareData(raw, rawTexts = null) {
  const by = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  const cards = [...raw.cards.cards].sort((a, b) => (a.id < b.id ? -1 : 1));
  const events = [...raw.events.events].sort((a, b) => (a.id < b.id ? -1 : 1));
  const missions = [...raw.missions].sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    cards, cardsById: by(cards),
    events, eventsById: by(events),
    missions, missionsById: by(missions),
    prices: raw.prices, modelsById: by(raw.prices.models),
    hash: rawTexts ? fnv1a(rawTexts.join('\u0000')) : 'nohash',
  };
}
