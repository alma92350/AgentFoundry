// Loads and prepares all game data. fetchText(path) -> Promise<string>: fetch() in the browser, fs in Node.
import { prepareData } from '../engine/data.js';

export async function loadAll(fetchText) {
  const manifestText = await fetchText('data/manifest.json');
  const manifest = JSON.parse(manifestText);
  const simPaths = ['data/cards.json', 'data/events.json', 'data/prices.json', ...manifest.missions.map((m) => `data/missions/${m}.json`)];
  const texts = await Promise.all(simPaths.map(fetchText));
  const [cards, events, prices, ...missions] = texts.map((x) => JSON.parse(x));
  const missionSchema = JSON.parse(await fetchText('data/schemas/mission.schema.json'));
  const learning = JSON.parse(await fetchText('data/learning.json'));
  const stringsText = await fetchText('data/strings/en.json');
  const frText = await fetchText('data/strings/fr.json');
  const data = prepareData({ cards, events, prices, missions }, [manifestText, ...texts]);
  return { data, strings: JSON.parse(stringsText), frStrings: JSON.parse(frText), learning, raw: { missionSchema, manifest, cards, events, prices, missions } };
}
