// Periodic square lattice, zero field, J = k_B = 1. Works in a browser or Node.
"use strict";
const Ising = (() => {
  const TC = 2 / Math.asinh(1);

  function temperature(t) {
    if (!Number.isFinite(t) || t <= 0) throw new RangeError("Temperature must be positive");
    return t;
  }

  // Seeded Mulberry32 stream for replaying a demonstration.
  function generator(seed) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
      throw new RangeError("Seed must be a 32-bit unsigned integer");
    return () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Lattice {
    constructor(size, seed, start = "random") {
      if (!Number.isInteger(size) || size < 2 || size > 512) throw new RangeError("Invalid size");
      if (!["random", "up"].includes(start)) throw new RangeError("Invalid initial state");
      this.size = size;
      this.n = size * size;
      this.random = generator(seed);
      this.spins = Int8Array.from({length: this.n},
        () => start === "up" || this.random() < 0.5 ? 1 : -1);
      this.bonds = new Int32Array(4 * this.n);
      this.energy = this.moment = this.sweeps = 0;
      for (let i = 0; i < this.n; i++) {
        const right = i % size === size - 1 ? i + 1 - size : i + 1;
        const left = i % size === 0 ? i - 1 + size : i - 1;
        const down = (i + size) % this.n;
        const up = (i + this.n - size) % this.n;
        this.bonds.set([right, left, down, up], 4 * i);
        this.energy -= this.spins[i] * (this.spins[right] + this.spins[down]);
        this.moment += this.spins[i];
      }
    }

    sweep(t) {
      const p4 = Math.exp(-4 / temperature(t)), p8 = p4 * p4;
      const {random, spins: s, bonds: b, n} = this;
      let accepted = 0;
      for (let k = 0; k < n; k++) {
        const i = Math.floor(random() * n);
        const j = 4 * i;
        const change = 2 * s[i] * (s[b[j]] + s[b[j+1]] + s[b[j+2]] + s[b[j+3]]);
        if (change <= 0 || random() < (change === 4 ? p4 : p8)) {
          this.energy += change;
          this.moment -= 2 * s[i];
          s[i] = -s[i];
          accepted++;
        }
      }
      this.sweeps++;
      return accepted / n;
    }
  }

  // Independent reference. Enumerate once, then reweight the (E, |M|) histogram.
  let histogram;
  function enumerate4() {
    const counts = new Map();
    for (let mask = 0; mask < 65536; mask++) {
      let e = 0, m = 0;
      for (let i = 0; i < 16; i++) {
        const bit = (mask >> i) & 1;
        const next = (i & 12) | ((i + 1) & 3);
        const below = (i + 4) & 15;
        m += 2 * bit - 1;
        e += bit === ((mask >> next) & 1) ? -1 : 1;
        e += bit === ((mask >> below) & 1) ? -1 : 1;
      }
      const key = (e + 32) * 17 + Math.abs(m);
      if (!counts.has(key)) counts.set(key, {e, m: Math.abs(m), count: 0});
      counts.get(key).count++;
    }
    return [...counts.values()];
  }

  function exact4(t) {
    temperature(t);
    histogram ??= enumerate4();
    let z = 0, e1 = 0, e2 = 0, m1 = 0;
    for (const {e, m, count} of histogram) {
      const w = count * Math.exp(-(e + 32) / t);
      z += w;
      e1 += w * e;
      e2 += w * e * e;
      m1 += w * m;
    }
    return {energy: e1 / z / 16, magnet: m1 / z / 16,
            heat: Math.max(0, e2 / z - (e1 / z) ** 2) / 16 / t / t};
  }

  function compare(t, seed, samples) {
    if (!Number.isSafeInteger(samples) || samples < 1) throw new RangeError("Invalid sample size");
    const lat = new Lattice(4, seed);
    const exact = exact4(t);
    const burn = 500;
    for (let i = 0; i < burn; i++) lat.sweep(t);
    let mean = 0, sumSq = 0, absSum = 0;
    for (let i = 1; i <= samples; i++) {
      lat.sweep(t);
      const delta = lat.energy - mean;
      mean += delta / i;
      sumSq += delta * (lat.energy - mean);
      absSum += Math.abs(lat.moment);
    }
    const mc = {energy: mean / 16, magnet: absSum / samples / 16, heat: sumSq / samples / 16 / t / t};
    return {t, seed, samples, burn, exact, mc};
  }
  return {TC, Lattice, exact4, compare};
})();
if (typeof module !== "undefined") module.exports = Ising;
