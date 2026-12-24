const { V, clamp, smooth } = require('./forms.cjs');

// Offline cosine-weighted ambient visibility. Shoot orthographic depth maps
// around the assembled pose, including the underside of all four feet.
// This keeps the attachment shadows in every viewer, without extra draw calls.
function bake(root, samples = 116) {
  const size = 448,
    density = size / 4.72;
  const parts = [],
    positions = [],
    normals = [],
    ix = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const { position, normal } = o.geometry.attributes;
    const start = positions.length / 3;
    parts.push({ object: o, start });
    for (let i = 0; i < position.count; i++) {
      const p = new V().fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      const n = new V().fromBufferAttribute(normal, i).transformDirection(o.matrixWorld);
      positions.push(p.x, p.y - 0.99, p.z - 0.19);
      normals.push(n.x, n.y, n.z);
    }
    for (const i of o.geometry.index.array) ix.push(i + start);
  });
  const points = Float32Array.from(positions),
    directions = Float32Array.from(normals);
  const faces = Uint32Array.from(ix),
    count = points.length / 3;
  const depth = new Float32Array(size * size),
    x = new Float32Array(count),
    y = new Float32Array(count),
    z = new Float32Array(count);
  const occ = new Float32Array(count);
  for (let i = 0; i < samples; i++) {
    const h = (2 * (i + 0.5)) / samples - 1,
      r = Math.sqrt(1 - h * h),
      a = i * 2.399963229728653;
    const dx = r * Math.cos(a),
      dy = h,
      dz = r * Math.sin(a);
    const tx = dz / r,
      tz = -dx / r,
      bx = dy * tz,
      by = r,
      bz = -dy * tx;
    depth.fill(-1e4);
    for (let v = 0, k = 0; v < count; v++, k += 3) {
      const px = points[k],
        py = points[k + 1],
        pz = points[k + 2];
      x[v] = size * 0.5 + density * (px * tx + pz * tz);
      y[v] = size * 0.5 + density * (px * bx + py * by + pz * bz);
      z[v] = px * dx + py * dy + pz * dz;
    }
    for (let k = 0; k < faces.length; k += 3) {
      const p = faces[k],
        q = faces[k + 1],
        s = faces[k + 2];
      const ax = x[p],
        ay = y[p],
        ab = x[q] - ax,
        ac = y[q] - ay,
        bb = x[s] - ax,
        bc = y[s] - ay;
      const det = ab * bc - bb * ac;
      if (det <= 0.00001) continue;
      const left = Math.max(0, Math.ceil(Math.min(ax, x[q], x[s])));
      const right = Math.min(size - 1, Math.floor(Math.max(ax, x[q], x[s])));
      const top = Math.max(0, Math.ceil(Math.min(ay, y[q], y[s])));
      const bottom = Math.min(size - 1, Math.floor(Math.max(ay, y[q], y[s])));
      for (let row = top; row <= bottom; row++)
        for (let col = left; col <= right; col++) {
          const u = (col - ax) * bc - (row - ay) * bb;
          const v = (row - ay) * ab - (col - ax) * ac;
          if (u < 0 || v < 0 || u + v > det) continue;
          const distance = z[p] + (u * (z[q] - z[p]) + v * (z[s] - z[p])) / det;
          const j = row * size + col;
          if (distance > depth[j]) depth[j] = distance;
        }
    }
    for (let v = 0, k = 0; v < count; v++, k += 3) {
      const cos = dx * directions[k] + dy * directions[k + 1] + dz * directions[k + 2];
      if (cos < 0.015) continue;
      const dist = depth[Math.round(y[v]) * size + Math.round(x[v])] - z[v];
      if (dist * cos > 0.009) occ[v] += (cos * (0.54 + 0.46 / (1 + 3 * dist)) * 4) / samples;
    }
  }
  // Filter within a connected patch only. Thin trim never inherits the
  // occlusion of the deep socket directly behind it.
  const sum = new Float32Array(count),
    weight = new Float32Array(count);
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      c = faces[i + 2];
    sum[a] += occ[b] + occ[c];
    sum[b] += occ[a] + occ[c];
    sum[c] += occ[a] + occ[b];
    weight[a] += 2;
    weight[b] += 2;
    weight[c] += 2;
  }
  for (const { object, start } of parts) {
    const c = object.geometry.attributes.color;
    const type = object.material.name;
    const skin = ['face', 'skin', 'throat'].includes(type);
    const strength = type === 'eyes' ? 0.28 : object.userData.blink ? 0.38 : skin ? 0.882 : 1.013;
    for (let j = 0; j < c.count; j++) {
      const v = start + j;
      const occlusion = occ[v] * 0.62 + (0.38 * sum[v]) / Math.max(1, weight[v]);
      const floor = 0.48 * smooth(0.115, 0, points[3 * v + 1] + 0.99);
      const shade = clamp((1 - strength * occlusion) * (1 - floor), 0.142, 1);
      c.setXYZ(j, c.getX(j) * shade ** (skin ? 0.76 : 0.911), c.getY(j) * shade, c.getZ(j) * shade ** 1.085);
    }
  }
}

module.exports = { bake };
