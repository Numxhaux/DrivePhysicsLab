import * as THREE from '../../vendor/build/three.module.js';
import { GLTFLoader } from '../../vendor/examples/jsm/loaders/GLTFLoader.js';

const manager = new THREE.LoadingManager();
manager.setURLModifier(url => {
  if (/^(blob:|data:)/i.test(url)) return url;
  throw new Error('Tekstura va geometriyani GLB ichiga joylang.');
});
const loader = new GLTFLoader(manager);

export async function readCarFile(file, identify = false) {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 12 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) {
    throw new Error('GLB formatidagi faylni tanlang.');
  }
  const { scene } = await loader.parseAsync(bytes, '');
  // Use traversal indices so unnamed nodes and duplicate labels remain selectable.
  const nodes = [];
  scene.traverse(node => nodes.push(node));
  const withGeometry = new Set();
  for (const node of nodes.toReversed()) {
    if (node.isMesh || withGeometry.has(node)) {
      withGeometry.add(node);
      withGeometry.add(node.parent);
    }
  }
  const choices = nodes.flatMap((node, index) => node !== scene && withGeometry.has(node)
    ? [{ index, name: node.name || node.type }] : []);
  let id;
  if (identify) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    id = 'glb-' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  return { scene, nodes, choices, id };
}

export function disposeModelGraphics(...roots) {
  const resources = new Set();
  for (const root of roots) root.traverse(node => {
    if (node.geometry) resources.add(node.geometry);
    for (const material of [node.material].flat()) {
      if (!material || resources.has(material)) continue;
      resources.add(material);
      for (const property of Object.values(material)) if (property?.isTexture) resources.add(property);
    }
  });
  for (const resource of resources) {
    if (resource.isTexture) resource.source?.data?.close?.();
    resource.dispose();
  }
}

export function suggestWheels({ choices }) {
  const candidates = choices.filter(({ name }) => /wheel|tyre|tire/i.test(name) && !/steer/i.test(name));
  return [['front', 'left', 'fl', 'lf'], ['front', 'right', 'fr', 'rf'],
    ['rear', 'left', 'rl', 'lr'], ['rear', 'right', 'rr']].map(([axle, side, ...codes]) => {
    const matches = candidates.filter(({ name }) => {
      const tokens = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/);
      return (tokens.includes(axle) && tokens.includes(side)) || codes.some(code => tokens.includes(code));
    });
    return matches.length === 1 ? matches[0].index : -1;
  });
}

let database;
function openLibrary() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('drive-physics-lab.models', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('models', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export async function savedModels() {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const read = db.transaction('models').objectStore('models').getAll();
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
}

export async function saveModel(record) {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('models', 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.objectStore('models').put(record);
  });
}
