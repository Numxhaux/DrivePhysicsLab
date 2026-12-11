import * as THREE from '../../vendor/build/three.module.js';
import { RAPIER } from '../shared/physics.mjs';

export const LIMITS = { left: -63, right: 63, near: 66, far: -103 };
export const ROLLOVER_STATION = { name: 'Yon qiyalik', label: 'ROLL TEST', x: 49, y: 0, z: 20 };
export const ROLLOVER_CURB = { width: .32, height: .44, depth: 14, x: ROLLOVER_STATION.x + 2.65, z: 1 };
export const STATIONS = [
  { name: 'To‘g‘ri yo‘l', label: 'STRAIGHT', x: -5, y: 0, z: 26 },
  { name: 'Slalom', label: 'SLALOM', x: 15, y: 0, z: 26 },
  { name: 'Notekis yo‘l', label: 'BUMPS', x: 35, y: 0, z: 26 },
  { name: 'Rampa', label: 'RAMP', x: -28, y: 0, z: 26 },
  ROLLOVER_STATION,
];
export const OPEN_PAD_LIMITS = { left: -600, right: 600, near: 600, far: -600 };
export const OPEN_PAD_STATIONS = [
  { name: 'Tezlanish starti', x: 0, y: 0, z: 120 },
  { name: 'Maydon markazi', x: 0, y: 0, z: 0 },
];

