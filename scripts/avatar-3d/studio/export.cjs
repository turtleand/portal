// Shared model encoder. The standalone CLI writes only the review sets.
const path = require('node:path');
const fs = require('node:fs');
const { gzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');
const { THREE, V, clamp } = require('./forms.cjs');
const { sets, lookFor, materials } = require('./looks.cjs');
const { leg, throat, plastron, tail } = require('./anatomy.cjs');
const { portrait } = require('./portrait.cjs');
const { carapace } = require('./carapace.cjs');
const { addEquipment, addHydraulicBrace } = require('./equipment.cjs');
const { bake } = require('./shade.cjs');
const { idle } = require('./motion.cjs');
const stages = require('../../../src/data/avatarVersions.json');
const output = path.resolve(__dirname, '../../../misc/turtleand-studio');
global.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

function embed(textures) {
  return (writer) => ({
    async writeMaterialAsync(material, definition) {
      for (const { type, encoded, scale } of textures.get(material) ?? []) {
        const { name, blob } = await encoded;
        const bufferView = await writer.processBufferViewImage(blob);
        const json = writer.json;
        json.images ??= [];
        json.textures ??= [];
        json.samplers ??= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
        const source = json.images.push({ name, bufferView, mimeType: blob.type }) - 1;
        const index = json.textures.push({ source, sampler: 0 }) - 1;
        const slot = type === 'baseColorTexture' ? definition.pbrMetallicRoughness : definition;
        slot[type] = { index, ...(scale ? { scale } : {}) };
      }
    },
  });
}

function assemble(stage, look, mergeGeometries) {
  const root = new THREE.Group();
  root.name = 'Turtleand ' + stage.version + ' ' + look.name;
  root.userData = { avatarId: stage.id, avatarVersion: stage.version, direction: look.name };
  const mat = materials(look),
    textures = new Map(),
    batches = new Map();
  const idx = look.index;
  function rig(name, x, y, z) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, z);
    root.add(pivot);
    return pivot;
  }
  const shell = rig('ShellRig', 0, 0.77, -0.12),
    head = rig('HeadRig', 0, 1.48, 1.45),
    tip = rig('TailRig', 0, 0.51, -1.03);
  head.rotation.order = 'YXZ';
  head.rotation.set(
    look.set === 'B' ? 0.011 : look.set === 'C' ? -0.014 : -0.041,
    look.yaw,
    look.set === 'A' ? 0.031 : -0.006,
    'YXZ',
  );
  let owner = root;
  function mesh(name, geometry, material, pos = [0, 0, 0], scale = [1, 1, 1]) {
    const parent = name.includes('headset') ? head : name.includes('compass') ? shell : owner;
    const o = new THREE.Mesh(geometry, material);
    o.name = name;
    o.position.set(...pos).sub(parent.position);
    o.scale.set(...scale);
    if (!batches.has(parent)) batches.set(parent, new Map());
    const map = batches.get(parent);
    if (!map.has(material)) map.set(material, []);
    map.get(material).push(o);
    return o;
  }
  function texture(material, type, encoded, scale) {
    if (!textures.has(material)) textures.set(material, []);
    textures.get(material).push({ type, encoded, scale });
  }
  const art = { mesh, texture, mat, foreLimbX: 0.76, foreLimbZ: 0.83 };
  for (const side of [-1, 1])
    for (const [x, z] of [
      [0.76, 0.83],
      [0.73, -0.835],
    ]) {
      leg(art, look, x * side, z);
      if (idx >= 4) addHydraulicBrace(art, x * side, z, idx, look);
    }
  plastron(art, look);
  throat(art, look);
  owner = tip;
  tail(art, look);
  owner = shell;
  carapace(art, look);
  owner = head;
  const { headSide } = portrait(art, look);
  owner = root;
  addEquipment({ ...art, headSide }, idx, look);

  // Retain separate eye morphs. Each other draw call batches one material
  // within one pivot, with the eye and shoulder fixtures following their rigs.
  for (const [parent, map] of batches)
    for (const [material, objects] of map) {
      const geometries = [];
      for (const o of objects) {
        o.updateMatrix();
        const g = o.geometry;
        const count = g.attributes.position.count;
        if (!g.index) g.setIndex(Array.from({ length: count }, (_, j) => j));
        if (!g.hasAttribute('color'))
          g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
        if (!textures.has(material)) g.deleteAttribute('uv');
        else if (!g.attributes.uv) throw Error('Missing UVs on ' + o.name);
        g.applyMatrix4(o.matrix);
        if (o.userData.blink) {
          for (const attr of g.morphAttributes.position) attr.applyMatrix4(o.matrix);
          o.position.setScalar(0);
          o.updateMatrix();
          parent.add(o);
        } else geometries.push(g);
      }
      if (!geometries.length) continue;
      const joined = mergeGeometries(geometries, false);
      const batch = new THREE.Mesh(joined, material);
      batch.name = (parent === root ? 'Body' : parent.name) + '_' + material.name;
      parent.add(batch);
    }
  return { root, textures };
}

