import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const integer = (value, label, minimum = 0) => {
  assert(Number.isSafeInteger(value) && value >= minimum, `${label}: invalid integer`);
};

const listFiles = async (directory, prefix = '') => {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(path.join(directory, entry.name), relative));
    else {
      assert(entry.isFile(), `${relative}: derivatives must be ordinary files`);
      result.push(relative);
    }
  }
  return result.sort();
};

// These are the pivots and eyelid blends used by the live Wildwood effects.
// A valid static glTF alone cannot drive the idle clip and tap reactions.
function validateWildwoodRig(gltf, label) {
  const idle = gltf.animations?.find(clip => clip.name === 'Idle');
  assert(idle, `${label}: missing Wildwood Idle clip`);
  const root = gltf.nodes.find(node => node.extras?.avatarId);
  for (const [joint, path] of [
    ['HeadRig', 'translation'], ['HeadRig', 'rotation'], ['ShellRig', 'translation'],
    ['TailRig', 'rotation'], ['EyeRig_L', 'weights'], ['EyeRig_R', 'weights'],
  ]) {
    const index = gltf.nodes.findIndex(node => node.name === joint);
    assert(index !== -1 && idle.channels.some(({target}) => target.node === index && target.path === path),
      `${label}: missing Wildwood channel ${joint}.${path}`);
    if (path === 'weights') {
      const mesh = gltf.meshes[gltf.nodes[index].mesh];
      assert.deepEqual(mesh.extras?.targetNames, ['Half', 'Closed'], `${label}: invalid eyelid targets on ${joint}`);
    } else {
      assert(root.children?.includes(index), `${label}: ${joint} must belong to the avatar identity`);
    }
  }
}

