// Pure hash router: no DOM access here so it can be unit tested in Node.
const ID = '([a-z0-9_-]+)';
const ROUTES = [
  { name: 'board', pattern: /^\/board$/ },
  { name: 'workshop', pattern: new RegExp(`^/workshop/${ID}$`), params: ['missionId'] },
  { name: 'run', pattern: new RegExp(`^/run/${ID}$`), params: ['missionId'] },
  { name: 'debrief', pattern: new RegExp(`^/debrief/${ID}$`), params: ['missionId'] },
  { name: 'replay', pattern: /^\/replay(?:\/([a-z0-9_-]+))?$/, params: ['missionId'] },
  { name: 'redteam', pattern: /^\/redteam(?:\/([a-z0-9_-]+))?$/, params: ['missionId'] },
  { name: 'team', pattern: /^\/team$/ },
  { name: 'learn', pattern: /^\/learn$/ },
  { name: 'live', pattern: /^\/live$/ },
  { name: 'editor', pattern: /^\/editor$/ },
  { name: 'results', pattern: /^\/results$/ },
  { name: 'prices', pattern: /^\/prices$/ },
  { name: 'about', pattern: /^\/about$/ },
];

export function parseHash(hash) {
  const raw = String(hash ?? '').replace(/^#/, '') || '/board';
  const [path, query = ''] = raw.split('?');
  for (const r of ROUTES) {
    const m = r.pattern.exec(path);
    if (m) {
      const params = {};
      (r.params ?? []).forEach((p, i) => { params[p] = m[i + 1]; });
      return { name: r.name, params, query: Object.fromEntries(new URLSearchParams(query)) };
    }
  }
  return { name: 'notfound', params: {}, query: {} };
}
