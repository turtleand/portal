const { Color, mix, smooth, clamp, sq, falloff, tau, noise, hash } = require('./forms.cjs');
const { canvas } = require('./pigment.cjs');

// Project circuits into the same equidistant polar chart as the actual
// sculpt. Their corners stay seated where domed scutes meet the flat lip.
const maze = [
  [
    [0.26, 0.075],
    [0.26, 0.32],
    [0.117, 0.32],
    [0.117, 0.57],
    [0.25, 0.57],
    [0.25, 0.743],
    [0.36, 0.743],
    [0.36, 0.917],
    [0.529, 0.917],
    [0.529, 0.747],
    [0.69, 0.747],
    [0.69, 0.601],
    [0.855, 0.601],
    [0.855, 0.393],
    [0.737, 0.393],
    [0.737, 0.074],
  ],
  [
    [0.39, 0.077],
    [0.39, 0.558],
    [0.593, 0.558],
    [0.593, 0.349],
    [0.506, 0.349],
    [0.506, 0.077],
  ],
  [
    [0.163, 0.451],
    [0.39, 0.451],
  ],
  [
    [0.621, 0.077],
    [0.621, 0.215],
    [0.737, 0.215],
  ],
];
const others = [
  [
    [
      [0.15, 0.22],
      [0.33, 0.22],
      [0.33, 0.768],
      [0.78, 0.768],
    ],
    [
      [0.33, 0.49],
      [0.65, 0.49],
      [0.65, 0.223],
      [0.822, 0.223],
    ],
  ],
  maze,
  [
    [
      [0.16, 0.135],
      [0.16, 0.748],
      [0.581, 0.748],
      [0.581, 0.49],
      [0.787, 0.49],
      [0.787, 0.17],
      [0.47, 0.17],
      [0.47, 0.335],
    ],
    [
      [0.39, 0.748],
      [0.39, 0.895],
    ],
  ],
  [
    [
      [0.14, 0.27],
      [0.34, 0.27],
      [0.34, 0.707],
      [0.78, 0.707],
      [0.78, 0.477],
      [0.561, 0.477],
      [0.561, 0.264],
    ],
  ],
];
const crown = [
  [
    [0.172, 0.28],
    [0.324, 0.28],
    [0.324, 0.765],
    [0.742, 0.765],
    [0.742, 0.553],
    [0.881, 0.553],
  ],
  [
    [0.326, 0.527],
    [0.55, 0.527],
    [0.55, 0.274],
    [0.772, 0.274],
  ],
];
const routes = [
  [
    [-0.894, -0.098],
    [-0.762, -0.024],
    [-0.736, 0.102],
    [-0.534, 0.226],
    [-0.476, 0.375],
    [-0.33, 0.504],
    [-0.109, 0.473],
    [0.03, 0.532],
    [0.271, 0.433],
    [0.366, 0.63],
    [0.55, 0.671],
  ],
  [
    [-0.888, 0.372],
    [-0.693, 0.318],
    [-0.534, 0.226],
    [-0.574, 0.127],
    [-0.432, 0.065],
    [-0.336, -0.114],
    [-0.164, -0.182],
    [-0.118, -0.423],
    [0.062, -0.494],
    [0.323, -0.41],
    [0.478, -0.206],
    [0.761, -0.276],
  ],
  [
    [-0.671, -0.528],
    [-0.532, -0.377],
    [-0.336, -0.321],
    [-0.336, -0.114],
    [-0.038, 0.044],
    [0.118, -0.04],
    [0.328, 0.084],
    [0.514, 0.045],
    [0.601, 0.26],
    [0.805, 0.378],
  ],
  [
    [-0.574, 0.127],
    [-0.731, 0.102],
    [-0.628, -0.129],
    [-0.431, -0.167],
    [-0.336, -0.114],
  ],
  [
    [-0.476, 0.375],
    [-0.287, 0.181],
    [-0.038, 0.044],
    [-0.109, 0.473],
  ],
  [
    [0.478, -0.206],
    [0.328, 0.084],
    [0.271, 0.433],
  ],
];

