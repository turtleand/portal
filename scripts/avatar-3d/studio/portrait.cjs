const {
  V,
  Color,
  tau,
  mix,
  smooth,
  clamp,
  sq,
  falloff,
  profile,
  grid,
  outward,
  spot,
} = require('./forms.cjs');
const { skinMaps, paintEyes } = require('./pigment.cjs');

// Radius, front and occiput of each cross-section. Close-set sections around
// the mouth and orbital ridge leave room for the dimples and the lower lip.
const skull = [
  [1.009, 0, 1.571, 1.571],
  [1.019, 0.144, 1.729, 1.382],
  [1.06, 0.304, 1.886, 1.189],
  [1.132, 0.447, 2.006, 1.05],
  [1.231, 0.56, 2.081, 0.983],
  [1.342, 0.609, 2.115, 0.946],
  [1.449, 0.618, 2.099, 0.936],
  [1.546, 0.607, 2.018, 0.928],
  [1.635, 0.601, 1.971, 0.942],
  [1.728, 0.591, 1.959, 0.966],
  [1.821, 0.555, 1.93, 1.022],
  [1.894, 0.469, 1.853, 1.117],
  [1.95, 0.332, 1.741, 1.214],
  [1.982, 0.16, 1.603, 1.344],
  [1.991, 0, 1.471, 1.471],
];

function sculpt(look) {
  const { set, index } = look;
  const first = index === 0,
    wild = set === 'B',
    sharp = set === 'C';
  const eye = {
    center: index === 0 ? 0.626 : index === 1 ? 0.665 : sharp ? 0.679 : 0.646,
    y: 1.646,
    w: 0.364 * look.eyeSize,
    upper: (sharp ? 0.09 : wild ? 0.11 : 0.119) * look.eyeSize,
    lower: 0.143 * look.eyeSize,
    slope: look.eyeSlope,
  };
  const corner = first ? 0.922 : 0.973;
  const lip = (theta) => {
    const u = theta / corner;
    const wave = [0.027, 0.021, 0.015, 0.024, 0.026, 0.026][index];
    return (
      (first ? 1.306 : 1.298) +
      (sharp ? 0.093 : wild ? 0.103 : 0.114) * u ** 4 -
      wave * sq(Math.sin(u * Math.PI * 0.93))
    );
  };
  function head(theta, h, socket = true) {
    const a = Math.abs(theta);
    const [width, front, back] = profile(skull, h);
    const cheek = falloff((a - 0.892) / 0.376, (h - 1.354) / 0.128);
    const brow = falloff((a - 0.775) / 0.471, (h - 1.834 - eye.slope * ((a - eye.center) / eye.w)) / 0.132);
    const bridge = falloff(a / 0.373, (h - 1.528) / 0.097);
    const muzzle = smooth(1.535, 1.319, h);
    const v = (h - eye.y - ((a - eye.center) / eye.w) * eye.slope) / 0.166;
    const socketShape = falloff((a - eye.center) / (eye.w * 0.83), v);
    const inset = socket ? 0.042 * socketShape : 0;
    const lower = falloff((a - 0.701) / 0.39, (h - 1.47) / 0.053);
    const lipHeight = h - lip(theta);
    const fold = falloff(lipHeight / 0.018) * smooth(corner + 0.06, corner - 0.045, a);
    const lowerLip = falloff((lipHeight + 0.04) / 0.035) * smooth(0.98, 0.54, a);
    const dimple = falloff((a - corner) / 0.084, (h - lip(corner)) / 0.048);
    const relief =
      ((sharp ? 0.026 : wild ? 0.029 : 0.047) * cheek +
        (sharp ? 0.058 : 0.037) * brow +
        0.037 * bridge -
        inset +
        0.007 * lower -
        0.006 * fold +
        0.009 * lowerLip -
        0.012 * dimple) *
      smooth(0, 0.27, width);
    const plane = sharp ? 0.043 * falloff((h - 1.382) / 0.262) * Math.sin(theta * 2) ** 2 : 0;
    const x =
      (width * look.faceWidth * (1 + muzzle * (look.jaw - 1)) + relief + width * plane) * Math.sin(theta);
    const z = (front + back) * 0.5 + ((front - back) * 0.5 * look.faceDepth + relief) * Math.cos(theta);
    // Fade by physical coordinates at the pole. Angular offsets there
    // produce a pinched crown and disturb the two brow silhouettes.
    const y =
      h +
      (sharp ? 0.081 : first ? 0.049 : 0.065) *
        falloff((Math.abs(x) - 0.367) / 0.205, (h - 1.895) / 0.162) *
        smooth(1.33, 1.73, z) -
      0.018 * falloff(x / 0.23, (h - 1.976) / 0.097);
    return new V(x, 1.5 + (y - 1.5) * (sharp ? 0.927 : wild ? 0.977 : 1.032), z);
  }
  function pigment(theta, h) {
    const a = Math.abs(theta);
    const border =
      1.468 + 0.147 * falloff(a / 0.354) - 0.045 * falloff((a - 0.572) / 0.23) - 0.064 * smooth(0.8, 1.38, a);
    const fade = wild ? 0.046 : first ? 0.018 : 0.025;
    const mask = smooth(border + fade, border - fade, h) * smooth(1.48, 1.08, a);
    const col = look.brow.clone().lerp(look.muzzle, mask);
    const crest = falloff((h - border + 0.015) / 0.019) * smooth(1.09, 0.46, a);
    col.lerp(look.nail, crest * (first ? 0.27 : wild ? 0.11 : 0.17));
    const blush = falloff((a - 0.951) / 0.374, (h - 1.423) / 0.096);
    col.lerp(new Color(first ? '#f5753c' : '#d77c29'), blush * (wild ? 0.19 : sharp ? 0.1 : 0.36));
    const freckle = falloff((a - 1.074) / 0.28, (h - 1.483) / 0.168);
    col.lerp(look.skin, 0.19 * freckle);
    const lid = falloff((a - eye.center) / 0.382, (h - eye.y) / 0.202);
    const shade =
      1 -
      0.21 * lid -
      0.11 * smooth(1.21, 1.024, h) -
      0.36 * falloff((h - lip(theta)) / 0.023) * smooth(corner + 0.056, corner - 0.05, a) -
      0.23 * falloff((a - corner) / 0.054, (h - lip(corner)) / 0.056);
    return col.multiplyScalar(shade);
  }
  const surface = (theta, h, offset = 0) => {
    const p = head(theta, h);
    if (offset) p.addScaledVector(outward(head, theta, h), offset);
    return p;
  };
  function headSide({ y, z, side }) {
    let lo = 0,
      hi = Math.PI;
    for (let i = 0; i < 16; i++) {
      const t = (lo + hi) * 0.5;
      if (head(t, y).z > z) lo = t;
      else hi = t;
    }
    return side * head((lo + hi) * 0.5, y).x;
  }
  return { head, lip, pigment, surface, headSide, eye, corner };
}

