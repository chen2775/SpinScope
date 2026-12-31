"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {TC, Lattice, exact4, compare} = require("../web/ising.js");

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
            `expected ${expected} ± ${tolerance}, received ${actual}`);
}

// Recount left and upper bonds from coordinates, without the neighbor table.
function recount(lat) {
  const {size: L, spins} = lat;
  let energy = 0, moment = 0;
  for (let y = 0; y < L; y++) {
    for (let x = 0; x < L; x++) {
      const spin = spins[y * L + x];
      assert.equal(Math.abs(spin), 1);
      moment += spin;
      energy -= spin * spins[y * L + (x + L - 1) % L];
      energy -= spin * spins[((y + L - 1) % L) * L + x];
    }
  }
  assert.equal(lat.energy, energy);
  assert.equal(lat.moment, moment);
}

test("incremental E and M agree with a full recount after every sweep", () => {
  for (const L of [2, 3, 4, 11]) {
    const lat = new Lattice(L, 729);
    recount(lat);
    for (let i = 1; i <= 60; i++) {
      const rate = lat.sweep(i < 30 ? 3.5 : 1.5);
      assert.ok(rate >= 0 && rate <= 1);
      assert.equal(lat.sweeps, i);
      recount(lat);
    }
  }
});

test("2x2 parallel bonds give a single-flip cost of 8 and acceptance exp(-8/T)", () => {
  for (const accepted of [true, false]) {
    const lat = new Lattice(2, 0, "up");
    assert.equal(lat.energy, -8);
    assert.equal(lat.moment, 4);
    // Attempt site 0 once, then reject three costly proposals at the opposite corner.
    const draws = [0, Math.exp(-4) + (accepted ? -1 : 1) * 1e-7];
    lat.random = () => draws.shift() ?? 0.99;
    assert.equal(lat.sweep(2), accepted ? 0.25 : 0);
    assert.equal(lat.energy, accepted ? 0 : -8);
    assert.equal(lat.moment, accepted ? 2 : 4);
    recount(lat);
  }
});

test("same seed and temperature schedule replay the complete spin trajectory", () => {
  const a = new Lattice(9, 0xffffffff);
  const b = new Lattice(9, 0xffffffff);
  assert.notDeepEqual(a.spins, new Lattice(9, 0).spins);
  for (const t of [3, TC, 1, 1.5, 4, 3, TC]) {
    assert.equal(a.sweep(t), b.sweep(t));
    assert.deepEqual(a.spins, b.spins);
  }
});

test("input constraints reject invalid parameters before evolving the lattice", () => {
  for (const L of [1, 513, 2.5, NaN]) assert.throws(() => new Lattice(L, 0), RangeError);
  for (const seed of [-1, 2 ** 32, 0.25, NaN]) {
    assert.throws(() => new Lattice(4, seed), RangeError);
  }
  assert.throws(() => new Lattice(4, 1, "unknown"), RangeError);
  const lat = new Lattice(4, 0);
  for (const t of [0, -1, Infinity, NaN, "2"]) {
    assert.throws(() => lat.sweep(t), RangeError);
    assert.throws(() => exact4(t), RangeError);
  }
  assert.equal(lat.sweeps, 0);
  for (const n of [0, -1, 2.5, NaN]) assert.throws(() => compare(TC, 1, n), RangeError);
});

test("4x4 histogram matches independent Python enumeration at three temperatures", () => {
  // python spinscope.py exact --size 4 --temperatures 1.5 2.269 3.5
  const reference = [
    [1.5, -1.9506425614594616, 0.9861732978163796, 0.2003498729747997],
    [2.269, -1.5657689313277197, 0.8439202533909667, 0.7831935745140342],
    [3.5, -0.7761500504348445, 0.4884371838913642, 0.37575553698013175],
  ];
  for (const [t, energy, magnet, heat] of reference) {
    const row = exact4(t);
    close(row.energy, energy);
    close(row.magnet, magnet);
    close(row.heat, heat);
  }
});

test("cold limit and infinite-square-lattice critical temperature", () => {
  assert.deepEqual(exact4(1e-4), {energy: -2, magnet: 1, heat: 0});
  close(TC, 2 / Math.log(1 + Math.sqrt(2)));
});

test("seeded Monte Carlo estimates track the finite lattice, including heat capacity", () => {
  for (const t of [1.5, 2.269, 3.5]) {
    const {mc, exact, samples, burn} = compare(t, 42, 20000);
    assert.equal(samples, 20000);
    assert.equal(burn, 500);
    close(mc.energy, exact.energy, 0.04);
    close(mc.magnet, exact.magnet, 0.025);
    close(mc.heat, exact.heat, 0.08);
  }
});
