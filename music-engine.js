'use strict';
/* ======================================================================
 * CIGCIG MUZIK MOTORU
 *
 * Akis, buyuk muzik servislerinin yayinladigi yontemlerle ayni sirayi izler:
 *   1) SINYAL    Ne kadar dinlendi, bitti mi, erken mi gecildi, begenildi mi
 *   2) PROFIL    Uzun vadeli zevk + su anki oturum + gunun saati
 *   3) ADAY      Ortak dinleyis, benzer his, sanatci, kendi gecmisi, kesif
 *   4) PUAN      Her sarki icin agirlikli puan (her bileseni gorulebilir)
 *   5) SIRALAMA  Sanatci arasi bosluk, yumusak gecis, ayni eseri tekrarlamama
 *   6) OGRENME   30 saniyeyi gecen dinleme = basari; hangi yontem tutuyorsa
 *                ona daha cok yer (cok kollu haydut), kalaninda kesif
 *
 * Asagidaki "cekirdek" fonksiyonlar veritabanina dokunmaz; bu yuzden ayni
 * kod canli onerilerde, admin denemesinde ve geriye donuk sinamada calisir.
 * ====================================================================== */

const SAAT_DILIMI = 'Europe/Istanbul';
const HAVUZLAR = ['ortak', 'benzer', 'sanatci', 'zevk', 'kesif'];
const BILINMEYEN_MOOD = 'nötr';
const BILINMEYEN_TUR = 'diğer';

const VARSAYILAN = {
  // Sinyal agirliklari (0-100)
  mood: 35, tur: 25, duygu: 15, sanatci: 10, ortak: 30,
  kisisel: 20, kalite: 10, tazelik: 5,
  // Baglam
  oturum: 65,          // siradaki sarkida "su an calan" ne kadar baskin
  zaman: 50,           // gunun saatine gore enerji kaymasi
  turSadakati: 70,     // farkli ture atlamanin cezasi
  // Kesif ve ogrenme
  kesif: 12,           // her 100 sarkidan kaci kesif
  ogrenme: true,       // tutan yontemi one cikar
  // Siralama
  sanatciAralik: 3,    // ayni sanatci en az kac sarki sonra
  tekrarDakika: 180,   // yeni calan sarki kac dakika geri gelmesin
  cesitlilik: 70,      // son gunlerde calanlari geri at
  erkenGecCeza: 60,
  gecis: 40,           // enerji/duygu ziplamasini cezalandir
  // Calma davranisi
  basariSaniye: 30,
  akilliSiradaki: true,
  azTekrar: true,
  azTekrarAday: 8,
  komsuTahmin: true,
  enabled: true
};
const SINIRLAR = {
  mood: [0, 100], tur: [0, 100], duygu: [0, 100], sanatci: [0, 100], ortak: [0, 100],
  kisisel: [0, 100], kalite: [0, 100], tazelik: [0, 100], oturum: [0, 100], zaman: [0, 100],
  turSadakati: [0, 100], kesif: [0, 50], sanatciAralik: [0, 10], tekrarDakika: [0, 1440],
  cesitlilik: [0, 100], erkenGecCeza: [0, 100], gecis: [0, 100], basariSaniye: [10, 60], azTekrarAday: [1, 20]
};
const AGIRLIK_ADLARI = ['mood', 'tur', 'duygu', 'sanatci', 'ortak', 'kisisel', 'kalite', 'tazelik'];

const kisit = (x, a, b) => Math.min(b, Math.max(a, x));
const sayi = (x, y = 0) => { const n = Number(x); return Number.isFinite(n) ? n : y; };
const sadeSanatci = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/\s+-\s+topic$|vevo$/g, '').trim();
const saatDilimi = saat => (saat < 6 ? 'gece' : saat < 12 ? 'sabah' : saat < 18 ? 'öğleden sonra' : 'akşam');

