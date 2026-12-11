import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from '../vendor/build/three.module.js';
import { VehicleInterpolation } from '../src/lab/vehicle-interpolation.mjs';
import { hubSlipAngle } from '../src/lab/wheel-diagnostics.mjs';

const dt = 1 / 120;
const speed = 10 / 3.6;
const up = new Vector3(0, 1, 0);
const cabin = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

function makeCar() {
  return {
    x: 0, y: 0, z: 0, rotation: new Quaternion(), steer: 0, shake: 0,
    geometry: { wheels: Array.from({ length: 4 }, () => ({ x: 1, z: -1 })) },
    wheelState: Array.from({ length: 4 }, () => ({ length: .3, steering: 0, rotation: 0 })),
    dynamics: { wheels: Array.from({ length: 4 }, () => ({
      omega: 0, load: 3200, contactPoint: new Vector3(), contactNormal: up,
    })) },
  };
}

// Uniform travel must stay uniform even on frames with no tick or several ticks.
for (const fps of [30, 60, 90, 144]) {
  const car = makeCar(), history = new VehicleInterpolation();
  history.reset(car, cabin, 0);
  let time = 0, accumulator = 0;
  for (let frame = 1; frame <= 2 * fps; frame++) {
    accumulator += 1 / fps;
    while (accumulator >= dt) {
      time += dt;
      car.z = -time * speed;
      for (const wheel of car.dynamics.wheels) wheel.contactPoint.z = car.z;
      history.push(car, cabin, time, dt);
      accumulator -= dt;
    }
    const pose = history.sample(accumulator / dt);
    const expected = Math.max(0, frame / fps - dt);
    near(pose.time, expected);
    near(pose.z, -speed * expected);
    for (const wheel of pose.wheelState) {
      near(wheel.point.z, pose.z);
      near(wheel.hub.z, pose.z - 1);
      if (pose.time >= dt) near(wheel.travel.z, -speed);
    }
  }
}

// The arch can require more clearance at an intermediate steering angle.
{
  const car = makeCar(), history = new VehicleInterpolation();
  car.geometry.wheels[0].archLengths = [.1, .25, .1];
  Object.assign(car.wheelState[0], { length: .2, steering: -Math.PI / 36 });
  history.reset(car, cabin, 0);
  car.wheelState[0].steering *= -1;
  history.push(car, cabin, dt, dt);
  const wheel = history.sample(.5).wheelState[0];
  near(wheel.length, .25);
  near(wheel.hub.y, -.25);
}

const car = makeCar(), history = new VehicleInterpolation();
const tire = car.dynamics.wheels[0];
tire.contactForward = new Vector3(-.6, 0, -.8);
tire.longitudinalForce = 2000;
tire.lateralForce = -1000;
car.rotation.setFromAxisAngle(up, Math.PI - .05);
history.reset(car, cabin, 0);
car.rotation.setFromAxisAngle(up, -Math.PI + .05);
car.wheelState[0].length = .2;
car.wheelState[0].steering = .4;
car.steer = .4;
for (const [i, dynamics] of car.dynamics.wheels.entries()) {
  dynamics.omega = i % 2 === 0 ? 980 : -980;
  car.wheelState[i].rotation = (-dynamics.omega * dt) % (2 * Math.PI);
}
car.dynamics.wheels[0].contactPoint = null;
history.push(car, { ...cabin, pitch: .12 }, dt, dt);
assert.equal(history.sample(.25).wheelState[0].contact, true);
assert.deepEqual(history.pose.wheelState[0].fx.toArray(), [-1200, 0, -1600]);
near(history.pose.wheelState[0].fy.x, -800);
near(history.pose.wheelState[0].fy.z, 600);
const mid = history.sample(.5);
near(Math.abs(mid.yaw), Math.PI);
near(mid.steer, .2);
near(mid.cabin.pitch, .06);
near(mid.wheelState[0].length, .25);
near(mid.wheelState[0].steering, .2);
assert.equal(mid.wheelState[0].contact, false);
near(mid.wheelState[0].load, 0);
near(mid.wheelState[0].travel.length(), 0);
near(mid.wheelState[0].fx.length() + mid.wheelState[0].fy.length(), 0);
for (const [i, wheel] of mid.wheelState.entries()) {
  const expected = -car.dynamics.wheels[i].omega * dt / 2;
  near(wheel.omega, car.dynamics.wheels[i].omega / 2);
  near(Math.cos(wheel.rotation), Math.cos(expected));
  near(Math.sin(wheel.rotation), Math.sin(expected));
}
car.dynamics.wheels[0].contactPoint = new Vector3(32, 0, 14);
history.push(car, cabin, 2 * dt, dt);
assert.equal(history.sample(.25).wheelState[0].contact, false);
assert.deepEqual(history.sample(.75).wheelState[0].point, car.dynamics.wheels[0].contactPoint);
near(history.pose.wheelState[0].load, 3200);
near(history.pose.wheelState[0].travel.length(), 0);
car.z = 65;
history.reset(car, cabin, 2 * dt);
for (const alpha of [0, .5, 1]) near(history.sample(alpha).z, 65);

const bank = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), .25);
const probe = { contact: true, steering: 0, normal: up.clone().applyQuaternion(bank), travel: new Vector3() };
for (const longitudinal of [-10, 10]) {
  for (const lateral of [-2, 2]) {
    probe.travel.set(lateral, 4, longitudinal).applyQuaternion(bank);
    near(hubSlipAngle(probe, bank), Math.atan2(lateral, 10));
  }
}
probe.travel.set(0, 0, -12).applyQuaternion(bank);
probe.steering = .3;
near(hubSlipAngle(probe, bank), .3);
probe.travel.set(0, 0, -.5);
assert.equal(hubSlipAngle(probe, bank), null);
probe.travel.set(0, 0, -12);
probe.contact = false;
assert.equal(hubSlipAngle(probe, bank), null);
console.log('Vehicle interpolation passed at 30, 60, 90 and 144 FPS.');
