'use strict';
/* Mirildanarak sarki bulma. Uc yol ayni anda dener:
 *  1) ACRCloud (anahtar varsa): dunya arsivinde ezgi ve calan kayit tanima.
 *  2) Ogrenilen ezgiler: kullanicilarin "dogru bildi" dedigi mirildanmalarin
 *     nota cizgisi saklanir (ses degil), sonraki mirildanmalar bununla eslestirilir.
 *  3) Soylenen sozler: tarayicinin yaziya doktugu sozler arsivdeki sozlerde aranir. */
const crypto = require('crypto');
const { katla, benzer, sade, sanatciSade } = require('./music-lyrics');

/* ---------------- Ezgi karsilastirma (saf islevler) ---------------- */
// Gelen: saniyede 20 olcumluk yarim ton dizisi, 0 = ses yok. Cikan: saniyede 10, bosluksuz.
function ezgiHazirla(ham) {
  if (!Array.isArray(ham) || ham.length < 50 || ham.length > 400) return null;
  const v = ham.map(Number).map(n => (Number.isFinite(n) && n > 20 && n < 110 ? n : 0));
  const dolu = v.filter(Boolean);
  if (dolu.length < Math.max(35, v.length * 0.3)) return null;
  const orta = [...dolu].sort((a, b) => a - b)[dolu.length >> 1];
  // Oktav atlamalari olcum hatasidir.
  const d = v.map(n => { if (!n) return 0; while (n - orta > 9) n -= 12; while (orta - n > 9) n += 12; return n; });
  const cikti = [];
  for (let i = 0; i + 1 < d.length; i += 2) {
    const p = d.slice(Math.max(0, i - 1), i + 3).filter(Boolean).sort((a, b) => a - b);
    if (p.length) cikti.push(p[p.length >> 1]); // sessizlik atlanir: nefes araligi kisiden kisiye degisir
  }
  if (cikti.length < 25) return null;
  const s = cikti.slice(0, 160), ort = s.reduce((a, b) => a + b, 0) / s.length;
  const sapma = Math.sqrt(s.reduce((a, b) => a + (b - ort) ** 2, 0) / s.length);
  if (sapma < 1) return null; // tek nota: hicbir sey ayirt etmez
  return s.map(n => +(n - ort).toFixed(2));
}
/* Hiz (0.5-2 kat) ve ton farkindan bagimsiz uzaklik; 0 = ayni. Kisa olan, uzun
 * olanin herhangi bir yerinde baslayabilir. */
function ezgiUzaklik(a, b, sinir = Infinity, adimTon = 0.5) {
  const [q, t] = a.length <= b.length ? [a, b] : [b, a], n = q.length, m = t.length, HIC = 1e9;
  let enIyi = sinir, o2 = new Float64Array(m), o1 = new Float64Array(m), s = new Float64Array(m);
  for (let kayma = -3; kayma <= 3; kayma += adimTon) {
    let onceki = 0;
    o2.fill(HIC);
    for (let j = 0; j < m; j++) { const f = Math.abs(q[0] + kayma - t[j]); o1[j] = f > 5 ? 5 : f; }
    for (let i = 1; i < n; i++) {
      const x = q[i] + kayma;
      let az = HIC;
      s[0] = HIC;
      for (let j = 1; j < m; j++) {
        let f = x - t[j]; if (f < 0) f = -f; if (f > 5) f = 5;
        let e = o1[j - 1] + f;
        if (j > 1) { const y = o1[j - 2] + f + 0.15; if (y < e) e = y; }
        const z = o2[j - 1] + 2 * f + 0.15; if (z < e) e = z;
        s[j] = e; if (e < az) az = e;
      }
      if (az / n > enIyi && onceki / n > enIyi) { az = HIC; onceki = HIC; break; }
      onceki = az;
      const bos = o2; o2 = o1; o1 = s; s = bos;
    }
    if (onceki / n < enIyi) enIyi = onceki / n;
  }
  return enIyi;
}
const seyrek = v => { const c = []; for (let i = 0; i + 1 < v.length; i += 2) c.push((v[i] + v[i + 1]) / 2); return c; };
/* Once kaba elek (yarisi kadar olcum), sonra en yakin birkaci ince karsilastirilir. */
async function ezgiAra(ezgi, izler, sinir = 0.85) {
  const kaba = seyrek(ezgi), adaylar = [];
  for (let i = 0; i < izler.length; i++) {
    const iz = izler[i];
    iz.kaba = iz.kaba || seyrek(iz.contour);
    adaylar.push({ iz, d: ezgiUzaklik(kaba, iz.kaba, 2, 1) });
    if (i % 60 === 59) await new Promise(r => setImmediate(r)); // sunucuyu kilitleme
  }
  const enIyi = new Map();
  for (const { iz } of adaylar.sort((x, y) => x.d - y.d).slice(0, 24)) {
    const d = ezgiUzaklik(ezgi, iz.contour, sinir), id = String(iz.song_id);
    if (d < sinir && d < (enIyi.get(id)?.d ?? sinir)) enIyi.set(id, { id, d, iz: iz.id });
  }
  return [...enIyi.values()].sort((x, y) => x.d - y.d).slice(0, 5);
}

