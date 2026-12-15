// Mesin Renderer 3D WebGL Real-Time Penthouse Eksekutif Ruang Muse (Zero-dependency, 100% CSP-safe).
// Fitur Visual 3D Sejati:
// - WebGL Depth Buffer sejati (gl.DEPTH_TEST) — nol bentrok urutan lapisan saat karakter berjalan di sekitar meja/kursi/kaca
// - Shader Fragment PBR-Style Blinn-Phong: cahaya matahari/bulan dinamis + 3 lampu titik interior hangat + refleksi specular marmer & kaca
// - Arsitektur Penthouse 3D: lantai marmer Calacatta Gold, parket kayu hangat, partisi kaca tempered transparan,
//   jendela panorama 3D dengan menara skyline metropolis & jendela malam bercahaya, chandelier kristal-kuningan,
//   bar espresso chrome beruap, sofa beludru L, rak buku SOP berwarna, & 7 pohon botanikal 3D berlapis
// - Karakter Manusia 3D Berartikulasi Penuh: kepala, gaya rambut, mata/kacamata/headphone, tubuh berkerah/blazer,
//   lengan & kaki bergerak mulus (berjalan, duduk mengetik, duduk santai di sofa, memegang cangkir kopi, peregangan, berbicara)

// =================== ALJABAR MATRIKS & VEKTOR 3D ===================

function vec3Sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vec3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vec3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vec3Norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function mat4Perspective(fovyRad, aspect, near, far) {
  const f = 1 / Math.tan(fovyRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function mat4LookAt(eye, target, up = [0, 1, 0]) {
  const z = vec3Norm(vec3Sub(eye, target));
  const x = vec3Norm(vec3Cross(up, z));
  const y = vec3Cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vec3Dot(x, eye), -vec3Dot(y, eye), -vec3Dot(z, eye), 1,
  ]);
}

export function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function mat4Invert(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
  inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
  inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
  inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
  inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
  inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
  inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
  inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
  inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
  inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
  inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
  inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
  inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
  const det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  for (let i = 0; i < 16; i++) inv[i] *= invDet;
  return inv;
}

function mat4TRS(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  // R = Ry * Rx * Rz
  const r00 = cy * cz + syr * sxr * szr;
  const r01 = cz * syr * sxr - cy * szr;
  const r02 = cx * syr;
  const r10 = cx * szr;
  const r11 = cx * cz;
  const r12 = -sxr;
  const r20 = cy * sxr * szr - cz * syr;
  const r21 = cy * cz * sxr + syr * szr;
  const r22 = cy * cx;
  return new Float32Array([
    r00 * sx, r10 * sx, r20 * sx, 0,
    r01 * sy, r11 * sy, r21 * sy, 0,
    r02 * sz, r12 * sz, r22 * sz, 0,
    tx,       ty,       tz,       1,
  ]);
}

const colorCache = new Map();
function hexToRgb(hex) {
  if (Array.isArray(hex)) return hex;
  const k = String(hex || '#cccccc');
  let hit = colorCache.get(k);
  if (hit) return hit;
  const clean = k.replace('#', '');
  const n = parseInt(clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.slice(0, 6), 16);
  hit = Number.isFinite(n)
    ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    : [0.8, 0.8, 0.8];
  colorCache.set(k, hit);
  return hit;
}

// Koordinat grid kantor (gx: 0..16, gy: 0..12, gz: tinggi >= 0) -> Dunia WebGL (X = gx - 8, Y = gz, Z = gy - 6)
export function gridToWorld3D(gx, gy, gz = 0) {
  return [gx - 8, gz, gy - 6];
}

export function buildCamera3D({
  targetGx = 8,
  targetGy = 6,
  yaw = 0.72,
  pitch = 0.48,
  dist = 19.5,
  fovDeg = 38,
  width = 920,
  height = 580,
} = {}) {
  const tx = targetGx - 8;
  const tz = targetGy - 6;
  const ty = 0.55;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const eye = [
    tx + Math.sin(yaw) * cosP * dist,
    ty + sinP * dist,
    tz + Math.cos(yaw) * cosP * dist,
  ];
  const target = [tx, ty, tz];
  const view = mat4LookAt(eye, target, [0, 1, 0]);
  const aspect = Math.max(0.35, width / Math.max(1, height));
  const proj = mat4Perspective((fovDeg * Math.PI) / 180, aspect, 0.5, 140);
  const vp = mat4Mul(proj, view);
  const invVp = mat4Invert(vp);
  return { eye, target, view, proj, vp, invVp, width, height, yaw, pitch, dist };
}

export function projectWorld3D(gx, gy, gz, cam) {
  const wx = gx - 8, wy = gz, wz = gy - 6;
  const m = cam.vp;
  const cx = m[0] * wx + m[4] * wy + m[8]  * wz + m[12];
  const cy = m[1] * wx + m[5] * wy + m[9]  * wz + m[13];
  const cz = m[2] * wx + m[6] * wy + m[10] * wz + m[14];
  const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
  if (cw <= 0.05) return { x: -9999, y: -9999, scale: 0, depth: 999, visible: false };
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * cam.width,
    y: (0.5 - ndcY * 0.5) * cam.height,
    scale: Math.max(0.28, Math.min(2.6, 17.5 / cw)),
    depth: cz / cw,
    cw,
    visible: ndcX >= -1.25 && ndcX <= 1.25 && ndcY >= -1.25 && ndcY <= 1.25,
  };
}

export function unprojectFloor3D(sx, sy, cam, planeY = 0) {
  if (!cam?.invVp) return { gx: 8, gy: 6 };
  const nx = (sx / Math.max(1, cam.width)) * 2 - 1;
  const ny = 1 - (sy / Math.max(1, cam.height)) * 2;
  const mul = (x, y, z) => {
    const m = cam.invVp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    return [
      (m[0] * x + m[4] * y + m[8]  * z + m[12]) / w,
      (m[1] * x + m[5] * y + m[9]  * z + m[13]) / w,
      (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
    ];
  };
  const nearPt = mul(nx, ny, -1);
  const farPt = mul(nx, ny, 1);
  const dy = farPt[1] - nearPt[1];
  if (Math.abs(dy) < 1e-6) return { gx: 8, gy: 6 };
  const t = (planeY - nearPt[1]) / dy;
  const wx = nearPt[0] + (farPt[0] - nearPt[0]) * t;
  const wz = nearPt[2] + (farPt[2] - nearPt[2]) * t;
  return { gx: wx + 8, gy: wz + 6 };
}

// =================== GENERATOR MESH GEOMETRI 3D ===================

// Ronde 3D-4: kemas posisi+normal — dulu return identik di 3 generator mesh.
function packGeo(pos, norm) {
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), count: pos.length / 3 };
}

function createUnitBoxMesh() {
  const pos = [];
  const norm = [];
  const pushFace = (a, b, c, d, n) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) norm.push(...n);
  };
  // +Y (top), -Y (bot), +Z (front), -Z (back), +X (right), -X (left)
  pushFace([-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [0, 1, 0]);
  pushFace([-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [0, -1, 0]);
  pushFace([-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], [0, 0, 1]);
  pushFace([0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0, 0, -1]);
  pushFace([0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [1, 0, 0]);
  pushFace([-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-1, 0, 0]);
  return packGeo(pos, norm);
}

function createUnitCylinderMesh(segments = 20) {
  const pos = [];
  const norm = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const r = 0.5;
    // Side quad
    pos.push(c0 * r, -0.5, s0 * r, c1 * r, -0.5, s1 * r, c1 * r, 0.5, s1 * r);
    norm.push(c0, 0, s0, c1, 0, s1, c1, 0, s1);
    pos.push(c0 * r, -0.5, s0 * r, c1 * r, 0.5, s1 * r, c0 * r, 0.5, s0 * r);
    norm.push(c0, 0, s0, c1, 0, s1, c0, 0, s0);
    // Top cap
    pos.push(0, 0.5, 0, c1 * r, 0.5, s1 * r, c0 * r, 0.5, s0 * r);
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    // Bottom cap
    pos.push(0, -0.5, 0, c0 * r, -0.5, s0 * r, c1 * r, -0.5, s1 * r);
    norm.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
  }
  return packGeo(pos, norm);
}

function createUnitSphereMesh(lat = 10, lon = 14) {
  const pos = [];
  const norm = [];
  const pt = (i, j) => {
    const th = (i / lat) * Math.PI;
    const ph = (j / lon) * Math.PI * 2;
    const st = Math.sin(th), ct = Math.cos(th);
    const x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
    return [x, y, z];
  };
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      const r = 0.5;
      pos.push(a[0]*r, a[1]*r, a[2]*r, b[0]*r, b[1]*r, b[2]*r, c[0]*r, c[1]*r, c[2]*r);
      norm.push(...a, ...b, ...c);
      pos.push(a[0]*r, a[1]*r, a[2]*r, c[0]*r, c[1]*r, c[2]*r, d[0]*r, d[1]*r, d[2]*r);
      norm.push(...a, ...c, ...d);
    }
  }
  return packGeo(pos, norm);
}

