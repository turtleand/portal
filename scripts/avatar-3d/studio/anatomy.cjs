const { V, Color, mix, smooth, falloff, signPow, tau, profile, grid, spot, sq } = require('./forms.cjs');

// Sections run from the sole to the shoulder. Attach the upper sleeve inside
// the shell and let the outer toe carry a little more of the weight.
const limb = [
  [0, 0.17, 0.213, 0.114, 0.027],
  [0.012, 0.239, 0.265, 0.114, 0.027],
  [0.055, 0.274, 0.315, 0.112, 0.026],
  [0.155, 0.28, 0.316, 0.1, 0.025],
  [0.206, 0.274, 0.305, 0.092, 0.021],
  [0.25, 0.262, 0.28, 0.079, 0.016],
  [0.318, 0.257, 0.278, 0.065, 0.009],
  [0.429, 0.243, 0.255, 0.042, -0.01],
  [0.54, 0.235, 0.243, 0.02, -0.035],
  [0.679, 0.22, 0.224, -0.007, -0.056],
  [0.753, 0.185, 0.196, -0.016, -0.073],
  [0.821, 0.127, 0.167, -0.036, -0.085],
  [0.889, 0.004, 0.005, -0.051, -0.102],
];

function leg({ mesh, mat }, look, x, z) {
  const side = Math.sign(x);
  const { index, set } = look;
  const front = z > 0,
    bare = index < 4,
    wild = set === 'B';
  const power = set === 'C' ? 0.884 : set === 'A' ? 0.947 : 1;
  const outward = side * (front ? 0.155 : 0.255);
  const splay = front ? 0.507 : 0.49;
  function point(theta, y) {
    const [w, d, f, b] = profile(limb, y);
    const toe =
      falloff((y - 0.092) / 0.089) *
      (0.5 + 0.5 * Math.cos((theta * tau) / splay)) *
      smooth(1.02, 0.58, Math.abs(theta));
    const sculpt = bare ? 0.012 * falloff((y - 0.24) / 0.05) - 0.006 * falloff((y - 0.295) / 0.023) : 0;
    const muscle = bare ? 0.019 * falloff((theta * side - 1.4) / 0.59, (y - 0.55) / 0.186) : 0;
    const radius = sculpt + muscle + 0.022 * toe;
    const a = theta + outward;
    return new V(
      x + side * b + (w + radius) * signPow(Math.sin(a), power),
      y,
      z + f + (d + radius) * signPow(Math.cos(a), power),
    );
  }
  const sections = [
    0, 0.012, 0.038, 0.075, 0.117, 0.157, 0.19, 0.225, 0.252, 0.291, 0.331, 0.386, 0.439, 0.491, 0.543, 0.61,
    0.681, 0.742, 0.788, 0.828, 0.864, 0.889,
  ];
  const leg = grid(
    28,
    sections.length - 1,
    (u, v, i, j) => {
      const a = (u - 0.5) * tau,
        y = sections[j];
      const c = look.skin.clone().lerp(look.muzzle, 0.24 * smooth(0.35, 0.05, y));
      const creases = 0.18 * falloff((y - 0.294) / 0.021) + 0.09 * falloff((y - 0.197) / 0.009);
      const underside = 0.3 * smooth(0.09, 0, y) + 0.26 * smooth(0.526, 0.84, y);
      c.multiplyScalar(1 - underside - creases);
      return { p: point(a, y), tex: [u, 0.997 - y / 0.91], c };
    },
    { wrap: true },
  );
  mesh(front ? 'Weight-bearing foreleg' : 'Tapered hindleg', leg, mat.skin);
  mesh(
    'Sole',
    spot(28, 1, (a, b, r) => {
      const p = point(Math.atan2(a, b), 0);
      return {
        p: new V(x + side * 0.027, 0, z + 0.114).lerp(p, r),
        c: look.skin.clone().multiplyScalar(0.43),
      };
    }),
    mat.belly,
  );

  for (let i = -1; i <= 1; i++) {
    const size = (i === 0 ? 1 : 0.884) * (index >= 4 ? 0.96 : 1);
    const angle = i * splay + 0.014 * (i + side);
    const nail = spot(20, 5, (a, b, r) => {
      const y = 0.003 + (0.162 * size * (Math.max(-0.646, b) + 0.646)) / 1.646;
      const t = angle + signPow(a, 0.92) * 0.249 * (1 - 0.127 * b);
      const p = point(t, y);
      const lift = 0.003 + 0.041 * (1 - r * r) ** 0.65;
      p.x += Math.sin(t + outward) * lift;
      p.z += Math.cos(t + outward) * lift;
      const c = look.nail.clone();
      const shade = 1 - 0.57 * r ** 7 - 0.21 * smooth(0.02, 0.004, y) + 0.14 * falloff((b - 0.39) / 0.32);
      c.multiplyScalar(shade * (1 + (wild ? 0.058 : 0.03) * Math.cos(a * 16)));
      return { p, c };
    });
    mesh('Honed keratin nail', nail, mat.nails);
  }
  if (!bare || !wild) return;
  // Broad, overlapping shin scales break up the silhouette only on Wildwood.
  for (let i = 0; i < 3; i++) {
    const scute = spot(14, 3, (a, b, r) => {
      const t = side * 0.076 + a * (0.375 - i * 0.053),
        y = 0.287 + i * 0.073 + b * 0.042;
      const p = point(t, y);
      p.z += 0.009 * (1 - r ** 4) + 0.003;
      const c = look.skin
        .clone()
        .lerp(look.muzzle, 0.23)
        .multiplyScalar(0.83 + 0.24 * (1 - r));
      return { p, c };
    });
    mesh('Forefoot scale', scute, mat.belly);
  }
}

