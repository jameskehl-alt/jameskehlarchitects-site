import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
const INK = '#1C2F4F', BRICK = '#A8452A', PAPER = '#F7F3EC', SLATE = '#566884';
const toT = p => new THREE.Vector3(p[0], p[2], -p[1]);
const toM = v => [v.x, -v.z, v.y];
const D = Math.PI / 180;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const STEEP = [
  { upTo: 8, label: 'Under 8%', color: '#F2EBDB' }, { upTo: 15, label: '8 to 15%', color: '#EBDCB9' },
  { upTo: 25, label: '15 to 25%', color: '#D8B18B' }, { upTo: Infinity, label: 'Over 25%', color: '#AE7660' }];
export function inRing(ring, x, y) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export function toSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1]; const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
export function toRing(ring, x, y) {
  if (inRing(ring, x, y)) return 0;
  let d = Infinity; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, toSegment([x, y], ring[j], ring[i]));
  return d;
}
export function wrap(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = list => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return p.length < 3 ? p : [...side(p), ...side([...p].reverse())];
}
const dayOf = d => { const [y, m, n] = String(d).split('-').map(Number); return { y, m, n, doy: Math.round((Date.UTC(y, m - 1, n) - Date.UTC(y, 0, 1)) / 864e5) + 1, wd: new Date(Date.UTC(y, m - 1, n)).getUTCDay() }; };
export function utcOffset(date, standard = -5) {
  const { y, m, n } = dayOf(date); const first = mm => mod(-new Date(Date.UTC(y, mm - 1, 1)).getUTCDay(), 7) + 1;
  const summer = (m > 3 && m < 11) || (m === 3 && n >= first(3) + 7) || (m === 11 && n < first(11));
  return standard + (summer ? 1 : 0);
}
export function sunAt({ lat, lon, date, hours, standard = -5 }) {
  const { y, doy } = dayOf(date); const off = utcOffset(date, standard); const len = (y % 4 ? 365 : 366);
  const g = 2 * Math.PI / len * (doy - 1 + (hours - off - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hours * 60 + eq + 4 * lon - 60 * off; const ha = (tst / 4 - 180) * D; const la = lat * D;
  const s = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha); const alt = Math.asin(clamp(s, -1, 1));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha));
  return { altitude: alt / D, azimuth: mod(az / D, 360) };
}
export async function addSite(v, src, opts = {}) {
  const o = Object.assign({ clip: true, trees: true, standardOffset: -5, contourLabels: true, leafOff: ['11-10', '04-20'], paper: PAPER, gain: 1, rings: 1 }, opts);
  const W = o.frame ? o.frame.clone() : new THREE.Matrix4(), Wi = W.clone().invert();
  const site = typeof src === 'string' ? await fetch(src).then(r => { if (!r.ok) throw new Error('site'); return r.json(); }) : src;
  const base = o.base ?? (typeof src === 'string' ? src.replace(/[^/]*$/, '') : '');
  const url = o.url || (f => base + f), bin = async f => o.bytes ? o.bytes(f) : fetch(url(f)).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); });
  const [gb, tb] = await Promise.all([bin(site.ground.file), o.trees && site.trees ? bin(site.trees.file) : null]);
  const { nx, ny, x0, y0, dx, dy, zmin, zmax, zscale } = site.ground; const raw = new Uint16Array(gb, 0, nx * ny);
  const Z = new Float32Array(nx * ny); for (let i = 0; i < Z.length; i++) Z[i] = zmin + raw[i] * zscale;
  const x1 = x0 + (nx - 1) * dx, y1 = y0 + (ny - 1) * dy; const datum = Math.floor((zmin - 40) / 10) * 10;
  function heightAt(x, y) {
    const u = (x - x0) / dx, w = (y - y0) / dy; if (!(u >= 0 && w >= 0 && u <= nx - 1 && w <= ny - 1)) return null;
    const i = Math.min(nx - 2, Math.floor(u)), j = Math.min(ny - 2, Math.floor(w)), a = u - i, b = w - j, k = j * nx + i;
    return (Z[k] * (1 - a) + Z[k + 1] * a) * (1 - b) + (Z[k + nx] * (1 - a) + Z[k + nx + 1] * a) * b;
  }
  const hc = (x, y) => heightAt(clamp(x, x0, x1), clamp(y, y0, y1));
  function slopeAt(x, y, r = 10) {
    if (heightAt(x, y) == null) return null;
    const gx = (hc(x + r, y) - hc(x - r, y)) / (2 * r), gy = (hc(x, y + r) - hc(x, y - r)) / (2 * r);
    return { percent: 100 * Math.hypot(gx, gy), azimuth_deg: mod(Math.atan2(-gx, -gy) / D, 360) };
  }
  function profile(a, b, n = 60) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const out = [];
    for (let i = 0; i < n; i++) { const t = i / (n - 1), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; out.push({ d: L * t, x, y, z: heightAt(x, y) }); }
    return out;
  }
  const pin = site.pin || { at: [0, 0] }; const P = [pin.at[0], pin.at[1], pin.z ?? hc(...pin.at)];
  const fall = (pin.fall && pin.fall.azimuth_deg != null) ? pin.fall : slopeAt(P[0], P[1], 20);
  const group = new THREE.Group(); group.name = 'site'; group.matrixAutoUpdate = false; group.matrix.copy(W); const drawn = new THREE.Group(); const rod = new THREE.Group(), spot = new THREE.Group(); group.add(drawn, rod); drawn.add(spot);
  const clipMats = new Set(); let clip = [], cutL = null, level = false;
  const own = m => { m.clippingPlanes = clip; clipMats.add(m); return m; };
  const redraw = () => v.redraw();
  const PX = 2; const cv = document.createElement('canvas'); cv.width = Math.round((x1 - x0) / PX); cv.height = Math.round((y1 - y0) / PX);
  const cx = cv.getContext('2d'); const cX = x => (x - x0) / PX, cY = y => cv.height - (y - y0) / PX;
  cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height); cx.globalCompositeOperation = 'lighter';
  const trace = pts => { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(cX(p[0]), cY(p[1])) : cx.moveTo(cX(p[0]), cY(p[1]))); };
  cx.globalCompositeOperation = 'lighten';
  for (const p of site.parcels || []) if (p.ring) { trace(p.ring); cx.closePath(); cx.fillStyle = cx.strokeStyle = '#0f0'; cx.lineWidth = 1; cx.fill(); cx.stroke(); }
  cx.lineJoin = cx.lineCap = 'round';
  for (const r of site.roads || []) if (r.line) { trace(r.line); cx.strokeStyle = '#f00'; cx.lineWidth = (r.width_ft || 18) / PX; cx.stroke(); }
  const f = [Math.sin(fall.azimuth_deg * D), Math.cos(fall.azimuth_deg * D)], side = [-f[1], f[0]];
  const spots = [];
  if (o.contourLabels) for (const s of [-95, 95, 260, -260]) for (let t = -420, was = null; t <= 420; t += 2) {
    const x = P[0] + f[0] * t + side[0] * s, y = P[1] + f[1] * t + side[1] * s, z = heightAt(x, y); if (z == null) { was = null; continue; }
    if (was != null && Math.floor(z / 10) !== Math.floor(was / 10)) {
      const e = Math.round((z + was) / 20) * 10; const near = spots.some(q => Math.hypot(q.x - x, q.y - y) < (q.e === e ? 150 : 34));
      if (!near && slopeAt(x, y).percent > 3) spots.push({ x, y, e });
    }
    was = z;
  }
  for (const s of spots) { cx.fillStyle = '#00f'; cx.beginPath(); cx.arc(cX(s.x), cY(s.y), 7.5 / PX, 0, 7); cx.fill(); }
  const mask = new THREE.CanvasTexture(cv); mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 4;
  const PC = 4, cc = document.createElement('canvas'); cc.width = Math.round((x1 - x0) / PC); cc.height = Math.round((y1 - y0) / PC); const cg = cc.getContext('2d');
  const cover = new THREE.CanvasTexture(cc); cover.colorSpace = THREE.NoColorSpace; cover.generateMipmaps = false; cover.minFilter = THREE.LinearFilter;
  const C = h => new THREE.Color(h); const NB = Math.max(1, (site.bands || []).length), ND = 32;
  const U = {
    uMode: { value: 0 }, uRelief: { value: 1 }, uLow: { value: 0 }, uGain: { value: o.gain }, uGap: { value: 1 }, uKick: { value: 1 }, uSym: { value: 0 }, uCover: { value: cover }, uPhoto: { value: cover }, uLeaf: { value: C('#8FA084') }, uLines: { value: 1 }, uPx: { value: 1 }, uMask: { value: mask }, uBox: { value: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) }, uZ: { value: new THREE.Vector2(zmin, zmax) },
    uDeep: { value: C('#DAD6C0') }, uMid: { value: C('#EFE7D5') }, uHigh: { value: C('#FBF7EF') }, uInk: { value: C('#2A3A55') }, uPaper: { value: C(o.paper) }, uRoad: { value: C('#F3EBDC') }, uBrick: { value: C(BRICK) },
    uS: { value: STEEP.map(s => C(s.color)) }, uBand: { value: [...Array(NB)].map(() => new THREE.Vector4()) }, uBandW: { value: new Float32Array(NB) },
    uDig: { value: [...Array(ND)].map(() => new THREE.Vector2()) }, uDigN: { value: 0 }, uDigZ: { value: 0 },
  };
  (site.bands || []).forEach((b, i) => { const l = b.centerline; U.uBand.value[i].set(l[0][0], l[0][1], l[l.length - 1][0], l[l.length - 1][1]); U.uBandW.value[i] = b.width_ft || 0; });
  const DUG = `uniform float uDigZ; uniform int uDigN; uniform vec2 uDig[${ND}];
      bool dugOut(vec3 m) {
        if (uDigN < 3 || m.z <= uDigZ) return false; bool inside = false; int j = uDigN - 1;
        for (int i = 0; i < ${ND}; i++) { if (i >= uDigN) break; vec2 a = uDig[i], b = uDig[j]; if ((a.y > m.y) != (b.y > m.y) && m.x < (b.x - a.x) * (m.y - a.y) / (b.y - a.y) + a.x) inside = !inside; j = i; }
        return inside;
      }
      `;
  const groundMat = own(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }));
  groundMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute float aSlope; varying vec3 vM; varying vec3 vG; varying float vSlope;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vM = vec3(position.x, -position.z, position.y); vG = vec3(normal.x, -normal.z, normal.y); vSlope = aSlope;');
    sh.fragmentShader = DUG + `
      uniform float uGain, uKick, uMode, uRelief, uLines, uPx, uLow, uGap, uSym; uniform sampler2D uCover, uPhoto; uniform sampler2D uMask; uniform vec4 uBox; uniform vec2 uZ; uniform vec3 uLeaf, uDeep, uMid, uHigh, uInk, uPaper, uRoad, uBrick; uniform vec3 uS[4];
      uniform vec4 uBand[${NB}]; uniform float uBandW[${NB}];
      varying vec3 vM; varying vec3 vG; varying float vSlope;
      float level(float h, float stepFt, float px, float a, float b) {
        float q = h / stepFt, w = max(fwidth(q), 1e-6), d = abs(fract(q - 0.5) - 0.5) / w;
        return (1.0 - smoothstep(px * 0.5 - 0.5, px * 0.5 + 0.6, d)) * smoothstep(a, b, 1.0 / (w * uPx));
      }
      float rule(float d, float px) { return 1.0 - smoothstep(px * 0.5 - 0.5, px * 0.5 + 0.6, abs(d) / max(fwidth(d), 1e-6)); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        if (dugOut(vM)) discard; bool steep = uMode > 0.5 && uMode < 1.5, photo = uMode > 1.5;
        vec3 m = texture2D(uMask, (vM.xy - uBox.xy) / uBox.zw).rgb;
        float t = (vM.z - uZ.x) / (uZ.y - uZ.x);
        vec3 c = t < 0.5 ? mix(uDeep, uMid, t * 2.0) : mix(uMid, uHigh, t * 2.0 - 1.0);
        if (steep) {
          float w = max(fwidth(vSlope), 0.01) * 0.75;
          c = mix(uS[0], uS[1], smoothstep(8.0 - w, 8.0 + w, vSlope)); c = mix(c, uS[2], smoothstep(15.0 - w, 15.0 + w, vSlope)); c = mix(c, uS[3], smoothstep(25.0 - w, 25.0 + w, vSlope));
        }
        if (photo) { c = texture2D(uPhoto, (vM.xy - uBox.xy) / uBox.zw).rgb; c = mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), c, 0.8); c = mix(pow(c, vec3(0.72)) * vec3(1.17, 1.14, 0.90), uPaper, 0.12); }
        vec3 n = normalize(vec3(vG.xy * 2.6, vG.z)); float hs = dot(n, normalize(vec3(-0.55, 0.62, 0.95)));
        c *= mix(1.0, clamp(0.50 + 0.76 * hs, 0.5, 1.10), (photo ? 0.3 : 1.0) * uRelief * (steep ? 0.45 : 1.0) * (1.0 - 0.35 * uLow));
        vec2 away = normalize(vec2(1.0)); c *= 1.0 - 0.085 * uLow * smoothstep(-0.10, 0.34, dot(vG.xy, away) * 2.0);
        float own = smoothstep(0.35, 0.65, m.g); c = mix(mix(c, uPaper * 0.93, steep ? 0.5 : photo ? 0.1 : 0.34), c, own);
        float rw = clamp(fwidth(m.r) * 0.8, 0.004, 0.5); float road = smoothstep(0.5 - rw, 0.5 + rw, m.r); if (photo) road = 0.0; c = mix(c, uRoad, road * 0.9);
        if (!photo) c = mix(c, uLeaf, 0.10 * uSym * texture2D(uCover, (vM.xy - uBox.xy) / uBox.zw).r);
        if (uLines > 0.5) for (int i = 0; i < ${NB}; i++) {
          vec2 a = uBand[i].xy, ab = uBand[i].zw - a; float L = length(ab); if (L < 1.0) continue; vec2 e = ab / L, p = vM.xy - a; float s = dot(p, e), d = p.x * e.y - p.y * e.x, h = uBandW[i] * 0.5;
          float in1 = step(0.0, s) * step(s, L) * step(abs(d), h);
          float q = (s + d) / 9.0, wq = max(fwidth(q), 1e-6); float hatch = (1.0 - smoothstep(0.1 * uPx, 1.1 * uPx, abs(fract(q) - 0.5) / wq)) * smoothstep(4.0, 10.0, 1.0 / (wq * uPx));
          c = mix(c, uBrick, in1 * (0.13 + 0.26 * hatch));
          float on = step(0.0, s) * step(s, L); c = mix(c, uBrick, on * 0.55 * max(rule(d - h, 1.2 * uPx), rule(d + h, 1.2 * uPx)));
          c = mix(c, uBrick, on * 0.8 * rule(d, 1.4 * uPx) * step(fract(s / 22.0), 0.62));
        }
        float ink = max(level(vM.z, 2.0, 0.9 * uPx, 5.0, 13.0) * 0.30, level(vM.z, 10.0, 1.5 * uPx, 3.0, 9.0) * 0.62);
        ink *= (steep ? 0.5 : photo ? 0.62 : 1.0) * (1.0 - road * 0.85) * mix(0.55, 1.0, own) * (1.0 - uGap * smoothstep(0.35, 0.65, m.b));
        c = mix(c, photo ? vec3(0.96, 0.92, 0.83) : uInk, ink);
        diffuseColor.rgb = c * mix(1.0, 1.17, uRelief) * uGain;
      }`).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= uKick;');
  };
  const trash = [mask, cover]; const keep = x => (trash.push(x), x);
  const landShade = keep(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 8 }));
  landShade.onBeforeCompile = sh => {
    for (const k of ['uDig', 'uDigN', 'uDigZ']) sh.uniforms[k] = U[k];
    sh.vertexShader = 'varying vec3 vM;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vM = vec3(position.x, -position.z, position.y);');
    sh.fragmentShader = 'varying vec3 vM;\n' + DUG + sh.fragmentShader.replace('void main() {', 'void main() {\n if (dugOut(vM)) discard;');
  };
  const sN = new Float32Array(nx * ny * 3), sl = new Float32Array(nx * ny);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    const a = Math.max(0, i - 1), b = Math.min(nx - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(ny - 1, j + 1);
    const gx = (Z[j * nx + b] - Z[j * nx + a]) / ((b - a) * dx), gy = (Z[d * nx + i] - Z[c * nx + i]) / ((d - c) * dy), L = Math.hypot(gx, gy, 1);
    sN[k * 3] = -gx / L; sN[k * 3 + 1] = 1 / L; sN[k * 3 + 2] = gy / L;
    const r = 2, a2 = Math.max(0, i - r), b2 = Math.min(nx - 1, i + r), c2 = Math.max(0, j - r), d2 = Math.min(ny - 1, j + r);
    sl[k] = 100 * Math.hypot((Z[j * nx + b2] - Z[j * nx + a2]) / ((b2 - a2) * dx), (Z[d2 * nx + i] - Z[c2 * nx + i]) / ((d2 - c2) * dy));
  }
  const tall = keep(new THREE.DataTexture(Uint16Array.from(Z, z => THREE.DataUtils.toHalfFloat(z - zmin)), nx, ny, THREE.RedFormat, THREE.HalfFloatType)); tall.minFilter = tall.magFilter = THREE.LinearFilter; tall.needsUpdate = true;
  const T = 64, land = new THREE.Group(); group.add(land);
  for (let j0 = 0; j0 < ny - 1; j0 += T) for (let i0 = 0; i0 < nx - 1; i0 += T) {
    const w = Math.min(T, nx - 1 - i0) + 1, h = Math.min(T, ny - 1 - j0) + 1; const p = new Float32Array(w * h * 3), n = new Float32Array(w * h * 3), s = new Float32Array(w * h), ix = new Uint16Array((w - 1) * (h - 1) * 6);
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      const q = (j0 + j) * nx + i0 + i; p[k * 3] = x0 + (i0 + i) * dx; p[k * 3 + 1] = Z[q]; p[k * 3 + 2] = -(y0 + (j0 + j) * dy); n.set(sN.subarray(q * 3, q * 3 + 3), k * 3); s[k] = sl[q];
    }
    for (let j = 0, k = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; ix[k++] = a; ix[k++] = a + 1; ix[k++] = a + w; ix[k++] = a + 1; ix[k++] = a + w + 1; ix[k++] = a + w; }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('aSlope', new THREE.BufferAttribute(s, 1)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const m = new THREE.Mesh(g, groundMat); m.receiveShadow = m.castShadow = true; m.customDepthMaterial = landShade; m.raycast = () => {}; land.add(m);
  }
  let block = null;
  {
    const pos = []; const quad = (a, b) => { const A = toT([a[0], a[1], datum]), B = toT([b[0], b[1], datum]), a1 = toT(a), b1 = toT(b); for (const q of [A, B, b1, A, b1, a1]) pos.push(q.x, q.y, q.z); };
    const top = []; const at = (i, j) => [x0 + i * dx, y0 + j * dy, Z[j * nx + i]];
    for (let i = 0; i < nx - 1; i++) quad(at(i, 0), at(i + 1, 0)); for (let j = 0; j < ny - 1; j++) quad(at(nx - 1, j), at(nx - 1, j + 1));
    for (let i = nx - 1; i > 0; i--) quad(at(i, ny - 1), at(i - 1, ny - 1)); for (let j = ny - 1; j > 0; j--) quad(at(0, j), at(0, j - 1));
    for (const q of [[x0, y0], [x1, y1], [x1, y0], [x0, y0], [x0, y1], [x1, y1]]) { const t = toT([q[0], q[1], datum]); pos.push(t.x, t.y, t.z); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, own(new THREE.MeshLambertMaterial({ color: '#CFC0A4', side: THREE.DoubleSide, flatShading: true }))); block = m; m.raycast = () => {}; group.add(m);
  }
  function fat(segs, { color = INK, width = 1.5, dash = null, opacity = 1 } = {}) {
    const g = new LineSegmentsGeometry(); g.setPositions(segs); const m = own(new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, dashed: !!dash }));
    if (dash) { m.dashSize = dash[0]; m.gapSize = dash[1]; }
    const l = new LineSegments2(g, m); if (dash) l.computeLineDistances(); l.raycast = () => {}; return l;
  }
  function drapePts(pts, closed, step = 6, lift = 0.55) {
    const list = closed && (pts[0][0] !== pts.at(-1)[0] || pts[0][1] !== pts.at(-1)[1]) ? [...pts, pts[0]] : pts; const seg = []; let last = null;
    for (let i = 0; i + 1 < list.length; i++) {
      const [a, b] = [list[i], list[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step));
      for (let k = i ? 1 : 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n, z = heightAt(x, y); if (z == null) { last = null; continue; } const q = toT([x, y, z + lift]); if (last) seg.push(last.x, last.y, last.z, q.x, q.y, q.z); last = q; }
    }
    return seg;
  }
  const inked = []; let onPhoto = false;
  const reink = () => { for (const k of inked) { k.m.color.set(onPhoto && k.color !== BRICK ? '#FFFBF0' : k.color); k.m.linewidth = k.width + (onPhoto ? 0.5 : 0); } };
  function drape(pts, x = {}) {
    const seg = drapePts(pts, x.closed, x.step || 6, x.lift ?? 0.55); if (!seg.length) return { remove() {} };
    const l = fat(seg, x); (x.into || group).add(l); if (x.into === drawn) inked.push({ m: l.material, color: x.color, width: x.width }); redraw();
    return { line: l, remove() { l.removeFromParent(); l.geometry.dispose(); clipMats.delete(l.material); l.material.dispose(); redraw(); } };
  }
  const into = drawn, circle = (c, r, n = 72) => [...Array(n + 1)].map((_, i) => [c[0] + r * Math.cos(i / n * 2 * Math.PI), c[1] + r * Math.sin(i / n * 2 * Math.PI)]);
  for (const p of (site.parcels || []).filter(p => p.ring && !p.build)) drape(p.ring, { closed: true, color: '#8790A0', width: 1, into, lift: 0.5 });
  for (const p of (site.parcels || []).filter(p => p.ring && p.build)) drape(p.ring, { closed: true, color: '#34466A', width: 1.25, into, lift: 0.7 });
  for (const l of site.lines || []) if (l.line) drape(l.line, { color: l.kind === 'existing' ? INK : BRICK, width: 1.4, dash: [8, 6], into });
  for (const m of site.marks || []) {
    if (m.radius_ft) drape(circle(m.at, m.radius_ft), { color: SLATE, width: 1.25, dash: m.early ? [9, 6] : null, into });
    drape(circle(m.at, 3.2, 28), { color: SLATE, width: 1.5, into }); drape([[m.at[0] - 6, m.at[1]], [m.at[0] + 6, m.at[1]]], { color: SLATE, width: 1.1, into, step: 2 }); drape([[m.at[0], m.at[1] - 6], [m.at[0], m.at[1] + 6]], { color: SLATE, width: 1.1, into, step: 2 });
  }
  const next = new THREE.Group(); group.add(next);
  {
    const pos = [], edge = []; const tri = (...q) => q.forEach(p => { const t = toT(p); pos.push(t.x, t.y, t.z); }); const line = (a, b) => { const p = toT(a), q = toT(b); edge.push(p.x, p.y, p.z, q.x, q.y, q.z); };
    for (const b of site.buildings || []) {
      let r = b.footprint; if (!r || r.length < 3) continue; if (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]) r = r.slice(0, -1);
      if (THREE.ShapeUtils.area(r.map(p => new THREE.Vector2(...p))) < 0) r = [...r].reverse();
      const g0 = Math.min(b.ground ?? Infinity, ...r.map(p => hc(...p))) - 1, gz = b.ground ?? hc(...r[0]), ez = gz + (b.eave_h || 10), rz = gz + Math.max(b.ridge_h || 0, b.eave_h || 10);
      let best = 0, dir = [1, 0]; r.forEach((p, i) => { const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > best) { best = L; dir = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; } });
      r.forEach((p, i) => { const q = r[(i + 1) % r.length]; tri([...p, g0], [...q, g0], [...q, ez], [...p, g0], [...q, ez], [...p, ez]); line([...p, g0], [...p, ez]); line([...p, ez], [...q, ez]); });
      let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (const p of r) { const u = p[0] * dir[0] + p[1] * dir[1], w = -p[0] * dir[1] + p[1] * dir[0]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
      const at = (u, w, z) => [u * dir[0] - w * dir[1], u * dir[1] + w * dir[0], z], wm = (w0 + w1) / 2;
      if (rz > ez + 0.5) {
        const a = at(u0, w0, ez), b2 = at(u1, w0, ez), c = at(u1, w1, ez), d = at(u0, w1, ez), e = at(u0, wm, rz), g = at(u1, wm, rz);
        tri(a, b2, g, a, g, e, c, d, e, c, e, g, d, a, e, b2, c, g); line(e, g); line(a, e); line(d, e); line(b2, g); line(c, g);
      } else for (const t of THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(...p)), [])) tri(...t.map(i => [...r[i], ez]));
    }
    if (pos.length) {
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, own(new THREE.MeshLambertMaterial({ color: '#FBF6EC', side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; next.add(m, fat(edge, { color: '#5b6474', width: 1, opacity: 0.8 }));
    }
  }
  const U3 = { uFocus: { value: new THREE.Vector3(P[0], P[2] + 9, -P[1]) }, uFade: { value: 1 }, uCut: { value: new THREE.Vector4() }, uCutOn: { value: 0 }, uAway: { value: 0 }, uBack: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSym: U.uSym, uPx: U.uPx, uNear: { value: 0 }, uFar: { value: new THREE.Vector2(150, 350) }, uFill: { value: 0.1 }, uLine: { value: 0.3 }, uBare: { value: 0 }, uTall: { value: 800 }, uDot: { value: 3 }, uFlat: { value: 1 }, uVeilA: { value: new THREE.Vector4() }, uVeilB: { value: new THREE.Vector3() } };
  const BAND = 20;
  let caster = null, trunks = null, crowns = null, rings = null, dots = null, trunkMat = null, treesOn = true, nearFt = 25; const TR = tb ? new Float32Array(tb) : new Float32Array(0), nT = Math.min(site.trees ? site.trees.count : 0, TR.length / 5); const gone = new Uint8Array(nT);
  const treeBox = nT ? [Infinity, Infinity, -Infinity, -Infinity] : null; for (let i = 0; i < nT; i++) { const x = TR[i * 5], y = TR[i * 5 + 1]; treeBox[0] = Math.min(treeBox[0], x); treeBox[1] = Math.min(treeBox[1], y); treeBox[2] = Math.max(treeBox[2], x); treeBox[3] = Math.max(treeBox[3], y); }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S3 = new THREE.Vector3(), V3 = new THREE.Vector3();
  const rnd = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const crownLow = i => TR[i * 5 + 3] * (0.22 + 0.12 * rnd(i + 5000)), girth = i => Math.max(0.5, TR[i * 5 + 3] / 60);
  function setTree(i) {
    const k = i * 5, x = TR[k], y = TR[k + 1], g = TR[k + 2], h = TR[k + 3], cd = TR[k + 4], out = gone[i] ? 0 : 1, lo = crownLow(i), tw = girth(i);
    caster.setMatrixAt(i, M4.compose(V3.set(x, g + lo, -y), Q.setFromAxisAngle(Y, rnd(i) * 6.283), S3.set(cd * out, (h - lo) * out, cd * out)));
    trunks.setMatrixAt(i, M4.compose(V3.set(x, g - 1, -y), Q.identity(), S3.set(tw * out, (h * 0.8 + 1) * out, tw * out)));
  }
  const CUT = `uniform vec4 uCut; uniform vec3 uEye; uniform float uCutOn, uAway, uBack; float side(vec3 b) { return dot(b, uCut.xyz) + uCut.w; }`;
  if (nT) {
    const g = keep(new THREE.IcosahedronGeometry(0.5, 2)); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { V3.fromBufferAttribute(p, i); const a = Math.atan2(V3.z, V3.x), t = V3.y + 0.5, w = 1 + 0.06 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + t * 4), belly = 0.86 + 0.2 * Math.sin(Math.PI * Math.pow(t, 0.8)); p.setXYZ(i, V3.x * w * belly, t, V3.z * w * belly); }
    caster = new THREE.InstancedMesh(g, own(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), nT);
    const dm = keep(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    dm.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec3 vLeaf;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLeaf = (instanceMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `varying vec3 vLeaf;
        float leafH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float leafN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(leafH(i), leafH(i + vec3(1,0,0)), f.x), mix(leafH(i + vec3(0,1,0)), leafH(i + vec3(1,1,0)), f.x), f.y), mix(mix(leafH(i + vec3(0,0,1)), leafH(i + vec3(1,0,1)), f.x), mix(leafH(i + vec3(0,1,1)), leafH(i + vec3(1,1,1)), f.x), f.y), f.z); }
        ` + sh.fragmentShader.replace('void main() {', 'void main() {\n if (leafN(vLeaf / 5.0) < 0.62) discard;');
    };
    caster.customDepthMaterial = dm; caster.castShadow = true;
    const tm = trunkMat = new THREE.MeshLambertMaterial({ color: '#A89B88', emissive: '#7A6D5C', emissiveIntensity: 0.3, transparent: true }); trash.push(tm);
    tm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U3);
      sh.vertexShader = `${CUT} uniform vec4 uVeilA; uniform vec3 uVeilB; uniform float uSym, uNear; uniform vec2 uFar; varying float vShow, vPast;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 b = instanceMatrix[3].xyz; float far = length(uEye - b), w = max(instanceMatrix[0].x, 1e-4), h = max(instanceMatrix[1].y, 1e-4); vPast = 0.0;
          vShow = (1.0 - smoothstep(uFar.x, uFar.y, far)) * (1.0 - smoothstep(0.55, 1.0, uSym)); if (length(uEye.xz - b.xz) < uNear || (uAway > 0.5 && side(b) < 0.0)) transformed *= 0.0; transformed.y *= 1.0 - 0.96 * uSym;
          if (uCutOn < 0.5 && uVeilB.z > 0.0) { vec2 q = vec2(b.x, -b.z) - vec2(uEye.x, -uEye.z); float to = dot(q, uVeilB.xy), in1 = min(uVeilA.x * q.y - uVeilA.y * q.x, q.x * uVeilA.w - q.y * uVeilA.z);
            float dim = smoothstep(-1.5, 1.0, in1) * step(0.0, to) * step(to, uVeilB.z); vShow *= 1.0 - 0.84 * dim; transformed.xz *= 1.0 - 0.45 * dim; }
          if (uCutOn > 0.5) { float s = side(b), in2 = -1.0; if (uBack > 0.0 && uVeilB.z > 0.0) { vec2 q = vec2(b.x, -b.z) - vec2(uEye.x, -uEye.z); in2 = min(uVeilA.x * q.y - uVeilA.y * q.x, q.x * uVeilA.w - q.y * uVeilA.z); }
            vShow = 1.0; if ((in2 > 0.0 && s < uBack) || s < -${BAND}.0) transformed *= 0.0; else if (s <= ${BAND}.0) { transformed.xz += uCut.xz * (3.0 - s) / w; if (position.y < 0.5) transformed.y -= 14.0 / h; } else { vPast = 1.0; vShow = 1.0 - smoothstep(40.0, 190.0, s); transformed.xz *= 0.45; } } }`)
        .replace('#include <project_vertex>', `#include <project_vertex>
        if (uCutOn > 0.5) { vec4 mid = projectionMatrix * modelViewMatrix * vec4(instanceMatrix[3].xyz + uCut.xyz * max(0.0, 3.0 - side(instanceMatrix[3].xyz)), 1.0); gl_Position.z = mid.z / mid.w * gl_Position.w; }   `);
      sh.fragmentShader = 'varying float vShow, vPast;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(0.40, 0.43, 0.48), vPast); diffuseColor.a = vShow * mix(1.0, 0.24, vPast); if (diffuseColor.a < 0.015) discard;\n#include <opaque_fragment>');
    };
    trunks = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.29, 0.5, 1, 10, 1, true).translate(0, 0.5, 0)), tm, nT); trunks.castShadow = true;
    for (let i = 0; i < nT; i++) setTree(i);
    const cq = keep(new THREE.InstancedBufferGeometry()); cq.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); cq.setIndex([0, 1, 2, 0, 2, 3]); cq.instanceCount = 0;
    cq.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(nT * 4), 4)); cq.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(nT * 3), 3));
    const cm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U3,
      vertexShader: `attribute vec4 aC; attribute vec3 aS; ${CUT} uniform float uFade, uNear, uSym; uniform vec2 uFar; uniform vec3 uFocus; varying vec3 vP, vC, vR, vUp; varying vec2 vS; varying float vK, vTone, vPh;
        void main() {
          vec3 c = aC.xyz, eye = uEye; vS = aS.xy; vTone = aS.z; vPh = aC.w; vK = 1.0; float show = 1.0;
          if (uCutOn > 0.5) { float s = side(c); show = step(abs(s), ${BAND}.0); c += uCut.xyz * (3.0 + uBack - s); }
          else {
            vec3 d = uFocus - eye; float L = max(length(d), 0.01); d /= L; float s = dot(c - eye, d), off = length(c - eye - d * s) - aS.x;
            vK = (1.0 - uSym) * (1.0 - smoothstep(uFar.x * 0.55, uFar.y * 0.95, length(c - eye))) * (1.0 - 0.6 * uFade * step(0.0, s) * (1.0 - smoothstep(-10.0, 10.0, s - L)) * (1.0 - smoothstep(0.0, 26.0, off)));
            show = step(0.01, vK) * step(uNear, length(c.xz - eye.xz)) * step(1.06, length((eye - c) / aS.xyx)); if (uAway > 0.5 && side(c) < 0.0) show = 0.0;
          }
          vec3 f = c - eye; float D = length(f), R = max(aS.x, aS.y); f /= D; vec3 r = normalize(cross(f, abs(f.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0))), u = cross(r, f); float k = 1.05 * D / sqrt(max(D * D - R * R, D * D * 0.05));
          vC = c; vR = r; vUp = u; vP = c + (r * position.x * aS.x + u * position.y * sqrt(aS.y * aS.y * (1.0 - f.y * f.y) + aS.x * aS.x * f.y * f.y)) * k;
          gl_Position = show > 0.5 ? projectionMatrix * modelViewMatrix * vec4(vP, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `uniform mat4 projectionMatrix, modelViewMatrix; uniform vec3 uEye; uniform float uFill, uLine, uBare, uPx; varying vec3 vP, vC, vR, vUp; varying vec2 vS; varying float vK, vTone, vPh;
        void main() {
          vec3 S = vS.xyx, o = (uEye - vC) / S, d = normalize((vP - vC) / S - o); float t = -dot(o, d); vec3 q = o + d * t; float rr = length(q), a = atan(dot(q * S, vUp) / vS.y, dot(q * S, vR) / vS.x);
          rr *= 1.0 + 0.014 * (1.0 + sin(3.0 * a + vPh)) + 0.009 * (1.0 + sin(7.0 * a + vPh * 2.3));
          float w = max(fwidth(rr), 1e-5), in1 = 1.0 - smoothstep(1.0 - w, 1.0, rr), line = in1 * (1.0 - smoothstep(0.55 * uPx, 1.35 * uPx, abs(1.0 - rr - 0.6 * w) / w)); if (in1 <= 0.0) discard;
          vec3 n = normalize((o + d * (t - sqrt(max(0.0, 1.0 - dot(q, q))))) / S); float lit = 0.5 + 0.5 * dot(n, normalize(vec3(-0.45, 0.85, -0.3)));
          vec3 leaf = mix(vec3(0.52, 0.58, 0.47), vec3(0.81, 0.83, 0.72), lit) + vec3(0.05, 0.02, -0.02) * vTone, edge = mix(vec3(0.36, 0.43, 0.36), vec3(0.42, 0.37, 0.31), uBare);
          float fill = uFill * (1.0 - uBare) * in1 * (0.75 + 0.25 * rr * rr), ln = uLine * line, al = fill + ln * (1.0 - fill); if (al * vK < 0.004) discard;
          gl_FragColor = vec4(mix(leaf, edge, ln / max(al, 1e-4)), al * vK); vec3 at = vP; { vec3 e = normalize(vP - uEye); at = vP + e * dot(vC - vP, e); }
          vec4 z = projectionMatrix * modelViewMatrix * vec4(at, 1.0); gl_FragDepth = clamp(z.z / z.w * 0.5 + 0.5, 0.0, 1.0);
        }` }));
    crowns = new THREE.Mesh(cq, cm); trunks.renderOrder = 1.5; crowns.renderOrder = 2;
    const SEG = 40, seg = new Float32Array(nT * SEG * 6), tone = new Float32Array(nT * SEG * 6), home = new Float32Array(nT * SEG * 6), cell = 45, bins = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
    for (let i = 0; i < nT; i++) { const k = key(TR[i * 5], TR[i * 5 + 1]); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); }
    const near = (x, y) => { const o = [], a = Math.floor(x / cell), b = Math.floor(y / cell); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const q = bins.get((a + i) + ',' + (b + j)); if (q) o.push(...q); } return o; };
    for (let i = 0, k = 0; i < nT; i++) {
      const x = TR[i * 5], y = TR[i * 5 + 1], r = TR[i * 5 + 4] / 2, gz = TR[i * 5 + 2]; const at = j => { const a = j / SEG * 2 * Math.PI, u = x + r * Math.cos(a), w = y + r * Math.sin(a); return [u, (heightAt(u, w) ?? gz) + 0.6, -w]; }; let a = at(0);
      for (let j = 0; j < SEG; j++, k += 6) { const b = at(j + 1); home.set(a, k); home.set(b, k + 3); a = b; }
    }
    seg.set(home); const rg = keep(new LineSegmentsGeometry()); rg.setPositions(seg); rg.setColors(tone);
    const rm = own(new LineMaterial({ color: '#66785F', linewidth: 1, transparent: true, vertexColors: true, depthWrite: false })); rm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a *= vColor.r;').replace('gl_FragColor = vec4( diffuseColor.rgb, alpha );', 'gl_FragColor = vec4( diffuseColor.rgb, alpha * vColor.r );'); };
    rings = new LineSegments2(rg, rm); rings.renderOrder = 1.2;
    const pg = keep(new THREE.BufferGeometry()), pp = new Float32Array(nT * 3), pd = new Float32Array(nT); for (let i = 0; i < nT; i++) { pp.set([TR[i * 5], TR[i * 5 + 2] + 0.8, -TR[i * 5 + 1]], i * 3); pd[i] = girth(i); } pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aD', new THREE.BufferAttribute(pd, 1));
    dots = new THREE.Points(pg, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U3,
      vertexShader: `attribute float aD; ${CUT} uniform float uTall, uPx, uDot; varying float vR; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aD <= 0.0 ? 0.0 : max(aD * projectionMatrix[1][1] * uTall * 0.5 / gl_Position.w, uDot * uPx) + 1.0; if (aD <= 0.0 || (uAway > 0.5 && side(position) < 0.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vR = gl_PointSize * 0.5; }`,
      fragmentShader: 'uniform float uSym, uFlat; varying float vR; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(vec2(p.x, p.y / mix(1.0, uFlat, smoothstep(4.0, 9.0, vR)))) * 2.0 * vR; float a = 1.0 - smoothstep(vR - 1.0, vR, r); if (a <= 0.0) discard; gl_FragColor = vec4(0.36, 0.38, 0.31, a * 0.9 * uSym); }' }))); dots.renderOrder = 1.3;
    for (const m of [caster, trunks, crowns, rings, dots]) { m.frustumCulled = false; m.raycast = () => {}; group.add(m); }
    crowns.userData.refresh = changed => {
      const redo = new Set(), s = rg.attributes.instanceStart.data, c = rg.attributes.instanceColorStart.data;
      for (const i of changed) { for (let k = i * SEG * 6, e = k + SEG * 6; k < e; k++) s.array[k] = k % 3 === 1 && gone[i] ? 1e7 : home[k]; pd[i] = gone[i] ? 0 : girth(i); if (changed.length < nT) for (const j of near(TR[i * 5], TR[i * 5 + 1])) redo.add(j); else redo.add(i); }
      for (const i of redo) {
        const x = TR[i * 5], y = TR[i * 5 + 1], r = TR[i * 5 + 4] / 2, by = near(x, y).filter(j => j !== i && !gone[j] && Math.hypot(TR[j * 5] - x, TR[j * 5 + 1] - y) < r + TR[j * 5 + 4] / 2);
        for (let j = 0; j < SEG; j++) { const a = (j + 0.5) / SEG * 2 * Math.PI, u = x + r * Math.cos(a), w = y + r * Math.sin(a), t = by.some(b => Math.hypot(TR[b * 5] - u, TR[b * 5 + 1] - w) < TR[b * 5 + 4] / 2 - 0.5) ? 0.3 : 0.9; c.array.fill(t, (i * SEG + j) * 6, (i * SEG + j) * 6 + 6); }
      }
      s.needsUpdate = c.needsUpdate = pg.attributes.aD.needsUpdate = true;
      cg.fillStyle = '#000'; cg.fillRect(0, 0, cc.width, cc.height); cg.fillStyle = '#fff'; for (let i = 0; i < nT; i++) if (!gone[i]) { cg.beginPath(); cg.arc((TR[i * 5] - x0) / PC, cc.height - (TR[i * 5 + 1] - y0) / PC, TR[i * 5 + 4] / 2 / PC, 0, 7); cg.fill(); } cover.needsUpdate = true;
      lastSort = '';
    };
  }
  let lastSort = ''; const order = [...Array(nT).keys()], away = new Float32Array(nT);
  function sortCrowns(e) {
    const k = [e.x, e.y, e.z].map(x => x.toFixed(1)).join(); if (k === lastSort) return; lastSort = k; const g = crowns.geometry, A = g.attributes.aC, B = g.attributes.aS; let n = 0;
    for (let i = 0; i < nT; i++) away[i] = (TR[i * 5] - e.x) ** 2 + (TR[i * 5 + 1] + e.z) ** 2 + (TR[i * 5 + 2] + TR[i * 5 + 3] * 0.6 - e.y) ** 2; order.sort((a, b) => away[b] - away[a]);
    for (const i of order) { if (gone[i]) continue; const h = TR[i * 5 + 3], lo = crownLow(i); A.setXYZW(n, TR[i * 5], TR[i * 5 + 2] + (h + lo) / 2, -TR[i * 5 + 1], rnd(i) * 6.283); B.setXYZ(n++, TR[i * 5 + 4] / 2, (h - lo) / 2, rnd(i + 900)); }
    g.instanceCount = n; A.needsUpdate = B.needsUpdate = true;
  }
  if (nT) crowns.userData.refresh(order);
  function hideTreesNear(where, ft = 0) {
    const ring = !where ? null : Array.isArray(where) ? where : [[where.min[0], where.min[1]], [where.max[0], where.min[1]], [where.max[0], where.max[1]], [where.min[0], where.max[1]]]; let n = 0; const changed = [];
    for (let i = 0; i < nT; i++) { const g = ring && toRing(ring, TR[i * 5], TR[i * 5 + 1]) <= ft ? 1 : 0; n += g; if (g !== gone[i]) { gone[i] = g; setTree(i); changed.push(i); } }
    if (changed.length) { caster.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = true; crowns.userData.refresh(changed); } shadowsOld(); redraw(); return n;
  }
  const at0 = toT(P);
  {
    const ink = own(new THREE.MeshLambertMaterial({ color: BRICK })); const r = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.14, 0.14, 16, 8)), ink); r.position.copy(at0).add(new THREE.Vector3(0, 8, 0));
    const b = new THREE.Mesh(keep(new THREE.SphereGeometry(0.75, 20, 14)), ink); b.position.copy(at0).add(new THREE.Vector3(0, 16, 0)); for (const m of [r, b]) { m.raycast = () => {}; m.castShadow = true; } rod.add(r, b);
    drape(circle(P, 5, 40), { color: BRICK, width: 1.8, into: spot, step: 2 }); const a = 9; drape([[P[0] - a, P[1]], [P[0] + a, P[1]]], { color: BRICK, width: 1.2, into: spot, step: 2 }); drape([[P[0], P[1] - a], [P[0], P[1] + a]], { color: BRICK, width: 1.2, into: spot, step: 2 });
  }
  const words = document.createElement('div'); words.className = 'site-words'; words.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'; const labels = new Set(); let linesOn = true, covered = [], first = null;
  const NS = 'http://www.w3.org/2000/svg', leads = document.createElementNS(NS, 'svg'); leads.setAttribute('class', 'site-leads'); leads.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; words.append(leads);
  function label(at, text, x = {}) {
    const d = document.createElement('div'); d.className = 'site-word ' + (x.kind ? (o.host ? 'w-' : '') + x.kind : ''); d.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;visibility:hidden;transform-origin:0 0'; d.textContent = text; words.append(d);
    const l = { at, el: d, on: true, priority: x.priority || 0, drawn: !!x.drawn, behind: !!x.behind, lies: x.kind === 'contour', pin: x.kind === 'pin', size: null, spots: x.spots || null, along: !!x.along, leader: x.leader || 0, anchor: x.anchor || 'over', when: x.when || null, line: null, was: 0 }; labels.add(l);
    if (l.leader) { l.line = document.createElementNS(NS, 'line'); l.line.setAttribute('class', x.kind ? (o.host ? 'w-' : '') + x.kind : ''); leads.append(l.line); } redraw();
    return { el: d, set(t) { if (d.textContent === t) return; d.textContent = t; l.size = null; redraw(); }, move(p) { l.at = p; redraw(); }, show(on) { l.on = on; redraw(); }, remove() { d.remove(); if (l.line) l.line.remove(); labels.delete(l); redraw(); } };
  }
  const hidden = (e, p) => {
    const near = 1 - Math.min(1, 3000 / Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]));
    for (let i = 1; i < 40; i++) { const t = near + (1 - near) * i / 40, z = heightAt(e[0] + (p[0] - e[0]) * t, e[1] + (p[1] - e[1]) * t); if (z != null && z > e[2] + (p[2] - e[2]) * t + 1.5) return true; }
    return false;
  };
  let solid = null, plan = null, veil = null; const rb = new THREE.Ray(), hitAt = new THREE.Vector3();
  const blocked = p => { if (!solid) return false; const q = toT(p); rb.origin.copy(eye3); rb.direction.copy(q).sub(eye3).normalize(); return !solid.containsPoint(eye3) && !!rb.intersectBox(solid, hitAt) && hitAt.distanceTo(eye3) < q.distanceTo(eye3); };
  const eye3 = new THREE.Vector3(), hits = (q, t, m = 6, n = 3) => q[0] < t[2] + m && q[2] > t[0] - m && q[1] < t[3] + n && q[3] > t[1] - n;
  function placeWords() {
    const el = words.parentElement; if (!el) return; const W = el.clientWidth, H = el.clientHeight, taken = covered.map(r => [...r]); eye3.copy(eyeAt); const e = toM(eye3), flatCam = !!cam().isOrthographicCamera, cut = shut();
    const flat = Math.sin(Math.max(8, seen.pitch) * D), px = p => flatCam ? H / seen.size : 1 / Math.max(1e-6, 2 * eye3.distanceTo(toT(p)) * Math.tan(cam().fov * D / 2) / H), keepOff = [];
    if (linesOn && !cut) {
      for (const m of site.marks || []) { const p = onGround(m.at[0], m.at[1]), s = v.project(p), r = (m.radius_ft || 6) * px(p); if (s.visible) keepOff.push([s.x - r, s.y - r * flat, s.x + r, s.y + r * flat]); }
      for (const b of site.bands || []) for (let i = 1; i < b.centerline.length; i++) for (let k = 0; k <= 60; k++) { const [a, c] = [b.centerline[i - 1], b.centerline[i]], p = [a[0] + (c[0] - a[0]) * k / 60, a[1] + (c[1] - a[1]) * k / 60], z = heightAt(...p); if (z == null) continue; const s = v.project([...p, z]), r = b.width_ft / 2 * px([...p, z]); if (s.visible) keepOff.push([s.x - r, s.y - r * flat, s.x + r, s.y + r * flat]); }
    }
    let house = []; if (plan && solid) for (const q of plan) for (const z of [Math.max(solid.min.y, hc(...q)), solid.max.y]) { const s = v.project([...q, z]); if (s.visible) house.push([s.x, s.y]); } house = wrap(house);
    const over = (l, b) => l.drawn && house.length > 2 && [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]], [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]].some(q => toRing(house, ...q) < 4);
    const seenAt = (l, p) => {
      const s = v.project(p); if (!(s.visible && s.x > 0 && s.x < W && s.y > 0 && s.y < H)) return null; if (cutL && !level && !cut && cutL.distanceToPoint(toT(p)) < 0) return null; if (!l.pin && !flatCam && eye3.distanceTo(toT(p)) > fog.near + (fog.far - fog.near) * 0.5) return null;
      if (!l.behind && !cut && (hidden(e, p) || blocked(p))) return null;
      if (l.lies) { if (seen.low > 0.5 && eye3.distanceTo(toT(p)) > 240) return null; const g = slopeAt(p[0], p[1], 8), q = [e[0] - p[0], e[1] - p[1], e[2] - p[2]], k = g ? g.percent / 100 : 0, a = g ? g.azimuth_deg * D : 0; if ((q[0] * Math.sin(a) * k + q[1] * Math.cos(a) * k + q[2]) / Math.hypot(...q) / Math.hypot(1, k) < 0.13) return null; }
      return s;
    };
    for (const l of [...labels].sort((a, b) => b.priority - a.priority)) {
      let q = null, turn = 0, lead = null; const may = l.on && (!l.drawn || (linesOn && !cut)) && !(l.pin && !rodOn && seen.size < 900) && (!l.when || l.when(seen));
      if (may) {
        l.size = l.size || [l.el.offsetWidth, l.el.offsetHeight]; const [w, h] = l.size, places = l.spots ? [l.was, ...l.spots.keys()] : [0];
        for (const i of places) {
          const at = l.spots ? l.spots[i] : l.at; if (!at) continue; const s = seenAt(l, at); if (!s) continue; let box = null;
          if (l.leader) {
            const r = l.leader * px(at), own = [s.x - r, s.y - r * flat, s.x + r, s.y + r * flat];
            find: for (const out of [15, 30, 50]) for (const a of [-52, -128, 52, 128, -18, -162, 18, 162, -90, 90]) {
              const c = Math.cos(a * D), n = Math.sin(a * D), x0 = s.x + c * r, y0 = s.y + n * r * flat, x1 = x0 + c * out, y1 = y0 + n * out, b = c >= 0 ? [x1 + 3, y1 - h / 2, x1 + 3 + w, y1 + h / 2] : [x1 - 3 - w, y1 - h / 2, x1 - 3, y1 + h / 2];
              if (b[0] < 6 || b[2] > W - 6 || b[1] < 6 || b[3] > H - 6 || taken.some(t => hits(b, t)) || over(l, b) || keepOff.some(t => hits(b, t, 3, 2)) || hits(b, own, 2, 2)) continue; box = b; lead = [x0, y0, x1, y1]; break find;
            }
          } else if (l.along) {
            const out = d => { const got = []; for (let k = 1; k < 12; k++) { const q = l.spots[i + d * k]; if (!q) break; const e = v.project(q); if (!e.visible) break; got.push(e); if (Math.hypot(e.x - s.x, e.y - s.y) > w / 2) break; } return got; }, on = [...out(-1).reverse(), s, ...out(1)], a = on[0], b = on[on.length - 1]; if (on.length < 3) continue;
            let t = Math.atan2(b.y - a.y, b.x - a.x); if (t > Math.PI / 2) t -= Math.PI; if (t < -Math.PI / 2) t += Math.PI; if (Math.abs(t) > 58 * D) continue; turn = t;
            const rise = Math.max(0, ...on.map(e => (e.x - s.x) * Math.sin(t) - (e.y - s.y) * Math.cos(t))); if (rise > 9) continue;
            const off = h / 2 + 2.5 + rise, cx = s.x + Math.sin(t) * off, cy = s.y - Math.cos(t) * off, hw = (Math.abs(Math.cos(t)) * w + Math.abs(Math.sin(t)) * h) / 2, hh = (Math.abs(Math.sin(t)) * w + Math.abs(Math.cos(t)) * h) / 2; box = [cx - hw, cy - hh, cx + hw, cy + hh, cx, cy];
          } else if (l.anchor === 'centre') box = [s.x - w / 2, s.y - h / 2, s.x + w / 2, s.y + h / 2];
          else if (l.anchor === 'left') box = [s.x, s.y - h + 0.5, s.x + w, s.y + 0.5];
          else { const lx = clamp(s.x - w / 2, 6, Math.max(6, W - w - 6)); const lift = l.pin ? Math.max(5, (9.5 * Math.sin(seen.pitch * D) - 16 * Math.cos(seen.pitch * D)) * px(l.at)) : 5; box = [lx, s.y - h - lift, lx + w, s.y - lift]; }
          if (!box || ((l.spots || l.lies) && (box[0] < 4 || box[2] > W - 4 || box[1] < 4 || box[3] > H - 4)) || taken.some(t => hits(box, t)) || over(l, box) || (l.spots && !l.along && keepOff.some(t => hits(box, t, 2, 1)))) continue; q = box; l.was = i; break;
        }
      }
      if (q) { taken.push(q); l.el.style.transform = turn ? `translate(${(q[4] - Math.cos(turn) * l.size[0] / 2 + Math.sin(turn) * l.size[1] / 2).toFixed(1)}px,${(q[5] - Math.sin(turn) * l.size[0] / 2 - Math.cos(turn) * l.size[1] / 2).toFixed(1)}px) rotate(${turn.toFixed(4)}rad)` : `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; }
      if (l.line) { l.line.style.visibility = q ? 'visible' : 'hidden'; if (q) ['x1', 'y1', 'x2', 'y2'].forEach((k, i) => l.line.setAttribute(k, lead[i].toFixed(1))); }
      l.el.style.visibility = q ? 'visible' : 'hidden';
    }
  }
  const onGround = (x, y, up = 1) => [x, y, hc(x, y) + up];
  const centre = r => { let a = 0, x = 0, y = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const c = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += c; x += (r[j][0] + r[i][0]) * c; y += (r[j][1] + r[i][1]) * c; } return [x / (3 * a), y / (3 * a)]; };
  const byPin = (a, b) => Math.hypot(a[0] - P[0], a[1] - P[1]) - Math.hypot(b[0] - P[0], b[1] - P[1]);
  const walk = (line, step) => { const q = []; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return q.filter(p => heightAt(...p) != null); };
  let rodOn = true; const pinWord = label([P[0], P[1], P[2] + 17], pin.label || 'The build spot', { kind: 'pin', priority: 10 });
  for (const s of spots) label([s.x, s.y, hc(s.x, s.y)], String(s.e), { kind: 'contour', priority: 1 - Math.hypot(s.x - P[0], s.y - P[1]) / 1000, drawn: true, anchor: 'centre', when: figured });
  const parcelWords = p => { const ac = p.acres != null ? Number(p.acres).toFixed(2) : (/([\d.]+)\s*ac\b/i.exec(p.label || '') || [])[1]; return (ac ? ac + ' ac, ' : '') + (p.build ? ((site.parcels || []).length > 1 ? 'build parcel' : 'whole property') : 'parcel ' + (p.id || '')).trim(); };
  for (const p of site.parcels || []) if (p.ring && (p.label || p.id)) {
    const c = centre(p.ring), xs = p.ring.map(q => q[0]), ys = p.ring.map(q => q[1]), at = []; const [a, b, m, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const q = [a + (b - a) * i / 16, m + (n - m) * j / 16]; if (inRing(p.ring, ...q) && heightAt(...q) != null && Math.hypot(q[0] - P[0], q[1] - P[1]) > 60) at.push(q); }
    at.sort((q, r) => Math.hypot(q[0] - c[0], q[1] - c[1]) - Math.hypot(r[0] - c[0], r[1] - c[1])); if (at.length) label(null, parcelWords(p), { kind: 'land', priority: p.build ? 6.5 : 6, drawn: true, spots: at.map(q => onGround(...q)), when: x => x.pitch > 24 && x.size > 150 });
    if (p.build) { const q = walk([...p.ring, p.ring[0]], 9), at0 = q.reduce((k, r, i) => byPin(r, q[k]) < 0 ? i : k, 0), run = []; for (let i = -40; i <= 40; i++) run.push(q[mod(at0 + i, q.length)]);
      const far = run.map((r, i) => i).sort((a, b) => Math.abs(a - 40) - Math.abs(b - 40)), L = label(null, 'Property line', { kind: 'edge', priority: 5, drawn: true, along: true, spots: run.map(r => onGround(...r)), when: x => x.size < 900 }); for (const l of labels) if (l.el === L.el) { l.was = 40; const all = l.spots; l.spots = Object.assign([...all], { keys: () => far.values() }); } }
  }
  for (const b of site.bands || []) if (b.label) label(null, b.label, { kind: 'limit', priority: 7.5, drawn: true, leader: (b.width_ft || 0) / 2, spots: walk(b.centerline, 60).sort(byPin).filter((_, i) => i > 2).map(p => onGround(...p)) });
  const wells = [];
  for (const m of site.marks || []) if (m.label) {
    const well = m.kind === 'well', short = !well ? m.label.split(',')[0] : m.status === 'producing' || /^producing/i.test(m.label) ? 'Producing well' : m.status === 'plugged' || /plugged/i.test(m.label) ? 'Plugged well' : 'Well', d = Math.hypot(m.at[0] - P[0], m.at[1] - P[1]);
    const word = label(onGround(m.at[0], m.at[1]), short, { kind: well ? 'well' : 'limit', priority: 7 - Math.min(6, d / 400), drawn: true, leader: m.radius_ft || 6 }); if (well) wells.push({ mark: m, short, distance: d, word });
  }
  wells.sort((a, b) => a.distance - b.distance);
  for (const l of site.lines || []) if (l.line && l.label) { const q = l.line[Math.floor(l.line.length / 2)]; label(onGround(q[0], q[1]), l.label, { kind: 'limit', priority: 3, drawn: true }); }
  const named = new Set(); for (const r of site.roads || []) if (r.name && r.line && !named.has(r.name)) { const q = walk(r.line, 40); if (!q.length) continue; named.add(r.name); label(null, r.name, { kind: 'road', priority: 2, drawn: true, spots: q.sort(byPin).map(p => onGround(...p)) }); }
  let L0 = null, sunNow = null, bare = false, broad = false; const REACH = 420, FAR = 4;
  const lights = () => { const d = []; let h = null; v.scene.traverse(n => { if (n.isDirectionalLight) d.push(n); if (n.isHemisphereLight) h = n; }); return { sun: v.sun || d[0], fill: v.fill || d.find(x => x !== v.sun && x !== d[0]) || d[1], sky: h }; };
  const at1 = at0.clone();
  const shadowsOld = () => { if (v.renderer.shadowMap.enabled) v.renderer.shadowMap.needsUpdate = true; };
  const where = (date, hours) => sunAt({ lat: site.lat, lon: site.lon, date, hours, standard: o.standardOffset });
  function sunTimes(date) {
    const find = (a, b) => { for (let i = 0; i < 30; i++) { const m = (a + b) / 2; (where(date, a).altitude > -0.833) === (where(date, m).altitude > -0.833) ? a = m : b = m; } return (a + b) / 2; };
    return { rise: find(2, 13), set: find(13, 23) };
  }
  const leaves = s => { const md = s ? String(s.date).slice(5) : '', lo = o.leafOff; bare = !!(s && lo && (lo[0] > lo[1] ? md >= lo[0] || md < lo[1] : md >= lo[0] && md < lo[1])); if (caster) caster.castShadow = !bare; };
  function setDaylight(s) {
    sunNow = s; leaves(s); const up = !!s && s.altitude > 0;
    U.uKick.value = up && bare ? clamp(0.4 / Math.max(0.05, Math.sin(s.altitude * D)), 1, 1.8) : 1; U.uRelief.value = !s ? 1 : up ? 0.12 : 0.35; redraw(); return bare;
  }
  function setSun(s) {
    if (o.host) return setDaylight(s && Object.assign({ altitude: where(s.date, s.hours).altitude }, s));
    const { sun, fill, sky } = L0.now; const sm = v.renderer.shadowMap; sunNow = s;
    leaves(s);
    if (!s) {
      sun.position.copy(L0.pos); sun.target.position.set(0, 0, 0); sun.intensity = L0.sun; sun.color.set(0xffffff); fill.intensity = L0.fill; sky.intensity = L0.sky; sky.color.set(0xffffff); sun.castShadow = false; U.uRelief.value = U.uKick.value = 1; redraw(); return null;
    }
    const a = where(s.date, s.hours), az = (a.azimuth - (site.grid_convergence_deg || 0)) * D, al = a.altitude * D;
    const dir = [Math.sin(az) * Math.cos(al), Math.cos(az) * Math.cos(al), Math.sin(al)], up = a.altitude > 0;
    let hill = -90; for (let d = 30; d < 3000; d += 10) { const z = heightAt(at1.x + Math.sin(az) * d, Math.cos(az) * d - at1.z); if (z == null) break; hill = Math.max(hill, Math.atan2(z - at1.y - 4, d) / D); }
    const day = clamp(a.altitude / 28, 0, 1), dusk = clamp((a.altitude + 6) / 6, 0, 1);
    sun.target.position.copy(at1); sun.position.copy(at1).addScaledVector(toT(dir), broad ? 4000 : 1600); sun.target.updateMatrixWorld();
    sun.intensity = up ? (bare ? 1.95 : 1.55) + 0.35 * Math.pow(day, 0.6) : 0; sun.intensity *= clamp(a.altitude / 2, 0, 1); sun.color.set(bare ? '#FFD6B0' : '#FFC58E').lerp(new THREE.Color(bare ? '#FFF8F0' : '#FFF6E8'), Math.pow(day, 0.5));
    fill.intensity = 0.12 * dusk; U.uKick.value = up && bare ? clamp(0.4 / Math.max(0.05, Math.sin(al)), 1, 2.4) : 1; sky.intensity = up ? (bare ? 1.62 : 1.95) + 0.15 * day : 0.7 + 1.1 * dusk; sky.color.set(bare ? '#FBF3E6' : '#F6F3EE').lerp(new THREE.Color('#FFFFFF'), 0.6 * day);
    U.uRelief.value = up ? 0.12 : 0.35;
    sun.castShadow = up; const c = sun.shadow.camera; c.left = c.bottom = -REACH * (broad ? FAR : 1); c.right = c.top = -c.left; c.near = 200; c.far = broad ? 7800 : 3200; c.updateProjectionMatrix(); const px = bare && Math.min(innerWidth, innerHeight) > 700 ? 4096 : 2048; if (sun.shadow.mapSize.x !== px) { sun.shadow.mapSize.set(px, px); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.35; sun.shadow.radius = bare ? 1.4 : 2.2;
    sm.enabled = true; sm.autoUpdate = false; sm.needsUpdate = true; redraw();
    return { altitude: a.altitude, azimuth: a.azimuth, up, hillAltitude: hill, dir, bare };
  }
  let face = null, dig = null; const uFoot = { value: 0.2 }, uEarth = { value: C('#E7DCC5') };
  function earth() {
    if (face) { group.remove(face); face.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); }); face = null; }
    if (!cutL) return; const pl = cutL, n = pl.normal; if (Math.abs(n.y) > 0.2) { if (o.freeCut && n.y < 0) lid(pl.constant); return; }
    const nm = [n.x, -n.z], p0 = [-nm[0] * pl.constant, -nm[1] * pl.constant], t = [-nm[1], nm[0]]; const pts = []; const R = 4200, mid = (at1.x - p0[0]) * t[0] + (-at1.z - p0[1]) * t[1];
    for (let s = mid - R; s <= mid + R; s += Math.abs(s - mid) < 90 ? 0.25 : 2.5) { const x = p0[0] + t[0] * s, y = p0[1] + t[1] * s, g = heightAt(x, y); if (g == null) { if (pts.length) break; continue; } pts.push([x, y, dig && inRing(dig.ring, x, y) ? Math.min(g, dig.z) : g]); }
    if (pts.length < 2) return; const pos = [], down = [], line = [], foot = o.freeCut ? datum - 3 : datum; const vtx = (p, z) => { const q = toT([p[0], p[1], z]); pos.push(q.x, q.y, q.z); down.push(p[2] - z); };
    for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], A = toT(a), B = toT(b); line.push(A.x, A.y, A.z, B.x, B.y, B.z); vtx(a, foot); vtx(b, foot); vtx(b, b[2]); vtx(a, foot); vtx(b, b[2]); vtx(a, a[2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDown', new THREE.Float32BufferAttribute(down, 1));
    const em = new THREE.MeshBasicMaterial({ color: o.paper, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    em.onBeforeCompile = sh => { sh.uniforms.uFoot = uFoot; sh.uniforms.uEarth = uEarth; sh.vertexShader = 'attribute float aDown; varying float vDown;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDown = aDown;'); sh.fragmentShader = 'uniform float uFoot; uniform vec3 uEarth; varying float vDown;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = mix(uEarth, diffuseColor.rgb, smoothstep(8.0, 62.0, vDown / uFoot));'); };
    face = new THREE.Group(); const m = new THREE.Mesh(g, em); m.raycast = () => {};
    const lg = new LineSegmentsGeometry(); lg.setPositions(line); const l = new LineSegments2(lg, new LineMaterial({ color: INK, linewidth: 2 })); l.raycast = () => {}; l.renderOrder = 3; face.add(m, l); face.userData.earth = em; group.add(face);
  }
  function lid(z) {
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, uniforms: Object.assign({ uMap: { value: tall }, uBase: { value: zmin }, uAt: { value: z }, uEarth }, U),
      vertexShader: 'varying vec3 vM; void main() { vM = vec3(position.x, -position.z, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uMap; uniform float uBase, uAt, uPx; uniform vec4 uBox; uniform vec3 uEarth, uPaper, uInk; varying vec3 vM; ${DUG}
        void main() {
          float h = uBase + texture2D(uMap, (vM.xy - uBox.xy) / uBox.zw).r, over = h - uAt; if (over <= 0.0 || dugOut(vec3(vM.xy, uDigZ + 1.0))) discard;
          vec3 c = mix(uEarth, uPaper, 0.8 * smoothstep(1.0, 16.0, over)); float q = h / 10.0, w = max(fwidth(q), 1e-6);
          c = mix(c, uInk, 0.16 * (1.0 - smoothstep(0.4 * uPx, 1.2 * uPx, abs(fract(q - 0.5) - 0.5) / w)) * smoothstep(3.0, 9.0, 1.0 / (w * uPx)));
          c = mix(c, uInk, 1.0 - smoothstep(1.3 * uPx, 2.3 * uPx, over / max(fwidth(over), 1e-6))); gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }` });
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, z, -(y0 + y1) / 2);
    face = new THREE.Group(); const l = new THREE.Mesh(g, m); l.raycast = () => {}; face.add(l); group.add(face);
  }
  const shut = () => !!cutL && !level && (!o.freeCut || Math.abs(look.dot(cutL.normal)) > 0.985);
  function dressCut() { const on = shut(); drawn.visible = linesOn && !on; next.visible = !on; U3.uCutOn.value = on ? 1 : 0; U3.uAway.value = cutL && !level && !on ? 1 : 0; if (face && face.userData.earth && o.freeCut) face.userData.earth.polygonOffsetFactor = on ? 0 : 1; return on; }
  function setCut(plane, also = null, back = 0) {
    clip = plane ? also ? [plane, also] : [plane] : []; cutL = plane ? plane.clone().applyMatrix4(Wi) : null; level = !!(o.freeCut && cutL && Math.abs(cutL.normal.y) > 0.2);
    for (const m of clipMats) m.clippingPlanes = clip; if (rings) rings.material.clippingPlanes = level ? [] : clip; if (trunkMat && o.freeCut) trunkMat.clippingPlanes = level ? clip : [];
    if (o.freeCut && plane && !level) { const p = plane.clone(); p.constant -= 2; block.material.clippingPlanes = [p, ...clip.slice(1)]; }
    if (cutL) U3.uCut.value.set(cutL.normal.x, cutL.normal.y, cutL.normal.z, cutL.constant); U3.uBack.value = back; earth(); dressCut(); redraw();
  }
  let pit = null; const pitMat = own(new THREE.MeshLambertMaterial({ color: '#E2D3B4', emissive: '#E2D3B4', emissiveIntensity: 0.28, side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
  pitMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uMap: { value: tall }, uBox: U.uBox, uBase: { value: zmin } }); sh.vertexShader = 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position;');
    sh.fragmentShader = 'uniform sampler2D uMap; uniform vec4 uBox; uniform float uBase; varying vec3 vP;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'if (vP.y > uBase + texture2D(uMap, (vec2(vP.x, -vP.z) - uBox.xy) / uBox.zw).r + 0.12) discard;');
  };
  function dugPit() {
    if (pit) { pit.removeFromParent(); pit.geometry.dispose(); pit = null; } if (!dig) return; const pos = [], r = dig.ring, z = dig.z, put = (x, y, h) => pos.push(x, h, -y);
    for (const t of THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(...p)), [])) for (const i of t) put(...r[i], z);
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)), at = k => { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; return [x, y, Math.max(z, hc(x, y))]; };
      for (let k = 0; k < n; k++) { const p = at(k), q = at(k + 1); if (p[2] <= z && q[2] <= z) continue; put(p[0], p[1], z); put(q[0], q[1], z); put(...q); put(p[0], p[1], z); put(...q); put(...p); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); pit = new THREE.Mesh(g, pitMat); pit.receiveShadow = true; pit.raycast = () => {}; group.add(pit);
  }
  function setDig(ring, z) {
    let r = ring ? (ring.length > ND ? ring.filter((_, i) => i % Math.ceil(ring.length / ND) === 0) : ring) : null; dig = r ? { ring: r, z } : null;
    U.uDigN.value = r ? r.length : 0; if (r) { r.forEach((p, i) => U.uDig.value[i].set(p[0], p[1])); U.uDigZ.value = z; } dugPit(); earth(); redraw();
  }
  const ray = new THREE.Raycaster();
  const cam = () => v.controls.object;
  function pick(ev) {
    const r = v.renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2), cam()); ray.ray.applyMatrix4(Wi);
    const e = toM(ray.ray.origin), d = toM(ray.ray.direction); const under = t => { const z = heightAt(e[0] + d[0] * t, e[1] + d[1] * t); return z == null ? null : e[2] + d[2] * t - z; };
    let t = e[2] > zmax + 1 ? (d[2] < 0 ? (zmax + 1 - e[2]) / d[2] : Infinity) : 0.5, was = null, wt = t;
    for (let i = 0; i < 1400 && t < 14000; i++) {
      const h = under(t); const cut = cutL && cutL.distanceToPoint(V3.copy(ray.ray.origin).addScaledVector(ray.ray.direction, t)) < 0;
      if (cut) { was = null; } else {
        if (h != null && h <= 0) { if (was == null) return null; let a = wt, b = t; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; under(m) > 0 ? a = m : b = m; } const x = e[0] + d[0] * b, y = e[1] + d[1] * b; return { at: [x, y, heightAt(x, y)], slope: slopeAt(x, y), distance: b }; }
        was = h;
      }
      wt = t; t += h == null ? 12 : clamp(h * 0.5, 1.2, 60);
    }
    return null;
  }
  let haze = null; const fog = new THREE.Fog(o.paper, 1000, 6000);
  function figured(x) { return linesOn && !x.cut && !level && x.size < 620 && (x.pitch > 9 || x.low < 0.5); }
  const seen = { size: 300, pitch: 0, low: 0, cut: false };
  const eyeAt = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3(), LONG = 2e4;
  function stance() {
    const c = cam(); aim.copy(v.controls.target).applyMatrix4(Wi); c.getWorldDirection(look).transformDirection(Wi); eyeAt.setFromMatrixPosition(c.matrixWorld).applyMatrix4(Wi);
    if (c.isOrthographicCamera) eyeAt.copy(aim).addScaledVector(look, -LONG); U3.uEye.value.copy(eyeAt); return c;
  }
  function before() {
    const c = stance(), flatCam = !!c.isOrthographicCamera, d = flatCam ? LONG : eyeAt.distanceTo(aim), g0 = flatCam ? null : heightAt(eyeAt.x, -eyeAt.z), up = g0 == null ? 200 : eyeAt.y - g0; U.uPx.value = v.renderer.getPixelRatio(); U3.uTall.value = v.renderer.domElement.height;
    seen.size = flatCam ? (c.top - c.bottom) / c.zoom : 2 * d * Math.tan(c.fov * D / 2); seen.pitch = Math.asin(clamp(-look.y, -1, 1)) / D; seen.cut = dressCut(); seen.low = seen.cut ? 0 : 1 - ease(45, 130, up); uFoot.value = seen.size / (v.renderer.domElement.clientHeight || 1);
    if (o.clip && !flatCam) { const above = Math.max(1, up), n = clamp(Math.min(d * 0.03, above * 0.4), 0.6, Math.max(60, Math.min(d * 0.7, above - 500))), far = Math.max(12000, d * 3); if (Math.abs(c.near - n) > n * 0.05 || c.far !== far) { c.near = n; c.far = far; c.updateProjectionMatrix(); } }
    if (first) first();
    U.uGap.value = figured(seen) ? 1 : 0; const wide = ease(900, 1900, seen.size), slope = U.uMode.value === 1; U.uLow.value = sunNow ? 0 : seen.low;
    U.uSym.value = !treesOn || seen.cut ? 0 : slope || level ? 1 : ease(19, 33, seen.pitch) * (1 - wide);
    if (nT) {
      const k = Math.max(1, d / 175), s = U.uSym.value; U3.uFar.value.set(150 * k, 350 * k); U3.uNear.value = seen.low > 0.5 ? nearFt : 0; U3.uBare.value = bare && !seen.cut ? 1 : 0; U3.uDot.value = (Math.min(innerWidth, innerHeight) > 700 ? 3.4 : 2.6) * (1 - 0.55 * wide); U3.uFlat.value = Math.max(0.16, Math.sin(seen.pitch * D));
      U3.uFill.value = seen.cut ? 0.06 : (0.15 - 0.105 * seen.low) * (1 - wide) + 0.62 * wide; U3.uLine.value = seen.cut ? U3.uBack.value > 0 ? 0.3 : 0.5 : bare ? 0.21 : 0.3 - 0.12 * seen.low;
      trunks.visible = treesOn; crowns.visible = treesOn && s < 1; rings.visible = dots.visible = treesOn && s > 0; rings.material.opacity = s * (o.rings + (1 - o.rings) * ease(55, 80, seen.pitch)) * (1 - 0.45 * wide) * (sunNow ? 0.6 : 1); caster.visible = treesOn && !!v.renderer.shadowMap.enabled && v.renderer.shadowMap.needsUpdate; if (crowns.visible) sortCrowns(eyeAt);
    }
    {
      const B = U3.uVeilB.value; B.z = 0; const ex = eyeAt.x, ey = -eyeAt.z;
      if (veil && (!seen.cut || U3.uBack.value > 0) && !inRing(veil, ex, ey)) { const m = [0, 1].map(i => veil.reduce((s, q) => s + q[i], 0) / veil.length - (i ? ey : ex)), d = Math.hypot(...m) || 1, w = m.map(x => x / d); let lo = null, hi = null, a = Infinity, b = -Infinity;
        for (const q of veil) { const x = q[0] - ex, y = q[1] - ey, k = Math.atan2(w[0] * y - w[1] * x, w[0] * x + w[1] * y), n = Math.hypot(x, y) || 1; if (k < a) { a = k; lo = [x / n, y / n]; } if (k > b) { b = k; hi = [x / n, y / n]; } }
        if (b - a < 2.8) { U3.uVeilA.value.set(...lo, ...hi); B.set(...w, d); } }
    }
    if (sunNow && !o.host && broad !== seen.size > 900) { broad = !broad; setSun(sunNow); }
    const away = flatCam ? c.position.distanceTo(v.controls.target) : d;
    if (haze) { const b = haze.eye ? 0 : away; fog.near = b + haze.near; fog.far = b + haze.far; } else { const l = seen.low; const f = Math.max(500, away * 1.6); fog.near = f * (1 - l) + 170 * l; fog.far = f * (1 - l) + 5200 * (1 - l) + 950 * l; }
  }
  function attach(v2) {
    v = v2; v.scene.add(group); v.scene.fog = fog; v.scene.onBeforeRender = before; v.scene.onAfterRender = placeWords; v.renderer.domElement.parentElement.append(words);
    if (o.host) { redraw(); return; }
    v.renderer.shadowMap.type = THREE.PCFSoftShadowMap; const now = lights(); L0 = { now, pos: now.sun.position.clone(), sun: now.sun.intensity, fill: now.fill ? now.fill.intensity : 0, sky: now.sky ? now.sky.intensity : 0 }; now.fill = now.fill || new THREE.DirectionalLight(); now.sky = now.sky || new THREE.HemisphereLight(); v.scene.add(now.sun.target);
    if (sunNow) setSun(sunNow); redraw();
  }
  attach(v);
  let photo = null, wanted = 'contours';
  return {
    heights: { map: tall, box: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0), low: zmin, ring: U.uDig, ringN: U.uDigN, digZ: U.uDigZ }, hasAerial: !!site.aerial, data: site, group, STEEP, pinAt: P, fall, downhill: f, datum, sunTimes, heightAt, slopeAt, profile, pick, hideTreesNear, setSun, setDaylight, seen, words, setCut, setDig, drape, label,
    async setGround(m) {
      wanted = m; if (m === 'aerial' && !photo) { photo = await new THREE.TextureLoader().loadAsync(url(site.aerial.file)); photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 8; U.uPhoto.value = keep(photo); if (wanted !== m) return; }
      U.uMode.value = m === 'steepness' ? 1 : m === 'aerial' ? 2 : 0; onPhoto = m === 'aerial'; words.classList.toggle('photo', onPhoto); reink(); redraw();
    },
    setTrees(m) { treesOn = m !== 'off'; shadowsOld(); redraw(); },
    setLines(on) { linesOn = !!on; dressCut(); U.uLines.value = on ? 1 : 0; pinWord.show(!!on); redraw(); },
    setPin(on) { rod.visible = spot.visible = rodOn = !!on; redraw(); },
    setHaze(h) { haze = h; redraw(); }, setNear(ft) { nearFt = ft ?? 25; redraw(); }, setCovered(r) { covered = r || []; redraw(); }, wells, treeBox,
    setNumbered(on) { wells.forEach((w, i) => w.word.set(on ? String(i + 1) : w.short)); redraw(); }, scene2(fn) { first = fn; redraw(); },
    setFade(p) { U3.uFade.value = p ? 1 : 0; if (p) U3.uFocus.value.copy(toT(p)); redraw(); },
    setFocus(p) { at1.set(p[0], hc(...p), -p[1]); U3.uFocus.value.set(at1.x, at1.y + 9, at1.z); if (sunNow && !o.host) setSun(sunNow); if (clip.length) earth(); redraw(); },
    setBlock(b, ring, behind = ring) { const ok = r => b && r && r.length > 2 ? r : null; plan = ok(ring); veil = ok(behind); solid = b ? new THREE.Box3(new THREE.Vector3(b.min[0], b.min[2], -b.max[1]), new THREE.Vector3(b.max[0], b.max[2], -b.min[1])) : null; redraw(); },
    refreshShadows() { shadowsOld(); redraw(); },
    heading() { const r = new THREE.Vector3().setFromMatrixColumn(cam().matrixWorld, 0).transformDirection(Wi); return mod(Math.atan2(r.z, r.x) / D, 360); },
    feetPerPixel() { const c = cam(); if (c.isOrthographicCamera) return (c.top - c.bottom) / c.zoom / (v.renderer.domElement.clientHeight || 1); return 2 * c.position.distanceTo(v.controls.target) * Math.tan(c.fov * D / 2) / (v.renderer.domElement.clientHeight || 1); },
    reattach(v2) { group.removeFromParent(); attach(v2); },
    dispose() { group.removeFromParent(); words.remove(); v.scene.onBeforeRender = v.scene.onAfterRender = () => {}; v.scene.fog = null; if (sunNow && !o.host) setSun(null); group.traverse(n => { if (n.geometry) n.geometry.dispose(); }); trash.forEach(t => t.dispose()); clipMats.forEach(m => m.dispose()); if (trunks) { trunks.dispose(); caster.dispose(); } redraw(); },
  };
}
