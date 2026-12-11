import * as THREE from '../../vendor/build/three.module.js';

import { RAPIER } from '../shared/physics.mjs';

const up = new THREE.Vector3(0, 1, 0);
const contactPlaneNormal = new THREE.Vector3(0, 0, 1);
const vector = (x, y, z) => new THREE.Vector3(x, y, z);

function overlayMaterial(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthTest: false, depthWrite: false,
    toneMapped: false, fog: false, side: THREE.DoubleSide,
  });
}

// Draw the measuring spoke and its angular exposure in one pass. One unique
// spoke avoids the quarter-turn symmetry of the old cross. As individual
// angles become unreadable the trail blends into a band with a direction cue.
function wheelMotionMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { phase: { value: 0 }, sweep: { value: 0 }, cue: { value: 0 } },
    transparent: true, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `
      varying vec2 wheelPoint;
      void main() {
        wheelPoint = 2.0 * vec2(uv.y - 0.5, 0.5 - uv.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float phase, sweep, cue;
      varying vec2 wheelPoint;
      const float tau = 6.2831853;
      void main() {
        float radius = length(wheelPoint);
        float edge = max(fwidth(radius), 0.014);
        if (radius < 0.10) discard;
        float angle = atan(wheelPoint.y, wheelPoint.x);
        vec2 axis = vec2(cos(phase), sin(phase));
        float across = abs(dot(wheelPoint, vec2(-axis.y, axis.x)));
        float spoke = (1.0 - smoothstep(0.025, 0.025 + edge, across))
                    * smoothstep(0.10, 0.20, dot(wheelPoint, axis));
        float travel = abs(sweep);
        float blur = smoothstep(1.5707963, 2.7, travel);
        float behind = mod(sign(sweep) * (phase - angle), tau);
        float trail = (1.0 - smoothstep(0.0, max(travel, 0.001), behind))
                    * smoothstep(0.015, 0.12, travel);
        float band = smoothstep(0.65 - edge, 0.65, radius);
        float cueBehind = mod(sign(sweep) * (cue - angle), tau);
        float offset = mod(cueBehind + 3.14159265, tau) - 3.14159265;
        float arrow = 1.0 - smoothstep(0.045, 0.045 + edge, abs(offset - 2.8 * abs(radius - 0.79)));
        float slow = max(spoke, 0.82 * band * trail);
        float wake = 1.0 - smoothstep(0.0, 1.9, cueBehind);
        float fast = band * max(arrow, 0.38 + 0.48 * wake);
        float alpha = mix(slow, fast, blur) * (1.0 - smoothstep(0.92, 0.92 + edge, radius));
        gl_FragColor = vec4(mix(vec3(0.35), vec3(0.88), alpha), alpha);
        #include <colorspace_fragment>
      }`,
  });
}

