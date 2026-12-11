import * as THREE from '../../vendor/build/three.module.js';
import { AirflowField } from './airflow-field.mjs';

const streamCount = 8;
const redrawAngle = Math.PI / 45;
const redrawInterval = .1;
const arrow = [
  // Distance along the streamline, lateral offset and opacity.
  [-.31, 0, 0],
  [-.105, .02, .55], [-.105, -.02, .55],
  [-.14, .063, .86], [-.14, -.063, .86],
  [-.075, 0, .95], [0, 0, 1],
];
const arrowFaces = [0, 1, 2, 1, 5, 2, 3, 5, 6, 5, 4, 6];
const overlay = { transparent: true, vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false };

function endFade(progress) {
  const smooth = THREE.MathUtils.smoothstep;
  return smooth(progress, 0, .14) * (1 - smooth(progress, .86, 1));
}

class FlowPlane {
  constructor(mask, elevation, height) {
    this.mask = mask;
    this.elevation = elevation;
    this.centerHeight = .46 * height;
    this.height = height;
    this.group = new THREE.Group();
    this.paths = [];
    this.angle = Infinity;
    this.phase = 0;
    this.sinceRedraw = 0;
    this.tint = new THREE.Color(elevation ? '#81bbdf' : '#76c9bf');
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(overlay));
    this.lines.renderOrder = 18;
    this.lines.layers.enable(1);

    const count = streamCount * arrow.length;
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colors = new THREE.BufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(Array.from({ length: streamCount }, (_, i) => arrowFaces.map(index => i * arrow.length + index)).flat());
    geometry.setDrawRange(0, 0);
    const highlight = new THREE.Color(elevation ? '#e1f5ff' : '#e1fff7');
    for (let i = 0; i < count; i++) {
      const color = i % arrow.length < 3 ? this.tint : highlight;
      this.colors.setXYZW(i, color.r, color.g, color.b, 0);
    }
    this.markers = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ ...overlay, side: THREE.DoubleSide, forceSinglePass: true }));
    this.markers.frustumCulled = false;
    this.markers.renderOrder = 19;
    this.markers.layers.enable(1);
    this.group.add(this.lines, this.markers);
  }

  rebuild(du, dv) {
    this.field ??= new AirflowField(this.mask, this.elevation);
    const halfL = this.mask.cols * this.mask.cell / 2;
    const halfW = this.mask.rows * this.mask.cell / 2;
    const upstream = Math.abs(du) * halfL + Math.abs(dv) * halfW + .72;
    const span = Math.abs(dv) * halfL + Math.abs(du) * halfW + .42;
    const positions = [], colors = [], indices = [];
    this.paths = [];
    for (let i = 0; i < streamCount; i++) {
      const spread = (i + .5) / streamCount;
      const offset = this.elevation ? .12 + i / (streamCount - 1) * (this.height + .42) : (2 * spread - 1) * span;
      const u = -du * upstream - dv * offset;
      const v = this.elevation ? offset : -dv * upstream + du * offset;
      const path = this.field.trace(u, v, du, dv, 2 * upstream + span + .8);
      if (path.length < 2) continue;
      this.paths.push(path);
      const last = path.length - 1, duration = path[last].time;
      const opacity = .62 - .24 * (this.elevation ? spread : Math.abs(2 * spread - 1));
      const { r, g, b } = this.tint;
      for (let k = 0; ; k = Math.min(k + 2, last)) {
        const point = path[k], index = positions.length / 3;
        positions.push(this.elevation ? 0 : point.v, this.elevation ? point.v : this.centerHeight, point.u);
        colors.push(r, g, b, opacity * endFade(point.time / duration));
        if (k === last) break;
        indices.push(index, index + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    this.lines.geometry.dispose();
    this.lines.geometry = geometry;
    this.markers.geometry.setDrawRange(0, this.paths.length * arrowFaces.length);
  }

  moveMarkers() {
    for (const [i, path] of this.paths.entries()) {
      let lo = 0, hi = path.length - 1;
      const duration = path[hi].time;
      const time = (this.phase + i * duration * .382) % duration;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (path[mid].time <= time) lo = mid;
        else hi = mid;
      }
      const a = path[lo], b = path[hi];
      const fraction = (time - a.time) / (b.time - a.time);
      const u = THREE.MathUtils.lerp(a.u, b.u, fraction);
      const v = THREE.MathUtils.lerp(a.v, b.v, fraction);
      const length = Math.hypot(b.u - a.u, b.v - a.v);
      const du = (b.u - a.u) / length, dv = (b.v - a.v) / length;
      const fade = endFade(time / duration);
      for (const [j, [along, across, opacity]] of arrow.entries()) {
        const index = i * arrow.length + j;
        const x = u + along * du - across * dv;
        const y = v + along * dv + across * du;
        this.positions.setXYZ(index, this.elevation ? 0 : y, this.elevation ? y : this.centerHeight, x);
        this.colors.setW(index, opacity * fade);
      }
    }
    this.positions.needsUpdate = true;
    this.colors.needsUpdate = true;
  }

  update(u, v, dt, enabled) {
    const speed = Math.hypot(u, v);
    this.group.visible = enabled && speed >= .2;
    if (!this.group.visible) return;
    const angle = Math.atan2(v, u), change = angle - this.angle;
    const turn = Math.abs(Math.atan2(Math.sin(change), Math.cos(change)));
    this.sinceRedraw += dt;
    const redraw = !Number.isFinite(turn) || turn > redrawAngle && (this.sinceRedraw >= redrawInterval || !dt);
    if (redraw) {
      this.rebuild(u / speed, v / speed);
      this.angle = angle;
      this.sinceRedraw = 0;
    }
    // The streamline times are computed at unit incoming speed.
    this.phase += speed * dt;
    if (dt || redraw) this.moveMarkers();
  }
}

export class LabAirflow {
  constructor(root, shape) {
    this.plan = new FlowPlane(shape.plan, false, shape.height);
    this.side = new FlowPlane(shape.side, true, shape.height);
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.add(this.plan.group, this.side.group);
    root.add(this.group);
  }

  update(air, mode, dt, enabled) {
    this.group.visible = enabled;
    if (!enabled) return;
    this.plan.update(air.z, air.x, dt, mode !== 'side');
    this.side.update(air.z, 0, dt, mode !== 'top');
  }
}
