const { THREE, Color } = require('./forms.cjs');

// Each row is the pigment progression of one original drawing. The shell edge,
// cheeks and throat keep their stage colors across all three interpretations.
const samples = [
  ['#bc8730', '#807421', '#e9ae46', '#88511f', '#a15829', '#cf8422', '#ffd073'],
  ['#8b8b27', '#828e22', '#dcb334', '#49530d', '#71421f', '#bf841d', '#edbe4c'],
  ['#53681f', '#657b22', '#b0a535', '#384811', '#5d391b', '#ad7d22', '#dab449'],
  ['#637521', '#788724', '#b5a331', '#384c13', '#684021', '#ae7f23', '#e1b74b'],
  ['#6b7721', '#717e20', '#afa032', '#44500f', '#684023', '#a57820', '#dbad3f'],
  ['#687826', '#748322', '#b1a137', '#3e4c12', '#684222', '#aa8029', '#e0b74e'],
];

const sets = {
  A: {
    name: 'Sunlit',
    skinRough: 0.53,
    gloss: 0.074,
    plateRough: 0.49,
    skinRelief: 0.096,
    faceWidth: 1.058,
    faceDepth: 0.976,
    eyeSize: 1.117,
    eyeSlope: -0.018,
    jaw: 1.044,
    shellWidth: 1.077,
    shellHeight: 1.157,
    shellLength: 1.231,
    bevel: 0.061,
    yaw: -0.522,
    lightPower: 1.17,
    movement: 1,
  },
  B: {
    name: 'Wildwood',
    skinRough: 0.49,
    gloss: 0.086,
    plateRough: 0.54,
    skinRelief: 0.574,
    faceWidth: 0.968,
    faceDepth: 1.086,
    eyeSize: 0.947,
    eyeSlope: 0.002,
    jaw: 0.975,
    shellWidth: 1.126,
    shellHeight: 1.081,
    shellLength: 1.343,
    bevel: 0.044,
    yaw: -0.459,
    lightPower: 0.94,
    movement: 0.72,
  },
  C: {
    name: 'Prism',
    skinRough: 0.47,
    gloss: 0.32,
    plateRough: 0.36,
    skinRelief: 0.21,
    faceWidth: 1.04,
    faceDepth: 1.008,
    eyeSize: 1.018,
    eyeSlope: 0.022,
    jaw: 0.989,
    shellWidth: 1.159,
    shellHeight: 1.047,
    shellLength: 1.279,
    bevel: 0.074,
    yaw: -0.505,
    lightPower: 1.54,
    movement: 0.88,
  },
};

