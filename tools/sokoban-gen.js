// Generates the Sokoban levels embedded in games/sokoban/index.html.
// Usage: node tools/sokoban-gen.js > /tmp/levels.json
//
// Method: make a random room, put boxes on goals, then search backwards
// (pulling boxes) for the state that needs the most pushes. Pulling is the
// exact inverse of pushing, so every level produced is solvable and the
// search depth is the optimal number of pushes. A forward solver double-checks.
'use strict';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRoom(rnd, w, h, wallRate) {
  const W = w + 2, H = h + 2;
  const wall = new Array(W * H).fill(false);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) wall[y * W + x] = true;
  const nWalls = Math.floor(w * h * wallRate);
  for (let k = 0; k < nWalls; k++) {
    const x = 1 + Math.floor(rnd() * w), y = 1 + Math.floor(rnd() * h);
    wall[y * W + x] = true;
    // sometimes extend into a short wall segment
    if (rnd() < 0.4) {
      const dx = rnd() < 0.5 ? 1 : 0, dy = 1 - dx;
      const x2 = x + dx, y2 = y + dy;
      if (x2 <= w && y2 <= h) wall[y2 * W + x2] = true;
    }
  }
  // keep the largest connected floor area
  const comp = new Array(W * H).fill(-1);
  let best = -1, bestSize = 0, id = 0;
  for (let i = 0; i < W * H; i++) {
    if (wall[i] || comp[i] >= 0) continue;
    let size = 0;
    const st = [i]; comp[i] = id;
    while (st.length) {
      const p = st.pop(); size++;
      for (const q of [p - 1, p + 1, p - W, p + W]) if (!wall[q] && comp[q] < 0) { comp[q] = id; st.push(q); }
    }
    if (size > bestSize) { bestSize = size; best = id; }
    id++;
  }
  for (let i = 0; i < W * H; i++) if (!wall[i] && comp[i] !== best) wall[i] = true;
  return { W, H, wall, floorCount: bestSize };
}

// player-reachable area given boxes; returns { min, set }
function reach(room, boxes, start) {
  const { W, wall } = room;
  const seen = new Uint8Array(wall.length);
  const st = [start]; seen[start] = 1;
  let min = start;
  while (st.length) {
    const p = st.pop();
    if (p < min) min = p;
    for (const q of [p - 1, p + 1, p - W, p + W]) if (!wall[q] && !boxes.has(q) && !seen[q]) { seen[q] = 1; st.push(q); }
  }
  return { min, seen };
}

const key = (boxes, pmin) => [...boxes].sort((a, b) => a - b).join(',') + '|' + pmin;

function reverseSearch(room, goals, limit) {
  const { W, wall } = room;
  const dirs = [1, -1, W, -W];
  const goalSet = new Set(goals);
  const seen = new Map();
  let frontier = [];
  // start: boxes on goals, player in any free region
  const boxes0 = new Set(goals);
  const done = new Uint8Array(wall.length);
  for (let i = 0; i < wall.length; i++) {
    if (wall[i] || boxes0.has(i) || done[i]) continue;
    const r = reach(room, boxes0, i);
    for (let j = 0; j < wall.length; j++) if (r.seen[j]) done[j] = 1;
    const k = key(boxes0, r.min);
    seen.set(k, 0);
    frontier.push({ boxes: [...goals], pmin: r.min, seen: r.seen });
  }
  let depth = 0, best = null;
  while (frontier.length && seen.size < limit) {
    const next = [];
    depth++;
    for (const s of frontier) {
      const bset = new Set(s.boxes);
      for (let bi = 0; bi < s.boxes.length; bi++) {
        const b = s.boxes[bi];
        for (const d of dirs) {
          const p = b + d, p2 = p + d; // player stands at p, steps back to p2, box follows to p
          if (!s.seen[p] || wall[p2] || bset.has(p2)) continue;
          const nb = s.boxes.slice(); nb[bi] = p;
          const nset = new Set(nb);
          const r = reach(room, nset, p2);
          const k = key(nset, r.min);
          if (seen.has(k)) continue;
          seen.set(k, depth);
          const st = { boxes: nb, pmin: r.min, seen: r.seen };
          next.push(st);
          const onGoal = nb.filter(x => goalSet.has(x)).length;
          if (onGoal === 0 && (!best || depth >= best.depth)) best = { depth, boxes: nb, player: r.min };
        }
      }
    }
    frontier = next;
  }
  return best;
}

