"""Zero-field square-lattice Ising model, with J = k_B = 1 and periodic edges.

Run `python spinscope.py scan --help` or `python spinscope.py exact --help`.
Only the Python 3.10+ standard library is required.
"""

import argparse
import csv
import math
import random
import statistics
import sys
from collections import Counter
from dataclasses import asdict, dataclass, fields
from functools import lru_cache
from itertools import product
from pathlib import Path


@dataclass(frozen=True)
class Result:
    """E, |M| and heat capacity are per spin. SEs apply to the first two means."""

    method: str
    size: int
    temperature: float
    energy_per_spin: float
    abs_magnetization_per_spin: float
    heat_capacity_per_spin: float
    energy_se: float | None = None
    abs_magnetization_se: float | None = None
    block_size: int | None = None
    blocks: int | None = None
    burn: int | None = None
    samples: int | None = None
    seed: int | None = None
    start: str | None = None


def _validate(size: int, temperature: float) -> None:
    if size < 2:
        raise ValueError("size must be at least 2")
    if not math.isfinite(temperature) or temperature <= 0:
        raise ValueError("temperature must be positive and finite")


def _energy(spins, size: int) -> int:
    """Count each bond once, looking right and down from every site."""
    total = 0
    for i, spin in enumerate(spins):
        right = i + 1 if (i + 1) % size else i + 1 - size
        down = (i + size) % len(spins)
        total -= spin * (spins[right] + spins[down])
    return total


@lru_cache(maxsize=3)
def _spectrum(size: int) -> Counter:
    """Multiplicity of each (E, |M|) pair, shared by all temperatures."""
    return Counter(
        (_energy(state, size), abs(sum(state)))
        for state in product((-1, 1), repeat=size * size)
    )


def exact(size: int, temperature: float) -> Result:
    """Sum all 2**(size**2) configurations, including spin-inverted partners."""
    _validate(size, temperature)
    if size > 4:
        raise ValueError("exact enumeration supports sizes 2, 3 and 4")
    count = size * size
    # Shift by the ground-state energy so weights never overflow at low T.
    states = [
        (e, m, degeneracy * math.exp(-(e + 2 * count) / temperature))
        for (e, m), degeneracy in _spectrum(size).items()
    ]
    z = math.fsum(w for e, m, w in states)
    mean_e = math.fsum(w * e for e, m, w in states) / z
    mean_m = math.fsum(w * m for e, m, w in states) / z
    variance = math.fsum(w * (e - mean_e) ** 2 for e, m, w in states) / z
    return Result("exact", size, temperature, mean_e / count, mean_m / count,
                  variance / count / temperature / temperature)


class Ising:
    """Metropolis sampler at a fixed temperature. E and M are extensive here."""

    def __init__(self, size: int, temperature: float, seed: int, start: str = "random"):
        _validate(size, temperature)
        if start not in ("random", "up"):
            raise ValueError("start must be 'random' or 'up'")
        self.rng = random.Random(seed)
        self.count = size * size
        self.spins = [1] * self.count
        if start == "random":
            self.spins = [self.rng.choice((-1, 1)) for _ in range(self.count)]
        self.energy = _energy(self.spins, size)
        self.magnetization = sum(self.spins)
        self.accept = {d: math.exp(-d / temperature) for d in (4, 8)}
        # For L=2, opposite directions share a site but represent distinct bonds.
        self.neighbors = [
            (row * size + (col - 1) % size, row * size + (col + 1) % size,
             ((row - 1) % size) * size + col, ((row + 1) % size) * size + col)
            for row in range(size) for col in range(size)
        ]

    def sweep(self) -> None:
        """Attempt N updates, drawing sites uniformly with replacement."""
        spins = self.spins
        for _ in range(self.count):
            i = self.rng.randrange(self.count)
            a, b, c, d = self.neighbors[i]
            delta = 2 * spins[i] * (spins[a] + spins[b] + spins[c] + spins[d])
            if delta <= 0 or self.rng.random() < self.accept[delta]:
                self.energy += delta
                self.magnetization -= 2 * spins[i]
                spins[i] *= -1


def _block_se(means: list[float]) -> float | None:
    """Approximate SE, reliable only if blocks exceed the autocorrelation time."""
    if len(means) < 2:
        return None
    return statistics.stdev(means) / math.sqrt(len(means))


def scan(size: int, temperature: float, *, burn: int = 500, samples: int = 2000,
         seed: int = 42, start: str = "random") -> Result:
    """Run one independent chain and measure once after each post-burn sweep."""
    if burn < 0 or samples < 1:
        raise ValueError("burn must be nonnegative and samples must be positive")
    model = Ising(size, temperature, seed, start)
    for _ in range(burn):
        model.sweep()

    n = model.count
    block_size = math.isqrt(samples)
    e_blocks, m_blocks = [], []
    sum_e = sum_m = sum_e2 = block_e = block_m = 0
    for step in range(1, samples + 1):
        model.sweep()
        e, m = model.energy, abs(model.magnetization)
        sum_e += e
        sum_e2 += e * e
        sum_m += m
        block_e += e
        block_m += m
        # Use complete equal-sized blocks for SEs; all samples enter the means.
        if block_size >= 2 and step % block_size == 0:
            e_blocks.append(block_e / (block_size * n))
            m_blocks.append(block_m / (block_size * n))
            block_e = block_m = 0

    # Subtract as integers before division to avoid cancellation.
    variance = (samples * sum_e2 - sum_e * sum_e) / (samples * samples)
    return Result(
        "scan", size, temperature, sum_e / (samples * n), sum_m / (samples * n),
        variance / n / temperature / temperature,
        _block_se(e_blocks), _block_se(m_blocks), block_size, len(e_blocks),
        burn, samples, seed, start,
    )


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    for name, size, description in (
        ("exact", 4, "Enumerate all states (L = 2 to 4)"),
        ("scan", 16, "Sample an independent Metropolis chain per temperature"),
    ):
        sub = modes.add_parser(name, help=description, description=description)
        sub.add_argument("--size", type=int, default=size, help=f"side length L (default {size})")
        sub.add_argument("--temperatures", type=float, nargs="+", required=True,
                         metavar="T", help="one or more positive temperatures in J/k_B")
        sub.add_argument("--output", type=Path, help="CSV file (default stdout)")
        if name == "scan":
            sub.add_argument("--burn", type=int, default=500, help="warm-up sweeps (default 500)")
            sub.add_argument("--samples", type=int, default=2000, help="measured sweeps (default 2000)")
            sub.add_argument("--seed", type=int, default=42, help="first seed, +1 per temperature (default 42)")
            sub.add_argument("--start", choices=("random", "up"), default="random")
    args = parser.parse_args(argv)

    try:
        for t in args.temperatures:
            _validate(args.size, t)
        if args.mode == "exact":
            rows = [exact(args.size, t) for t in args.temperatures]
        else:
            rows = [
                scan(args.size, t, burn=args.burn, samples=args.samples,
                     seed=args.seed + i, start=args.start)
                for i, t in enumerate(args.temperatures)
            ]
    except ValueError as exc:
        parser.error(str(exc))

    def write(stream):
        writer = csv.DictWriter(stream, [f.name for f in fields(Result)], lineterminator="\n")
        writer.writeheader()
        writer.writerows(asdict(row) for row in rows)

    if args.output is None:
        write(sys.stdout)
    else:
        try:
            with args.output.open("w", encoding="utf-8", newline="") as stream:
                write(stream)
        except OSError as exc:
            parser.error(str(exc))


if __name__ == "__main__":
    main()
