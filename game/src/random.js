// Sirocco Sprint — random.js
// Seeded randomness only. Nothing in the simulation ever calls Math.random
// or Date.now: the same seed always replays the same race, which is what
// makes the screenshot scenes and the determinism check reproducible.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small deterministic helper: returns a function that yields values in
// [min, max) from a seeded stream.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// Deterministic pick from an array, by index derived from the stream.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}
