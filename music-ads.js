'use strict';
/* ======================================================================
 * CIGCIG MUZIK REKLAMLARI
 *   Kampanya  : kim, ne icin, hangi tarihler, ne kadar gosterim/butce
 *   Reklam seti: kime (tur, ruh hali, saat, gun, cihaz, yas), ne siklikta
 *   Reklam    : ses + kapak + tiklama adresi
 * Bir reklamin gosterilmesi sirasiyla sunlardan gecer: yayinda mi, hedefe
 * uyuyor mu, kisi basi sinir doldu mu, kampanya temposu onde mi. Kalanlar
 * arasindan onceligine gore agirlikli secilir.
 * Sete baglanmamis eski reklamlar "Genel" sayilir ve calismaya devam eder.
 * ====================================================================== */
const { randomUUID, randomInt } = require('crypto');
const { betaOrnek, saatDilimi, sadeSanatci, kisit } = require('./music-engine');
const { istanbulSaati } = require('./music-service');

const AYAR = { mode: 'interval', interval: 2, random_frequency: 'medium', ad_count: 1, minutes: 20, placement: 'between', daily_cap: 0 };
const GUNLER = ['paz', 'pzt', 'sal', 'çar', 'per', 'cum', 'cmt'];
const DILIMLER = ['sabah', 'öğleden sonra', 'akşam', 'gece'];
const ADIMLAR = { start: 'started_at', q25: 'q25_at', q50: 'q50_at', q75: 'q75_at', complete: 'completed_at', click: 'clicked_at', error: 'error_at' };
const n = (x, y = 0) => { const v = Number(x); return Number.isFinite(v) ? v : y; };

function hedefTemizle(t) {
  const h = t && typeof t === 'object' ? t : {};
  const liste = (x, izin) => [...new Set((Array.isArray(x) ? x : []).map(v => String(v).trim()).filter(v => v && v.length <= 60 && (!izin || izin.includes(v))))].slice(0, 40);
  const yas = v => (v === null || v === undefined || v === '' ? null : kisit(Math.round(n(v)), 13, 99));
  return {
    genres: liste(h.genres), moods: liste(h.moods), dayparts: liste(h.dayparts, DILIMLER), weekdays: liste(h.weekdays, GUNLER),
    devices: liste(h.devices, ['telefon', 'bilgisayar']), artists: liste(h.artists),
    audience: ['all', 'member', 'guest'].includes(h.audience) ? h.audience : 'all', age_min: yas(h.age_min), age_max: yas(h.age_max)
  };
}

/* Bir reklam bu dinleyiciye simdi gosterilebilir mi? Butun engelleri doner;
 * admin denemesi "neden cikmadi" sorusunu bununla yanitlar. */
function uygunluk(a, b, simdi = Date.now()) {
  const red = [], tut = [];
  if (!Number(a.active)) red.push('Reklam kapalı');
  if (a.set_id) {
    if (a.set_status !== 'active') red.push('Reklam seti duraklatılmış');
    if (a.campaign_status !== 'active') red.push('Kampanya duraklatılmış');
    if (a.start_at && new Date(a.start_at).getTime() > simdi) red.push('Kampanya henüz başlamadı');
    if (a.end_at && new Date(a.end_at).getTime() < simdi) red.push('Kampanya süresi bitti');
    if (n(a.goal_impressions) > 0 && n(a.c_toplam) >= n(a.goal_impressions)) red.push('Gösterim hedefi doldu');
    if (n(a.daily_impressions) > 0 && n(a.c_bugun) >= n(a.daily_impressions)) red.push('Kampanyanın günlük sınırı doldu');
    if (n(a.budget_amount) > 0 && n(a.c_harcama) >= n(a.budget_amount)) red.push('Bütçe bitti');
    if (n(a.cap_day) > 0 && n(a.u_gun) >= n(a.cap_day)) red.push(`Kişi başı günlük sınır (${a.cap_day}) doldu`);
    if (n(a.cap_week) > 0 && n(a.u_hafta) >= n(a.cap_week)) red.push(`Kişi başı haftalık sınır (${a.cap_week}) doldu`);
    if (n(a.cap_month) > 0 && n(a.u_ay) >= n(a.cap_month)) red.push(`Kişi başı aylık sınır (${a.cap_month}) doldu`);
    const t = tempo(a, simdi);
    if (t.engel) red.push('Tempo: bugünkü payının önünde');
    const h = hedefTemizle(a.targeting);
    const bak = (l, d, ad) => { if (!l.length) return; if (d && l.includes(d)) tut.push(ad); else red.push(`Hedef dışı: ${ad}`); };
    bak(h.genres, b.genre, 'tür'); bak(h.moods, b.mood, 'ruh hali'); bak(h.dayparts, b.daypart, 'saat'); bak(h.weekdays, b.weekday, 'gün'); bak(h.devices, b.device, 'cihaz');
    if (h.artists.length) { if (h.artists.map(sadeSanatci).includes(sadeSanatci(b.artist))) tut.push('sanatçı'); else red.push('Hedef dışı: sanatçı'); }
    if (h.audience !== 'all' && h.audience !== (b.userId ? 'member' : 'guest')) red.push(h.audience === 'member' ? 'Yalnızca üyelere' : 'Yalnızca misafirlere');
    if (h.age_min || h.age_max) {
      if (b.age === null || b.age === undefined) red.push('Hedef dışı: yaş bilinmiyor');
      else if ((h.age_min && b.age < h.age_min) || (h.age_max && b.age > h.age_max)) red.push('Hedef dışı: yaş');
      else tut.push('yaş');
    }
  }
  return { uygun: red.length === 0, red, tut };
}

/* Tempo: hedef 1000 gosterim / 10 gunse 1. gunun sonunda ~100 olmali.
 * One gecen bekler, geride kalan agirlik kazanir. */
