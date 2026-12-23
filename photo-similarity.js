/* Fotograf degistirirken "bu ayni fotograf mi?" kontrolu.
 *
 * Iki resmin parlaklik ve kenar haritasi cikarilir; kirpma, yakinlastirma,
 * dondurme ve aynalama denenerek en iyi ortusme bulunur. Filtre, isik ve
 * kontrast farki sonucu etkilemez (normalize korelasyon). Disari istek yapmaz,
 * yapay zeka kullanmaz. 0 = alakasiz, 1 = ayni.
 */
let sharp = null;
try { sharp = require('sharp'); } catch (error) { console.warn('[foto-benzerlik] sharp yuklenemedi, kontrol kapali:', error.message); }

const KESIN = 0.7;   // ustundeyse sekiller tek basina yeterli
const SINIR = 0.45;  // arada ise renkler de tutmali; altindaysa "benzemiyor"
const RENK = 0.7;
const N = 20;        // sablon kenari (20x20 ornek)
const UZUN = 72;     // buyuk resmin uzun kenari

async function gri(girdi) {
  const r = sharp(girdi, { failOn: 'none', limitInputPixels: 120e6 }).rotate();
  const { data, info } = await r.resize(UZUN, UZUN, { fit: 'inside' }).flatten({ background: '#808080' })
    .greyscale().blur(0.8).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = data[i * ch];
  return { w, h, g };
}
function kenar({ w, h, g }) {
  const k = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = g[y * w + Math.min(w - 1, x + 1)] - g[y * w + Math.max(0, x - 1)];
    const b = g[Math.min(h - 1, y + 1) * w + x] - g[Math.max(0, y - 1) * w + x];
    k[y * w + x] = Math.sqrt(Math.sqrt(a * a + b * b));
  }
  return { w, h, g: k };
}
function cevir(r, mod) { // 0-3: 90 derecelik donus, +4: ayna
  const don = mod & 3, ayna = mod & 4, W = don & 1 ? r.h : r.w, H = don & 1 ? r.w : r.h, g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = ayna ? W - 1 - x : x;
    const [sx, sy] = don === 0 ? [X, y] : don === 1 ? [y, r.h - 1 - X] : don === 2 ? [r.w - 1 - X, r.h - 1 - y] : [r.w - 1 - y, X];
    g[y * W + x] = r.g[sy * r.w + sx];
  }
  return { w: W, h: H, g };
}
// Bir pencereyi NxN ornekle ve ortalama 0, boy 1 yap. Duz (desensiz) ise null.
function ornek(r, x0, y0, pw, ph, cikti, taban) {
  let t = 0, i = 0;
  for (let a = 0; a < N; a++) {
    const fy = Math.min(r.h - 1.001, Math.max(0, y0 + (a + 0.5) * ph / N - 0.5)), iy = fy | 0, dy = fy - iy, s0 = iy * r.w, s1 = Math.min(r.h - 1, iy + 1) * r.w;
    for (let b = 0; b < N; b++) {
      const fx = Math.min(r.w - 1.001, Math.max(0, x0 + (b + 0.5) * pw / N - 0.5)), ix = fx | 0, dx = fx - ix, ix1 = Math.min(r.w - 1, ix + 1);
      const v = (r.g[s0 + ix] * (1 - dx) + r.g[s0 + ix1] * dx) * (1 - dy) + (r.g[s1 + ix] * (1 - dx) + r.g[s1 + ix1] * dx) * dy;
      cikti[i++] = v; t += v;
    }
  }
  t /= i; let k = 0;
  for (let j = 0; j < i; j++) { cikti[j] -= t; k += cikti[j] * cikti[j]; }
  k = Math.sqrt(k); if (k < taban) return false;
  for (let j = 0; j < i; j++) cikti[j] /= k;
  return true;
}
const carp = (a, b) => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * b[i]; return t; };

