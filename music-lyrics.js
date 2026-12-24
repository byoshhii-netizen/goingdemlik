'use strict';
/* Otomatik sarki sozleri: LRCLIB'den satir satir zamanli soz bulur.
 * Ust yarisi saf islevlerdir (baslik ayiklama, eslesme puani, LRC okuma);
 * alt yarisi onbellek tablosu ve uclardir. */

const katla = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' ve ').replace(/['’`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Basliktaki "(Official Video)", "[4K]", "| Lyrics" gibi ekler sarki adi degildir.
const EK = /\b(official|video|videosu|clip|klip|klibi|audio|lyrics?|lirik|sozleri|sozlu|visuali[sz]er|mv|m v|hd|hq|4k|8k|uhd|1080p|720p|remaster(?:ed)?|remastered \d+|subtitles?|subtitulado|altyazili|ceviri|translation|full version|orijinal|original|originale|dir by|prod|teaser|premiere|yeni|new|explicit|clean|teledysk|karaoke|alternatif|album version|radio edit|\d+ version|version \d+)\b/;
const ESTRUMANTAL = /\b(instrumental|enstrumantal|enstrumental|fon muzigi|beat only|type beat|no vocals?|piano version|8d ambient)\b/;
const HIZ = /\b(slowed|sped up|speed up|nightcore|yavaslatilmis|hizlandirilmis|reverb)\b/;
const YAVAS = /\b(slowed|yavaslatilmis)\b/;
const HIZLI = /\b(sped up|speed up|nightcore|hizlandirilmis)\b/;
const SURUM = /\b(remix|live|canli|acoustic|akustik|cover|konser|concert|mashup|slowed|sped up|speed up|nightcore|reverb|unplugged|session|yavaslatilmis|hizlandirilmis)\b/g;

function sade(baslik) {
  let s = String(baslik || '').normalize('NFC').replace(/[“”„«»]/g, '"');
  s = s.replace(/[([{【]([^)\]}】]*)[)\]}】]/g, (tam, ic, yer) => (EK.test(katla(ic)) || HIZ.test(katla(ic)) || /\b(ft|feat|featuring)\b/.test(katla(ic)) ? (yer > 2 ? ' | ' : ' ') : tam));
  s = s.split(/\s[|｜•;](?:\s|$)|\s\/\/\s|｜/)[0];
  s = s.replace(/\s(ft|feat|featuring)\.?\s.*$/i, ' ').replace(/#\S+/g, ' ');
  // Sonda parantezsiz kalan ekler: "Sarki Official Video"
  for (let onceki = ''; onceki !== s;) {
    onceki = s;
    s = s.replace(/[\s\-–—,]+(official|video|music video|clip|klip|audio|lyrics?|sözleri|hd|hq|4k|mv|visualizer|slowed|reverb|\+)\s*$/i, '');
  }
  return s.replace(/^["\s]+|["\s]+$/g, '').replace(/\s+/g, ' ').trim();
}
const sanatciSade = s => String(s || '').replace(/\s*-\s*Topic\s*$/i, '').replace(/VEVO\s*$/i, '').replace(/\b(official|resmi|channel|kanalı|müzik|music|records)\b/gi, ' ').replace(/\s+/g, ' ').trim() || String(s || '').trim();

// Bir kaydin hangi "sanatci + sarki" ikilileriyle aranacagi, en olasidan baslayarak.
function ikililer(baslik, sanatci) {
  const konu = /-\s*Topic\s*$/i.test(String(sanatci || '')), kanal = sanatciSade(sanatci), ad = sade(baslik);
  const liste = [];
  const ekle = (a, t) => { a = a.trim(); t = sade(t); if (t && !liste.some(x => katla(x.sanatci) === katla(a) && katla(x.sarki) === katla(t))) liste.push({ sanatci: a, sarki: t }); };
  if (konu) ekle(kanal, ad);
  const parca = ad.split(/\s+[-–—:~]\s+|\s\/\s|(?<=\S)\s*[–—]\s+/).map(x => x.trim()).filter(Boolean);
  if (parca.length >= 2) {
    ekle(parca[0], parca.slice(1).join(' - '));
    if (parca.length > 2) ekle(parca[0], parca[1]);
    ekle(parca[1], parca[0]);
  }
  const tirnak = ad.match(/^(.{2,60}?)\s*"([^"]{2,80})"/);
  if (tirnak) ekle(tirnak[1], tirnak[2]);
  ekle(kanal, ad);
  return liste.slice(0, 5);
}

