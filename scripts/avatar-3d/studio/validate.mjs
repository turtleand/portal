import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { validateGlb } from '../../validate-avatar-3d.mjs';
import { manifest, repo } from '../qa/shared.mjs';
import { output } from './export.cjs';
import { sets } from './looks.cjs';
import { firstBlink } from './motion.cjs';

const read = (...parts) => fs.readFile(path.join(output, ...parts));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const models = JSON.parse(await read('inventory.json'));
const letters = Object.keys(sets);
const glbs = new Set();
const poses = new Set();
const filename = (stage) => 'turtleand-' + stage.version.slice(1) + '.glb';

// validateGlb covers references, component types, byte ranges, key order and
// finiteness. Check our particular rig, pose range, loop and surface contracts.
function inspect(bytes, stage) {
  const size = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + size));
  const buffer = bytes.subarray(28 + size);
  const { animations, nodes, meshes, materials, accessors, bufferViews } = json;
  assert.deepEqual(
    animations.map((a) => a.name),
    ['Idle'],
  );
  const expected = new Set([
    'ShellRig.translation',
    'HeadRig.translation',
    'HeadRig.rotation',
    'TailRig.rotation',
    'EyeRig_L.weights',
    'EyeRig_R.weights',
  ]);
  function floats(id) {
    const a = accessors[id],
      view = bufferViews[a.bufferView];
    const width = { VEC3: 3, VEC4: 4, SCALAR: 1 }[a.type];
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count * width }, (_, i) =>
      buffer.readFloatLE(start + Math.floor(i / width) * (view.byteStride ?? width * 4) + 4 * (i % width)),
    );
  }
  const clip = animations[0];
  for (const { target, sampler } of clip.channels) {
    const node = nodes[target.node];
    const key = node.name + '.' + target.path;
    assert(expected.delete(key), 'Unexpected rig channel ' + key);
    const times = floats(clip.samplers[sampler].input);
    const values = floats(clip.samplers[sampler].output);
    assert(times[0] === 0 && times.at(-1) === 8, key + ' must span the eight second loop');
    const width = values.length / times.length;
    for (let i = 0; i < width; i++)
      assert(Math.abs(values[i] - values.at(-width + i)) < 1e-6, key + ' jumps on loop');
    assert(
      values.some((v, i) => Math.abs(v - values[i % width]) > 0.002),
      key + ' does not move',
    );
    if (target.path === 'rotation') {
      for (let i = 0; i < values.length; i += 4)
        assert(Math.abs(Math.hypot(...values.slice(i, i + 4)) - 1) < 1e-6, key + ' rotation');
    }
    if (target.path === 'weights') {
      assert.deepEqual(meshes[node.mesh].extras.targetNames, ['Half', 'Closed']);
      assert.equal(width, 2);
      assert.equal(values[0] + values[1], 0);
      for (let i = 0; i < values.length; i += 2) {
        assert(
          values[i] >= 0 && values[i + 1] >= 0 && values[i] + values[i + 1] <= 1,
          'Invalid eyelid blend',
        );
      }
      const start = times.findLastIndex((time) => time <= (firstBlink[stage] ?? 1.58));
      assert(times[start + 1] < 2.6, 'The opening blink must fit the tour');
      assert.equal(values[start * 2 + 1], 1);
      assert.equal(values[(start + 1) * 2 + 1], 1);
    }
  }
  assert.equal(expected.size, 0, 'Missing rig channels');
  const names = new Set(nodes.map((n) => n.name));
  for (const [name, first] of [
    ['ShellRig_housing', 1],
    ['Body_light', 2],
    ['HeadRig_screen', 3],
    ['Body_chrome', 4],
    ['ShellRig_map', 5],
  ]) {
    assert.equal(names.has(name), stage >= first, name + ' at the wrong stage');
  }
  let vertices = 0,
    triangles = 0;
  for (const node of nodes.filter((node) => node.mesh !== undefined)) {
    for (const p of meshes[node.mesh].primitives) {
      const material = materials[p.material];
      const positions = accessors[p.attributes.POSITION];
      vertices += positions.count;
      triangles += accessors[p.indices].count / 3;
      if (material.normalTexture) assert(p.attributes.TANGENT != null, 'Missing tangent on ' + node.name);
      if (node.name === 'Body_skin') assert.equal(positions.min[1], 0, 'The feet must meet the floor');
      if (node.name === 'ShellRig_scutes')
        assert.equal(Boolean(material.emissiveTexture), stage > 0, 'Incorrect shell light');
    }
  }
  assert(
    triangles < 65000 && meshes.length < 50 && bytes.length < 1.3 * 1048576,
    'Candidate exceeds the art budget',
  );
  // Geometry itself must change between directions, independently of paint.
  const face = nodes.find((n) => n.name === 'HeadRig_face');
  const p = meshes[face.mesh].primitives[0];
  const view = bufferViews[accessors[p.attributes.POSITION].bufferView];
  const hash = digest(buffer.subarray(view.byteOffset, view.byteOffset + view.byteLength));
  poses.add(stage + ':' + hash);
  return { vertices, triangles };
}