// kucuk resmin tamami, buyuk resmin bir parcasi mi?
function icindeAra(buyuk, buyukK, kucuk, kucukK) {
  const M = N * N, sg = new Float32Array(M), sk = new Float32Array(M), pg = new Float32Array(M), pk = new Float32Array(M);
  const gOk = ornek(kucuk, 0, 0, kucuk.w, kucuk.h, sg, 12), kOk = ornek(kucukK, 0, 0, kucuk.w, kucuk.h, sk, 1.5);
  if (!kOk) return 0;
  const oran = kucuk.w / kucuk.h; let en = 0, yer = null;
  const dene = (x, y, w, h) => {
    if (x < 0 || y < 0 || x + w > buyuk.w + 0.01 || y + h > buyuk.h + 0.01) return;
    if (!ornek(buyukK, x, y, w, h, pk, 1.5)) return;
    const k = carp(sk, pk); if (k < 0.2) return;
    // Negatif gibi ters filtrelerde parlaklik isareti doner; mutlak deger alinir.
    const g = gOk && ornek(buyuk, x, y, w, h, pg, 12) ? Math.abs(carp(sg, pg)) : k;
    const p = 0.6 * k + 0.4 * g; if (p > en) { en = p; yer = [x, y, w, h]; }
  };
  for (let s = 1; s >= 0.38; s *= 0.9) {
    let w = buyuk.w * s, h = w / oran; if (h > buyuk.h * s) { h = buyuk.h * s; w = h * oran; }
    const adim = Math.max(1.5, Math.min(w, h) / 14);
    for (let y = 0; y <= buyuk.h - h + 0.01; y += adim) for (let x = 0; x <= buyuk.w - w + 0.01; x += adim) dene(x, y, w, h);
  }
  for (let a = 1.5; yer && a > 0.3; a /= 2) { // en iyi yerin cevresini incelt
    const [x, y, w, h] = yer;
    for (const o of [0.96, 1, 1.04]) for (const dx of [-a, 0, a]) for (const dy of [-a, 0, a]) dene(x + dx + w * (1 - o) / 2, y + dy + h * (1 - o) / 2, w * o, h * o);
  }
  return en;
}

// Renk dagilimi (yumusatilmis 5x5x5 kutu) ortakligi: 0-1.
async function renkler(girdi) {
  const { data, info } = await sharp(girdi, { failOn: 'none', limitInputPixels: 120e6 }).flatten({ background: '#808080' }).toColourspace('srgb')
    .resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const h = new Float32Array(125), ch = info.channels, n = info.width * info.height;
  for (let i = 0; i < n; i++) {
    const v = [0, 1, 2].map(c => data[i * ch + (ch < 3 ? 0 : c)] / 255 * 4), t = v.map(x => Math.min(3, x | 0));
    for (let k = 0; k < 8; k++) {
      let a = 1, y = 0;
      for (let c = 0; c < 3; c++) { const u = (k >> c) & 1, f = v[c] - t[c]; a *= u ? f : 1 - f; y = y * 5 + t[c] + u; }
      h[y] += a / n;
    }
  }
  return h;
}
const nefes = () => new Promise(coz => setImmediate(coz)); // sunucu kilitlenmesin

async function renkUyumu(eski, yeni) {
  const [a, b] = await Promise.all([renkler(eski), renkler(yeni)]);
  let t = 0; for (let i = 0; i < 125; i++) t += Math.min(a[i], b[i]);
  return t;
}
async function ayniFotografMi(eski, yeni) {
  const puan = await benzerlik(eski, yeni);
  if (puan >= KESIN) return { ayni: true, puan };
  if (puan < SINIR) return { ayni: false, puan };
  const renk = await renkUyumu(eski, yeni);
  return { ayni: renk >= RENK, puan, renk };
}

async function benzerlik(eski, yeni) {
  const [a, b] = await Promise.all([gri(eski), gri(yeni)]);
  const ak = kenar(a); let en = 0;
  for (let mod = 0; mod < 8; mod++) {
    const c = cevir(b, mod), ck = kenar(c);
    en = Math.max(en, icindeAra(a, ak, c, ck), icindeAra(c, ck, a, ak));
    if (en > 0.9) break;
    await nefes();
  }
  return en;
}

module.exports = { ayniFotografMi, benzerlik, renkUyumu, hazir: () => Boolean(sharp) };
