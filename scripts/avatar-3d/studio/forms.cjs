// Parametric surfaces share coordinates with paint, seams and attached details.
const THREE = require('three');
const { Vector3: V, Color, BufferGeometry, Float32BufferAttribute } = THREE;
const tau = 2 * Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const sq = (x) => x * x;
const falloff = (x, y = 0) => Math.exp(-x * x - y * y);
const signPow = (x, a) => Math.sign(x) * Math.pow(Math.abs(x), a);
const fract = (x) => x - Math.floor(x);

function hash(x, y) {
  let h = Math.imul(x, 15485863) ^ Math.imul(y, 998244353);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = smooth(0, 1, x - i),
    v = smooth(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) - 0.5;
}

// Cubic cross sections. Use the same interpolator for tangent profiles and pigment masks.
function profile(rows, x) {
  const hi = rows.length - 1;
  let i = 0;
  while (i < hi - 1 && rows[i + 1][0] < x) i++;
  const a = rows[Math.max(0, i - 1)],
    b = rows[i],
    c = rows[i + 1],
    d = rows[Math.min(hi, i + 2)];
  const width = c[0] - b[0],
    t = clamp((x - b[0]) / width);
  const values = [];
  for (let j = 1; j < b.length; j++) {
    const m = ((c[j] - a[j]) * width) / (c[0] - a[0]),
      n = ((d[j] - b[j]) * width) / (d[0] - b[0]);
    values.push(mix(b[j], c[j], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * m - t * n));
  }
  return values;
}

function surface(positions, index, colors, uv, flip = false) {
  if (flip) {
    for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (colors?.length) g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  if (uv?.length) g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function grid(cols, rows, sample, { flip = false, wrap = false } = {}) {
  const pos = [],
    colors = [],
    uv = [],
    ix = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const { p, c, tex } = sample(x / cols, y / rows, x, y);
      pos.push(...p.toArray());
      if (c) colors.push(...c.toArray());
      if (tex) uv.push(...tex);
      if (!x || !y) continue;
      const d = y * (cols + 1) + x,
        a = d - cols - 2,
        b = a + 1,
        k = d - 1;
      if ((x + y) % 2) ix.push(a, b, d, a, d, k);
      else ix.push(a, b, k, b, d, k);
    }
  }
  const g = surface(pos, ix, colors, uv, flip);
  if (wrap) {
    // Keep a UV seam without leaving a break in the reflected light.
    const n = g.attributes.normal;
    for (let j = 0; j <= rows; j++) {
      const a = j * (cols + 1),
        b = a + cols;
      const avg = new V().fromBufferAttribute(n, a).add(new V().fromBufferAttribute(n, b)).normalize();
      n.setXYZ(a, ...avg.toArray());
      n.setXYZ(b, ...avg.toArray());
    }
  }
  return g;
}

function outward(sample, u, v) {
  const d = 0.0001;
  return sample(u + d, v)
    .sub(sample(u - d, v))
    .cross(sample(u, v + d).sub(sample(u, v - d)))
    .normalize();
}

// The U and V arguments define the increasing local axes on a curved surface.
function spot(cols, rings, sample) {
  const pos = [],
    colors = [],
    uv = [],
    ix = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let j = 0; j < (ring ? cols : 1); j++) {
      const angle = (tau * j) / cols,
        r = ring / rings;
      const { p, c, tex } = sample(r * Math.cos(angle), r * Math.sin(angle), r);
      pos.push(...p.toArray());
      if (c) colors.push(...c.toArray());
      if (tex) uv.push(...tex);
      if (!ring) continue;
      const a = 1 + (ring - 1) * cols + j,
        b = 1 + (ring - 1) * cols + ((j + 1) % cols);
      if (ring === 1) ix.push(0, a, b);
      else ix.push(a - cols, a, b, a - cols, b, b - cols);
    }
  }
  return surface(pos, ix, colors, uv);
}

module.exports = {
  THREE,
  V,
  Color,
  mix,
  clamp,
  smooth,
  falloff,
  signPow,
  sq,
  tau,
  noise,
  hash,
  fract,
  profile,
  grid,
  spot,
  surface,
  outward,
};