function tempo(a, simdi = Date.now()) {
  if (a.pacing !== 'even' || !(n(a.goal_impressions) > 0) || !a.start_at || !a.end_at) return { oran: null, engel: false, carpan: 1 };
  const bas = new Date(a.start_at).getTime(), son = new Date(a.end_at).getTime();
  const gecen = kisit((simdi - bas) / Math.max(1, son - bas), 0, 1);
  const beklenen = n(a.goal_impressions) * gecen;
  const oran = beklenen > 0 ? n(a.c_toplam) / beklenen : null;
  return { oran, gecen, beklenen, engel: n(a.c_toplam) > beklenen + Math.max(3, n(a.goal_impressions) * 0.02), carpan: oran === null ? 1 : kisit(2 - oran, 0.5, 2.5) };
}

function reklamSec(adaylar, b, { adet = 1, simdi = Date.now(), rng = Math.random } = {}) {
  const uygun = adaylar.map(a => ({ a, ...uygunluk(a, b, simdi) })).filter(x => x.uygun);
  const setler = new Map();
  for (const x of uygun) { const k = x.a.set_id ? String(x.a.set_id) : 'genel'; if (!setler.has(k)) setler.set(k, []); setler.get(k).push(x); }
  const secilen = [];
  const setAgirligi = l => l[0].a.set_id ? kisit(n(l[0].a.set_priority, 5), 1, 10) * tempo(l[0].a, simdi).carpan * (1 + 0.25 * l[0].tut.length) : 3;
  const agirlikli = (l, w) => { const t = l.reduce((x, y) => x + w(y), 0); let r = rng() * t; for (const x of l) { r -= w(x); if (r <= 0) return x; } return l[l.length - 1]; };
  let tur = [...setler.keys()];
  while (secilen.length < adet && setler.size) {
    if (!tur.length) tur = [...setler.keys()]; // her set once bir kez
    const k = agirlikli(tur, x => setAgirligi(setler.get(x)));
    tur = tur.filter(x => x !== k);
    const l = setler.get(k); let x;
    const rot = l[0].a.set_id ? l[0].a.rotation : 'weighted';
    if (rot === 'sequential') {
      const sira = [...l].sort((p, q) => n(p.a.sequence) - n(q.a.sequence) || n(p.a.id) - n(q.a.id));
      const son = [...l].filter(p => p.a.u_son).sort((p, q) => new Date(q.a.u_son) - new Date(p.a.u_son))[0];
      x = son ? sira[(sira.indexOf(son) + 1) % sira.length] : sira[0];
    } else if (rot === 'optimized') {
      // Tiklama + tamamlama basarisina gore ogrenen secim; az gosterilen reklam da sans bulur.
      x = l.map(p => ({ p, d: betaOrnek(1 + n(p.a.ad_click) * 5 + n(p.a.ad_done) * 0.5, 4 + Math.max(0, n(p.a.ad_start) - n(p.a.ad_click)), rng) })).sort((p, q) => q.d - p.d)[0].p;
    } else if (rot === 'weighted') x = agirlikli(l, p => 1 + Math.max(0, n(p.a.priority)) + Math.max(0, n(p.a.boost_points)));
    else x = [...l].sort((p, q) => n(p.a.ad_start) - n(q.a.ad_start) || rng() - 0.5)[0];
    secilen.push(x.a);
    const kalan = l.filter(p => p !== x);
    if (kalan.length) setler.set(k, kalan); else { setler.delete(k); tur = tur.filter(y => y !== k); }
  }
  return secilen;
}

