// rubiks-cube-solver-01 entry.
//
// Solver: min2phase.js (Chen Shuang, cs0x7f) vendored under vendor/, a JavaScript port of min2phase. Its two-phase
// search takes a depth bound and a phase-1 probe budget, so every attempt below is bounded by a fixed probe count and
// never by the clock: the same cube always gets the same answer on the same machine and on a slower one.
//
// Every candidate answer is replayed on the cube with vendor/cube.mjs (cubejs 1.3.2's model) before it is written, so
// a search that answers an error string or a sequence that does not solve the cube can never reach solution.txt.
//
// Passes per cube:
//   1. safety: a solution of at most 22 moves, a bound that always answers, so no instance is ever left without a file
//   2. ladder: shorter depth bounds with decreasing ambition (17, 18, 19 moves); the first one that answers wins
// The shortest verified answer wins; ties keep the earlier one.
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, parseMoves } from './vendor/cube.mjs';

const require = createRequire(import.meta.url);
const min2phase = require('./vendor/min2phase.js');
const { Search } = min2phase;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The safety pass: this depth always answers, so every instance gets a legal file. */
const SAFETY_DEPTH = 22;
const SAFETY_PROBES = 1e6;
/** The ladder: a depth bound and the phase-1 probes it may spend. Both are fixed, so the run is deterministic. */
const LADDER: readonly { depth: number; probes: number }[] = [
  { depth: 17, probes: 90000 },
  { depth: 18, probes: 130000 },
  { depth: 19, probes: 180000 },
];

/**
 * Insurance for an evaluation set luckier or unluckier than the practice one: the whole run, all ten cubes together, may
 * spend only this much search work. A tier is skipped as soon as the worked-off budget cannot cover it, and the safety
 * pass taken before it still stands, so a slow set loses moves, never files.
 *
 * Two counters, because one of them alone does not bound the wall:
 *  - probes: phase-1 leaves, what this port exposes. Measured at 16.5 to 197 us per probe across cubes (13x), so a probe
 *    budget on its own can let a run reach the wall while its probe count still looks modest.
 *  - nodes: search nodes, counted inside vendor/min2phase.js. Measured at 0.52 to 0.75 us per node on every cube that
 *    does real work, so a node budget is what actually bounds the run time.
 * Both are integers, so the cut-off is the same on every machine and every run: no clock is ever read.
 */
const GLOBAL_PROBE_BUDGET = 600000;
const GLOBAL_NODE_BUDGET = 40000000;
/**
 * The safety pass answers before any ladder work is spent, so it is the one pass no budget may skip; it is still
 * capped, by this many nodes of its own, so a pathological instance cannot spend the wall here and cost the other
 * nine their files. Measured use on every cube tried: at most 6,244 nodes and 34 probes, so the cap never binds
 * in practice. A pass that hits it answers nothing, and that instance's file is empty: legal, worth 0 points.
 */
const SAFETY_NODES = 8000000;
/** Below this much left, a tier is not worth starting: it would be cut off before it could answer. */
const MIN_TIER_PROBES = 1000;
const MIN_TIER_NODES = 200000;

/** What is left of the run-wide budget. Fixed integers in, fixed integers out: the same ten cubes give the same answers. */
interface Budget {
  probes: number;
  nodes: number;
}

/** The moves of a search answer as move numbers, or null when the answer is not a clean move string. */
function movesOf(answer: unknown): number[] | null {
  if (typeof answer !== 'string' || answer === '') return null;
  if (/[^URFDLB2'\s]/.test(answer)) return null;
  const moves = parseMoves(answer);
  return moves === null || moves.length === 0 ? null : moves;
}

/** Whether these moves take this cube to solved. */
function solves(cube: Cube, moves: number[]): boolean {
  return cube.clone().apply(moves).isSolved();
}

/** Adjacent moves of one face combined (U U -> U2, U U2 -> U', U U' -> nothing), so the move count is as small as it can be. */
function mergeSameFace(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    const quarters = m % 3 === 0 ? 1 : m % 3 === 1 ? 2 : 3;
    const last = out.length > 0 ? out[out.length - 1]! : -1;
    if (last >= 0 && ((last / 3) | 0) === face) {
      out.pop();
      const before = last % 3 === 0 ? 1 : last % 3 === 1 ? 2 : 3;
      const sum = (before + quarters) % 4;
      if (sum !== 0) out.push(face * 3 + (sum === 1 ? 0 : sum === 2 ? 1 : 2));
    } else {
      out.push(m);
    }
  }
  return out;
}

/**
 * One bounded search pass, paid for out of the run-wide budget. Either bound can cut the pass short; a cut-off pass
 * answers nothing new, and the answer already found stands.
 */
function spend(
  search: InstanceType<typeof Search>,
  budget: Budget,
  facelets: string,
  depth: number,
  probes: number,
): unknown {
  if (budget.probes <= 0 || budget.nodes <= 0) return null;
  search.nodeMax = budget.nodes;
  let answer: unknown = null;
  try {
    answer = search.solution(facelets, depth, Math.min(probes, budget.probes), 0, 0);
  } catch {
    // The node bound stopped the search: the pass answers nothing, the earlier answer stands.
    answer = null;
  }
  budget.probes = Math.max(0, budget.probes - search.probe);
  budget.nodes = Math.max(0, budget.nodes - search.nodes);
  return answer;
}

/** The best verified answer for one cube: the shortest of the passes that answered, or null when none did. */
function solveCube(
  search: InstanceType<typeof Search>,
  budget: Budget,
  cube: Cube,
  facelets: string,
): number[] | null {
  let best: number[] | null = null;
  const consider = (answer: unknown): void => {
    const moves = movesOf(answer);
    if (moves === null || !solves(cube, moves)) return;
    const merged = mergeSameFace(moves);
    const candidate = solves(cube, merged) ? merged : moves;
    if (best === null || candidate.length < best.length) best = candidate;
  };
  // The safety pass is bounded by its own probe count and its own node cap: it must answer, or the instance would have
  // no file, and it must stay small, or the instances after it would pay for it.
  search.nodeMax = Math.min(budget.nodes, SAFETY_NODES);
  let safety: unknown = null;
  try {
    safety = search.solution(facelets, SAFETY_DEPTH, SAFETY_PROBES, 0, 0);
  } catch {
    // The safety cap: this instance gets an empty answer rather than the whole run losing its files.
    safety = null;
  }
  consider(safety);
  budget.probes = Math.max(0, budget.probes - search.probe);
  budget.nodes = Math.max(0, budget.nodes - search.nodes);
  for (const step of LADDER) {
    if (best !== null && best.length <= step.depth) continue;
    if (budget.probes < MIN_TIER_PROBES || budget.nodes < MIN_TIER_NODES) break;
    consider(spend(search, budget, facelets, step.depth, step.probes));
  }
  return best;
}

const search = new Search();
const budget: Budget = { probes: GLOBAL_PROBE_BUDGET, nodes: GLOBAL_NODE_BUDGET };
for (const id of readdirSync(I).sort()) {
  const dir = join(O, id);
  mkdirSync(dir, { recursive: true });
  let answer = '';
  try {
    const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const cube = Cube.fromFacelets(text);
    if (cube !== null) {
      const moves = solveCube(search, budget, cube, text);
      if (moves !== null) answer = moves.map(moveName).join(' ');
    }
  } catch {
    // An unreadable instance still gets its file: an empty answer is legal and worth 0, a missing file is not.
  }
  writeFileSync(join(dir, 'solution.txt'), answer + '\n');
}
