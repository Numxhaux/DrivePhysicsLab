import assert from 'node:assert/strict';
import { Group } from '../vendor/build/three.module.js';
import { AirflowField } from '../src/lab/airflow-field.mjs';
import { LabAirflow } from '../src/lab/lab-airflow.mjs';

// Independent analytic benchmark: potential flow outside a circular cylinder.
const cols = 33, cell = .03, radius = .42, min = -cols * cell / 2;
const solid = Uint8Array.from({ length: cols * cols }, (_, index) => {
  const x = min + (index % cols + .5) * cell;
  const y = min + (Math.floor(index / cols) + .5) * cell;
  return Math.hypot(x, y) <= radius;
});
const field = new AirflowField({ cols, rows: cols, cell, uMin: min, vMin: min, solid }, false);
const sample = {};
assert.equal(field.velocity(0, 0, 1, 0, sample), false);
for (const sign of [-1, 1]) {
  for (const [u, v, expected] of [[-.7, 0, .64], [0, .7, 1.36], [0, -.7, 1.36]]) {
    assert(field.velocity(u, v, sign, 0, sample));
    assert(Math.abs(sample.u - sign * expected) < .1 * expected);
    assert(Math.abs(sample.v) < .03);
  }
}
const lateral = field.trace(0, -1.1, 0, 1, 2);
assert(lateral.length > 10 && lateral.at(-1).v > lateral[0].v);
for (const point of lateral) assert(Math.hypot(point.u, point.v) > radius);
console.log('Cylinder velocity, reversed incidence, crosswind and no penetration passed.');

// In uniform air the rendered markers must travel at the projected air velocity.
const empty = { cols: 72, rows: 36, cell: .065, uMin: -2.34, vMin: -1.17, solid: new Uint8Array(72 * 36) };
const airflow = new LabAirflow(new Group(), { plan: empty, side: { ...empty, vMin: 0 }, height: 1.5 });
const dt = 1 / 120;
for (const [mode, plane] of [['top', airflow.plan], ['side', airflow.side]]) {
  airflow.update({ x: 6, z: 8 }, mode, 0, true);
  const lines = plane.lines.geometry, markers = plane.markers.geometry;
  const { positions } = plane;
  for (const speed of [10, 30, 60]) {
    const air = { x: .6 * speed, z: .8 * speed };
    const x = positions.getX(0), z = positions.getZ(0);
    airflow.update(air, mode, dt, true);
    assert(Math.abs(positions.getX(0) - x - (mode === 'top' ? air.x * dt : 0)) < 1e-6);
    assert(Math.abs(positions.getZ(0) - z - air.z * dt) < 1e-6);
    assert.equal(plane.lines.geometry, lines);
    assert.equal(plane.markers.geometry, markers);
    const revision = positions.version;
    airflow.update(air, mode, 0, true);
    assert.equal(positions.version, revision);
  }
}
console.log('Marker travel matches the projected air velocity without rebuilding geometry.');