function addEyes(art, shape, look, sign) {
  const { eye, pigment, head } = shape;
  const { mat, mesh } = art;
  const { set, index } = look;
  const side = sign < 0 ? 'L' : 'R';
  const arch = (u) => {
    const extent = Math.sqrt(Math.max(0, 1 - u * u));
    const theta = sign * eye.center + u * eye.w;
    const outer = sign * u;
    const line = eye.y + eye.slope * outer;
    // The lifted brow changes sides between the curious Quantum Shell
    // and the listening Network Visitor. The Nomad's eyes narrow together.
    const attitude = [0.005, sign * 0.014, set === 'C' ? -0.016 : -0.021, -sign * 0.011, -0.003, -0.002][
      index
    ];
    const upper = line + (eye.upper + attitude) * extent * (1 + 0.06 * outer);
    const lower = line - eye.lower * extent * (1 - 0.045 * outer);
    const closed = line - 0.069 * extent;
    return { theta, upper, lower, closed, extent };
  };
  const orb = (theta, y, h) =>
    head(theta, y, false).addScaledVector(new V(Math.sin(theta), 0, Math.cos(theta)), h);
  const cornea = (v, extent) => 0.003 + 0.021 * sq(extent) * 4 * v * (1 - v);
  const eyeX = (u) => -Math.cos(Math.PI * u);
  const iris = (index === 0 ? 0.141 : set === 'B' ? 0.14 : 0.148) * look.eyeSize;
  const lens = grid(30, 11, (u, v) => {
    const x = eyeX(u);
    const { theta, upper, lower, extent } = arch(x);
    const y = mix(lower, upper, v);
    const uvX = (x * eye.w * 0.6 + sign * 0.052 + 0.008) / (3.18 * iris);
    const uvY = (y - eye.y - 0.001) / (2.545 * iris);
    return {
      p: orb(theta, y, cornea(v, extent)),
      tex: [0.5 + uvX, 0.5 - uvY],
      c: new Color(1, 1, 1).multiplyScalar(0.98 - 0.45 * v ** 6),
    };
  });
  mesh('Cornea ' + side, lens, mat.eyes);
  // Upper and lower eyelids slide over an intact eye. The intermediate target
  // hugs the front of the cornea, so the lashes do not cut through the pupil.
  const lineColor = new Color(index ? '#241d0b' : '#432313');
  function eyelid(weight) {
    const sections = [1, 0.77, 0.51, 0.29, 0.09, 0, 0, 0, 0, 0.09, 0.29, 0.51, 0.77, 1];
    return grid(30, sections.length - 1, (u, v, col, row) => {
      const top = row >= 7;
      const f = sections[row],
        dir = top ? 1 : -1;
      const x = eyeX(u);
      const { upper, lower, extent, theta, closed } = arch(x);
      const origin = top ? upper : lower;
      const contact = mix(origin, closed - dir * 0.0035 * extent, weight);
      const lash = (top ? (set === 'C' ? 0.021 : 0.0185) : 0.006) * extent;
      const end = origin + dir * (top ? 0.105 : 0.056) * extent;
      const h = mix(contact + (row === 6 || row === 7 ? 0 : dir * lash), end, f);
      const a = theta + x * 0.022 * f;
      const q = clamp((h - lower) / Math.max(0.00001, upper - lower));
      const round = Math.sin(f * Math.PI) * (top ? 0.017 : 0.007) * extent;
      const depth = cornea(q, extent) + (0.009 + round) * (1 - 0.34 * f);
      const p = orb(a, h, depth).lerp(head(a, h), smooth(0.45, 0.986, f));
      if (f === 1) p.addScaledVector(outward(head, a, h), -0.0027);
      // A continuation of the same UV chart folds over the open eye. The
      // outer ring shares the cheek pigment and disappears into the sculpt.
      const color = pigment(a, h);
      color.lerp(look.brow, 0.185 * (1 - f));
      if (row === 5 || row === 6 || row === 7 || row === 8) color.copy(lineColor);
      else color.multiplyScalar(0.849 + f * 0.151);
      const drape = mix(origin, closed, 0.7) + (row === 6 || row === 7 ? 0 : dir * lash);
      const paintedHeight = mix(drape, end, f);
      return { p, c: color, tex: [0.5 + a / tau, (2.08 - paintedHeight) / 1.12] };
    });
  }
  const lids = eyelid(0);
  // Connect the two bands only through the skin outside the corner. A span
  // across the opening would hide the eye as it moves.
  function split(g) {
    const ix = g.index.array,
      width = 31;
    const keep = [];
    for (let i = 0; i < ix.length; i += 3) {
      const lo = Math.floor(Math.min(ix[i], ix[i + 1], ix[i + 2]) / width);
      if (lo !== 6) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    }
    g.setIndex(keep);
    g.computeVertexNormals();
    const { position, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const row = Math.floor(i / width);
      const outer = Math.max(0, (Math.abs(row - 6.5) - 3.5) / 3);
      if (!outer) continue;
      const x = eyeX((i % width) / 30);
      const { theta, lower, upper, extent } = arch(x);
      const n = outward(
        head,
        theta + x * 0.022 * outer,
        row < 7 ? lower - 0.056 * extent : upper + 0.105 * extent,
      );
      const v = new V().fromBufferAttribute(normal, i).lerp(n, Math.sqrt(outer)).normalize();
      normal.setXYZ(i, ...v.toArray());
    }
    return g;
  }
  split(lids);
  const poses = [split(eyelid(0.52)), split(eyelid(1))];
  for (const attr of ['position', 'normal']) {
    lids.morphAttributes[attr] = poses.map((g, i) => {
      const a = g.attributes[attr];
      a.name = i ? 'Closed' : 'Half';
      return a;
    });
  }
  const lid = mesh('EyeRig_' + side, lids, mat.face);
  lid.userData.blink = true;
}

