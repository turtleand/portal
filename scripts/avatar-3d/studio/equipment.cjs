// Turtleand's wearables. All dimensions are in the same space as the limbs
// and unturned head. The exporter batches these surfaces by material and rig.
const { V, clamp, surface, tau } = require('./forms.cjs');

// Sweep an ordered cross-section counterclockwise around a device. Adjacent
// rows share normals. A zero radius closes the face with a single vertex.
function sweep(art, name, material, steps, profile, project, start = 0, end = tau) {
  const positions = [],
    indices = [];
  const count = end - start === tau ? steps : steps + 1;
  let previous;
  for (const [r, z] of profile) {
    const row = [];
    for (let j = 0; j < (r ? count : 1); j++) {
      row.push(positions.length / 3);
      positions.push(...project(r, z, start + ((end - start) * j) / steps, j));
    }
    if (previous) {
      for (let j = 0; j < steps; j++) {
        const a = previous[j % previous.length],
          b = previous[(j + 1) % previous.length];
        const c = row[j % row.length],
          d = row[(j + 1) % row.length];
        if (a !== b) indices.push(a, b, c);
        if (c !== d) indices.push(b, d, c);
      }
    }
    previous = row;
  }
  art.mesh(name, surface(positions, indices), material);
}

// Moving a fixture carries its bezels, seals and recessed controls together.
function fixture(art, name, origin, direction) {
  const normal = new V(...direction).normalize();
  const reference = Math.abs(normal.y) > 0.97 ? new V(0, 0, 1) : new V(0, 1, 0);
  const right = reference.cross(normal).normalize();
  const up = normal.clone().cross(right);
  const point = (x, y, z) =>
    new V(...origin).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(normal, z).toArray();
  const round = (r, z, a) => point(r * Math.cos(a), r * Math.sin(a), z);
  const turn = (part, m, n, profile, project = round, start, end) =>
    sweep(art, name + ' ' + part, m, n, profile, project, start, end);

  // Two samples per corner produce a cut chamfer. More samples round it.
  function panel(part, m, [x, y, w, h], radius, profile, samples, angle = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    turn(part, m, samples * 4, profile, (scale, depth, _, i) => {
      const quadrant = Math.floor(i / samples);
      const a = (Math.PI / 2) * (quadrant + (i % samples) / (samples - 1));
      const u = (quadrant === 1 || quadrant === 2 ? -1 : 1) * (w / 2 - radius) + radius * Math.cos(a);
      const v = (quadrant >= 2 ? -1 : 1) * (h / 2 - radius) + radius * Math.sin(a);
      return point(x + scale * (c * u - s * v), y + scale * (s * u + c * v), depth);
    });
  }
  return { point, round, turn, panel };
}

