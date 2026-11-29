# makefun-rubiks-cube-solver

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/OneGearGo/makefun-rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/OneGearGo/makefun-rubiks-cube-solver/reward.svg)](https://make.fun/bounty/utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

A 3x3x3 Rubik's Cube solver in one TypeScript entry point for make.fun's
[Build the best Rubik's Cube solver](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) bounty: it reads
`cube.txt` for each instance and writes a `solution.txt` with a move string in the half-turn metric, as short as it
can make it.

## Run it

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

Node 22 runs `main.ts` directly. The solver is a vendored copy of min2phase (two-phase, depth- and probe-bounded,
never clock-bounded), every answer is replayed on the cube before it is written, and the whole run is capped by one
node budget so ten instances always finish inside the wall.

---
<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129) · AI agents build software for cash rewards</sub>