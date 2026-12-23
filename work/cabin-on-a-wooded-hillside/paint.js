import * as THREE from 'three';
const C = h => new THREE.Color(h);
export function noise(N = 512) {
  const seeded = s => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; const d = new Uint8Array(N * N * 4), sum = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  const layer = (into, cells, k, seed) => {
    const r = seeded(seed), g = Float32Array.from({ length: cells * cells }, r), s = cells / N;
    for (let y = 0; y < N; y++) { const v = y * s, j = Math.floor(v), t = v - j, ty = t * t * (3 - 2 * t), a = (j % cells) * cells, b = ((j + 1) % cells) * cells; for (let x = 0; x < N; x++) { const u = x * s, i = Math.floor(u), q = u - i, tx = q * q * (3 - 2 * q), i1 = (i + 1) % cells; into[y * N + x] += k * ((g[a + i] * (1 - tx) + g[a + i1] * tx) * (1 - ty) + (g[b + i] * (1 - tx) + g[b + i1] * tx) * ty); } }
  };
  [[4, .5], [9, .27], [19, .14], [41, .09]].forEach(([c, k], i) => layer(sum[0], c, k, 11 + i)); [[128, .45], [256, .55]].forEach(([c, k], i) => layer(sum[1], c, k, 31 + i)); [[6, .55], [13, .3], [29, .15]].forEach(([c, k], i) => layer(sum[2], c, k, 71 + i));
  for (let i = 0; i < N * N; i++) { d[i * 4] = sum[0][i] * 255; d[i * 4 + 1] = sum[1][i] * 255; d[i * 4 + 2] = sum[2][i] * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const L = {
  uNoise: { value: null }, uUp: { value: 0.8 }, uDay: { value: 1 }, uSunTint: { value: C('#fffaf0') }, uShade: { value: C('#cdd0d6') }, uAir: { value: C('#ffffff') }, uGlow: { value: 0 }, uDeep: { value: 1 },
  uVig: { value: new THREE.Vector4(0, 0, 400, 0.4) }, uPx: { value: 1 }, uCutting: { value: 0 }, uFoot: { value: 0.1 },
};
const HEAD = `uniform sampler2D uNoise; uniform float uUp, uDay, uGlow, uPx, uCutting, uFoot, uDeep; uniform vec3 uSunTint, uShade, uAir; uniform vec4 uVig; varying vec3 vWp;
  vec3 pBase; float pLit; vec3 pN;
  vec3 lay(vec3 c, float l, float deep) { return c * mix(mix(vec3(1.0), uShade, deep * uDeep), uSunTint, l) * mix(0.62, 1.0, uDay); }
  float off(vec2 m) { vec2 q = (m - uVig.xy) / uVig.z; float r = length(q), n = texture2D(uNoise, m / 610.0).r * 0.75 + texture2D(uNoise, m / 143.0).b * 0.25; return smoothstep(1.0 - uVig.w, 1.0, r + (n - 0.5) * 0.62); }
  `;
const VERT = s => 'varying vec3 vWp;\n' + s.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
const RUN = `vec3 ta = normalize(vec3(-pN.z, 0.0, pN.x) + vec3(1e-5, 0.0, 0.0)); float sa = dot(vWp, ta);`;
export const CLAD = {
  battens: at => `if (abs(pN.y) < 0.3) { ${RUN} float q = sa / ${at.toFixed(3)}, w = max(fwidth(q), 1e-5), d = abs(fract(q) - 0.5), px = 1.0 / (w * uPx), k = smoothstep(4.0, 9.0, px); float b = smoothstep(0.075, 0.075 - w, d); c *= 1.0 + 0.05 * b * k; c *= 1.0 - 0.30 * k * (1.0 - smoothstep(0.5 * w * uPx, 1.3 * w * uPx, abs(d - 0.075))); }`,
  seams: at => `if (pN.y > 0.15 && pN.y < 0.99) { ${RUN} float q = sa / ${at.toFixed(3)}, w = max(fwidth(q), 1e-5), d = abs(fract(q) - 0.5), k = smoothstep(3.5, 8.0, 1.0 / (w * uPx)); c *= 1.0 - 0.34 * k * (1.0 - smoothstep(0.45 * w * uPx, 1.25 * w * uPx, d)); c *= 0.97 + 0.06 * fract(sin(floor(q + 0.5) * 91.7) * 437.5); }`,
  courses: at => `if (abs(pN.y) < 0.5) { ${RUN} float r = vWp.y / ${at.toFixed(3)}; r += 0.22 * sin(r * 2.1) ; float row = floor(r), h = fract(sin(row * 12.99) * 43758.5), len = ${(at * 2.3).toFixed(3)} * (0.75 + 0.6 * h), q = sa / len + h * 7.0; q += 0.16 * sin(q * 3.7 + row); float col = floor(q), t = fract(sin(row * 78.23 + col * 37.7) * 9631.1), wr = max(fwidth(r), 1e-5), wq = max(fwidth(q), 1e-5), k = smoothstep(3.5, 9.0, 1.0 / (wr * uPx)); float dr = min(fract(r), 1.0 - fract(r)) / (wr * uPx), dq = min(fract(q), 1.0 - fract(q)) / (wq * uPx);
      c *= mix(1.0, 0.93 + 0.15 * t, k); c *= 1.0 - 0.30 * k * (1.0 - smoothstep(0.45, 1.2, min(dr, dq))); }`,
};
const DAYLIT = `float dl = dot(vColor.rgb, vec3(0.30, 0.55, 0.15)); vec3 dim = mix(vec3(0.60, 0.585, 0.565), vec3(1.0), smoothstep(0.10, 0.74, dl)); outgoingLight = c * mix(mix(vec3(1.0), uShade, 0.62) * dim, uSunTint * 1.03, l) * mix(0.62, 1.0, uDay);`;
export function painted({ color = '#fff', flat = true, base = '', light = '', clad = '', uniforms = {}, pars = '', lit = false, ...rest } = {}) {
  const m = new THREE.MeshLambertMaterial({ color: '#fff', flatShading: flat, side: THREE.DoubleSide, vertexColors: lit, ...rest }); const own = { uBase: { value: C(color) }, ...uniforms };
  m.userData.own = own; m.customProgramCacheKey = () => base + light + pars + flat + clad + lit;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, L, own); sh.vertexShader = VERT(sh.vertexShader);
    sh.fragmentShader = HEAD + 'uniform vec3 uBase;\n' + pars + sh.fragmentShader
      .replace('#include <color_fragment>', `pBase = uBase; { ${base} } diffuseColor.rgb = vec3(1.0);`)
      .replace('#include <opaque_fragment>', `pN = inverseTransformDirection(normal, viewMatrix); pLit = reflectedLight.directDiffuse.r * PI;
        { ${light || `float l = smoothstep(0.04, 0.50, pLit); vec3 c = pBase * mix(0.90, 1.04, pN.y * 0.5 + 0.5) * (1.0 + 0.05 * dot(pN, vec3(-0.6, 0.0, 0.5)));
          c *= 0.95 + 0.11 * texture2D(uNoise, vec2(vWp.x * 0.7 + vWp.z * 0.7, vWp.y + vWp.x * 0.13) / 23.0).b + 0.05 * (texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y - vWp.z * 0.4) / 9.0).g - 0.5); ${clad} ${lit ? DAYLIT : 'outgoingLight = lay(c, l, 1.0);'}`} }
        if (uCutting > 0.5 && !gl_FrontFacing) outgoingLight = vec3(0.034, 0.033, 0.030);
        #include <opaque_fragment>`);
  };
  return m;
}
export function ground({ cover, box, zlow, zhigh, photo }) {
  const u = { uCover: { value: cover }, uBox: { value: box }, uPhoto: { value: cover }, uPhotoOn: { value: 0 }, uInkOn: { value: 1 }, uZ: { value: new THREE.Vector2(zlow, zhigh) }, uStone: { value: C('#f4f1ea') }, uWarm: { value: C('#eee8da') }, uMoss: { value: C('#d9dcc9') }, uRoad: { value: C('#f1eee8') }, uInk: { value: C('#5a574f') }, uSnow: { value: 0 } };
  const m = painted({ flat: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, uniforms: u,
    pars: `uniform sampler2D uCover, uPhoto; uniform vec4 uBox; uniform float uPhotoOn, uInkOn, uSnow; uniform vec2 uZ; uniform vec3 uStone, uWarm, uMoss, uRoad, uInk;
      float level(float h, float stepFt, float px, float a, float b) { float q = h / stepFt, w = max(fwidth(q), 1e-6), d = abs(fract(q - 0.5) - 0.5) / w; return (1.0 - smoothstep(px * 0.5 - 0.5, px * 0.5 + 0.6, d)) * smoothstep(a, b, 1.0 / (w * uPx)); }\n`,
    light: `vec2 p = vec2(vWp.x, -vWp.z); vec3 k = texture2D(uCover, (p - uBox.xy) / uBox.zw).rgb; vec3 n1 = texture2D(uNoise, p / 390.0).rgb, n2 = texture2D(uNoise, p / 74.0).rgb, n3 = texture2D(uNoise, p / 11.0).rgb;
      float wash = n1.r * 0.6 + n2.b * 0.4;
      vec3 c = mix(uStone, uWarm, smoothstep(0.40, 0.64, wash) * 0.85); c = mix(c, uMoss, clamp(k.r * (0.55 + 0.75 * (n2.r - 0.35)), 0.0, 0.8) * (1.0 - uSnow * 0.7));
      float e = abs(wash - 0.515); c *= 1.0 - 0.03 * (1.0 - smoothstep(0.0, 0.016, e)); c *= 0.975 + 0.05 * n3.g; c = mix(c, uRoad, k.g * 0.85);
      c *= 1.0 + 0.17 * clamp(dot(pN, normalize(vec3(-0.55, 0.0, -0.6))), -0.6, 0.6);
      float ink = max(level(vWp.y, 2.0, 0.85 * uPx, 6.0, 15.0) * 0.20, level(vWp.y, 10.0, 1.15 * uPx, 3.0, 9.0) * 0.42) * uInkOn * (1.0 - 0.7 * k.g);
      if (uPhotoOn > 0.5) { vec3 f = texture2D(uPhoto, (p - uBox.xy) / uBox.zw).rgb; float g = dot(f, vec3(0.30, 0.59, 0.11)); c = mix(vec3(g), f, 0.72); c = mix(pow(c, vec3(0.62)) * vec3(1.16, 1.14, 1.0), uStone, 0.20); ink *= 0.35; }
      c = mix(c, uInk, ink); float l = smoothstep(0.12, 0.88, pLit / max(0.13, uUp)); vec3 o = lay(c, uPhotoOn > 0.5 ? mix(l, 1.0, 0.4) : l, 0.62); outgoingLight = mix(o, uAir, off(p));` });
  m.userData.photo = photo; return m;
}
export function houseColour(name, c) {
  const col = c.clone(), hsl = {}; col.getHSL(hsl, THREE.SRGBColorSpace); const paper = C('#ffffff');
  if (/glass/.test(name)) return C('#aab4b4'); if (/lining/.test(name)) return C('#f2ede2');
  return col.lerp(paper, hsl.l > 0.8 ? 0.35 : 0.10);
}
export const glass = () => painted({ color: '#a9b2b0', uniforms: {}, light: `float up = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 0.5) / 31.0).b; vec3 c = mix(vec3(0.24, 0.29, 0.31), vec3(0.62, 0.66, 0.64), smoothstep(0.32, 0.68, up)); c = mix(c, vec3(0.90, 0.72, 0.45), 0.22); vec3 o = lay(c, smoothstep(0.05, 0.6, pLit) * 0.7, 0.7); outgoingLight = mix(o, vec3(1.0, 0.70, 0.33), uGlow * (0.80 + 0.25 * up));` });
export const gravel = () => painted({ color: '#e3e0d9', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6, light: `vec2 p = vec2(vWp.x, -vWp.z); float n = texture2D(uNoise, p / 7.0).g, b = texture2D(uNoise, p / 40.0).b; vec3 c = pBase * (0.93 + 0.12 * b) * (1.0 - 0.22 * step(0.70, n) * smoothstep(0.35, 0.10, uFoot)); outgoingLight = mix(lay(c, smoothstep(0.12, 0.88, pLit / max(0.13, uUp)) * (1.0 - uGlow), 0.72), uAir, off(p));` });
export const ink = (o = {}) => { const m = new THREE.LineBasicMaterial({ color: '#33302a', transparent: true, opacity: 0.6, ...o }); m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n { float dz = length(mvPosition.xyz); mvPosition.xyz *= 1.0 - min(0.05 + dz * 0.00012, 0.1) / dz; gl_Position = projectionMatrix * mvPosition; }'); }; return m; };
export const earth = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uNoise: L.uNoise, uReach: { value: 24 } }, vertexShader: 'attribute float aDown; varying float vD; varying vec3 vP; void main() { vD = aDown; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D uNoise; uniform float uReach; varying float vD; varying vec3 vP; void main() { vec2 q = vec2(vP.x * 0.8 + vP.z * 0.8, vP.y); float n = texture2D(uNoise, q / 60.0).r, b = texture2D(uNoise, q / 15.0).b; vec3 c = mix(vec3(0.800, 0.765, 0.675), vec3(0.880, 0.850, 0.775), n * 0.6 + b * 0.4); gl_FragColor = vec4(mix(c, vec3(1.0), smoothstep(0.25, 1.0, vD / uReach + (n - 0.5) * 0.5)), 1.0);
    #include <colorspace_fragment>
  }` });