// Bake a consistent tangent basis before quantizing the UVs. At the two
// collapsed poles of a chart, choose a stable orthogonal fallback.
function storeTangents(g) {
  g.computeTangents();
  const { tangent, normal } = g.attributes;
  const n = new V(),
    t = new V();
  for (let i = 0; i < tangent.count; i++) {
    n.fromBufferAttribute(normal, i);
    t.fromBufferAttribute(tangent, i);
    if (t.lengthSq() < 1e-10) {
      if (Math.abs(n.y) < 0.97) t.set(0, 1, 0);
      else t.set(1, 0, 0);
      t.cross(n);
    }
    t.normalize();
    tangent.setXYZ(i, t.x, t.y, t.z);
  }
  g.setAttribute(
    'tangent',
    new THREE.BufferAttribute(
      Int8Array.from(tangent.array, (x) => Math.round(x * 127)),
      4,
      true,
    ),
  );
}

function pack(root, textures) {
  // Removing subpixel noise in the low bits helps gzip without a new decoder.
  // Stay within .0005 of a unit normal, and 1/32 texel at 1024 px.
  const normalCode = (x) => clamp(Math.round((x * 32767) / 16) * 16, -32767, 32767);
  const uvCode = (x) => Math.min(65535, 4 * Math.round((clamp(x) * 65535) / 4));
  let triangles = 0,
    meshes = 0,
    vertices = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const { position, normal, color, uv } = g.attributes;
    triangles += g.index.count / 3;
    meshes++;
    vertices += position.count;
    for (const array of [position.array, normal.array, color.array, ...(uv ? [uv.array] : [])]) {
      if (!array.every(Number.isFinite)) throw Error('Nonfinite geometry in ' + o.name);
    }
    g.setAttribute(
      'color',
      new THREE.BufferAttribute(
        Uint8Array.from(color.array, (c) => Math.round(255 * clamp(c))),
        3,
        true,
      ),
    );
    for (const attr of [normal, ...(g.morphAttributes.normal ?? [])]) {
      const n = new V();
      for (let i = 0; i < attr.count; i++) {
        n.fromBufferAttribute(attr, i);
        if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
        attr.setXYZ(i, ...n.normalize().toArray());
      }
    }
    if (textures.get(o.material)?.some((item) => item.type === 'normalTexture')) storeTangents(g);
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(uv.array, uvCode), 2, true));
    if (o.userData.blink) return;
    // KHR_mesh_quantization is native to the existing Three.js loader. Store
    // the uniform decode scale on the mesh, below every animation pivot.
    let radius = 0.5;
    for (const coord of position.array) radius = Math.max(radius, Math.ceil(Math.abs(coord) * 4) / 4);
    o.scale.setScalar(radius);
    const positionCode = (x) => clamp(4 * Math.round(((x / radius) * 32767) / 4), -32767, 32767);
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(Int16Array.from(position.array, positionCode), 3, true),
    );
    g.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(normal.array, normalCode), 3, true));
  });
  return { triangles, meshes, vertices };
}

// Keep the authoring path identical for the gallery and the offline review.
// Only the caller chooses where to write the validated bytes.
async function encodeModel(index, set) {
  const stage = stages[index];
  if (!stage || !/^v\d+\.\d+\.\d+$/.test(stage.version)) throw Error('Invalid stage at index ' + index);
  if (!Object.hasOwn(sets, set)) throw Error('Unknown studio set ' + set);
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
  const { validateGlb } = await import('../../validate-avatar-3d.mjs');
  const look = lookFor(index, set);
  const { root, textures } = assemble(stage, look, mergeGeometries);
  bake(root);
  const stats = pack(root, textures);
  const exporter = new GLTFExporter().register(embed(textures));
  const animations = [idle(root, look)];
  const data = Buffer.from(await exporter.parseAsync(root, { binary: true, onlyVisible: true, animations }));
  const file = 'turtleand-' + stage.version.slice(1) + '.glb';
  const { id, version } = stage;
  const validation = validateGlb(data, file, { id, version, direction: look.name });
  const info = {
    id,
    version,
    set,
    direction: look.name,
    file,
    ...stats,
    ...validation,
    bytes: data.length,
    gzip: gzipSync(data).length,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
  console.log(
    set,
    version,
    stats.triangles + ' triangles',
    stats.meshes + ' meshes',
    data.length + ' B',
    info.gzip + ' gzip',
  );
  return { data, info, animationNames: animations.map((clip) => clip.name) };
}

async function exportOne(index, set) {
  const { data, info } = await encodeModel(index, set);
  const directory = path.join(output, set);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, info.file), data);
  return info;
}
async function build() {
  const models = [];
  for (const set of Object.keys(sets))
    for (const i of stages.keys()) {
      if (process.argv[2] && !process.argv[2].includes(set)) continue;
      if (process.argv[3] && !process.argv[3].includes(String(i))) continue;
      models.push(await exportOne(i, set));
    }
  if (models.length === Object.keys(sets).length * stages.length)
    fs.writeFileSync(path.join(output, 'inventory.json'), JSON.stringify(models, null, 2) + '\n');
}
if (require.main === module)
  build().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { encodeModel, exportOne, output };