// =================== SHADER PBR-STYLE BLINN-PHONG & TEKSTUR PROSEDURAL ===================

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNorm;
uniform mat4 uVP;
uniform mat4 uModel;
varying vec3 vWorldPos;
varying vec3 vNorm;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * aNorm);
  gl_Position = uVP * wp;
}
`;

// Ronde 3D-2 (fog): uFogCol = warna kabut = latar ruangan sesudah tone-mapping
// (dihitung di renderScene dengan rumus yang sama); kabut mulai 16 unit dari
// kamera, maks 50% di 40 unit — dinding terjauh (~24) tetap jelas, skyline
// jauh yang berkabut. JANGAN taruh komentar // di dalam string shader:
// minifier tidak men-strip isi template literal (ikut terkirim).
const FRAG_SRC = `
precision mediump float;
varying vec3 vWorldPos;
varying vec3 vNorm;

uniform vec4 uColor;
uniform vec3 uEmissive;
uniform float uSpecPow;
uniform float uSpecStr;
uniform float uPattern; // 0=solid, 1=marble, 2=parquet, 3=terracotta-rug, 4=glass
uniform vec3 uEyePos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uLamp1Pos;
uniform vec3 uLamp1Col;
uniform vec3 uLamp2Pos;
uniform vec3 uLamp2Col;
uniform vec3 uLamp3Pos;
uniform vec3 uLamp3Col;
uniform vec3 uFogCol;

