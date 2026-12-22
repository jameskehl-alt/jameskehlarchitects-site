import { walk } from './walk.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const pointIn = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [p, q] = ring[j]; if ((b > y) !== (q > y) && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };
export async function inside(W, data, { base, still, onProgress = () => {} }) {
  const { v, THREE, L, cam, doors } = W, R = v.renderer, get = f => fetch(base + f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); });
  onProgress(0.05); const [drawn, nav] = await Promise.all([get(data.model), get(data.nav)]); onProgress(0.6);
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(drawn, '', ok, no)), house = gltf.scene, own = [];
  house.traverse(m => {
    if (!m.isMesh) return; const n = m.name.replace(/_/g, ' ').toLowerCase(), clear = /^clear/.test(n), glass = /glass/.test(n); m.receiveShadow = !glass; m.castShadow = !glass; m.raycast = () => {}; m.frustumCulled = false;
    if (clear) { m.material = new THREE.MeshBasicMaterial({ color: '#dfe8e8', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }); m.renderOrder = 6; }
    else if (glass) m.material = W.glass();
    else { const c = m.material.color.clone(); m.material = W.painted({ clad: W.cladOf(n), lit: true }); m.material.userData.own.uBase.value.copy(W.houseColour(n, c)); }
    own.push(m.material);
  });
  house.updateMatrixWorld(true); v.scene.add(house);
  const stay = m => /leaf|path/i.test(m.name), faces = v.parts.filter(p => !p.meshes.some(stay)), hide = on => { for (const p of faces) for (const m of p.meshes) m.visible = !on; }; hide(true);
  const see = new THREE.MeshBasicMaterial({ color: '#dfe8e8', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }), panes = v.parts.flatMap(p => p.meshes).filter(m => /leaf/i.test(m.name) && /glass/i.test(m.name)).map(m => [m, m.material]); for (const [m] of panes) { m.material = see; m.castShadow = false; } own.push(see);
  const levels = data.levels, spot = data.start;
  const hit0 = v.hit, on0 = v.on; let ctl = null; const ray = new THREE.Raycaster(), at = new THREE.Vector2(), solid = { element: 'floor', layer: '', extras: {} };
  v.hit = (x, y) => { if (!ctl) return null; const r = R.domElement.getBoundingClientRect(); at.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); ray.setFromCamera(at, cam); const h = ctl.bvh.raycastFirst(ray.ray, THREE.DoubleSide); if (!h) return null; const n = h.face.normal; return { part: solid, at: [h.point.x, -h.point.z, h.point.y], normal: [n.x, -n.z, Math.abs(n.y)], distance: h.distance }; };
  v.on = (k, f) => k === 'pick' ? v : on0(k, f);
  const nameAt = (x, y, z, key) => { const l = levels.find(q => q.key === key); if (!l || Math.abs(z - l.floor) > 3) return null; let best = null, far = 1e9; for (const r of l.rooms) if (pointIn(r.poly, x, y)) { const d = Math.hypot(r.at[0] - x, r.at[1] - y); if (d < far) { far = d; best = r.name; } } return best; };
  W.walking(true); L.uDeep.value = 1; L.uVig.value.set(W.H.centre[0], W.H.centre[1], 560, 0.45);
  Object.assign(W.now, { reach: 85, at: [...W.H.centre] }); if (data.hour != null) W.now.hours = data.hour; W.shine();
  try {
    ctl = await walk(v, { nav, eye: data.eye, step: data.step || 0.75, fov: matchMedia('(max-width: 720px)').matches ? 78 : 70, fovMin: data.stands && data.stands.some(s => s.pic) ? 20 : 45, levels, rooms: nameAt, start: spot, color: data.color, maxGo: 60, solid: () => true, floor: () => true, onProgress: (t, w) => onProgress(w === 'load' ? 0.6 + 0.1 * t : 0.7 + 0.28 * t) });
  } catch (e) { put(); throw e; }
  const swinging = doors.filter(d => d.turn && d.opens !== false);
  function near(d, p) { const q = d.at; return Math.abs(q[2] - p.feet) < 2.5 && Math.hypot(q[0] - p.at[0], q[1] - p.at[1]) < (d.want ? 13 : 8.5); }
  ctl.on('frame', dt => { const p = ctl.pose(); let moved = false; for (const d of swinging) { d.want = near(d, p) ? 1 : 0; if (d.open === d.want) continue; const k = still ? d.want : d.open + Math.sign(d.want - d.open) * Math.min(Math.abs(d.want - d.open), dt / 1.1); W.turnDoor(d, k); moved = true; } if (moved) R.shadowMap.needsUpdate = true; });
  let tour = null; if (data.stands && data.stands.length) { const { pano } = await import('./pano.js'); tour = pano(v, ctl, { stands: data.stands, base: base + (data.panos || ''), kinds: { photo: 'pano' }, catches: 'stop', color: data.color, paper: data.paper }); }
  const told = []; let stand = null; const tell = () => { const p = ctl.pose(), l = levels.find(q => q.key === p.level); const s = { ...p, stand, level: l && Math.abs(p.feet - l.floor) < 1.2 && p.room ? l.key : p.room ? p.level : null }; for (const f of told) f(s); };
  for (const k of ['move', 'room', 'level']) ctl.on(k, tell); if (tour) { tour.on('enter', s => { stand = s; tell(); }); tour.on('leave', () => { stand = null; tell(); }); }
  onProgress(1);
  function put() {
    v.hit = hit0; v.on = on0; v.scene.remove(house); house.traverse(n => n.geometry && n.geometry.dispose()); own.forEach(m => m.dispose()); hide(false); for (const [m, was] of panes) { m.material = was; m.castShadow = true; } for (const d of doors) if (d.open) W.turnDoor(d, 0); W.walking(false); v.controls.enabled = false;
  }
  return { ctl, tour, levels, on(f) { told.push(f); tell(); },
    to(key) { const l = levels.find(q => q.key === key); if (!l) return; if (tour) tour.leave(); ctl.teleport({ at: l.stand.at, heading: l.stand.heading, pitch: 0 }); },
    look(q) { ctl.teleport(q); }, leave() { if (tour) tour.dispose(); ctl.dispose(); put(); } };
}
