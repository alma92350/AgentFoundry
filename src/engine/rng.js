// Seeded, keyed random streams. No Math.random: every draw comes from derive(seed, ...keys),
// so adding a card or an event never reshuffles unrelated outcomes.
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function sfc32(a, b, c, d) {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  };
}

export function rngFromString(s) {
  const seed = xmur3(String(s));
  const next = sfc32(seed(), seed(), seed(), seed());
  for (let i = 0; i < 12; i++) next(); // warm up
  return {
    u32: next,
    int: (n) => next() % n,
    bp: () => next() % 10000, // basis points 0..9999
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = next() % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

export const derive = (seed, ...keys) => rngFromString([seed, ...keys].join('|'));