function headset(art, index, set) {
  const { mat, headSide } = art;
  const y = 1.515,
    z = 1.443;
  const side = (y, z) => headSide({ y, z, side: -1 });
  const { turn, panel, point, round } = fixture(art, 'headset', [side(y, z), y, z], [-0.9, 0.06, 0.43]);
  const precision = set === 'C',
    natural = set === 'B',
    linked = index >= 4;
  const n = precision ? 12 : 32;

  // Transition from the curve of the temple to a tilted flat mounting plate.
  turn(
    'temple cushion',
    mat.dark,
    32,
    [
      [0.15, 0],
      [0.174, 0.12],
      [0.182, 0.68],
      [0.177, 1],
    ],
    (r, t, a) => {
      const p = round(r, 0.067, a);
      p[0] += (side(p[1], p[2]) + 0.019 - p[0]) * (1 - t);
      return p;
    },
  );
  turn('earcup', natural ? mat.metal : mat.dark, n, [
    [0.171, 0.055],
    [0.183, 0.067],
    [0.184, 0.087],
    [0.171, 0.101],
    [0.14, 0.101],
  ]);
  turn('outer rail', linked ? mat.underlight : mat.metal, n, [
    [0.183, 0.072],
    [0.187, 0.075],
    [0.187, linked ? 0.089 : 0.081],
    [0.18, linked ? 0.095 : 0.085],
  ]);
  turn('dial rim', mat.dark, n, [
    [0.167, 0.098],
    [0.15, 0.122],
    [0.14, 0.126],
    [0.123, 0.122],
    [0.12, 0.108],
  ]);
  turn('recessed dial', mat.screen, 32, [
    [0.13, 0.115],
    [0.117, 0.116],
    [0, 0.116],
  ]);

  // The original uplink emblem is an open arc above a convex central lens.
  const arcs = precision
    ? [
        [-0.14, 0.83],
        [0.94, 2.2],
        [2.31, 3.28],
      ]
    : [[-0.14, 3.28]];
  const width = natural ? 0.011 : 0.015;
  for (const [from, to] of arcs) {
    turn(
      'signal arc',
      mat.light,
      Math.ceil((to - from) * 7),
      [
        [0.1 + width, 0.115],
        [0.1 + width, 0.123],
        [0.098, 0.128],
        [0.1 - width, 0.123],
        [0.1 - width, 0.115],
      ],
      (r, depth, a) => round(r, depth - 0.012 * (Math.abs(a - Math.PI / 2) / 1.71) ** 16, a),
      from,
      to,
    );
  }
  const lens = (r, depth, a) => point(r * Math.cos(a), r * Math.sin(a) - 0.018, depth);
  turn(
    'lens seat',
    natural ? mat.brass : mat.dark,
    24,
    [
      [0.075, 0.112],
      [0.073, 0.128],
      [0.067, 0.134],
      [0.054, 0.133],
    ],
    lens,
  );
  turn(
    'uplink lens',
    linked ? mat.light : mat.underlight,
    24,
    [
      [0.061, 0.132],
      [0.057, 0.143],
      [0.042, 0.151],
      [0, 0.155],
    ],
    lens,
  );
  if (linked) {
    const corners = precision ? 2 : 4;
    panel(
      'swept receiver',
      mat.dark,
      [0.144, -0.065, 0.159, 0.087],
      0.03,
      [
        [0, 0.015],
        [0.9, 0.015],
        [1, 0.043],
        [1, 0.112],
        [0.91, 0.129],
        [0, 0.129],
      ],
      corners,
      -0.48,
    );
    panel(
      'receiver inlay',
      precision ? mat.metal : mat.screen,
      [0.145, -0.065, 0.132, 0.063],
      0.021,
      [
        [1, 0.126],
        [0.92, 0.135],
        [0, 0.136],
      ],
      corners,
      -0.48,
    );
  }
}

// A shared ankle section follows the inward lean of the leg. The strap and
// the guard both use it, so the hardware stays fitted as its height changes.
function ankle(x, z, y, turn, scale) {
  const low = clamp((y - 0.15) / 0.17),
    high = clamp((y - 0.32) / 0.22);
  const width = 0.28 - 0.022 * low - 0.023 * high;
  const depth = 0.32 - 0.04 * low - 0.037 * high;
  return [
    x + Math.sign(x) * (0.025 - 0.015 * low - 0.045 * high) + width * scale * Math.sin(turn),
    y,
    z + 0.1 - 0.035 * low - 0.045 * high + depth * scale * Math.cos(turn),
  ];
}