/* ---------------- Soylenen sozlerle arama ---------------- */
const kelimeler = s => katla(s).split(' ').filter(k => k.length > 1);
function sozDizini(sarkilar) {
  const say = new Map();
  const liste = sarkilar.map(s => {
    const k = kelimeler(`${s.sozler || ''} ${s.title} ${s.artist_name}`), kume = new Set(k), ikili = new Set();
    for (let i = 1; i < k.length; i++) ikili.add(`${k[i - 1]} ${k[i]}`);
    kume.forEach(x => say.set(x, (say.get(x) || 0) + 1));
    return { s, kume, ikili };
  });
  return { liste, say, n: liste.length };
}
function sozleBul(dizin, soz) {
  const k = kelimeler(soz).slice(0, 60);
  if (k.length < 3) return [];
  const agirlik = x => Math.log(1 + dizin.n / (dizin.say.get(x) || 0.5)), tekil = [...new Set(k)];
  const toplam = tekil.reduce((t, x) => t + agirlik(x), 0);
  return dizin.liste.map(({ s, kume, ikili }) => {
    const bulunan = tekil.filter(x => kume.has(x));
    if (bulunan.length < 3) return null;
    let cift = 0; for (let i = 1; i < k.length; i++) if (ikili.has(`${k[i - 1]} ${k[i]}`)) cift++;
    const puan = 0.5 * bulunan.reduce((t, x) => t + agirlik(x), 0) / toplam + 0.5 * cift / (k.length - 1);
    return puan >= 0.45 ? { s, puan, cift } : null;
  }).filter(Boolean).sort((a, b) => b.puan - a.puan).slice(0, 5);
}

/* ---------------- ACRCloud ---------------- */
async function acrSor(wav, ayar) {
  const zaman = Math.floor(Date.now() / 1000), yol = '/v1/identify';
  const imza = crypto.createHmac('sha1', ayar.gizli).update(['POST', yol, ayar.anahtar, 'audio', '1', zaman].join('\n')).digest('base64');
  const f = new FormData();
  f.append('sample', new Blob([wav], { type: 'audio/wav' }), 'ses.wav');
  for (const [k, v] of Object.entries({ sample_bytes: wav.length, access_key: ayar.anahtar, data_type: 'audio', signature_version: '1', signature: imza, timestamp: zaman })) f.append(k, String(v));
  const y = await fetch(`${/^https?:/.test(ayar.sunucu) ? '' : 'https://'}${ayar.sunucu}${yol}`, { method: 'POST', body: f, signal: AbortSignal.timeout(9000) });
  const c = await y.json().catch(() => ({}));
  const kod = Number(c.status?.code);
  if (kod === 1001) return []; // sonuc yok
  if (kod !== 0) throw new Error(`ACRCloud ${kod || y.status}: ${c.status?.msg || 'yanıt yok'}`);
  const cevir = (m, tur) => ({ tur, title: String(m.title || ''), artist_name: (m.artists || []).map(a => a.name).join(', '), youtube_id: /^[\w-]{11}$/.test(m.external_metadata?.youtube?.vid || '') ? m.external_metadata.youtube.vid : '',
    puan: Number(m.score) > 1 ? Number(m.score) / 100 : Number(m.score) || 0 });
  return [...(c.metadata?.music || []).map(m => cevir(m, 'kayit')), ...(c.metadata?.humming || []).map(m => cevir(m, 'ezgi'))].filter(x => x.title);
}