vec3 pointLight(vec3 lPos, vec3 lCol, vec3 N, vec3 V, float specPow, float specStr) {
  vec3 L = lPos - vWorldPos;
  float dist = length(L);
  vec3 dir = L / max(dist, 0.001);
  float att = 1.0 / (1.0 + 0.14 * dist + 0.045 * dist * dist);
  float ndl = max(dot(N, dir), 0.0);
  vec3 H = normalize(dir + V);
  float sp = pow(max(dot(N, H), 0.0), specPow) * specStr;
  return lCol * (ndl * 0.95 + sp) * att;
}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uEyePos - vWorldPos);
  vec3 base = uColor.rgb;
  float alpha = uColor.a;

  // Tekstur arsitektural prosedural langsung di GPU (tanpa unduh gambar eksternal — 100% CSP-safe!)
  if (uPattern > 0.5 && uPattern < 1.5) {
    // Marmer Calacatta Gold Italia dengan urat emas halus & nat ubin besar
    float gx = abs(fract(vWorldPos.x * 0.5) - 0.5);
    float gz = abs(fract(vWorldPos.z * 0.5) - 0.5);
    float grout = smoothstep(0.47, 0.495, max(gx, gz));
    float vein = sin(vWorldPos.x * 1.45 + vWorldPos.z * 1.15 + sin(vWorldPos.x * 0.9 - vWorldPos.z * 1.3) * 1.4);
    float goldVein = smoothstep(0.84, 0.98, abs(vein));
    base = mix(base, base * 0.88 + vec3(0.14, 0.10, 0.03), goldVein * 0.42);
    base = mix(base, base * 0.86, grout * 0.45);
  } else if (uPattern > 1.5 && uPattern < 2.5) {
    // Parket Kayu Oak Hangat berpola papan
    float plankZ = fract(vWorldPos.z * 1.5);
    float rowIdx = floor(vWorldPos.z * 1.5);
    float plankX = fract(vWorldPos.x * 0.42 + rowIdx * 0.37);
    float seam = max(smoothstep(0.92, 0.99, plankZ), smoothstep(0.96, 0.995, plankX));
    float grain = sin(vWorldPos.x * 6.0 + rowIdx * 2.1) * 0.032;
    base = base * (1.0 + grain) * (1.0 - seam * 0.14);
  } else if (uPattern > 2.5 && uPattern < 3.5) {
    // Tekstur tenun halus karpet lounge
    float weave = sin(vWorldPos.x * 18.0) * sin(vWorldPos.z * 18.0) * 0.03;
    base = base * (1.0 + weave);
  } else if (uPattern > 3.5) {
    // Kilau Fresnel kaca tempered arsitektural
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    float band = smoothstep(0.35, 0.48, fract((vWorldPos.x + vWorldPos.y + vWorldPos.z) * 0.25));
    base = mix(base, vec3(0.88, 0.97, 0.96), fres * 0.55 + band * 0.12);
    alpha = clamp(alpha + fres * 0.28, 0.14, 0.72);
  }

  // Pencahayaan Hemispheric Ambient + Ambient Occlusion halus di kaki dinding & dasar lantai
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(uAmbGround, uAmbSky, hemi);
  float wallEdge = min(min(vWorldPos.x + 8.0, vWorldPos.z + 6.0), 2.5);
  float ao = mix(0.82, 1.0, smoothstep(0.0, 1.1, wallEdge));
  if (vWorldPos.y > 0.05) ao = mix(ao, 1.0, 0.65);

  // Matahari / Bulan + Specular Blinn-Phong
  vec3 Lsun = normalize(uSunDir);
  float ndl = max(dot(N, Lsun), 0.0);
  vec3 Hsun = normalize(Lsun + V);
  float specSun = pow(max(dot(N, Hsun), 0.0), uSpecPow) * uSpecStr;

  vec3 light = amb * ao + uSunColor * (ndl * 0.78 + specSun);
  light += pointLight(uLamp1Pos, uLamp1Col, N, V, uSpecPow, uSpecStr);
  light += pointLight(uLamp2Pos, uLamp2Col, N, V, uSpecPow, uSpecStr);
  light += pointLight(uLamp3Pos, uLamp3Col, N, V, uSpecPow, uSpecStr);

  vec3 finalCol = base * light + uEmissive;
  // Tone-mapping lembut agar warna kaya & tidak pecah
  finalCol = finalCol / (finalCol + vec3(0.82)) * 1.48;
  finalCol = mix(finalCol, uFogCol, clamp((distance(uEyePos, vWorldPos) - 16.0) / 24.0, 0.0, 0.5));
  gl_FragColor = vec4(finalCol, alpha);
}
`;

// =================== RENDERER WEBGL PENTHOUSE 3D ===================

export class WebGLOfficeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.program = null;
    this.meshes = {};
    this.ready = false;
    this.init();
  }

  init() {
    if (!this.canvas || typeof this.canvas.getContext !== 'function') return;
    // Hotfix karakter-HP 7: 'default', bukan 'high-performance' — vektor gagal
    // yang dikenal di Chrome Android (satu GPU; 5 tab + memori mepet →
    // getContext bisa mengembalikan null tanpa pesan).
    const gl = this.canvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'default',
    }) || this.canvas.getContext('experimental-webgl', { antialias: true, alpha: false, depth: true });
    if (!gl) return;
    this.gl = gl;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    this.program = prog;

    // Lokasi shader dikumpulkan lewat loop: nama berawalan 'a' = atribut,
    // sisanya uniform (semua uniform berawalan 'u') — satu baris per nama,
    // bukan satu get*Location per baris.
    this.loc = {};
    for (const n of ['aPos', 'aNorm', 'uVP', 'uModel', 'uColor', 'uEmissive', 'uSpecPow', 'uSpecStr', 'uPattern', 'uEyePos', 'uSunDir', 'uSunColor', 'uAmbSky', 'uAmbGround', 'uLamp1Pos', 'uLamp1Col', 'uLamp2Pos', 'uLamp2Col', 'uLamp3Pos', 'uLamp3Col', 'uFogCol']) this.loc[n] = gl[n[0] === 'a' ? 'getAttribLocation' : 'getUniformLocation'](prog, n);

    const upload = data => {
      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
      return { posBuf, normBuf, count: data.count };
    };
    this.meshes = {
      box: upload(createUnitBoxMesh()),
      cyl: upload(createUnitCylinderMesh(22)),
      sphere: upload(createUnitSphereMesh(10, 14)),
    };
    this._boundMesh = null;
    this.ready = true;
  }

  resize(width, height, dpr) {
    if (!this.ready || !this.canvas) return;
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.gl.viewport(0, 0, pw, ph);
  }

  bindMesh(name) {
    if (this._boundMesh === name) return;
    const gl = this.gl, l = this.loc;
    const m = this.meshes[name];
    gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf);
    gl.enableVertexAttribArray(l.aPos);
    gl.vertexAttribPointer(l.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.normBuf);
    gl.enableVertexAttribArray(l.aNorm);
    gl.vertexAttribPointer(l.aNorm, 3, gl.FLOAT, false, 0, 0);
    this._boundMesh = name;
  }

  drawPrim(meshName, gx, gy, gz, sx, sy, sz, color, {
    rx = 0, ry = 0, rz = 0, alpha = 1, emissive = null, specPow = 24, specStr = 0.22, pattern = 0,
  } = {}) {
    const gl = this.gl, l = this.loc;
    this.bindMesh(meshName);
    const [wx, wy, wz] = gridToWorld3D(gx, gy, gz);
    const model = mat4TRS(wx, wy, wz, rx, ry, rz, sx, sy, sz);
    const rgb = hexToRgb(color);
    const em = emissive ? hexToRgb(emissive) : [0, 0, 0];
    gl.uniformMatrix4fv(l.uModel, false, model);
    gl.uniform4f(l.uColor, rgb[0], rgb[1], rgb[2], alpha);
    gl.uniform3f(l.uEmissive, em[0], em[1], em[2]);
    gl.uniform1f(l.uSpecPow, specPow);
    gl.uniform1f(l.uSpecStr, specStr);
    gl.uniform1f(l.uPattern, pattern);
    gl.drawArrays(gl.TRIANGLES, 0, this.meshes[meshName].count);
  }

  // Helper kotak dengan koordinat sudut minimum (gx, gy, gz) dan dimensi dunia (w, d, h)
  drawBoxMin(gx, gy, gz, w, d, h, color, opts = {}) {
    this.drawPrim('box', gx + w * 0.5, gy + d * 0.5, gz + h * 0.5, w, h, d, color, opts);
  }

  renderScene({ sim, cam, amb, dark, t, hideRoof, lowFx, deskSlots, meetingTable, meetingSeats, meetingOwnerSeat, directorHome }) {
    if (!this.ready) return;
    // Ronde 3D-4: presenter sim (dipakai cincin amber di drawHumanoid3D).
    this._presId = sim.presenterId || '';
    const gl = this.gl, l = this.loc;
    this._boundMesh = null;

    const bgRgb = hexToRgb(dark ? '#081512' : (amb.key === 'sunset' ? '#d8c2b0' : amb.key === 'night' ? '#101d28' : '#c6ddd5'));
    // Ronde 3D-2: warna kabut = latar ruangan SESUDAH tone-mapping shader
    // (rumus yang sama dengan FRAG_SRC) supaya dinding terjauh menyatu
    // mulus dengan clear color, bukan satu tingkat lebih gelap/terang.
    const fogCol = bgRgb.map(v => v / (v + 0.82) * 1.48);
    gl.clearColor(bgRgb[0], bgRgb[1], bgRgb[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);

    gl.uniformMatrix4fv(l.uVP, false, cam.vp);
    gl.uniform3f(l.uEyePos, cam.eye[0], cam.eye[1], cam.eye[2]);
    gl.uniform3f(l.uFogCol, fogCol[0], fogCol[1], fogCol[2]);

    // Konfigurasi pencahayaan sesuai waktu & tema
    const isNight = dark || amb.key === 'night';
    const isSunset = !dark && amb.key === 'sunset';
    const sunDir = isSunset ? [0.68, 0.58, -0.45] : [0.46, 0.86, 0.36];
    const sunCol = isNight ? [0.34, 0.48, 0.62] : (isSunset ? [1.05, 0.74, 0.48] : [0.98, 0.96, 0.90]);
    const ambSky = isNight ? [0.20, 0.30, 0.32] : (isSunset ? [0.58, 0.46, 0.40] : [0.58, 0.65, 0.66]);
    const ambGnd = isNight ? [0.12, 0.17, 0.16] : [0.34, 0.32, 0.28];
    const lampBoost = isNight ? 1.35 : (isSunset ? 0.85 : 0.42);

    gl.uniform3f(l.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(l.uSunColor, sunCol[0], sunCol[1], sunCol[2]);
    gl.uniform3f(l.uAmbSky, ambSky[0], ambSky[1], ambSky[2]);
    gl.uniform3f(l.uAmbGround, ambGnd[0], ambGnd[1], ambGnd[2]);

    // 3 Lampu Titik Interior Mewah (Direktur, Chandelier Rapat, Lounge & Rak Server AI)
    const l1 = gridToWorld3D(directorHome.deskX - 0.85, directorHome.deskY, 1.35);
    const l2 = gridToWorld3D(meetingTable.cx, meetingTable.cy, 2.15);
    const l3 = gridToWorld3D(13.6, 8.2, 2.25);
    gl.uniform3f(l.uLamp1Pos, l1[0], l1[1], l1[2]);
    gl.uniform3f(l.uLamp1Col, 1.0 * lampBoost, 0.82 * lampBoost, 0.46 * lampBoost);
    gl.uniform3f(l.uLamp2Pos, l2[0], l2[1], l2[2]);
    if (sim.activeMeeting) {
      gl.uniform3f(l.uLamp2Col, 0.42 * (lampBoost + 0.5), 1.0 * (lampBoost + 0.5), 0.78 * (lampBoost + 0.5));
    } else {
      gl.uniform3f(l.uLamp2Col, 1.0 * lampBoost, 0.90 * lampBoost, 0.68 * lampBoost);
    }
    gl.uniform3f(l.uLamp3Pos, l3[0], l3[1], l3[2]);
    gl.uniform3f(l.uLamp3Col, 1.0 * lampBoost, 0.72 * lampBoost, 0.44 * lampBoost);

    const glassQueue = [];
    const queueGlass = fn => glassQueue.push(fn);

    // ===== 1. TERAS PENTHOUSE, FONDASI BERLAPIS & LANTAI 4 ZONA =====
    this.drawBoxMin(-0.34, -0.34, -0.56, 16.68, 12.68, 0.20, dark ? '#0b1412' : '#4f3b26', { specPow: 32, specStr: 0.25 });
    this.drawBoxMin(-0.22, -0.22, -0.36, 16.44, 12.44, 0.36, dark ? '#1b2c27' : '#e6dac6', { specPow: 28, specStr: 0.28 });
    // Lis Emas Brushed sekeliling teras penthouse
    this.drawBoxMin(-0.24, -0.24, -0.04, 16.48, 0.06, 0.07, '#d4af37', { specPow: 64, specStr: 0.75 });
    this.drawBoxMin(-0.24, 12.18, -0.04, 16.48, 0.06, 0.07, '#d4af37', { specPow: 64, specStr: 0.75 });
    this.drawBoxMin(-0.24, -0.24, -0.04, 0.06, 12.48, 0.07, '#d4af37', { specPow: 64, specStr: 0.75 });
    this.drawBoxMin(16.18, -0.24, -0.04, 0.06, 12.48, 0.07, '#d4af37', { specPow: 64, specStr: 0.75 });

    // Zona 1: Ruang Direktur — Marmer Calacatta Gold + Karpet Sutra Zamrud Berbingkai Emas
    this.drawBoxMin(0, 0, -0.02, 5.75, 4.78, 0.04, dark ? '#24302b' : '#f7f2e8', { pattern: 1, specPow: 58, specStr: 0.55 });
    this.drawBoxMin(0.70, 0.76, 0.022, 4.18, 3.22, 0.015, '#c99f35', { specPow: 44, specStr: 0.55 });
    this.drawBoxMin(0.82, 0.88, 0.028, 3.94, 2.98, 0.016, dark ? '#164f3c' : '#1b644c', { pattern: 3, specPow: 8, specStr: 0.05 });

    // Zona 2: Ruang Rapat Kaca — Marmer Alabaster Putih Berurat Emas + Medali Kuningan
    this.drawBoxMin(6.50, 0, -0.02, 9.50, 4.78, 0.04, dark ? '#1b3134' : '#f4faf7', { pattern: 1, specPow: 64, specStr: 0.62 });
    this.drawPrim('cyl', meetingTable.cx, meetingTable.cy, 0.026, 4.5, 0.012, 2.6, '#d4af37', { ry: 0.32, specPow: 58, specStr: 0.68 });
    this.drawPrim('cyl', meetingTable.cx, meetingTable.cy, 0.030, 4.25, 0.012, 2.35, dark ? '#1b3939' : '#e6f5ef', { ry: 0.32, pattern: 1, specPow: 48, specStr: 0.45 });
    // Ronde 3D-4: podium presenter — koordinat = MEETING_PODIUM office-iso.js
    // (14.55, 1.05); pedestal di selatan titik berdiri, sama seperti 2D.
    this.drawBoxMin(14.35, 1.30, 0, 0.4, 0.3, 0.9, dark ? '#5c422a' : '#855e38');
    this.drawBoxMin(14.29, 1.24, 0.9, 0.52, 0.42, 0.06, dark ? '#6b4e33' : '#9c6e42');

    // Koridor Utama Tengah (Marmer Terang Penghubung)
    this.drawBoxMin(5.75, 0, -0.02, 0.75, 4.78, 0.04, dark ? '#20312d' : '#eee8dc', { pattern: 1, specPow: 42, specStr: 0.35 });
    this.drawBoxMin(0, 4.78, -0.02, 16.0, 0.85, 0.04, dark ? '#233833' : '#f2ede3', { pattern: 1, specPow: 46, specStr: 0.4 });

    // Zona 3: Area Bilik Tim — Parket Kayu Oak Hangat
    this.drawBoxMin(0, 5.63, -0.02, 11.05, 6.37, 0.04, dark ? '#2a372f' : '#e4ccaa', { pattern: 2, specPow: 32, specStr: 0.28 });

    // Zona 4: Luxury Lounge & Bar Espresso — Parket Walnut Hangat + Karpet Tenun Terakota
    this.drawBoxMin(11.05, 5.63, -0.02, 4.95, 6.37, 0.04, dark ? '#2c241f' : '#e8d0b5', { pattern: 2, specPow: 28, specStr: 0.22 });
    this.drawBoxMin(11.42, 7.15, 0.022, 3.85, 4.10, 0.016, dark ? '#5a3322' : '#c97848', { pattern: 3, specPow: 8, specStr: 0.06 });

    // ===== 2. DINDING ARSITEKTURAL, JENDELA PANORAMA, & SKYLINE METROPOLIS 3D =====
    if (!hideRoof) {
    const wallH = 2.48;
    const wallMain = dark ? '#1a2c27' : '#f7f3ea';
    const wallTrim = dark ? '#5e452b' : '#8f643a';

    // Dinding kiri utuh dengan baseboard walnut
    this.drawBoxMin(-0.22, -0.22, 0, 0.22, 12.22, wallH, wallMain, { specPow: 12, specStr: 0.10 });
    this.drawBoxMin(-0.01, 0, 0, 0.05, 12.0, 0.14, wallTrim);

    // Dinding belakang terbagi pilar agar jendela panorama tembus langsung ke Skyline 3D di luar!
    this.drawBoxMin(0, -0.22, 0, 1.05, 0.22, wallH, wallMain);
    this.drawBoxMin(4.55, -0.22, 0, 2.50, 0.22, wallH, wallMain);
    this.drawBoxMin(9.65, -0.22, 0, 6.35, 0.22, wallH, wallMain);
    // Ambang bawah & atas jendela panorama
    for (const [wx0, wx1] of [[1.05, 4.55], [7.05, 9.65]]) {
      this.drawBoxMin(wx0, -0.22, 0, wx1 - wx0, 0.22, 0.56, wallMain);
      this.drawBoxMin(wx0, -0.22, 2.08, wx1 - wx0, 0.22, wallH - 2.08, wallMain);
      // Kusen perunggu jendela
      for (const f of [0, 0.33, 0.67, 1]) {
        this.drawBoxMin(wx0 + (wx1 - wx0) * f - 0.03, -0.14, 0.56, 0.06, 0.10, 1.52, '#5c4b3a', { specPow: 42, specStr: 0.4 });
      }
      queueGlass(() => {
        this.drawBoxMin(wx0, -0.10, 0.56, wx1 - wx0, 0.03, 1.52, isNight ? '#1e425e' : '#bfe8fa', { alpha: 0.22, pattern: 4, specPow: 80, specStr: 0.7 });
      });
    }

    // Lis mahkota puncak dinding & balok kayu kantilever 3D
    this.drawBoxMin(-0.26, -0.26, wallH, 16.28, 0.32, 0.12, wallTrim, { specPow: 24, specStr: 0.25 });
    this.drawBoxMin(-0.26, 0.06, wallH, 0.32, 11.96, 0.12, wallTrim, { specPow: 24, specStr: 0.25 });
    for (const bx of [2.5, 5.75, 9.8, 13.5]) {
      this.drawBoxMin(bx, 0, wallH - 0.08, 0.20, 1.45, 0.14, wallTrim);
    }
    // Pita lampu LED arsitektural di puncak dinding belakang
    this.drawBoxMin(0.15, 0.02, wallH - 0.06, 15.7, 0.04, 0.04, '#fff8dc', {
      emissive: sim.activeMeeting ? '#4ade80' : (isNight ? '#fcd34d' : '#fff3c4'),
    });

    // Kisi-kisi kayu akustik walnut 3D di Ruang Direktur & Ruang Rapat
    for (let sx = 0.24; sx <= 0.88; sx += 0.15) {
      this.drawBoxMin(sx, 0, 0.14, 0.07, 0.06, 2.02, dark ? '#583d25' : '#9c6e42');
    }
    for (let sx = 9.75; sx <= 10.22; sx += 0.15) {
      this.drawBoxMin(sx, 0, 0.14, 0.07, 0.06, 2.02, dark ? '#583d25' : '#9c6e42');
    }

    // Emblem Dinding Emas Backlit 3D "RUANG MUSE" di fasad tengah
    this.drawBoxMin(4.85, 0, 1.16, 1.90, 0.07, 0.72, '#132822', { specPow: 40, specStr: 0.3 });
    this.drawBoxMin(4.82, 0.01, 1.13, 1.96, 0.04, 0.04, '#e5bd5b', { emissive: '#6e5214', specPow: 64, specStr: 0.8 });
    this.drawBoxMin(4.82, 0.01, 1.87, 1.96, 0.04, 0.04, '#e5bd5b', { emissive: '#6e5214', specPow: 64, specStr: 0.8 });
    this.drawPrim('cyl', 5.80, 0.08, 1.52, 0.36, 0.04, 0.36, '#f5d061', { rx: Math.PI * 0.5, emissive: '#785a14', specPow: 64, specStr: 0.85 });

    // Papan Strategi Kaca + Sticky Notes Warna di Dinding Kiri Ruang Direktur
    this.drawBoxMin(0.02, 0.95, 0.78, 0.05, 2.45, 1.15, dark ? '#1f3630' : '#ffffff', { specPow: 50, specStr: 0.45 });
    for (const [sy, col] of [[1.25, '#fbbf24'], [1.75, '#34d399'], [2.25, '#fb7185'], [2.75, '#60a5fa']]) {
      this.drawBoxMin(0.07, sy, 1.25, 0.02, 0.34, 0.34, col, { emissive: dark ? col : null });
    }
    // Lukisan Galeri Modern di Dinding Kiri Bilik Tim (geser agar Ruang Rak Server AI tampil lega & megah!)
    this.drawBoxMin(0.02, 5.72, 1.02, 0.05, 1.15, 0.80, dark ? '#243832' : '#fcf8f0');
    this.drawBoxMin(0.06, 5.86, 1.16, 0.03, 0.88, 0.52, '#1b7a5a');
    } // Guard atap hanya §2; §2B+ selalu tampil.

    // ===== 2B. RAK SERVER AI ISTIMEWA (CORE CLUSTER 3×42U OBSIDIAN-GOLD + KACA TEMPERED + LED DINAMIS) =====
    // Hotfix karakter-HP (akar GL): deklarasi ini sempat tergabung dengan baris
    // komentar di atas sejak Tahap 2 (S-T1-1) sehingga ter-komen dan tiap
    // renderScene() melempar ReferenceError di sini — ruangan §1–§2 tergambar,
    // semua sesudah §2B (rak, meja, karakter §9, label) hilang + loop mati.
    const anyWorking = [...sim.actors.values()].some(a => !a.isOwner && (a.working || a.speaking));
    const pulseRate = anyWorking ? 8.5 : 3.0;
    // Pelat lantai anti-statis hitam-safir + lis LED perimeter cyan-zamrud
    this.drawBoxMin(0.08, 7.12, 0.02, 0.94, 2.34, 0.05, '#0c1720', { specPow: 64, specStr: 0.65 });
    this.drawBoxMin(0.98, 7.12, 0.04, 0.04, 2.34, 0.035, '#38bdf8', { emissive: anyWorking ? '#34d399' : '#0284c7' });
    this.drawBoxMin(0.08, 7.12, 0.04, 0.94, 0.04, 0.035, '#38bdf8', { emissive: anyWorking ? '#34d399' : '#0284c7' });
    this.drawBoxMin(0.08, 9.42, 0.04, 0.94, 0.04, 0.035, '#38bdf8', { emissive: anyWorking ? '#34d399' : '#0284c7' });

    // 3 Kabinet Rak Server 42U Matte-Obsidian berbingkai Emas-Titanium
    for (let ri = 0; ri < 3; ri++) {
      const ry0 = 7.24 + ri * 0.72;
      // Rangka kabinet utama & mahkota ventilasi
      this.drawBoxMin(0.14, ry0, 0.07, 0.68, 0.62, 2.02, '#101922', { specPow: 52, specStr: 0.48 });
      this.drawBoxMin(0.12, ry0 - 0.01, 2.09, 0.72, 0.64, 0.07, '#1b2b38', { specPow: 60, specStr: 0.55 });
      // Pilar aksen emas-titanium vertikal
      this.drawBoxMin(0.79, ry0, 0.08, 0.04, 0.04, 2.00, '#d4af37', { specPow: 72, specStr: 0.85 });
      this.drawBoxMin(0.79, ry0 + 0.58, 0.08, 0.04, 0.04, 2.00, '#d4af37', { specPow: 72, specStr: 0.85 });

      // 6 Blade Server GPU/AI per rak dengan bilah aluminium & deretan LED status berkedip realistis!
      for (let bi = 0; bi < 6; bi++) {
        const bz = 0.24 + bi * 0.30;
        this.drawBoxMin(0.20, ry0 + 0.06, bz, 0.60, 0.50, 0.20, '#1a2733', { specPow: 44, specStr: 0.4 });
        // Kisi ventilasi bezel depan
        this.drawBoxMin(0.80, ry0 + 0.09, bz + 0.04, 0.02, 0.30, 0.12, '#0d151c');
        // LED status aktif (hijau zamrud / biru cyan / amber data burst)
        const blinkA = Math.sin(t * pulseRate + ri * 2.1 + bi * 1.45) > -0.25;
        const blinkB = Math.sin(t * (pulseRate * 1.35) + ri * 3.4 + bi * 2.7) > 0.15;
        const led1Col = bi === 5 ? '#f59e0b' : (ri === 1 ? '#38bdf8' : '#34d399');
        const led2Col = blinkB ? '#60a5fa' : '#0f766e';
        this.drawBoxMin(0.81, ry0 + 0.43, bz + 0.08, 0.025, 0.055, 0.045, led1Col, { emissive: blinkA ? led1Col : '#0b2e26' });
        this.drawBoxMin(0.81, ry0 + 0.51, bz + 0.08, 0.025, 0.045, 0.045, led2Col, { emissive: blinkB ? led2Col : '#0a1f2e' });
      }
      // Pipa saluran serat optik bercahaya ke langit-langit
      this.drawPrim('cyl', 0.46, ry0 + 0.31, 2.34, 0.07, 0.40, 0.07, '#38bdf8', { emissive: anyWorking ? '#0ea5e9' : '#0369a1' });
      // Pintu kaca tempered depan tiap rak (pass transparan)
      queueGlass(() => {
        this.drawBoxMin(0.83, ry0 + 0.02, 0.10, 0.025, 0.58, 1.96, '#7dd3fc', { alpha: 0.24, pattern: 4, specPow: 92, specStr: 0.8 });
      });
    }
    // Panel Holografik Telemetri Server Melayang di samping rak
    const srvHoloZ = 1.56 + Math.sin(t * 2.3) * 0.03;
    queueGlass(() => {
      this.drawBoxMin(0.92, 7.82, srvHoloZ, 0.025, 0.92, 0.44, '#38bdf8', { alpha: 0.30, emissive: anyWorking ? '#2dd4bf' : '#0ea5e9', pattern: 4 });
    });

    // Layar Konferensi 85" Bercahaya di Ruang Rapat
    this.drawBoxMin(10.42, 0.01, 0.66, 4.45, 0.07, 1.38, '#101d1a', { specPow: 48, specStr: 0.5 });
    this.drawBoxMin(10.52, 0.08, 0.74, 4.25, 0.02, 1.22, sim.activeMeeting ? '#0f4736' : '#172b26', {
      emissive: sim.activeMeeting ? '#157054' : '#122822',
      specPow: 64,
      specStr: 0.5,
    });
    // Grafik bar live di layar rapat 85"
    for (let bi = 0; bi < 6; bi++) {
      const bh = 0.22 + ((Math.sin(t * 2.2 + bi * 1.1) + 1) * 0.24);
      const bCol = bi % 2 === 0 ? '#34d399' : '#fbbf24';
      this.drawBoxMin(10.95 + bi * 0.58, 0.10, 0.84, 0.34, 0.02, bh, bCol, { emissive: bCol });
    }

    // Menara 3D Skyline Metropolis di Luar Jendela Belakang!
    // Tahap 5.2 (jarak pandang): kualitas Rendah menyembunyikan pemandangan jauh.
    const skyline = lowFx ? [] : [
      [1.3, -3.4, 1.1, 1.1, 3.6], [2.8, -4.5, 1.3, 1.2, 5.2], [4.3, -3.8, 1.0, 1.0, 4.1],
      [6.9, -4.2, 1.4, 1.2, 4.8], [8.5, -3.5, 1.1, 1.0, 3.8], [10.4, -5.0, 1.6, 1.3, 5.8],
    ];
    for (let i = 0; i < skyline.length; i++) {
      const [sx, sy, sw, sd, sh] = skyline[i];
      this.drawBoxMin(sx, sy, -1.6, sw, sd, sh, isNight ? '#102032' : (isSunset ? '#6b6d85' : '#7ea2b8'), { specPow: 32, specStr: 0.3 });
      if (isNight || isSunset) {
        for (let wz = 0.2; wz < sh - 1.8; wz += 0.42) {
          this.drawBoxMin(sx + 0.16, sy + sd, wz, sw - 0.32, 0.04, 0.14, '#fde68a', { emissive: '#b48a2c' });
        }
      }
    }
    // Awan 3D melayang lembut di luar jendela (Tahap 5.2: mati di kualitas Rendah)
    const cloudShift = ((t * 0.25) % 14);
    for (const [cx0, cy0, cz0] of (lowFx ? [] : [[1.5, -2.5, 2.3], [7.8, -2.8, 2.55]])) {
      const cx = ((cx0 + cloudShift) % 13) + 0.5;
      this.drawPrim('sphere', cx, cy0, cz0, 1.25, 0.38, 0.55, isNight ? '#2c4257' : '#ffffff', { specStr: 0.05 });
      this.drawPrim('sphere', cx + 0.48, cy0, cz0 + 0.08, 0.85, 0.30, 0.45, isNight ? '#2c4257' : '#ffffff', { specStr: 0.05 });
    }

    // ===== 3. PARTISI KACA TEMPERED 3D (DENGAN REL PERUNGGU) =====
    const addGlassWall = (gx, gy, w, d, h) => {
      this.drawBoxMin(gx, gy, 0, w, d, 0.11, '#4b5752', { specPow: 44, specStr: 0.45 });
      this.drawBoxMin(gx, gy, h - 0.06, w, d, 0.06, '#c29e47', { specPow: 64, specStr: 0.72 });
      queueGlass(() => {
        this.drawBoxMin(gx, gy, 0.11, w, d, h - 0.17, dark ? '#4db89c' : '#a8dcd0', { alpha: 0.26, pattern: 4, specPow: 90, specStr: 0.75 });
      });
    };
    addGlassWall(5.62, 0.12, 0.12, 4.62, 1.78);
    addGlassWall(0.12, 4.70, 2.28, 0.12, 1.66);
    addGlassWall(4.02, 4.70, 1.72, 0.12, 1.66);
    addGlassWall(6.52, 0.12, 0.12, 4.62, 1.82);
    addGlassWall(6.52, 4.70, 2.90, 0.12, 1.68);
    addGlassWall(11.12, 4.70, 4.74, 0.12, 1.68);

    // ===== 4. CHANDELIER KRISTAL-KUNINGAN 3D =====
    // Atas Meja Rapat
    this.drawBoxMin(meetingTable.cx - 1.2, meetingTable.cy - 0.08, 2.18, 2.4, 0.16, 0.06, '#e2b949', {
      emissive: sim.activeMeeting ? '#34d399' : '#c99728',
      specPow: 64, specStr: 0.85,
    });
    // Cincin Chandelier Atrium Tengah
    this.drawPrim('cyl', 7.9, 6.2, 2.30, 1.45, 0.05, 1.45, '#e5bd5b', { emissive: '#785a14', specPow: 64, specStr: 0.85 });
    this.drawPrim('cyl', 7.9, 6.2, 2.24, 0.88, 0.04, 0.88, '#fff5cc', { emissive: '#c8a642', specPow: 64, specStr: 0.9 });

    // ===== 5. MEJA DIREKTUR & KURSI EKSEKUTIF =====
    const ddx = directorHome.deskX - 1.24, ddy = directorHome.deskY - 0.48;
    this.drawBoxMin(ddx + 0.08, ddy + 0.08, 0, 0.34, 0.82, 0.66, '#3a2718');
    this.drawBoxMin(ddx + 2.06, ddy + 0.08, 0, 0.34, 0.82, 0.66, '#3a2718');
    this.drawBoxMin(ddx, ddy, 0.66, 2.48, 0.96, 0.10, dark ? '#7a5233' : '#a87448', { specPow: 44, specStr: 0.45 });
    // Alas kulit zamrud
    this.drawBoxMin(ddx + 0.56, ddy + 0.24, 0.76, 1.24, 0.56, 0.015, '#12362a');
    // Dual Monitor Eksekutif + Hologram KPI Melayang
    this.drawBoxMin(ddx + 0.64, ddy + 0.16, 0.76, 1.12, 0.07, 0.48, '#1a2623', { specPow: 48, specStr: 0.5 });
    this.drawBoxMin(ddx + 0.69, ddy + 0.23, 0.81, 1.02, 0.02, 0.38, '#12382b', { emissive: '#196e52' });
    const holoZ = 1.46 + Math.sin(t * 2.1) * 0.03;
    queueGlass(() => {
      this.drawBoxMin(ddx + 0.76, ddy + 0.19, holoZ, 0.88, 0.02, 0.26, '#34d399', { alpha: 0.30, emissive: '#1e9e72', pattern: 4 });
    });
    // Lampu Banker Kuningan
    this.drawPrim('cyl', ddx + 0.26, ddy + 0.26, 0.92, 0.12, 0.32, 0.12, '#e2b949', { specPow: 64, specStr: 0.8 });
    this.drawBoxMin(ddx + 0.12, ddy + 0.18, 1.06, 0.28, 0.18, 0.11, '#fde047', { emissive: '#c2921e' });
    // Baki Inbox Tinjauan
    const stackH = sim.reviewCount ? 0.14 + Math.min(0.28, sim.reviewCount * 0.06) : 0.07;
    this.drawBoxMin(directorHome.inboxX - 0.24, directorHome.inboxY - 0.24, 0.76, 0.46, 0.38, stackH,
      sim.reviewCount ? '#fbbf24' : '#ddd5c8',
      { emissive: sim.reviewCount ? '#854d0e' : null });
    this.drawChair3D(directorHome.x, directorHome.y, '#0f766e', 0, true);

    // ===== 6. MEJA KONFERENSI OVAL 3D & 8 KURSI =====
    this.drawBoxMin(meetingTable.cx - 0.56, meetingTable.cy - 0.34, 0, 1.12, 0.68, 0.64, '#3b281a');
    this.drawPrim('cyl', meetingTable.cx, meetingTable.cy, 0.68, 3.32, 0.12, 1.78, dark ? '#825937' : '#b88656', { ry: 0.32, specPow: 46, specStr: 0.52 });
    this.drawPrim('cyl', meetingTable.cx, meetingTable.cy, 0.745, 1.56, 0.02, 0.76, dark ? '#266d57' : '#e0f5ed', { ry: 0.32, specPow: 64, specStr: 0.55 });
    for (const off of [-0.62, 0, 0.62]) {
      this.drawPrim('cyl', meetingTable.cx + off, meetingTable.cy - off * 0.28, 0.77, 0.14, 0.05, 0.14, '#1f2e2a', {
        emissive: sim.activeMeeting ? '#10b981' : null,
      });
    }
    if (sim.activeMeeting) {
      const pf = (t * 0.65) % 1;
      queueGlass(() => {
        this.drawPrim('cyl', meetingTable.cx, meetingTable.cy, 0.77, 0.8 + pf * 2.2, 0.015, 0.45 + pf * 1.2, '#34d399', {
          ry: 0.32, alpha: (1 - pf) * 0.45, emissive: '#10b981',
        });
      });
    }
    this.drawChair3D(meetingOwnerSeat.x, meetingOwnerSeat.y, '#0f766e', Math.PI, true);
    for (const s of meetingSeats) {
      const ang = Math.atan2(meetingTable.cx - s.x, meetingTable.cy - s.y);
      this.drawChair3D(s.x, s.y, '#3b574e', ang, false);
    }

    // ===== 7. 7 POD MEJA KERJA ULTRAWIDE & KURSI =====
    const membersList = [...sim.actors.values()].filter(a => !a.isOwner);
    deskSlots.forEach((slot, idx) => {
      const m = membersList.find(a => a.slotIndex === idx);
      const isWorking = Boolean(m && m.working && !m.inMeeting && m.posture === 'sit');
      const isSelected = Boolean(m && sim.selectedId === m.id);
      const scrCol = m?.palette?.screenCol || '#34d399';
      const dx = slot.deskX - 0.84, dy = slot.deskY - 0.38;

      // Kaki baja & daun meja
      this.drawBoxMin(dx + 0.06, dy + 0.08, 0, 0.09, 0.58, 0.62, dark ? '#22302c' : '#6c7c76');
      this.drawBoxMin(dx + 1.52, dy + 0.08, 0, 0.09, 0.58, 0.62, dark ? '#22302c' : '#6c7c76');
      this.drawBoxMin(dx, dy, 0.62, 1.68, 0.74, 0.09,
        isSelected ? (dark ? '#2b6150' : '#d2f2e4') : (dark ? '#30453f' : '#efe2ce'),
        { specPow: 34, specStr: 0.35 });
      // Partisi akustik sage
      this.drawBoxMin(dx + 0.05, dy + 0.02, 0.71, 1.58, 0.06, 0.28, dark ? '#284a40' : '#7ea296');
      // Desk mat & keyboard
      this.drawBoxMin(dx + 0.42, dy + 0.34, 0.71, 0.84, 0.34, 0.015, '#192622');
      this.drawBoxMin(dx + 0.58, dy + 0.44, 0.725, 0.52, 0.16, 0.025, '#3b4e48');
      // Monitor ultrawide bercahaya
      this.drawBoxMin(dx + 0.78, dy + 0.18, 0.71, 0.12, 0.06, 0.14, '#1b2623');
      this.drawBoxMin(dx + 0.42, dy + 0.14, 0.82, 0.84, 0.06, 0.40, '#182421', { specPow: 44, specStr: 0.4 });
      this.drawBoxMin(dx + 0.46, dy + 0.20, 0.86, 0.76, 0.02, 0.32, isWorking ? '#0e362a' : '#182b26', {
        emissive: isWorking ? scrCol : (dark ? '#0f2b22' : '#16352c'),
      });
      if (isWorking || isSelected) {
        const hf = Math.sin(t * 2.4 + slot.x) * 0.03;
        queueGlass(() => {
          this.drawBoxMin(dx + 0.52, dy + 0.18, 1.28 + hf, 0.64, 0.02, 0.20, scrCol, { alpha: 0.28, emissive: scrCol, pattern: 4 });
        });
      }
      // Cangkir meja & sukulen mini
      this.drawPrim('cyl', dx + 0.24, dy + 0.46, 0.76, 0.11, 0.11, 0.11, '#ffffff');
      this.drawPrim('cyl', dx + 1.44, dy + 0.28, 0.76, 0.13, 0.10, 0.13, '#c8774e');
      this.drawPrim('sphere', dx + 1.44, dy + 0.28, 0.86, 0.16, 0.14, 0.16, '#2da677');
      if (m?.hasReview) {
        this.drawBoxMin(dx + 1.28, dy + 0.44, 0.71, 0.28, 0.22, 0.11, '#fbbf24', { emissive: '#92400e' });
      }
      this.drawChair3D(slot.seatX, slot.seatY, m ? m.palette.shirtTop : '#556862', Math.PI, false);
    });

    // ===== 8. LUXURY LOUNGE: BAR ESPRESSO BERUAP, SOFA BELUDRU L, RAK BUKU SOP & DISPENSER =====
    // Meja Bar Marmer + Mesin Espresso Chrome
    this.drawBoxMin(13.05, 6.08, 0, 2.38, 0.88, 0.82, dark ? '#583d27' : '#8f6239');
    this.drawBoxMin(13.00, 6.04, 0.82, 2.48, 0.96, 0.08, '#f5efe6', { pattern: 1, specPow: 58, specStr: 0.6 });
    this.drawBoxMin(13.45, 6.24, 0.90, 0.78, 0.46, 0.52, '#d8e0e6', { specPow: 80, specStr: 0.82 });
    this.drawBoxMin(13.55, 6.70, 1.18, 0.58, 0.08, 0.14, '#243038');
    // Uap kopi 3D melayang dari mesin espresso!
    queueGlass(() => {
      for (let si = 0; si < 3; si++) {
        const sp = ((t * 0.55 + si * 0.33) % 1);
        this.drawPrim('sphere', 13.84 + Math.sin(t * 2 + si) * 0.06, 6.66, 1.05 + sp * 0.65, 0.12 + sp * 0.12, 0.10, 0.12 + sp * 0.12, '#ffffff', {
          alpha: (1 - sp) * 0.42,
        });
      }
    });
    // Dispenser air minum modern di samping bar
    this.drawBoxMin(12.28, 6.18, 0, 0.46, 0.46, 0.92, dark ? '#2a3c38' : '#e9f0ee', { specPow: 32, specStr: 0.3 });
    queueGlass(() => {
      this.drawPrim('cyl', 12.51, 6.41, 1.15, 0.32, 0.44, 0.32, '#7dd3fc', { alpha: 0.55, pattern: 4 });
    });

    // Sofa Beludru L-Shaped Mewah + Meja Kopi Marmer Bulat
    const sofaCol = dark ? '#1f5c4a' : '#246e58';
    const sofaCush = dark ? '#2a755f' : '#2f8268';
    this.drawBoxMin(11.50, 10.18, 0.12, 2.35, 0.84, 0.30, sofaCol, { pattern: 3 });
    this.drawBoxMin(11.50, 10.82, 0.42, 2.35, 0.22, 0.44, sofaCush, { pattern: 3 });
    this.drawBoxMin(11.46, 10.18, 0.20, 0.20, 0.86, 0.42, sofaCol);
    this.drawBoxMin(13.68, 10.18, 0.20, 0.20, 0.86, 0.42, sofaCol);
    // Bantal aksen emas & terakota di sofa
    this.drawBoxMin(11.78, 10.56, 0.42, 0.30, 0.16, 0.28, '#e8b64c', { rz: 0.14 });
    this.drawBoxMin(13.26, 10.56, 0.42, 0.30, 0.16, 0.28, '#d97042', { rz: -0.14 });
    // Meja kopi bulat marmer di depan sofa
    this.drawPrim('cyl', 12.68, 9.48, 0.22, 0.16, 0.42, 0.16, '#c29e47', { specPow: 64, specStr: 0.75 });
    this.drawPrim('cyl', 12.68, 9.48, 0.44, 0.95, 0.06, 0.72, '#f9f5ed', { pattern: 1, specPow: 64, specStr: 0.6 });

    // Rak Buku SOP & Otak Studio dengan deretan buku berwarna
    this.drawBoxMin(14.88, 8.05, 0, 0.62, 2.45, 1.88, dark ? '#4d3623' : '#7d5634');
    const bookCols = ['#22c55e', '#f59e0b', '#3b82f6', '#ec4899', '#a855f7', '#14b8a6'];
    for (let shelf = 0; shelf < 3; shelf++) {
      const sz = 0.28 + shelf * 0.54;
      this.drawBoxMin(14.84, 8.12, sz, 0.54, 2.30, 0.05, dark ? '#664930' : '#a07249');
      for (let bi = 0; bi < 7; bi++) {
        this.drawBoxMin(14.92, 8.24 + bi * 0.29, sz + 0.05, 0.28, 0.18, 0.34 + ((bi + shelf) % 2) * 0.06, bookCols[(bi + shelf * 2) % bookCols.length]);
      }
    }

    // 7 Pohon Botanikal 3D Berlapis
    for (const [px, py, sc] of [[0.65, 0.68, 1.12], [5.05, 0.65, 0.96], [7.02, 0.65, 1.02], [15.22, 0.65, 1.14], [0.65, 11.05, 1.08], [10.45, 11.05, 0.96], [15.2, 11.1, 1.08]]) {
      const sway = Math.sin(t * 1.4 + px) * 0.025;
      this.drawPrim('cyl', px, py, 0.24 * sc, 0.42 * sc, 0.46 * sc, 0.42 * sc, '#c97b52');
      this.drawPrim('cyl', px, py, 0.62 * sc, 0.08 * sc, 0.48 * sc, 0.08 * sc, '#6b472b');
      this.drawPrim('sphere', px + sway, py, 0.98 * sc, 0.58 * sc, 0.44 * sc, 0.58 * sc, '#1f7a53');
      this.drawPrim('sphere', px + sway * 1.3 + 0.14 * sc, py - 0.1 * sc, 1.18 * sc, 0.42 * sc, 0.36 * sc, 0.42 * sc, '#2ea472');
      this.drawPrim('sphere', px + sway * 1.2 - 0.12 * sc, py + 0.12 * sc, 1.12 * sc, 0.38 * sc, 0.32 * sc, 0.38 * sc, '#3ec488');
    }

    // ===== 9. KARAKTER MANUSIA 3D BERARTIKULASI PENUH =====
    // Hotfix karakter-HP 7: hormati actor.hidden seperti jalur 2D
    // (office-iso.js) — dulu GL menggambar aktor hidden, perilaku beda device.
    for (const actor of sim.actors.values()) {
      if (!actor.isOwner && actor.visible === false) continue;
      if (actor.hidden) continue;
      this.drawHumanoid3D(actor, sim.selectedId === actor.id, t);
    }

    // ===== 10. PAKET BRIEF / ESTAFET 3D MELAYANG + PARTIKEL IDE =====
    for (const pkt of sim.packets) {
      const col = pkt.kind === 'review' ? '#f59e0b' : pkt.kind === 'brief' ? '#3b82f6' : '#10b981';
      const progress = Math.max(0, Math.min(1, pkt.traveled / (pkt.totalDist || 1)));
      const hoverH = 0.85 + Math.sin(progress * Math.PI) * 0.72 + Math.sin(t * 6.5) * 0.06;
      this.drawPrim('box', pkt.x, pkt.y, hoverH, 0.38, 0.22, 0.26, col, { ry: t * 2.2, emissive: col });
    }
    for (const sp of sim.sparks) {
      this.drawPrim('box', sp.x, sp.y, sp.z, 0.08, 0.08, 0.08, sp.color || '#34d399', { ry: t * 3, emissive: sp.color || '#34d399' });
    }

    // ===== 11. PASS TRANSPARAN (KACA TEMPERED, UAP KOPI, HOLOGRAM, RIAK LANTAI) =====
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const r of sim.ripples) {
      this.drawPrim('cyl', r.x, r.y, 0.04, r.r * 1.05, 0.015, r.r * 1.05, r.color || '#34d399', { alpha: Math.max(0, r.alpha * 0.55), emissive: r.color || '#34d399' });
    }
    for (const fn of glassQueue) fn();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawChair3D(gx, gy, color, yawRad, executive) {
    // Basis bintang & tiang kursi
    this.drawPrim('cyl', gx, gy, 0.04, 0.56, 0.05, 0.56, '#384642', { specPow: 44, specStr: 0.45 });
    this.drawPrim('cyl', gx, gy, 0.20, 0.07, 0.34, 0.07, '#4f5e59', { specPow: 48, specStr: 0.5 });
    // Dudukan & sandaran berorientasi yawRad
    const backH = executive ? 0.64 : 0.48;
    const bx = gx - Math.sin(yawRad) * 0.22;
    const by = gy - Math.cos(yawRad) * 0.22;
    this.drawPrim('box', gx, gy, 0.39, 0.52, 0.09, 0.50, color, { ry: yawRad });
    this.drawPrim('box', bx, by, 0.44 + backH * 0.5, 0.48, backH, 0.09, color, { ry: yawRad });
  }

  facingYaw(facing) {
    // Koordinat WebGL: +Z = gy meningkat (depan/selatan), +X = gx meningkat (timur)
    if (facing === 's' || facing === 'se') return 0.35;
    if (facing === 'sw') return -0.45;
    if (facing === 'n' || facing === 'ne') return Math.PI - 0.25;
    if (facing === 'nw') return -Math.PI + 0.35;
    if (facing === 'e') return Math.PI * 0.5;
    if (facing === 'w') return -Math.PI * 0.5;
    return 0.35;
  }

  drawHumanoid3D(actor, isSelected, t) {
    const pal = actor.palette;
    const isSit = actor.posture === 'sit' || actor.posture === 'sofa';
    const isSofa = actor.posture === 'sofa';
    const isWalk = actor.posture === 'walk';
    const isStretch = actor.activity === 'stretch';
    const isCoffee = actor.prop === 'mug' || actor.activity === 'coffee' || actor.activity === 'sofa';
    const isChatting = actor.activity === 'chatting' || actor.speaking;
    // Ronde 3D-1: dihitung di sini (dipakai hipZ + lengan + cincin).
    const isBlocked = actor.charState === 'wait' && actor.statusState === 'blocked';
    const isCeleb = actor.celebrateUntil && t < actor.celebrateUntil;
    // Ronde 3D-4: handUntil (giliran baru) memakai pose lengan-terangkat
    // yang sama dengan celebrate/peregangan — pemicu event, bukan timer.
    const armsUp = isStretch || isCeleb || t < (actor.handUntil || 0);
    const yaw = Number.isFinite(actor.yawRad) ? actor.yawRad : this.facingYaw(actor.facing);
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    const rightX = cosY, rightZ = -sinY;

    // Transform lokal (lx kanan, ly atas, lz depan) -> (gx, gy, gz)
    const pt = (lx, ly, lz) => [
      actor.x + lx * rightX + lz * sinY,
      actor.y + lx * rightZ + lz * cosY,
      ly,
    ];

    const stride = isWalk ? Math.sin(actor.walkPhase || 0) : 0;
    const bob = isWalk ? Math.abs(Math.sin((actor.walkPhase || 0) * 2)) * 0.045 : Math.sin(t * 2.2 + (actor.blinkOffset || 0)) * 0.012;
    const hipZ = isSofa ? 0.46 : (isSit ? 0.50 : 0.72 + bob);

    // Ronde 3D-2: bayangan lembut — 3 elips alpha berlapis, dalam→luar.
    // Urutan dalam→luar + depth LESS: cincin luar yang digambar belakangan
    // gagal di pusat (kedalaman sama) sehingga pusat gelap bertahan,
    // tepinya memudar — radial gradient tanpa tekstur. Tetap di lantai
    // (y 0,034, di atas lantai 0,02), ikut posisi karakter.
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const [sr, sa] of [[0.38, 0.26], [0.54, 0.16], [0.70, 0.10]]) this.drawPrim('cyl', actor.x, actor.y, 0.034, sr, 0.012, sr * 0.78, '#0c1814', { alpha: sa, specStr: 0 });
    gl.disable(gl.BLEND);
    // Ronde 3D-1: cincin merah saat status backend 'blocked' (warna merah
    // + pil ⚠ yang membedakan; denyut pelan 0,35 Hz hanya di cincin 2D);
    // celebrate dibaca dari celebrateUntil vs jam sim yang sama.
    if (isSelected || actor.speaking || actor.isOwner || isBlocked) {
      // Ronde 3D-4: presenter rapat = cincin amber (bukan hijau bicara).
      const ringCol = isBlocked ? '#ef4444' : this._presId === actor.id ? '#f5b301' : actor.speaking ? '#34d399' : actor.isOwner ? '#f5c451' : '#2dd4bf';
      const pulse = 0.76 + Math.sin(t * 4.5) * 0.06;
      this.drawPrim('cyl', actor.x, actor.y, 0.038, pulse, 0.015, pulse, ringCol, { emissive: ringCol });
    }

    // 1. Kaki & Sepatu (ditekuk rapi ke depan saat duduk di kursi / sofa!)
    if (isSit) {
      for (const side of [-0.11, 0.11]) {
        const [tx, ty, tz] = pt(side, hipZ - 0.04, 0.18);
        this.drawPrim('box', tx, ty, tz, 0.15, 0.14, 0.34, pal.pants, { ry: yaw });
        const [kx, ky, kz] = pt(side, hipZ - 0.24, 0.34);
        this.drawPrim('box', kx, ky, kz, 0.13, 0.34, 0.13, pal.pants, { ry: yaw });
        const [sx, sy, sz] = pt(side, 0.07, 0.38);
        this.drawPrim('box', sx, sy, sz, 0.14, 0.09, 0.22, pal.shoe, { ry: yaw });
      }
    } else {
      for (const [side, dir] of [[-0.11, 1], [0.11, -1]]) {
        const swing = stride * 0.16 * dir;
        const [lx, ly, lz] = pt(side, 0.38 + bob * 0.5, swing);
        this.drawPrim('box', lx, ly, lz, 0.14, 0.56, 0.15, pal.pants, { ry: yaw, rx: stride * 0.38 * dir });
        const [sx, sy, sz] = pt(side, 0.06, swing * 1.25 + 0.04);
        this.drawPrim('box', sx, sy, sz, 0.15, 0.09, 0.23, pal.shoe, { ry: yaw });
      }
    }

    // 2. Torso / Blazer + Kerah Kemeja Putih + Dasi / Lanyard
    const lean = isSofa ? -0.14 : (isSit && actor.working ? 0.12 : 0);
    const [bx, by, bz] = pt(0, hipZ + 0.28, isSofa ? -0.04 : 0);
    this.drawPrim('box', bx, by, bz, 0.44, 0.50, 0.25, pal.shirtTop, { ry: yaw, rx: lean });
    // Kerah V putih di dada
    const [cx, cy, cz] = pt(0, hipZ + 0.46, 0.12);
    this.drawPrim('box', cx, cy, cz, 0.15, 0.14, 0.04, '#ffffff', { ry: yaw });
    if (pal.acc === 'gold-pin' || pal.acc === 'lanyard') {
      const [px, py, pz] = pt(0, hipZ + 0.32, 0.135);
      this.drawPrim('box', px, py, pz, 0.055, 0.20, 0.025, pal.acc === 'gold-pin' ? '#f5c451' : '#ffffff', { ry: yaw, emissive: pal.acc === 'gold-pin' ? '#8c6514' : null });
    }

    // 3. Lengan Kiri & Kanan (Mengetik / Mengangkat Kopi / Peregangan / Berjalan / Gestur Bicara)
    const armY = hipZ + 0.32;
    let lArmRx = 0, rArmRx = 0, lArmLz = 0, rArmLz = 0, lArmY = armY, rArmY = armY;
    if (armsUp) {
      // Ronde 3D-1: celebrate = lengan terangkat + goyang pelan — hanya saat
      // celebrateUntil (event done nyata, 2 dtk), bukan timer. Satu cabang
      // dengan peregangan: frekuensi/amplitudo/tinggi beda, pose sama.
      const wv = Math.sin(t * (isCeleb ? 6 : 2.5)) * (isCeleb ? 0.06 : 0.04);
      const aY = hipZ + (isCeleb ? 0.58 : 0.56);
      lArmY = aY + wv; rArmY = aY + (isCeleb ? -wv : wv);
      lArmRx = rArmRx = isCeleb ? -0.45 : -0.35;
    } else if (isSit && (actor.charState === 'think' || actor.thinkK > 0.02) && !isSofa) {
      // Ronde 3D-1: tangan-di-dagu — tangan kanan naik ke dagu (thinkK,
      // diease di step iso); di tk=0 pose = pose ketik persis (tanpa lompat).
      const tk = actor.thinkK || 0;
      lArmY = hipZ + 0.24; rArmY = hipZ + 0.24 + tk * 0.30;
      lArmLz = 0.24; rArmLz = 0.24 - tk * 0.12;
      lArmRx = 1.05; rArmRx = 1.05 + tk * 0.85;
    } else if (isSit && actor.working && !isSofa) {
      const tap = Math.sin(t * 14 + (actor.slotIndex || 0)) * 0.03;
      lArmY = hipZ + 0.24 + tap; rArmY = hipZ + 0.24 - tap;
      lArmLz = 0.24; rArmLz = 0.24;
      lArmRx = 1.05; rArmRx = 1.05;
    } else if (isCoffee) {
      const sip = actor.roamState === 'at_poi' ? Math.max(0, Math.sin(t * 1.9 + (actor.slotIndex || 0))) * 0.16 : 0;
      rArmY = hipZ + 0.26 + sip; rArmLz = 0.22; rArmRx = 0.95;
      lArmY = hipZ + 0.24; lArmLz = isSofa ? 0.12 : 0.02;
    } else if (isChatting) {
      const g = Math.sin(t * 7.5 + (actor.slotIndex || 0)) * 0.08;
      lArmY = hipZ + 0.28 + g; rArmY = hipZ + 0.28 - g;
      lArmLz = 0.16; rArmLz = 0.16;
      lArmRx = 0.72; rArmRx = 0.72;
    } else if (isWalk) {
      lArmLz = -stride * 0.14; rArmLz = stride * 0.14;
      lArmRx = -stride * 0.45; rArmRx = stride * 0.45;
    }

    const [lax, lay, laz] = pt(-0.29, lArmY, lArmLz);
    const [rax, ray, raz] = pt(0.29, rArmY, rArmLz);
    this.drawPrim('box', lax, lay, laz, 0.12, 0.40, 0.12, pal.shirtBot, { ry: yaw, rx: lArmRx });
    this.drawPrim('box', rax, ray, raz, 0.12, 0.40, 0.12, pal.shirtBot, { ry: yaw, rx: rArmRx });
    // Telapak tangan kulit
    const [lhx, lhy, lhz] = pt(-0.29, lArmY - (armsUp ? -0.20 : 0.16), lArmLz + (isSit || isChatting ? 0.14 : 0));
    const [rhx, rhy, rhz] = pt(0.29, rArmY - (armsUp ? -0.20 : 0.16), rArmLz + (isSit || isCoffee || isChatting ? 0.14 : 0));
    this.drawPrim('sphere', lhx, lhy, lhz, 0.11, 0.11, 0.11, pal.skin);
    this.drawPrim('sphere', rhx, rhy, rhz, 0.11, 0.11, 0.11, pal.skin);

    // Properti Tangan 3D (Cangkir Kopi Beruap / Tablet SOP Bercahaya)
    if (isCoffee) {
      this.drawPrim('cyl', rhx, rhy, rhz + 0.03, 0.10, 0.11, 0.10, '#ffffff', { specPow: 52, specStr: 0.5 });
    } else if (actor.prop === 'pad') {
      this.drawPrim('box', rhx, rhy, rhz + 0.04, 0.18, 0.22, 0.03, '#1e293b', { ry: yaw, emissive: '#10b981' });
    }

    // 4. Leher, Kepala 3D, Rambut Bervolume, & Aksesori Kacamata/Headphone
    const headTurn = isSofa ? Math.sin(t * 0.8 + (actor.slotIndex || 0)) * 0.24 : (actor.working ? Math.sin(t * 1.8) * 0.10 : 0);
    const headYaw = yaw + headTurn;
    const [nx, ny, nz] = pt(0, hipZ + 0.56, isSofa ? -0.04 : 0);
    this.drawPrim('cyl', nx, ny, nz, 0.12, 0.11, 0.12, pal.skin);
    const [hx, hy, hz] = pt(0, hipZ + 0.72, isSofa ? -0.04 : 0);
    this.drawPrim('sphere', hx, hy, hz, 0.34, 0.35, 0.34, pal.skin, { specPow: 16, specStr: 0.12 });

    // Topi/volume rambut 3D sesuai hairKind
    this.drawPrim('sphere', hx, hy, hz + 0.05, 0.37, 0.28, 0.37, pal.hair);
    if (pal.hairKind === 'bun') {
      const [bx2, by2, bz2] = pt(0, hipZ + 0.90, -0.10);
      this.drawPrim('sphere', bx2, by2, bz2, 0.17, 0.16, 0.17, pal.hair);
    } else if (pal.hairKind === 'ponytail') {
      const [px2, py2, pz2] = pt(0, hipZ + 0.72, -0.19);
      this.drawPrim('sphere', px2, py2, pz2, 0.14, 0.24, 0.14, pal.hair);
    } else if (pal.hairKind === 'bob' || pal.hairKind === 'wave') {
      const [wx2, wy2, wz2] = pt(0, hipZ + 0.64, -0.08);
      this.drawPrim('box', wx2, wy2, wz2, 0.36, 0.22, 0.22, pal.hair, { ry: headYaw });
    }

    // Mata ekspresif + Kacamata / Headphone
    const hSin = Math.sin(headYaw), hCos = Math.cos(headYaw);
    for (const side of [-0.065, 0.065]) {
      const ex = hx + side * hCos + 0.15 * hSin;
      const ey = hy - side * hSin + 0.15 * hCos;
      this.drawPrim('sphere', ex, ey, hz + 0.01, 0.045, 0.045, 0.045, '#15201c');
    }
    // Ronde 3D-2: mulut kotak — membuka-menutup sin(t*9) HANYA saat
    // actor.speaking (sinyal bicara jujur yang sama dengan cincin 3D-1,
    // sonar 2D & lip-sync 2D: giliran rapat / pesan <120 dtk / bicara <75 dtk);
    // diam = garis tipis 0,014, tanpa gerak.
    const mo = actor.speaking ? Math.abs(Math.sin(t * 9)) : 0;
    this.drawPrim('box', hx + 0.15 * hSin, hy + 0.15 * hCos, hz - 0.08, 0.09, 0.014 + mo * 0.05, 0.03, '#4a1f1a', { ry: headYaw });
    if (pal.acc === 'glasses' || pal.acc === 'glasses-round') {
      const gx2 = hx + 0.16 * hSin, gy2 = hy + 0.16 * hCos;
      this.drawPrim('box', gx2, gy2, hz + 0.01, 0.22, 0.065, 0.03, '#1e293b', { ry: headYaw });
    } else if (pal.acc === 'headphones') {
      this.drawPrim('box', hx, hy, hz + 0.16, 0.38, 0.05, 0.06, '#334155', { ry: headYaw });
      for (const side of [-0.18, 0.18]) {
        this.drawPrim('cyl', hx + side * hCos, hy - side * hSin, hz, 0.07, 0.13, 0.11, '#475569', { ry: headYaw });
      }
    }
  }

  destroy() {
    if (!this.gl) return;
    try {
      for (const m of Object.values(this.meshes)) {
        this.gl.deleteBuffer(m.posBuf);
        this.gl.deleteBuffer(m.normBuf);
      }
      if (this.program) this.gl.deleteProgram(this.program);
    } catch {}
    this.ready = false;
    this.gl = null;
  }
}