function terminal(art, index, set) {
  const { mat, foreLimbX = 0.76, foreLimbZ = 0.83 } = art;
  const x = -foreLimbX,
    z = foreLimbZ,
    y = 0.402;
  const tech = index === 2,
    precision = set === 'C',
    natural = set === 'B';
  const corners = precision ? 2 : 5,
    radius = precision ? 0.046 : natural ? 0.051 : 0.086;
  const strap = (r, h, a) => ankle(x, z, y + h, a, r);
  sweep(
    art,
    'terminal strap',
    mat.rubber,
    32,
    [
      [0.93, -0.103],
      [1.065, -0.103],
      [1.1, -0.092],
      [1.1, 0.092],
      [1.065, 0.103],
      [0.93, 0.103],
    ],
    strap,
  );
  sweep(
    art,
    'terminal strap spine',
    mat.dark,
    32,
    [
      [1.097, -0.061],
      [1.121, -0.052],
      [1.121, 0.052],
      [1.097, 0.061],
    ],
    strap,
  );
  if (natural) {
    for (const h of [-0.078, 0.078]) {
      sweep(
        art,
        'terminal raised welt',
        mat.dark,
        32,
        [
          [1.096, h - 0.008],
          [1.117, h],
          [1.096, h + 0.008],
        ],
        strap,
      );
    }
  }
  const { panel, turn, point } = fixture(art, 'terminal', strap(1.03, 0, -0.85), [-0.76, 0.19, 0.64]);
  panel(
    'outer case',
    mat.dark,
    [0, 0, 0.369, 0.347],
    radius,
    [
      [0, -0.064],
      [0.86, -0.064],
      [1, -0.018],
      [1, 0.046],
      [0.966, 0.069],
      [0.884, 0.078],
      [0.75, 0.071],
    ],
    corners,
  );
  panel(
    'bezel',
    natural ? mat.brass : tech || precision ? mat.metal : mat.dark,
    [0, 0, 0.322, 0.304],
    radius * 0.81,
    [
      [1, 0.07],
      [0.98, 0.082],
      [0.94, 0.086],
      [0.864, 0.086],
      [0.826, 0.076],
    ],
    corners,
  );
  panel(
    'glass',
    mat.screen,
    [0, 0, 0.28, 0.264],
    radius * 0.72,
    [
      [1, 0.078],
      [0.89, 0.081],
      [0, 0.084],
    ],
    corners,
  );
  const bar = (y) =>
    panel(
      'signal bar',
      mat.light,
      [0, y, 0.176, 0.035],
      0.016,
      [
        [1, 0.08],
        [0.96, 0.088],
        [0, 0.089],
      ],
      precision ? 2 : 5,
    );
  bar(-0.04);
  if (tech) {
    for (const x of [-0.055, 0, 0.055]) {
      turn(
        'signal dot',
        mat.light,
        12,
        [
          [0.022, 0.081],
          [0.022, 0.086],
          [0.018, 0.09],
          [0, 0.091],
        ],
        (r, d, a) => point(x + r * Math.cos(a), 0.04 + r * Math.sin(a), d),
      );
    }
  } else bar(0.04);
  if (natural || precision) {
    for (const h of [0.049, -0.049]) {
      panel(
        'side key',
        mat.metal,
        [0.184, h, 0.028, 0.076],
        0.011,
        [
          [0, -0.018],
          [0.86, -0.018],
          [1, -0.012],
          [1, 0.038],
          [0.86, 0.043],
          [0, 0.043],
        ],
        3,
      );
    }
  }
  if (natural) {
    for (const dx of [-0.149, 0.149])
      for (const dy of [-0.14, 0.14]) {
        turn(
          'case fastener',
          mat.metal,
          8,
          [
            [0.009, 0.064],
            [0.009, 0.076],
            [0.006, 0.079],
            [0, 0.079],
          ],
          (r, d, a) => point(dx + r * Math.cos(a), dy + r * Math.sin(a), d),
        );
      }
  }
}

