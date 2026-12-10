// Pure hash router: no DOM access here so it can be unit tested in Node.
const ROUTES = [
  { name: 'board', pattern: /^\/board$/ },
  { name: 'workshop', pattern: /^\/workshop\/([a-z0-9_-]+)$/, params: ['missionId'] },
  { name: 'replay', pattern: /^\/replay$/ },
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