// Store distances, not aliased lines. A single field drives the luminous core,
// surrounding enamel lip, soft color bleed and grooves in the normal map.
function routing(edge, atlas, look) {
  const n = edge * edge;
  const line = new Float32Array(n).fill(90);
  const waypoint = new Float32Array(n).fill(90);
  const accent = new Float32Array(n).fill(90);
  const project = ([x, z]) => [(0.5 + 0.49 * x) * edge - 0.5, (0.5 - 0.49 * z) * edge - 0.5];
  function stroke(field, a, b, r) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = dx * dx + dy * dy;
    const w = r + 9;
    const x0 = clamp(Math.floor(Math.min(a[0], b[0]) - w), 0, edge - 1);
    const x1 = clamp(Math.ceil(Math.max(a[0], b[0]) + w), 0, edge - 1);
    const y0 = clamp(Math.floor(Math.min(a[1], b[1]) - w), 0, edge - 1);
    const y1 = clamp(Math.ceil(Math.max(a[1], b[1]) + w), 0, edge - 1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x - a[0],
          py = y - a[1],
          t = l ? clamp((px * dx + py * dy) / l) : 0;
        const dist = Math.sqrt(sq(px - t * dx) + sq(py - t * dy)) - r;
        const i = y * edge + x;
        if (dist < field[i]) field[i] = dist;
      }
  }
  const paint = (coords, fn, r, field = line, sub = 8) => {
    let prev = project(fn(...coords[0]));
    for (let k = 1; k < coords.length; k++) {
      for (let step = 1; step <= sub; step++) {
        const [u, v] = coords[k].map((b, j) => mix(coords[k - 1][j], b, step / sub));
        const next = project(fn(u, v));
        stroke(field, prev, next, r);
        prev = next;
      }
    }
    return prev;
  };
  const power = (look.set === 'A' ? 1.1 : look.set === 'C' ? 0.942 : 0.889) * (look.index === 1 ? 0.81 : 1);
  const main = edge * 0.0038 * power;
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const at = (u, v) => {
        const a = mix(atlas.arc[i + 1], atlas.arc[i], 0.025 + 0.95 * u);
        const r = mix(0.989, [0.68, 0.459, 0.504, 0.722][i], v);
        return [side * Math.sin(a) * r, Math.cos(a) * r];
      };
      otherPaths(i, at);
    }
  function otherPaths(i, at) {
    const lines = others[i];
    for (const path of lines) {
      const r = main * (i === 1 ? 1 : 0.717);
      const end = paint(path, at, r);
      if (look.set === 'C') {
        stroke(line, end, end, r * 1.51);
        stroke(accent, end, end, r * 0.56);
      }
    }
  }
  for (const [i, z] of [0.732, 0.373, -0.009, -0.417, -0.766].entries()) {
    const at = (u, v) => [
      (u - 0.5) * (i === 0 || i === 4 ? 0.425 : 0.52),
      z + (v - 0.5) * (i === 0 || i === 4 ? 0.334 : 0.356),
    ];
    for (const path of crown) paint(path, at, main * 0.92);
  }
  if (look.index === 5) {
    for (const path of routes) {
      paint(path, (a, b) => [a, b], edge * 0.00132, waypoint, 1);
      for (const [i, p] of path.entries()) {
        const target = project(p);
        const r = i % 3 === 1 ? 0.0059 : 0.00348;
        stroke(waypoint, target, target, r * edge);
        if (i % 3 === 1) stroke(accent, target, target, 0.00273 * edge);
      }
    }
  }
  return { line, waypoint, accent };
}

function rasterCells(edge, cells) {
  const distance = new Float32Array(edge * edge).fill(9);
  const owner = new Uint8Array(edge * edge);
  const at = ([x, y]) => [(0.5 + 0.49 * x) * edge - 0.5, (0.5 - 0.49 * y) * edge - 0.5];
  for (const { border, center, number } of cells) {
    const [x0, y0] = at(center);
    for (let i = 0; i < border.length; i++) {
      const [x1, y1] = at(border[i]),
        [x2, y2] = at(border[(i + 1) % border.length]);
      const ax = x1 - x0,
        ay = y1 - y0,
        bx = x2 - x0,
        by = y2 - y0;
      const det = ax * by - ay * bx;
      const hiX = clamp(Math.ceil(Math.max(x0, x1, x2) + 6), 0, edge - 1);
      const hiY = clamp(Math.ceil(Math.max(y0, y1, y2) + 6), 0, edge - 1);
      const loX = clamp(Math.floor(Math.min(x0, x1, x2) - 6), 0, edge - 1);
      const loY = clamp(Math.floor(Math.min(y0, y1, y2) - 6), 0, edge - 1);
      for (let y = loY; y <= hiY; y++)
        for (let x = loX; x <= hiX; x++) {
          const u = ((x - x0) * by - (y - y0) * bx) / det,
            v = (ax * (y - y0) - ay * (x - x0)) / det;
          if (u < 0 || v < 0) continue;
          const k = x + y * edge;
          if (u + v < distance[k]) {
            distance[k] = u + v;
            owner[k] = number;
          }
        }
    }
  }
  return { distance, owner };
}