function greave(art, x, z, set) {
  const { mat } = art;
  const side = Math.sign(x),
    precision = set === 'C',
    natural = set === 'B';
  // The high, wide arch clears all three nails. The outer wing rises to
  // meet the piston, then sweeps down into a protective heel at the back.
  function guard(r, t, angle) {
    const front = Math.cos(angle),
      outer = side * Math.sin(angle);
    const toe = Math.max(0, front) ** 2;
    const hinge = Math.max(0, 0.94 * outer + 0.34 * front) ** (precision ? 7 : 4);
    const bottom = 0.093 + 0.13 * toe + 0.024 * Math.max(0, -front);
    const top = 0.315 + 0.11 * hinge + 0.028 * toe;
    return ankle(x, z, bottom + (top - bottom) * t, angle, r);
  }
  sweep(
    art,
    'brace flexible boot',
    mat.rubber,
    28,
    [
      [0.94, 0],
      [1.07, 0],
      [1.09, 0.047],
      [1.09, 0.955],
      [1.06, 1],
      [0.93, 1],
    ],
    guard,
  );
  const plates = precision ? [-0.75, 0.75, 2.23, tau - 2.23, tau - 0.75] : [0, tau];
  for (let i = 1; i < plates.length; i++) {
    const steps = precision ? 10 : 28;
    const first = plates[i - 1],
      last = plates[i];
    // Fold the ends of each machined plate into the flexible liner.
    const plated = (r, t, a, j) => {
      const k = Math.min(j, steps - j);
      if (!precision || k >= 3) return guard(r, t, a);
      const turn = (last - first) * [0.012, 0.03, 0.068][k];
      const angle = j === k ? first + turn : last - turn;
      return guard(r - (k === 0 ? 0.089 : k === 1 ? 0.026 : 0), t, angle);
    };
    sweep(
      art,
      'brace silver greave',
      mat.metal,
      steps,
      [
        [1.07, 0.068],
        [1.13, 0.078],
        [1.151, 0.14],
        [1.151, 0.75],
        [1.13, 0.9],
        [1.074, 0.925],
      ],
      plated,
      first,
      last,
    );
  }
  if (natural) {
    sweep(
      art,
      'brace rolled edge',
      mat.chrome,
      28,
      [
        [1.14, 0.71],
        [1.167, 0.753],
        [1.161, 0.875],
        [1.115, 0.922],
      ],
      guard,
    );
    sweep(
      art,
      'brace tooling line',
      mat.dark,
      28,
      [
        [1.158, 0.665],
        [1.158, 0.714],
      ],
      guard,
    );
  }
  // Inset status window, following both the taper and the heel curvature.
  const inset = (r, t, a, j) => {
    const k = Math.min(j, 8 - j),
      taper = k === 0 ? 0.34 : k === 1 ? 0.72 : 1;
    return guard(r - (k === 0 ? 0.036 : 0), 0.34 + (t - 0.34) * taper, a);
  };
  sweep(
    art,
    'brace lamp socket',
    mat.screen,
    8,
    [
      [1.129, 0.24],
      [1.162, 0.252],
      [1.162, 0.428],
      [1.129, 0.44],
    ],
    inset,
    side * 1.7 - 0.41,
    side * 1.7 + 0.41,
  );
  sweep(
    art,
    'brace heel light',
    mat.light,
    8,
    [
      [1.148, 0.276],
      [1.172, 0.29],
      [1.172, 0.39],
      [1.148, 0.404],
    ],
    inset,
    side * 1.7 - 0.35,
    side * 1.7 + 0.35,
  );
}

