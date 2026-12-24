const {
  THREE,
  V,
  Color,
  mix,
  smooth,
  clamp,
  sq,
  falloff,
  profile,
  grid,
  surface,
  tau,
  noise,
} = require('./forms.cjs');
const { paintScutes } = require('./scute-paint.cjs');

const lerp2 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const disk = (a, r = 1) => [Math.sin(a) * r, Math.cos(a) * r];
const mirror = ([x, z]) => [-x, z];
const average = (points) =>
  points.reduce(([x, y], p) => [x + p[0] / points.length, y + p[1] / points.length], [0, 0]);

// Five vertebral scutes interlock with four pairs of costals. Sharing each
// control point makes the dark seams coherent over the entire hemisphere.
function pattern(look) {
  const { set } = look;
  const arc =
    set === 'A'
      ? [0.25, 0.858, 1.899, 2.433, 2.86]
      : set === 'B'
        ? [0.258, 0.928, 1.792, 2.47, 2.908]
        : [0.236, 0.898, 1.857, 2.49, 2.884];
  const bridge = [
    [0.224, 0.745],
    [0.267, 0.37],
    [0.295, -0.03],
    [0.262, -0.411],
    [0.223, -0.748],
  ];
  const shoulders = [
    [0.362, 0.59],
    [0.435, 0.174],
    [0.428, -0.24],
    [0.354, -0.609],
  ];
  const cells = [];
  const rim = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => disk(mix(a, b, i / n), 1.005));
  function add(outline, type, id, sign) {
    const area = outline.reduce((s, [x, y], i) => {
      const [a, b] = outline[(i + 1) % outline.length];
      return s + x * b - y * a;
    }, 0);
    if (area < 0) outline.reverse();
    const center = average(
      outline.map(([x, z]) => (Math.hypot(x, z) > 0.99 ? [x * 0.84, z * 0.84] : [x, z])),
    );
    const border = [];
    for (let i = 0; i < outline.length; i++) {
      const v = outline[i],
        next = outline[(i + 1) % outline.length],
        prev = outline[(i + outline.length - 1) % outline.length];
      const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const radius = set === 'A' ? 0.044 : set === 'B' ? 0.023 : 0.021;
      const cut = (a, b) => lerp2(a, b, Math.min(0.19, radius / length(a, b)));
      const start = cut(v, prev),
        end = cut(v, next);
      border.push(start, end);
      const segments = Math.ceil(length(v, next) / 0.133);
      for (let j = 1; j < segments; j++) {
        const p = lerp2(v, next, j / segments);
        if (set === 'B') {
          const width = 0.005 * Math.sin(9 * p[0] + 15 * p[1]);
          p[0] += width;
          p[1] += 0.004 * Math.cos(7 * p[0] - 13 * p[1]);
        }
        border.push(p);
      }
    }
    cells.push({ border, center, type, id, sign, number: cells.length });
  }
  for (let i = 0; i < 4; i++) {
    const poly = [bridge[i], shoulders[i], bridge[i + 1], ...rim(arc[i + 1], arc[i], 5)];
    add(poly.slice(), 'costal', i, 1);
    add(poly.map(mirror), 'costal', i, -1);
  }
  for (let i = 0; i < 5; i++) {
    const middle = [bridge[i]];
    if (i > 0) middle.unshift(shoulders[i - 1]);
    if (i < 4) middle.push(shoulders[i]);
    const end = i === 0 ? rim(-arc[0], arc[0], 5) : [];
    add(
      [...middle, ...(i === 4 ? rim(arc[4], tau - arc[4], 5) : []), ...middle.map(mirror).reverse(), ...end],
      'spine',
      i,
      0,
    );
  }
  return { cells, arc };
}