function paintScutes({ mat, texture }, look, atlas) {
  const { index, set } = look,
    wild = set === 'B',
    crystal = set === 'C';
  const edge = wild ? 816 : 896;
  const img = canvas(edge, edge, true);
  const emission = canvas(edge, edge);
  const pigment = look.plate.clone().convertLinearToSRGB().multiplyScalar(255);
  const { distance, owner } = rasterCells(edge, atlas.cells);
  const routes = index ? routing(edge, atlas, look) : null;
  const ink = index === 1 ? [85, 251, 111] : crystal ? [54, 230, 255] : [28, 245, 217];
  img.each((u, v, x, y) => {
    const i = y * edge + x;
    const t = distance[i];
    if (t > 1.045) return;
    const cell = atlas.cells[owner[i]];
    const dx = (u - 0.5) / 0.49 - cell.center[0],
      dy = (0.5 - v) / 0.49 - cell.center[1];
    const angle = Math.atan2(dy, dx);
    const scale = noise(u * 13, v * 13);
    const grain = noise(x * 0.14, y * 0.14);
    const fleck = hash(x, y) - 0.5;
    const e = smooth(0.065, 0.249, t) * smooth(0.99, 0.885, t);
    const form = t + 0.022 * Math.cos(angle * 3 + owner[i]) * (1 - t) + 0.008 * grain;
    const phase = (form * 10.4 + 0.356 * scale + 0.084 * Math.sin(13 * angle) + 0.021 * fleck) * tau;
    const ring =
      Math.cos(phase) * 0.41 + Math.sin(phase * 0.45) * 0.497 - falloff((Math.cos(phase) + 1) / 0.106) * 0.44;
    const scatter = 0.69 * noise(122 * u, 111 * v) + 0.31 * noise(333 * u, 224 * v);
    const rays = noise(angle * 67, t * 6) * 0.77 + noise(angle * 37, t * 13) * 0.23;
    const age = ring * e * 11 + fleck * 8 + scatter * 26 + grain * 6 + rays * e * 11;
    const tone = 0.917 + 0.147 * scale + 0.072 * Math.sin(11 * owner[i]) - 0.45 * smooth(0.905, 0.997, t);
    const bevel = falloff((t - 0.877) / 0.066);
    const contour = crystal
      ? falloff((t - 0.904) / 0.018) * 94 + falloff((t - 0.822) / 0.01) * 43
      : wild
        ? bevel * 15
        : bevel * 27 + falloff((t - 0.921) / 0.016) * 39;
    const variation = contour + age * (wild ? 1.09 : crystal ? 0.075 : 0.149);
    let r = pigment.r * tone + variation;
    let g = pigment.g * tone + variation * 0.766;
    let b = pigment.b * tone + variation * 0.499;
    let h =
      (wild ? 0.66 : crystal ? 0.083 : 0.182) *
        (e * (ring * 0.21 + rays * 0.09) + 0.092 * scatter + 0.041 * fleck) +
      contour * 0.002;
    if (routes) {
      const d = routes.line[i],
        road = routes.waypoint[i],
        node = routes.accent[i];
      const core = smooth(0.556, -0.623, d),
        route = smooth(0.51, -0.52, road);
      const socket = smooth(0.6, -0.5, node);
      const glow = falloff(Math.max(0, d) / 5);
      const border = falloff((d - 1) / 1.47);
      const shade = 1 - 0.68 * border;
      const lane = clamp(Math.max(core, route * 0.46) - 0.94 * socket);
      let color = [r, g, b];
      for (let j = 0; j < 3; j++) {
        color[j] = mix(color[j] * shade + glow * ink[j] * 0.139, ink[j] * 0.79, lane);
        color[j] = mix(color[j], [126, 214, 171][j], route * 0.76);
        color[j] = mix(color[j], [28, 79, 68][j], socket);
      }
      [r, g, b] = color;
      const bright = ink.map(
        (c, j) =>
          mix(c * core * (crystal ? 1 : 0.876) + glow * c * 0.114, [106, 209, 177][j], route) *
          (1 - 0.91 * socket),
      );
      emission.put(x, y, ...bright);
      h += -0.46 * border + 0.098 * core + 0.063 * route;
    }
    img.put(x, y, r, g, b, h);
  });
  texture(mat.scutes, 'baseColorTexture', img.encode('scute growth and enamel', wild ? 85 : 84));
  texture(
    mat.scutes,
    'normalTexture',
    img.normal(0.831).encode('etched growth relief', wild ? 77 : 75, true),
    wild ? 0.58 : 0.49,
  );
  if (index) {
    mat.scutes.emissive = new Color(1, 1, 1);
    mat.scutes.emissiveIntensity = look.lightPower;
    texture(mat.scutes, 'emissiveTexture', emission.encode('circuit luminous core', 0));
  }
}
module.exports = { paintScutes };