assert.equal(letters.length, 3);
assert.equal(models.length, manifest.length * letters.length);
const light = await read('warm.hdr');
const env = new HDRLoader().parse(light.buffer.slice(light.byteOffset, light.byteOffset + light.byteLength));
assert(env.width === 256 && env.height === 128);
for (const letter of letters) {
  const files = (await fs.readdir(path.join(output, letter))).filter((f) => f.endsWith('.glb'));
  assert.deepEqual(files.sort(), manifest.map(filename).sort());
  for (const [i, { id, version }] of manifest.entries()) {
    const file = filename({ version });
    const bytes = await read(letter, file);
    const identity = { id, version, direction: sets[letter].name };
    const stats = validateGlb(bytes, letter + ' ' + file, identity);
    const sha256 = digest(bytes);
    assert(!glbs.has(sha256), 'Duplicate avatar');
    glbs.add(sha256);
    const measured = inspect(bytes, i);
    const entry = models.find((m) => m.set === letter && m.id === id);
    assert.deepEqual(entry, {
      ...identity,
      file,
      set: letter,
      ...stats,
      ...measured,
      bytes: bytes.length,
      gzip: gzipSync(bytes).length,
      sha256,
    });
  }
}
assert.equal(poses.size, models.length, 'Directions must have distinct facial geometry');
if (process.argv.includes('--review')) {
  const markup = (await read('Turtleand-3D.html')).toString();
  const opening = '<script type="application/json" id="assets">';
  const start = markup.indexOf(opening) + opening.length;
  const art = JSON.parse(markup.slice(start, markup.indexOf('</script>', start)));
  assert.equal(art.light, light.toString('base64'));
  assert.equal(art.stages.length, manifest.length);
  for (const [i, stage] of art.stages.entries()) {
    const file = filename(manifest[i]);
    const svg = await fs.readFile(
      path.join(repo, 'src/images/avatar/evolution', file.replace('.glb', '.svg')),
    );
    assert.equal(stage.id, manifest[i].id);
    assert(
      digest(Buffer.from(stage.original.split(',')[1], 'base64')) === digest(svg),
      'Original drawing mismatch',
    );
    for (const letter of letters) {
      const item = stage.sets[letter];
      assert(
        digest(Buffer.from(item.data, 'base64')) === digest(await read(letter, file)),
        'Embedded GLB mismatch',
      );
      if (process.argv.includes('--renders')) {
        const image = await read(letter, file.replace('.glb', '.webp'));
        assert(image.subarray(8, 12).toString() === 'WEBP');
        assert(
          digest(Buffer.from(item.poster.split(',')[1], 'base64')) === digest(image),
          'Embedded render mismatch',
        );
      }
    }
  }
}
console.log(
  'Verified',
  models.length,
  'distinct models across',
  manifest.length,
  'stages, including identity, surface data, animation and budgets.',
);
