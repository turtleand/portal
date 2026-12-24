import * as THREE from 'three';

const V = THREE.Vector3;
const radians = (angle) => (angle * Math.PI) / 180;
export const presets = {
  body: { yaw: -46.5, pitch: 7.8, x: 0, y: 0.958, z: 0.11, width: 3.98, height: 3.216 },
  face: { yaw: -27.5, pitch: 2.8, x: 0, y: 1.501, z: 1.458, width: 1.75, height: 1.53 },
  shell: { yaw: -115, pitch: 31, x: 0, y: 1.228, z: -0.154, width: 3.49, height: 2.57 },
};
// Aim at the physical feature in each model. Keep that target as the pivot
// when inspecting the dial, strap, cylinder or lens from another angle.
export const closeUps = [
  { yaw: -59, pitch: 0, x: -0.43, y: 1.584, z: 1.653, width: 0.841, height: 0.819 },
  { yaw: -94, pitch: 1, x: -0.84, y: 0.646, z: -0.055, width: 1.96, height: 1.49 },
  { yaw: -52, pitch: 8, x: -1.005, y: 0.415, z: 1.109, width: 0.982, height: 0.933 },
  { yaw: -72, pitch: 6, x: -0.574, y: 1.516, z: 1.28, width: 1.225, height: 1.09 },
  { yaw: -59, pitch: 4, x: -0.999, y: 0.444, z: 0.961, width: 1.145, height: 1.19 },
  { yaw: -47, pitch: 4, x: -0.815, y: 0.801, z: 1.128, width: 0.867, height: 0.817 },
];
// Small envelopes around the moving tail and cheeks. Share the same fit
// across all sets, including when watching one model in isolation.
const clearancePoints = [
  [-0.695, 0.39, -1.915, 0.121],
  [-0.895, 0.405, -1.74, 0.081],
  [-0.1, 1.52, 1.455, 0.684],
];
const smoothMax = (a, b) => Math.max(a, b) + 0.041 * Math.max(0, 1 - Math.abs(a - b) / 0.164) ** 2;

export function frameCamera(camera, orbit, w, h, logicalHeight = h) {
  const { width, height, zoom } = orbit;
  const elevation = radians(orbit.pitch),
    azimuth = radians(orbit.yaw);
  const target = new V(orbit.x, orbit.y, orbit.z);
  const aspect = w / h;
  const full = THREE.MathUtils.smoothstep(width, presets.shell.width, presets.body.width);
  const su = Math.sin(azimuth),
    cu = Math.cos(azimuth),
    sv = Math.sin(elevation),
    cv = Math.cos(elevation);
  const slope = 2 * Math.tan(radians(camera.fov * 0.5));
  const clearance =
    full *
    (Math.abs(sv) ** 1.49 * 2.94 + Math.max(0, -sv) * 2.03 + Math.max(0, 437 - logicalHeight) * 0.0044);
  let fit = width + 0.76 * THREE.MathUtils.smoothstep(Math.abs(su), 0.621, 0.936);
  if (full)
    for (const [x, y, z, r] of clearancePoints) {
      const lateral = cu * (x - target.x) - su * (z - target.z);
      const depth = (su * (x - target.x) + cu * (z - target.z)) * cv + sv * (y - target.y);
      fit = smoothMax(fit, (Math.abs(lateral) + r) / 0.451 + slope * depth);
    }
  const span = smoothMax(height + clearance, THREE.MathUtils.lerp(width, fit, full) / aspect) / zoom;
  const radius = span / slope;
  camera.position.setFromSphericalCoords(radius, Math.PI / 2 - elevation, azimuth).add(target);
  camera.lookAt(target);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}