function lookFor(index, set) {
  const row = samples[index];
  const [skin, brow, muzzle, spot, plate, belly, nail] = row.map((p) => new Color(p));
  if (set === 'A') {
    brow.offsetHSL(0.012, 0.008, 0.006);
    muzzle.offsetHSL(-0.003, 0.018, 0.008);
    plate.offsetHSL(-0.008, 0.017, 0.002);
  } else if (set === 'B') {
    skin.offsetHSL(0.012, -0.146, 0.018);
    brow.offsetHSL(0.015, -0.14, 0.008);
    muzzle.offsetHSL(-0.012, -0.12, 0.012);
    plate.offsetHSL(0.008, -0.119, -0.025);
  } else {
    if (index) {
      skin.offsetHSL(0.033, -0.064, -0.014);
      brow.offsetHSL(0.026, -0.023, -0.002);
      muzzle.offsetHSL(0.004, -0.055, 0.006);
    }
    plate.offsetHSL(-0.009, -0.15, -0.048);
  }
  const look = { ...sets[set], index, set, skin, brow, muzzle, spot, plate, belly, nail };
  if (index === 0) {
    look.eyeSize *= 0.95;
    look.eyeSlope *= 0.65;
    look.eyeSlope -= 0.012;
    look.brow.multiplyScalar(0.87);
    look.yaw -= 0.04;
    look.faceWidth *= 0.938;
    look.shellHeight -= 0.054;
    look.plate.offsetHSL(0.014, -0.064, -0.003);
    look.yaw += 0.038;
  }
  if (index === 1) {
    look.faceWidth *= 0.957;
    look.eyeSlope *= 0.7;
    look.lightPower *= 0.708;
  }
  if (index >= 1) {
    look.plate.multiplyScalar(index === 1 ? 0.71 : 0.85);
    look.yaw += index >= 3 ? 0.107 : 0.064;
  }
  if (index === 2) {
    look.eyeSlope += set === 'C' ? 0.029 : 0.035;
    look.yaw -= 0.029;
    look.muzzle.multiplyScalar(0.87);
    look.skin.multiplyScalar(0.824);
  }
  if (index === 3) {
    look.eyeSlope -= 0.01;
    look.skin.multiplyScalar(0.786);
    look.brow.multiplyScalar(0.886);
    look.muzzle.multiplyScalar(0.836);
  }
  if (index >= 2) {
    look.brow.offsetHSL(0.021, 0, -0.006);
    look.muzzle.offsetHSL(0.026, -0.039, -0.023);
  }
  if (index >= 4) {
    look.shellHeight -= 0.04;
    look.eyeSlope += 0.008;
    look.skin.multiplyScalar(0.873);
    look.brow.multiplyScalar(0.943);
  }
  return look;
}

function materials(look) {
  const { index, set, lightPower } = look;
  const mat = {};
  function add(name, color, roughness, metalness = 0, extra = {}) {
    mat[name] = new THREE.MeshPhysicalMaterial({
      name,
      color,
      roughness,
      metalness,
      vertexColors: true,
      ...extra,
    });
  }
  const neutral = '#ffffff';
  const soft = { specularIntensity: 0.33 };
  add('skin', neutral, look.skinRough, 0, soft);
  add('throat', neutral, look.skinRough + 0.04, 0, soft);
  add('face', neutral, look.skinRough - 0.04, 0, { ...soft, sheen: 0.085, sheenColor: look.muzzle });
  add('eyes', neutral, 0.211, 0, { specularIntensity: 0.19, clearcoat: 0.105, clearcoatRoughness: 0.164 });
  add('mouth', index ? '#392515' : '#572813', 0.79, 0, soft);
  add('nails', neutral, 0.41, 0, { clearcoat: 0.12, clearcoatRoughness: 0.3 });
  add('belly', neutral, 0.59, 0, soft);
  add('shell', index === 0 ? '#3f1c0b' : '#261609', 0.67, 0, soft);
  add('scutes', neutral, look.plateRough, 0.035, { clearcoat: look.gloss, clearcoatRoughness: 0.35 });
  add('rim', neutral, look.plateRough + 0.02, 0.04, { clearcoat: look.gloss, clearcoatRoughness: 0.32 });
  add('metal', set === 'C' ? '#a2bfc7' : '#bdc8ca', set === 'B' ? 0.38 : 0.31, 0.67);
  add('chrome', '#e4edef', 0.2, 0.85);
  add('dark', '#253333', 0.42, 0.42);
  add('rubber', '#132121', 0.75, 0.05);
  add('brass', '#c58d48', 0.37, 0.56);
  add('screen', '#063634', 0.235, 0.14, { clearcoat: 0.36 });
  add('housing', neutral, 0.336, 0.197, { clearcoat: 0.24, clearcoatRoughness: 0.174 });
  for (const [key, color, intensity] of [
    ['light', index === 1 ? '#45ed79' : '#29ebda', lightPower],
    ['underlight', index === 1 ? '#57fdd0' : '#1cdcca', lightPower * 0.79],
    ['map', '#aaffe4', 0.89],
  ])
    add(key, color, 0.31, 0.09, { emissive: color, emissiveIntensity: intensity });
  return mat;
}
module.exports = { sets, lookFor, materials };
