"""Run from the repository root with python -m unittest discover -s tests."""

import csv
import io
import math
import statistics
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import mock_open, patch

from spinscope import Ising, exact, main, scan


class ExactTests(unittest.TestCase):
    def test_two_by_two_closed_form(self):
        # Energies -8, 0, 8 have degeneracies 2, 12, 2 respectively.
        for t in (1.5, 2.269, 3.5):
            with self.subTest(t=t):
                x = 8 / t
                z = 4 * math.cosh(x) + 12
                mean_e = -32 * math.sinh(x) / z
                mean_e2 = 256 * math.cosh(x) / z
                row = exact(2, t)
                self.assertAlmostEqual(row.energy_per_spin, mean_e / 4)
                self.assertAlmostEqual(row.abs_magnetization_per_spin, (2 * math.exp(x) + 4) / z)
                self.assertAlmostEqual(row.heat_capacity_per_spin, (mean_e2 - mean_e**2) / (4 * t**2))
                self.assertIsNone(row.energy_se)

    def test_low_temperature_weights_are_stable(self):
        row = exact(3, 0.0001)
        self.assertEqual(row.energy_per_spin, -2)
        self.assertEqual(row.abs_magnetization_per_spin, 1)
        self.assertEqual(row.heat_capacity_per_spin, 0)

    def test_invalid_parameters(self):
        for t in (0, -1, math.inf, math.nan):
            with self.assertRaises(ValueError):
                exact(3, t)
            with self.assertRaises(ValueError):
                scan(3, t)
        for size in (1, 5):
            with self.assertRaises(ValueError):
                exact(size, 2)
        for options in ({"burn": -1}, {"samples": 0}, {"start": "sideways"}):
            with self.assertRaises(ValueError):
                scan(3, 2, **options)


class SamplerTests(unittest.TestCase):
    def test_running_totals_match_full_recount(self):
        for size in (2, 3, 4, 7):
            chain = Ising(size, 3.2, seed=12, start="up")
            self.assertEqual(chain.energy, -2 * size**2)
            self.assertEqual(chain.magnetization, size**2)
            for _ in range(30):
                chain.sweep()
                s = chain.spins
                # Independent check using the left and upper neighbors.
                e = 0
                for i, spin in enumerate(s):
                    r, c = divmod(i, size)
                    e -= spin * (s[i - size] + s[r * size + (c - 1) % size])
                self.assertEqual(chain.energy, e)
                self.assertEqual(chain.magnetization, sum(s))

    def test_agreement_with_four_by_four_enumeration(self):
        for seed, t in enumerate((1.5, 2.269, 3.5), start=42):
            with self.subTest(t=t):
                reference = exact(4, t)
                result = scan(4, t, seed=seed, burn=300, samples=10000)
                self.assertAlmostEqual(result.energy_per_spin, reference.energy_per_spin, delta=0.06)
                self.assertAlmostEqual(result.abs_magnetization_per_spin,
                                       reference.abs_magnetization_per_spin, delta=0.04)
                self.assertAlmostEqual(result.heat_capacity_per_spin,
                                       reference.heat_capacity_per_spin, delta=0.12)

    def test_partial_block_only_contributes_to_means_and_heat_capacity(self):
        chain = Ising(3, 4, seed=7)
        energies = []
        for _ in range(11):
            chain.sweep()
            energies.append(chain.energy)
        row = scan(3, 4, seed=7, burn=0, samples=11)
        blocks = [statistics.mean(energies[i:i+3]) / 9 for i in (0, 3, 6)]
        self.assertEqual((row.block_size, row.blocks), (3, 3))
        self.assertAlmostEqual(row.energy_per_spin, statistics.mean(energies) / 9)
        self.assertAlmostEqual(row.heat_capacity_per_spin, statistics.pvariance(energies) / (9 * 4**2))
        self.assertAlmostEqual(row.energy_se, statistics.stdev(blocks) / math.sqrt(3))

    def test_rejections_count_as_measurements(self):
        row = scan(3, 0.001, start="up", samples=3, burn=0)
        self.assertEqual(row.energy_per_spin, -2)
        self.assertEqual(row.abs_magnetization_per_spin, 1)
        self.assertIsNone(row.energy_se)
        self.assertIsNone(row.abs_magnetization_se)


class CliTests(unittest.TestCase):
    def test_scan_csv_and_replay(self):
        stream = io.StringIO()
        with redirect_stdout(stream):
            main("scan --size 3 --temperatures 2 3 --burn 2 --samples 15 --seed 8 --start up".split())
        rows = list(csv.DictReader(io.StringIO(stream.getvalue())))
        self.assertEqual([r["seed"] for r in rows], ["8", "9"])
        self.assertEqual([r["temperature"] for r in rows], ["2.0", "3.0"])
        replay = scan(3, 3, burn=2, samples=15, seed=9, start="up")
        self.assertEqual(float(rows[1]["energy_per_spin"]), replay.energy_per_spin)
        self.assertEqual(rows[1]["start"], "up")

    def test_exact_csv_output_without_touching_disk(self):
        with patch.object(Path, "open", mock_open()) as output:
            main("exact --size 2 --temperatures 1.5 2.5 --output exact.csv".split())
        csv_text = "".join(call.args[0] for call in output().write.call_args_list)
        rows = list(csv.DictReader(io.StringIO(csv_text)))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["method"], "exact")
        self.assertEqual(rows[0]["seed"], "")

    def test_cli_rejects_invalid_scan_before_writing(self):
        with redirect_stderr(io.StringIO()), patch.object(Path, "open") as output:
            with self.assertRaises(SystemExit) as error:
                main("scan --temperatures 2 nan --output invalid.csv".split())
            self.assertEqual(error.exception.code, 2)
            output.assert_not_called()


if __name__ == "__main__":
    unittest.main()
