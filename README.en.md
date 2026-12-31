# SpinScope

[中文](README.md) · [Snapshots](examples/snapshots.svg) · [Sampled results](examples/scan.csv) · [Exact results](examples/exact.csv)

How much can temperature change a lattice that starts in exactly the same state? SpinScope pairs a live 2D Ising simulation with a Python temperature sweep and an independent finite-lattice reference.

![Three 64 × 64 lattices after 1,000 sweeps at different temperatures](examples/snapshots.svg)

All three snapshots start with the same random configuration and seed 2026. Lime cells are +1 spins and dark cells are −1 spins. Each panel shows one instant. The repository includes the code that produced these snapshots and the example data.

## Try the experiment

Open **SpinScope.html** in a modern browser, or keep the `web/` folder alongside `index.html` and open that file. Both run offline. Select **EN** at the top right.

1. Select **All up**, **Cold** and **Run**. Watch isolated flipped spins appear and disappear.
2. Switch to **Hot** while running. Follow the acceptance fraction, energy per spin and absolute magnetization per spin.
3. Choose **Critical** and inspect domains on different length scales. Pause, step once and save a PNG.
4. Open **Exact check**. Hold temperature and seed fixed while increasing the sample count from 100 to 100,000. Compare each estimate to the exact value for the same finite lattice.

The opening state uses 200 sweeps, L = 96, a random start and seed 42. A temperature change preserves the current lattice and affects the next sweep. Changing size, seed or initial state resets the trajectory. The playback setting targets a number of sweeps per second.

The charts autoscale over the last 160 readings. Simulator CSV includes the temperature used at each sweep, energy, signed and absolute magnetization, acceptance fraction, size, start and seed. Once the buffer reaches 10,000 readings, older entries are removed in chunks of 1,000. The PNG contains the current spin lattice. The exact-check CSV compares the two methods after the last completed run.

## Reproduce the example

Use Python 3.10+ with the standard library. Omitting `--output` writes CSV to standard output. An existing output file is replaced.

```bash
python spinscope.py scan --size 4 --temperatures 1.5 2.269 3.5 --burn 500 --samples 20000 --seed 42 --output examples/scan.csv
python spinscope.py exact --size 4 --temperatures 1.5 2.269 3.5 --output examples/exact.csv
```

| Temperature | Exact ⟨E⟩/N | Metropolis ⟨E⟩/N | Absolute error | Estimated block SE |
| ---: | ---: | ---: | ---: | ---: |
| 1.500 | −1.950643 | −1.948250 | 0.002393 | 0.002234 |
| 2.269 | −1.565769 | −1.559513 | 0.006256 | 0.008571 |
| 3.500 | −0.776150 | −0.784063 | 0.007912 | 0.006029 |

Each temperature starts a new chain with its own recorded seed, incremented from 42 in input order. One sweep attempts N = L² randomly chosen sites with replacement. Measurements follow each sweep after warm-up, including sweeps in which all proposals were rejected. Compare `--start up` and `--start random` with longer warm-up runs to investigate equilibration.

The Python sampler accepts L ≥ 2. Exact enumeration supports L = 2, 3 and 4. It counts configurations by energy and absolute magnetic moment and reweights them at each temperature. The browser independently enumerates all 65,536 configurations for L = 4. The two random streams differ. Use the same implementation and temperature schedule when replaying a seeded trajectory.

## Reading the results

The square lattice has periodic boundaries, zero field and J = k_B = 1. The energy E = −Σ⟨ij⟩ sᵢsⱼ counts each rightward and downward bond once. At L = 2 we retain parallel bonds. A proposed spin reversal is accepted with probability min(1, exp(−ΔE/T)).

For M = Σᵢ sᵢ, the order parameter is ⟨|M|⟩/N. Heat capacity per spin is (⟨E²⟩ − ⟨E⟩²)/(NT²). The live display shows instantaneous values. Estimate equilibrium observables at fixed temperature after warm-up. The heat capacity estimator uses empirical moments and can be biased in short runs.

Python estimates standard errors for energy and absolute magnetization from consecutive blocks of length ⌊√samples⌋. It divides the sample standard deviation of complete block means by the square root of their count. Leftover observations enter the means and heat capacity. Standard errors are blank for fewer than four samples.

The reference temperature 2/ln(1+√2) ≈ 2.269185 applies to an infinite square lattice at zero field. Finite systems have rounded peaks. Long autocorrelations near criticality can make the estimated errors too small. Check multiple sizes, initial states, seeds and warm-up lengths. [UC San Diego lecture notes](https://courses.physics.ucsd.edu/2025/Spring/physics210a/LECTURES/CH06.pdf#page=15)

## Test and rebuild

```bash
python -m unittest discover -s tests -v
node --test tests/ising.test.js
python tools/standalone.py
node tools/preview.js
```

The final two commands rebuild the standalone HTML and the illustration. Node.js 20+ is recommended for the JavaScript tests and figure generation. A browser alone is sufficient to run the interactive app.

## Reading

- [Metropolis et al., Equation of State Calculations by Fast Computing Machines (1953)](https://doi.org/10.1063/1.1699114)
- [Onsager, Crystal Statistics I (1944)](https://doi.org/10.1103/PhysRev.65.117)
- [Cornell course notes on specific heat and energy fluctuations](https://sethna.lassp.cornell.edu/Teaching/562/HW/Final25.pdf#page=2)
