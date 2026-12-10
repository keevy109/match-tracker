// Bereitet das Trikot-Netz für die Animation auf: node scripts/trikot-mesh.mjs <Datei.pac>
// Die .pac liegt in einer CLO3D-Datei (.zprj → .zpac → .pac, beides Zip-Archive).
// Übernommen wird nur die drapierte Form, keine Texturen oder Grafiken.
import fs from 'node:fs';

const TRIANGLES = 26000;
const OUTPUT = new URL('../src/scripts/trikot/trikot.bin', import.meta.url);
const file = fs.readFileSync(process.argv[2]);

// ── Schnittteile lesen ───────────────────────────────────────────
const findAll = key => { const hits = []; for (let i = file.indexOf(key); i >= 0; i = file.indexOf(key, i + 1)) hits.push(i); return hits; };
const counts2D = findAll('uiVertexCount2D'), triangleCounts = findAll('uiTriangleCount'), ends = findAll('bNormalFlippedPattern');
const parts = [];
let previous = 0;
for (const start of findAll('baPosition3D')) {
  const count = (ends.find(i => i > start) - start - 12) / 12;
  const mesh = counts2D.find(i => i > previous && i < start && file.readUInt32LE(i + 15) === count);
  const faces = file.readUInt32LE(triangleCounts.find(i => i > mesh) + 15);
  parts.push({
    position:Array.from({length:count}, (_, i) => [0, 4, 8].map(o => file.readFloatLE(start + 12 + i * 12 + o))),
    face:Array.from({length:faces}, (_, i) => [0, 4, 8].map(o => file.readUInt32LE(mesh - 12 * faces + i * 12 + o))),
  });
  previous = start;
}

// ── An den Nähten verschweißen ───────────────────────────────────
// Teile mit freiem Rand sind die nach innen umgeschlagenen Säume.
// An den Einsätzen (inset) ist der Stoff nicht umgeschlagen, dort zählt die offene Kante.
const FACING = {collar:[19, 20, 21, 25]};
const INSET = {collar:[0, 1], hem:[2, 3, 4, 5]};
const points = [], owners = [], lookup = new Map();
let faces = [];
parts.forEach((part, k) => {
  const map = part.position.map(p => {
    const key = p.map(v => v.toFixed(2)).join();
    if (!lookup.has(key)) { lookup.set(key, points.length); points.push([...p]); owners.push(new Set()); }
    owners[lookup.get(key)].add(k);
    return lookup.get(key);
  });
  part.face.forEach(f => { const t = f.map(i => map[i]); if (new Set(t).size === 3) faces.push(t); });
});
console.log('verschweißt:', points.length, 'Punkte', faces.length, 'Dreiecke');

const neighbours = list => { const n = points.map(() => new Set()); for (const [a, b, c] of list) { n[a].add(b).add(c); n[b].add(a).add(c); n[c].add(a).add(b); } return n; };
{
  // Leichtes Glätten nimmt das Simulationsrauschen an Saum und Schultern heraus.
  const around = neighbours(faces);
  for (const factor of [.5, -.52, .5, -.52, .5, -.52, .5, -.52]) {
    const before = points.map(p => [...p]);
    around.forEach((set, i) => { if (!set.size) return; for (let n = 0; n < 3; n++) { let sum = 0; for (const j of set) sum += before[j][n]; points[i][n] += (sum / set.size - before[i][n]) * factor; } });
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

const normals = points.map(() => [0, 0, 0]);
for (const f of faces) { const n = cross(sub(points[f[1]], points[f[0]]), sub(points[f[2]], points[f[0]])); for (const i of f) for (let k = 0; k < 3; k++) normals[i][k] += n[k]; }
normals.forEach((n, i) => { normals[i] = unit(n); });

// Abstand zur Kante von Kragen bzw. Saum und Bündchen (für Nähte und Rippen).
const edgeKey = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
const edgeUse = new Map();
for (const f of faces) for (let k = 0; k < 3; k++) { const e = edgeKey(f[k], f[(k + 1) % 3]); edgeUse.set(e, (edgeUse.get(e) || 0) + 1); }
const rim = new Set();
for (const [key, uses] of edgeUse) if (uses === 1) { rim.add(Math.floor(key / 1e6)); rim.add(key % 1e6); }
const edgeDistance = (list, inset) => {
  const edge = points.filter((_, i) => { const own = [...owners[i]]; return own.some(k => list.includes(k)) ? own.some(k => !list.includes(k)) : rim.has(i) && own.some(k => inset.includes(k)); });
  return points.map(p => { let best = 1e9; for (const q of edge) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < best) best = d; } return Math.sqrt(best); });
};
const collar = edgeDistance(FACING.collar, INSET.collar), cuffs = edgeDistance([7, 9], INSET.hem), bottom = edgeDistance([12, 13, 14, 15], []);
// Getrennt gemessen, sonst zeichnet sich die Bündchennaht am anliegenden Rumpf ab.
const SLEEVES = [2, 3, 4, 5, 6, 7, 8, 9];
const hem = points.map((_, i) => [...owners[i]].some(k => SLEEVES.includes(k)) ? cuffs[i] : bottom[i]);