function dome(look) {
  const { shellWidth: w, shellLength: d, shellHeight: h, set } = look;
  const origin = -0.125;
  function sample(x, z, lift = 0) {
    const r = Math.hypot(x, z),
      b = (r * Math.PI) / 2;
    const arc = r > 1e-6 ? Math.sin(b) / r : Math.PI / 2;
    const front = z * arc;
    const side = x * arc;
    const cut = set === 'C' ? 0.059 : set === 'B' ? 0.014 : 0.031;
    const spine = set === 'B' ? 0.055 * falloff(side / 0.19) * sq(Math.sin(b * 2)) : 0;
    const swell = 1 + cut * sq(Math.sin(2 * b));
    const n = new V(side / w, Math.cos(b) / h, front / d).normalize();
    const p = new V(
      w * side * swell * (1 - 0.04 * front),
      0.815 + h * Math.cos(b) * (1 + 0.048 * front) + 0.041 * front + spine,
      origin + d * front * swell,
    );
    return p.addScaledVector(n, lift);
  }
  return { sample, w, d, origin };
}

const profiles = {
  A: [
    [0, 1.19],
    [0.22, 1.17],
    [0.47, 1.118],
    [0.676, 1.024],
    [0.812, 0.925],
    [0.906, 0.737],
    [0.951, 0.34],
    [0.973, -0.19],
  ],
  B: [
    [0, 0.83],
    [0.225, 1],
    [0.44, 1.07],
    [0.66, 1.15],
    [0.805, 1.1],
    [0.906, 0.876],
    [0.957, 0.52],
    [0.98, -0.22],
  ],
  C: [
    [0, 0.99],
    [0.24, 1],
    [0.49, 1],
    [0.725, 1],
    [0.83, 0.985],
    [0.871, 0.622],
    [0.931, 0.632],
    [0.951, 0.466],
    [0.971, -0.13],
  ],
};

function plate(art, look, shape, cell) {
  const { center, border, number } = cell;
  const pos = [],
    tex = [],
    ix = [],
    colors = [];
  const n = border.length,
    steps = profiles[look.set];
  function vertex(x, z, t, h) {
    const ripple = look.set === 'B' ? noise(x * 18, z * 18) * 0.005 : 0;
    const p = shape.sample(x, z, h * look.bevel + ripple);
    pos.push(...p.toArray());
    tex.push(0.5 + x * 0.49, 0.5 - z * 0.49);
    const edge = smooth(0.943, 0.98, t);
    const shade =
      (1 - 0.48 * edge) *
      (1 - 0.047 * Math.sin(number * 3.97)) *
      (1 - 0.32 * smooth(0.82, 1, Math.hypot(x, z)));
    colors.push(shade, shade, shade);
  }
  vertex(...center, 0, steps[0][1]);
  for (const [t, h] of steps.slice(1)) for (const point of border) vertex(...lerp2(center, point, t), t, h);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    ix.push(0, j + 1, i + 1);
    for (let l = 0; l < steps.length - 2; l++) {
      const a = l * n + 1 + i,
        b = l * n + 1 + j;
      ix.push(a, b, a + n, b, b + n, a + n);
    }
  }
  art.mesh('Growth plate ' + number, surface(pos, ix, colors, tex), art.mat.scutes);
  if (look.set === 'C') {
    // A narrow polished step catches a traveling reflection along every
    // bevel. It is attached to the actual plate, including at concave turns.
    const trim = grid(
      n,
      2,
      (u, v, i) => {
        const [x, z] = lerp2(center, border[i % n], 0.879 + 0.042 * v);
        const lift = look.bevel * (0.633 + 0.074 * Math.sin(Math.PI * v));
        return { p: shape.sample(x, z, lift) };
      },
      { wrap: true },
    );
    art.mesh('Champagne bevel', trim, art.mat.brass);
  }
}