export function rolloverBankGeometry() {
  const crossSection = [[-3.4, 0], [-3, 1], [-.57, 1], [.78, 0], [3.1, 0]];
  const profile = [[12, 0], [4, 1.8], [-3, 1.8], [-5, 0]];
  const vertices = profile.flatMap(([z, rise]) => crossSection.flatMap(([x, ratio]) =>
    [ROLLOVER_STATION.x + x, .008 + rise * ratio, z]));
  const indices = [];
  const columns = crossSection.length;
  for (let row = 0; row < profile.length - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const a = row * columns + column, b = a + columns;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

const solid = (color, roughness = .85) => new THREE.MeshStandardMaterial({ color, roughness });
const sunDirection = new THREE.Vector3(-.65, .44, -.42).normalize();

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function surfaceTexture(renderer, base, scale, seed) {
  const random = seededRandom(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(256, 256);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const noise = (random() - .5) * scale;
    for (let c = 0; c < 3; c++) pixels.data[i + c] = base[c] + noise;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  for (let i = 0; i < 2300; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff27' : '#00000040';
    ctx.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function skyDome() {
  return new THREE.Mesh(new THREE.SphereGeometry(560, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sun: { value: sunDirection },
      zenith: { value: new THREE.Color('#7095b6') },
      horizon: { value: new THREE.Color('#d5c8aa') },
      haze: { value: new THREE.Color('#fff1cb') },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 sun, zenith, horizon, haze;
      varying vec3 direction;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      void main() {
        vec3 ray=normalize(direction);
        float up=max(ray.y,0.0), facing=max(dot(ray,sun),0.0);
        vec3 color=mix(horizon,zenith,smoothstep(-.04,.43,up));
        vec2 layer=ray.xz/(.2+up)*3.2;
        float clouds=noise(layer)*.6+noise(layer*2.1)*.27+noise(layer*4.0)*.13;
        float coverage=smoothstep(.56,.78,clouds)*smoothstep(.035,.18,up);
        color=mix(color,haze,coverage*.62);
        color+=haze*(pow(facing,12.0)*.22+pow(facing,108.0)*.47+smoothstep(.99962,.99978,facing)*3.0);
        gl_FragColor=vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

function hills(scene, texture) {
  const geometry = new THREE.PlaneGeometry(920, 920, 115, 115);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  const low = new THREE.Color('#a79574');
  const high = new THREE.Color('#686e5d');
  const uv = geometry.attributes.uv;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const distance = Math.max(Math.abs(x) * 1.12, Math.abs(z + 10) * .88);
    const rise = THREE.MathUtils.smoothstep(distance, 104, 272);
    const ridges = 13 + 11 * Math.sin(x * .031 + z * .014)
      + 10 * Math.cos(z * .025 - x * .017) + 5 * Math.sin(z * .076 + x * .084);
    const height = Math.max(0, ridges) * rise;
    positions.setY(i, -.16 + height);
    color.copy(low).lerp(high, Math.min(.92, rise * .55 + height * .014));
    colors.push(color.r, color.g, color.b);
    uv.setXY(i, x / 6, z / 6);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const terrain = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xffffff, map: texture, vertexColors: true, roughness: 1,
  }));
  terrain.receiveShadow = true;
  scene.add(terrain);
}

function sign(parent, text, width, height, x, y, z, { color = '#dfef69', ground = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ground) {
    ctx.fillStyle = '#202722';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 13, 128);
  }
  ctx.fillStyle = color;
  ctx.font = 'bold 65px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66, 446);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: ground, depthWrite: !ground }),
  );
  surface.position.set(x, y, z);
  if (ground) surface.rotation.x = -Math.PI / 2;
  parent.add(surface);
}

export function buildTrack(scene, world, renderer, { openPad = false } = {}) {
  const pit = new THREE.Group();
  const sky = skyDome();
  scene.add(pit, sky);
  scene.fog = new THREE.Fog('#b2b1a0', openPad ? 190 : 120, openPad ? 510 : 380);

  const hemisphere = new THREE.HemisphereLight('#ccdef3', '#8c7b61', 2.15);
  const sun = new THREE.DirectionalLight('#fff0d1', 2.55);
  sun.position.copy(sunDirection).multiplyScalar(84);
  sun.target.position.set(0, 0, -22);
  sun.position.add(sun.target.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -58, right: 58, bottom: -64, top: 64, near: .5, far: 178 });
  sun.shadow.bias = -.0003;
  sun.shadow.normalBias = .055;
  scene.add(hemisphere, sun, sun.target);

  const generator = new THREE.PMREMGenerator(renderer);
  const backdrop = new THREE.Scene();
  backdrop.add(skyDome());
  const reflection = generator.fromScene(backdrop, .075, .1, 600);
  scene.environment = reflection.texture;
  scene.environmentIntensity = .62;
  generator.dispose();

  const asphaltTexture = surfaceTexture(renderer, [68, 72, 73], 20, 302);
  asphaltTexture.repeat.set(...(openPad ? [360, 360] : [38, 51]));
  const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture, roughness: .95 });
  const paint = solid('#d8dbca');
  const accent = solid('#ceda61');

  function box(w, h, d, material, x, y, z, collidable = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = h > .05;
    mesh.receiveShadow = true;
    pit.add(mesh);
    if (collidable) {
      const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(x, y, z).setFriction(.85));
      collider.userData = { surface: 'paved' };
    }
    return mesh;
  }

  function markings(items, material) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, items.length);
    const transform = new THREE.Object3D();
    items.forEach(([x, z, width, length, angle = 0, y = .012], i) => {
      transform.position.set(x, y, z);
      transform.scale.set(width, .009, length);
      transform.rotation.y = angle;
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.receiveShadow = true;
    pit.add(mesh);
  }

  if (openPad) {
    const { left, right, far, near } = OPEN_PAD_LIMITS;
    const width = right - left;
    const depth = near - far;
    box(width, .18, depth, asphalt, 0, -.09, 0, true).castShadow = false;

    const grid = [];
    for (let x = left + 20; x < right; x += 20) grid.push([x, 0, .07, depth]);
    for (let z = far + 20; z < near; z += 20) grid.push([0, z, width, .07]);
    markings(grid, solid('#6e7c7c'));
    const centerLine = [];
    for (let z = far + 10; z < near; z += 10) centerLine.push([0, z, .11, 4]);
    markings(centerLine, paint);
    markings([[0, OPEN_PAD_STATIONS[0].z, 15, .14]], accent);
    world.step();

    const lightOffset = sun.position.clone().sub(sun.target.position);
    return vehicle => {
      sky.position.set(vehicle.x, 0, vehicle.z);
      sun.target.position.copy(sky.position);
      sun.position.copy(sun.target.position).add(lightOffset);
    };
  }

  const gravel = surfaceTexture(renderer, [202, 194, 179], 36, 214);
  hills(scene, gravel);
  const dirt = world.createCollider(RAPIER.ColliderDesc.cuboid(250, .15, 250).setTranslation(0, -.31, 0));
  dirt.userData = { surface: 'dirt' };
  const concrete = solid('#818174');
  const metal = solid('#39423d', .58);
  const housing = solid('#555c52');
  const dark = solid('#232a26');
  const rust = solid('#cc663e');
  const rubber = solid('#2e312f');
  const depth = LIMITS.near - LIMITS.far;
  const center = (LIMITS.near + LIMITS.far) / 2;
  box(LIMITS.right - LIMITS.left, .18, depth, asphalt, 0, -.09, center, true).castShadow = false;
  box(11, .05, depth - 4, concrete, -47, .025, center, true).castShadow = false;
  const lanes = [];
  const trim = [];
  for (const x of [-37, -19, -11, 1, 7, 23, 27, 43]) lanes.push([x, -19, .12, 123]);
  for (const x of [45.4, 52.9]) trim.push([x, 5, .11, 22]);
  for (const x of [-59, 57]) {
    trim.push([x, center, .16, depth - 8]);
    for (let z = -95; z <= 55; z += 5) lanes.push([x + (x < 0 ? 1.4 : -1.4), z, .34, 1.35]);
  }
  for (let z = -82; z <= 23; z += 8) lanes.push([-5, z, .11, 3.1]);
  for (let z = -84; z >= -99; z -= 3) {
    lanes.push([-5, z, 10.5, .13]);
    trim.push([-10.3, z, .85, .18], [.3, z, .85, .18]);
  }
  for (let x = -10; x <= 0; x += .44) {
    for (let row = 0; row < 2; row++) {
      if ((Math.round((x + 10) / .44) + row) % 2 === 0) trim.push([x, 23.9 + row * .44, .43, .43]);
    }
  }
  for (const x of [-32, -23, 11, 19, 31, 39]) {
    for (let i = 0; i < 8; i++) lanes.push([x, 21 - i * .55, .25, .12]);
  }
  for (let x = -52; x <= -41; x += 1.1) trim.push([x, 19, .18, 3.2, .64, .06]);
  markings(lanes, paint);
  markings(trim, accent);

  for (const station of STATIONS) {
    sign(pit, station.label, 6.9, 2.1, station.x, .021, 33, { ground: true });
    sign(pit, station.label, 4.7, 1.05, station.x, 2.45, -37.8);
    for (const side of [-1, 1]) box(.09, 2.72, .09, metal, station.x + side * 2.15, 1.36, -37.87);
  }
  for (const x of [-59.3, 57.3]) {
    for (let z = -97; z <= 60; z += 8) {
      box(.12, .91, .12, metal, x, .455, z);
      box(.23, .10, .23, concrete, x, .05, z);
    }
    box(.11, .14, 159, housing, x, .71, -18, true);
    box(.065, .07, 159, metal, x, .40, -18);
  }

  for (const x of [-12, 2]) {
    box(.56, 4.5, .60, housing, x, 2.25, -26, true);
    box(.84, .48, 1.04, concrete, x, .24, -26, true);
    box(.58, .62, .63, accent, x, .90, -26);
  }
  box(14.6, .85, .60, metal, -5, 4.4, -26);
  sign(pit, 'TAXI LAB  /  TEST TRACK', 9.4, .79, -5, 4.4, -25.68);
  for (let i = 0; i < 5; i++) box(.13, .13, .09, accent, -6.3 + i * .66, 3.77, -25.68);

  box(10, 4.2, 28, housing, -48, 2.1, -1, true);
  box(10.8, .34, 29, dark, -48, 4.31, -1);
  for (let z = -12; z <= 10; z += 7) {
    box(.18, 2.65, 5.6, metal, -42.94, 1.35, z);
    for (let y = .20; y <= 2.56; y += .23) box(.065, .028, 5.46, housing, -42.81, y, z);
    box(.12, .16, 3.8, paint, -42.80, 3.12, z);
  }
  box(1.6, .18, 27, metal, -42.4, 3.37, -1);
  sign(pit, 'SERVICE', 5.9, 1.13, -48, 3.15, 13.01);
  for (let z = -18; z <= 13; z += 3.2) box(.23, .75, .23, accent, -40.9, .42, z, true);

  box(13, 3.8, 6.5, housing, 49, 1.9, -57, true);
  box(14.1, .34, 7.5, metal, 49, 3.94, -57);
  for (let x = 45; x <= 53; x += 4) {
    box(3.45, 2.55, .14, dark, x, 1.33, -53.71);
    for (let y = .23; y <= 2.45; y += .25) box(3.22, .026, .055, housing, x, y, -53.62);
    box(2.6, .11, .08, paint, x, 2.78, -53.65);
    box(.44, .28, .44, concrete, x - 1.95, .14, -51.9, true);
  }
  sign(pit, 'PIT GARAGE', 6.1, .78, 49, 3.32, -53.71);
  for (const [x, z] of [[-18, -65], [25, -53], [53, -45]]) {
    box(.17, 5.7, .17, metal, x, 2.85, z);
    box(.50, .26, .50, concrete, x, .13, z, true);
    box(1.6, .12, .24, metal, x + .64, 5.68, z);
    box(.55, .05, .26, paint, x + 1.16, 5.60, z);
  }

  const cone = new THREE.CylinderGeometry(.027, .17, .47, 12);
  const band = new THREE.CylinderGeometry(.083, .112, .09, 12);
  for (let i = 0; i < 9; i++) {
    const x = 15 + (i % 2 ? 1.05 : -1.05);
    const z = 13 - i * 6.8;
    box(.39, .055, .39, rubber, x, .03, z);
    for (const [geometry, material, height] of [[cone, rust, .28], [band, paint, .30]]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, height, z);
      mesh.castShadow = true;
      pit.add(mesh);
    }
  }

  function profile(x, width, samples) {
    const points = [];
    const indices = [];
    samples.forEach(([z, y], i) => {
      points.push(x - width / 2, y, z, x + width / 2, y, z);
      if (i) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const slope = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: '#666b62', roughness: .95, side: THREE.DoubleSide,
    }));
    slope.castShadow = slope.receiveShadow = true;
    pit.add(slope);
    const track = world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(indices)).setFriction(.85));
    track.userData = { surface: 'paved' };
  }

  profile(-28, 6.5, [[-3, .013], [-6, .10], [-11, .53], [-16, 1.38], [-19.4, 1.84], [-19.55, .015]]);
  for (const x of [-31.38, -24.62]) {
    box(.22, .09, 15, metal, x, .13, -11);
    for (let z = 0; z >= -18; z -= 3.4) box(.19, .4, .19, accent, x, .22, z);
  }
  for (let i = 0; i < 4; i++) {
    const z = 8 - i * 8.5;
    profile(35, 6.4, [[z + 1.4, .015], [z + .68, .04], [z, .10 + i * .045], [z - .68, .04], [z - 1.4, .015]]);
    markings([[31.45, z, .30, .65], [38.55, z, .30, .65]], accent);
  }

  const bank = rolloverBankGeometry();
  const bankMesh = new THREE.BufferGeometry();
  bankMesh.setAttribute('position', new THREE.BufferAttribute(bank.vertices, 3));
  bankMesh.setIndex(new THREE.BufferAttribute(bank.indices, 1));
  bankMesh.computeVertexNormals();
  const bankSurface = new THREE.Mesh(bankMesh, solid('#77766b'));
  bankSurface.castShadow = bankSurface.receiveShadow = true;
  pit.add(bankSurface);
  const bankCollider = world.createCollider(RAPIER.ColliderDesc.trimesh(bank.vertices, bank.indices).setFriction(.85));
  bankCollider.userData = { surface: 'paved' };
  const { width, height, depth: curbDepth, x: curbX, z: curbZ } = ROLLOVER_CURB;
  box(width, height, curbDepth, concrete, curbX, height / 2, curbZ, true);
  markings(Array.from({ length: 9 }, (_, i) => [curbX, -5 + i * 1.5, width, .60, 0, height + .004]), accent);

  // Scuffs stay just above the asphalt and use a soft-edged shared mask.
  const scratch = document.createElement('canvas');
  scratch.width = 32;
  scratch.height = 128;
  const ctx = scratch.getContext('2d');
  ctx.scale(1, 4);
  const fade = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
  fade.addColorStop(0, '#0c100ec9');
  fade.addColorStop(1, '#0c100e00');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 32, 32);
  const skid = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(scratch), transparent: true, depthWrite: false, opacity: .60,
  });
  const rand = seededRandom(35);
  for (let i = 0; i < 32; i++) {
    const x = -10 + rand() * 51, z = -73 + rand() * 101, rotation = (rand() - .5) * .55;
    for (const side of [-.72, .72]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(.30, 3 + rand() * 8), skid);
      line.position.set(x + side, .016, z);
      line.rotation.set(-Math.PI / 2, 0, rotation);
      pit.add(line);
    }
  }
  world.step();
}
