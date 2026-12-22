import * as THREE from 'three';
import { L } from './paint.js';
const KINDS = 6, CELL = [448, 640], clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const random = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return g; };
function dab(g, x, y, r, rnd, k = 7) { g.beginPath(); const a0 = rnd() * 6.283, w = [...Array(k)].map(() => 0.62 + 0.6 * rnd()), at = i => { const a = a0 + i / k * 6.283, q = r * w[i % k]; return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.85]; }; let p = at(0); const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.moveTo(...m(at(k - 1), p)); for (let i = 0; i < k; i++) { const n = at(i + 1); g.quadraticCurveTo(...p, ...m(p, n)); p = n; } g.fill(); }
const pack = (w, h, a, b, c) => { const A = a.getImageData(0, 0, w, h).data, B = b.getImageData(0, 0, w, h).data, D = c.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h * 4); for (let i = 0; i < o.length; i += 4) { o[i] = A[i]; o[i + 1] = B[i]; o[i + 2] = D[i]; o[i + 3] = 255; } const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
function standing() {
  const [w, h] = CELL, W = w * KINDS, leaf = sheet(W, h), tone = sheet(W, h), wood = sheet(W, h);
  for (let n = 0; n < KINDS; n++) {
    const r = random(101 + n * 17), x0 = n * w, tips = []; for (const g of [leaf, tone, wood]) { g.save(); g.beginPath(); g.rect(x0 + 2, 0, w - 4, h); g.clip(); }
    wood.strokeStyle = wood.fillStyle = '#fff'; wood.lineCap = 'round'; const lean = (r() - 0.5) * 22, sway = (r() - 0.5) * 16, stem = t => [x0 + w / 2 + lean * t + Math.sin(t * 4 + n) * sway * t, t * h * 0.86], girth = t => 11.5 * (1 - 0.86 * t) + 1;
    for (let i = 0; i < 60; i++) { const a = stem(i / 60), b = stem((i + 1) / 60); wood.lineWidth = girth(i / 60) * (i < 3 ? 1.5 - i * 0.16 : 1); wood.beginPath(); wood.moveTo(...a); wood.lineTo(...b); wood.stroke(); }
    const limb = (x, y, a, len, wd, deep) => { let p = [x, y], b = a; const m = 7; for (let i = 0; i < m; i++) { b += (Math.PI / 2 - b) * 0.07 + (r() - 0.5) * 0.24; const q = [p[0] + Math.cos(b) * len / m, p[1] + Math.sin(b) * len / m]; wood.lineWidth = Math.max(0.9, wd * (1 - 0.75 * i / m)); wood.beginPath(); wood.moveTo(...p); wood.lineTo(...q); wood.stroke(); p = q; if (deep && i > 1 && r() < 0.72) limb(...p, b + (r() < 0.5 ? -1 : 1) * (0.35 + 0.5 * r()), len * (0.34 + 0.26 * r()), wd * 0.5, deep - 1); } tips.push(p); };
    const count = 11 + Math.floor(r() * 4); for (let i = 0; i < count; i++) { const t = 0.36 + 0.56 * (i + r() * 0.7) / count, s = i % 2 ? 1 : -1, reach = w * 0.34 * Math.sin(Math.PI * clamp(0.22 + 0.72 * (t - 0.3) / 0.7, 0, 1)) * (0.75 + 0.4 * r()); limb(...stem(t), Math.PI / 2 - s * (1.0 - 0.55 * (t - 0.36) + 0.25 * (r() - 0.5)), reach, girth(t) * 0.62, 2); }
    const M0 = 30, held = (x, y) => [clamp(x, x0 + M0, x0 + w - M0), clamp(y, h * 0.3, h - M0)], put = (g, x, y, q) => dab(g, ...held(x, y), Math.min(q, 24), r);
    const bunch = (x, y, R) => { const k = 8 + Math.floor(r() * 7), t = 0.3 + 0.7 * r(); for (let i = 0; i < k; i++) { const a = r() * 6.283, q = R * Math.sqrt(r()), px = x + Math.cos(a) * q, py = y + Math.sin(a) * q * 0.7, z = R * (0.22 + 0.3 * r()); leaf.fillStyle = `rgba(255,255,255,${0.20 + 0.34 * r()})`; put(leaf, px, py, z); tone.fillStyle = `rgba(255,255,255,${0.06 + 0.42 * t * r()})`; put(tone, px + 3, py - 4, z * 0.85); if (r() < 0.5) { tone.strokeStyle = `rgba(255,255,255,${0.2 + 0.25 * r()})`; tone.lineWidth = 1.6; tone.stroke(); } } for (let i = 0; i < 9; i++) { leaf.fillStyle = 'rgba(255,255,255,.5)'; const a = r() * 6.283, q = R * (0.9 + 0.6 * r()); put(leaf, x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8, 1.4 + 3 * r()); } };
    for (const [x, y] of tips) if (y > h * 0.34 && r() < 0.6) bunch(...held(x, y), 17 + 17 * r());
    for (const g of [leaf, tone, wood]) g.restore();
  }
  return pack(W, h, leaf, tone, wood);
}
function fromAbove() {
  const S = 320, W = S * KINDS, leaf = sheet(W, S), tone = sheet(W, S), wood = sheet(W, S);
  for (let n = 0; n < KINDS; n++) {
    const r = random(701 + n * 29), cx = n * S + S / 2, cy = S / 2, R = S * 0.36; for (const g of [leaf, tone, wood]) { g.save(); g.beginPath(); g.rect(n * S + 2, 0, S - 4, S); g.clip(); }
    leaf.fillStyle = 'rgba(255,255,255,.34)'; dab(leaf, cx, cy, R * 1.05, r, 13); for (let i = 0; i < 74; i++) { const a = r() * 6.283, q = R * Math.sqrt(r()); leaf.fillStyle = `rgba(255,255,255,${0.10 + 0.2 * r()})`; dab(leaf, cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * (0.13 + 0.2 * r()), r); }
    for (let i = 0; i < 46; i++) { const a = r() * 6.283, q = R * (0.35 + 0.65 * r()); tone.fillStyle = `rgba(255,255,255,${0.1 + 0.3 * r()})`; dab(tone, cx + Math.cos(a) * q + 5, cy + Math.sin(a) * q - 6, R * (0.1 + 0.16 * r()), r); }
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + r() * 0.2, q = R * (0.93 + 0.12 * r()); leaf.fillStyle = 'rgba(255,255,255,.36)'; dab(leaf, cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * (0.07 + 0.08 * r()), r); tone.fillStyle = 'rgba(255,255,255,.42)'; dab(tone, cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * (0.05 + 0.06 * r()), r, 5); }
    wood.strokeStyle = 'rgba(255,255,255,.75)'; wood.lineCap = 'round'; for (let i = 0; i < 9; i++) { let a = i / 9 * 6.283 + r() * 0.5, p = [cx, cy]; const len = R * (0.55 + 0.4 * r()); for (let k = 0; k < 5; k++) { a += (r() - 0.5) * 0.5; const q = [p[0] + Math.cos(a) * len / 5, p[1] + Math.sin(a) * len / 5]; wood.lineWidth = 3.4 - k * 0.6; wood.beginPath(); wood.moveTo(...p); wood.lineTo(...q); wood.stroke(); p = q; } }
    wood.fillStyle = '#fff'; wood.beginPath(); wood.arc(cx, cy, 5, 0, 7); wood.fill(); for (const g of [leaf, tone, wood]) g.restore();
  }
  return pack(W, S, leaf, tone, wood);
}
export const LEAF = { summer: { leaf: ['#b3bb95', '#8a9a78', '#c3c39c'], cover: 1 }, equinox: { leaf: ['#d9b574', '#b98a4e', '#c9b98a'], cover: 0.86 }, winter: { leaf: ['#d8d2c4', '#c2bba9', '#d8d2c4'], cover: 0 } };
export function woods(list, count, { heightAt }) {
  const at = i => list[i * 5], M = (i, k) => list[i * 5 + k], rnd = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }, group = new THREE.Group();
  const wide = i => Math.min(M(i, 4) * 0.95, M(i, 3) * 0.72);
  const U = { ...L, uStand: { value: null }, uAbove: { value: null }, uEye: { value: new THREE.Vector3() }, uFace: { value: new THREE.Vector2(1, 0) }, uLeafA: { value: new THREE.Color() }, uLeafB: { value: new THREE.Color() }, uLeafC: { value: new THREE.Color() }, uWood: { value: new THREE.Color('#9a8f80') }, uCover: { value: 1 }, uHigh: { value: 0 }, uAir1: { value: 0.62 }, uFrom: { value: 60 }, uSoft: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } };
  const mk = (n, plane) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(plane, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };
  const upright = mk(count, [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), laid = mk(count, [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5]), shade = mk(count, [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
  const FRAG = `uniform sampler2D uSheet; uniform vec3 uLeafA, uLeafB, uLeafC, uWood, uSunTint, uShade; uniform float uCover, uDay, uSoft; varying vec2 vUv; varying float vA, vTone, vK, vFar;
    void main() { vec3 k = texture2D(uSheet, vUv).rgb; float leaf = clamp(k.r * uCover, 0.0, 1.0), wood = k.b * (1.0 - leaf * 0.62);
      vec3 c = mix(mix(uLeafA, uLeafC, vTone), uLeafB, clamp(k.g * 1.15, 0.0, 1.0)); c = mix(c, uWood, wood * 0.92 / max(0.001, max(leaf, wood))); c *= mix(uShade * 1.1, uSunTint, 0.72) * mix(0.62, 1.0, uDay); c = mix(c, vec3(1.0), vFar);
      float a = max(leaf * uSoft * 0.72, wood * vK) * vA; if (a < 0.01) discard; gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;
  const mat = (sheet, vertexShader) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uSheet: sheet }, vertexShader, fragmentShader: FRAG });
  const one = mat(U.uStand, `attribute vec4 aT, aS; uniform vec3 uEye; uniform float uHigh, uAir1, uFrom; varying vec2 vUv; varying float vA, vTone, vK, vFar; void main() { vec2 d = normalize(uEye.xz - aT.xz + vec2(1e-3)); vec3 r = vec3(d.y, 0.0, -d.x); vec3 p = aT.xyz + r * position.x * aS.x * (fract(aS.y) > 0.5 ? 1.0 : -1.0) + vec3(0.0, position.y * aT.w * 1.06 - 0.6, 0.0);
    vFar = uAir1 * smoothstep(uFrom, uFrom + 420.0, length(uEye.xz - aT.xz)); vA = aS.z * (1.0 - uHigh); vTone = fract(aS.y * 3.7); vK = 0.9; vUv = vec2((floor(aS.w) + position.x + 0.5) / ${KINDS}.0, position.y); gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); }`);
  const two = mat(U.uAbove, `attribute vec4 aT, aS; uniform float uHigh; varying vec2 vUv; varying float vA, vTone, vK, vFar; void main() { float t = aS.y * 6.283, c = cos(t), s = sin(t); vec2 q = position.xz * aS.x * 1.28; vec3 p = aT.xyz + vec3(c * q.x - s * q.y, aT.w * 0.6, s * q.x + c * q.y);
    vFar = 0.10; vA = aS.z * uHigh * 0.86; vTone = fract(aS.y * 3.7); vK = 0.42; vUv = vec2((floor(aS.w) + position.x + 0.5) / ${KINDS}.0, position.z + 0.5); gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); }`);
  const a = new THREE.Mesh(upright, one), b = new THREE.Mesh(laid, two); a.renderOrder = 4; b.renderOrder = 5;
  const thrown = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uSheet: U.uStand }, vertexShader: `attribute vec4 aT, aS; uniform vec3 uSunDir; varying vec2 vUv, vZW; void main() { vec2 d = normalize(uSunDir.xz + vec2(1e-4)); vec3 r = vec3(d.y, 0.0, -d.x), u = normalize(mix(vec3(0.0, 1.0, 0.0), vec3(-d.x, 0.0, -d.y), 0.35 * uSunDir.y)); vec3 p = aT.xyz + r * position.x * aS.x + u * (position.y * aT.w * 1.06 - 0.6); vUv = vec2((floor(aS.w) + position.x + 0.5) / ${KINDS}.0, position.y); gl_Position = aS.z < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); vZW = gl_Position.zw; }`,
    fragmentShader: `#include <packing>
      uniform sampler2D uSheet; uniform float uCover; varying vec2 vUv, vZW; void main() { vec3 k = texture2D(uSheet, vUv, -1.0).rgb; if (k.r * uCover < 0.52 && k.b < 0.45) discard; gl_FragColor = packDepthToRGBA(0.5 * vZW.x / vZW.y + 0.5); }` });
  const c = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); c.customDepthMaterial = thrown; c.castShadow = true; c.material.visible = true;
  for (const m of [a, b, c]) { m.frustumCulled = false; m.raycast = () => {}; group.add(m); }
  U.uStand.value = standing(); U.uAbove.value = fromAbove();
  const set = (g, n, i, k) => { g.attributes.aT.setXYZW(n, M(i, 0), M(i, 2), -M(i, 1), M(i, 3)); g.attributes.aS.setXYZW(n, wide(i), rnd(i), k, Math.floor(rnd(i + 900) * KINDS)); };
  for (let i = 0; i < count; i++) set(shade, i, i, 1);
  const order = [...Array(count).keys()], away = new Float32Array(count), v3 = new THREE.Vector3(); let last = '', shown = true, amount = 1;
  const api = { group, uniforms: U, cover: 1,
    season(k) { const s = LEAF[k]; U.uLeafA.value.set(s.leaf[0]); U.uLeafB.value.set(s.leaf[1]); U.uLeafC.value.set(s.leaf[2]); U.uCover.value = s.cover; last = ''; },
    show(on) { shown = on; a.visible = b.visible = c.visible = on; }, sun(d) { U.uSunDir.value.copy(d); }, amount(k) { amount = k; last = ''; },
    casts(where) { for (let i = 0; i < count; i++) shade.attributes.aS.setZ(i, !where || where(M(i, 0), M(i, 1)) ? 1 : 0); shade.attributes.aS.needsUpdate = true; },
    draw(cam, eye, { vig, house, cut, high, near = 26, from = 60, key = '' }) {
      if (!shown) return; const k = [eye.x, eye.y, eye.z, ...cam.projectionMatrix.elements, ...cam.quaternion.toArray(), vig.x, vig.y, vig.z, high, key, amount].map(x => typeof x === 'number' ? x.toFixed(4) : x).join(); if (k === last) return; last = k; U.uEye.value.copy(eye); U.uHigh.value = high; U.uFrom.value = from; a.visible = high < 0.99; b.visible = high > 0.01;
      for (let i = 0; i < count; i++) away[i] = high > 0.5 ? -(M(i, 2) + M(i, 3) * 0.6) : -((M(i, 0) - eye.x) ** 2 + (M(i, 1) + eye.z) ** 2); order.sort((p, q) => away[p] - away[q]); let n = 0;
      const P = cam.projectionMatrix.elements;
      for (const i of order) {
        const x = M(i, 0), y = M(i, 1), z = M(i, 2), h = M(i, 3), w = wide(i), d = Math.hypot(x - eye.x, y + eye.z); let s = amount;
        const r = Math.hypot(x - vig.x, y - vig.y) / vig.z + (rnd(i + 77) - 0.5) * 0.12; s *= 1 - ease(0.72, 0.98, r); if (cut) { const o = cut(x, y); s *= o < 0 ? 0 : 0.62 - 0.5 * ease(16, 190, o); } else if (high < 0.5) { s *= ease(near, near + 22, d) * (1 - 0.5 * ease(240, 700, d)); }
        if (s < 0.01) continue;
        if (house && !cut && d < house.far) {
          v3.set(x, z + h * 0.5, -y).applyMatrix4(cam.matrixWorldInverse); const dz = -v3.z; if (dz > 1) { const X = (P[0] * v3.x + P[8] * v3.z) / dz, hw = P[0] * w * 0.5 / dz, top = (P[5] * (v3.y + h * 0.5) + P[9] * v3.z) / dz, low = (P[5] * (v3.y - h * 0.5) + P[9] * v3.z) / dz; const gx = Math.max(house.x0 - (X + hw), X - hw - house.x1), gy = Math.max(house.y0 - top, low - house.y1), g = Math.max(gx, gy); s *= 0.0 + 1.0 * ease(-0.06, 0.05, g); }
        }
        if (s < 0.012) continue; set(upright, n, i, s); set(laid, n, i, s); n++;
      }
      upright.instanceCount = laid.instanceCount = n; for (const g of [upright, laid]) g.attributes.aT.needsUpdate = g.attributes.aS.needsUpdate = true;
    } };
  api.season('summer'); return api;
}
export function shadeMap(list, count, roads, [x0, y0, w, h]) {
  const k = 4, c = document.createElement('canvas'); c.width = Math.round(w / k); c.height = Math.round(h / k); const g = c.getContext('2d'), X = x => (x - x0) / k, Y = y => c.height - (y - y0) / k; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) { const r = Math.max(8, list[i * 5 + 4] * 0.62) / k, q = g.createRadialGradient(X(list[i * 5]), Y(list[i * 5 + 1]), 0, X(list[i * 5]), Y(list[i * 5 + 1]), r); q.addColorStop(0, 'rgb(120,0,0)'); q.addColorStop(1, 'rgb(0,0,0)'); g.fillStyle = q; g.fillRect(X(list[i * 5]) - r, Y(list[i * 5 + 1]) - r, 2 * r, 2 * r); }
  g.lineCap = g.lineJoin = 'round'; for (const r of roads) { g.strokeStyle = 'rgb(0,255,0)'; g.lineWidth = r.width_ft / k; g.beginPath(); r.line.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}