function rim(art, look, shape) {
  const { w, d, origin } = shape;
  const { mat, mesh } = art;
  const { set, index } = look,
    precision = set === 'C';
  const count = precision ? 20 : 22;
  const section = [
    [0.006, 0.983, 0.97],
    [0.12, 1.023, 0.921],
    [0.24, 1.05, 0.878],
    [0.45, 1.101, 0.817],
    [0.57, 1.123, 0.786],
    [0.69, 1.122, 0.755],
    [0.82, 1.104, 0.737],
    [0.9, 1.078, 0.726],
    [1, 0.969, 0.719],
  ];
  function sample(a, v, lift = 0) {
    const [r, y] = profile(section, v);
    const front = Math.cos(a);
    const x = w * (r + lift) * Math.sin(a) * (1 - 0.04 * front);
    const z = origin + d * (r + lift) * front;
    return new V(x, y + 0.046 * front + 0.065 * Math.max(0, front) ** 4 + lift * 0.69, z);
  }
  mesh(
    'Rim bed',
    grid(54, 6, (u, v) => ({ p: sample(tau * u, 1 - v, -0.013) }), { wrap: true }),
    mat.shell,
  );
  for (let i = 0; i < count; i++) {
    const angle = (u, v) =>
      (tau * (i + 0.018 + 0.964 * u)) / count + 0.009 * Math.sin((tau * i) / count) * (v - 0.63);
    const project = (u, v) => {
      const a = angle(u, v);
      const edge = (u * 2 - 1) ** 6;
      const lift = 0.007 * Math.sin(v * Math.PI) - edge * 0.01;
      const p = sample(a, v, lift);
      const flare = precision ? 0.002 : set === 'A' ? 0.022 : 0.016;
      p.y -= flare * Math.sin(v * Math.PI) * Math.sin(u * Math.PI);
      return p;
    };
    mesh(
      'Marginal scute',
      grid(6, 8, (u, t, j, k) => {
        const v = section[8 - k][0],
          edge = (2 * u - 1) ** 8;
        const c = look.plate.clone().lerp(look.belly, index === 0 ? 0.31 : 0.041);
        const stripe = (precision ? (k === 3 ? 0.25 : 0) : k === 4 ? 0.145 : 0) * (index === 0 ? 1 : 0.608);
        c.lerp(look.nail, stripe);
        c.multiplyScalar(0.71 + Math.sin(i * 3.41) * 0.112 - 0.4 * edge - 0.23 * Math.cos(v * tau));
        return { p: project(u, v), c };
      }),
      mat.rim,
    );
    if (precision) {
      mesh(
        'Profile edge',
        grid(6, 2, (u, v) => {
          const x = 0.06 + 0.88 * u,
            y = 0.68 - 0.056 * v,
            a = angle(x, y);
          return { p: project(x, y).addScaledVector(new V(Math.sin(a), 0, Math.cos(a)), 0.003) };
        }),
        mat.brass,
      );
    }
    if (index < 3 || i % 3 === 0 || Math.abs(Math.sin(angle(0.5, 0))) < 0.829) continue;
    mesh(
      'Marginal indicator',
      grid(6, 2, (u, v) => {
        const x = 0.2 + 0.6 * u,
          y = 0.422 - 0.072 * v,
          a = angle(x, y);
        const p = project(x, y).addScaledVector(new V(Math.sin(a), 0.85, Math.cos(a)), 0.005);
        return { p };
      }),
      mat.underlight,
    );
  }
}

