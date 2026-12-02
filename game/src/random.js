// Seeded randomness: one tiny generator so every decorative scatter, AI
// wobble and crowd colour is repeatable from a seed. The screenshot stages
// pass seed 1, so the same track dressing shows up every run.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A friendly wrapper around mulberry32 with the helpers the game uses.
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    // Uniform float in [a, b).
    range(a, b) {
      return a + (b - a) * next();
    },
    // Uniform integer in [a, b] inclusive.
    int(a, b) {
      return a + Math.floor(next() * (b - a + 1));
    },
    // One element of an array, uniformly.
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // True with probability p.
    chance(p) {
      return next() < p;
    },
  };
}