/** Structural checks only. This does not establish art quality or full glTF conformance. */
export function validateGlb(bytes, label = 'GLB', expectedIdentity) {
  assert(bytes.length >= 28, `${label}: truncated GLB`);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, `${label}: invalid GLB magic`);
  assert.equal(bytes.readUInt32LE(4), 2, `${label}: expected GLB 2`);
  assert.equal(bytes.readUInt32LE(8), bytes.length, `${label}: GLB length mismatch`);

  const chunks = [];
  let offset = 12;
  while (offset < bytes.length) {
    assert(offset + 8 <= bytes.length, `${label}: truncated chunk header`);
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    assert.equal(length % 4, 0, `${label}: chunk must be four-byte aligned`);
    assert(offset + 8 + length <= bytes.length, `${label}: chunk exceeds file length`);
    chunks.push({ type, bytes: bytes.subarray(offset + 8, offset + 8 + length) });
    offset += 8 + length;
  }
  assert.equal(chunks.length, 2, `${label}: expected one JSON and one embedded binary chunk`);
  assert.equal(chunks[0].type, 0x4e4f534a, `${label}: first chunk must be JSON`);
  assert.equal(chunks[1].type, 0x004e4942, `${label}: second chunk must be binary`);

  let gltf;
  try { gltf = JSON.parse(chunks[0].bytes.toString('utf8')); }
  catch { assert.fail(`${label}: invalid glTF JSON`); }
  assert.equal(gltf.asset?.version, '2.0', `${label}: expected glTF 2.0`);

  // Local buffer views, including embedded texture images, are the only resources.
  const forbidUris = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.notEqual(key, 'uri', `${label}: URI resources are forbidden; embed resources in the GLB`);
      forbidUris(child);
    }
  };
  forbidUris(gltf);
  assert.equal(gltf.buffers?.length, 1, `${label}: expected one embedded buffer`);
  integer(gltf.buffers[0].byteLength, `${label} buffer length`, 1);
  assert(
    gltf.buffers[0].byteLength <= chunks[1].bytes.length
      && chunks[1].bytes.length - gltf.buffers[0].byteLength <= 3,
    `${label}: embedded buffer length mismatch`,
  );
  assert(Array.isArray(gltf.bufferViews) && gltf.bufferViews.length, `${label}: missing buffer views`);
  gltf.bufferViews.forEach((view, index) => {
    assert.equal(view.buffer, 0, `${label}: buffer view ${index} references a missing buffer`);
    integer(view.byteOffset ?? 0, `${label} buffer view ${index} offset`);
    integer(view.byteLength, `${label} buffer view ${index} length`, 1);
    assert((view.byteOffset ?? 0) + view.byteLength <= gltf.buffers[0].byteLength, `${label}: buffer view ${index} exceeds buffer`);
  });
  const reference = (index, list, description) => {
    integer(index, `${label} ${description}`);
    assert(index < (list?.length ?? 0), `${label}: ${description} references a missing entry`);
  };
  for (const [index, image] of (gltf.images ?? []).entries()) {
    reference(image.bufferView, gltf.bufferViews, `image ${index} buffer view`);
    assert(['image/png', 'image/jpeg', 'image/webp', 'image/ktx2'].includes(image.mimeType), `${label}: image ${index} has an unsupported MIME type`);
  }
  assert(Array.isArray(gltf.accessors) && gltf.accessors.length, `${label}: missing accessors`);
  gltf.accessors.forEach((accessor, index) => {
    reference(accessor.bufferView, gltf.bufferViews, `accessor ${index} buffer view`);
    integer(accessor.count, `${label} accessor ${index} count`, 1);
  });
  assert(Array.isArray(gltf.materials) && gltf.materials.length, `${label}: missing materials`);
  assert(Array.isArray(gltf.meshes) && gltf.meshes.length, `${label}: missing geometry`);
  gltf.meshes.forEach((mesh, meshIndex) => {
    assert(Array.isArray(mesh.primitives) && mesh.primitives.length, `${label}: mesh ${meshIndex} has no primitives`);
    mesh.primitives.forEach((primitive, primitiveIndex) => {
      const name = `mesh ${meshIndex} primitive ${primitiveIndex}`;
      reference(primitive.attributes?.POSITION, gltf.accessors, `${name} positions`);
      const positions = gltf.accessors[primitive.attributes.POSITION];
      assert.equal(positions.type, 'VEC3', `${label}: ${name} positions must have three coordinates`);
      assert(positions.count >= 3, `${label}: ${name} has insufficient geometry`);
      if (primitive.indices !== undefined) reference(primitive.indices, gltf.accessors, `${name} indices`);
      reference(primitive.material, gltf.materials, `${name} material`);
    });
  });
  assert(Array.isArray(gltf.nodes) && gltf.nodes.length, `${label}: missing scene nodes`);
  assert(gltf.nodes.some((node) => node.mesh !== undefined), `${label}: no scene node instantiates geometry`);
  if (expectedIdentity) {
    const identities = gltf.nodes.filter((node) => node.extras?.avatarId !== undefined);
    assert.equal(identities.length, 1, `${label}: expected one model identity node`);
    assert.equal(identities[0].extras.avatarId, expectedIdentity.id, `${label}: embedded stable ID does not match the manifest`);
    assert.equal(identities[0].extras.avatarVersion, expectedIdentity.version, `${label}: embedded version does not match the manifest`);
    assert.equal(identities[0].extras.direction, expectedIdentity.direction, `${label}: model does not use the selected art direction`);
  }
  gltf.nodes.forEach((node, index) => {
    if (node.mesh !== undefined) reference(node.mesh, gltf.meshes, `node ${index} mesh`);
    for (const child of node.children ?? []) reference(child, gltf.nodes, `node ${index} child`);
  });
  // Clips are optional, but a malformed clip must not pass merely because the
  // static mesh renders. Read the embedded float samples to check actual time
  // ordering and finite motion values as well as the JSON references.
  const animationSamples = (accessorIndex, description) => {
    reference(accessorIndex, gltf.accessors, description);
    const accessor = gltf.accessors[accessorIndex];
    assert.equal(accessor.componentType, 5126, `${label}: ${description} must use FLOAT components`);
    assert.notEqual(accessor.normalized, true, `${label}: ${description} cannot normalize FLOAT components`);
    const components = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
    assert(components, `${label}: ${description} has an unsupported animation accessor type`);
    const view = gltf.bufferViews[accessor.bufferView];
    integer(accessor.byteOffset ?? 0, `${label} ${description} offset`);
    const elementBytes = components * 4;
    const stride = view.byteStride ?? elementBytes;
    integer(stride, `${label} ${description} stride`, elementBytes);
    assert.equal(stride % 4, 0, `${label}: ${description} stride must align FLOAT components`);
    const start = accessor.byteOffset ?? 0;
    assert.equal(((view.byteOffset ?? 0) + start) % 4, 0, `${label}: ${description} offset must align FLOAT components`);
    const end = start + (accessor.count - 1) * stride + elementBytes;
    assert(Number.isSafeInteger(end) && end <= view.byteLength, `${label}: ${description} samples exceed buffer view`);
    const values = [];
    for (let sample = 0; sample < accessor.count; sample++) {
      for (let component = 0; component < components; component++) {
        const value = chunks[1].bytes.readFloatLE((view.byteOffset ?? 0) + start + sample * stride + component * 4);
        assert(Number.isFinite(value), `${label}: ${description} has a nonfinite sample`);
        values.push(value);
      }
    }
    return { accessor, values };
  };
  assert(gltf.animations === undefined || Array.isArray(gltf.animations), `${label}: animations must be an array`);
  for (const [animationIndex, animation] of (gltf.animations ?? []).entries()) {
    const name = `animation ${animationIndex}`;
    assert(Array.isArray(animation.samplers) && animation.samplers.length, `${label}: ${name} has no samplers`);
    assert(Array.isArray(animation.channels) && animation.channels.length, `${label}: ${name} has no channels`);
    const samplers = animation.samplers.map((sampler, samplerIndex) => {
      const description = `${name} sampler ${samplerIndex}`;
      const input = animationSamples(sampler.input, `${description} input`);
      assert.equal(input.accessor.type, 'SCALAR', `${label}: ${description} input must be SCALAR time values`);
      input.values.forEach((time, index) => {
        assert(time >= 0 && (index === 0 || time > input.values[index - 1]), `${label}: ${description} times must be nonnegative and strictly increasing`);
      });
      const interpolation = sampler.interpolation ?? 'LINEAR';
      assert(['LINEAR', 'STEP', 'CUBICSPLINE'].includes(interpolation), `${label}: ${description} has an unsupported interpolation`);
      return { input: input.accessor, output: animationSamples(sampler.output, `${description} output`).accessor, factor: interpolation === 'CUBICSPLINE' ? 3 : 1 };
    });
    const targets = new Set();
    animation.channels.forEach((channel, channelIndex) => {
      const description = `${name} channel ${channelIndex}`;
      reference(channel.sampler, animation.samplers, `${description} sampler`);
      reference(channel.target?.node, gltf.nodes, `${description} target node`);
      const targetPath = channel.target.path;
      assert(['translation', 'rotation', 'scale', 'weights'].includes(targetPath), `${label}: ${description} has an unsupported target path`);
      const targetKey = `${channel.target.node}:${targetPath}`;
      assert(!targets.has(targetKey), `${label}: ${description} duplicates an animated node property`);
      targets.add(targetKey);
      const { input, output, factor } = samplers[channel.sampler];
      let outputCount = input.count * factor;
      let outputType = targetPath === 'rotation' ? 'VEC4' : 'VEC3';
      if (targetPath === 'weights') {
        const node = gltf.nodes[channel.target.node];
        reference(node.mesh, gltf.meshes, `${description} morph mesh`);
        const primitives = gltf.meshes[node.mesh].primitives;
        const morphCount = primitives[0].targets?.length ?? 0;
        assert(morphCount > 0 && primitives.every((primitive) => primitive.targets?.length === morphCount), `${label}: ${description} needs consistent morph targets`);
        outputType = 'SCALAR';
        outputCount *= morphCount;
      }
      assert.equal(output.type, outputType, `${label}: ${description} output must be ${outputType}`);
      assert.equal(output.count, outputCount, `${label}: ${description} output count must match time keys and interpolation`);
    });
  }
  if (expectedIdentity?.direction === 'Wildwood') validateWildwoodRig(gltf, label);
  reference(gltf.scene ?? 0, gltf.scenes, 'default scene');
  assert(gltf.scenes[gltf.scene ?? 0].nodes?.length, `${label}: default scene is empty`);
  for (const node of gltf.scenes[gltf.scene ?? 0].nodes) reference(node, gltf.nodes, 'scene node');
  return { meshes: gltf.meshes.length, materials: gltf.materials.length, embeddedImages: (gltf.images ?? []).length, animations: (gltf.animations ?? []).length, animationChannels: (gltf.animations ?? []).reduce((count, animation) => count + animation.channels.length, 0) };
}

