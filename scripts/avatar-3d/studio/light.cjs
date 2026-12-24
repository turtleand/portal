const fs = require('node:fs');
const path = require('node:path');
const { tau, smooth } = require('./forms.cjs');

// Procedural light stage. Rectangular keys give the eyes and machined edges
// legible reflections. Keep a dark horizon and a narrow cool separation light.
const cards = [
  // azimuth, elevation, half width, half height, RGB radiance, feather
  [-0.11, 0.825, 0.462, 0.39, [5.29, 4.82, 3.976], 0.38],
  [-1.56, 0.287, 0.42, 0.561, [0.626, 0.895, 1.172], 0.64],
  [-2.45, 0.527, 0.172, 0.537, [4.66, 8.72, 11.58], 0.23],
  [1.513, 0.414, 0.165, 0.464, [9.66, 8.33, 5.81], 0.29],
  [2.754, 0.96, 0.592, 0.129, [4.8, 6.89, 8.94], 0.26],
  [-0.797, 0.219, 0.265, 0.091, [0.89, 1.03, 1.13], 0.166],
  [-1.984, -0.192, 0.669, 0.023, [2, 3.6, 3.7], 0.23],
  [0.631, -0.268, 0.488, 0.083, [1.846, 1.483, 0.867], 0.46],
  [-0.466, -0.737, 0.552, 0.447, [0.395, 0.265, 0.164], 0.688],
];

function sample(az, el) {
  const sky = smooth(-0.9, 1.22, el);
  const color = [0.052 + 0.129 * sky, 0.049 + 0.152 * sky, 0.055 + 0.203 * sky];
  for (const [a, h, w, d, intensity, feather] of cards) {
    const width = Math.abs(Math.atan2(Math.sin(az - a), Math.cos(az - a)));
    const weight =
      smooth(1 + feather, 1 - feather, width / w) * smooth(1 + feather, 1 - feather, Math.abs(el - h) / d);
    for (let i = 0; i < 3; i++) color[i] += intensity[i] * weight;
  }
  return color;
}

function render() {
  const w = 256,
    h = 128;
  const bytes = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const rgb = sample(((x + 0.5) * tau) / w - tau * 0.75, Math.PI * (0.5 - (y + 0.5) / h));
      const k = 4 * (y * w + x);
      const e = Math.ceil(Math.log2(Math.max(...rgb)));
      for (let i = 0; i < 3; i++) bytes[k + i] = Math.min(255, Math.round(rgb[i] * 256 * 2 ** -e));
      bytes[k + 3] = 128 + e;
    }
  return Buffer.concat([
    Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ' + h + ' +X ' + w + '\n'),
    bytes,
  ]);
}

function environment(folder) {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'warm.hdr'), render());
}
if (require.main === module) environment(path.resolve(__dirname, '../../../misc/turtleand-studio'));
module.exports = { environment };
