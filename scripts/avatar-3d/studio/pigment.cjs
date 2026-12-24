// Author the character's paint and tangent-space relief offline. All maps go
// into the GLB. No texture requests or custom materials are needed to view it.
// Keep the palette quantizer used for the approved emissive textures.
const sharp = require('sharp-avatar');
const { clamp, smooth, mix, sq, falloff, hash, noise, tau } = require('./forms.cjs');

function canvas(w, h, relief = false) {
  const bytes = Buffer.alloc(3 * w * h);
  const heights = relief ? new Float32Array(w * h) : null;
  function put(x, y, r, g, b, z = 0) {
    const i = x + w * y;
    bytes[i * 3] = Math.round(clamp(r, 0, 255));
    bytes[i * 3 + 1] = Math.round(clamp(g, 0, 255));
    bytes[i * 3 + 2] = Math.round(clamp(b, 0, 255));
    if (heights) heights[i] = z;
  }
  function each(sample) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sample((x + 0.5) / w, (y + 0.5) / h, x, y);
  }
  function normal(amount) {
    const result = canvas(w, h);
    const sample = (x, y) => heights[((y + h) % h) * w + ((x + w) % w)];
    result.each((u, v, x, y) => {
      const a = amount * (sample(x - 1, y) - sample(x + 1, y));
      const b = amount * (sample(x, y - 1) - sample(x, y + 1));
      const inv = 127.5 / Math.hypot(1, a, b);
      result.put(x, y, 127.5 + inv * a, 127.5 + inv * b, 127.5 + inv);
    });
    return result;
  }
  async function encode(name, quality = 88, normals = false) {
    const image = sharp(bytes, { raw: { width: w, height: h, channels: 3 } });
    const data = quality
      ? await image
          .jpeg({ quality, mozjpeg: true, chromaSubsampling: normals ? '4:4:4' : '4:2:0' })
          .toBuffer()
      : await image.png({ palette: true, colours: 128 }).toBuffer();
    return { name, blob: new Blob([data], { type: quality ? 'image/jpeg' : 'image/png' }) };
  }
  return { w, h, each, put, encode, normal, bytes };
}

// Rounded, irregular scale cells, periodic around the body. The distance
// between the two closest sites gives a clean edge at every junction.
function scales(u, v, n, m) {
  const x = u * n + 0.11 * Math.sin(v * 33 + u * tau * 3),
    y = v * m + 0.1 * Math.sin(7 * tau * u);
  const i = Math.floor(x),
    j = Math.floor(y);
  let first = 10,
    second = 10,
    shade = 0;
  for (let yy = j - 1; yy <= j + 1; yy++)
    for (let xx = i - 1; xx <= i + 1; xx++) {
      const s = (xx + n) % n;
      const d = sq(x - xx - 0.18 - 0.64 * hash(s, yy)) + sq(y - yy - 0.15 - 0.7 * hash(s, yy + 134));
      if (d < first) {
        second = first;
        first = d;
        shade = hash(s, yy + 345) - 0.5;
      } else if (d < second) second = d;
    }
  const gap = Math.sqrt(second) - Math.sqrt(first);
  const center = smooth(0.015, 0.34, gap);
  return { edge: 1 - center, dome: center * (1 - 0.67 * first), shade };
}