function portrait(art, look) {
  const { mat, mesh } = art;
  const shape = sculpt(look);
  const { head, lip, pigment, surface, corner } = shape;
  skinMaps(art, look);
  paintEyes(art, look);
  const face = grid(
    88,
    47,
    (u, v) => {
      // A slightly denser mesh at the brow and lip than behind the earpiece.
      const a = (u - 0.5) * tau - 0.58 * Math.sin((u - 0.5) * tau);
      const h = 1.5 + (0.491 * Math.sin((v - 0.5) * Math.PI * 0.87)) / Math.sin(0.435 * Math.PI);
      return { p: head(a, h), c: pigment(a, h), tex: [0.5 + a / tau, (2.08 - h) / 1.12] };
    },
    { wrap: true },
  );
  // The top ring converges at a single point. Do not stretch the scale
  // texture into a radial star at the poles.
  const { normal } = face.attributes;
  for (let i = 0; i < 89; i++) {
    normal.setXYZ(i, 0, -1, 0);
    normal.setXYZ(47 * 89 + i, 0, 1, 0);
  }
  mesh('Crown, cheeks and muzzle', face, mat.face);
  for (const side of [-1, 1]) addEyes(art, shape, look, side);
  const smile = grid(70, 4, (u, v) => {
    const x = 2 * u - 1;
    const a = x * corner;
    const w =
      (look.set === 'A' ? 0.0115 : 0.0098) *
      (0.62 + 0.38 * Math.pow(1 - x * x, 0.4) + 0.21 * falloff((Math.abs(x) - 0.833) / 0.156));
    const y = lip(a) + (2 * v - 1) * w;
    return { p: surface(a, y, 0.006 + 0.002 * Math.sin(v * Math.PI)) };
  });
  mesh('Closed smile', smile, mat.mouth);
  for (const side of [-1, 1]) {
    mesh(
      'Dimple',
      spot(16, 2, (x, y, r) => ({
        p: surface(side * corner + x * 0.029, lip(corner) + y * 0.014 + 0.002, 0.0075 - r * 0.001),
      })),
      mat.mouth,
    );
  }
  return shape;
}

module.exports = { portrait, sculpt };