function benzer(a, b) {
  const x = katla(a), y = katla(b);
  if (!x || !y) return 0;
  if (x === y || x.replace(/ /g, '') === y.replace(/ /g, '')) return 1;
  const p = new Set(x.split(' ')), q = new Set(y.split(' '));
  let ortak = 0; p.forEach(k => { if (q.has(k)) ortak++; });
  const dice = (2 * ortak) / (p.size + q.size);
  // "Molchat Doma" ile "Molchat Doma (Молчат Дома)", "Клетка" ile "Клетка (Kletka, Cage)"
  const kucuk = Math.min(p.size, q.size), parantez = [a, b].some(v => /[([]/.test(String(v)));
  return parantez && ortak === kucuk && Math.max(p.size, q.size) - kucuk <= 4 ? Math.max(dice, 0.86) : dice;
}
const surumler = s => new Set(katla(s).match(SURUM) || []);

/* Kayit bu sarki mi? 0 = degil. Sure de tutuyorsa zamanlamaya guvenilir. */
function puanla(kayit, { baslik, sanatci, sure }) {
  if (!kayit || (!kayit.syncedLyrics && !kayit.plainLyrics)) return null;
  const kayitAdi = sade(kayit.trackName), tamMetin = ` ${katla(`${baslik} ${sanatciSade(sanatci)}`)} `;
  let enIyi = 0;
  for (const i of ikililer(baslik, sanatci)) {
    const ad = Math.max(benzer(i.sarki, kayitAdi), benzer(i.sarki, kayit.trackName));
    if (ad < 0.75) continue;
    let kisi = benzer(i.sanatci, kayit.artistName);
    // "Sezen Aksu, Tarkan" ya da kanal adinda gecmeyen ama baslikta yazan sanatci
    const parcalar = String(kayit.artistName || '').split(/,|&|\bfeat\.?|\bft\.?|\bx\b|;/i).map(katla).filter(p => p.length > 1);
    if (kisi < 0.9 && parcalar.some(p => tamMetin.includes(` ${p} `) && !katla(i.sarki).includes(p))) kisi = 0.9;
    if (kisi < 0.6) continue;
    enIyi = Math.max(enIyi, ad * 0.6 + kisi * 0.4);
  }
  if (enIyi < 0.75) return null;
  // Remix ile asil surum ayni sozleri tasisa da zamani tutmaz.
  const a = surumler(baslik), b = surumler(`${kayit.trackName} ${kayit.albumName || ''}`);
  const surumFarki = [...a].filter(x => !b.has(x)).length + [...b].filter(x => !a.has(x)).length;
  let fark = sure && Number(kayit.duration) ? Math.abs(Number(kayit.duration) - sure) : null;
  // Hizi degistirilmis surumde uzunlugun tesadufen tutmasi bir sey gostermez:
  // satirlar ancak hiz oraniyla yeniden olceklenirse sarkiya oturur.
  const hizi = m => (YAVAS.test(m) ? 'yavas' : HIZLI.test(m) ? 'hizli' : '');
  const sarkiHizi = hizi(katla(baslik)), kayitHizi = hizi(katla(kayit.trackName));
  const zamanli = Boolean(kayit.syncedLyrics);
  let zaman = 'yok', oran = 1;
  if (zamanli) {
    if (sarkiHizi !== kayitHizi) {
      const o = !kayitHizi && sure && Number(kayit.duration) ? sure / Number(kayit.duration) : 0;
      if (sarkiHizi === 'yavas' ? o >= 1.07 && o <= 1.42 : o >= 0.62 && o <= 0.95) { oran = o; zaman = 'tahmin'; fark = 0; }
    } else if (fark === null) zaman = surumFarki ? 'yok' : 'tahmin';
    else if (fark <= 3) zaman = 'kesin';
    else if (fark <= 7 && !surumFarki) zaman = 'tahmin';
  }
  const puan = enIyi + { kesin: 1, tahmin: 0.45, yok: 0 }[zaman] - Math.min(0.35, (fark ?? 5) / 60) - surumFarki * 0.05 + (zamanli ? 0.05 : 0);
  return { puan, eslesme: enIyi, zaman, oran, fark };
}

/* Ayni sarkinin arsivde onlarca kaydi olur ve bir kismi yanlis zamanlidir.
 * Birbirini dogrulayan kayitlar one gecer, tek basina kalan geriye duser. */
function uzlas(sirali) {
  const ilk = sirali[0];
  if (!ilk || ilk.zaman === 'yok') return sirali;
  const grup = sirali.filter(x => x.zaman === ilk.zaman && x.eslesme >= ilk.eslesme - 0.1).slice(0, 40);
  if (grup.length < 3) return sirali;
  const saatler = grup.map(x => { const m = new Map(); for (const p of lrcOku(x.kayit.syncedLyrics)) { const k = katla(p.text); if (k && !m.has(k)) m.set(k, p.start * x.oran); } return m; });
  const uyusur = (a, b) => {
    const d = []; a.forEach((t, k) => { if (b.has(k)) d.push(Math.abs(t - b.get(k))); });
    return d.length >= 3 && d.sort((x, y) => x - y)[d.length >> 1] <= 0.9;
  };
  grup.forEach((x, i) => { x.onay = saatler.filter((s, j) => j !== i && uyusur(saatler[i], s)).length; });
  const puan = x => x.puan + 0.12 * Math.min(5, x.onay || 0);
  grup.sort((a, b) => puan(b) - puan(a));
  return [...grup, ...sirali.filter(x => !grup.includes(x))];
}

function lrcOku(lrc) {
  const satir = []; let kaydir = 0;
  for (const ham of String(lrc || '').split(/\r?\n/)) {
    const of = ham.match(/^\s*\[offset:\s*([+-]?\d+)\]/i);
    if (of) { kaydir = Number(of[1]) / 1000; continue; }
    const damga = [...ham.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!damga.length) continue;
    // Ayni satir nakaratta tekrar ediyorsa birden cok damgasi olabilir.
    const metin = ham.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    for (const d of damga) satir.push({ start: Math.max(0, Number(d[1]) * 60 + Number(d[2]) + (d[3] ? Number(d[3].padEnd(3, '0')) / 1000 : 0) - kaydir), text: metin });
  }
  satir.sort((a, b) => a.start - b.start);
  // Bos satir sozun bittigi andir: onceki satirin sonunu belirler, ekranda ara muzik olur.
  return satir.map((s, i) => ({ start: +s.start.toFixed(2), end: +(satir[i + 1]?.start ?? s.start + 6).toFixed(2), text: s.text.slice(0, 500) }))
    .filter(s => s.text && s.end > s.start).slice(0, 2000);
}


/* ======================= Sunucu tarafi ======================= */
const ALGORITMA = 2;             // eslestirme degisince artar: eski otomatik kayitlar acildikca yenilenir
const TAZELE_GUN = 14;            // bulunamayan soz bu kadar gun sonra yeniden aranir
const ARALIK_MS = 900;            // LRCLIB art arda istekte 429 veriyor: istekler siraya girer
const bekle = ms => new Promise(r => setTimeout(r, ms));

function registerLyrics(app, { query, optionalAuth, adminMiddleware, hasAdminPermission, logAction, taban = process.env.LRCLIB_URL || 'https://lrclib.net' }) {
  const hazir = (async () => {
    await query(`CREATE TABLE IF NOT EXISTS song_lyrics_auto (
      song_id BIGINT PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'yok',
      segments JSONB NOT NULL DEFAULT '[]'::jsonb,
      plain TEXT NOT NULL DEFAULT '',
      timing TEXT NOT NULL DEFAULT 'yok',
      source TEXT NOT NULL DEFAULT 'lrclib',
      source_id BIGINT, source_title TEXT NOT NULL DEFAULT '', source_artist TEXT NOT NULL DEFAULT '', source_duration REAL,
      song_duration REAL,
      offset_ms INTEGER NOT NULL DEFAULT 0,
      hidden SMALLINT NOT NULL DEFAULT 0,
      locked SMALLINT NOT NULL DEFAULT 0,
      checked_at TIMESTAMP NOT NULL DEFAULT NOW())`);
    await query('ALTER TABLE song_lyrics_auto ADD COLUMN IF NOT EXISTS algoritma SMALLINT NOT NULL DEFAULT 0');
  });
  let tablo = null;
  const tabloHazir = () => (tablo = tablo || hazir().catch(e => { tablo = null; throw e; }));

  /* --- ayarlar --- */
  let ayarBellek = null, ayarAn = 0;
  async function ayarOku() {
    if (ayarBellek && Date.now() - ayarAn < 30000) return ayarBellek;
    const { rows } = await query("SELECT value FROM settings WHERE key='music_lyrics'");
    let d = {}; try { d = JSON.parse(rows[0]?.value || '{}'); } catch { /* bozuksa varsayilan */ }
    ayarBellek = { otomatik: d.otomatik !== false, manuel: d.manuel !== false }; ayarAn = Date.now();
    return ayarBellek;
  }
  async function ayarYaz(y) {
    const a = { ...await ayarOku() };
    for (const k of ['otomatik', 'manuel']) if (typeof y[k] === 'boolean') a[k] = y[k];
    await query("INSERT INTO settings (key,value) VALUES ('music_lyrics',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(a)]);
    ayarBellek = a; ayarAn = Date.now();
    return a;
  }

  /* --- LRCLIB: tek sira, aralikli istek, 429'da bekleyip yeniden dener --- */
  let sira = Promise.resolve(), siradaki = 0, serbest = 0;
  function iste(yol, param) {
    if (siradaki >= 60) return Promise.reject(Object.assign(new Error('Söz servisi yoğun.'), { gecici: true }));
    siradaki++;
    const is = sira.then(async () => {
      for (let deneme = 0; ; deneme++) {
        const kalan = serbest - Date.now(); if (kalan > 0) await bekle(kalan);
        serbest = Date.now() + ARALIK_MS;
        let y;
        try {
          y = await fetch(`${taban}${yol}${param ? '?' + new URLSearchParams(param) : ''}`, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'CigCig/1.0 (https://cigcig.xyz)' } });
        } catch (e) { if (deneme >= 1) throw Object.assign(new Error('Söz servisine ulaşılamadı.'), { gecici: true }); continue; }
        if (y.status === 404) return null;
        if (y.ok) return y.json();
        if (deneme >= 3) throw Object.assign(new Error(`Söz servisi yanıt vermedi (${y.status}).`), { gecici: true });
        const bekleme = Math.min(30, Number(y.headers.get('retry-after')) || 4 * 2 ** deneme);
        serbest = Date.now() + (y.status === 429 ? bekleme * 1000 : 1500);
      }
    }).finally(() => { siradaki--; });
    sira = is.catch(() => {});
    return is;
  }

  /* Butun adaylar, en iyisi basta. Iyi bir eslesme cikinca aramayi kisa keser. */
  async function adaylar(sarki, { hepsi = false } = {}) {
    const bilgi = { baslik: sarki.title, sanatci: sarki.artist_name, sure: Number(sarki.sure) || 0 };
    const bulunan = new Map();
    const kat = liste => { for (const k of Array.isArray(liste) ? liste : []) { const p = puanla(k, bilgi); if (p && !bulunan.has(k.id)) bulunan.set(k.id, { kayit: k, ...p }); } };
    const sirala = () => uzlas([...bulunan.values()].sort((a, b) => b.puan - a.puan));
    const ikili = ikililer(sarki.title, sarki.artist_name);
    for (const i of ikili.slice(0, 3)) {
      kat(await iste('/api/search', { track_name: i.sarki, artist_name: i.sanatci }));
      if (!hepsi && sirala()[0]?.zaman === 'kesin') return sirala();
    }
    if (!bulunan.size || hepsi || sirala()[0].zaman === 'yok') kat(await iste('/api/search', { q: `${ikili[0].sanatci} ${ikili[0].sarki}` }));
    return sirala();
  }
  const olcekle = (parcalar, oran) => (oran === 1 ? parcalar : parcalar.map(p => ({ ...p, start: +(p.start * oran).toFixed(2), end: +(p.end * oran).toFixed(2) })));

  async function yaz(id, d) {
    await query(`INSERT INTO song_lyrics_auto (song_id,status,segments,plain,timing,source,source_id,source_title,source_artist,source_duration,song_duration,locked,offset_ms,checked_at,algoritma)
      VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,NOW(),${ALGORITMA})
      ON CONFLICT (song_id) DO UPDATE SET status=EXCLUDED.status, segments=EXCLUDED.segments, plain=EXCLUDED.plain, timing=EXCLUDED.timing,
        source=EXCLUDED.source, source_id=EXCLUDED.source_id, source_title=EXCLUDED.source_title, source_artist=EXCLUDED.source_artist,
        source_duration=EXCLUDED.source_duration, song_duration=EXCLUDED.song_duration, locked=EXCLUDED.locked, offset_ms=0, checked_at=NOW(), algoritma=EXCLUDED.algoritma`,
    [id, d.status, JSON.stringify(d.segments || []), String(d.plain || '').slice(0, 20000), d.timing || 'yok', d.source || 'lrclib', d.source_id || null,
      String(d.source_title || '').slice(0, 300), String(d.source_artist || '').slice(0, 300), d.source_duration || null, d.song_duration || null, d.locked ? 1 : 0]);
  }
  function kayittan(k, secim, sure, kilit = false) {
    const parcalar = secim.zaman === 'yok' ? [] : olcekle(lrcOku(k.syncedLyrics), secim.oran);
    const plain = String(k.plainLyrics || lrcOku(k.syncedLyrics).map(p => p.text).join('\n')).trim();
    return { status: parcalar.length ? 'zamanli' : plain ? 'duz' : 'yok', segments: parcalar, plain, timing: parcalar.length ? secim.zaman : 'yok', source: 'lrclib', source_id: k.id,
      source_title: k.trackName, source_artist: k.artistName, source_duration: k.duration, song_duration: sure, locked: kilit };
  }

  const suren = new Map(); // ayni sarki icin tek arama
  function ara(sarki) {
    if (suren.has(sarki.id)) return suren.get(sarki.id);
    const is = (async () => {
      const sure = Number(sarki.sure) || null;
      const enIyi = ESTRUMANTAL.test(katla(sarki.title)) ? null : (await adaylar(sarki))[0];
      await yaz(sarki.id, enIyi ? kayittan(enIyi.kayit, enIyi, sure) : { status: 'yok', song_duration: sure });
    })().finally(() => suren.delete(sarki.id));
    suren.set(sarki.id, is);
    return is;
  }

  const parcaOku = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = []; } } return Array.isArray(v) ? v : []; };
  const satirOku = async id => (await query('SELECT * FROM song_lyrics_auto WHERE song_id=$1', [id])).rows[0];
  const kaydirilmis = o => { const k = (Number(o.offset_ms) || 0) / 1000; return parcaOku(o.segments).map(p => ({ start: Math.max(0, +(p.start + k).toFixed(2)), end: Math.max(0, +(p.end + k).toFixed(2)), text: p.text })).filter(p => p.end > p.start); };

  async function sozler(slug, sureParam) {
    await tabloHazir();
    const { rows } = await query("SELECT id,title,artist_name,lyrics,lyrics_timed,duration_seconds FROM songs WHERE slug=$1 AND status='active'", [slug]);
    const s = rows[0];
    if (!s) return null;
    const ayar = await ayarOku(), gelen = Number(sureParam);
    s.sure = Number(s.duration_seconds) || (gelen >= 15 && gelen <= 7200 ? gelen : 0);
    const cevap = { otomatik: null, elle: null };
    if (ayar.manuel) {
      const zamanli = parcaOku(s.lyrics_timed), metin = String(s.lyrics || '').trim();
      if (zamanli.length || metin) cevap.elle = { zamanli, metin };
    }
    if (!ayar.otomatik) return cevap;
    let o = await satirOku(s.id);
    const eski = o && Date.now() - new Date(o.checked_at).getTime() > TAZELE_GUN * 864e5;
    const eskiYontem = o && o.source === 'lrclib' && Number(o.algoritma) < ALGORITMA;
    // Sure sonradan ogrenildiyse dogru surum bir kez daha secilir.
    if (!o || (!Number(o.locked) && ((o.status === 'yok' && eski) || eskiYontem || (!o.song_duration && s.sure && o.status !== 'yok')))) {
      const is = ara(s);
      const sonuc = await Promise.race([is.then(() => 'tamam', () => 'hata'), bekle(7000).then(() => 'suruyor')]);
      if (sonuc === 'suruyor') { cevap.bekliyor = true; return cevap; }
      o = await satirOku(s.id);
      if (!o) { cevap.bekliyor = true; return cevap; }
    }
    if (Number(o.hidden) !== 1 && o.status !== 'yok') cevap.otomatik = { zamanli: kaydirilmis(o), metin: o.plain, zaman: o.timing, kaynak: o.source };
    return cevap;
  }

  const sar = isle => async (req, res) => { try { await isle(req, res); } catch (e) { if (!e.kod && !e.gecici) console.error('[sozler]', e.message); res.status(e.kod || (e.gecici ? 503 : 500)).json({ error: e.kod || e.gecici ? e.message : 'İşlem tamamlanamadı.' }); } };
  const hata = (kod, mesaj) => Object.assign(new Error(mesaj), { kod });

  app.get('/api/songs/:slug/sozler', optionalAuth, sar(async (req, res) => {
    const c = await sozler(req.params.slug, req.query.sure);
    if (!c) throw hata(404, 'Şarkı bulunamadı');
    res.set('Cache-Control', 'no-store');
    res.json(c);
  }));
  // Eski surum acik kalan sekmeler icin.
  app.get('/api/songs/:slug/auto-lyrics', optionalAuth, sar(async (req, res) => {
    const c = await sozler(req.params.slug, 0);
    if (!c) throw hata(404, 'Şarkı bulunamadı');
    res.json({ lyrics_timed: c.otomatik?.zamanli || [], lyrics: c.otomatik?.metin || '', source: c.otomatik?.kaynak || 'none' });
  }));

  /* ---------------- Admin ---------------- */
  const yetki = (req, res, next) => adminMiddleware(req, res, () => {
    if (req.adminUser?.isSuperAdmin || hasAdminPermission(req.adminUser?.permissions, 'can_manage_music_filter')) return next();
    return res.status(403).json({ error: 'Müzik algoritması yetkin yok.' });
  });
  const sarkiAl = async id => {
    await tabloHazir();
    const { rows } = await query("SELECT id,title,artist_name,audio_url,youtube_id,duration_seconds AS sure FROM songs WHERE id=$1 AND status='active'", [Number(id) || 0]);
    if (!rows.length) throw hata(404, 'Şarkı bulunamadı');
    return rows[0];
  };
  const kunye = o => o && ({ status: o.status, timing: o.timing, source: o.source, source_id: o.source_id, source_title: o.source_title, source_artist: o.source_artist,
    source_duration: o.source_duration, offset_ms: o.offset_ms, hidden: o.hidden, locked: o.locked, satirlar: kaydirilmis(o), metin: o.plain });

  app.get('/api/admin/lyrics', yetki, sar(async (req, res) => {
    await tabloHazir();
    const q = String(req.query.q || '').trim().slice(0, 80);
    const f = { zamanli: "AND o.status='zamanli'", tahmin: "AND o.status='zamanli' AND o.timing='tahmin'", duz: "AND o.status='duz'", yok: "AND o.status='yok'", aranmadi: 'AND o.song_id IS NULL', elle: "AND COALESCE(s.lyrics,'')<>''", gizli: 'AND o.hidden=1' }[req.query.filter] || '';
    const sadeSql = x => `translate(lower(translate(${x},'İI','iı')),'çğıöşü','cgiosu')`;
    const [ayar, say, liste] = await Promise.all([ayarOku(),
      query(`SELECT COUNT(*)::int AS toplam, COUNT(*) FILTER (WHERE o.status='zamanli')::int AS zamanli, COUNT(*) FILTER (WHERE o.status='duz')::int AS duz,
          COUNT(*) FILTER (WHERE o.status='yok')::int AS yok, COUNT(*) FILTER (WHERE o.song_id IS NULL)::int AS aranmadi, COUNT(*) FILTER (WHERE COALESCE(s.lyrics,'')<>'')::int AS elle
        FROM songs s LEFT JOIN song_lyrics_auto o ON o.song_id=s.id WHERE s.status='active'`),
      query(`SELECT s.id, s.title, s.artist_name, s.cover_url, s.youtube_id, s.duration_seconds, (COALESCE(s.lyrics,'')<>'') AS elle, o.status, o.timing, o.source, o.hidden, o.offset_ms, COUNT(*) OVER()::int AS toplam
        FROM songs s LEFT JOIN song_lyrics_auto o ON o.song_id=s.id
        WHERE s.status='active' ${f} AND ($1='' OR ${sadeSql("s.title||' '||s.artist_name")} LIKE '%'||${sadeSql('$1')}||'%')
        ORDER BY s.play_count DESC, s.id LIMIT 25 OFFSET $2`, [q, Math.max(0, Number(req.query.offset) || 0)])]);
    res.json({ ayar, sayi: say.rows[0], toplam: liste.rows[0]?.toplam || 0, liste: liste.rows.map(({ toplam, ...r }) => r), sesten: Boolean(process.env.OPENAI_API_KEY) });
  }));
  app.put('/api/admin/lyrics/settings', yetki, sar(async (req, res) => {
    const ayar = await ayarYaz(req.body || {});
    await Promise.resolve(logAction(req.adminUser.username, 'lyrics_settings', 'music_lyrics', JSON.stringify(ayar))).catch(() => {});
    res.json({ ok: true, ayar });
  }));
  // Aranmamis sarkilari teker teker isler; ekran acik oldugu surece yeniden cagrilir.
  app.post('/api/admin/lyrics/scan', yetki, sar(async (req, res) => {
    await tabloHazir();
    const { rows } = await query(`SELECT s.id,s.title,s.artist_name,s.duration_seconds AS sure,COUNT(*) OVER()::int AS kalan FROM songs s LEFT JOIN song_lyrics_auto o ON o.song_id=s.id
      WHERE s.status='active' AND o.song_id IS NULL ORDER BY s.play_count DESC, s.id LIMIT 3`);
    let bulunan = 0;
    for (const s of rows) { await ara(s); if ((await satirOku(s.id))?.status !== 'yok') bulunan++; }
    res.json({ ok: true, islenen: rows.length, bulunan, kalan: Math.max(0, (rows[0]?.kalan || 0) - rows.length) });
  }));
  app.get('/api/admin/lyrics/:id', yetki, sar(async (req, res) => {
    const s = await sarkiAl(req.params.id);
    res.json({ sarki: s, otomatik: kunye(await satirOku(s.id)) || null, sesten: Boolean(process.env.OPENAI_API_KEY) && !s.youtube_id && Boolean(s.audio_url) });
  }));
  app.get('/api/admin/lyrics/:id/adaylar', yetki, sar(async (req, res) => {
    const s = await sarkiAl(req.params.id), q = String(req.query.q || '').trim().slice(0, 120);
    // Elle arama: puana takilmadan ne bulunduysa gosterilir, secimi yonetici yapar.
    const liste = q ? (await iste('/api/search', { q }) || []).map(kayit => ({ kayit })) : await adaylar(s, { hepsi: true });
    res.json({ liste: liste.slice(0, 15).map(({ kayit: k, zaman }) => ({ id: k.id, ad: k.trackName, sanatci: k.artistName, album: k.albumName || '', sure: k.duration, zamanli: Boolean(k.syncedLyrics), zaman: zaman || '', fark: Number(s.sure) ? Math.round(k.duration - s.sure) : null })) });
  }));
  app.post('/api/admin/lyrics/:id/sec', yetki, sar(async (req, res) => {
    const s = await sarkiAl(req.params.id), kaynak = Number(req.body?.source_id);
    if (!Number.isSafeInteger(kaynak) || kaynak < 1) throw hata(400, 'Geçersiz seçim.');
    const k = await iste(`/api/get/${kaynak}`);
    if (!k) throw hata(404, 'Bu söz kaydı artık yok.');
    const fark = Number(s.sure) ? Math.abs(k.duration - s.sure) : null;
    await yaz(s.id, kayittan(k, { zaman: fark !== null && fark <= 3 ? 'kesin' : 'tahmin', oran: 1 }, Number(s.sure) || null, true));
    res.json({ ok: true, otomatik: kunye(await satirOku(s.id)) });
  }));
  app.post('/api/admin/lyrics/:id/ara', yetki, sar(async (req, res) => {
    const s = await sarkiAl(req.params.id);
    await ara(s);
    res.json({ ok: true, otomatik: kunye(await satirOku(s.id)) });
  }));
  app.put('/api/admin/lyrics/:id', yetki, sar(async (req, res) => {
    const s = await sarkiAl(req.params.id), b = req.body || {};
    if (b.offset_ms !== undefined) {
      const o = Math.round(Number(b.offset_ms));
      if (!Number.isFinite(o) || Math.abs(o) > 120000) throw hata(400, 'Kaydırma en fazla 120 saniye olabilir.');
      await query('UPDATE song_lyrics_auto SET offset_ms=$1, locked=1 WHERE song_id=$2', [o, s.id]);
    }
    if (typeof b.hidden === 'boolean') await query('UPDATE song_lyrics_auto SET hidden=$1 WHERE song_id=$2', [b.hidden ? 1 : 0, s.id]);
    res.json({ ok: true, otomatik: kunye(await satirOku(s.id)) || null });
  }));
  // LRCLIB'de olmayan, siteye yuklenmis ses dosyalari: sozler sesten cikarilir.
  app.post('/api/admin/lyrics/:id/ses', yetki, sar(async (req, res) => {
    if (!process.env.OPENAI_API_KEY) throw hata(503, 'Sunucuda OPENAI_API_KEY tanımlı değil.');
    const s = await sarkiAl(req.params.id);
    if (s.youtube_id || !/^https:\/\/res\.cloudinary\.com\//.test(String(s.audio_url || ''))) throw hata(400, 'Bu yalnızca siteye yüklenmiş ses dosyalarında çalışır.');
    const ses = await fetch(s.audio_url, { signal: AbortSignal.timeout(60000) });
    if (!ses.ok) throw hata(502, 'Ses dosyası alınamadı.');
    const veri = await ses.arrayBuffer();
    if (veri.byteLength > 25 * 1024 * 1024) throw hata(400, 'Ses dosyası 25 MB’tan büyük.');
    const form = new FormData();
    form.append('file', new Blob([veri], { type: ses.headers.get('content-type') || 'audio/mpeg' }), 'sarki.mp3');
    form.append('model', 'whisper-1'); form.append('response_format', 'verbose_json'); form.append('timestamp_granularities[]', 'segment');
    const y = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(180000) });
    const c = await y.json().catch(() => ({}));
    if (!y.ok) throw hata(502, c.error?.message || 'Sözler sesten çıkarılamadı.');
    const segments = (c.segments || []).map(p => ({ start: +Number(p.start).toFixed(2), end: +Number(p.end).toFixed(2), text: String(p.text || '').trim().slice(0, 500) })).filter(p => p.text && p.end > p.start);
    if (!segments.length) throw hata(422, 'Seste söz bulunamadı.');
    await yaz(s.id, { status: 'zamanli', segments, plain: segments.map(p => p.text).join('\n'), timing: 'kesin', source: 'ses', song_duration: Number(s.sure) || null, locked: true });
    res.json({ ok: true, otomatik: kunye(await satirOku(s.id)) });
  }));

  return { ayarOku };
}

module.exports = { katla, sade, sanatciSade, ikililer, benzer, puanla, uzlas, lrcOku, registerLyrics };