function skinMaps(art, look) {
  const { mat, texture } = art;
  const { set, index } = look;
  const warm = index === 0;
  const life = set === 'B',
    crystal = set === 'C';
  const face = canvas(672, 224, true),
    limb = canvas(304, 168, true);
  const scalesPerTurn = life ? 71 : crystal ? 47 : 55;
  for (const [img, head] of [
    [face, true],
    [limb, false],
  ]) {
    img.each((u, v, x, y) => {
      const theta = Math.abs((u - 0.5) * tau),
        h = 2.08 - v * 1.12;
      const n = head ? scalesPerTurn : life ? 23 : 20;
      const m = head ? n * 0.308 : n * 0.56;
      const { edge, dome, shade } = scales(u, v, n, m);
      const strength =
        (head
          ? (1 - 0.79 * falloff(theta / 0.79, (h - 1.34) / 0.29)) *
            smooth(1.989, 1.905, h) *
            smooth(1.012, 1.104, h)
          : 1) * (life ? 1 : crystal ? 0.63 : 0.48);
      const pigment = noise(u * n * 0.65, v * m * 0.73) * 14 + noise(u * n * 0.19, v * m * 0.2) * 17;
      const freckles = hash(x, y) - 0.5;
      let value = 245 + strength * (shade * 28 - edge * 13 + dome * 5 + freckles * 6 + pigment);
      let r = value,
        g = value,
        b = value - 3;
      let lift = (0.51 * dome + 0.16 * shade + freckles * 0.083) * strength;
      const spots = head
        ? warm
          ? [
              [1.188, 1.475, 0.093, 0.048],
              [1.128, 1.361, 0.076, 0.041],
            ]
          : [
              [1.204, 1.48, 0.09, 0.059],
              [1.164, 1.355, 0.073, 0.048],
            ]
        : index < 4
          ? [
              [0.723, 0.49, 0.164, 0.074],
              [1.106, 0.545, 0.158, 0.077],
              [0.84, 0.664, 0.143, 0.064],
            ]
          : [];
      if (index === 1 && !head) spots.push([1.272, 0.73, 0.117, 0.059]);
      const tilt = head ? 0.34 : -0.12;
      for (const [a, t, w, d] of spots) {
        const dy = ((head ? h : v) - t) / d;
        const distance = Math.hypot((theta - a) / w - tilt * dy, dy);
        const mask = smooth(1.064, 0.944, distance) * (life ? 0.83 : 0.9);
        r *= 1 - 0.53 * mask;
        g *= 1 - 0.56 * mask;
        b *= 1 - 0.5 * mask;
        lift += mask * 0.099;
      }
      if (head || life) {
        // A few asymmetrical pinpricks of lighter pigment collect at the cheek.
        for (const [a, t, s] of head
          ? [
              [0.96, 1.422, 0.012],
              [0.91, 1.455, 0.009],
              [1.01, 1.458, 0.007],
            ]
          : [
              [0.49, 0.54, 0.012],
              [0.57, 0.6, 0.016],
              [1.31, 0.49, 0.01],
            ]) {
          const d = Math.hypot((theta - a) * 0.56, (head ? h : v) - t);
          const f = smooth(s * 1.18, s * 0.6, d) * (life ? 0.99 : 0.43);
          r += f * 21;
          g -= f * 21;
          b -= f * 55;
        }
      }
      img.put(x, y, r, g, b, lift);
    });
    const material = head ? mat.face : mat.skin;
    const part = head ? 'cheek' : 'limb';
    texture(material, 'baseColorTexture', img.encode(part + ' pigment', life ? 83 : 79));
    texture(
      material,
      'normalTexture',
      img.normal(0.955).encode(part + ' scales', life ? 81 : 76, true),
      look.skinRelief * (head ? 0.76 : 1.1),
    );
  }
  const neck = canvas(288, 128, true);
  neck.each((u, v, x, y) => {
    const { dome, shade } = scales(u, v, 35, 14);
    const fold = Math.sin(39 * v + 0.56 * Math.sin(21 * u));
    neck.put(x, y, 0, 0, 0, 0.285 * dome + 0.104 * shade + 0.33 * fold);
  });
  texture(
    mat.throat,
    'normalTexture',
    neck.normal(1).encode('soft throat folds', 74, true),
    look.skinRelief * 0.75,
  );
}

// The iris is part of a curved cornea. A dark limbus, a warm lower caustic,
// radial fibers and two small softbox reflections stay legible at phone size.
function paintEyes({ texture, mat }, look) {
  const { index, set } = look;
  const img = canvas(320, 256);
  const amber = index === 0,
    organic = set === 'B';
  const tint = amber
    ? [169, 86, 18]
    : index === 1
      ? [103, 119, 28]
      : set === 'C'
        ? [33, 132, 100]
        : organic
          ? [68, 120, 56]
          : [49, 119, 65];
  const pupil = set === 'A' ? 0.738 : organic ? 0.673 : 0.702;
  img.each((u, v, i, j) => {
    const x = (u - 0.5) * 3.18,
      y = (0.5 - v) * 2.545,
      d = Math.hypot(x, y),
      angle = Math.atan2(y, x);
    const rim = smooth(0.74, 1.56, d),
      upward = smooth(-0.62, 1.05, y);
    const shadow = 1 - 0.39 * upward - 0.14 * rim;
    const sclera = [(amber ? 255 : 242) * shadow, (amber ? 238 : 237) * shadow, (amber ? 196 : 194) * shadow];
    const fiber =
      0.3 * Math.sin(149 * angle + 0.97 * Math.cos(21 * d)) +
      0.42 * Math.sin(67 * angle + 1.1 * Math.sin(13 * d)) +
      0.48 * noise(angle * 22, 12 * d) +
      0.21 * Math.sin(327 * angle + 3 * d);
    const ring = falloff((d - 0.824) / 0.093);
    const lit = (0.28 + 0.74 * smooth(0.52, -0.91, y) + 0.13 * Math.sin(-angle * 2)) * (0.676 + 0.406 * ring);
    const iris = tint.map((c, k) => c * lit * (1 + fiber * (organic ? 0.49 : 0.33)) + [24, 18, 11][k]);
    const inner = smooth(pupil + 0.007, pupil - 0.013, d);
    const limbus = smooth(0.878, 0.975, d);
    const reflection = falloff((x - 0.02) / 0.84, (y - 0.4) / 0.27);
    const gloss = falloff((y - 0.185 - 0.1 * x) / 0.25, (x - 0.07) / 0.59);
    const glint = smooth(0.165, 0.104, Math.hypot(x + 0.339, (y - 0.365) * 1.03));
    const pinpoint = smooth(0.077, 0.049, Math.hypot(x + 0.076, y - 0.538));
    const lower = falloff((x - 0.34) / 0.314, (y + 0.71) / 0.091);
    const channels = iris.map((base, k) => {
      let chan = mix(base, [20, 22, 16][k], limbus);
      chan = mix(chan, [10, 10, 8][k], inner);
      chan += (reflection * 0.73 + gloss * 0.21) * [23, 28, 36][k] + lower * [61, 65, 44][k];
      chan = mix(chan, sclera[k], smooth(0.98, 1.014, d));
      return mix(chan, [255, 255, 245][k], glint + pinpoint * 0.85);
    });
    img.put(i, j, ...channels);
  });
  texture(mat.eyes, 'baseColorTexture', img.encode('iris and softbox', 95));
}

module.exports = { canvas, skinMaps, paintEyes };
