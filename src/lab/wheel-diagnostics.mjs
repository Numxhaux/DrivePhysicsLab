import { MathUtils, Vector3 } from '../../vendor/build/three.module.js';

const projected = new Vector3();
const { clamp, radToDeg } = MathUtils;
const byId = id => document.getElementById(id);

// Take the shorter angle to the rolling axis in reverse, keeping rightward slip positive.
export function hubSlipAngle(wheel, rotation, heading = new Vector3(), side = new Vector3()) {
  if (!wheel.contact) return null;
  heading.set(-Math.sin(wheel.steering), 0, -Math.cos(wheel.steering))
    .applyQuaternion(rotation).projectOnPlane(wheel.normal);
  if (heading.lengthSq() < 1e-6) return null;
  heading.normalize();
  side.crossVectors(heading, wheel.normal);
  const along = wheel.travel.dot(heading), across = wheel.travel.dot(side);
  if (Math.hypot(along, across) < 1) return null;
  if (along < 0) heading.negate();
  return Math.atan2(across, Math.abs(along));
}

function project(point, camera, width, height) {
  projected.copy(point).project(camera);
  projected.x = (1 + projected.x) * width / 2;
  projected.y = (1 - projected.y) * height / 2;
  return projected;
}

function visible(group, value) {
  group.setAttribute('visibility', value ? 'visible' : 'hidden');
}

export class WheelDiagnostics {
  constructor() {
    this.overlay = byId('wheel-overlay');
    this.arc = byId('wheel-slip-arc');
    [this.axisRay, this.travelRay, this.angleArc, this.angleText] = this.arc.children;
    this.loads = byId('wheel-load-bars');
    this.bars = Array.from(this.loads.children, group => {
      const [leader, bar, label] = group.children;
      return { group, leader, bar, label };
    });
    this.worldPoint = new Vector3();
    this.heading = new Vector3();
    this.side = new Vector3();
    this.plot = byId('grip-plot');
    this.limit = byId('grip-limit');
    this.dot = byId('grip-point');
    this.scale = byId('grip-scale');
    this.gripWheel = byId('grip-wheel');
    this.usage = byId('grip-use');
    this.forceCells = ['grip-fx', 'grip-limit-x', 'grip-fy', 'grip-limit-y'].map(byId);
  }

  draw(pose, camera, top, index, withLoads, width, height) {
    const wheel = pose.wheelState[index];
    const { heading, side } = this;
    const angle = top ? hubSlipAngle(wheel, pose.rotation, heading, side) : null;
    visible(this.arc, angle !== null);
    if (angle !== null) {
      const origin = project(wheel.hub, camera, width, height);
      const x = origin.x, y = origin.y;
      const metersPerPixel = (camera.top - camera.bottom) / height;
      const length = clamp(.9 / metersPerPixel, 43, 82) * metersPerPixel;
      const pointAt = (a, r) => {
        this.worldPoint.copy(wheel.hub).addScaledVector(heading, r * Math.cos(a)).addScaledVector(side, r * Math.sin(a));
        return project(this.worldPoint, camera, width, height);
      };
      const coords = point => point.x.toFixed(1) + ' ' + point.y.toFixed(1);
      const start = 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L';
      this.axisRay.setAttribute('d', start + coords(pointAt(0, length * .85)));
      this.travelRay.setAttribute('d', start + coords(pointAt(angle, length)));
      let arc = '';
      for (let i = 0; i <= 12; i++) {
        arc += (i ? 'L' : 'M') + coords(pointAt(angle * i / 12, length * .68));
      }
      this.angleArc.setAttribute('d', arc);
      const label = pointAt(angle / 2, length + 13 * metersPerPixel);
      this.angleText.setAttribute('x', clamp(label.x, 30, width - 30));
      this.angleText.setAttribute('y', clamp(label.y, 15, height - 8));
      this.angleText.textContent = 'α ' + radToDeg(angle).toFixed(1) + '°';
    }

    visible(this.loads, withLoads);
    if (!withLoads) return;
    for (const [i, { group, leader, bar, label }] of this.bars.entries()) {
      const w = pose.wheelState[i];
      const p = project(w.contact ? w.point : w.hub, camera, width, height);
      const inView = Math.abs(p.z) <= 1 && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
      visible(group, inView);
      if (!inView) continue;
      // Alternate the two wheels on an axle so they remain readable in side elevation.
      const sign = i % 2 ? 1 : -1;
      const offset = sign * 23;
      const barHeight = w.load / 250; // 4 display pixels per kN, shared across all wheels.
      group.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')');
      leader.setAttribute('d', 'M0 0l' + offset + ' 7h' + sign * 7);
      bar.setAttribute('x', offset - 2.5);
      bar.setAttribute('y', 7 - barHeight);
      bar.setAttribute('height', barHeight);
      label.setAttribute('text-anchor', sign > 0 ? 'start' : 'end');
      label.setAttribute('x', offset + 6 * sign);
      label.setAttribute('y', 4);
      label.textContent = (w.load / 1000).toFixed(1) + ' kN';
    }
  }

  updateGrip(wheel, mass, gravity, name) {
    if (this.plot.hidden) return;
    const { longitudinalForce: fx, lateralForce: fy, gripLimit: capX, lateralGripLimit: capY } = wheel;
    const valid = wheel.contact && capX > 0 && capY > 0;
    this.gripWheel.textContent = name;
    visible(this.limit, valid);
    visible(this.dot, valid);
    const readings = [fx, capX, fy, capY];
    this.forceCells.forEach((cell, i) => {
      cell.textContent = valid ? (readings[i] / 1000).toFixed(2) + ' kN' : '–';
    });
    if (!valid) {
      this.scale.textContent = '';
      this.usage.textContent = wheel.contact ? 'Yuk yo‘q' : 'Kontakt yo‘q';
      return;
    }
    // Equal kN on both axes cover equal distances. Keep the scale stable as wheel load changes.
    const fullScale = Math.ceil(Math.max(mass * gravity * .4, capX, capY, Math.abs(fx), Math.abs(fy)) / 1000) * 1000;
    const scale = 52 / fullScale;
    this.limit.setAttribute('rx', capY * scale);
    this.limit.setAttribute('ry', capX * scale);
    this.dot.setAttribute('cx', fy * scale);
    this.dot.setAttribute('cy', -fx * scale);
    this.scale.textContent = '±' + fullScale / 1000 + ' kN';
    this.usage.textContent = 'Ilashishdan foydalanish ' + Math.round(100 * Math.hypot(fx / capX, fy / capY)) + '%';
  }
}
