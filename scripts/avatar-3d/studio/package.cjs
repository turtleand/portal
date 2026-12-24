// Package the reviewer as a portable file. No server, cookies, analytics,
// browser storage or network access are required to evaluate the models.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const esbuild = require('esbuild');
const { output } = require('./export.cjs');
const { sets } = require('./looks.cjs');
const manifest = require('../../../src/data/avatarVersions.json');
const workspace = path.resolve(__dirname, '../../..');
const read = (name) => fs.readFileSync(path.join(__dirname, 'review', name), 'utf8');
const b64 = (file) => fs.readFileSync(file).toString('base64');
const svg = (file) => 'data:image/svg+xml;base64,' + b64(file);
function signature() {
  const hash = createHash('sha256').update(read('scene.js'));
  for (const name of ['camera.js', 'character.js', 'lighting.js']) {
    hash.update(fs.readFileSync(path.join(workspace, 'src/components/avatar/studio', name)));
  }
  hash.update(fs.readFileSync(path.join(output, 'warm.hdr')));
  for (const { version } of manifest)
    for (const set of Object.keys(sets)) {
      hash.update(fs.readFileSync(path.join(output, set, 'turtleand-' + version.slice(1) + '.glb')));
    }
  return hash.digest('hex');
}
function assets() {
  const state = path.join(output, 'renders.json');
  const fresh = fs.existsSync(state) && JSON.parse(fs.readFileSync(state)).signature === signature();
  return {
    light: b64(path.join(output, 'warm.hdr')),
    names: Object.fromEntries(Object.entries(sets).map(([key, set]) => [key, set.name])),
    stages: manifest.map(({ version, id, title, titleEs }) => {
      const base = 'turtleand-' + version.slice(1);
      const file = base + '.glb';
      const original = svg(path.join(workspace, 'src/images/avatar/evolution', base + '.svg'));
      const entries = Object.keys(sets).map((set) => {
        const data = b64(path.join(output, set, file));
        const picture = path.join(output, set, base + '.webp');
        const poster = fresh && fs.existsSync(picture) ? 'data:image/webp;base64,' + b64(picture) : undefined;
        return [set, { file, data, poster }];
      });
      return { version, id, title, titleEs, original, sets: Object.fromEntries(entries) };
    }),
  };
}
function markup() {
  const art = assets();
  const script = esbuild.buildSync({
    entryPoints: [path.join(__dirname, 'review/app.js')],
    format: 'iife',
    write: false,
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
  }).outputFiles[0].text;
  const icon = b64(path.join(workspace, 'public/favicon.svg'));
  const license = fs.readFileSync(path.join(workspace, 'node_modules/three/LICENSE'), 'utf8');
  return read('index.html')
    .replaceAll('@@ICON@@', icon)
    .replace('@@STYLE@@', () => read('style.css'))
    .replace('@@ART@@', () => JSON.stringify(art).replaceAll('<', '\\u003c'))
    .replace('@@SCRIPT@@', () => '/* Three.js\n' + license + '\n*/\n' + script);
}
function pack() {
  const html = markup();
  const out = path.join(output, 'Turtleand-3D.html');
  fs.writeFileSync(out + '.tmp', html);
  fs.renameSync(out + '.tmp', out);
  console.log(
    'Turtleand-3D.html · ' +
      manifest.length +
      ' stages · ' +
      Object.keys(sets).length +
      ' directions · ' +
      (fs.statSync(out).size / 1048576).toFixed(1) +
      ' MiB',
  );
}
if (require.main === module) pack();
module.exports = { assets, markup, pack, signature };