export async function validateAvatar3dAssets(root = repositoryRoot) {
  const [manifest, directions] = await Promise.all([
    readFile(path.join(root, 'src/data/avatarVersions.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'scripts/avatar-3d/directions.json'), 'utf8').then(JSON.parse),
  ]);
  assert(Array.isArray(manifest) && manifest.length > 0, 'Avatar manifest must be a nonempty array');
  const ids = new Set();
  const versions = new Set();
  const expectedModels = manifest.map((entry) => {
    assert(typeof entry.id === 'string' && entry.id.trim(), 'Every avatar needs a stable ID');
    assert.match(entry.version, /^v\d+\.\d+\.\d+$/, `${entry.id}: invalid version`);
    assert(!ids.has(entry.id), `${entry.id}: duplicate manifest ID`);
    assert(!versions.has(entry.version), `${entry.version}: duplicate manifest version`);
    ids.add(entry.id);
    versions.add(entry.version);
    return `turtleand-${entry.version.slice(1)}.glb`;
  });
  assert.deepEqual(Object.keys(directions).sort(), [...ids].sort(), '3D art directions must match the manifest IDs exactly');
  for (const [id, direction] of Object.entries(directions)) {
    assert(typeof direction === 'string' && direction.trim(), `${id}: missing selected art direction`);
  }
  const directory = path.join(root, 'src/images/avatar/3d');
  assert.deepEqual(await listFiles(directory), [...expectedModels, 'warm.hdr'].sort(), '3D assets must match the manifest exactly, with one shared warm.hdr and no missing or orphan files');

  const hashes = new Map();
  const models = [];
  for (let index = 0; index < expectedModels.length; index++) {
    const filename = expectedModels[index];
    const bytes = await readFile(path.join(directory, filename));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert(!hashes.has(sha256), `${filename}: duplicates ${hashes.get(sha256)}; versions need distinct derivatives`);
    hashes.set(sha256, filename);
    const { id, version } = manifest[index];
    const identity = { id, version, direction: directions[id] };
    models.push({ ...identity, filename, rawBytes: bytes.length, gzipBytes: gzipSync(bytes).length, sha256, ...validateGlb(bytes, filename, identity) });
  }
  const environment = await readFile(path.join(directory, 'warm.hdr'));
  const header = environment.subarray(0, 1024).toString('ascii');
  assert.match(header, /^#\?(?:RADIANCE|RGBE)\r?\n/, 'warm.hdr: expected a Radiance HDR header');
  assert.match(header, /FORMAT=32-bit_rle_rgbe\r?\n/, 'warm.hdr: unsupported HDR pixel format');
  assert.match(header, /\n-Y [1-9]\d* \+X [1-9]\d*\r?\n/, 'warm.hdr: missing HDR dimensions');
  return { models, environment: { filename: 'warm.hdr', rawBytes: environment.length, gzipBytes: gzipSync(environment).length } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await validateAvatar3dAssets();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else console.log(`Validated ${report.models.length} distinct, self-contained 3D avatar derivatives and the shared studio HDR environment.`);
}