// ── Umgebungsverdeckung: Tiefenbilder aus vielen Richtungen ──────
const outside = points.map(() => [0, 0]), insideLight = points.map(() => [0, 0]);
const DIRECTIONS = 220, SIZE = 360, SCALE = SIZE / 800;
for (let d = 0; d < DIRECTIONS; d++) {
  const y = 1 - 2 * (d + .5) / DIRECTIONS, r = Math.sqrt(1 - y * y), a = d * 2.399963;
  const D = [r * Math.cos(a), y, r * Math.sin(a)];
  const U = unit(cross(Math.abs(y) > .9 ? [1, 0, 0] : [0, 1, 0], D)), V = cross(D, U);
  const project = p => { const q = [p[0], p[1] - 1200, p[2]]; return [dot(q, U) * SCALE + SIZE / 2, dot(q, V) * SCALE + SIZE / 2, dot(q, D)]; };
  const P = points.map(project), depth = new Float32Array(SIZE * SIZE).fill(-1e9);
  for (const [i, j, k] of faces) {
    const A = P[i], B = P[j], C = P[k], area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (Math.abs(area) < 1e-9) continue;
    for (let Y = Math.ceil(Math.min(A[1], B[1], C[1])); Y <= Math.max(A[1], B[1], C[1]); Y++) for (let X = Math.ceil(Math.min(A[0], B[0], C[0])); X <= Math.max(A[0], B[0], C[0]); X++) {
      const v = ((X - A[0]) * (C[1] - A[1]) - (Y - A[1]) * (C[0] - A[0])) / area, w = ((B[0] - A[0]) * (Y - A[1]) - (B[1] - A[1]) * (X - A[0])) / area;
      if (v < -1e-5 || w < -1e-5 || v + w > 1.00001) continue;
      const z = A[2] + v * (B[2] - A[2]) + w * (C[2] - A[2]);
      if (z > depth[Y * SIZE + X]) depth[Y * SIZE + X] = z;
    }
  }
  points.forEach((p, i) => {
    const facing = dot(normals[i], D);
    const target = facing > 0 ? outside[i] : insideLight[i], weight = Math.abs(facing);
    const q = project(p.map((v, k) => v + normals[i][k] * Math.sign(facing) * 3));
    target[0] += weight;
    if (q[2] + 5 > depth[Math.round(q[1]) * SIZE + Math.round(q[0])]) target[1] += weight;
  });
}

