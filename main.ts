import{createRequire}from'node:module';
import{mkdirSync,readdirSync,readFileSync,writeFileSync}from'node:fs';
import{join}from'node:path';
import{Cube,moveName,parseMoves}from'./vendor/cube.mjs';
const require=createRequire(import.meta.url);
const min2phase=require('./vendor/min2phase.js');
const{Search}=min2phase;
const I=process.env.MAKEFUN_INPUT_DIR??'/input';
const O=process.env.MAKEFUN_OUTPUT_DIR??'/output';
const POOL_NODES=70000000;
const POOL_PROBES=500000;
const MIN_TIER_NODES=200000;
const MIN_TIER_PROBES=2000;
function movesOf(answer:unknown):number[]|null{
if(typeof answer!=='string'||answer==='')return null;
if(/[^URFDLB2'\s]/.test(answer)) return null;
  const moves = parseMoves(answer);
  return moves === null || moves.length === 0 ? null : moves;
}
/** Whether these moves take this cube to solved. */
function solves(cube: Cube, moves: number[]): boolean {
  return cube.clone().apply(moves).isSolved();
}
/** Adjacent moves of one face combined (U U -> U2, U U2 -> U',U U' -> nothing), so the move count is as small as it can be. */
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
// anytime: a cheap default answer first, then march the target down one step at a time.
tier(jobs, 21, 1000000, 300000);
{
  const ANY_PER = 3000000;
  for (const job of jobs) {
    if (job.best === null) continue;
    let guard = 0;
    while (guard++ < 8) {
      const target = job.best.length - 1;
      if (target < 12) break;
      if (pool.nodes < MIN_TIER_NODES) break;
      const cap = Math.min(ANY_PER, pool.nodes);
      const srch = new Search();
      srch.nodeMax = cap;
      let answer: unknown = null;
      try { answer = srch.solution(job.text, target, 400000, 0, 0); } catch { answer = null; }
      pool.nodes = Math.max(0, pool.nodes - srch.nodes);
      pool.probes = Math.max(0, pool.probes - srch.probe);
      const before = job.best.length;
      consider(job, answer);
      if (job.best.length >= before) break;   // 没降就止损，换下一例
    }
  }
}
tier(jobs.filter((j) => j.best === null), 22, 400000, 300000);
/**
 * The deep layer: the ladder leaves the hardest cubes at 18-21 moves, and the wall still has most of its 60 seconds
 * unspent. The three worst instances each get one targeted search for one move fewer, out of a pool of its own, so a
 * cube the ladder could not reach cannot eat the others'share.Node counts only,never a clock.
*/
const DEEP_NODES=70000000;
const DEEP_PER_CUBE=12000000;
let deepLeft=DEEP_NODES;
const worst=jobs.filter((j)=>j.best!==null&&j.best.length>=18).sort((a,b)=>b.best!.length-a.best!.length);
for(const job of worst.slice(0,4)){
const budget=Math.min(DEEP_PER_CUBE,deepLeft);
if(budget<MIN_TIER_NODES)break;
search.nodeMax=budget;
let answer:unknown=null;
try{
answer=search.solution(job.text,18,400000,0,0);
}catch{
answer=null;
}
deepLeft=Math.max(0,deepLeft-search.nodes);
consider(job,answer);
}
const RETRY_NODES=40000000;
pool.nodes=RETRY_NODES;
pool.probes=POOL_PROBES;
const byLength=[...jobs]
.filter((j)=>j.cube!==null)
.sort((a,b)=>(b.best===null?99:b.best.length)-(a.best===null?99:a.best.length));
tier(byLength,17,160000,4000000);
tier(byLength,18,200000,6000000);
tier(byLength.filter((j)=>j.best!==null&&j.best.length<=18),16,100000,3000000);
for(const job of jobs){
const dir=join(O,job.id);
mkdirSync(dir,{recursive:true});
const answer=job.best===null?'':job.best.map(moveName).join(' ');
writeFileSync(join(dir,'solution.txt'),answer+'\n');
}