// forward BFS on pushes to verify
function solve(room, goals, boxes, player, limit) {
  const { W, wall } = room;
  const dirs = [1, -1, W, -W];
  const goalSet = new Set(goals);
  const start = { boxes, seen: reach(room, new Set(boxes), player).seen };
  const seen = new Set([key(new Set(boxes), reach(room, new Set(boxes), player).min)]);
  let frontier = [start], depth = 0;
  while (frontier.length && seen.size < limit) {
    if (frontier.some(s => s.boxes.every(b => goalSet.has(b)))) return depth;
    const next = [];
    depth++;
    for (const s of frontier) {
      const bset = new Set(s.boxes);
      for (let bi = 0; bi < s.boxes.length; bi++) {
        const b = s.boxes[bi];
        for (const d of dirs) {
          const from = b - d, to = b + d; // player at from pushes box to `to`
          if (!s.seen[from] || wall[to] || bset.has(to)) continue;
          const nb = s.boxes.slice(); nb[bi] = to;
          const nset = new Set(nb);
          const r = reach(room, nset, b);
          const k = key(nset, r.min);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push({ boxes: nb, seen: r.seen });
        }
      }
    }
    frontier = next;
  }
  return -1;
}

function toText(room, goals, boxes, player) {
  const { W, H, wall } = room;
  // floor reachable by the player ignoring boxes; everything else is outside or wall
  const r = reach(room, new Set(), player).seen;
  const rows = [];
  for (let y = 0; y < H; y++) {
    let line = '';
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const g = goals.includes(i), b = boxes.includes(i);
      if (r[i]) line += i === player ? (g ? '+' : '@') : b ? (g ? '*' : '$') : g ? '.' : ' ';
      else {
        // a wall is visible only if it touches reachable floor (incl. diagonals)
        let touch = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H && r[yy * W + xx]) touch = true;
        }
        line += touch ? '#' : '_';
      }
    }
    rows.push(line);
  }
  // crop empty border rows/cols
  while (rows.length && /^_*$/.test(rows[0])) rows.shift();
  while (rows.length && /^_*$/.test(rows[rows.length - 1])) rows.pop();
  let left = Math.min(...rows.map(l => l.search(/[^_]/)));
  let right = Math.max(...rows.map(l => l.length - 1 - [...l].reverse().join('').search(/[^_]/)));
  return rows.map(l => l.slice(left, right + 1));
}

const tiers = [
  { boxes: 1, w: [4, 5], h: [4, 5], wallRate: 0.12, minPush: 3, maxPush: 9, take: 8 },
  { boxes: 2, w: [5, 6], h: [5, 6], wallRate: 0.14, minPush: 6, maxPush: 16, take: 12 },
  { boxes: 3, w: [6, 7], h: [5, 7], wallRate: 0.14, minPush: 10, maxPush: 26, take: 12 },
  { boxes: 4, w: [6, 7], h: [6, 7], wallRate: 0.13, minPush: 14, maxPush: 40, take: 8 },
];

const out = [];
let seed = 1;
for (const t of tiers) {
  const cands = [];
  for (let attempt = 0; attempt < 400 && cands.length < t.take * 5; attempt++) {
    const rnd = rng(seed++);
    const w = t.w[0] + Math.floor(rnd() * (t.w[1] - t.w[0] + 1));
    const h = t.h[0] + Math.floor(rnd() * (t.h[1] - t.h[0] + 1));
    const room = makeRoom(rnd, w, h, t.wallRate);
    if (room.floorCount < w * h * 0.6) continue;
    const floor = [];
    for (let i = 0; i < room.wall.length; i++) if (!room.wall[i]) floor.push(i);
    const goals = [];
    while (goals.length < t.boxes) {
      const g = floor[Math.floor(rnd() * floor.length)];
      if (!goals.includes(g)) goals.push(g);
    }
    const best = reverseSearch(room, goals, 150000);
    if (!best || best.depth < t.minPush || best.depth > t.maxPush) continue;
    const check = solve(room, goals, best.boxes, best.player, 400000);
    if (check !== best.depth) { console.error('verify mismatch', check, best.depth); continue; }
    const text = toText(room, goals, best.boxes, best.player);
    cands.push({ pushes: best.depth, text });
  }
  // spread picks across the difficulty range of this tier
  cands.sort((a, b) => a.pushes - b.pushes);
  const picks = [];
  for (let k = 0; k < t.take && cands.length; k++) {
    const idx = Math.round(k * (cands.length - 1) / Math.max(1, t.take - 1));
    picks.push(cands[idx]);
  }
  const uniq = [...new Map(picks.map(p => [p.text.join('/'), p])).values()];
  console.error(`tier ${t.boxes} boxes: ${cands.length} candidates, picked ${uniq.length}, pushes ${uniq.map(p => p.pushes).join(' ')}`);
  out.push(...uniq);
}
console.log(JSON.stringify(out.map(p => p.text.join('/'))));
