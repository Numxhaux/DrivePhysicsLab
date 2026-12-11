// A 2D, incompressible, irrotational exterior flow. The streamfunction is
// constant on the body (no penetration); the distant boundaries carry uniform flow.
export class AirflowField {
  constructor(mask, ground) {
    const pad = 36;
    this.cell = mask.cell;
    this.cols = mask.cols + 2 * pad;
    this.rows = mask.rows + (ground ? pad + 1 : 2 * pad);
    this.uMin = mask.uMin + (.5 - pad) * mask.cell;
    this.vMin = ground ? 0 : mask.vMin + (.5 - pad) * mask.cell;
    this.solid = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < mask.rows; j++) {
      this.solid.set(mask.solid.subarray(j * mask.cols, (j + 1) * mask.cols), (j + (ground ? 1 : pad)) * this.cols + pad);
    }
    this.longitudinal = this.solve(1, 0);
    this.crosswind = ground ? null : this.solve(0, 1);
  }

  solve(u, v) {
    const { cols, rows, cell, solid } = this;
    const psi = new Float64Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (!solid[k]) psi[k] = u * (this.vMin + j * cell) - v * (this.uMin + i * cell);
      }
    }
    // Successive over-relaxation. The basis fields are solved once for a vehicle,
    // then superposed for any horizontal incidence during the drive.
    for (let iteration = 0; iteration < 520; iteration++) {
      let change = 0;
      for (let j = 1; j < rows - 1; j++) {
        for (let i = 1, k = j * cols + 1; i < cols - 1; i++, k++) {
          if (solid[k]) continue;
          const delta = .47 * (psi[k-1] + psi[k+1] + psi[k-cols] + psi[k+cols] - 4 * psi[k]);
          psi[k] += delta;
          change = Math.max(change, Math.abs(delta));
        }
      }
      if (change < cell * .0001) break;
    }
    return psi;
  }

  velocity(u, v, du, dv, out) {
    const x = (u - this.uMin) / this.cell, y = (v - this.vMin) / this.cell;
    const i = Math.floor(x), j = Math.floor(y);
    if (i < 0 || j < 0 || i + 1 >= this.cols || j + 1 >= this.rows) return false;
    const k = j * this.cols + i, top = k + this.cols;
    if (this.solid[k] || this.solid[k+1] || this.solid[top] || this.solid[top+1]) return false;
    const a = this.longitudinal, b = this.crosswind;
    const p00 = du * a[k] + (b ? dv * b[k] : 0), p10 = du * a[k+1] + (b ? dv * b[k+1] : 0);
    const p01 = du * a[top] + (b ? dv * b[top] : 0), p11 = du * a[top+1] + (b ? dv * b[top+1] : 0);
    const tx = x - i, ty = y - j;
    out.u = ((1 - tx) * (p01 - p00) + tx * (p11 - p10)) / this.cell;
    out.v = -((1 - ty) * (p10 - p00) + ty * (p11 - p01)) / this.cell;
    return true;
  }

  trace(u, v, du, dv, length) {
    const path = [], velocity = { u: 0, v: 0 };
    const step = this.cell * .65;
    let time = 0;
    for (let travelled = 0; travelled < length; travelled += step) {
      if (!this.velocity(u, v, du, dv, velocity)) break;
      const speed = Math.hypot(velocity.u, velocity.v);
      if (speed < .025) break;
      path.push({ u, v, time });
      const half = step / (2 * speed);
      if (!this.velocity(u + velocity.u * half, v + velocity.v * half, du, dv, velocity)) break;
      const midSpeed = Math.hypot(velocity.u, velocity.v);
      if (midSpeed < .025) break;
      const dt = step / midSpeed;
      u += velocity.u * dt;
      v += velocity.v * dt;
      time += dt;
    }
    return path;
  }
}