function ayarDogrula(gelen, taban = VARSAYILAN) {
  const c = { ...taban };
  for (const [ad, vars] of Object.entries(VARSAYILAN)) {
    if (gelen?.[ad] === undefined || gelen[ad] === null || gelen[ad] === '') continue;
    if (typeof vars === 'boolean') { c[ad] = gelen[ad] === true || gelen[ad] === 'true' || gelen[ad] === 1; continue; }
    const n = Number(gelen[ad]);
    if (Number.isFinite(n)) c[ad] = Math.round(kisit(n, SINIRLAR[ad][0], SINIRLAR[ad][1]));
  }
  return c;
}

/* ---------- Rastgelelik yardimcilari (Thompson ornekleme icin) ---------- */
function normalOrnek(rng) {
  const u = Math.max(1e-12, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
function gammaOrnek(k, rng) { // Marsaglia-Tsang, k >= 1
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normalOrnek(rng), v = (1 + c * x) ** 3;
    if (v <= 0) continue;
    if (Math.log(Math.max(1e-12, rng())) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}
function betaOrnek(a, b, rng) {
  const x = gammaOrnek(a, rng), y = gammaOrnek(b, rng);
  return x / (x + y);
}

/* ---------- 3a) Ortak dinleyis: sepetlerden sarki-sarki yakinligi --------
 * Sepet = bir kullanicinin dinledikleri ya da bir playlist. Iki sarki ayni
 * sepetlerde ne kadar cok bulusuyorsa o kadar yakin (kosinus). Tek kisilik
 * tesadufler co/(co+1) ile bastirilir. */
function yakinlikKur(sepetler, { enCokSarki = 60, enCokSepet = 1500 } = {}) {
  const adet = new Map(), cift = new Map();
  for (const sepet of sepetler.slice(0, enCokSepet)) {
    const l = [...new Set(sepet.map(Number))].slice(0, enCokSarki);
    if (l.length < 2) { if (l.length) adet.set(l[0], (adet.get(l[0]) || 0) + 1); continue; }
    const w = 1 / Math.log2(1 + l.length); // cok uzun listelerin her cifti daha az sey soyler
    for (const a of l) adet.set(a, (adet.get(a) || 0) + 1);
    for (let i = 0; i < l.length; i++) {
      let satir = cift.get(l[i]); if (!satir) cift.set(l[i], satir = new Map());
      for (let j = 0; j < l.length; j++) {
        if (i === j) continue;
        const v = satir.get(l[j]) || [0, 0];
        satir.set(l[j], [v[0] + 1, v[1] + w]);
      }
    }
  }
  const sonuc = new Map();
  for (const [a, satir] of cift) {
    const liste = [];
    for (const [b, [co, w]] of satir) {
      const s = (co / Math.sqrt(adet.get(a) * adet.get(b))) * (co / (co + 1)) * Math.min(1, 0.5 + w / co);
      if (s > 0.02) liste.push([b, s]);
    }
    liste.sort((x, y) => y[1] - x[1]);
    sonuc.set(a, new Map(liste.slice(0, 80)));
  }
  return sonuc;
}

/* Ozelligi bilinmeyen sarkinin etiketini, onunla birlikte dinlenenlerden
 * tahmin eder. Tahmin tam puan degil %60 puan verir. */
function komsudanTahmin(katalog, yakinlik) {
  const dizin = new Map(katalog.map(s => [s.id, s]));
  let adet = 0;
  for (const s of katalog) {
    const moodYok = !s.mood || s.mood === BILINMEYEN_MOOD;
    const turYok = !s.genre || s.genre === BILINMEYEN_TUR;
    if (!moodYok && !turYok) continue;
    const komsu = yakinlik.get(s.id); if (!komsu) continue;
    const m = new Map(), t = new Map(); let e = 0, v = 0, w = 0;
    for (const [id, y] of [...komsu].slice(0, 15)) {
      const k = dizin.get(id); if (!k || k.tahmin) continue;
      if (k.mood && k.mood !== BILINMEYEN_MOOD) { m.set(k.mood, (m.get(k.mood) || 0) + y); e += k.energy * y; v += k.valence * y; w += y; }
      if (k.genre && k.genre !== BILINMEYEN_TUR) t.set(k.genre, (t.get(k.genre) || 0) + y);
    }
    const enIyi = h => {
      const l = [...h].sort((a, b) => b[1] - a[1]); const top = l.reduce((x, y) => x + y[1], 0);
      return l.length && top >= 0.3 && l[0][1] / top >= 0.5 ? l[0][0] : null;
    };
    const mm = moodYok ? enIyi(m) : null, tt = turYok ? enIyi(t) : null;
    if (mm) { s.mood = mm; s.energy = e / w; s.valence = v / w; s.moodTahmin = true; }
    if (tt) { s.genre = tt; s.turTahmin = true; }
    if (mm || tt) { s.tahmin = true; adet++; }
  }
  return adet;
}

/* ---------- 2) Dinleyici profili ---------------------------------------- */
function profilKur({ dinlemeler = [], sinyaller = [], tepkiler = [], playlist = [], simdi = Date.now(), saat = null }, dizin) {
  const p = {
    sarki: new Map(), gecis: new Map(), sonCalma: new Map(), yorgun: new Map(), gizli: new Set(), begeni: new Set(),
    ruh: new Map(), tur: new Map(), sanatci: new Map(), enerji: null, keyif: null,
    zamanFark: { enerji: 0, keyif: 0, adet: 0 }, dinlemeSayisi: 0
  };
  const GUN = 86400000;
  for (const d of dinlemeler) {
    const id = Number(d.song_id), z = new Date(d.played_at).getTime();
    const taze = Math.exp(-(simdi - z) / (60 * GUN));
    p.sarki.set(id, (p.sarki.get(id) || 0) + taze);
    p.sonCalma.set(id, Math.max(p.sonCalma.get(id) || 0, z));
    p.yorgun.set(id, (p.yorgun.get(id) || 0) + Math.exp(-(simdi - z) / (7 * GUN)));
    p.dinlemeSayisi++;
  }
  // Sinyal varsa ham "calindi" bilgisini kaliteyle duzelt: bitirilen sarki
  // guclenir, ilk saniyelerde gecilen sarki zayiflar.
  const kalite = new Map();
  for (const s of sinyaller) {
    const id = Number(s.song_id), k = kalite.get(id) || { n: 0, iyi: 0, gec: 0, son: 0 };
    k.n++; if (s.is_success) k.iyi++; if (s.is_skip) k.gec++;
    k.son = Math.max(k.son, new Date(s.created_at).getTime());
    kalite.set(id, k);
    p.sonCalma.set(id, Math.max(p.sonCalma.get(id) || 0, k.son));
  }
  for (const [id, k] of kalite) {
    const taban = p.sarki.get(id) || 0;
    p.sarki.set(id, taban * (0.4 + 1.2 * (k.iyi + 1) / (k.n + 2)) - 0.5 * k.gec * Math.exp(-(simdi - k.son) / (45 * GUN)));
    p.gecis.set(id, k.gec / (k.n + 1));
  }
  for (const x of playlist) p.sarki.set(Number(x.song_id), (p.sarki.get(Number(x.song_id)) || 0) + 0.8);
  for (const t of tepkiler) {
    const id = Number(t.song_id);
    if (t.kind === 'like') { p.begeni.add(id); p.sarki.set(id, (p.sarki.get(id) || 0) + 1.5); }
    if (t.kind === 'hide' && (!t.until || new Date(t.until).getTime() > simdi)) p.gizli.add(id);
  }
  let eT = 0, vT = 0, wT = 0;
  for (const [id, a] of p.sarki) {
    const s = dizin.get(id); if (!s) continue;
    const ekle = (h, ad, k = 1) => h.set(ad, (h.get(ad) || 0) + a * k);
    if (s.mood && s.mood !== BILINMEYEN_MOOD) {
      ekle(p.ruh, s.mood, s.moodTahmin ? 0.6 : 1);
      if (a > 0) { eT += s.energy * a; vT += s.valence * a; wT += a; }
    }
    if (s.genre && s.genre !== BILINMEYEN_TUR) ekle(p.tur, s.genre, s.turTahmin ? 0.6 : 1);
    ekle(p.sanatci, s.sanatciAnahtar);
  }
  if (wT > 0) { p.enerji = eT / wT; p.keyif = vT / wT; }
  // Gunun bu diliminde uzun vadeli ortalamadan ne kadar sapiyor?
  if (saat !== null && p.enerji !== null) {
    const dilim = saatDilimi(saat); let e = 0, v = 0, n = 0;
    for (const d of dinlemeler) {
      if (saatDilimi(Number(d.saat)) !== dilim) continue;
      const s = dizin.get(Number(d.song_id));
      if (!s || !s.mood || s.mood === BILINMEYEN_MOOD) continue;
      e += s.energy; v += s.valence; n++;
    }
    if (n) {
      const guven = n / (n + 8); // az veriyle sapma uretme
      p.zamanFark = { enerji: (e / n - p.enerji) * guven, keyif: (v / n - p.keyif) * guven, adet: n };
    }
  }
  const olcekle = h => {
    const ust = Math.max(0, ...h.values());
    for (const [k, v] of h) h.set(k, ust > 0 ? kisit(v / ust, 0, 1) : 0);
  };
  p.hamSarki = new Map(p.sarki);
  olcekle(p.sarki); olcekle(p.ruh); olcekle(p.tur); olcekle(p.sanatci);
  return p;
}

/* ---------- Oturum: son calanlar. Gecilen sarkilar ters yonde ceker ------ */
function oturumKur(oturum, dizin) {
  const o = { ruh: new Map(), tur: new Map(), sanatci: new Map(), sarkilar: [], enerji: null, keyif: null, son: null, eserler: new Set(), idler: new Set() };
  const liste = (oturum || []).slice(-12);
  let e = 0, v = 0, w = 0;
  liste.forEach((x, i) => {
    const s = dizin.get(Number(x.id)); if (!s) return;
    const yas = liste.length - 1 - i;
    const g = Math.pow(0.65, yas) * (x.sonuc === 'gecti' ? -0.7 : 1);
    o.idler.add(s.id);
    if (s.work_key) o.eserler.add(s.work_key);
    const ekle = (h, ad, k) => h.set(ad, (h.get(ad) || 0) + g * k);
    if (s.mood && s.mood !== BILINMEYEN_MOOD) {
      ekle(o.ruh, s.mood, s.moodTahmin ? 0.6 : 1);
      if (g > 0) { e += s.energy * g; v += s.valence * g; w += g; }
    }
    if (s.genre && s.genre !== BILINMEYEN_TUR) ekle(o.tur, s.genre, s.turTahmin ? 0.6 : 1);
    ekle(o.sanatci, s.sanatciAnahtar, 1);
    o.sarkilar.push([s.id, g]);
    if (x.sonuc !== 'gecti') o.son = s;
  });
  if (w > 0) { o.enerji = e / w; o.keyif = v / w; }
  for (const h of [o.ruh, o.tur, o.sanatci]) {
    const ust = Math.max(0, ...h.values());
    for (const [k, x] of h) h.set(k, ust > 0 ? kisit(x / ust, -1, 1) : (x < 0 ? -0.5 : 0));
  }
  o.var = o.sarkilar.some(x => x[1] > 0);
  o.baskinTur = [...o.tur].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return o;
}

function yakinlikPuanlari(kaynaklar, yakinlik) {
  const h = new Map();
  for (const [id, g] of kaynaklar) {
    const k = yakinlik.get(id); if (!k) continue;
    for (const [b, s] of k) h.set(b, (h.get(b) || 0) + s * g);
  }
  const ust = Math.max(0, ...h.values());
  if (ust > 0) for (const [k, v] of h) h.set(k, kisit(v / ust, -1, 1));
  return h;
}

/* ---------- 4) Puanlama -------------------------------------------------- */
function puanla({ katalog, yakinlik, profil, oturum, ayar, mod, simdi = Date.now() }) {
  const a = ayar;
  const oturumPay = oturum.var ? (mod === 'siradaki' ? a.oturum / 100 : (a.oturum / 100) * 0.35) : 0;
  const zevkVar = profil.sarki.size > 0;
  const o = zevkVar ? oturumPay : (oturum.var ? 1 : 0);
  const karis = (h, H, anahtar) => o * (h.get(anahtar) || 0) + (1 - o) * (H.get(anahtar) || 0);
  const ortakOturum = yakinlikPuanlari(oturum.sarkilar, yakinlik);
  const zevkKaynak = [...profil.sarki].filter(x => x[1] > 0.05).sort((x, y) => y[1] - x[1]).slice(0, 40);
  const ortakZevk = yakinlikPuanlari(zevkKaynak, yakinlik);
  // Hedef his = uzun vadeli zevk + saat kaymasi, oturumla karisik
  let hedefE = null, hedefV = null;
  if (profil.enerji !== null) {
    hedefE = profil.enerji + profil.zamanFark.enerji * (a.zaman / 100) * 2;
    hedefV = profil.keyif + profil.zamanFark.keyif * (a.zaman / 100) * 2;
  }
  if (oturum.enerji !== null) {
    hedefE = hedefE === null ? oturum.enerji : (1 - o) * hedefE + o * oturum.enerji;
    hedefV = hedefV === null ? oturum.keyif : (1 - o) * hedefV + o * oturum.keyif;
  }
  const toplam = AGIRLIK_ADLARI.reduce((t, ad) => t + a[ad], 0) || 1;
  const popUst = Math.log1p(Math.max(1, ...katalog.map(s => s.play_count)));
  const sonuc = [];
  for (const s of katalog) {
    const moodBilinir = !!s.mood && s.mood !== BILINMEYEN_MOOD;
    const turBilinir = !!s.genre && s.genre !== BILINMEYEN_TUR;
    const f = {
      mood: moodBilinir ? karis(oturum.ruh, profil.ruh, s.mood) * (s.moodTahmin ? 0.6 : 1) : 0,
      tur: turBilinir ? karis(oturum.tur, profil.tur, s.genre) * (s.turTahmin ? 0.6 : 1) : 0,
      duygu: 0,
      sanatci: karis(oturum.sanatci, profil.sanatci, s.sanatciAnahtar),
      ortak: karis(ortakOturum, ortakZevk, s.id),
      kisisel: profil.sarki.get(s.id) || 0,
      kalite: 0.7 * ((s.basari + 1.5) / (s.sinyal + 3)) + 0.3 * (Math.log1p(s.play_count) / popUst),
      tazelik: Math.exp(-Math.max(0, simdi - s.yayin) / (21 * 86400000))
    };
    const kanit = f.mood > 0 || f.tur > 0 || f.ortak > 0 || f.sanatci > 0 || f.kisisel > 0;
    // His yakinligi tek basina benzerlik sayilmaz; baska kaniti inceltir.
    if (moodBilinir && hedefE !== null && kanit) f.duygu = 1 - Math.min(1, (Math.abs(s.energy - hedefE) + Math.abs(s.valence - hedefV)));
    const katki = {};
    let puan = 0;
    for (const ad of AGIRLIK_ADLARI) { katki[ad] = (a[ad] / toplam) * f[ad]; puan += katki[ad]; }
    const ceza = {};
    if (o > 0 && turBilinir && oturum.baskinTur && s.genre !== oturum.baskinTur) {
      ceza.tur = o * (a.turSadakati / 100) * (0.35 - 0.2 * Math.max(0, f.ortak));
    }
    const gec = profil.gecis.get(s.id) || 0;
    if (gec > 0) ceza.gecildi = (a.erkenGecCeza / 100) * gec * 0.6;
    // Son bir haftada ne kadar cok caldiysa o kadar geride durur. Yoksa ayni
    // sarkiyla baslayan her oturum ayni birkac sarkida doner, digerleri hic gelmez.
    const yorgun = profil.yorgun.get(s.id) || 0;
    if (yorgun > 0.02) ceza.yeniCaldi = (a.cesitlilik / 100) * (mod === 'siradaki' ? 0.7 : 0.3) * (1 - Math.exp(-1.3 * yorgun));
    for (const v of Object.values(ceza)) puan -= v;
    // Oneriyi hangi yontem getirdi? Uc sinyalden olusan "benzer" her zaman
    // kazanmasin diye toplam puan degil, yontemin kendi gucu kiyaslanir.
    const benzerPay = a.mood + a.tur + a.duygu;
    const adaylar = [
      ['ortak', a.ortak ? f.ortak * 1.1 : 0], ['benzer', benzerPay ? (a.mood * f.mood + a.tur * f.tur + a.duygu * f.duygu) / benzerPay : 0],
      ['sanatci', a.sanatci ? f.sanatci * 0.95 : 0], ['zevk', a.kisisel ? f.kisisel : 0]
    ].sort((x, y) => y[1] - x[1]);
    const havuz = adaylar[0][1] > 0 ? adaylar[0][0] : 'kesif';
    sonuc.push({ s, f, katki, ceza, puan, kanit, havuz });
  }
  sonuc.hedef = { enerji: hedefE, keyif: hedefV, oturumPayi: o };
  return sonuc;
}

/* ---------- 6) Haydut: hangi aday havuzu gercekten tutuyor? -------------- */
function haydutCarpanlari(istatistik, ayar, rng) {
  const c = Object.fromEntries(HAVUZLAR.map(h => [h, 1]));
  if (!ayar.ogrenme) return { carpan: c, kesif: ayar.kesif / 100 };
  const top = HAVUZLAR.reduce((t, h) => { const x = istatistik?.[h]; return x ? [t[0] + x.n, t[1] + x.basari] : t; }, [0, 0]);
  if (top[0] < 30) return { carpan: c, kesif: ayar.kesif / 100 };
  const genel = (top[1] + 1) / (top[0] + 2);
  for (const h of HAVUZLAR) {
    const x = istatistik[h] || { n: 0, basari: 0 };
    // Az veride dagilim genis kalir: kol kendiliginden denenmeye devam eder.
    const theta = betaOrnek(1 + x.basari + genel * 4, 1 + (x.n - x.basari) + (1 - genel) * 4, rng);
    c[h] = kisit(theta / genel, 0.75, 1.3);
  }
  return { carpan: c, kesif: kisit((ayar.kesif / 100) * c.kesif, 0, 0.5) };
}

/* ---------- 5) Yeniden siralama ------------------------------------------ */
function nedenYaz(x, oturum) {
  if (x.kesif) return 'Keşif: henüz dinlemediğin, zevkine yakın bir parça';
  const n = [];
  if (x.katki.ortak > 0.02) n.push('Benzer dinleyicilerin seçimi');
  if (x.katki.mood > 0.02) n.push(oturum.ruh.get(x.s.mood) > 0 ? 'Aynı ruh hali' : 'Sevdiğin ruh hali');
  if (x.katki.tur > 0.02) n.push(oturum.tur.get(x.s.genre) > 0 ? 'Aynı tür' : 'Sevdiğin tür');
  if (x.katki.sanatci > 0.02) n.push('Yakın sanatçı');
  if (x.katki.kisisel > 0.03) n.push('Daha önce sevdin');
  return n.slice(0, 3).join(' · ') || 'Sitede sevilenlerden';
}

function oner({ katalog, yakinlik, profil, oturumListesi = [], ayar, mod = 'siradaki', limit = 20, haric = [], ruhHali = null, haydut = null, simdi = Date.now(), rng = Math.random }) {
  const dizin = new Map(katalog.map(s => [s.id, s]));
  const oturum = oturumKur(oturumListesi, dizin);
  const hepsi = puanla({ katalog, yakinlik, profil, oturum, ayar, mod, simdi });
  const { carpan, kesif } = haydutCarpanlari(haydut, ayar, rng);
  const haricSet = new Set(haric.map(Number));
  const tekrarMs = ayar.tekrarDakika * 60000;
  let uygun = hepsi.filter(x => !haricSet.has(x.s.id) && !profil.gizli.has(x.s.id) && !oturum.idler.has(x.s.id)
    && !(x.s.work_key && oturum.eserler.has(x.s.work_key)));
  if (ruhHali) {
    const ornek = uygun.filter(x => x.s.mood === ruhHali);
    if (ornek.length) {
      const e = ornek.reduce((t, x) => t + x.s.energy, 0) / ornek.length, v = ornek.reduce((t, x) => t + x.s.valence, 0) / ornek.length;
      uygun = uygun.filter(x => x.s.mood && x.s.mood !== BILINMEYEN_MOOD).map(x => {
        const uzak = Math.abs(x.s.energy - e) + Math.abs(x.s.valence - v);
        return { ...x, puan: x.puan + (x.s.mood === ruhHali ? 0.6 : 0.25 - uzak) };
      }).filter(x => x.s.mood === ruhHali || (Math.abs(x.s.energy - e) + Math.abs(x.s.valence - v)) < 0.3);
    } else uygun = [];
  }
  if (mod === 'siradaki' && tekrarMs) {
    const taze = uygun.filter(x => simdi - (profil.sonCalma.get(x.s.id) || 0) > tekrarMs);
    if (taze.length >= Math.min(limit, 8)) uygun = taze;
  }
  // Kanitli aday varsa kanitsizlar yalnizca kesif sirasinda gelebilir.
  let ana = uygun.filter(x => x.kanit && x.puan > 0);
  // "Bana gore" listesinde 20 iyi sarki varken kuyrugu alakasizlarla doldurma.
  if (!ana.length) ana = uygun.slice();
  ana.sort((x, y) => y.puan - x.puan);
  ana = ana.slice(0, Math.max(120, limit * 3));
  // Kesif adaylari: hic dinlenmemis, ture/hise ters dusmeyen, az denenmis.
  const N = 1 + katalog.reduce((t, s) => t + s.sinyal, 0);
  const kesifHavuzu = uygun.filter(x => !(profil.hamSarki.get(x.s.id) > 0) && !x.ceza.tur && !x.ceza.gecildi && (x.f.mood > 0 || x.f.tur > 0 || x.f.ortak > 0 || !oturum.var))
    .map(x => ({ ...x, kesif: true, ucb: x.puan + 0.08 * Math.sqrt(Math.log(N + 1) / (x.s.sinyal + 1)) }))
    .sort((x, y) => y.ucb - x.ucb).slice(0, 40);
  const secilen = [], alinan = new Set(), eserler = new Set();
  const sonSanatcilar = oturum.sarkilar.filter(x => x[1] > 0).map(x => dizin.get(x[0]).sanatciAnahtar);
  let onceki = oturum.son;
  // Liste her acilista ayni gelmesin diye kucuk rastgelelik; "bana gore"de
  // daha genis, cunku o bir seckidir.
  const sicaklik = mod === 'siradaki' ? 0.055 : 0.09;
  const gumbel = () => -Math.log(-Math.log(Math.max(1e-12, Math.min(1 - 1e-12, rng()))));
  ana.forEach(x => { x.taban = x.puan * carpan[x.havuz] + sicaklik * gumbel(); });
  kesifHavuzu.forEach(x => { x.taban = x.ucb + sicaklik * 1.5 * gumbel(); });
  const seciminPuani = x => {
    let p = x.taban;
    if (ayar.sanatciAralik > 0) {
      const d = sonSanatcilar.slice(-ayar.sanatciAralik).reverse().indexOf(x.s.sanatciAnahtar);
      if (d >= 0) p -= 0.5 * (1 - d / (ayar.sanatciAralik + 1));
    }
    if (onceki && onceki.mood && onceki.mood !== BILINMEYEN_MOOD && x.s.mood && x.s.mood !== BILINMEYEN_MOOD) {
      p -= (ayar.gecis / 100) * 0.25 * (Math.abs(x.s.energy - onceki.energy) + Math.abs(x.s.valence - onceki.valence));
    }
    return p;
  };
  while (secilen.length < limit) {
    const kesifMi = kesifHavuzu.length > 0 && rng() < kesif;
    const enIyi = liste => {
      let e = null, ep = -Infinity;
      for (const x of liste) {
        if (alinan.has(x.s.id) || (x.s.work_key && eserler.has(x.s.work_key))) continue;
        const p = seciminPuani(x); if (p > ep) { ep = p; e = x; }
      }
      return e;
    };
    const x = (kesifMi && enIyi(kesifHavuzu)) || enIyi(ana) || enIyi(kesifHavuzu);
    if (!x) break;
    alinan.add(x.s.id); if (x.s.work_key) eserler.add(x.s.work_key);
    sonSanatcilar.push(x.s.sanatciAnahtar); onceki = x.s;
    secilen.push({ ...x, havuz: x.kesif ? 'kesif' : x.havuz, neden: nedenYaz(x, oturum) });
  }
  return { secilen, hedef: hepsi.hedef, carpan, kesifOrani: kesif, oturum, adaySayisi: ana.length, kesifAdaySayisi: kesifHavuzu.length };
}

/* ---------- Geriye donuk sinama ------------------------------------------
 * Herkesin en son dinledigi yeni sarkilari sakla, motoru onlari bilmeden
 * calistir, ilk 20'de kacini bulduguna bak. Populerlik listesiyle kiyasla. */
function geriyeDonukSina({ katalog, dinlemeler, playlistSepetleri = [], ayar, k = 20, enCokKullanici = 80 }) {
  const kisi = new Map();
  for (const d of dinlemeler) { const u = String(d.user_id); if (!kisi.has(u)) kisi.set(u, []); kisi.get(u).push(d); }
  const katalogId = new Set(katalog.map(s => s.id));
  const denek = [], sepet = [], sayac = new Map();
  for (const l of kisi.values()) {
    l.sort((x, y) => new Date(x.played_at) - new Date(y.played_at));
    const ilk = []; const gordu = new Set();
    for (const d of l) { const id = Number(d.song_id); if (!gordu.has(id) && katalogId.has(id)) { gordu.add(id); ilk.push(id); } }
    const sakla = ilk.length >= 6 ? new Set(ilk.slice(-Math.max(1, Math.min(5, Math.floor(ilk.length * 0.2))))) : new Set();
    const egitim = l.filter(d => !sakla.has(Number(d.song_id)));
    sepet.push([...new Set(egitim.map(d => Number(d.song_id)))]);
    for (const d of egitim) sayac.set(Number(d.song_id), (sayac.get(Number(d.song_id)) || 0) + 1);
    if (sakla.size && denek.length < enCokKullanici) denek.push({ sakla, egitim });
  }
  const temiz = katalog.map(s => ({ ...s, play_count: sayac.get(s.id) || 0, basari: 0, sinyal: 0 }));
  const yakinlik = yakinlikKur([...sepet, ...playlistSepetleri]);
  const dizin = new Map(temiz.map(s => [s.id, s]));
  const populer = [...temiz].sort((x, y) => y.play_count - x.play_count).map(s => s.id);
  let tohum = 12345; const rng = () => { tohum = (tohum * 1103515245 + 12345) & 0x7fffffff; return tohum / 0x7fffffff; };
  let bulunan = 0, popBulunan = 0, toplam = 0, rast = 0;
  for (const d of denek) {
    const simdi = Math.max(...d.egitim.map(x => new Date(x.played_at).getTime()));
    const profil = profilKur({ dinlemeler: d.egitim, simdi }, dizin);
    const bilinen = new Set(d.egitim.map(x => Number(x.song_id)));
    const r = oner({ katalog: temiz, yakinlik, profil, ayar: { ...ayar, kesif: 0, ogrenme: false }, mod: 'bana', limit: k, haric: [...bilinen], simdi, rng });
    const set = new Set(r.secilen.map(x => x.s.id));
    const pop = new Set(populer.filter(id => !bilinen.has(id)).slice(0, k));
    for (const id of d.sakla) { toplam++; if (set.has(id)) bulunan++; if (pop.has(id)) popBulunan++; }
    rast += d.sakla.size * Math.min(1, k / Math.max(1, temiz.length - bilinen.size));
  }
  return {
    kullanici: denek.length, sakli: toplam, k,
    motor: toplam ? bulunan / toplam : 0, populer: toplam ? popBulunan / toplam : 0, rastgele: toplam ? rast / toplam : 0
  };
}

module.exports = {
  VARSAYILAN, SINIRLAR, AGIRLIK_ADLARI, HAVUZLAR, SAAT_DILIMI, BILINMEYEN_MOOD, BILINMEYEN_TUR,
  ayarDogrula, yakinlikKur, komsudanTahmin, profilKur, oturumKur, puanla, oner, haydutCarpanlari,
  geriyeDonukSina, betaOrnek, sadeSanatci, saatDilimi, kisit, sayi
};
