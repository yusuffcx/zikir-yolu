import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const ADIM = 2.05, ZEMIN = -0.5, HAVUZ = 18, PARCA = 12, PARCA_SAYI = 6;
const hareketAz = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tasX = n => (n === 0 ? 0 : Math.sin(n * 1.9) * 0.6);
const yumusak = t => t * t * (3 - 2 * t);
const sinirla = v => Math.min(1, Math.max(0, v));
function tohumlu(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Çizici ---------- */
const tuval = document.getElementById("sahne");
const cizici = new THREE.WebGLRenderer({ canvas: tuval, antialias: false, powerPreference: "high-performance" });
const oran = Math.min(1.75, devicePixelRatio || 1);
cizici.setPixelRatio(oran);
cizici.toneMapping = THREE.ACESFilmicToneMapping;
cizici.toneMappingExposure = 0.95;
cizici.shadowMap.enabled = true;
cizici.shadowMap.type = THREE.PCFSoftShadowMap;

const dunya = new THREE.Scene();
dunya.fog = new THREE.FogExp2(0x000000, 0.045);
const kamera = new THREE.PerspectiveCamera(58, 1, 0.1, 500);
const ortak = { uP: { value: 0 }, uZaman: { value: 0 } };

const cift = (a, b) => [new THREE.Color(a), new THREE.Color(b)];
const RENK = {
  ufuk: cift(0x3a120c, 0xe3c7a2), ust: cift(0x060409, 0x5b8fcb), gunes: cift(0xff5a1e, 0xfff1d2),
  gokIsik: cift(0x5a3044, 0xc4dbf2), yerIsik: cift(0x5c1d08, 0x4f6b38),
  tas: cift(0x8c7c7c, 0xfff8ea), kaya: cift(0x2a2125, 0x6d7a60), kivilcim: cift(0xff7a2a, 0xfff6d8)
};
const ara = (c, p, hedef) => hedef.lerpColors(c[0], c[1], p);

/* ---------- Gökyüzü ---------- */
const gokMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uP: ortak.uP, uZaman: ortak.uZaman, uUfuk: { value: new THREE.Color() }, uUst: { value: new THREE.Color() }, uGunes: { value: new THREE.Color() } },
  vertexShader: `
    varying vec3 vYon;
    void main() {
      vYon = position;
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position = p.xyww;
    }`,
  fragmentShader: `
    uniform float uP, uZaman;
    uniform vec3 uUfuk, uUst, uGunes;
    varying vec3 vYon;
    float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    void main() {
      vec3 d = normalize(vYon);
      vec3 c = mix(uUfuk, uUst, smoothstep(-0.03, 0.5, d.y));
      float g = max(dot(d, normalize(vec3(0.42, 0.06 + 0.1 * uP, 1.0))), 0.0);
      c += uGunes * (pow(g, 400.0) * (0.2 + 1.8 * uP) * 2.0 + pow(g, 16.0) * 0.35 + pow(g, 4.0) * 0.08);
      vec3 h = floor(d * 220.0);
      float yildiz = step(0.9975, hash(h)) * smoothstep(0.04, 0.3, d.y) * (1.0 - smoothstep(0.05, 0.5, uP));
      c += yildiz * (0.5 + 0.5 * sin(uZaman * 1.5 + hash(h + 3.0) * 40.0)) * 1.2;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
const gok = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), gokMat);
gok.frustumCulled = false;
gok.renderOrder = -1;
dunya.add(gok);

/* ---------- Zemin: lavdan çimene ---------- */
const GURULTU = `
  float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float gurultu(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), u.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gurultu(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  float voronoiKenar(vec2 x) {
    vec2 n = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)), r = g + hash2(n + g) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j)), r = g + hash2(n + g) - f;
      if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    return md;
  }`;
const zeminMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
zeminMat.onBeforeCompile = s => {
  s.uniforms.uP = ortak.uP;
  s.uniforms.uZaman = ortak.uZaman;
  s.vertexShader = s.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vDunya;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDunya = (modelMatrix * vec4(transformed, 1.0)).xyz;");
  s.fragmentShader = s.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uP, uZaman;\nvarying vec3 vDunya;\n" + GURULTU)
    .replace("#include <color_fragment>", `#include <color_fragment>
      vec2 q = mod(vDunya.xz, 640.0);
      float n = fbm(q * 0.3);
      float akis = fbm(q * 0.7 + vec2(uZaman * 0.05, uZaman * 0.12));
      float kenar = voronoiKenar(q * 0.5 + akis * 0.35);
      float catlak = 1.0 - smoothstep(0.0, 0.03 + 0.035 * akis, kenar);
      float havuz = smoothstep(0.7, 0.86, fbm(q * 0.18 + 3.0)) * 0.7;
      float sicak = max(catlak, havuz);
      float nabiz = 0.75 + 0.25 * sin(uZaman * 1.4 + n * 10.0);
      vec3 kabuk = mix(vec3(0.035, 0.028, 0.03), vec3(0.12, 0.09, 0.085), fbm(q * 2.6));
      vec3 lav = mix(vec3(1.0, 0.18, 0.02), vec3(1.0, 0.62, 0.18), sicak * akis);
      vec3 cim = mix(vec3(0.10, 0.22, 0.06), vec3(0.24, 0.40, 0.11), fbm(q * 0.8));
      cim = mix(cim, vec3(0.30, 0.25, 0.15), smoothstep(0.6, 0.78, fbm(q * 0.22 + 9.0)) * 0.55);
      cim *= 0.85 + 0.3 * gurultu(q * 9.0);
      float donusum = smoothstep(n * 0.6 + 0.05, n * 0.6 + 0.3, uP);
      diffuseColor.rgb = mix(mix(kabuk, lav * 0.25, sicak), cim, donusum);
      totalEmissiveRadiance += lav * sicak * nabiz * 2.2 * (1.0 - donusum);`);
};
const zemin = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), zeminMat);
zemin.rotation.x = -Math.PI / 2;
zemin.receiveShadow = true;
dunya.add(zemin);

/* ---------- Işıklar ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.6);
const gunes = new THREE.DirectionalLight(0xffffff, 0.5);
gunes.castShadow = true;
gunes.shadow.mapSize.set(1024, 1024);
Object.assign(gunes.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
gunes.shadow.bias = -0.0008;
gunes.shadow.normalBias = 0.02;
dunya.add(hemi, gunes, gunes.target);

/* ---------- Basamak taşları ---------- */
function yildiz(r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, rr = i % 2 ? r * 0.765 : r;
    i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return s;
}
function tasDokusu() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d"), r = tohumlu(7);
  g.fillStyle = "#8a8580"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = Math.floor(90 + r() * 110);
    g.fillStyle = `rgba(${v},${v - 4},${v - 8},${0.08 + r() * 0.12})`;
    g.beginPath(); g.arc(r() * 256, r() * 256, 1 + r() * 7, 0, 7); g.fill();
  }
  for (let i = 0; i < 5000; i++) {
    const v = r() < 0.5 ? 40 : 210;
    g.fillStyle = `rgba(${v},${v},${v},0.25)`; g.fillRect(r() * 256, r() * 256, 1, 1);
  }
  g.strokeStyle = "rgba(30,26,24,0.5)";
  for (let i = 0; i < 6; i++) {
    let x = r() * 256, y = r() * 256;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  const renkli = new THREE.CanvasTexture(c), kabartma = new THREE.CanvasTexture(c);
  for (const t of [renkli, kabartma]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.7, 0.7); t.anisotropy = 4; }
  renkli.colorSpace = THREE.SRGBColorSpace;
  return [renkli, kabartma];
}
const [tasRenk, tasKabartma] = tasDokusu();
const tasMat = new THREE.MeshStandardMaterial({ map: tasRenk, bumpMap: tasKabartma, bumpScale: 1.5, roughness: 0.85 });
const oyukMat = new THREE.MeshStandardMaterial({ color: 0x15131a, roughness: 0.7 });
const parlakMat = new THREE.MeshStandardMaterial({ color: 0x0f6f69, emissive: 0x2fe0d0, emissiveIntensity: 1.6, roughness: 0.4 });

const tasGeo = new THREE.ExtrudeGeometry(yildiz(0.82), { depth: 0.26, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 1 });
tasGeo.rotateX(-Math.PI / 2);
tasGeo.translate(0, -0.31, 0);
const kakmaGeo = new THREE.ShapeGeometry(yildiz(0.5));
kakmaGeo.rotateX(-Math.PI / 2);
kakmaGeo.translate(0, 0.006, 0);
const ayakGeo = new THREE.CylinderGeometry(0.6, 0.34, 1.3, 8);
ayakGeo.translate(0, -1.01, 0);

const taslar = Array.from({ length: HAVUZ }, () => {
  const g = new THREE.Group();
  const ust = new THREE.Mesh(tasGeo, tasMat), ayak = new THREE.Mesh(ayakGeo, tasMat), kakma = new THREE.Mesh(kakmaGeo, oyukMat);
  ust.castShadow = ayak.castShadow = true;
  ust.receiveShadow = ayak.receiveShadow = kakma.receiveShadow = true;
  g.add(ust, ayak, kakma);
  g.userData.kakma = kakma;
  dunya.add(g);
  return g;
});

/* ---------- Işık topu ve iniş halkası ---------- */
const top = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.8, 2.1) }));
top.add(new THREE.PointLight(0xffd8a0, 9, 9, 2));
dunya.add(top);
const halkaGeo = new THREE.RingGeometry(0.42, 0.52, 48);
halkaGeo.rotateX(-Math.PI / 2);
const halka = new THREE.Mesh(halkaGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.2, 2.9), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
dunya.add(halka);
let halkaT = 1, halkaBoy = 1;

/* ---------- Bitkiler ve kayalar ---------- */
function bitkiMalzemesi(ozellik, ruzgar, boy) {
  const m = new THREE.MeshStandardMaterial(ozellik);
  m.onBeforeCompile = s => {
    s.uniforms.uP = ortak.uP;
    s.uniforms.uZaman = ortak.uZaman;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aEsik;\nuniform float uP, uZaman;\nvarying float vBoy;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vBoy = clamp(position.y / ${boy.toFixed(3)}, 0.0, 1.0);
        transformed *= smoothstep(aEsik, aEsik + 0.22, uP);
        vec2 kok = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        transformed.x += sin(uZaman * 1.7 + kok.x * 0.6 + kok.y * 0.45) * ${(hareketAz ? 0 : ruzgar).toFixed(3)} * vBoy * vBoy;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBoy;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.55, 1.12, vBoy);");
  };
  m.customProgramCacheKey = () => `bitki-${ruzgar}-${boy}`;
  return m;
}
function coklu(geo, mat, adet) {
  const toplam = adet * PARCA_SAYI;
  geo.setAttribute("aEsik", new THREE.InstancedBufferAttribute(new Float32Array(toplam), 1));
  const m = new THREE.InstancedMesh(geo, mat, toplam);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.setColorAt(0, new THREE.Color());
  m.frustumCulled = false;
  m.receiveShadow = true;
  dunya.add(m);
  return { m, adet, esik: geo.attributes.aEsik };
}
const cimGeo = new THREE.PlaneGeometry(0.07, 0.55, 1, 4);
cimGeo.translate(0, 0.275, 0);
{
  const k = cimGeo.attributes.position;
  for (let i = 0; i < k.count; i++) { const y = k.getY(i) / 0.55; k.setX(i, k.getX(i) * (1 - y)); k.setZ(i, y * y * 0.12); }
  cimGeo.computeVertexNormals();
}
const cicekGeo = new THREE.IcosahedronGeometry(0.055, 0);
cicekGeo.translate(0, 0.32, 0);
const serviGeo = new THREE.LatheGeometry([[0, 0], [0.36, 0.25], [0.55, 1.1], [0.52, 2.0], [0.36, 3.0], [0.16, 3.8], [0, 4.3]].map(([x, y]) => new THREE.Vector2(x, y)), 9);
const caliGeo = new THREE.IcosahedronGeometry(0.75, 1);
caliGeo.scale(1, 0.75, 1);
caliGeo.translate(0, 0.3, 0);
const kayaMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });

const cim = coklu(cimGeo, bitkiMalzemesi({ side: THREE.DoubleSide, roughness: 0.8 }, 0.18, 0.55), 450);
const cicek = coklu(cicekGeo, bitkiMalzemesi({ roughness: 0.6 }, 0.05, 0.4), 45);
const servi = coklu(serviGeo, bitkiMalzemesi({ roughness: 0.9, flatShading: true }, 0.04, 4.3), 4);
const cali = coklu(caliGeo, bitkiMalzemesi({ roughness: 0.9, flatShading: true }, 0.02, 0.9), 6);
const kaya = coklu(new THREE.DodecahedronGeometry(1, 0), kayaMat, 5);
const turler = [cim, cicek, servi, cali, kaya];
const CICEK_RENK = [0xf4c7d4, 0xfff4d6, 0xf7d76a, 0xd9c4f0].map(c => new THREE.Color(c));

const m4 = new THREE.Matrix4(), konum = new THREE.Vector3(), don = new THREE.Quaternion(), olcek = new THREE.Vector3(), eksenY = new THREE.Vector3(0, 1, 0), rnk = new THREE.Color();
function koy(tur, i, x, y, z, aci, sx, sy, sz, esik, renk) {
  tur.m.setMatrixAt(i, m4.compose(konum.set(x, y, z), don.setFromAxisAngle(eksenY, aci), olcek.set(sx, sy, sz)));
  tur.esik.setX(i, esik);
  tur.m.setColorAt(i, renk);
}
const parcalar = new Array(PARCA_SAYI).fill(null);
function parcaDoldur(yuva, k) {
  const r = tohumlu(k * 7919 + 101), z0 = k * PARCA, yan = () => (r() < 0.5 ? -1 : 1);
  for (let i = 0; i < cim.adet; i++) {
    const x = (r() - 0.5) * 30, s = 0.7 + r() * 0.7;
    koy(cim, yuva * cim.adet + i, x, ZEMIN, z0 + r() * PARCA, r() * 6.3, s, s * (0.7 + r() * 0.7), s,
      0.15 + r() * 0.45 + Math.min(Math.abs(x), 14) / 14 * 0.3, rnk.setHSL(0.24 + r() * 0.07, 0.45 + r() * 0.2, 0.28 + r() * 0.14));
  }
  for (let i = 0; i < cicek.adet; i++) {
    const s = 0.8 + r() * 0.6;
    koy(cicek, yuva * cicek.adet + i, (r() - 0.5) * 26, ZEMIN, z0 + r() * PARCA, 0, s, s, s, 0.5 + r() * 0.4, CICEK_RENK[Math.floor(r() * 4)]);
  }
  for (let i = 0; i < servi.adet; i++) {
    const s = 0.75 + r() * 0.6;
    koy(servi, yuva * servi.adet + i, yan() * (3.2 + r() * 13), ZEMIN, z0 + r() * PARCA, r() * 6.3, s, s * (0.85 + r() * 0.4), s,
      0.3 + r() * 0.55, rnk.setHSL(0.38 + r() * 0.04, 0.35, 0.18 + r() * 0.06));
  }
  for (let i = 0; i < cali.adet; i++) {
    const s = 0.6 + r() * 0.8;
    koy(cali, yuva * cali.adet + i, yan() * (2.4 + r() * 10), ZEMIN, z0 + r() * PARCA, r() * 6.3, s, s, s,
      0.25 + r() * 0.6, rnk.setHSL(0.27 + r() * 0.06, 0.4, 0.25 + r() * 0.08));
  }
  for (let i = 0; i < kaya.adet; i++) {
    const v = 0.7 + r() * 0.3;
    koy(kaya, yuva * kaya.adet + i, yan() * (5.5 + r() * 24), ZEMIN - 0.3, z0 + r() * PARCA, r() * 6.3,
      0.8 + r() * 2, 1.2 + r() * 3.5, 0.8 + r() * 2, -1, rnk.setRGB(v, v, v));
  }
  for (const t of turler) { t.m.instanceMatrix.needsUpdate = true; t.m.instanceColor.needsUpdate = true; t.esik.needsUpdate = true; }
}

/* ---------- Kıvılcımlar (bahçede ışık zerrelerine döner) ---------- */
const KIV = 320, kivTaban = new Float32Array(KIV * 3), kivTohum = new Float32Array(KIV);
{
  const r = tohumlu(31);
  for (let i = 0; i < KIV; i++) { kivTaban.set([(r() - 0.5) * 34, r() * 7, r() * 40], i * 3); kivTohum[i] = r(); }
}
const kivGeo = new THREE.BufferGeometry();
kivGeo.setAttribute("position", new THREE.BufferAttribute(kivTaban, 3));
kivGeo.setAttribute("aTohum", new THREE.BufferAttribute(kivTohum, 1));
const kivMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  uniforms: { uP: ortak.uP, uZaman: ortak.uZaman, uKam: { value: new THREE.Vector3() }, uOlcek: { value: 400 }, uRenk: { value: new THREE.Color() } },
  vertexShader: `
    attribute float aTohum;
    uniform float uP, uZaman, uOlcek;
    uniform vec3 uKam;
    varying float vAlfa;
    void main() {
      float hiz = mix(0.9, 0.18, uP) * (0.6 + aTohum) * ${hareketAz ? "0.2" : "1.0"};
      vec3 p = position;
      p.y = mod(p.y + uZaman * hiz, 7.0) - 0.4;
      p.x += uKam.x + sin(uZaman * 0.7 + aTohum * 30.0) * 0.6;
      p.z = uKam.z - 3.0 + mod(position.z - uKam.z, 40.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = (0.035 + aTohum * 0.05) * uOlcek / -mv.z;
      gl_Position = projectionMatrix * mv;
      vAlfa = smoothstep(6.6, 4.0, p.y) * smoothstep(-0.4, 0.3, p.y) * smoothstep(0.6, 3.0, -mv.z);
    }`,
  fragmentShader: `
    uniform vec3 uRenk;
    uniform float uP;
    varying float vAlfa;
    void main() {
      float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
      gl_FragColor = vec4(uRenk * mix(2.6, 1.1, uP), a * vAlfa * mix(1.0, 0.6, uP));
    }`
});
const kivilcim = new THREE.Points(kivGeo, kivMat);
kivilcim.frustumCulled = false;
dunya.add(kivilcim);

/* ---------- Işıltı ve boyut ---------- */
const hedefTampon = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const birlestir = new EffectComposer(cizici, hedefTampon);
birlestir.addPass(new RenderPass(dunya, kamera));
birlestir.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.4, 1.0));
birlestir.addPass(new OutputPass());

let G = 1, Y = 1;
function boyutla() {
  G = innerWidth; Y = innerHeight;
  cizici.setSize(G, Y, false);
  birlestir.setPixelRatio(oran);
  birlestir.setSize(G, Y);
  kamera.aspect = G / Y;
  kamera.updateProjectionMatrix();
  kivMat.uniforms.uOlcek.value = Y * oran / (2 * Math.tan(THREE.MathUtils.degToRad(kamera.fov / 2)));
}

/* ---------- Yürüyüş ---------- */
const yol = { tas: 0, t: 1, olgun: 0 };
const tasKonum = n => (n === durum.hedef ? [0, n * ADIM + 0.9] : [tasX(n), n * ADIM]);
let odak = innerHeight * 0.45, kayma = null, onceki = performance.now(), ilkKare = true;
const bakis = new THREE.Vector3(), hedefKam = new THREE.Vector3(), hedefBakis = new THREE.Vector3(), izdusum = new THREE.Vector3();

function indi() {
  const [x, z] = tasKonum(yol.tas);
  halka.position.set(x, 0.02, z);
  halkaBoy = yol.tas === durum.hedef ? 2.2 : 1;
  halkaT = 0;
}

function kare(an) {
  const dt = Math.min(50, an - onceki);
  onceki = an;
  ortak.uZaman.value = an / 1000;

  const varilacak = Math.min(durum.sayi, durum.hedef);
  if (yol.tas > varilacak) Object.assign(yol, { tas: varilacak, t: 1 });
  const bekleyen = varilacak - yol.tas;
  if (yol.t < 1) {
    yol.t = Math.min(1, yol.t + dt / Math.max(150, 520 / (1 + bekleyen * 0.7)));
    if (yol.t >= 1) indi();
  } else if (bekleyen > 0) { yol.tas++; yol.t = 0; }

  const e = yumusak(yol.t), n = yol.tas;
  const [nx, nz] = tasKonum(n), [ox, oz] = tasKonum(Math.max(0, n - 1));
  const x = ox + (nx - ox) * e, z = oz + (nz - oz) * e;
  const zipla = yol.t < 1 ? Math.sin(Math.PI * yol.t) * (hareketAz ? 0.25 : 0.95) : 0;
  top.position.set(x, 0.45 + zipla + Math.sin(an / 500) * 0.04, z);

  yol.olgun += ((n - 1 + e) / durum.hedef - yol.olgun) * Math.min(1, dt / 350);
  const p = sinirla(yol.olgun);
  ortak.uP.value = p;

  ara(RENK.ufuk, p, dunya.fog.color);
  gokMat.uniforms.uUfuk.value.copy(dunya.fog.color);
  ara(RENK.ust, p, gokMat.uniforms.uUst.value);
  ara(RENK.gunes, p, gokMat.uniforms.uGunes.value);
  dunya.fog.density = 0.034 - 0.018 * p;
  ara(RENK.gokIsik, p, hemi.color);
  ara(RENK.yerIsik, p, hemi.groundColor);
  hemi.intensity = 0.55 + 0.35 * p;
  ara(RENK.gunes, p, gunes.color);
  gunes.intensity = 0.5 + 1.6 * p;
  ara(RENK.tas, p, tasMat.color);
  ara(RENK.kaya, p, kayaMat.color);
  ara(RENK.kivilcim, p, kivMat.uniforms.uRenk.value);

  taslar.forEach((g, i) => {
    const t = n - 3 + i;
    g.visible = t >= 0 && t <= durum.hedef;
    if (!g.visible) return;
    const [tx, tz] = tasKonum(t), son = t === durum.hedef;
    g.position.set(tx, 0, tz);
    g.scale.set(son ? 1.8 : 1, 1, son ? 1.8 : 1);
    g.rotation.y = son ? 0 : Math.sin(t * 12.9898) * 0.5;
    g.userData.kakma.material = t < n || (t === n && yol.t >= 1) ? parlakMat : oyukMat;
  });

  if (halkaT < 1) {
    halkaT = Math.min(1, halkaT + dt / 750);
    const s = 1 + halkaT * 1.8 * halkaBoy;
    halka.scale.set(s, 1, s);
    halka.material.opacity = (1 - halkaT) ** 1.5;
  }

  hedefKam.set(x * 0.55, 1.6, z - 4.4);
  hedefBakis.set(x * 0.3, -0.1, z + 9);
  const k = ilkKare ? 1 : 1 - Math.exp(-dt / 160);
  kamera.position.lerp(hedefKam, k);
  bakis.lerp(hedefBakis, k);
  ilkKare = false;
  kamera.lookAt(bakis);
  kamera.clearViewOffset();
  kamera.updateMatrixWorld();
  izdusum.set(x, 0.45, z).project(kamera);
  const hedefKayma = (1 - izdusum.y) / 2 * Y - odak;
  kayma = kayma === null ? hedefKayma : kayma + (hedefKayma - kayma) * Math.min(1, dt / 220);
  kamera.setViewOffset(G, Y, 0, kayma, G, Y);

  gunes.position.set(x + 5, 10, z + 16);
  gunes.target.position.set(x, 0, z + 4);
  gok.position.copy(kamera.position);
  zemin.position.set(kamera.position.x, ZEMIN, kamera.position.z + 60);
  kivMat.uniforms.uKam.value.copy(kamera.position);

  const ilk = Math.floor((kamera.position.z - 8) / PARCA);
  for (let c = ilk; c < ilk + PARCA_SAYI; c++) {
    const yuva = ((c % PARCA_SAYI) + PARCA_SAYI) % PARCA_SAYI;
    if (parcalar[yuva] !== c) { parcalar[yuva] = c; parcaDoldur(yuva, c); }
  }

  birlestir.render();
  requestAnimationFrame(kare);
}

sahne = {
  yol,
  odakla(y) { odak = y; },
  sifirla() { Object.assign(yol, { tas: 0, t: 1, olgun: 0 }); }
};
addEventListener("resize", boyutla);
boyutla();
yerlesimOlc();
requestAnimationFrame(kare);