function registerMusicAds(app, { query, pool, authMiddleware, optionalAuth, adminMiddleware, upload, handleUpload, destroyAssets, logAction, isAdFreeUser }) {
  const hata = (status, m) => Object.assign(new Error(m), { status });
  const sar = f => async (req, res) => {
    try { await f(req, res); }
    catch (e) { if (!e.status) console.error('[muzik-reklam]', e.message); if (!res.headersSent) res.status(e.status || 500).json({ error: e.status ? e.message : 'Reklam servisi şu an yanıt veremedi.' }); }
  };
  const sorgu = db => (db ? (t, p) => db.query(t, p) : query);

  async function ayarOku(db) {
    const { rows } = await sorgu(db)("SELECT key,value FROM settings WHERE key LIKE 'music_ad_%'");
    const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
    const tam = (k, v, a, b) => { const x = Number.parseInt(s[k], 10); return Number.isInteger(x) ? kisit(x, a, b) : v; };
    return {
      mode: ['interval', 'random', 'time'].includes(s.music_ad_mode) ? s.music_ad_mode : AYAR.mode,
      interval: tam('music_ad_interval', AYAR.interval, 1, 20),
      random_frequency: ['rare', 'medium', 'frequent'].includes(s.music_ad_random_frequency) ? s.music_ad_random_frequency : AYAR.random_frequency,
      ad_count: tam('music_ad_count', AYAR.ad_count, 1, 10), minutes: tam('music_ad_minutes', AYAR.minutes, 5, 120),
      placement: s.music_ad_placement === 'instant' ? 'instant' : AYAR.placement, daily_cap: tam('music_ad_daily_cap', AYAR.daily_cap, 0, 100)
    };
  }

  // Butun reklamlar + secim icin gereken sayaclar, tek sorguda.
  async function adaylariOku(kisi, db) {
    const { rows } = await sorgu(db)(`
      WITH kisisel AS (SELECT * FROM music_ad_events WHERE started_at > NOW() - INTERVAL '30 days'
                       AND (($1::bigint IS NOT NULL AND user_id=$1::bigint) OR ($1::bigint IS NULL AND $2::text <> '' AND guest_key=$2::text))),
      us AS (SELECT set_id, COUNT(*) FILTER (WHERE started_at > NOW() - INTERVAL '1 day') AS gun, COUNT(*) FILTER (WHERE started_at > NOW() - INTERVAL '7 days') AS hafta, COUNT(*) AS ay FROM kisisel GROUP BY set_id),
      ua AS (SELECT ad_id, MAX(started_at) AS son FROM kisisel GROUP BY ad_id),
      ce AS (SELECT campaign_id, COUNT(*) AS toplam, COUNT(*) FILTER (WHERE started_at >= date_trunc('day', NOW() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul') AS bugun, SUM(cpm)/1000.0 AS harcama
             FROM music_ad_events WHERE started_at IS NOT NULL AND campaign_id IS NOT NULL GROUP BY campaign_id),
      ae AS (SELECT ad_id, COUNT(*) AS baslayan, COUNT(completed_at) AS biten, COUNT(clicked_at) AS tik FROM music_ad_events WHERE started_at > NOW() - INTERVAL '30 days' GROUP BY ad_id)
      SELECT a.*, s.name AS set_name, s.status AS set_status, s.priority AS set_priority, s.rotation, s.pacing, s.cap_day, s.cap_week, s.cap_month, s.targeting, s.free_minutes,
        c.id AS campaign_id, c.name AS campaign_name, c.status AS campaign_status, c.start_at, c.end_at, c.goal_impressions, c.daily_impressions, c.budget_amount, c.cpm,
        COALESCE(us.gun,0)::int AS u_gun, COALESCE(us.hafta,0)::int AS u_hafta, COALESCE(us.ay,0)::int AS u_ay, ua.son AS u_son,
        COALESCE(ce.toplam,0)::int AS c_toplam, COALESCE(ce.bugun,0)::int AS c_bugun, COALESCE(ce.harcama,0)::real AS c_harcama,
        COALESCE(ae.baslayan,0)::int AS ad_start, COALESCE(ae.biten,0)::int AS ad_done, COALESCE(ae.tik,0)::int AS ad_click
      FROM music_ads a LEFT JOIN music_ad_sets s ON s.id=a.set_id LEFT JOIN music_ad_campaigns c ON c.id=s.campaign_id
      LEFT JOIN us ON us.set_id=a.set_id LEFT JOIN ua ON ua.ad_id=a.id LEFT JOIN ce ON ce.campaign_id=c.id LEFT JOIN ae ON ae.ad_id=a.id
      ORDER BY a.id`, [kisi.userId || null, kisi.guest || '']);
    return rows;
  }

  const yasHesapla = d => { if (!d) return null; const t = new Date(d), s = new Date(); let y = s.getFullYear() - t.getFullYear(); if (s < new Date(s.getFullYear(), t.getMonth(), t.getDate())) y--; return y >= 0 && y < 120 ? y : null; };
  async function baglamKur({ user, guest = '', songId, device }, db) {
    const { rows } = songId ? await sorgu(db)('SELECT s.artist_name, t.genre, t.mood FROM songs s LEFT JOIN song_traits t ON t.song_id=s.id WHERE s.id=$1', [songId]) : { rows: [] };
    const saat = istanbulSaati();
    return { userId: user?.id || null, guest, songId: songId || null, artist: rows[0]?.artist_name || '', genre: rows[0]?.genre || '', mood: rows[0]?.mood || '',
      device: device === 'telefon' ? 'telefon' : 'bilgisayar', saat, daypart: saatDilimi(saat),
      weekday: GUNLER[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Istanbul' }).format(new Date()))],
      age: yasHesapla(user?.birth_date) };
  }

  async function olayAc(a, b, db) {
    const token = randomUUID();
    await sorgu(db)(`INSERT INTO music_ad_events (token,ad_id,set_id,campaign_id,user_id,guest_key,song_id,genre,mood,device,hour,cpm)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [token, a.id, a.set_id || null, a.campaign_id || null, b.userId, b.userId ? '' : b.guest, b.songId, b.genre, b.mood, b.device, b.saat, n(a.cpm)]);
    return token;
  }
  const istemciyeVer = (a, token) => ({ id: a.id, title: a.title, site_url: a.site_url, audio_url: a.audio_url, cover_url: a.cover_url, cta_text: a.cta_text || '', imp: token });

  // Uyenin bekleyen reklami yeniden istenirse ayni gosterim kaydi kullanilir.
  async function bekleyenVer(adId, b, db) {
    const { rows } = await sorgu(db)('SELECT a.*, s.campaign_id, c.cpm FROM music_ads a LEFT JOIN music_ad_sets s ON s.id=a.set_id LEFT JOIN music_ad_campaigns c ON c.id=s.campaign_id WHERE a.id=$1 AND a.active=1', [adId]);
    if (!rows.length) return null;
    const { rows: acik } = await sorgu(db)("SELECT token FROM music_ad_events WHERE user_id=$1 AND ad_id=$2 AND completed_at IS NULL AND error_at IS NULL AND created_at > NOW() - INTERVAL '1 day' ORDER BY id DESC LIMIT 1", [b.userId, adId]);
    return istemciyeVer(rows[0], acik[0]?.token || await olayAc(rows[0], b, db));
  }

  async function yeniSec(b, ayar, db) {
    if (ayar.daily_cap > 0) {
      const { rows } = await sorgu(db)("SELECT COUNT(*)::int AS x FROM music_ad_events WHERE started_at > NOW() - INTERVAL '1 day' AND (($1::bigint IS NOT NULL AND user_id=$1::bigint) OR ($1::bigint IS NULL AND guest_key=$2::text))", [b.userId, b.guest]);
      if (rows[0].x >= ayar.daily_cap) return [];
    }
    return reklamSec(await adaylariOku(b, db), b, { adet: ayar.ad_count });
  }

  /* ---------------- Dinleyici uclari ---------------- */
  app.get('/api/music-ads/settings', sar(async (req, res) => res.json(await ayarOku())));

  app.get('/api/music-ads/guest', sar(async (req, res) => {
    const ayar = await ayarOku();
    const g = String(req.query.g || ''), guest = /^[a-zA-Z0-9_-]{8,64}$/.test(g) ? g : '';
    const b = await baglamKur({ guest, songId: Number(req.query.song_id) || null, device: req.query.device });
    const ads = [];
    for (const a of await yeniSec(b, ayar)) ads.push(istemciyeVer(a, await olayAc(a, b)));
    res.json({ ad: ads[0] || null, ads, settings: ayar });
  }));

  app.get('/api/music-ads/pending', authMiddleware, sar(async (req, res) => {
    if (isAdFreeUser(req.user)) return res.json({ ad: null });
    const { rows } = await query('SELECT pending_ad_id FROM music_ad_states WHERE user_id=$1 AND pending_ad_id IS NOT NULL AND (free_until IS NULL OR free_until < NOW())', [req.user.id]);
    if (!rows.length) return res.json({ ad: null });
    res.json({ ad: await bekleyenVer(rows[0].pending_ad_id, await baglamKur({ user: req.user, songId: Number(req.query.song_id) || null, device: req.query.device })) });
  }));

  app.post('/api/music-listens/start', authMiddleware, sar(async (req, res) => {
    const songId = Number(req.body?.song_id);
    if (!Number.isSafeInteger(songId) || songId < 1) throw hata(400, 'Geçerli bir şarkı gerekli.');
    if (!(await query("SELECT id FROM songs WHERE id=$1 AND status='active'", [songId])).rows.length) throw hata(404, 'Müzik bulunamadı.');
    if (isAdFreeUser(req.user)) return res.json({ session_id: null, ad: null });
    if ((await query('SELECT 1 FROM music_ad_listens WHERE user_id=$1 AND song_id=$2 AND listening_date=CURRENT_DATE', [req.user.id, songId])).rows.length) return res.json({ session_id: null, ad: null });
    const eski = (await query(`SELECT id FROM music_listen_sessions WHERE user_id=$1 AND song_id=$2 AND listening_date=CURRENT_DATE AND counted_at IS NULL ORDER BY created_at DESC LIMIT 1`, [req.user.id, songId])).rows[0];
    const id = eski?.id || randomUUID();
    if (!eski) await query('INSERT INTO music_listen_sessions (id,user_id,song_id,last_position_seconds) VALUES ($1,$2,$3,$4)', [id, req.user.id, songId, kisit(n(req.body?.position), 0, 86400)]);
    res.json({ session_id: id, ad: null });
  }));

  app.post('/api/music-listens/:sessionId/heartbeat', authMiddleware, sar(async (req, res) => {
    if (isAdFreeUser(req.user)) return res.json({ ad: null });
    const position = Number(req.body?.position);
    if (!Number.isFinite(position) || position < 0 || position > 86400) throw hata(400, 'Geçersiz oynatma konumu.');
    if (!/^[0-9a-f-]{36}$/i.test(req.params.sessionId)) throw hata(400, 'Geçersiz oturum.');
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const o = (await db.query(`SELECT *, LEAST(30, GREATEST(0, EXTRACT(EPOCH FROM (NOW() - last_ping_at))))::real AS gecen FROM music_listen_sessions
        WHERE id=$1 AND user_id=$2 AND listening_date=CURRENT_DATE FOR UPDATE`, [req.params.sessionId, req.user.id])).rows[0];
      if (!o) throw hata(404, 'Dinleme oturumu bulunamadı.');
      if (o.counted_at) { await db.query('COMMIT'); return res.json({ ad: null }); }
      const ilerleme = position - n(o.last_position_seconds), gecen = n(o.gecen);
      const dinlenen = n(o.listened_seconds) + (req.body?.playing === true && gecen >= 0.5 && ilerleme > 0 && ilerleme <= gecen * 1.75 + 1.5 ? Math.min(gecen, ilerleme) : 0);
      await db.query('UPDATE music_listen_sessions SET last_position_seconds=$1,listened_seconds=$2,last_ping_at=NOW() WHERE id=$3', [position, dinlenen, o.id]);
      let ad = null; const ayar = await ayarOku(db);
      if (dinlenen >= 20) {
        const ilk = await db.query('INSERT INTO music_ad_listens (user_id,song_id,listening_date,listened_seconds) VALUES ($1,$2,CURRENT_DATE,$3) ON CONFLICT DO NOTHING RETURNING song_id', [req.user.id, o.song_id, dinlenen]);
        if (ilk.rows.length) {
          // clock: 30 dakikadan uzun ara yeni oturumdur, sure bastan sayilir.
          const st = (await db.query(`INSERT INTO music_ad_states (user_id,completed_song_count,listening_date,ad_clock_at,updated_at) VALUES ($1,1,CURRENT_DATE,NOW(),NOW())
            ON CONFLICT (user_id) DO UPDATE SET
              completed_song_count=CASE WHEN music_ad_states.listening_date=CURRENT_DATE THEN music_ad_states.completed_song_count+1 ELSE 1 END,
              ad_clock_at=CASE WHEN music_ad_states.ad_clock_at IS NULL OR music_ad_states.updated_at < NOW() - INTERVAL '30 minutes' THEN NOW() ELSE music_ad_states.ad_clock_at END,
              listening_date=CURRENT_DATE,updated_at=NOW()
            RETURNING *, (free_until > NOW()) AS serbest, EXTRACT(EPOCH FROM (NOW()-ad_clock_at))/60 AS dakika`, [req.user.id])).rows[0];
          const b = await baglamKur({ user: req.user, songId: Number(o.song_id), device: req.body?.device }, db);
          if (!st.serbest) {
            if (st.pending_ad_id) ad = await bekleyenVer(st.pending_ad_id, b, db);
            if (!ad) {
              const vakti = ayar.mode === 'random' ? Math.random() < ({ rare: 0.15, medium: 0.3, frequent: 0.5 })[ayar.random_frequency]
                : ayar.mode === 'time' ? n(st.dakika) >= ayar.minutes : Number(st.completed_song_count) >= ayar.interval;
              const secilen = vakti ? await yeniSec(b, ayar, db) : [];
              if (secilen.length) {
                ad = istemciyeVer(secilen[0], await olayAc(secilen[0], b, db));
                await db.query('UPDATE music_ad_states SET pending_ad_id=$1,pending_ad_ids=$2::jsonb,ad_started_at=NULL,completed_song_count=0,updated_at=NOW() WHERE user_id=$3', [ad.id, JSON.stringify(secilen.slice(1).map(x => x.id)), req.user.id]);
              }
            }
          }
        }
        await db.query('UPDATE music_listen_sessions SET counted_at=NOW() WHERE id=$1', [o.id]);
      }
      await db.query('COMMIT');
      res.json({ ad, placement: ayar.placement, listened_seconds: dinlenen, counted: dinlenen >= 20 });
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; } finally { db.release(); }
  }));

  app.post('/api/music-ads/:id/start', authMiddleware, sar(async (req, res) => {
    if (isAdFreeUser(req.user)) return res.json({ ok: true });
    const { rows } = await query('UPDATE music_ad_states SET ad_started_at=COALESCE(ad_started_at,NOW()),updated_at=NOW() WHERE user_id=$1 AND pending_ad_id=$2 RETURNING user_id', [req.user.id, Number(req.params.id) || 0]);
    if (!rows.length) throw hata(403, 'Bu reklam oynatma sıranızda değil.');
    res.json({ ok: true });
  }));

  // Reklam bitti (ya da dosyasi bozuk): siradakine gec. Suresi dolmadan
  // "bitti" denirse kabul edilmez; reklam sunucu tarafinda da atlanamaz.
  async function siradanCikar(req, adId, bozuk) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const st = (await db.query('SELECT *, EXTRACT(EPOCH FROM (NOW()-ad_started_at)) AS gecen FROM music_ad_states WHERE user_id=$1 FOR UPDATE', [req.user.id])).rows[0];
      if (!st || String(st.pending_ad_id) !== String(adId)) throw hata(403, 'Reklam tamamlanamadı.');
      const ad = (await db.query('SELECT a.duration_seconds, s.free_minutes FROM music_ads a LEFT JOIN music_ad_sets s ON s.id=a.set_id WHERE a.id=$1', [adId])).rows[0];
      const gerek = Math.max(2, n(ad?.duration_seconds) * 0.8);
      if (!bozuk && !(n(st.gecen, -1) >= gerek)) throw hata(425, 'Reklam henüz bitmedi.');
      const sira = Array.isArray(st.pending_ad_ids) ? st.pending_ad_ids : [];
      const canli = sira.length ? (await db.query('SELECT id FROM music_ads WHERE id=ANY($1::bigint[]) AND active=1', [sira])).rows.map(r => String(r.id)) : [];
      const duzen = sira.map(String).filter(x => canli.includes(x));
      const serbest = bozuk ? 0 : n(ad?.free_minutes);
      await db.query(`UPDATE music_ad_states SET pending_ad_id=$1,pending_ad_ids=$2::jsonb,ad_started_at=NULL,completed_song_count=0,ad_clock_at=NOW(),
        free_until=CASE WHEN $4::int > 0 THEN NOW() + $4::int * INTERVAL '1 minute' ELSE free_until END, updated_at=NOW() WHERE user_id=$3`,
      [serbest ? null : duzen[0] || null, JSON.stringify(serbest ? [] : duzen.slice(1)), req.user.id, serbest]);
      await db.query('COMMIT');
      return serbest;
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; } finally { db.release(); }
  }
  app.post('/api/music-ads/:id/complete', authMiddleware, sar(async (req, res) => {
    if (isAdFreeUser(req.user)) return res.json({ ok: true });
    res.json({ ok: true, free_minutes: await siradanCikar(req, req.params.id, false) });
  }));
  app.post('/api/music-ads/:id/broken', authMiddleware, sar(async (req, res) => { await siradanCikar(req, req.params.id, true); res.json({ ok: true }); }));

  // Olcum: basladi, %25, %50, %75, bitti, tiklandi. Her adim bir kez yazilir.
  app.post('/api/music-ads/progress', optionalAuth, sar(async (req, res) => {
    const alan = ADIMLAR[req.body?.step], token = String(req.body?.token || '');
    if (!alan || !/^[0-9a-f-]{36}$/i.test(token)) throw hata(400, 'Geçersiz ölçüm.');
    const enAz = { q25: 0.2, q50: 0.4, q75: 0.6, complete: 0.8 }[req.body.step];
    const kosul = enAz ? `AND e.started_at IS NOT NULL AND EXTRACT(EPOCH FROM (NOW()-e.started_at)) >= a.duration_seconds*${enAz}` : (alan === 'clicked_at' ? 'AND e.started_at IS NOT NULL' : '');
    const { rows } = await query(`UPDATE music_ad_events e SET ${alan}=NOW() FROM music_ads a WHERE a.id=e.ad_id AND e.token=$1 AND e.${alan} IS NULL
      AND (e.user_id IS NULL OR e.user_id=$2::bigint) AND e.created_at > NOW() - INTERVAL '1 day' ${kosul} RETURNING e.ad_id`, [token, req.user?.id || null]);
    if (rows.length && alan === 'started_at') await query('UPDATE music_ads SET play_count=play_count+1 WHERE id=$1', [rows[0].ad_id]);
    if (rows.length && alan === 'clicked_at') await query('UPDATE music_ads SET click_count=click_count+1 WHERE id=$1', [rows[0].ad_id]);
    res.json({ ok: true, yazildi: rows.length > 0 });
  }));

  /* ---------------- Admin uclari ---------------- */
  const K = '/api/admin/music-ads';
  const dosya = upload.fields([{ name: 'audio', maxCount: 1 }, { name: 'cover', maxCount: 1 }]);
  const kayit = (req, ne, id, d = '') => logAction(req.adminUser?.username || 'admin', ne, 'music_ad:' + id, String(d).slice(0, 500)).catch(() => {});
  const metin = (v, uzun = 120) => String(v ?? '').trim().slice(0, uzun);
  const tarih = v => { if (!v) return null; const d = new Date(v); if (Number.isNaN(d.getTime())) throw hata(400, 'Tarih geçersiz.'); return d; };
  const adres = v => { const s = metin(v, 500); if (!s) return ''; let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s); } catch { throw hata(400, 'Site adresi geçersiz.'); } if (!['http:', 'https:'].includes(u.protocol)) throw hata(400, 'Site adresi http veya https olmalı.'); return u.href; };

  app.get(K, adminMiddleware, sar(async (req, res) => res.json((await query('SELECT * FROM music_ads ORDER BY boost_points DESC,priority DESC,created_at DESC')).rows)));
  app.get('/api/admin/music-ad-settings', adminMiddleware, sar(async (req, res) => res.json(await ayarOku())));
  app.put('/api/admin/music-ad-settings', adminMiddleware, sar(async (req, res) => {
    const b = req.body || {}, eski = await ayarOku();
    const y = { mode: b.mode ?? eski.mode, interval: b.interval ?? eski.interval, random_frequency: b.random_frequency ?? eski.random_frequency, ad_count: b.ad_count ?? eski.ad_count, minutes: b.minutes ?? eski.minutes, placement: b.placement ?? eski.placement, daily_cap: b.daily_cap ?? eski.daily_cap };
    const tam = (v, a, c) => Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= c;
    if (!['interval', 'random', 'time'].includes(y.mode) || !['rare', 'medium', 'frequent'].includes(y.random_frequency) || !['between', 'instant'].includes(y.placement)
      || !tam(y.interval, 1, 20) || !tam(y.ad_count, 1, 10) || !tam(y.minutes, 5, 120) || !tam(y.daily_cap, 0, 100)) throw hata(400, 'Reklam sıklığı ayarları geçersiz.');
    const anahtar = { ad_count: 'music_ad_count' };
    for (const [k, v] of Object.entries(y)) await query('INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [anahtar[k] || 'music_ad_' + k, String(v)]);
    kayit(req, 'music_ad_settings', 'ayar', JSON.stringify(y));
    res.json(await ayarOku());
  }));

  const OLCU = `COUNT(*) FILTER (WHERE started_at IS NOT NULL)::int AS baslayan, COUNT(q25_at)::int AS q25, COUNT(q50_at)::int AS q50, COUNT(q75_at)::int AS q75,
    COUNT(completed_at)::int AS biten, COUNT(clicked_at)::int AS tik, COUNT(error_at)::int AS bozuk,
    COUNT(DISTINCT COALESCE(user_id::text,NULLIF(guest_key,''))) FILTER (WHERE started_at IS NOT NULL)::int AS erisim,
    COALESCE(SUM(cpm) FILTER (WHERE started_at IS NOT NULL)/1000.0,0)::real AS harcama`;
  app.get(K + '/panel', adminMiddleware, sar(async (req, res) => {
    const gun = kisit(Number.parseInt(req.query.days, 10) || 30, 1, 180);
    const son = "created_at > NOW() - $1::int * INTERVAL '1 day'";
    const grup = alan => query(`SELECT ${alan} AS ad, ${OLCU} FROM music_ad_events WHERE ${son} GROUP BY 1 ORDER BY 2 DESC LIMIT 24`, [gun]);
    const [ayar, kampanya, set, reklam, ozet, onceki, adBazli, gunluk, saat, cihaz, tur, ruh] = await Promise.all([
      ayarOku(), query('SELECT * FROM music_ad_campaigns ORDER BY id DESC'), query('SELECT * FROM music_ad_sets ORDER BY id'),
      adaylariOku({}), query(`SELECT ${OLCU} FROM music_ad_events WHERE ${son}`, [gun]),
      query(`SELECT ${OLCU} FROM music_ad_events WHERE created_at > NOW() - 2*$1::int * INTERVAL '1 day' AND created_at <= NOW() - $1::int * INTERVAL '1 day'`, [gun]),
      query(`SELECT ad_id, ${OLCU} FROM music_ad_events WHERE ${son} GROUP BY ad_id`, [gun]),
      query(`SELECT to_char(g,'YYYY-MM-DD') AS gun, COUNT(e.started_at)::int AS baslayan, COUNT(e.completed_at)::int AS biten, COUNT(e.clicked_at)::int AS tik
        FROM generate_series((NOW() AT TIME ZONE 'Europe/Istanbul')::date - ($1::int-1), (NOW() AT TIME ZONE 'Europe/Istanbul')::date, INTERVAL '1 day') g
        LEFT JOIN music_ad_events e ON (e.started_at AT TIME ZONE 'Europe/Istanbul')::date=g::date GROUP BY g ORDER BY g`, [gun]),
      grup('hour'), grup('device'), grup("COALESCE(NULLIF(genre,''),'bilinmiyor')"), grup("COALESCE(NULLIF(mood,''),'bilinmiyor')")
    ]);
    const tempoOku = new Map(reklam.filter(a => a.campaign_id).map(a => [String(a.campaign_id), { ...tempo({ ...a, pacing: 'even' }), toplam: a.c_toplam, bugun: a.c_bugun, harcama: a.c_harcama }]));
    const olcu = new Map(adBazli.rows.map(r => [String(r.ad_id), r]));
    res.json({
      gun, ayar, ozet: ozet.rows[0], onceki: onceki.rows[0], gunluk: gunluk.rows, saat: saat.rows, cihaz: cihaz.rows, tur: tur.rows, ruh: ruh.rows,
      kampanyalar: kampanya.rows.map(c => ({ ...c, tempo: tempoOku.get(String(c.id)) || null })), setler: set.rows,
      reklamlar: reklam.map(a => ({ id: a.id, portal_code: a.portal_code, set_id: a.set_id, title: a.title, site_url: a.site_url, cta_text: a.cta_text, audio_url: a.audio_url, cover_url: a.cover_url, active: a.active, priority: a.priority, boost_points: a.boost_points, sequence: a.sequence, duration_seconds: a.duration_seconds, play_count: a.play_count, click_count: a.click_count, olcu: olcu.get(String(a.id)) || null })),
      secenekler: { gunler: GUNLER, dilimler: DILIMLER }
    });
  }));

  app.get(K + '/simulate', adminMiddleware, sar(async (req, res) => {
    const q = req.query; let user = null;
    if (q.user) { const { rows } = await query('SELECT id, username, birth_date, is_vip, is_plus FROM users WHERE lower(username)=lower($1)', [String(q.user).replace(/^@/, '').trim()]); if (!rows.length) throw hata(404, 'Bu adda kullanıcı yok.'); user = rows[0]; }
    const b = await baglamKur({ user, device: q.device });
    if (q.genre) b.genre = String(q.genre); if (q.mood) b.mood = String(q.mood); if (q.artist) b.artist = String(q.artist);
    if (q.hour !== undefined && q.hour !== '') { b.saat = kisit(n(q.hour), 0, 23); b.daypart = saatDilimi(b.saat); }
    if (!user && q.age) b.age = n(q.age);
    const adaylar = await adaylariOku({ userId: user?.id });
    const say = {}; for (let i = 0; i < 1000; i++) { const s = reklamSec(adaylar, b)[0]; if (s) say[s.id] = (say[s.id] || 0) + 1; }
    res.json({ baglam: b, muaf: isAdFreeUser(user), liste: adaylar.map(a => { const u = uygunluk(a, b); return { id: a.id, title: a.title, set: a.set_name || 'Genel', kampanya: a.campaign_name || '', ...u, olasilik: (say[a.id] || 0) / 1000 }; }).sort((x, y) => y.olasilik - x.olasilik || x.red.length - y.red.length) });
  }));

  const DURUM = ['active', 'paused'];
  function kampanyaOku(b) {
    const v = { name: metin(b.name), advertiser: metin(b.advertiser), objective: ['bilinirlik', 'tiklama', 'dinletme'].includes(b.objective) ? b.objective : 'bilinirlik', status: DURUM.includes(b.status) ? b.status : 'paused',
      start_at: tarih(b.start_at), end_at: tarih(b.end_at), goal_impressions: Math.round(kisit(n(b.goal_impressions), 0, 1e9)), daily_impressions: Math.round(kisit(n(b.daily_impressions), 0, 1e9)),
      budget_amount: kisit(n(b.budget_amount), 0, 1e9), cpm: kisit(n(b.cpm), 0, 1e6), notes: metin(b.notes, 1000) };
    if (!v.name) throw hata(400, 'Kampanya adı zorunlu.');
    if (v.start_at && v.end_at && v.end_at <= v.start_at) throw hata(400, 'Bitiş, başlangıçtan sonra olmalı.');
    return v;
  }
  function setOku(b) {
    const v = { name: metin(b.name), status: DURUM.includes(b.status) ? b.status : 'active', priority: Math.round(kisit(n(b.priority, 5), 1, 10)), rotation: ['even', 'optimized', 'sequential'].includes(b.rotation) ? b.rotation : 'even',
      pacing: b.pacing === 'fast' ? 'fast' : 'even', cap_day: Math.round(kisit(n(b.cap_day, 5), 0, 50)), cap_week: Math.round(kisit(n(b.cap_week), 0, 200)), cap_month: Math.round(kisit(n(b.cap_month), 0, 500)),
      free_minutes: Math.round(kisit(n(b.free_minutes), 0, 120)), targeting: JSON.stringify(hedefTemizle(b.targeting)) };
    if (!v.name) throw hata(400, 'Set adı zorunlu.');
    return v;
  }
  const ekle = async (tablo, v) => { const k = Object.keys(v); return (await query(`INSERT INTO ${tablo} (${k.join(',')}) VALUES (${k.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, Object.values(v))).rows[0]; };
  const degistir = async (tablo, id, v) => { const k = Object.keys(v); const r = (await query(`UPDATE ${tablo} SET ${k.map((x, i) => `${x}=$${i + 1}`).join(',')}, updated_at=NOW() WHERE id=$${k.length + 1} RETURNING *`, [...Object.values(v), Number(id) || 0])).rows[0]; if (!r) throw hata(404, 'Kayıt bulunamadı.'); return r; };

  app.post(K + '/campaigns', adminMiddleware, sar(async (req, res) => { const r = await ekle('music_ad_campaigns', kampanyaOku(req.body || {})); kayit(req, 'music_campaign_create', r.id, r.name); res.json(r); }));
  app.put(K + '/campaigns/:id', adminMiddleware, sar(async (req, res) => { const r = await degistir('music_ad_campaigns', req.params.id, kampanyaOku(req.body || {})); kayit(req, 'music_campaign_update', r.id, r.name); res.json(r); }));
  app.put(K + '/campaigns/:id/status', adminMiddleware, sar(async (req, res) => { if (!DURUM.includes(req.body?.status)) throw hata(400, 'Durum geçersiz.'); const r = await degistir('music_ad_campaigns', req.params.id, { status: req.body.status }); kayit(req, 'music_campaign_status', r.id, r.status); res.json(r); }));
  // Silinen kampanyanin reklamlari "Genel"e duser; hedefsiz yayina girmesin diye once kapatilir.
  app.delete(K + '/campaigns/:id', adminMiddleware, sar(async (req, res) => {
    const id = Number(req.params.id) || 0;
    await query('UPDATE music_ads SET active=0, updated_at=NOW() WHERE set_id IN (SELECT id FROM music_ad_sets WHERE campaign_id=$1)', [id]);
    const { rowCount } = await query('DELETE FROM music_ad_campaigns WHERE id=$1', [id]); if (!rowCount) throw hata(404, 'Kampanya bulunamadı.');
    kayit(req, 'music_campaign_delete', id); res.json({ ok: true });
  }));
  app.post(K + '/sets', adminMiddleware, sar(async (req, res) => {
    const c = Number(req.body?.campaign_id) || 0;
    if (!(await query('SELECT 1 FROM music_ad_campaigns WHERE id=$1', [c])).rows.length) throw hata(400, 'Kampanya bulunamadı.');
    const r = await ekle('music_ad_sets', { campaign_id: c, ...setOku(req.body) }); kayit(req, 'music_ad_set_create', r.id, r.name); res.json(r);
  }));
  app.put(K + '/sets/:id', adminMiddleware, sar(async (req, res) => { const r = await degistir('music_ad_sets', req.params.id, setOku(req.body || {})); kayit(req, 'music_ad_set_update', r.id, r.name); res.json(r); }));
  app.delete(K + '/sets/:id', adminMiddleware, sar(async (req, res) => {
    const id = Number(req.params.id) || 0;
    await query('UPDATE music_ads SET active=0, updated_at=NOW() WHERE set_id=$1', [id]);
    const { rowCount } = await query('DELETE FROM music_ad_sets WHERE id=$1', [id]); if (!rowCount) throw hata(404, 'Set bulunamadı.');
    kayit(req, 'music_ad_set_delete', id); res.json({ ok: true });
  }));

  async function reklamAlanlari(b, eski = {}) {
    const al = (k, v) => (b[k] === undefined ? v : b[k]);
    let set = al('set_id', eski.set_id ?? null); set = set === '' || set === null || set === 'null' ? null : Number(set);
    if (set && !(await query('SELECT 1 FROM music_ad_sets WHERE id=$1', [set])).rows.length) throw hata(400, 'Reklam seti bulunamadı.');
    const v = { title: metin(al('title', eski.title)), site_url: adres(al('site_url', eski.site_url)), cta_text: metin(al('cta_text', eski.cta_text), 30), set_id: set,
      priority: Math.round(kisit(n(al('priority', eski.priority)), 0, 1000)), boost_points: Math.round(kisit(n(al('boost_points', eski.boost_points)), 0, 1e6)), sequence: Math.round(kisit(n(al('sequence', eski.sequence)), 0, 999)),
      duration_seconds: Math.round(kisit(n(al('duration_seconds', eski.duration_seconds)), 0, 600)), active: b.active === undefined ? n(eski.active, 1) : (b.active === true || b.active === 'true' || b.active === '1' || b.active === 1 ? 1 : 0) };
    if (!v.title) throw hata(400, 'Reklam başlığı zorunlu.');
    return v;
  }
  app.post(K, adminMiddleware, dosya, sar(async (req, res) => {
    if (!req.files?.audio?.[0]) throw hata(400, 'Ses dosyası zorunlu.');
    const v = await reklamAlanlari(req.body || {});
    v.audio_url = await handleUpload(req.files.audio[0]); v.cover_url = req.files?.cover?.[0] ? await handleUpload(req.files.cover[0]) : '';
    do { v.portal_code = String(randomInt(100000, 1000000)); } while ((await query('SELECT 1 FROM music_ads WHERE portal_code=$1', [v.portal_code])).rows.length);
    const r = await ekle('music_ads', v); kayit(req, 'music_ad_create', r.id, r.title); res.json(r);
  }));
  app.put(K + '/:id', adminMiddleware, dosya, sar(async (req, res) => {
    const eski = (await query('SELECT * FROM music_ads WHERE id=$1', [Number(req.params.id) || 0])).rows[0]; if (!eski) throw hata(404, 'Reklam bulunamadı.');
    const v = await reklamAlanlari(req.body || {}, eski);
    if (req.files?.audio?.[0]) v.audio_url = await handleUpload(req.files.audio[0]);
    if (req.files?.cover?.[0]) v.cover_url = await handleUpload(req.files.cover[0]);
    res.json(await degistir('music_ads', eski.id, v)); kayit(req, 'music_ad_update', eski.id, v.title);
  }));
  app.delete(K + '/:id', adminMiddleware, sar(async (req, res) => {
    const { rows } = await query('SELECT * FROM music_ads WHERE id=$1', [Number(req.params.id) || 0]); if (!rows.length) throw hata(404, 'Müzik reklamı bulunamadı.');
    await destroyAssets([{ url: rows[0].audio_url }, { url: rows[0].cover_url }]);
    await query('DELETE FROM music_ads WHERE id=$1', [rows[0].id]); kayit(req, 'music_ad_delete', rows[0].id, rows[0].title); res.json({ ok: true });
  }));
}
module.exports = { registerMusicAds, reklamSec, uygunluk, tempo, hedefTemizle };