function throat({ mesh, mat }, look) {
  const neck = [
    [0.483, 0.185, 0.195, 0.792],
    [0.607, 0.298, 0.273, 0.971],
    [0.747, 0.335, 0.321, 1.089],
    [0.895, 0.352, 0.356, 1.167],
    [1.013, 0.374, 0.359, 1.255],
    [1.132, 0.397, 0.371, 1.323],
    [1.244, 0.414, 0.378, 1.36],
    [1.351, 0.34, 0.317, 1.383],
  ];
  const g = grid(
    36,
    23,
    (u, v) => {
      const t = (u - 0.5) * tau,
        y = 0.49 + 0.85 * v;
      const [w, d, z] = profile(neck, y);
      const fold = falloff((y - 0.79 + 0.023 * Math.cos(t)) / 0.023);
      const tuck = falloff((y - 0.847 + 0.022 * Math.cos(t)) / 0.028);
      const r = 0.006 * tuck - 0.009 * fold;
      const c = look.skin.clone().lerp(look.muzzle, smooth(1.57, 0.75, Math.abs(t)) * 0.96);
      c.multiplyScalar(1 - 0.11 * fold - 0.11 * smooth(0.941, 1.137, y));
      return { p: new V((w + r) * Math.sin(t), y, z + (d + r) * Math.cos(t)), c, tex: [u, 1 - v] };
    },
    { wrap: true },
  );
  mesh('Throat and neck folds', g, mat.throat);
}

function plastron({ mesh, mat }, look) {
  const z0 = -0.016;
  const point = (a, b, k = 0) => {
    const band = Math.cos(b),
      front = Math.cos(a);
    const lip = -0.1 * Math.max(0, front) ** 6;
    return new V(
      (1 + k) * 0.973 * band * Math.sin(a),
      0.809 - 0.548 * (1 + k) * Math.sin(b) + lip * band ** 4,
      z0 + band * (1 + k) * Math.cos(a) * (1.29 + 0.187 * front),
    );
  };
  const core = grid(
    32,
    8,
    (u, v) => ({
      p: point((u - 0.5) * tau, (1 - v) * Math.PI * 0.5, -0.017),
      c: look.belly.clone().multiplyScalar(0.42),
    }),
    { wrap: true },
  );
  mesh('Plastron seams', core, mat.belly);
  const throatEdge = [
    [0, 0.061, 0.022],
    [0.22, 0.018, 0.045],
    [0.4, -0.014, 0.038],
    [0.57, -0.026, 0.009],
    [0.78, -0.012, -0.06],
    [1, 0.025, -0.154],
  ];
  mesh(
    'Rolled throat edge',
    grid(42, 6, (u, v) => {
      const [b, k] = profile(throatEdge, v);
      const p = point((u - 0.5) * 1.95, b, k);
      return {
        p,
        c: look.belly
          .clone()
          .lerp(look.nail, 0.38)
          .multiplyScalar(0.49 + 0.71 * Math.sin(v * Math.PI)),
      };
    }),
    mat.belly,
  );
  const count = 12;
  for (let i = 0; i < count; i++) {
    const g = grid(7, 10, (u, v) => {
      const ang = tau * ((i + 0.983 * u + 0.0085) / count - 0.5);
      const b = (1 - v) * Math.PI * 0.5;
      const a = ang + 0.044 * Math.sin(ang * 2) * Math.sin(b);
      const edge = (2 * u - 1) ** 8;
      const lift = 0.011 + 0.015 * Math.sin(Math.PI * u) - 0.019 * edge + 0.015 * smooth(0.826, 1, v);
      const c = look.belly.clone().lerp(look.nail, 0.14 * v + 0.26 * smooth(0.91, 1, v));
      c.multiplyScalar(0.69 + 0.31 * v - 0.22 * edge);
      return { p: point(a, b, lift), c };
    });
    mesh('Underside plate', g, mat.belly);
  }
}

function tail({ mesh, mat }, look) {
  // A swept, flattened tip peeks past the leg in the three-quarter view.
  // The underside has a paler keel continuous with the belly.
  const g = grid(
    16,
    13,
    (u, t) => {
      const a = (u - 0.5) * tau,
        r = 0.173 * (1 - t) ** 0.556 + 0.002;
      const turn = Math.atan(0.963 * Math.sqrt(t));
      const p = new V(
        -0.1 - 0.579 * t ** 1.51 + r * Math.sin(a) * Math.cos(turn),
        0.494 - 0.153 * t - 0.094 * Math.sin(t * Math.PI) + 0.851 * r * Math.cos(a) + 0.054 * t ** 10,
        -1.02 - 0.909 * t - r * Math.sin(a) * Math.sin(turn),
      );
      const underside = smooth(0.06, -0.42, Math.cos(a));
      const c = look.skin.clone().lerp(look.muzzle, 0.07 + 0.34 * underside);
      c.multiplyScalar(0.89 - 0.16 * falloff((Math.cos(a) + 0.126) / 0.144));
      return { p, c, tex: [u, 0.244 - 0.184 * t] };
    },
    { wrap: true },
  );
  mesh('Tail tip', g, mat.skin);
}

module.exports = { leg, throat, plastron, tail };