function addHydraulicBrace(art, x, z, index, { set }) {
  const { mat } = art;
  const side = Math.sign(x),
    precision = set === 'C',
    natural = set === 'B';
  greave(art, x, z, set);
  const joint = ankle(x, z, 0.376, side * 1.22, 1.115);
  const anchor = [x + side * 0.194, 0.675, z + 0.121];
  const axis = new V(...anchor).sub(new V(...joint));
  const length = axis.length();
  const shoulder = fixture(art, 'brace shoulder', anchor, [side * 0.85, 0.19, 0.48]);
  shoulder.turn('socket', mat.dark, 16, [
    [0, -0.094],
    [0.094, -0.094],
    [0.107, -0.071],
    [0.107, 0.006],
    [0.089, 0.03],
    [0, 0.03],
  ]);
  shoulder.turn('mount', mat.metal, 16, [
    [0.089, 0.019],
    [0.086, 0.036],
    [0.069, 0.045],
    [0, 0.045],
  ]);
  const piston = fixture(art, 'brace piston', joint, axis.toArray());
  piston.turn('shaft', mat.chrome, 12, [
    [0.041, 0.045],
    [0.041, 0.212],
  ]);
  piston.turn('barrel', mat.metal, precision ? 8 : 14, [
    [0.053, 0.199],
    [0.063, 0.205],
    [0.068, length - 0.014],
    [0.061, length + 0.012],
  ]);
  piston.turn('seal', mat.dark, 14, [
    [0.039, 0.172],
    [0.056, 0.178],
    [0.068, 0.184],
    [0.068, 0.202],
    [0.058, 0.208],
  ]);
  if (natural || precision) {
    piston.turn('collar', natural ? mat.brass : mat.chrome, 14, [
      [0.061, 0.207],
      [0.069, 0.21],
      [0.069, 0.226],
      [0.06, 0.229],
    ]);
  }
  const pivot = fixture(art, 'brace pivot', joint, [side * 0.55, 0.11, 0.83]);
  const n = precision ? 10 : 22;
  pivot.turn('boot', mat.dark, n, [
    [0, -0.081],
    [0.063, -0.081],
    [0.105, -0.057],
    [0.122, -0.032],
    [0.121, 0.032],
    [0.108, 0.055],
    [0.094, 0.055],
  ]);
  pivot.turn('bezel', mat.metal, n, [
    [0.115, 0.04],
    [0.113, 0.063],
    [0.099, 0.078],
    [0.079, 0.078],
    [0.073, 0.065],
  ]);
  pivot.turn('gasket', mat.screen, 20, [
    [0.082, 0.069],
    [0.075, 0.077],
    [0.056, 0.076],
  ]);
  pivot.turn('lens', mat.light, 20, [
    [0.065, 0.073],
    [0.061, 0.084],
    [0.043, 0.092],
    [0, 0.096],
  ]);
}

function compass(art, set) {
  const { mat } = art;
  const { turn, point, round } = fixture(art, 'compass', [-0.78, 0.815, 1.1], [-0.69, 0.125, 0.71]);
  const n = set === 'C' ? 8 : 32;
  turn('mount', mat.dark, n, [
    [0, -0.15],
    [0.103, -0.15],
    [0.13, -0.036],
    [0.135, 0.018],
    [0.123, 0.044],
    [0.104, 0.045],
  ]);
  turn('rim', set === 'B' ? mat.brass : set === 'C' ? mat.chrome : mat.metal, n, [
    [0.127, 0.031],
    [0.123, 0.052],
    [0.113, 0.059],
    [0.099, 0.059],
    [0.093, 0.047],
  ]);
  turn('dial', mat.screen, 32, [
    [0.1, 0.047],
    [0.092, 0.05],
    [0, 0.05],
  ]);
  turn('luminous ring', mat.underlight, 32, [
    [0.093, 0.049],
    [0.092, 0.054],
    [0.085, 0.054],
    [0.084, 0.049],
  ]);
  if (set !== 'A') {
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8,
        w = i % 2 ? 0.031 : 0.053;
      turn(
        'index',
        mat.dark,
        2,
        [
          [0.112, 0.06],
          [0.101, 0.06],
        ],
        round,
        a - w,
        a + w,
      );
    }
  }
  // The SVG's four-point star has a raised central ridge. Each kite has
  // two distinct faces so its facets pick up the light as the model turns.
  for (const direction of [-1, 1]) {
    const vertices = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4;
      const center = point(0, 0, 0.074);
      const tip = round(i % 2 ? 0.079 : 0.066, 0.051, a);
      const valley = round(0.024, 0.051, a + (direction * tau) / 8);
      vertices.push(...center, ...(direction === 1 ? tip : valley), ...(direction === 1 ? valley : tip));
    }
    art.mesh('compass rose', surface(vertices, null), direction === 1 ? mat.map : mat.light);
  }
}

function addEquipment(art, index, { set }) {
  if (index >= 3) headset(art, index, set);
  if (index === 2 || index === 3) terminal(art, index, set);
  if (index === 5) compass(art, set);
}

module.exports = { addEquipment, addHydraulicBrace };
