import { mount, feetInches } from './viewer.js';
import { addSite, sunAt } from './ground.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import * as THREE from 'three';
import { L, CLAD, noise, painted, ground as groundPaint, glass, gravel, ink, earth, houseColour } from './paint.js';
import { woods, shadeMap } from './woods.js';
export const $ = id => document.getElementById(id), D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); e.append(...kids.filter(x => x != null)); return e; };
export const inches = x => feetInches(Math.round(Math.abs(x) * 12) / 12);
export const against = f => { const near = 0.75, u = f.over_up, d = f.over_down, level = Math.abs(d) < near ? 'level with the ground downhill' : Math.abs(u) < near ? 'level with the ground uphill' : null; if (u < -near) return [level || `${inches(d)} above the ground downhill`, `${inches(u)} below it uphill`]; if (level) return [level]; return [`${inches(u)} above the ground uphill`]; };
export const SEASONS = [['summer', 'Summer'], ['equinox', 'Spring and fall'], ['winter', 'Winter']];
const toT = p => new THREE.Vector3(p[0], p[2], -p[1]), EYE = 5.5;
let paper = null;
export async function world(host, { base, story, stage, still, calm, narrow, step = () => {} }) {
const page = await fetch(base + 'house.json').then(r => { if (!r.ok) throw new Error('no house'); return r.json(); });
const H = page.house, G = page.ground, bytes = f => fetch(base + f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); });
step(0.1); const [house, nearRaw, treeRaw] = await Promise.all([bytes('house.glb').then(b => { step(0.5); return b; }), bytes(page.near.file), bytes(page.trees.file)]);
const v = await mount(host, { glb: house, edges: false, keepClip: true, background: null, groupBy: 'name' });
v.view = v.frame = () => v;
step(0.7); const cam = v.controls.object, R = v.renderer, canvas = R.domElement; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The house on its land, in three dimensions');
const site = await addSite(v, { ground: G, buildings: [], parcels: [], roads: [], pin: { at: H.centre } }, { base, trees: false, contourLabels: false, host: true, clip: false, paper: '#ffffff', leafOff: null });
site.setPin(false); site.setLines(false); step(0.85);
const N = page.near, nz = new Uint16Array(nearRaw), hole = 65535, x9 = N.x0 + (N.nx - 1) * N.dx, y9 = N.y0 + (N.ny - 1) * N.dy;
function heightAt(x, y) {
  if (x >= N.x0 && y >= N.y0 && x <= x9 && y <= y9) { const u = (x - N.x0) / N.dx, w = (y - N.y0) / N.dy, i = Math.min(N.nx - 2, Math.floor(u)), j = Math.min(N.ny - 2, Math.floor(w)), a = u - i, b = w - j, k = j * N.nx + i, q = [nz[k], nz[k + 1], nz[k + N.nx], nz[k + N.nx + 1]]; if (q.includes(hole)) return null; const [p, r, s, t] = q.map(z => N.zmin + z * N.zscale); return (p * (1 - a) + r * a) * (1 - b) + (s * (1 - a) + t * a) * b; }
  return site.heightAt(x, y);
}
const gz = (x, y) => heightAt(x, y) ?? H.lowest, W0 = (G.nx - 1) * G.dx, H0 = (G.ny - 1) * G.dy;
L.uNoise.value = paper = paper || noise(); const trees = new Float32Array(treeRaw), cover = shadeMap(trees, page.trees.count, page.roads, [G.x0, G.y0, W0, H0]);
const land = groundPaint({ cover, box: new THREE.Vector4(G.x0, G.y0, W0, H0), zlow: G.zmin, zhigh: G.zmax }), LAND = land.userData.own;
{
  const tiles = []; site.group.traverse(n => { if (n.isMesh && n.geometry.attributes.aSlope) tiles.push(n); }); const shade = tiles[0].customDepthMaterial;
  for (const m of site.group.children) if (m.isMesh) m.visible = false;
  for (const t of tiles) {
    const p = t.geometry.attributes.position, ix = t.geometry.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) { const x = (p.getX(ix[i]) + p.getX(ix[i + 1]) + p.getX(ix[i + 2])) / 3, y = -(p.getZ(ix[i]) + p.getZ(ix[i + 1]) + p.getZ(ix[i + 2])) / 3; if (!(x > N.x0 && x < x9 && y > N.y0 && y < y9)) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
    if (keep.length < ix.length) t.geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(keep), 1)); t.material = land;
  }
  const P = new Float32Array(N.nx * N.ny * 3), nm = new Float32Array(P.length), I = [], z = (i, j) => { const q = nz[j * N.nx + i]; return q === hole ? null : N.zmin + q * N.zscale; };
  for (let j = 0, k = 0; j < N.ny; j++) for (let i = 0; i < N.nx; i++, k += 3) {
    const h = z(i, j); P[k] = N.x0 + i * N.dx; P[k + 1] = h ?? H.lowest; P[k + 2] = -(N.y0 + j * N.dy); const a = z(Math.max(0, i - 1), j) ?? h, b = z(Math.min(N.nx - 1, i + 1), j) ?? h, c = z(i, Math.max(0, j - 1)) ?? h, d = z(i, Math.min(N.ny - 1, j + 1)) ?? h, gx = (b - a) / (2 * N.dx), gy = (d - c) / (2 * N.dy), l = Math.hypot(gx, gy, 1); nm[k] = -gx / l; nm[k + 1] = 1 / l; nm[k + 2] = gy / l;
    if (i < N.nx - 1 && j < N.ny - 1 && h != null && z(i + 1, j) != null && z(i, j + 1) != null && z(i + 1, j + 1) != null) { const a = j * N.nx + i; I.push(a, a + 1, a + N.nx, a + 1, a + N.nx + 1, a + N.nx); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); g.setIndex(I); const m = new THREE.Mesh(g, land); m.receiveShadow = m.castShadow = true; m.customDepthMaterial = shade; m.raycast = () => {}; v.scene.add(m);
}
const doors = (H.doors || []).map(d => ({ ...d, nodes: [], open: 0, want: 0 }));
const cladOf = n => { for (const k in page.cladding || {}) if (n.includes(k)) { const c = page.cladding[k]; return CLAD[c.kind] ? CLAD[c.kind](c.at) : ''; } return ''; };
const mats = [land], shut = [], lines = ink(), GL = glass(); mats.push(GL);
function hang(n) { const k = /leaf_(\d+)/.exec(n.name); if (k) { doors[+k[1]].nodes.push(n); n.matrixAutoUpdate = false; n.frustumCulled = false; } }
for (const p of v.parts) for (const m of p.meshes) {
  hang(m);
  const n = m.name.toLowerCase(); m.receiveShadow = true;
  if (/^(path)/.test(n)) m.material = gravel(); else { m.castShadow = true; m.material = /glass/.test(n) ? GL : painted({ clad: cladOf(n) }); if (m.material !== GL) m.material.userData.own.uBase.value.copy(houseColour(n, m.userData.pbBase.color)); }
  mats.push(m.material); if (/^shut/.test(n)) shut.push(m);
}
v.scene.traverse(n => { if (n.isLineSegments && !n.isLineSegments2 && /^lines/.test(n.name)) { n.material = lines; n.raycast = () => {}; hang(n); if (/shut/.test(n.name)) shut.push(n); } });
for (const s of shut) s.visible = false;
const swing = new THREE.Matrix4(), T0 = new THREE.Matrix4();
function turnDoor(d, k) { d.open = k; T0.makeTranslation(-d.hinge[0], 0, d.hinge[1]); swing.makeTranslation(d.hinge[0], 0, -d.hinge[1]).multiply(new THREE.Matrix4().makeRotationY(d.turn * D * k)).multiply(T0); for (const n of d.nodes) { n.matrix.copy(swing); n.matrixWorldNeedsUpdate = true; } }
const wood = woods(trees, page.trees.count, { heightAt }); v.scene.add(wood.group);
const property = page.line ? site.drape(page.line, { closed: true, color: '#8a3f2a', width: 1.6, step: 5, lift: 1.2 }) : null; if (property && property.line) { property.line.visible = false; property.line.renderOrder = 9; property.line.material.transparent = true; property.line.material.depthTest = false; }
const S = page.sun, year = 2027, sun = v.sun; v.scene.traverse(n => { if (n.isHemisphereLight) n.intensity = 0; }); v.fill.intensity = 0; sun.intensity = 1; sun.color.set('#fff'); sun.castShadow = true; v.scene.add(sun.target);
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; { const q = Math.min(innerWidth, innerHeight) > 700 && !matchMedia('(pointer: coarse)').matches ? 4096 : 2048; sun.shadow.mapSize.set(q, q); } sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12; sun.shadow.radius = 2.4;
const where = (season, hours) => sunAt({ lat: S.lat, lon: S.lon, date: `${year}-${story.seasons[season]}`, hours, standard: S.standard });
const daylight = season => { const find = (a, b) => { for (let i = 0; i < 26; i++) { const m = (a + b) / 2; (where(season, a).altitude > 0) === (where(season, m).altitude > 0) ? a = m : b = m; } return (a + b) / 2; }; return { rise: find(2, 13), set: find(13, 23) }; };
const now = { season: 'summer', hours: 10, reach: 150, at: [...H.centre] }; const tint = [new THREE.Color('#ffe0bd'), new THREE.Color('#fffaf0')], shadeOf = [new THREE.Color('#bfb9c6'), new THREE.Color('#c9ced6')], skyOf = [[243, 226, 208], [220, 230, 234]];
function shine() {
  const a = where(now.season, now.hours), az = (a.azimuth - (S.turn || 0)) * D, al = Math.max(a.altitude, 1.2) * D, dir = new THREE.Vector3(Math.sin(az) * Math.cos(al), Math.sin(al), -Math.cos(az) * Math.cos(al)); const c = [...now.at, gz(...now.at) + 8], day = ease(1, 20, a.altitude);
  sun.target.position.copy(toT(c)); sun.position.copy(toT(c)).addScaledVector(dir, 1500); sun.target.updateMatrixWorld(); const q = sun.shadow.camera; q.left = q.bottom = -now.reach; q.right = q.top = now.reach; q.near = 300; q.far = 2700; q.updateProjectionMatrix();
  L.uUp.value = Math.sin(al); L.uSunTint.value.copy(tint[0]).lerp(tint[1], day); L.uShade.value.copy(shadeOf[0]).lerp(shadeOf[1], day); L.uGlow.value = 1 - ease(1, 15, a.altitude); L.uDay.value = mix(0.72, 1, ease(-1, 7, a.altitude)); LAND.uSnow.value = now.season === 'winter' ? 1 : 0;
  const s = skyOf[0].map((x, i) => Math.round(mix(x, skyOf[1][i], day))); stage.style.setProperty('--sky', `rgb(${s})`); wood.sun(dir); R.shadowMap.needsUpdate = true; v.redraw(); return a;
}
function setSeason(k) { if (now.season !== k) { now.season = k; wood.season(k); } }
function goodHour(face) { const d = daylight('summer'); let best = 10, least = 1e9; for (let h = d.rise + 1.2; h < d.set - 1; h += 0.25) { const a = where('summer', h), on = Math.cos((a.azimuth - face) * D) * Math.cos(a.altitude * D), k = -1.8 * Math.min(on, 0.40) + Math.abs(a.altitude - 36) / 50; if (k < least) { least = k; best = h; } } return best; }
const c0 = H.centre, down = H.down, side = H.side, low = Math.min(H.lowest, H.meets.ground_down), [a0, a1, b0, b1, , top] = H.box, corner = (a, b, z) => [c0[0] + down[0] * a + side[0] * b, c0[1] + down[1] * a + side[1] * b, z];
const BOX = [a0, a1].flatMap(a => [b0, b1].flatMap(b => [low, top].map(z => corner(a, b, z)))), turned = (d, deg) => { const c = Math.cos(deg * D), s = Math.sin(deg * D); return [d[0] * c + side[0] * s * 1, d[1] * c + side[1] * s * 1]; };
const bearing = d => (Math.atan2(d[0], d[1]) / D + 360) % 360, W = () => stage.clientWidth || 1, Hh = () => stage.clientHeight || 1, tight = () => W() < 1200;
function open(kind) {
  const w = W(), h = Hh(); if (kind === 'bare') return { x: 0, y: 0, w, h }; const lead = kind === 'opening' ? [...stage.querySelectorAll('.lead')].find(n => n.offsetParent && n.closest('.showing')) || stage.querySelector('.lead') : null;
  if (narrow.matches) { if (kind === 'closing') return { x: 0, y: 0, w, h: h * 0.36 }; if (lead) return { x: 0, y: lead.offsetHeight + 8, w, h: h - lead.offsetHeight - 8 }; return { x: 0, y: 0, w, h: h - $('panel').offsetHeight }; }
  if (kind === 'closing') return { x: 0, y: 0, w: w - $('closing').offsetWidth, h }; if (lead) return { x: w * 0.36, y: h * 0.12, w: w * 0.64, h: h * 0.88 }; const p = $('panel').offsetWidth; return { x: p, y: 0, w: w - p, h };
}
function compose({ way, tilt = null, points = BOX, fov = 34, share = [0.6, 0.6], sit = [0.5, 0.5], kind, about = null, min = 24, max = 900 }) {
  const f = open(kind), h = Hh(), F = h / 2 / Math.tan(fov * D / 2), mid = about || [0, 1, 2].map(i => (Math.min(...points.map(p => p[i])) + Math.max(...points.map(p => p[i]))) / 2), t = (tilt || 0) * D, back = [way[0] * Math.cos(t), way[1] * Math.cos(t), Math.sin(t)];
  const look = d => { const eye = tilt == null ? [mid[0] + way[0] * d, mid[1] + way[1] * d, gz(mid[0] + way[0] * d, mid[1] + way[1] * d) + EYE] : mid.map((x, i) => x + back[i] * d), fw = back.map(x => -x), r = [fw[1], -fw[0], 0], l = Math.hypot(...r) || 1, rt = r.map(x => x / l), up = [rt[1] * fw[2], -rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]], q = points.map(p => { const e = p.map((x, i) => x - eye[i]), z = Math.max(1, e[0] * fw[0] + e[1] * fw[1] + e[2] * fw[2]); return [(e[0] * rt[0] + e[1] * rt[1]) / z * F, (e[0] * up[0] + e[1] * up[1] + e[2] * up[2]) / z * F]; }), X = q.map(p => p[0]), Y = q.map(p => p[1]); return { eye, fw, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] }; };
  let a = min, b = max; for (let i = 0; i < 40; i++) { const m = (a + b) / 2, q = look(m).box; q[2] - q[0] <= share[0] * f.w && q[3] - q[1] <= share[1] * f.h ? b = m : a = m; }
  const { eye, fw, box } = look(b); return { eye, target: eye.map((x, i) => x + fw[i] * b), fov, px: f.x + f.w * sit[0] - (box[0] + box[2]) / 2, py: f.y + f.h * sit[1] + (box[1] + box[3]) / 2 };
}
const valleyWay = turned(down, 24), upWay = turned(down.map(x => -x), 32), highWay = turned(down, 40);
const ring = page.line, lotBox = () => { if (ring) return ring.map(p => [...p, gz(...p)]); const r = 300; return [[-r, -r * 0.7], [r, -r * 0.7], [r, r * 0.7], [-r, r * 0.7]].map(p => [c0[0] + p[0], c0[1] + p[1], low]); };
const vig = (at, r, soft = 0.45) => ({ x: at[0], y: at[1], r, soft }), OVER = { x: c0[0], y: c0[1] };
const CUT = { f: [-down[1], down[0]] }; CUT.at = page.section_at ?? 2.6;
const VIEWS = {
  opening: () => { const n = narrow.matches; return { cam: compose({ way: highWay, tilt: 14, fov: 24, share: n ? [0.80, 0.66] : [0.66, 0.74], sit: n ? [0.5, 0.56] : [0.52, 0.60], kind: 'opening' }), vig: vig(c0, n ? 120 : 150, 0.62), hour: goodHour(bearing(down)), reach: 170, haze: [400, 1600] }; },
  arrive: () => ({ cam: compose({ way: upWay, fov: narrow.matches ? 46 : 38, share: [narrow.matches ? 0.84 : 0.68, 0.62], sit: [0.5, 0.55] }), vig: vig(c0, 520), hour: goodHour(bearing(down) + 180), reach: 150, haze: [150, 760] }),
  valley: () => ({ cam: compose({ way: valleyWay, fov: narrow.matches ? 46 : 36, share: [narrow.matches ? 0.84 : 0.64, 0.70], sit: [0.5, 0.52] }), vig: vig(c0, 520), hour: goodHour(bearing(down)), reach: 150, haze: [150, 760] }),
  porch: () => { const f = open(), p = H.porch, n = narrow.matches; return { cam: { eye: p.eye, target: [p.eye[0] + p.look[0] * 60, p.eye[1] + p.look[1] * 60, p.eye[2]], fov: n ? 68 : 60, px: f.x + f.w * 0.5, py: f.y + f.h * 0.42 }, vig: vig([c0[0] + down[0] * 200, c0[1] + down[1] * 200], 560, 0.5), hour: 8.6, reach: 190, haze: [240, 1000], inside: true, deep: 0.62 }; },
  section: () => { const n = narrow.matches, w = n ? 0.62 : tight() ? 0.54 : 0.56; return { cam: compose({ way: CUT.f.map(x => -x), tilt: 0, fov: 5, share: [w, n ? 0.5 : 0.52], sit: n ? [0.36, 0.52] : tight() ? [0.37, 0.50] : [0.42, 0.50], max: 9000 }), vig: vig(c0, 420), hour: 10, reach: 150, haze: [40, 520], cut: true, deep: 0.42 }; },
  day: () => ({ cam: compose({ way: highWay, tilt: 30, fov: 24, share: narrow.matches ? [0.70, 0.6] : [0.50, 0.54], sit: [0.5, 0.54] }), vig: vig(c0, narrow.matches ? 170 : 230, 0.5), hour: null, reach: 230, haze: [600, 2400] }),
  land: () => { const q = lotBox(), m = [0, 1].map(i => (Math.min(...q.map(p => p[i])) + Math.max(...q.map(p => p[i]))) / 2), r = Math.max(...q.map(p => Math.hypot(p[0] - m[0], p[1] - m[1]))); return { cam: compose({ way: [0, -1], tilt: 89.96, points: q.map(p => [p[0], p[1], low]), fov: 14, share: narrow.matches ? [0.92, 0.72] : [0.86, 0.74], sit: [0.5, 0.48], max: 9000 }), vig: vig(m, r * 1.42, 0.35), hour: 9.5, reach: 520, haze: [9000, 20000], plan: true }; },
  study: (st, kind) => { const n = narrow.matches, m = [0, 1].map(i => st.points.reduce((s, p) => s + p[i], 0) / st.points.length); return { cam: compose({ way: st.way, points: st.points, fov: kind === 'bare' ? 30 : n ? 46 : 36, share: kind === 'bare' ? [0.80, 0.80] : [n ? 0.90 : 0.72, 0.72], sit: kind === 'bare' ? [0.5, 0.56] : [0.5, 0.54], kind }), vig: vig(m, 520), hour: goodHour(bearing(st.way)), reach: 150, haze: [150, 760] }; },
  closing: () => ({ cam: compose({ way: turned(down, 34), tilt: 13, fov: 24, share: [0.76, 0.6], sit: [0.5, 0.54], kind: 'closing' }), vig: vig(c0, 130, 0.6), hour: goodHour(bearing(down)), reach: 170, haze: [400, 1600] }),
};
let seen = null, cut = null, freeOn = false, walking = null;
function aim(c) { const w = W(), h = Hh(); cam.fov = c.fov; cam.setViewOffset(w, h, w / 2 - c.px, h / 2 - c.py, w, h); v.lookAt({ eye: c.eye, target: c.target, ms: 0 }); seen = c; }
function dress(q) { L.uVig.value.set(q.vig.x, q.vig.y, q.vig.r, q.vig.soft); L.uDeep.value = q.deep ?? 1; wood.casts(q.plan ? () => false : null); R.shadowMap.needsUpdate = true; const d = Math.hypot(...q.cam.eye.map((x, i) => x - (c0[i] ?? low))), far = q.cut || q.plan ? 0 : Math.max(0, d - 190); site.setHaze({ near: q.haze[0] + far, far: q.haze[1] + far * 1.6, eye: !q.cut }); }
const box2 = new THREE.Vector3(), ahead = new THREE.Vector3();
function stroll() {
  const e = cam.position; if (cam.near !== 0.12 || cam.far !== 2600) { cam.near = 0.12; cam.far = 2600; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); cam.getWorldDirection(ahead); L.uPx.value = R.getPixelRatio(); L.uFoot.value = 24 * Math.tan(cam.fov * D / 2) / Hh(); lines.opacity = 0.6;
  const hz = Hh() / 2 + Hh() / 2 / Math.tan(cam.fov * D / 2) * Math.tan(clamp(Math.asin(clamp(ahead.y, -1, 1)), -1.4, 1.4)), hs = `${clamp(hz / Hh() * 100, -40, 140).toFixed(1)}%`; if (hs !== before.hz) { before.hz = hs; stage.style.setProperty('--horizon', hs); }
  wood.draw(cam, e, { vig: { x: L.uVig.value.x, y: L.uVig.value.y, z: L.uVig.value.z }, house: null, cut: null, high: 0, near: 7, from: 60, key: 'walk' });
}
function before() {
  if (walking) return stroll();
  const e = cam.position, t = v.controls.target, d = e.distanceTo(t), pitch = Math.asin(clamp((e.y - t.y) / d, -1, 1)) / D, up = e.y - gz(e.x, -e.z), long = cam.fov < 8;  const knife = cut ? (c0[0] - e.x) * CUT.f[0] + (c0[1] + e.z) * CUT.f[1] + cut.s - 0.3 : 0; const nr = knife > 1 && long ? knife : long ? Math.max(1, d - 420) : clamp(Math.min(up * 0.3, d * 0.05), 0.35, 60), fr = long ? d + 1400 : Math.max(5000, d * 3); if ((cut ? cam.near !== nr : Math.abs(cam.near - nr) > nr * 0.02) || cam.far !== fr) { cam.near = nr; cam.far = fr; cam.updateProjectionMatrix(); }
  L.uPx.value = R.getPixelRatio(); L.uFoot.value = 2 * d * Math.tan(cam.fov * D / 2) / Hh(); lines.opacity = clamp(0.86 - L.uFoot.value * 2.2, 0.10, 0.74); const q = { x0: 9, y0: 9, x1: -9, y1: -9, far: 0 }; cam.updateMatrixWorld(); let behind = false;
  for (const p of BOX) { box2.copy(toT(p)); q.far = Math.max(q.far, Math.hypot(box2.x - e.x, box2.z - e.z)); box2.applyMatrix4(cam.matrixWorldInverse); if (box2.z > -1) behind = true; box2.applyMatrix4(cam.projectionMatrix); q.x0 = Math.min(q.x0, box2.x); q.x1 = Math.max(q.x1, box2.x); q.y0 = Math.min(q.y0, box2.y); q.y1 = Math.max(q.y1, box2.y); }
  const F = Hh() / 2 / Math.tan(cam.fov * D / 2), hz = (seen ? seen.py : Hh() / 2) - F * Math.tan(pitch * D), hs = `${clamp(hz / Hh() * 100, -40, 100).toFixed(1)}%`; if (hs !== before.hz) { before.hz = hs; stage.style.setProperty('--horizon', hs); }
  const mid = Math.hypot(e.x - c0[0], -e.z - c0[1]); q.far = mid; wood.draw(cam, e, { vig: { x: L.uVig.value.x, y: L.uVig.value.y, z: L.uVig.value.z }, house: behind ? null : q, cut: cut && cut.t > 0.5 ? (x, y) => (x - c0[0]) * CUT.f[0] + (y - c0[1]) * CUT.f[1] - cut.s : null, high: ease(38, 62, pitch), near: behind ? 8 : 26, from: Math.max(60, mid * 0.92), key: cut ? cut.s.toFixed(1) : '' }); notes();
}
site.scene2(before);
let face = null, faceMat = earth(), plane = new THREE.Plane();
function openCut(s) {
  const f = CUT.f; plane.normal.set(f[0], 0, -f[1]); plane.constant = -(f[0] * c0[0] + f[1] * c0[1] + s); if (!cut) { for (const m of [...mats, lines]) { m.clippingPlanes = [plane]; } for (const q of shut) q.visible = true; L.uCutting.value = 1; } cut = { s, t: 1 };
  if (face) { v.scene.remove(face); face.traverse(n => n.geometry && n.geometry.dispose()); } face = new THREE.Group(); const at = (t, z, k = 0) => toT([c0[0] + down[0] * t + f[0] * (s + k), c0[1] + down[1] * t + f[1] * (s + k), z]), pos = [], dn = [], line = [], ghost = []; let was = null;
  const put = (t, z, k) => { const q = at(t, z, -0.06); pos.push(q.x, q.y, q.z); dn.push(k); }, deep = 70, top1 = new Map(), topAt = t => { const x = c0[0] + down[0] * t + f[0] * s, y = c0[1] + down[1] * t + f[1] * s; return heightAt(x, y); }, lie = t => { const q = Math.round(t / 4) * 4; if (!top1.has(q)) { let n = 0, z = 0; for (let k = -36; k <= 36; k += 4) { const h = topAt(q + k); if (h != null) { z += h; n++; } } top1.set(q, n ? z / n : H.lowest); } return top1.get(q); };
  for (let t = -330; t <= 330; t += Math.abs(t) < 70 ? 0.5 : 3) { const x = c0[0] + down[0] * t + f[0] * s, y = c0[1] + down[1] * t + f[1] * s, h = heightAt(x, y), q = [t, h ?? H.lowest - 0.35, h != null]; const flat = was && was[2] !== q[2] ? (q[2] ? was[1] : q[1]) : null;
    if (was) { const e = (t, z) => put(t, z, lie(t) - z); e(was[0], was[1] - deep); e(t, q[1] - deep); e(t, flat ?? q[1]); e(was[0], was[1] - deep); e(t, flat ?? q[1]); e(was[0], flat ?? was[1]); if (was[2] && q[2]) { const A = at(was[0], was[1], -0.12), B = at(t, q[1], -0.12); line.push(A.x, A.y, A.z, B.x, B.y, B.z); } } was = q; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDown', new THREE.Float32BufferAttribute(dn, 1)); const m = new THREE.Mesh(g, faceMat); m.raycast = () => {}; face.add(m);
  const stroke = (seg, o) => { const lg = new LineSegmentsGeometry(); lg.setPositions(seg); const l = new LineSegments2(lg, new LineMaterial(o)); if (o.dashed) l.computeLineDistances(); l.raycast = () => {}; l.renderOrder = 8; face.add(l); }; if (line.length) stroke(line, { color: '#2b2b28', linewidth: 2.2 });
  if (H.today) { const q = H.today.filter(p => p[0] >= -110 && p[0] <= 110); for (let i = 0; i + 1 < q.length; i++) { const A = at(q[i][0], q[i][1], -0.16), B = at(q[i + 1][0], q[i + 1][1], -0.16); ghost.push(A.x, A.y, A.z, B.x, B.y, B.z); } let run = 0; const dash = []; for (let i = 0; i < ghost.length; i += 6) { const a = new THREE.Vector3(ghost[i], ghost[i + 1], ghost[i + 2]), b = new THREE.Vector3(ghost[i + 3], ghost[i + 4], ghost[i + 5]); if (run++ % 2 === 0) dash.push(...a.toArray(), ...a.clone().lerp(b, 1).toArray()); } if (Math.abs(s) < 6) stroke(dash, { color: '#8a3f2a', linewidth: 1.5, depthTest: false }); }
  v.scene.add(face); v.redraw();
}
function closeCut() { if (!cut) return; for (const m of [...mats, lines]) m.clippingPlanes = []; for (const q of shut) q.visible = false; L.uCutting.value = 0; cut = null; if (face) { v.scene.remove(face); face = null; } R.shadowMap.needsUpdate = true; v.redraw(); }
let marks = [];
function mark(p, node, place) { $('notes').append(node); marks.push({ p, node, place }); }
function unmark() { for (const m of marks) m.node.remove(); marks = []; }
function notes() { for (const m of marks) { const s = v.project(m.p); m.node.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; if (m.place) m.place(m.node, s); } }
function sectionNotes() { const t = H.box[1] + 2.5; for (const f of H.meets.floors) { const z = f.ffe, n = el('div', { class: tight() ? 'floor small' : 'floor' }, el('i'), el('div', {}, el('b', {}, f.name), ...(tight() ? [`${inches(f.over_up)} ${f.over_up < 0 ? 'below' : 'above'}`] : against(f)).map((x, i) => el('span', {}, i ? x : x[0].toUpperCase() + x.slice(1))))); if (tight() && f === H.meets.floors.reduce((a, b) => a.ffe > b.ffe ? a : b)) n.append(el('em', {}, 'Heights from the ground on the uphill side')); mark([c0[0] + down[0] * t + CUT.f[0] * CUT.at, c0[1] + down[1] * t + CUT.f[1] * CUT.at, z], n); } }
function landNotes() {
  mark([...c0, top], el('div', { class: 'here' }, el('i'), el('span', {}, 'The house'))); if (!ring) return; let best = 0, L0 = 0, len = i => Math.hypot(ring[(i + 1) % ring.length][0] - ring[i][0], ring[(i + 1) % ring.length][1] - ring[i][1]); for (let i = 0; i < ring.length; i++) if (len(i) > L0) { L0 = len(i); best = i; }
  const a = ring[best], b = ring[(best + 1) % ring.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = el('div', { class: 'along' }, el('span', {}, 'Property line')); mark([...m, gz(...m)], n, node => { const p = v.project([...a, low]), q = v.project([...b, low]); let r = Math.atan2(q.y - p.y, q.x - p.x); if (r > Math.PI / 2) r -= Math.PI; if (r < -Math.PI / 2) r += Math.PI; const c = [ring.reduce((s, x) => s + x[0], 0) / ring.length, ring.reduce((s, x) => s + x[1], 0) / ring.length], k = v.project([...c, low]), mid = v.project([...m, low]), up = -Math.sin(r) * (k.x - mid.x) + Math.cos(r) * (k.y - mid.y) > 0; node.firstChild.style.transform = `rotate(${r}rad) translate(-50%, ${up ? '-150%' : '55%'})`; });
}
function survey(on) { $('survey').classList.toggle('on', on); if (!on) return; const per = 2 * v.camera().eye.map((x, i) => x - v.camera().target[i]).reduce((s, x) => Math.hypot(s, x), 0) * Math.tan(cam.fov * D / 2) / Hh(), ft = [25, 50, 100, 200, 400].find(n => n / per > 70) || 400; $('scale').textContent = `${ft} feet`; $('survey').style.setProperty('--bar', (ft / per).toFixed(1) + 'px'); }
let flight = 0, drift = 0, view = null;
const polar = c => { const d = c.eye.map((x, i) => x - c.target[i]), l = Math.hypot(...d); return { az: Math.atan2(d[1], d[0]), el: Math.asin(clamp(d[2] / l, -1, 1)), l }; };
function settle(q) { dress(q); aim(q.cam); now.reach = q.reach; now.at = q.plan ? [q.vig.x, q.vig.y] : [...c0]; }
async function travel(q, ms) {
  const n = ++flight; cancelAnimationFrame(drift); v.controls.enabled = false; const g = v.controls.enableDamping; v.controls.enableDamping = false; v.controls.update(); v.controls.enableDamping = g && freeOn;
  const from = seen ? { ...seen, ...v.camera() } : q.cam, vg = L.uVig.value.clone(), h0 = now.hours, h1 = q.hour ?? now.hours; if (!q.cut) closeCut();
  if (ms && seen) {
    const mid = [...c0, (low + top) / 2], P = c => { const d = c.eye.map((x, i) => x - mid[i]), l = Math.hypot(...d) || 1; return { az: Math.atan2(d[1], d[0]), el: Math.asin(clamp(d[2] / l, -1, 1)), l }; }, a = P(from), b = P(q.cam), A = polar(from), B = polar(q.cam), turn = (y, x) => ((y - x + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI, plan = c => Math.abs(c.el) > 1.5; if (plan(a)) a.az = b.az; if (plan(b)) b.az = a.az;
    const start = performance.now(); let last = -1; now.reach = Math.max(now.reach, q.reach);
    await new Promise(done => { (function frame() {
      if (n !== flight) return done(); const k = Math.min(1, (performance.now() - start) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; if (k >= 1) return done();
      const az = a.az + turn(b.az, a.az) * e, eU = mix(a.el, b.el, e), l = Math.exp(mix(Math.log(a.l), Math.log(b.l), e)), eye = [mid[0] + Math.cos(az) * Math.cos(eU) * l, mid[1] + Math.sin(az) * Math.cos(eU) * l, mid[2] + Math.sin(eU) * l], floor = gz(eye[0], eye[1]) + 4.5; if (!q.cut) eye[2] = Math.max(eye[2], Math.min(floor, mix(from.eye[2], q.cam.eye[2], e) + 40));
      const la = A.az + turn(B.az, A.az) * e, lu = mix(A.el, B.el, e), ll = Math.exp(mix(Math.log(A.l), Math.log(B.l), e)), t = Math.tan(mix(from.fov, q.cam.fov, e) * D / 2), target = [eye[0] - Math.cos(la) * Math.cos(lu) * ll, eye[1] - Math.sin(la) * Math.cos(lu) * ll, eye[2] - Math.sin(lu) * ll];
      L.uVig.value.set(mix(vg.x, q.vig.x, e), mix(vg.y, q.vig.y, e), mix(vg.z, q.vig.r, e), mix(vg.w, q.vig.soft, e)); aim({ eye, target, fov: 2 * Math.atan(t) / D, px: mix(from.px, q.cam.px, e), py: mix(from.py, q.cam.py, e) });
      if (h1 !== h0 && Math.floor(e * 12) !== last) { last = Math.floor(e * 12); now.hours = mix(h0, h1, e); shine(); } requestAnimationFrame(frame);
    })(); });
    if (n !== flight) return false;
  }
  settle(q); now.hours = h1; shine();
  if (q.cut) { const s1 = CUT.at, s0 = -Math.max(Math.abs(H.box[2]), Math.abs(H.box[3])) - 6; if (ms) { const start = performance.now(); await new Promise(done => { (function slide() { if (n !== flight) return done(); const k = Math.min(1, (performance.now() - start) / 1100), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; openCut(mix(s0, s1, e)); k < 1 ? requestAnimationFrame(slide) : done(); })(); }); if (n !== flight) return false; } openCut(s1); }
  return true;
}
function breathe(q) { if (calm()) return; const t0 = performance.now(), n = flight, P = polar(q.cam); let last = 0; (function go(t) { if (n !== flight) return; drift = requestAnimationFrame(go); if (document.hidden || t - last < 30) return; last = t; const s = (performance.now() - t0) / 1000, az = P.az + 5 * D * Math.sin(s / 13), e = P.el + 0.8 * D * Math.sin(s / 19), c = q.cam; aim({ ...c, eye: [c.target[0] + Math.cos(az) * Math.cos(e) * P.l, c.target[1] + Math.sin(az) * Math.cos(e) * P.l, c.target[2] + Math.sin(e) * P.l] }); })(t0); }
v.on('view', () => { if (!freeOn || !v.controls.enabled) return; const t = v.controls.target, o = Math.hypot(t.x - c0[0], -t.z - c0[1]); if (o > 420) { const k = 420 / o; t.x = c0[0] + (t.x - c0[0]) * k; t.z = -c0[1] + (t.z + c0[1]) * k; } t.y = Math.max(t.y, gz(t.x, -t.z)); const g = gz(cam.position.x, -cam.position.z) + 4; if (cam.position.y < g) { cam.position.y = g; cam.lookAt(t); } });
function freely(on) { freeOn = on; if (!on) { v.controls.enabled = false; return; } const f = v.controls; f.target.copy(toT([...c0, H.floor])); f.minDistance = 30; f.maxDistance = 1100; f.maxPolarAngle = Math.PI / 2 - 0.03; f.enableDamping = !still; f.enabled = true; f.zoomToCursor = false; }
let treesOff = false, photoOn = false, photo = null;
function showTrees(on) { treesOff = !on; wood.show(on); R.shadowMap.needsUpdate = true; v.redraw(); }
async function showPhoto(on) { photoOn = on; if (on && !photo && page.aerial) { photo = await new THREE.TextureLoader().loadAsync(base + page.aerial.file); photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 8; LAND.uPhoto.value = photo; } LAND.uPhotoOn.value = photoOn && freeOn ? 1 : 0; v.redraw(); }
function line(on, behind) { if (!property || !property.line) return; property.line.visible = on; property.line.material.depthTest = !!behind; v.redraw(); }
return {
  v, H, page, L, THREE, cam, now, VIEWS, compose, vig, open, aim, dress, settle, travel, breathe, shine, season: setSeason, daylight, goodHour, bearing, highWay, doors, turnDoor, painted, glass, houseColour, cladOf, lines,
  unmark, survey, sectionNotes, landNotes, showTrees, showPhoto, line, freely, closeCut, heightAt, gz, base, wood, mats,
  eye: () => seen && { ...seen, ...v.camera() }, resume(q, eye) { settle({ ...q, cam: { ...q.cam, ...eye } }); if (q.hour != null) now.hours = q.hour; shine(); },
  stop() { flight++; cancelAnimationFrame(drift); },
  walking(on) { walking = on; if (on) { flight++; cancelAnimationFrame(drift); closeCut(); unmark(); cam.clearViewOffset(); } else before.hz = null; },
  dispose() { flight++; cancelAnimationFrame(drift); unmark(); site.scene2(null); try { site.dispose(); } catch {  } v.dispose(); R.forceContextLoss(); host.remove(); },
};
}