function bridge(art, look, shape) {
  const { mat, mesh } = art;
  const { w, d, origin } = shape;
  const quantum = look.index === 1;
  for (const side of [-1, 1]) {
    function sample(u, v, k = 0) {
      const a = (u - 0.5) * (1.442 - 0.299 * v) + side * Math.PI * 0.5;
      const r = 1.021 - 0.23 * v ** 1.66 - 0.07 * (2 * u - 1) ** 8 - 0.041 * v ** 13 + k;
      return new V(
        w * r * Math.sin(a),
        0.8 - 0.465 * v + 0.116 * v * sq(2 * u - 1),
        origin + d * r * Math.cos(a),
      );
    }
    mesh(
      'Inlaid bridge',
      grid(24, 12, (u, t) => {
        const variation = 0.86 + 0.12 * Math.cos(u * 5 * Math.PI);
        const glow = quantum ? falloff((t - 0.45) / 0.29) : 0.46 * falloff((t - 0.355) / 0.29);
        const c = new Color(quantum ? '#145232' : '#063f34').lerp(
          new Color(quantum ? '#79e8a2' : '#21a79a'),
          glow,
        );
        c.multiplyScalar(variation * (1 - 0.83 * (2 * u - 1) ** 6 - 0.33 * (2 * t - 1) ** 8));
        return { p: sample(u, 1 - t), c };
      }),
      mat.housing,
    );
    // Roll the return into the plastron. The exposed lower seam needs a
    // physical inner lip at a low camera angle and during a full inhale.
    mesh(
      'Bridge return',
      grid(24, 4, (u, t) => {
        const p = sample(u, 1);
        const k = 1 - 0.58 * (1 - t) ** 1.44;
        p.x *= k;
        p.z = origin + (p.z - origin) * k;
        p.y += 0.056 * (1 - t) ** 2 - 0.039 * Math.sin(t * Math.PI);
        const c = new Color(quantum ? '#1e4528' : '#062f29').multiplyScalar(0.47 + 0.53 * t);
        return { p, c };
      }),
      mat.housing,
    );
    for (const end of [0, 1]) {
      mesh(
        'Inner edge of bridge',
        grid(2, 12, (t, v) => {
          const p = sample(end, 1 - v);
          p.x *= 1 - 0.53 * (end ? t : 1 - t);
          return { p };
        }),
        mat.dark,
      );
    }
    for (const edge of [0.157, 0.864]) {
      mesh(
        'Lower shell keyline',
        grid(24, 2, (u, t) => ({
          p: sample(0.024 + 0.952 * u, edge + 0.034 * (1 - t), 0.007),
        })),
        mat.dark,
      );
    }
    const paths = quantum
      ? [
          [
            [0.06, 0.54],
            [0.94, 0.54],
          ],
          [
            [0.22, 0.23],
            [0.22, 0.73],
          ],
          [
            [0.55, 0.54],
            [0.55, 0.84],
          ],
          [
            [0.76, 0.18],
            [0.76, 0.54],
          ],
        ]
      : [
          [
            [0.16, 0.05],
            [0.16, 0.4],
            [0.28, 0.55],
            [0.28, 0.857],
            [0.46, 0.857],
          ],
          [
            [0.45, 0.1],
            [0.45, 0.41],
            [0.56, 0.502],
            [0.56, 0.796],
          ],
          [
            [0.724, 0.23],
            [0.724, 0.582],
            [0.851, 0.821],
          ],
        ];
    for (const line of paths) {
      for (let i = 1; i < line.length; i++) {
        const [x, y] = line[i - 1],
          [a, b] = line[i];
        const angle = Math.atan2((b - y) * 0.5, (a - x) * 1.69);
        mesh(
          'Subshell inlay',
          grid(7, 1, (u, v) => {
            const h = (v - 0.5) * (quantum ? 0.029 : 0.034);
            const k = mix(-0.022, 1.022, u);
            return {
              p: sample(
                mix(x, a, k) + (h * Math.sin(angle)) / 1.69,
                mix(y, b, k) - (h * Math.cos(angle)) / 0.5,
                0.007,
              ),
            };
          }),
          mat.underlight,
        );
      }
    }
  }
}

function carapace(art, look) {
  const shape = dome(look);
  const atlas = pattern(look);
  const { mat, mesh } = art;
  mesh(
    'Core',
    grid(46, 14, (u, v) => ({ p: shape.sample(...disk(tau * u, 1 - v), -0.008) }), { wrap: true }),
    mat.shell,
  );
  mesh(
    'Undercut',
    new THREE.SphereGeometry(1, 30, 6, 0, tau, Math.PI * 0.5, Math.PI * 0.5),
    mat.shell,
    [0, 0.827, shape.origin],
    [shape.w * 1.035, 0.216, shape.d * 1.034],
  );
  paintScutes(art, look, atlas);
  for (const cell of atlas.cells) plate(art, look, shape, cell);
  rim(art, look, shape);
  if (look.index) bridge(art, look, shape);
}

module.exports = { carapace, pattern };
