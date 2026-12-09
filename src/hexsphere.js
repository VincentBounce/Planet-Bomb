// A hex sphere: the dual of an icosahedron whose faces are cut into f × f triangles, 10 f² + 2 cells (12 pentagons at
// the icosahedron's corners, hexagons elsewhere). Each cell knows its corners in turn round it, and its edge k (corners
// k and k + 1) is shared with its neighbour nb[k]: places and neighbours are known by construction. A cell's weights:
// its point's icosahedron corners and their weights (out of f), the same from every face it is on.
import * as THREE from 'three';

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI],
  [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
const FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
  [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

// the tangent frame at a point of the unit sphere: east and north (at a pole, any east)
export function tangentFrame(up) {
  const east = new THREE.Vector3(0, 1, 0).cross(up);
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
  east.normalize();
  return { east, north: up.clone().cross(east) };
}

// cells: { id, center, corners, nb, pent, weights }, every vector on the unit sphere
export function hexSphere(f) {
  const ico = ICO.map((v) => new THREE.Vector3(...v));
  // the lattice's points: a point's key names its icosahedron corners and their weights, the same from every face it is on
  const ids = new Map(), points = [], weightsOf = [];
  function point(ws) {
    const key = ws.filter(([, w]) => w > 0).sort((a, b) => a[0] - b[0]).map(([c, w]) => c + ':' + w).join(',');
    if (!ids.has(key)) {
      const p = new THREE.Vector3();
      for (const [c, w] of ws) p.addScaledVector(ico[c], w);
      ids.set(key, points.length); points.push(p.normalize()); weightsOf.push(ws.filter(([, w]) => w > 0));
    }
    return ids.get(key);
  }
  const tris = [];
  for (const [a, b, c] of FACES) {
    const P = (i, j) => point([[a, f - i - j], [b, i], [c, j]]);
    for (let i = 0; i < f; i++) {
      for (let j = 0; j < f - i; j++) {
        tris.push([P(i, j), P(i + 1, j), P(i, j + 1)]);
        if (j < f - i - 1) tris.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
      }
    }
  }
  // each point becomes a cell; each triangle round it, a corner (its middle)
  const round = points.map(() => []);
  tris.forEach((t, n) => t.forEach((v) => round[v].push(n)));
  const middle = tris.map(([a, b, c]) => points[a].clone().add(points[b]).add(points[c]).normalize());
  return points.map((center, id) => {
    const { east, north } = tangentFrame(center);
    const angle = (n) => Math.atan2(middle[n].dot(north), middle[n].dot(east));
    const ring = round[id].sort((m, n) => angle(m) - angle(n));
    // edge k: between the triangles of corners k and k + 1, toward the point they share besides this one
    const nb = ring.map((m, k) => {
      const n = ring[(k + 1) % ring.length];
      return tris[m].find((v) => v !== id && tris[n].includes(v));
    });
    return { id, center, corners: ring.map((n) => middle[n]), nb, pent: ring.length === 5, weights: weightsOf[id] };
  });
}
