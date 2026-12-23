import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH, acceleratedRaycast } from './vendor/three-mesh-bvh/index.module.js';
const RAD = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const wrap = d => { d = (d + 180) % 360; return (d <= 0 ? d + 360 : d) - 180; };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeGo = t => t * t * (3 - 2 * t);
const notSolid = /\b(door|hardware|furniture|furnishing|lighting|light|planting|plant|tree|shrub|rug|systems)s?\b/i;
const notFloor = /\b(counter ?top|casework|built-in|furniture|furnishing|fixture|appliance|fireplace|chimney|roof|railing|gutter|lighting|planting|hardware|shower enclosure|snow fence|context_house|door|wall|glass|glazing|mullion)s?\b/i;
export const solidPart = p => !notSolid.test(p.element) && !/STRUCTURE|(^|::)[\d\s-]*ROOMS?($|::)/.test(p.layer);
export const floorPart = p => !notFloor.test(p.element);
function merge(meshes) {
  let nv = 0, ni = 0;
  for (const m of meshes) { const p = m.geometry.attributes.position, i = m.geometry.index; nv += p.count; ni += i ? i.count : p.count; }
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni), t = new THREE.Vector3(); let a = 0, b = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const p = m.geometry.attributes.position, i = m.geometry.index;
    for (let k = 0; k < p.count; k++) { t.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).toArray(pos, (a + k) * 3); }
    const n = i ? i.count : p.count; for (let k = 0; k < n; k++) idx[b + k] = a + (i ? i.getX(k) : k);
    a += p.count; b += n;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
