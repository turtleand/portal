const { THREE, tau, smooth } = require('./forms.cjs');
// Place the first blink comfortably inside Portal's 2.6-second tour dwell.
// Offset its beat across the six stages, keeping A/B/C comparable.
const firstBlink = [1.38, 1.798, 1.163, 1.912, 1.511, 1.666];

// One loop per model, with a small change of attention between breaths.
// The lateral movement lags the inhale. The contact points never move.
function idle(root, look) {
  const { movement: m, set, index } = look;
  const head = root.getObjectByName('HeadRig'),
    shell = root.getObjectByName('ShellRig');
  const times = [],
    breath = [],
    lift = [],
    lookAt = [],
    tail = [];
  const peak = set === 'A' ? 1.77 : set === 'B' ? 4.48 : 1.394;
  const sign = set === 'C' ? -1 : 1;
  const quaternion = (x, y, z) =>
    new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')).toArray();
  for (let k = 0; k <= 64; k++) {
    const t = k / 8,
      p = (t * tau) / 8;
    const nod = smooth(peak - 0.848, peak, t) * smooth(peak + 1.429, peak + 0.51, t);
    const settle = smooth(peak + 1.04, peak + 1.643, t) * smooth(peak + 2.44, peak + 1.73, t);
    const b = (1 - Math.cos(2 * p + 0.18)) * 0.5;
    times.push(t);
    breath.push(shell.position.x, shell.position.y + 0.024 * m * b, shell.position.z + 0.008 * m * b);
    lift.push(
      head.position.x - 0.013 * m * nod,
      head.position.y + m * (0.018 * b + 0.023 * nod - 0.011 * settle),
      head.position.z + m * (0.016 * nod + 0.009 * settle),
    );
    lookAt.push(
      ...quaternion(
        head.rotation.x + m * (0.016 * Math.sin(2 * p) - 0.044 * nod + 0.022 * settle),
        look.yaw + m * sign * (0.036 * Math.sin(p) - 0.071 * nod),
        head.rotation.z + m * sign * (0.014 * Math.sin(p) + 0.047 * nod - 0.019 * settle),
      ),
    );
    tail.push(
      ...quaternion(0.045 * m * Math.sin(2 * p), m * (0.049 * Math.sin(2 * p) + 0.053 * Math.sin(p)), 0),
    );
  }
  const tracks = [
    new THREE.VectorKeyframeTrack('ShellRig.position', times, breath),
    new THREE.VectorKeyframeTrack('HeadRig.position', times, lift),
    new THREE.QuaternionKeyframeTrack('HeadRig.quaternion', times, lookAt),
    new THREE.QuaternionKeyframeTrack('TailRig.quaternion', times, tail),
  ];
  for (const side of ['L', 'R']) {
    const time = [0],
      weights = [0, 0];
    const first = firstBlink[index] ?? 1.58;
    const centers = [first, 6.48 - 0.038 * index];
    if (set === 'A') centers.splice(1, 0, first + 0.33);
    for (const center of centers) {
      const start = center + (side === 'R' ? 0.009 : 0);
      for (const [offset, half, closed] of [
        [-0.128, 0, 0],
        [-0.067, 1, 0],
        [-0.017, 0, 1],
        [0.029, 0, 1],
        [0.095, 1, 0],
        [0.194, 0, 0],
      ]) {
        time.push(start + offset);
        weights.push(half, closed);
      }
    }
    tracks.push(
      new THREE.NumberKeyframeTrack(
        'EyeRig_' + side + '.morphTargetInfluences',
        [...time, 8],
        [...weights, 0, 0],
      ),
    );
  }
  return new THREE.AnimationClip('Idle', 8, tracks);
}
module.exports = { idle, firstBlink };
