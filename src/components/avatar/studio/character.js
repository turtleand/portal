import * as THREE from 'three';
import { responses } from './lighting.js';

const clamp = THREE.MathUtils.clamp;

export function reactions(root, direction) {
  const head = root.getObjectByName('HeadRig');
  const tail = root.getObjectByName('TailRig');
  const eyes = ['L', 'R'].map((side) => root.getObjectByName('EyeRig_' + side));
  const respond = responses(root, direction);
  const base = head.quaternion.clone(),
    delta = new THREE.Quaternion();
  const rest = tail.quaternion.clone(),
    neck = head.position.clone();
  const saved = eyes.map(() => [0, 0]);
  const factor = [1, 0.727, 0.868][direction];
  const tempo = [1.01, 0.86, 1.18][direction];
  const range = THREE.MathUtils.smoothstep;
  let lookX = 0,
    lookY = 0;
  function restore() {
    // The mixer writes only properties that changed. Undo the previous
    // interactive offsets first so a frozen frame never accumulates drift.
    head.quaternion.copy(base);
    head.position.copy(neck);
    tail.quaternion.copy(rest);
    eyes.forEach((eye, i) => eye.morphTargetInfluences.splice(0, 2, ...saved[i]));
  }
  function pose(time, dx, dy, dt, age, hit, power) {
    base.copy(head.quaternion);
    neck.copy(head.position);
    rest.copy(tail.quaternion);
    const t = age * tempo;
    const bump = (a, b, c, d) => range(t, a, b) * (1 - range(t, c, d));
    const face = hit.area === 'face';
    const dip = bump(0, 0.129, 0.134, 0.352);
    const lift = bump(0.101, 0.447, 0.571, 1.155);
    const settle = bump(0.713, 1.084, 1.165, 1.502);
    const tilt = factor * (lift - 0.38 * dip - 0.17 * settle);
    const wink = face && direction === 2;
    const follow = dt === null ? 1 : 1 - Math.exp(-dt * 11);
    lookX += (dx - lookX) * follow;
    lookY += (dy - lookY) * follow;
    eyes.forEach((eye, i) => {
      const weights = eye.morphTargetInfluences;
      saved[i] = weights.slice();
      const open = clamp(0.5 * weights[0] + weights[1], 0, 1);
      const winkSide = (hit.point.x <= 0 ? 0 : 1) === i;
      const lid = wink
        ? winkSide
          ? bump(0.052, 0.171, 0.317, 0.51)
          : 0.12 * lift
        : bump(0.027, 0.132, face ? 0.236 : 0.18, face ? 0.431 : 0.329);
      const blink = Math.max(open, lid);
      if (blink > 0) {
        weights[0] = 1 - Math.abs(1 - 2 * blink);
        weights[1] = Math.max(0, blink * 2 - 1);
      }
    });
    const side = hit.point.x > 0 ? 1 : -1;
    const nod = factor * (0.098 * dip - 0.096 * lift + 0.031 * settle);
    const glance = side * (face ? 0.066 : 0.148) * tilt;
    const roll = side * (face ? -0.151 : 0.066) * tilt;
    delta.setFromEuler(
      new THREE.Euler(-0.072 * lookY + nod, 0.107 * lookX + glance, 0.044 * lookX + roll, 'YXZ'),
    );
    head.quaternion.multiply(delta);
    head.position.y += 0.036 * tilt - 0.025 * dip;
    head.position.z += face ? 0.039 * tilt : -0.015 * tilt;
    const wag = bump(0.14, 0.48, 0.92, 1.48) * (hit.area === 'tail' ? 0.32 : 0.148) * factor;
    tail.rotateY(Math.sin(12 * t) * wag);
    tail.rotateX(0.093 * lift);
    respond(lookX + glance * 2, lookY - 0.29 * dip + 0.19 * lift, time, power, t, hit.point);
  }
  return { restore, pose };
}