function quickRay(raycaster, hits) {
  const g = this.geometry;
  if (!g.boundsTree) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    sph.copy(g.boundingSphere).applyMatrix4(this.matrixWorld); if (!raycaster.ray.intersectsSphere(sph)) return;
    g.boundsTree = new MeshBVH(g, { indirect: true, maxDepth: 64 });
  }
  acceleratedRaycast.call(this, raycaster, hits);
}
const sph = new THREE.Sphere();
export async function walk(v, opt = {}) {
  const o = Object.assign({ eye: 5.25, radius: 0.75, step: 0.75, speed: 4.5, fast: 9, fov: 72, fovMin: 45, fovMax: 95, solid: solidPart, floor: floorPart, levels: [], color: '#A8452A', maxGo: 80 }, opt);
  const listeners = {}; const emit = (k, a, b) => { const l = listeners[k]; if (l) for (let i = 0; i < l.length; i++) l[i](a, b); };
  const progress = (t, what) => o.onProgress && o.onProgress(t, what);
  const breathe = () => new Promise(ok => setTimeout(ok, 0));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const cam = v.controls.object, canvas = v.renderer.domElement;
  let geo;
  if (o.nav != null) {
    const L = new GLTFLoader();
    const g = await new Promise((ok, no) => typeof o.nav === 'string' ? L.load(o.nav, ok, e => e.total && progress(e.loaded / e.total, 'load'), no) : L.parse(o.nav, '', ok, no));
    const ms = []; g.scene.updateMatrixWorld(true); g.scene.traverse(n => { if (n.isMesh) ms.push(n); }); geo = merge(ms); ms.forEach(m => m.geometry.dispose());
  } else geo = merge(v.parts.filter(o.solid).flatMap(p => p.meshes));
  progress(0, 'build'); await breathe();
  const t0 = performance.now(); const bvh = new MeshBVH(geo, { maxLeafTris: 8, maxDepth: 64, onProgress: x => progress(x, 'build') }); geo.boundsTree = bvh;
  const stats = { triangles: geo.index.count / 3, buildMs: Math.round(performance.now() - t0) }; progress(1, 'build');
  const quick = [];
  function quicken() { for (const p of v.parts) for (const m of p.meshes) { const i = m.geometry.index; if ((i ? i.count : m.geometry.attributes.position.count) > 900 && m.raycast !== quickRay) { m.raycast = quickRay; quick.push(m); } } }
  quicken(); let gone = false; v.on('load', () => { if (!gone) quicken(); });
  let gx = 0, gz = 0, gTop = 0, gBest = 0, gAny = false;
  const gQuery = {
    intersectsBounds: b => !(gx < b.min.x || gx > b.max.x || gz < b.min.z || gz > b.max.z || b.min.y > gTop || b.max.y < gBest),
    intersectsTriangle: t => {
      const a = t.a, b = t.b, c = t.c; const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (d < 1e-10 && d > -1e-10) return false;
      const u = ((b.z - c.z) * (gx - c.x) + (c.x - b.x) * (gz - c.z)) / d, w = ((c.z - a.z) * (gx - c.x) + (a.x - c.x) * (gz - c.z)) / d, s = 1 - u - w;
      if (u < -1e-6 || w < -1e-6 || s < -1e-6) return false;
      const y = u * a.y + w * b.y + s * c.y; if (y <= gTop && y >= gBest) { gBest = y; gAny = true; } return false;
    },
  };
  function floorAt(x, z, top, depth) { gx = x; gz = z; gTop = top; gBest = top - depth; gAny = false; bvh.shapecast(gQuery); return gAny ? gBest : NaN; }
  function footing(x, z, feet) {
    const top = feet + o.step + 0.02; let y = floorAt(x, z, top, 40); if (y > feet - o.step) return y;
    const r = o.radius * 0.45; for (let k = 0; k < 4; k++) { const q = floorAt(x + (k === 0 ? r : k === 1 ? -r : 0), z + (k === 2 ? r : k === 3 ? -r : 0), top, 40); if (q > y || y !== y) y = q; }
    return y;
  }
  const seg = new THREE.Line3(), pt = new THREE.Vector3(), pc = new THREE.Vector3(), segBox = new THREE.Box3(); const R = o.radius; let cDepth = 0, cPush = false;
  const cQuery = {
    intersectsBounds: b => b.intersectsBox(segBox),
    intersectsTriangle: t => {
      const d = t.closestPointToSegment(seg, pt, pc); if (d >= R) return false;
      const over = R - d; if (over > cDepth) cDepth = over;
      if (!cPush) return false;
      const dx = pc.x - pt.x, dz = pc.z - pt.z, h = Math.hypot(dx, dz); if (h < 1e-5) return false;
      const need = Math.sqrt(Math.max(0, R * R - (d * d - h * h))) - h, k = Math.min(need, over * 2) / h; seg.start.x += dx * k; seg.end.x += dx * k; seg.start.z += dz * k; seg.end.z += dz * k; box(); return false;
    },
  };
  const box = () => { segBox.min.set(seg.start.x - R, seg.start.y - R, seg.start.z - R); segBox.max.set(seg.end.x + R, seg.end.y + R, seg.end.z + R); };
  function body(x, z, feet) { const lo = feet + o.step + 0.02 + R; seg.start.set(x, lo, z); seg.end.set(x, Math.max(lo + 0.01, feet + o.eye + 0.35 - R), z); box(); }
  function overlap(x, z, feet) { body(x, z, feet); cPush = false; cDepth = 0; bvh.shapecast(cQuery); return cDepth; }
  const P = { x: 0, z: 0, feet: 0, eyeY: o.eye, vEye: 0, vx: 0, vz: 0, fall: 0, gx: 0, gz: 0, gFeet: 0, over: 0, hold: false, void: false };
  let heading = 90, pitch = 0, fov = o.fov, level = null, room, moving = null;
  const ray = new THREE.Ray();
  function blocked(ax, ay, az, bx, by, bz) {
    ray.origin.set(ax, ay, az); ray.direction.set(bx - ax, by - ay, bz - az); const L = ray.direction.length(); if (L < 1e-6) return false;
    ray.direction.divideScalar(L); return !!bvh.raycastFirst(ray, THREE.DoubleSide, 0, L);
  }
  function nudge(dx, dz) {
    const x0 = P.x, z0 = P.z; body(x0 + dx, z0 + dz, P.feet); cPush = true;
    for (let i = 0; i < 4; i++) { cDepth = 0; bvh.shapecast(cQuery); if (cDepth < 0.004) break; }
    let x = seg.start.x, z = seg.start.z; const far = Math.hypot(x - x0, z - z0);
    if (far > 0.6) { x = x0 + (x - x0) * 0.6 / far; z = z0 + (z - z0) * 0.6 / far; }
    const left = overlap(x, z, P.feet);
    if (left > 0.03 && left >= P.over - 1e-4) return;
    if (P.over > 0.05 && blocked(x0, P.feet + 3, z0, x, P.feet + 3, z)) return;
    const y = footing(x, z, P.feet); if (y !== y && !P.void) return;
    P.x = x; P.z = z; P.over = left > 0.03 ? left : 0;
  }
  function travel(dx, dz) { const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25)); for (let i = 0; i < n; i++) { nudge(dx / n, dz / n); settle(0); } }
  function settle(dt) {
    const y = footing(P.x, P.z, P.feet);
    if (y !== y) { if (dt && !P.void) { P.x = P.gx; P.z = P.gz; P.feet = P.gFeet; P.fall = 0; } return; }
    P.void = false;
    if (y >= P.feet - o.step) { P.feet = y; P.fall = 0; P.gx = P.x; P.gz = P.z; P.gFeet = y; }
    else if (dt) { P.fall = Math.min(P.fall + 22 * dt, 14); P.feet = Math.max(y, P.feet - P.fall * dt); P.over = overlap(P.x, P.z, P.feet); if (P.over > 0.03) nudge(0, 0); else P.over = 0; }
  }
  function follow(dt) {
    const to = P.feet + o.eye, w = 2 / 0.15, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), c = P.eyeY - to, tmp = (P.vEye + w * c) * dt;
    P.vEye = (P.vEye - w * tmp) * k; P.eyeY = to + (c + tmp) * k; if (Math.abs(P.eyeY - to) < 1e-4 && Math.abs(P.vEye) < 1e-3) { P.eyeY = to; P.vEye = 0; }
  }
  function aim() {
    cam.position.set(P.x, P.eyeY, P.z); cam.rotation.set(pitch * RAD, (heading - 90) * RAD, 0, 'YXZ');
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
  function place(a) {
    P.x = a[0]; P.z = -a[1]; P.eyeY = a[2]; P.vEye = P.vx = P.vz = P.fall = 0;
    const y = floorAt(P.x, P.z, a[2], 40); P.void = y !== y; P.feet = P.void || y < a[2] - o.eye - 3 ? a[2] - o.eye : y;
    P.gx = P.x; P.gz = P.z; P.gFeet = P.feet; P.over = overlap(P.x, P.z, P.feet); if (P.over < 0.03) P.over = 0; P.hold = true;
  }
  let glide = null, tween = null;
  function endGlide(blockedBy, quiet) {
    const g = glide; if (!g) return; glide = null; ring.visible = false; P.vx = P.vz = 0; if (moving === 'click') moving = null;
    const r = { how: 'click', at: here(), blocked: !!blockedBy }; if (!quiet) emit('arrive', r); g.done(r);
  }
  function endTween(ok) { const t = tween; if (!t) return; tween = null; if (moving === 'goto') moving = null; if (ok) emit('arrive', { how: 'goto', at: here(), blocked: false }); t.done(ok); }
  function begin(by) { if (moving !== by) { moving = by; if (by) emit('depart', { by }); } }
  function glideStep(dt) {
    const g = glide; g.t += dt; const dx = g.x - P.x, dz = g.z - P.z, left = Math.hypot(dx, dz);
    const s = easeGo(Math.min(1, g.t / g.dur)) * g.dist; let ds = s - g.s; g.s = s;
    if (g.t >= g.dur) ds = Math.max(ds, o.speed * dt);
    ds = Math.min(ds, left); if (left > 1e-4) travel(dx / left * ds, dz / left * ds);
    const now = Math.hypot(g.x - P.x, g.z - P.z);
    if (now < 0.06) return endGlide(false);
    g.stuck = left - now < ds * 0.2 ? g.stuck + dt : 0; if ((g.stuck > 0.3 && g.t > 0.3) || g.t > g.dur + 3) endGlide(now > 0.5);
  }
  function walkTo(p, quietRing) {
    if (tween) endTween(false); if (glide) endGlide(true, true); keys.clear();
    const x = p[0], z = -p[1], dist = Math.hypot(x - P.x, z - P.z);
    return new Promise(done => {
      if (dist < 0.05) { done({ how: 'click', at: here(), blocked: false }); return; }
      glide = { x, z, dist, dur: clamp(0.35 + dist / 7, 0.5, 4.5), t: 0, s: 0, stuck: 0, done }; begin('click'); P.hold = false;
      if (calm.matches) {
        while (glide) { glideStep(1 / 30); settle(1 / 30); } P.eyeY = P.feet + o.eye; P.vEye = 0;
      }
    });
  }
  function goTo(q) {
    if (glide) endGlide(true, true); if (tween) endTween(false); drop();
    const a = q.at || here(), far = Math.hypot(a[0] - P.x, a[2] - P.eyeY, -a[1] - P.z);
    let ms = q.ms ?? clamp(350 + far * 110, 600, 2600); if (calm.matches) ms = Math.min(ms, 120);
    begin('goto');
    return new Promise(done => {
      const h1 = q.heading == null ? heading : heading + wrap(q.heading - heading);
      tween = { x0: P.x, y0: P.eyeY, z0: P.z, x1: a[0], y1: a[2], z1: -a[1], h0: heading, h1, p0: pitch, p1: q.pitch ?? pitch, f0: fov, f1: q.fov == null ? fov : clamp(q.fov, o.fovMin, o.fovMax), look: true, t: 0, dur: ms / 1000, at: a.slice(), done };
    });
  }
  function tweenStep(dt) {
    const w = tween; w.t += dt; const k = w.dur > 0 ? Math.min(1, w.t / w.dur) : 1, e = ease(k);
    P.x = w.x0 + (w.x1 - w.x0) * e; P.eyeY = w.y0 + (w.y1 - w.y0) * e; P.z = w.z0 + (w.z1 - w.z0) * e;
    if (w.look) { heading = w.h0 + (w.h1 - w.h0) * e; pitch = w.p0 + (w.p1 - w.p0) * e; fov = w.f0 + (w.f1 - w.f0) * e; }
    if (k >= 1) { place(w.at); heading = wrap(heading); aim(); endTween(true); }
  }
  const KEY = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  const keys = new Set(), stick = { x: 0, y: 0, on: false }, two = { x: 0, y: 0, on: false }; let shift = false, on = false, held = false;
  const drop = () => { keys.clear(); stick.on = two.on = false; stick.x = stick.y = two.x = two.y = 0; };
  const typing = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  function keydown(e) {
    shift = e.shiftKey; if (!on || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = KEY[e.code]; if (!k) return; e.preventDefault(); if (e.repeat) return; keys.add(e.code);
  }
  function keyup(e) { shift = e.shiftKey; keys.delete(e.code); }
  const blur = () => { drop(); shift = false; };
  const touch = new Map(); let main = null, multi = false, pinch = 0, pinching = false, cx0 = 0, cy0 = 0, fov0 = 0, dbl = 0;
  const locked = () => document.pointerLockElement === canvas;
  function turn(dx, dy, k) { heading = wrap(heading + dx * k); pitch = clamp(pitch + dy * k, -85, 85); if (tween) tween.look = false; seen = true; emit('look'); }
  const perPx = () => fov / (canvas.clientHeight || 1);
  function zoom(f) { fov = clamp(f, o.fovMin, o.fovMax); seen = true; emit('look'); }
  function pointerdown(e) {
    if (!on) return; if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {  }
    canvas.focus({ preventScroll: true });
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touch.size === 1) { main = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: performance.now() }; multi = false; held = false; }
    else if (touch.size === 2) { multi = true; pinching = false; const [a, b] = touch.values(); pinch = Math.hypot(a.x - b.x, a.y - b.y); cx0 = (a.x + b.x) / 2; cy0 = (a.y + b.y) / 2; fov0 = fov; two.on = true; ring.visible = false; }
  }
  function pointermove(e) {
    if (!on) return;
    if (locked()) { turn(-e.movementX, -e.movementY, perPx()); hoverAt(null, null, false); return; }
    const t = touch.get(e.pointerId);
    if (!t) { if (e.pointerType !== 'touch') hoverAt(e.clientX, e.clientY, e.buttons === 0); return; }
    const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
    if (touch.size === 1 && main && main.id === e.pointerId) {
      main.moved = Math.max(main.moved, Math.hypot(e.clientX - main.x, e.clientY - main.y));
      if (main.moved > 5 && !multi) { if (!glide) ring.visible = false; turn(dx, dy, perPx()); }
    } else if (touch.size === 2 && !held) {
      const [a, b] = touch.values(); const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2 - cx0, my = (a.y + b.y) / 2 - cy0;
      if (Math.abs(d - pinch) > 14) pinching = true; if (pinching && d > 20) zoom(fov0 * pinch / d);
      const r = Math.hypot(mx, my), g = r > 18 ? Math.min(1, (r - 18) / 70) / r : 0; if (two.on) { two.x = mx * g; two.y = -my * g; }
    }
  }
  function pointerup(e) {
    const t = touch.get(e.pointerId); touch.delete(e.pointerId); if (touch.size < 2) { two.on = false; two.x = two.y = 0; }
    if (!on || !t || !main) { return; }
    if (touch.size === 0) {
      const m = main; main = null; if (e.type === 'pointercancel' || multi || held || m.moved > 5) { held = false; return; }
      if (locked()) { const r = canvas.getBoundingClientRect(); click(r.left + r.width / 2, r.top + r.height / 2, null); } else click(e.clientX, e.clientY, e);
    }
  }
  function wheel(e) { if (!on) return; e.preventDefault(); zoom(fov + clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120) * 0.04); }
  function dblclick(e) {
    if (!on || o.lock === false || e.pointerType === 'touch' || dbl === 'touch') return;
    if (glide) endGlide(true, true);
    try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) {  }
  }
  const leaveCanvas = () => { hover.live = false; if (!glide) ring.visible = false; };
  const claims = [], ask = { kind: '', hit: null, clientX: 0, clientY: 0 };
  const claimed = (kind, h, x, y) => { ask.kind = kind; ask.hit = h; ask.clientX = x; ask.clientY = y; for (let i = 0; i < claims.length; i++) if (claims[i](ask)) return true; return false; };
  let lastPick = null; v.on('pick', (p, at, e, h) => { lastPick = { e, h }; });
  function walkable(h) {
    if (!h || !h.normal || h.distance > o.maxGo) return false; const n = h.normal[2]; if (Math.abs(n) < 0.7 || !o.floor(h.part)) return false;
    const y = floorAt(h.at[0], -h.at[1], h.at[2] + 0.25, 0.75); return y === y;
  }
  function click(x, y, e) {
    dbl = e && e.pointerType; const h = lastPick && e && lastPick.e === e ? lastPick.h : v.hit(x, y); lastPick = null;
    if (claimed('click', h, x, y)) { ring.visible = false; return; }
    if (walkable(h)) { mark(h); walkTo(h.at); } else { emit('press', h, { clientX: x, clientY: y }); }
  }
  const ring = new THREE.Group(); ring.name = 'walk ring'; ring.visible = false; ring.renderOrder = 1100;
  const rm = (op) => new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false });
  const rA = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 56), rm(0.95)), rB = new THREE.Mesh(new THREE.CircleGeometry(0.44, 40), rm(0.14)); rA.renderOrder = rB.renderOrder = 1100; ring.add(rB, rA); v.scene.add(ring);
  const nrm = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  function mark(h) {
    nrm.set(h.normal[0], h.normal[2], -h.normal[1]); if (nrm.y < 0) nrm.negate();
    ring.quaternion.setFromUnitVectors(Z, nrm); ring.position.set(h.at[0], h.at[2], -h.at[1]).addScaledVector(nrm, 0.03); ring.visible = true;
  }
  const hover = { x: 0, y: 0, dirty: false, live: false };
  function hoverAt(x, y, ok) { if (x != null) { hover.x = x; hover.y = y; } hover.live = ok; hover.dirty = ok; if (!ok && !glide) ring.visible = false; }
  function look4floor() {
    hover.dirty = false; if (glide || tween || !hover.live) return;
    const h = v.hit(hover.x, hover.y); const mine = claimed('hover', h, hover.x, hover.y), go = !mine && walkable(h); if (go) mark(h); else ring.visible = false;
    canvas.style.cursor = mine || go ? 'pointer' : 'grab';
  }
  const here = () => [P.x, -P.z, P.eyeY];
  let since = 1, seen = true, lx = 1e9, ly = 0, lz = 0;
  function levelAt(z) { let b = null; for (let i = 0; i < o.levels.length; i++) { const l = o.levels[i]; if (l.floor <= z + 1.5 && (!b || l.floor > b.floor)) b = l; } return b || o.levels[0] || null; }
  function inside(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function roomAt(x, y, z, l) {
    if (!o.rooms) return null; const k = l ? l.key : null; if (typeof o.rooms === 'function') return o.rooms(x, y, z, k) || null;
    for (const r of o.rooms) if ((r.level == null || k == null || r.level === k) && (r.poly ? inside(r.poly, x, y) : r.boxes && r.boxes.some(b => x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3]))) return r.name ?? r.room; return null;
  }
  function pose() { const l = levelAt(P.feet); return { at: here(), heading: wrap(heading), pitch, fov, level: l ? l.key : null, room: roomAt(P.x, -P.z, P.feet, l), feet: P.feet }; }
  function tell(dt) {
    since += dt; if (P.x !== lx || P.z !== lz || P.eyeY !== ly) { seen = true; lx = P.x; lz = P.z; ly = P.eyeY; }
    if (!seen || since < 0.1 - 1e-6) return; since = 0; seen = false;
    const l = levelAt(P.feet); if (l !== level) { level = l; emit('level', l); }
    const r = roomAt(P.x, -P.z, P.feet, l); if (r !== room) { room = r; emit('room', r); }
    if (listeners.move) emit('move', pose());
  }
  function frame(dt) {
    if (tween) tweenStep(dt);
    else {
      let f = 0, s = 0, by = null;
      if (keys.size) { for (const c of keys) { const k = KEY[c]; if (k === 'f') f++; else if (k === 'b') f--; else if (k === 'l') s--; else s++; } f = clamp(f, -1, 1); s = clamp(s, -1, 1); if (f || s) by = 'keys'; }
      if (stick.x || stick.y) { f += stick.y; s += stick.x; by = 'pad'; }
      if (two.x || two.y) { f += two.y; s += two.x; by = 'touch'; }
      const n = Math.hypot(f, s); if (n > 1) { f /= n; s /= n; }
      if (by) { if (glide) endGlide(true, true); if (!glide) ring.visible = false; P.hold = false; begin(by); }
      if (glide) glideStep(dt);
      else {
        const a = heading * RAD, sp = shift ? o.fast : o.speed, wx = (Math.cos(a) * f + Math.sin(a) * s) * sp, wz = -(Math.sin(a) * f - Math.cos(a) * s) * sp, k = 1 - Math.exp(-dt / 0.07);
        P.vx += (wx - P.vx) * k; P.vz += (wz - P.vz) * k; if (!by && Math.hypot(P.vx, P.vz) < 0.05) { P.vx = P.vz = 0; if (moving && moving !== 'goto') moving = null; }
        if (P.vx || P.vz) travel(P.vx * dt, P.vz * dt);
      }
      if (!P.hold) { settle(dt); follow(dt); }
    }
    aim(); if (hover.dirty) look4floor(); tell(dt); emit('frame', dt);
  }
  function pad(el) {
    const d = document.createElement('div'), k = document.createElement('div'); d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:relative;width:112px;height:112px;border-radius:50%;background:rgba(247,243,236,.72);border:1px solid rgba(168,69,42,.55);touch-action:none;user-select:none;-webkit-user-select:none';
    k.style.cssText = `position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:${o.color};opacity:.85;pointer-events:none`;
    d.append(k); el.append(d); let id = null;
    const put = e => {
      const r = d.getBoundingClientRect(), m = r.width / 2 - 16; let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const n = Math.hypot(x, y); if (n > m) { x *= m / n; y *= m / n; }
      k.style.transform = `translate(${x}px,${y}px)`; const q = Math.min(1, n / m), g = q < 0.12 || !stick.on || !on ? 0 : (q - 0.12) / 0.88 / (Math.min(n, m) || 1); stick.x = x * g; stick.y = -y * g;
    };
    const up = e => { if (e.pointerId !== id) return; id = null; stick.on = false; stick.x = stick.y = 0; k.style.transform = ''; };
    d.addEventListener('pointerdown', e => { if (id != null) return; id = e.pointerId; try { d.setPointerCapture(id); } catch (_) {  } stick.on = true; put(e); e.preventDefault(); e.stopPropagation(); });
    d.addEventListener('pointermove', e => { if (e.pointerId === id) put(e); }); d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    const it = { el: d, dispose() { stick.x = stick.y = 0; d.remove(); } }; pads.push(it); return it;
  }
  const pads = [];
  const was = { near: cam.near, far: cam.far, fov: cam.fov, order: cam.rotation.order, cursor: canvas.style.cursor };
  function drive(dt) { if (ctl._auto) frame(dt); }
  function enable(x) {
    if (!!x === on) return ctl; on = !!x;
    if (on) {
      const b = v.boundsAll, d = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 0;
      cam.near = 0.15; cam.far = Number.isFinite(d) ? Math.max(400, d * 1.5) : 2000; cam.fov = fov; cam.updateProjectionMatrix();
      canvas.style.cursor = 'grab'; seen = true; aim(); v.drive(drive);
    } else {
      if (glide) endGlide(true, true); if (tween) endTween(false); drop(); moving = null; touch.clear(); ring.visible = false; if (locked()) document.exitPointerLock();
      const a = heading * RAD, c = Math.cos(pitch * RAD) * 6; v.controls.target.set(P.x + Math.cos(a) * c, P.eyeY + Math.sin(pitch * RAD) * 6, P.z - Math.sin(a) * c);
      canvas.style.cursor = was.cursor; v.drive(null);
    }
    emit('enable', on); return ctl;
  }
  const ctl = {
    _auto: true, _step: frame, stats, bvh, pose, goTo, walkTo, pad, enable,
    get enabled() { return on; }, get moving() { return moving; },
    on(k, f) { (listeners[k] = listeners[k] || []).push(f); return ctl; },
    off(k, f) { if (listeners[k]) listeners[k] = listeners[k].filter(g => g !== f); return ctl; },
    teleport(q) { if (glide) endGlide(true, true); if (tween) endTween(false); drop(); moving = null; if (q.at) { emit('depart', { by: 'teleport' }); place(q.at); } if (q.heading != null) heading = wrap(q.heading); if (q.pitch != null) pitch = clamp(q.pitch, -85, 85); if (q.fov != null) fov = clamp(q.fov, o.fovMin, o.fovMax); seen = true; since = 1; if (on) aim(); return ctl; },
    look(q) { if (q.heading != null) heading = wrap(q.heading); if (q.pitch != null) pitch = clamp(q.pitch, -85, 85); if (q.fov != null) fov = clamp(q.fov, o.fovMin, o.fovMax); if (tween) tween.look = false; seen = true; if (on) aim(); return ctl; },
    ground(x, y, z = 1e4) { const h = floorAt(x, -y, z, 2e4); return h === h ? h : null; },
    clear(a, b) { return !blocked(a[0], a[2], -a[1], b[0], b[2], -b[1]); },
    claim(f) { claims.push(f); return () => { const i = claims.indexOf(f); if (i >= 0) claims.splice(i, 1); }; },
    hold(x) { held = !!x; if (held) { two.on = false; two.x = two.y = 0; } return ctl; },
    dispose() {
      enable(false); gone = true; cam.near = was.near; cam.far = was.far; cam.fov = was.fov; cam.rotation.order = was.order; cam.updateProjectionMatrix();
      for (const [t, k, f, x] of wires) t.removeEventListener(k, f, x); pads.forEach(p => p.dispose()); claims.length = 0;
      v.scene.remove(ring); for (const m of [rA, rB]) { m.geometry.dispose(); m.material.dispose(); } geo.dispose(); for (const m of quick) { delete m.raycast; m.geometry.boundsTree = null; } v.redraw();
    },
  };
  const wires = [[window, 'keydown', keydown], [window, 'keyup', keyup], [window, 'blur', blur], [canvas, 'pointerdown', pointerdown], [canvas, 'pointermove', pointermove], [canvas, 'pointerup', pointerup],
    [canvas, 'pointercancel', pointerup], [canvas, 'pointerleave', leaveCanvas], [canvas, 'wheel', wheel, { passive: false }], [canvas, 'dblclick', dblclick]];
  for (const [t, k, f, x] of wires) t.addEventListener(k, f, x);
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  const s = o.start || {}, st = s.stand, at = s.at || (st && st.eye);
  if (at) { place(at); heading = wrap(s.heading ?? (st && st.heading) ?? 90); pitch = s.pitch ?? 0; }
  else { const c = v.camera(), d = [0, 1, 2].map(i => c.target[i] - c.eye[i]); place(c.eye); heading = wrap(Math.atan2(d[1], d[0]) / RAD); pitch = clamp(Math.atan2(d[2], Math.hypot(d[0], d[1])) / RAD, -85, 85); }
  enable(true); return ctl;
}
