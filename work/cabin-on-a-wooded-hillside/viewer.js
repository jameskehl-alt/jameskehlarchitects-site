import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export const LOOK = { bg: 0xF7F3EC, ink: 0x1C2F4F, edge: 0x2b2a27, cut: 0x4A5870, pick: 0xA8452A, hover: 0xD19A2A, ghost: 0.08 };
const toT = p => new THREE.Vector3(p[0], p[2], -p[1]);
const toM = v => [v.x, -v.z, v.y];
const round = (a, n = 3) => a.map(x => +x.toFixed(n));
export function feetInches(ft) {
  const neg = ft < 0; let s = Math.round(Math.abs(ft) * 12 * 16);
  const f = Math.floor(s / 192); s -= f * 192; const i = Math.floor(s / 16); s -= i * 16;
  let fr = ''; if (s) { let d = 16; while (s % 2 === 0) { s /= 2; d /= 2; } fr = ` ${s}/${d}`; }
  return (neg ? '-' : '') + (f ? `${f}'-${i}${fr}"` : `${i}${fr}"`.trim());
}
export async function mount(el, opt = {}) {
  const o = Object.assign({ edges: true, groupBy: 'pb_id', background: LOOK.bg, edgeAngle: 28, pad: 1 }, opt);
  const listeners = {}; const emit = (k, ...a) => (listeners[k] || []).forEach(f => f(...a));
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: o.background == null });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.localClippingEnabled = true;
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  const scene = new THREE.Scene(); if (o.background != null) scene.background = new THREE.Color(o.background);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 5000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a4, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(60, 120, 80); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(-80, 40, -60); scene.add(fill);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.screenSpacePanning = true;
  controls.zoomToCursor = true; controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  const root = new THREE.Group(); scene.add(root);
  const pinLayer = document.createElement('div'); pinLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.appendChild(pinLayer);
  let dirty = true, raf = 0; const redraw = () => { dirty = true; };
  controls.addEventListener('change', () => { redraw(); emit('view', api.camera()); });
  function size() { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); redraw(); }
  const ro = new ResizeObserver(size); ro.observe(el);
  const loader = new GLTFLoader();
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); const cutOn = { value: 0 }; let cutList = [];
  const mats = new Map();
  function own(m) {
    if (mats.has(m)) return mats.get(m);
    const c = m.clone(); c.side = THREE.DoubleSide; c.clippingPlanes = cutList; c.flatShading = true; c.polygonOffset = true; c.polygonOffsetFactor = 1; c.polygonOffsetUnits = 1;
    c.onBeforeCompile = sh => {
      sh.uniforms.pbCut = cutOn;
      sh.fragmentShader = 'uniform float pbCut;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
        '#include <dithering_fragment>\n if (pbCut > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(0.29, 0.345, 0.44, gl_FragColor.a);');
    };
    mats.set(m, c); return c;
  }
  const edgeMat = new THREE.LineBasicMaterial({ color: LOOK.edge, transparent: true, opacity: 0.55, clippingPlanes: [] });
  const markEdge = new THREE.LineBasicMaterial({ color: LOOK.pick }), fadeEdge = new THREE.LineBasicMaterial({ color: LOOK.edge, transparent: true, opacity: 0.2 }), ghostEdge = new THREE.LineBasicMaterial({ color: LOOK.edge, transparent: true, opacity: 0.16 });
  const byId = new Map(); const parts = []; const meshPart = new Map(); const state = new Map(); const variants = new Map();
  const all = new THREE.Box3(), home = new THREE.Box3(), centre = new THREE.Vector3(); let span = 10, model = null;
  const isHome = o.home || (p => !/(^|::|\b)(site|planting|landscape|context|terrain|neighbo\w*|existing)\b/i.test(p.layer + ' ' + p.element));
  const mBox = b => ({ min: round(toM(new THREE.Vector3(b.min.x, b.min.y, b.max.z))), max: round(toM(new THREE.Vector3(b.max.x, b.max.y, b.min.z))) });
  async function load(glb) {
    if (model) { root.remove(model); model.traverse(n => { if (n.geometry) n.geometry.dispose(); }); model = null; }
    for (const m of mats.values()) m.dispose(); for (const m of variants.values()) m.dispose();
    byId.clear(); parts.length = 0; meshPart.clear(); state.clear(); mats.clear(); variants.clear(); all.makeEmpty(); home.makeEmpty();
    if (glb == null) { redraw(); return api; }
    const gltf = await new Promise((ok, no) => typeof glb === 'string' ? loader.load(glb, ok, o.progress, no) : loader.parse(glb, '', ok, no));
    model = gltf.scene; root.add(model); model.updateMatrixWorld(true);
    let tris = 0; model.traverse(n => { if (n.isMesh) tris += (n.geometry.index ? n.geometry.index.count : n.geometry.attributes.position.count) / 3; });
    const edges = o.edges === 'auto' ? tris < 500000 : !!o.edges; api.triangles = Math.round(tris);
    model.traverse(n => {
      if (!n.isMesh) return;
      const x = n.userData || {}; const layer = x.layer || (n.parent && n.parent.name) || '';
      const key = typeof o.groupBy === 'function' ? o.groupBy(n, x) : (x[o.groupBy] || `${layer}/${n.name}/${n.id}`);
      n.material = own(n.material); n.userData.pbBase = n.material;
      if (edges) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(n.geometry, o.edgeAngle), edgeMat); e.raycast = () => {}; n.add(e); n.userData.pbEdge = e; }
      let p = byId.get(key);
      if (!p) {
        p = { id: key, name: x.name || n.name, part: x.pb_part || '', element: x.element || '', layer, finish: x.rhino_layer || '', extras: x, meshes: [], _box: new THREE.Box3(), _off: new THREE.Vector3(), shown: true };
        byId.set(key, p); parts.push(p);
      }
      p.meshes.push(n); meshPart.set(n, p); n.userData.pbHome = n.position.clone();
      p._box.expandByObject(n);
    });
    for (const p of parts) {
      all.union(p._box); const c = p._box.getCenter(new THREE.Vector3());
      p.box = mBox(p._box); p.center = round(toM(c)); p._c = c; p.count = p.meshes.length;
      p.home = !!isHome(p); if (p.home) home.union(p._box);
    }
    if (home.isEmpty()) home.copy(all);
    home.getCenter(centre); span = home.getSize(new THREE.Vector3()).length() || 10;
    if (!o.keepClip) { camera.near = span / 2000; camera.far = Math.max(span, all.getSize(new THREE.Vector3()).length() || span) * 40; camera.updateProjectionMatrix(); }
    emit('load', api); redraw(); return api;
  }
  const ids = a => a == null ? parts : (Array.isArray(a) || a instanceof Set ? [...a] : [a]).map(i => typeof i === 'string' ? byId.get(i) : i).filter(Boolean);
  const st = p => state.get(p) || (state.set(p, {}), state.get(p));
  function variant(base, kind, colour) {
    const k = base.uuid + kind + (colour || ''); if (variants.has(k)) return variants.get(k);
    const m = base.clone(); m.onBeforeCompile = base.onBeforeCompile; m.clippingPlanes = base.clippingPlanes;
    if (kind === 'ghost') { m.transparent = true; m.opacity = LOOK.ghost; m.depthWrite = false; }
    else if (kind === 'fade') { m.color = m.color.clone().lerp(new THREE.Color(LOOK.bg), 0.55); }
    else { m.color = new THREE.Color(colour); if (kind === 'sel') { m.emissive = new THREE.Color(colour); m.emissiveIntensity = 0.25; } m.transparent = false; m.opacity = 1; }
    variants.set(k, m); return m;
  }
  function paint(p) {
    const s = st(p);
    for (const m of p.meshes) {
      const b = m.userData.pbBase;
      m.material = s.sel ? variant(b, 'sel', LOOK.pick) : s.hov ? variant(b, 'hov', LOOK.hover) : s.ghost ? variant(b, 'ghost') : s.tint ? variant(b, 'tint', s.tint) : s.fade ? variant(b, 'fade') : b;
      if (m.userData.pbEdge) { m.userData.pbEdge.visible = true; m.userData.pbEdge.material = s.ghost ? ghostEdge : s.mark ? markEdge : s.fade ? fadeEdge : edgeMat; }
      m.visible = p.shown;
    }
    redraw();
  }
  let tween = null, driver = null, last = performance.now();
  function fly(eye, target, ms = 600) {
    if (!ms) { camera.position.copy(eye); controls.target.copy(target); controls.update(); redraw(); return; }
    tween = { e0: camera.position.clone(), t0: controls.target.clone(), e1: eye, t1: target, at: performance.now(), ms }; redraw();
  }
  function fit(box, dir, ms) {
    const c = box.getCenter(new THREE.Vector3()); const r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    const d = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.aspect < 1 ? 1 / camera.aspect : 1) * 0.92 * o.pad;
    fly(c.clone().add(dir.clone().normalize().multiplyScalar(d)), c, ms);
  }
  const DIRS = { axon: [-1, -1.25, 0.9], plan: [0, -0.001, 1], south: [0, -1, 0.06], north: [0, 1, 0.06], east: [1, 0, 0.06], west: [-1, 0, 0.06] };
  const ray = new THREE.Raycaster(); let hovered = null, down = null;
  function cast() {
    const shown = []; for (const p of parts) if (p.shown && !st(p).ghost) shown.push(...p.meshes);
    for (const h of ray.intersectObjects(shown, false)) {
      if (cutOn.value > 0.5 && plane.distanceToPoint(h.point) < 0) continue;
      return { part: meshPart.get(h.object), at: round(toM(h.point)), point: h.point, mesh: h.object, distance: h.distance, normal: h.face ? round(toM(h.face.normal.clone().transformDirection(h.object.matrixWorld))) : null };
    }
    return null;
  }
  function hit(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    return cast();
  }
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const h = hit(e); emit('pick', h ? h.part : null, h ? h.at : null, e, h);
  });
  if (o.ground) controls.maxPolarAngle = Math.PI / 2 - 0.02;
  let lastTap = 0, lastAt = [0, 0];
  const frameAt = e => { const h = hit(e); if (h && h.part) api.frame([h.part.id]); else api.view(undefined, { dir: 'keep' }); emit('frame', h ? h.part : null); };
  renderer.domElement.addEventListener('dblclick', frameAt);
  renderer.domElement.addEventListener('pointerup', e => {
    if (e.pointerType !== 'touch' || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const now = performance.now(); if (now - lastTap < 320 && Math.hypot(e.clientX - lastAt[0], e.clientY - lastAt[1]) < 30) { lastTap = 0; frameAt(e); } else { lastTap = now; lastAt = [e.clientX, e.clientY]; }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.buttons || !listeners.hover) return;
    const h = hit(e); const p = h ? h.part : null;
    if (p !== hovered) { hovered = p; emit('hover', p, h ? h.at : null, e); }
  });
  const pins = new Map();
  function placePins() {
    for (const p of pins.values()) {
      const s = api.project(p.at); p.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`; p.el.style.display = s.visible ? '' : 'none';
    }
  }
  let stepList = null;
  const api = {
    THREE, scene, camera, renderer, controls, parts,
    part: id => byId.get(id),
    get bounds() { return mBox(home); },
    get boundsAll() { return mBox(all); },
    load, plane, sun, fill,
    on(k, f) { (listeners[k] = listeners[k] || []).push(f); return api; },
    groups(key = 'element') {
      const f = typeof key === 'function' ? key : p => p[key] || 'other'; const g = new Map();
      for (const p of parts) { const k = f(p); if (!g.has(k)) g.set(k, []); g.get(k).push(p.id); }
      return g;
    },
    select(a) { const want = new Set(ids(a || [])); for (const p of parts) { const s = st(p); if (!!s.sel !== want.has(p)) { s.sel = want.has(p); paint(p); } } return api; },
    hover(a) { const want = new Set(ids(a || [])); for (const p of parts) { const s = st(p); if (!!s.hov !== want.has(p)) { s.hov = want.has(p); paint(p); } } return api; },
    ghost(a, on = true) { for (const p of ids(a)) { st(p).ghost = on; paint(p); } return api; },
    mark(a, on = true) { for (const p of ids(a)) { st(p).mark = on; paint(p); } return api; },
    tint(a, colour) { for (const p of ids(a)) { st(p).tint = colour || null; paint(p); } return api; },
    show(a, on = true) { for (const p of ids(a)) { p.shown = on; paint(p); } return api; },
    showAll() { for (const p of parts) { p.shown = true; st(p).ghost = false; paint(p); } return api; },
    isolate(a) { const want = new Set(ids(a)); for (const p of parts) { st(p).ghost = !want.has(p); paint(p); } return api; },
    explode(t, x = {}) {
      const by = x.by || 'element'; const f = typeof by === 'function' ? by : p => p[by] || p.layer; const reach = (x.reach || 1) * span * 0.55;
      const g = new Map(); for (const p of parts) { const k = f(p); if (!g.has(k)) g.set(k, new THREE.Box3()); g.get(k).union(p._box); }
      const axis = x.axis || 'radial'; const fixed = Array.isArray(axis) ? toT(axis).normalize() : axis === 'z' ? new THREE.Vector3(0, 1, 0) : null;
      const rank = new Map(); if (axis === 'z') { const ks = [...g.keys()].filter(k => parts.some(p => p.home && f(p) === k)).sort((a, b) => (g.get(a).min.y + g.get(a).max.y) - (g.get(b).min.y + g.get(b).max.y)); ks.forEach((k, i) => rank.set(k, ks.length > 1 ? i / (ks.length - 1) : 0)); }
      for (const p of parts) {
        const gc = g.get(f(p)).getCenter(new THREE.Vector3()); let d;
        if (axis === 'z') d = fixed.clone().multiplyScalar(rank.get(f(p)) || 0);
        else if (fixed) d = fixed.clone().multiplyScalar(gc.clone().sub(centre).dot(fixed) / (span / 2));
        else d = gc.clone().sub(centre).divideScalar(span / 2);
        if (x.offset) { const q = x.offset(p); d = q ? toT(q) : d.set(0, 0, 0); p._off.copy(d.multiplyScalar(t)); }
        else p._off.copy(p.home ? d.multiplyScalar(t * reach) : d.set(0, 0, 0));
        for (const m of p.meshes) {
          m.position.copy(m.userData.pbHome).add(p._off);
        }
      }
      redraw(); placePins(); return api;
    },
    cut(c) {
      cutList = c ? [plane] : [];
      const list = cutList;
      if (c) {
        const n = Array.isArray(c.axis) ? toT(c.axis).normalize() : toT({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[c.axis || 'z']);
        const keep = c.keep || -1;
        plane.normal.copy(n).multiplyScalar(keep); plane.constant = -keep * c.at;
      }
      cutOn.value = c ? 1 : 0;
      for (const m of mats.values()) m.clippingPlanes = list; for (const m of variants.values()) m.clippingPlanes = list; edgeMat.clippingPlanes = list;
      redraw(); emit('cut', c || null); return api;
    },
    view(name = 'axon', x = {}) { const d = x.dir === 'keep' ? toM(camera.position.clone().sub(controls.target)) : DIRS[name] || DIRS.axon; const b = x.ids ? ids(x.ids).reduce((bb, p) => bb.union(p._box), new THREE.Box3()) : parts.reduce((bb, p) => p.home && p.shown ? bb.union(p._box.clone().translate(p._off)) : bb, new THREE.Box3()); fit(b.isEmpty() ? home : b, toT(d), x.ms ?? 600); return api; },
    frame(a, x = {}) { const b = ids(a).reduce((bb, p) => bb.union(p._box.clone().translate(p._off)), new THREE.Box3()); if (b.isEmpty()) return api; fit(b, camera.position.clone().sub(controls.target), x.ms ?? 600); return api; },
    lookAt(x) { fly(toT(x.eye), toT(x.target), x.ms ?? 600); return api; },
    site() { return parts.filter(p => !p.home).map(p => p.id); },
    building() { return parts.filter(p => p.home).map(p => p.id); },
    camera() { return { eye: round(toM(camera.position)), target: round(toM(controls.target)) }; },
    steps(list) { stepList = list; return api; },
    step(n) {
      if (n == null || !stepList) { for (const p of parts) { p.shown = true; st(p).mark = false; st(p).fade = false; paint(p); } return api; }
      const seen = new Set(); stepList.forEach((s, i) => { if (i <= n) ids(s.ids).forEach(p => seen.add(p)); });
      const now = new Set(ids(stepList[n].ids));
      for (const p of parts) { p.shown = seen.has(p); st(p).mark = now.has(p); st(p).fade = seen.has(p) && !now.has(p); paint(p); }
      return api;
    },
    pin(x) {
      const id = x.id || 'p' + (pins.size + 1); api.unpin(id);
      const d = document.createElement('div'); d.textContent = x.label ?? String(pins.size + 1);
      d.style.cssText = `position:absolute;left:0;top:0;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:${x.color || '#A8452A'};color:#fff;font:600 12px/22px Jost,system-ui,sans-serif;text-align:center;box-shadow:0 1px 3px #0005;pointer-events:auto;cursor:pointer`;
      d.addEventListener('click', e => { e.stopPropagation(); emit('pin', id, x); });
      pinLayer.appendChild(d); pins.set(id, Object.assign({}, x, { id, el: d })); placePins(); return id;
    },
    unpin(id) { const p = pins.get(id); if (p) { p.el.remove(); pins.delete(id); } return api; },
    pins() { return [...pins.values()].map(({ el, ...x }) => x); },
    hit(clientX, clientY) { return hit({ clientX, clientY }); },
    hitRay(origin, direction, far = Infinity) { ray.set(toT(origin), toT(direction).normalize()); ray.far = far; const h = cast(); ray.far = Infinity; return h; },
    drive(fn) { driver = fn || null; controls.enabled = !driver; redraw(); return api; },
    measure(a, b) { const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); return { feet: d, text: feetInches(d) }; },
    project(pt) {
      const v = toT(pt).project(camera); const w = el.clientWidth, h = el.clientHeight;
      return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, visible: v.z > -1 && v.z < 1 };
    },
    snapshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
    redraw,
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); pinLayer.remove(); },
  };
  function loop() {
    raf = requestAnimationFrame(loop);
    if (tween) {
      const k = Math.min(1, (performance.now() - tween.at) / tween.ms); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(tween.e0, tween.e1, e); controls.target.lerpVectors(tween.t0, tween.t1, e); if (k >= 1) tween = null; dirty = true;
    }
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (driver) { driver(dt); dirty = true; } else if (controls.update()) dirty = true;
    if (!dirty) return; dirty = false;
    renderer.render(scene, camera); placePins();
  }
  size(); await load(o.glb); if (parts.length) api.view('axon', { ms: 0 }); loop();
  return api;
}