// The sidewall spoke is edge-on in the chase camera. Follow the same angular
// cue around the tread, with unequal index marks to distinguish successive poses.
function treadMotionMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 radial;
      void main() {
        radial = position.yz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float cue;
      varying vec2 radial;
      void main() {
        float angle = atan(radial.y, radial.x) - cue;
        float mainMark = smoothstep(0.92, 0.98, cos(angle));
        float second = smoothstep(0.95, 0.99, cos(angle - 2.1));
        float third = smoothstep(0.97, 0.995, cos(angle + 1.95));
        float alpha = max(mainMark, max(0.76 * second, 0.55 * third));
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vec3(0.64), alpha);
        #include <colorspace_fragment>
      }`,
  });
}

function mesh(parent, geometry, material, order) {
  const object = new THREE.Mesh(geometry, material);
  object.renderOrder = order;
  parent.add(object);
  return object;
}

function bar(parent, from, to, radius, material, order) {
  const direction = to.clone().sub(from);
  const object = mesh(parent, new THREE.CylinderGeometry(radius, radius, direction.length(), 8), material, order);
  object.position.copy(from).lerp(to, .5);
  object.quaternion.setFromUnitVectors(up, direction.normalize());
  return object;
}

// The symbol faces the viewer, while its centre stays at the physical mass centre.
function massMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.translate(48, 48);
  ctx.fillStyle = '#f4f6f7';
  ctx.strokeStyle = '#1d2125';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 40, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  for (const start of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 37, start, start + Math.PI / 2);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  }));
  marker.scale.setScalar(.28);
  marker.renderOrder = 30;
  return marker;
}

const metersPerNewton = 1 / 4000;
const direction = new THREE.Vector3();
function forceArrow(parent, shaftGeometry, headGeometry, color) {
  const group = new THREE.Group();
  parent.add(group);
  const material = overlayMaterial(color);
  const shaft = mesh(group, shaftGeometry, material, 27);
  const head = mesh(group, headGeometry, material, 28);
  return { group, shaft, head };
}

function showForce({ group, shaft, head }, force) {
  const length = force.length() * metersPerNewton;
  group.visible = length > .008;
  if (!group.visible) return;
  group.quaternion.setFromUnitVectors(up, direction.copy(force).normalize());
  const headLength = Math.min(.13, .35 * length);
  shaft.scale.y = length - headLength;
  shaft.position.y = shaft.scale.y / 2;
  head.scale.set(Math.min(.055, headLength / 2), headLength, Math.min(.055, headLength / 2));
  head.position.y = length - headLength / 2;
}

class Coil extends THREE.Curve {
  constructor(restLength) {
    super();
    this.restLength = restLength;
  }

  getPoint(t, target = new THREE.Vector3()) {
    const angle = t * 8 * Math.PI;
    return target.set(.071 * Math.cos(angle), -this.restLength * (.09 + .82 * t), .071 * Math.sin(angle));
  }
}

export class VehicleSkeleton {
  constructor(car, { originHeight, radius, restLength, wheels }) {
    this.restLength = restLength;
    this.size = new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3());
    this.bodyMeshes = [];
    car.traverse(node => {
      if (node.isMesh) this.bodyMeshes.push({ node, material: node.material, shadow: node.castShadow });
    });
    this.shell = new THREE.MeshBasicMaterial({
      color: '#a9b2b9', transparent: true, opacity: .14, depthWrite: false, fog: false, toneMapped: false,
    });
    this.groundRay = new RAPIER.Ray(new THREE.Vector3(), vector(0, -1, 0));
    this.viewDirection = new THREE.Vector3();
    this.viewPosition = new THREE.Vector3();
    this.ghost = false;
    this.chassis = new THREE.Group();
    this.chassis.name = 'Vehicle skeleton';
    this.chassis.position.y = originHeight;
    car.add(this.chassis);
    this.contacts = new THREE.Group();

    const pale = overlayMaterial('#e3e8eb');
    const dim = overlayMaterial('#adb8c0', .75);
    const tint = overlayMaterial('#adb8c0', .07);
    const outline = overlayMaterial('#252a2f', .9);
    const shaftGeometry = new THREE.CylinderGeometry(.018, .018, 1, 8);
    const headGeometry = new THREE.ConeGeometry(1, 1, 12);
    const circle = new THREE.TorusGeometry(radius, .014, 6, 40).rotateY(Math.PI / 2);
    const border = new THREE.TorusGeometry(radius, .022, 6, 40).rotateY(Math.PI / 2);
    const plane = new THREE.CircleGeometry(radius, 40).rotateY(Math.PI / 2);
    const tread = new THREE.CylinderGeometry(radius, radius, 1, 40, 1, true).rotateZ(Math.PI / 2);
    const coil = new THREE.TubeGeometry(new Coil(restLength), 64, .010, 7, false);
    const footprint = new THREE.RingGeometry(.092, .131, 24);
    const anchors = wheels.map(({ x, y = 0, z }) => vector(x, y, z));
    this.liftArrows = [0, 2].map(i => {
      const arrow = forceArrow(this.chassis, shaftGeometry, headGeometry, '#c2e4a7');
      arrow.group.position.z = (wheels[i].z + wheels[i+1].z) / 2;
      return arrow;
    });

    for (const [left, right] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
      bar(this.chassis, anchors[left], anchors[right], .012, dim, 21);
    }
    this.centerOfMass = massMarker();
    this.chassis.add(this.centerOfMass);
    this.plumb = mesh(this.contacts, new THREE.CylinderGeometry(.009, .009, 1, 8), pale, 24);
    this.plumbFoot = mesh(this.contacts, footprint, pale, 24);

    this.wheels = anchors.map((anchor, index) => {
      const corner = new THREE.Group();
      corner.position.copy(anchor);
      this.chassis.add(corner);

      const suspension = new THREE.Group();
      corner.add(suspension);
      bar(suspension, vector(0, 0, 0), vector(0, -restLength, 0), .023, dim, 22);
      const spring = mesh(suspension, coil, overlayMaterial('#d3dbe0'), 23);

      const hub = new THREE.Group();
      corner.add(hub);
      mesh(hub, plane, tint, 21);
      mesh(hub, border, outline, 22);
      const rim = overlayMaterial('#dce3e8');
      const width = wheels[index].width ?? .20;
      for (const sign of [-1, 1]) {
        mesh(hub, circle, rim, 23).position.x = sign * width / 2;
        bar(hub, vector(-width / 2, 0, sign * radius), vector(width / 2, 0, sign * radius), .012, rim, 23);
      }
      bar(hub, vector(-.12, 0, 0), vector(.12, 0, 0), .018, pale, 24);
      const motion = mesh(hub, plane, wheelMotionMaterial(), 24);
      const treadMarks = mesh(hub, tread, treadMotionMaterial(motion.material.uniforms), 25);
      treadMarks.scale.x = wheels[index].width ?? .20;
      const radialScale = (wheels[index].radius ?? radius) / radius;
      hub.scale.set(1, radialScale, radialScale);

      const contact = mesh(this.contacts, footprint, rim, 24);
      const forces = new THREE.Group();
      this.contacts.add(forces);
      const fx = forceArrow(forces, shaftGeometry, headGeometry, '#69c9f0');
      const fy = forceArrow(forces, shaftGeometry, headGeometry, '#f1a779');
      return { suspension, spring, hub, motion, contact, rim, forces, fx, fy };
    });
    car.traverse(node => node.layers.enable(1));
    this.contacts.traverse(node => node.layers.enable(1));
  }

  setVisible(visible, ghost = visible) {
    if (this.ghost !== ghost) {
      for (const { node, material, shadow } of this.bodyMeshes) {
        node.material = ghost ? this.shell : material;
        node.castShadow = ghost ? false : shadow;
      }
      this.ghost = ghost;
    }
    this.chassis.visible = this.contacts.visible = visible;
  }

  sync(vehicle, pose, camera, selected, showForces, frameSeconds = 0, showAirflow = false) {
    if (!this.chassis.visible) return;
    const aero = vehicle.dynamics.aero;
    showForce(this.liftArrows[0], this.viewPosition.set(0, showAirflow ? aero.frontLift : 0, 0));
    showForce(this.liftArrows[1], this.viewPosition.set(0, showAirflow ? aero.rearLift : 0, 0));
    this.centerOfMass.position.copy(vehicle.chassis.localCom());
    const origin = this.groundRay.origin.copy(this.centerOfMass.position).applyQuaternion(pose.rotation);
    origin.x += pose.x;
    origin.y += pose.y;
    origin.z += pose.z;
    const hit = vehicle.world.castRayAndGetNormal(this.groundRay, 20, true, undefined, undefined, undefined, vehicle.chassis);
    this.centerHeight = hit?.timeOfImpact ?? null;
    this.plumb.visible = this.plumbFoot.visible = this.centerHeight !== null;
    if (hit) {
      this.plumb.scale.y = hit.timeOfImpact;
      this.plumb.position.copy(origin);
      this.plumb.position.y -= hit.timeOfImpact / 2;
      this.plumbFoot.position.copy(origin);
      this.plumbFoot.position.y -= hit.timeOfImpact;
      this.plumbFoot.quaternion.setFromUnitVectors(contactPlaneNormal, hit.normal);
    }
    camera.getWorldDirection(this.viewDirection);
    for (const [index, { suspension, spring, hub, motion, contact, rim, forces, fx, fy }] of this.wheels.entries()) {
      const wheel = pose.wheelState[index];
      suspension.scale.y = wheel.length / this.restLength;
      hub.position.y = -wheel.length;
      hub.rotation.y = wheel.steering;
      const { phase, sweep, cue } = motion.material.uniforms;
      phase.value = wheel.rotation;
      sweep.value = -wheel.omega * frameSeconds;
      // Only the direction arrow is display-rate limited. At most a quarter
      // turn per frame keeps it moving forward even at exact strobe speeds.
      const quarterTurn = Math.PI / 2;
      cue.value = Math.abs(sweep.value) <= quarterTurn ? phase.value
        : (cue.value + Math.sign(sweep.value) * quarterTurn) % (2 * Math.PI);

      const depth = this.viewPosition.copy(hub.parent.position).applyQuaternion(pose.rotation).dot(this.viewDirection);
      rim.color.set(index === selected ? '#ffd270' : '#dce3e8');
      rim.opacity = index === selected ? 1 : THREE.MathUtils.clamp(.82 - depth * .28, .36, 1);
      spring.material.opacity = THREE.MathUtils.clamp(.7 - depth * .32, .2, .9);
      forces.visible = showForces && wheel.contact;
      contact.visible = wheel.contact;
      if (!wheel.contact) continue;
      contact.position.copy(wheel.point).addScaledVector(wheel.normal, .012);
      contact.quaternion.setFromUnitVectors(contactPlaneNormal, wheel.normal);
      if (forces.visible) {
        forces.position.copy(contact.position);
        showForce(fx, wheel.fx);
        showForce(fy, wheel.fy);
      }
    }
  }
}
