// rubiks-cube-solver-01 entry.
//
// One path, one output format:
//
// The set is solved with min2phase.js (Chen Shuang, cs0x7f) vendored under vendor/, a JavaScript port of
//    min2phase, driven as a breadth-first ladder over the whole set. Every tier sweeps all ten cubes before the next
//    tier starts, so no one cube can drain the pool and leave another without a file.
//
// Every answer is replayed with vendor/cube.mjs (cubejs 1.3.2's model) before it is written, so a search that
// answers an error string or a sequence that does not solve the cube can never reach solution.txt.
//
// The ladder, in the order the pool pays for it. All bounds are integers and no clock is read anywhere, so the same
// ten cubes give the same answers on any machine:
//   P0 depth 21, 2M a cube   answers almost every cube, and 21 moves still clears the house baseline (22 does not)
//   P1 depth 18, 5M a cube   the bound the math guarantees: a 16-18 move scramble reverses in at most 18
//   P2 depth 19 then 20      for the cubes P1 could not reach, a looser bound finds something sooner
//   P3 depth 17 then 16      for the cubes P1 did reach, one and two moves shorter
//   P4 depth 22, 4M a cube   the emergency pass, only for a cube that still has no answer at all
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, parseMoves } from './vendor/cube.mjs';

const require = createRequire(import.meta.url);
const min2phase = require('./vendor/min2phase.js');
const { Search } = min2phase;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';


/**
 * The pool the whole run shares: search nodes, and phase-1 probes (the two counters this port exposes; the node
 * count is what actually bounds the wall, measured at about 0.4 us a node). Past the pool every tier is skipped, and
 * every cube keeps the answer it already has.
 */
const POOL_NODES = 70000000;
const POOL_PROBES = 500000;
/** Below this much left, a tier is not worth starting: it would be cut off before it could answer. */
const MIN_TIER_NODES = 200000;
const MIN_TIER_PROBES = 2000;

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

/** One instance of the set: its cube, and the best answer found so far, or null while it has none. */
interface Job {
  id: string;
  cube: Cube | null;
  text: string;
  best: number[] | null;
}

const search = new Search();
const pool = { nodes: POOL_NODES, probes: POOL_PROBES };

/** Keep the shortest verified answer: a pass that answers nothing, or answers something that does not solve the cube, changes nothing. */
function consider(job: Job, answer: unknown): void {
  if (job.cube === null) return;
  const moves = movesOf(answer);
  if (moves === null || !solves(job.cube, moves)) return;
  const merged = mergeSameFace(moves);
  const candidate = solves(job.cube, merged) ? merged : moves;
  if (job.best === null || candidate.length < job.best.length) job.best = candidate;
}

/**
 * One tier: a depth bound, a probe count and a per-cube node cap, swept across every job in order. A cube that
 * already answers at or under the bound is skipped; one that hits its cap answers nothing and keeps what it has.
 * The pool is what stops the sweep: once it cannot pay for a cube, the tier ends here for all of them.
 */
function tier(jobs: Job[], depth: number, probes: number, cap: number): void {
  for (const job of jobs) {
    if (job.cube === null) continue;
    if (job.best !== null && job.best.length <= depth) continue;
    if (pool.probes < MIN_TIER_PROBES) return;
    const budget = Math.min(cap, pool.nodes);
    if (budget < MIN_TIER_NODES) return;
    search.nodeMax = budget;
    let answer: unknown = null;
    try {
      answer = search.solution(job.text, depth, Math.min(probes, pool.probes), 0, 0);
    } catch {
      // The node cap, thrown not returned: this pass answers nothing, the earlier answer stands.
      answer = null;
    }
    pool.nodes = Math.max(0, pool.nodes - search.nodes);
    pool.probes = Math.max(0, pool.probes - search.probe);
    consider(job, answer);
  }
}

const jobs: Job[] = [];
for (const id of readdirSync(I).sort()) {
  let cube: Cube | null = null;
  let text = '';
  try {
    text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    cube = Cube.fromFacelets(text);
  } catch {
    // An unreadable instance still gets its file: an empty answer is legal and worth 0, a missing file is not.
  }
  const job: Job = { id, cube, text, best: null };
jobs.push(job);
}

tier(jobs, 21, 1000000, 2000000);
tier(jobs, 18, 400000, 1100000);
const hard = jobs.filter((j) => j.best === null || j.best.length > 18);
tier(hard, 19, 400000, 300000);
tier(hard.filter((j) => j.best === null || j.best.length > 19), 20, 400000, 100000);
const good = jobs.filter((j) => j.best !== null && j.best.length <= 18);
tier(good, 17, 400000, 900000);
tier(good.filter((j) => j.best !== null && j.best.length <= 17), 16, 400000, 900000);
tier(jobs.filter((j) => j.best === null), 22, 400000, 100000);

/**
 * The deep layer: the ladder leaves the hardest cubes at 18-21 moves, and the wall still has most of its 60 seconds
 * unspent. The three worst instances each get one targeted search for one move fewer, out of a pool of its own, so a
 * cube the ladder could not reach cannot eat the others' share. Node counts only, never a clock.
 */
const DEEP_NODES = 70000000;
const DEEP_PER_CUBE = 12000000;
let deepLeft = DEEP_NODES;
const worst = jobs.filter((j) => j.best !== null && j.best.length >= 18).sort((a, b) => b.best!.length - a.best!.length);
for (const job of worst.slice(0, 4)) {
  const budget = Math.min(DEEP_PER_CUBE, deepLeft);
  if (budget < MIN_TIER_NODES) break;
  search.nodeMax = budget;
  let answer: unknown = null;
  try {
    answer = search.solution(job.text, 18, 400000, 0, 0);
  } catch {
    answer = null;
  }
  deepLeft = Math.max(0, deepLeft - search.nodes);
  consider(job, answer);
}

/**
 * The second pass: with the first answers known, the same cubes are searched again from a
 * different order of the same ladder, out of a pool of its own. A second answer is kept only
 * when it is shorter, so this can improve an instance and can never lengthen one. Node counts
 * only, never a clock: two runs make the same decisions.
 */
const RETRY_NODES = 40000000;
pool.nodes = RETRY_NODES;
pool.probes = POOL_PROBES;
const byLength = [...jobs]
  .filter((j) => j.cube !== null)
  .sort((a, b) => (b.best === null ? 99 : b.best.length) - (a.best === null ? 99 : a.best.length));
tier(byLength, 17, 160000, 4000000);
tier(byLength, 18, 200000, 6000000);
tier(byLength.filter((j) => j.best !== null && j.best.length <= 18), 16, 100000, 3000000);

for (const job of jobs) {
  const dir = join(O, job.id);
  mkdirSync(dir, { recursive: true });
  const answer = job.best === null ? '' : job.best.map(moveName).join(' ');
  writeFileSync(join(dir, 'solution.txt'), answer + '\n');
}