// ── Vereinfachen (Quadric Error Metrics) ─────────────────────────
const quadrics = points.map(() => new Float64Array(10));
const addPlane = (q, n, d, w) => { const v = [...n, d]; let at = 0; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) q[at++] += w * v[i] * v[j]; };
const error = (q, [x, y, z]) => q[0]*x*x + 2*q[1]*x*y + 2*q[2]*x*z + 2*q[3]*x + q[4]*y*y + 2*q[5]*y*z + 2*q[6]*y + q[7]*z*z + 2*q[8]*z + q[9];
const fans = points.map(() => new Set());
faces.forEach((f, t) => {
  const n = cross(sub(points[f[1]], points[f[0]]), sub(points[f[2]], points[f[0]])), area = Math.hypot(...n);
  const N = unit(n);
  for (let k = 0; k < 3; k++) { addPlane(quadrics[f[k]], N, -dot(N, points[f[0]]), area); fans[f[k]].add(t); }
});
const version = new Uint32Array(points.length), heap = [];
const push = item => { let i = heap.push(item) - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
// Punkte bleiben auf Originalpositionen, damit Normalen und Schatten exakt weitergelten.
const offer = (from, to) => {
  if (rim.has(from)) return;
  const bend = 1 - dot(normals[from], normals[to]);
  push([error(quadrics[from], points[to]) + error(quadrics[to], points[to]) + Math.hypot(...sub(points[from], points[to])) ** 3 * (.02 + bend), from, to, version[from], version[to]]);
};
for (const key of edgeUse.keys()) { const a = Math.floor(key / 1e6), b = key % 1e6; offer(a, b); offer(b, a); }
const around = i => { const set = new Set(); for (const t of fans[i]) for (const j of faces[t]) if (j !== i) set.add(j); return set; };
let alive = faces.length;
while (alive > TRIANGLES && heap.length) {
  const [, from, to, vf, vt] = pop();
  if (version[from] !== vf || version[to] !== vt || !fans[from].size || !fans[to].size) continue;
  const near = around(from), other = around(to);
  if (!near.has(to) || [...near].filter(i => other.has(i)).length !== 2) continue;
  let flips = false;
  for (const t of fans[from]) {
    const f = faces[t];
    if (f.includes(to)) continue;
    const g = f.map(i => points[i === from ? to : i]), o = f.map(i => points[i]);
    const n = cross(sub(g[1], g[0]), sub(g[2], g[0])), m = cross(sub(o[1], o[0]), sub(o[2], o[0]));
    if (dot(unit(n), unit(m)) < .35) { flips = true; break; }
  }
  if (flips) continue;
  for (const t of [...fans[from]]) {
    const f = faces[t];
    if (f.includes(to)) { f.forEach(i => fans[i].delete(t)); faces[t] = null; alive--; }
    else { f[f.indexOf(from)] = to; fans[to].add(t); }
  }
  fans[from].clear();
  for (let i = 0; i < 10; i++) quadrics[to][i] += quadrics[from][i];
  version[from]++; version[to]++;
  for (const j of around(to)) { offer(to, j); offer(j, to); }
}
faces = faces.filter(Boolean);

// ── Schreiben: 16 Byte je Punkt, danach 16-Bit-Indizes ───────────
const used = new Map();
faces.forEach(f => f.forEach(i => { if (!used.has(i)) used.set(i, used.size); }));
if (used.size > 65535) throw Error('Zu viele Punkte für 16-Bit-Indizes');
const out = Buffer.alloc(8 + used.size * 16 + faces.length * 6);
out.writeUInt32LE(used.size, 0); out.writeUInt32LE(faces.length * 3, 4);
const byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
for (const [i, slot] of used) {
  const at = 8 + slot * 16, p = points[i];
  // Trikot-Einheiten: Saum bei etwa y = -0.95, Kragen bei 0.8, vorn ist +z.
  [(p[0] + 3) * .00255, (p[1] - 1230.6) * .00255, (p[2] + 6) * .00255].forEach((v, k) => out.writeInt16LE(Math.round(v * 32767), at + k * 2));
  out[at + 6] = byte(outside[i][1] / (outside[i][0] || 1));
  out[at + 7] = byte(insideLight[i][1] / (insideLight[i][0] || 1));
  normals[i].forEach((v, k) => out.writeInt8(Math.round(v * 127), at + 8 + k));
  out[at + 12] = byte(collar[i] / 60); out[at + 13] = byte(hem[i] / 60);
}
faces.forEach((f, t) => f.forEach((i, k) => out.writeUInt16LE(used.get(i), 8 + used.size * 16 + t * 6 + k * 2)));
fs.writeFileSync(OUTPUT, out);
console.log('geschrieben:', used.size, 'Punkte', faces.length, 'Dreiecke', Math.round(out.length / 1024), 'KB');