function registerHum(app, { query, authMiddleware, rateLimit, multer }) {
  const ayar = { sunucu: process.env.ACRCLOUD_HOST || '', anahtar: process.env.ACRCLOUD_ACCESS_KEY || '', gizli: process.env.ACRCLOUD_ACCESS_SECRET || '' };
  const acrVar = Boolean(ayar.sunucu && ayar.anahtar && ayar.gizli);
  const gunSiniri = Math.max(1, Number(process.env.ACRCLOUD_DAILY_LIMIT) || 300);
  let gun = '', gunSayi = 0;
  const acrHakki = () => { const b = new Date().toISOString().slice(0, 10); if (b !== gun) { gun = b; gunSayi = 0; } return acrVar && gunSayi < gunSiniri; };

  let tablo = null;
  const hazir = () => (tablo = tablo || query(`CREATE TABLE IF NOT EXISTS hum_prints (
      id BIGSERIAL PRIMARY KEY, song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, contour JSONB NOT NULL,
      wrong INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT NOW())`)
    .then(() => query('CREATE INDEX IF NOT EXISTS idx_hum_prints_song ON hum_prints(song_id)')).catch(e => { tablo = null; throw e; }));

  // Arsiv ve ezgiler bellekte tutulur: arama sirasinda veritabani beklenmez.
  let bellek = null, bellekAn = 0, yuklenen = null;
  async function arsiv() {
    if (bellek && Date.now() - bellekAn < 5 * 60000) return bellek;
    return (yuklenen = yuklenen || (async () => {
      await hazir();
      const otoVar = (await query("SELECT to_regclass('song_lyrics_auto') AS t")).rows[0].t;
      const { rows } = await query(`SELECT s.id,s.slug,s.title,s.artist_name,s.cover_url,s.audio_url,s.youtube_id,s.source,s.duration_seconds,s.remastered_audio_url,
          LEFT(COALESCE(NULLIF(s.lyrics,''), ${otoVar ? "CASE WHEN o.hidden=1 THEN '' ELSE o.plain END" : "''"}, ''), 6000) AS sozler
        FROM songs s ${otoVar ? 'LEFT JOIN song_lyrics_auto o ON o.song_id=s.id' : ''}
        WHERE s.status='active' AND (s.song_type<>'other' OR COALESCE((SELECT value FROM settings WHERE key='other_songs_enabled'),'1')<>'0')
          AND NOT EXISTS (SELECT 1 FROM user_content_archive a WHERE a.content_type='song' AND a.content_id=s.id::text)
        ORDER BY s.play_count DESC LIMIT 8000`);
      const { rows: izler } = await query('SELECT id,song_id,contour FROM hum_prints WHERE wrong<2 ORDER BY id DESC LIMIT 2500');
      const harita = new Map(rows.map(r => [String(r.id), r]));
      bellek = { dizin: sozDizini(rows), harita, izler: izler.filter(i => harita.has(String(i.song_id)) && Array.isArray(i.contour)) };
      bellekAn = Date.now();
      return bellek;
    })().finally(() => { yuklenen = null; }));
  }
  const kart = s => { const { sozler, ...k } = s; return k; };

  const ezgiyleBul = async (a, ezgi) => (await ezgiAra(ezgi, a.izler)).map(x => ({ ...x, s: a.harita.get(x.id) }));
  // Disaridan gelen sonucun sitede karsiligi varsa o calinir.
  function sitede(a, x) {
    const ad = sade(x.title), kisi = katla(sanatciSade(x.artist_name.split(',')[0]));
    let en = null;
    for (const { s } of a.dizin.liste) {
      if (x.youtube_id && s.youtube_id === x.youtube_id) return s;
      const tam = katla(`${s.title} ${s.artist_name}`);
      if (kisi && !tam.includes(kisi)) continue;
      const p = Math.max(...[sade(s.title), ...sade(s.title).split(/\s+[-–—]\s+/)].map(t => benzer(ad, t)));
      if (p >= 0.86 && (!en || p > en.p)) en = { p, s };
    }
    return en?.s || null;
  }

  const sinir = rateLimit({ windowMs: 10 * 60000, max: 40, standardHeaders: true, legacyHeaders: false, keyGenerator: req => `hum:${req.user?.id || req.ip}`, message: { error: 'Çok sık denedin. Birkaç dakika sonra tekrar dene.' } });
  const al = multer({ storage: multer.memoryStorage(), limits: { fileSize: 900 * 1024, files: 1, fields: 5 } }).single('ses');
  const json = v => { try { return JSON.parse(v); } catch { return null; } };
  const sar = isle => (req, res) => isle(req, res).catch(e => { if (!e.kod) console.error('[mırıldan]', e.message); res.status(e.kod || 500).json({ error: e.kod ? e.message : 'Şu an aranamadı. Tekrar dene.' }); });
  const hata = (kod, m) => Object.assign(new Error(m), { kod });

  // Ozellik kapali gelir; Admin > Site Ayarlari'ndan acilir.
  app.use('/api/music/hum', (req, res, next) => query("SELECT value FROM settings WHERE key='hum_search_enabled'")
    .then(({ rows }) => (rows[0]?.value === '1' ? next() : res.status(403).json({ error: 'Mırıldanarak arama şu an kapalı.' })))
    .catch(() => res.status(503).json({ error: 'Şu an aranamadı. Tekrar dene.' })));
  app.get('/api/music/hum', authMiddleware, (req, res) => res.json({ melodi: acrVar }));
  app.post('/api/music/hum', authMiddleware, sinir, (req, res, next) => al(req, res, e => (e ? res.status(400).json({ error: 'Kayıt okunamadı.' }) : next())), sar(async (req, res) => {
    const wav = req.file?.buffer;
    const sesVar = wav?.length > 20000 && wav.toString('latin1', 0, 4) === 'RIFF';
    const ezgi = ezgiHazirla(json(req.body?.ezgi)), soz = String(req.body?.soz || '').slice(0, 400), a = await arsiv();
    const acr = async () => { if (!sesVar || !acrHakki()) return []; gunSayi++; return acrSor(wav, ayar); };
    const [dis, ezgiler] = await Promise.all([acr().catch(e => { console.error('[mırıldan]', e.message); return []; }), ezgi ? ezgiyleBul(a, ezgi) : []]);
    const bulunan = new Map();
    const ekle = (anahtar, sonuc) => { const v = bulunan.get(anahtar); if (!v) bulunan.set(anahtar, sonuc); else { v.puan = Math.min(1, Math.max(v.puan, sonuc.puan) + 0.12); v.iz = v.iz || sonuc.iz; } };
    for (const x of dis) {
      const s = sitede(a, x), p = x.tur === 'kayit' ? Math.max(0.9, x.puan) : x.puan;
      ekle(s ? `s${s.id}` : katla(`${x.title} ${x.artist_name}`), { puan: p, yol: x.tur, ...(s ? kart(s) : { title: x.title, artist_name: x.artist_name, youtube_id: x.youtube_id }) });
    }
    for (const { s, d, iz } of ezgiler) ekle(`s${s.id}`, { puan: Math.min(0.97, 1 - d * 0.52), yol: 'ezgi', iz, ...kart(s) });
    for (const { s, puan, cift } of sozleBul(a.dizin, soz)) ekle(`s${s.id}`, { puan: Math.min(0.96, puan + (cift >= 3 ? 0.12 : 0)), yol: 'soz', ...kart(s) });
    const liste = [...bulunan.values()].sort((x, y) => y.puan - x.puan).slice(0, 6);
    // Ikinciyle arasi aciksa sormadan calinir.
    const kesin = Boolean(liste[0] && liste[0].puan >= 0.78 && (!liste[1] || liste[0].puan - liste[1].puan >= 0.08));
    res.json({ kesin, liste, melodi: acrVar, duyuldu: Boolean(ezgi) || soz.length > 5 });
  }));
  // "Dogru bildi" ya da "ogret": nota cizgisi bu sarkiya yazilir.
  app.post('/api/music/hum/ogren', authMiddleware, sinir, sar(async (req, res) => {
    await hazir();
    const ezgi = ezgiHazirla(req.body?.ezgi), sarki = Number(req.body?.song_id);
    if (!ezgi || !Number.isSafeInteger(sarki)) throw hata(400, 'Ezgi net duyulmadı, kaydedilemedi.');
    const { rows } = await query("SELECT id FROM songs WHERE id=$1 AND status='active'", [sarki]);
    if (!rows.length) throw hata(404, 'Şarkı bulunamadı');
    await query('INSERT INTO hum_prints (song_id,user_id,contour) VALUES ($1,$2,$3::jsonb)', [sarki, req.user.id, JSON.stringify(ezgi)]);
    // Sarki basina son 12, kisi basina bir sarkida son 3 ornek yeter.
    await query('DELETE FROM hum_prints WHERE song_id=$1 AND user_id=$2 AND id NOT IN (SELECT id FROM hum_prints WHERE song_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 3)', [sarki, req.user.id]);
    await query('DELETE FROM hum_prints WHERE song_id=$1 AND id NOT IN (SELECT id FROM hum_prints WHERE song_id=$1 ORDER BY id DESC LIMIT 12)', [sarki]);
    bellekAn = 0;
    res.json({ ok: true });
  }));
  app.post('/api/music/hum/yanlis', authMiddleware, sinir, sar(async (req, res) => {
    await hazir();
    const iz = Number(req.body?.iz);
    if (Number.isSafeInteger(iz)) { await query('UPDATE hum_prints SET wrong=wrong+1 WHERE id=$1', [iz]); bellekAn = 0; }
    res.json({ ok: true });
  }));
}
module.exports = { ezgiHazirla, ezgiUzaklik, ezgiAra, sozDizini, sozleBul, acrSor, registerHum };
