'use strict';
/* Arkadasin su an ne dinliyor? (canli)
 *
 * Bilgi YALNIZCA bellekte ve yalnizca baglanti acikken durur: gecmise
 * yazilmaz. Sarki durunca, sekme kapaninca, internet kopunca ya da istemci
 * nabiz gondermeyi birakinca kendiliginden silinir.
 *
 * Kime gosterilir: karsilikli takiplesen (arkadas) ve birbirini engellememis
 * kisilere. "Dinledigim gorunsun" kapaliysa ya da kisi cevrimici durumunu
 * gizlediyse hic kimseye. */
const NABIZ_OMRU = 75000;      // istemci 25 sn'de bir nabiz atar
const DURMA_PAYI = 1500;       // sarki gecislerindeki kisa sessizlik yanip sonmesin
const DEGISIM_PAYI = 300;

const GORUNUR = `COALESCE(u.is_deleted,0)=0 AND COALESCE(u.banned,0)=0 AND COALESCE(u.show_listening,1)=1
  AND COALESCE((SELECT d.show_online_status FROM dm_user_settings d WHERE d.user_id=u.id),1)=1`;
const ARKADAS = (a, b) => `EXISTS (SELECT 1 FROM follows f1 WHERE f1.follower_id=${a} AND f1.following_id=${b} AND f1.status='accepted')
  AND EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id=${b} AND f2.following_id=${a} AND f2.status='accepted')
  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=${a} AND b.blocked_id=${b}) OR (b.blocker_id=${b} AND b.blocked_id=${a}))`;

function createMusicLive({ io, query, nabizOmru = NABIZ_OMRU }) {
  const canli = new Map();      // userId -> Map(socketId -> { songId, at })
  const yayinlanan = new Map(); // userId -> { songId, kime: Set }
  const zaman = new Map();      // userId -> timer
  const sarki = new Map();      // songId -> slug (kucuk onbellek)

  function calan(userId) {
    const m = canli.get(userId); if (!m) return null;
    let son = null; const simdi = Date.now();
    for (const [id, x] of m) { if (simdi - x.at > nabizOmru) m.delete(id); else if (!son || x.at > son.at) son = x; }
    if (!m.size) canli.delete(userId);
    return son ? son.songId : null;
  }
  async function slugBul(songId) {
    if (sarki.has(songId)) return sarki.get(songId);
    const { rows } = await query("SELECT slug FROM songs WHERE id=$1 AND status='active'", [songId]);
    if (sarki.size > 500) sarki.clear();
    if (rows.length) sarki.set(songId, rows[0].slug);
    return rows[0]?.slug || null;
  }
  const kisiVer = u => ({ id: Number(u.id), username: u.username, nickname: u.nickname || '', avatar: u.avatar_removed ? '' : (u.avatar || '') });

  async function yayinla(userId) {
    const once = yayinlanan.get(userId);
    const songId = calan(userId);
    let slug = null, kisi = null, kime = [];
    if (songId) {
      slug = await slugBul(songId);
      const { rows } = slug ? await query(`SELECT u.id,u.username,u.nickname,u.avatar,u.avatar_removed FROM users u WHERE u.id=$1 AND ${GORUNUR}`, [userId]) : { rows: [] };
      if (rows.length) {
        kisi = kisiVer(rows[0]);
        kime = (await query(`SELECT f.following_id AS id FROM follows f WHERE f.follower_id=$1 AND ${ARKADAS('$1', 'f.following_id')}`, [userId])).rows.map(r => Number(r.id));
      }
    }
    const yeni = new Set(kime);
    // Artik gormemesi gerekenlere (durdu, gizledi, engelledi) "bitti" denir.
    for (const id of once?.kime || []) if (!yeni.has(id)) io.to(`user:${id}`).emit('dinleme:arkadas', { user_id: userId, song: null });
    for (const id of yeni) io.to(`user:${id}`).emit('dinleme:arkadas', { user_id: userId, user: kisi, song: { id: songId, slug } });
    if (yeni.size) yayinlanan.set(userId, { songId, kime: yeni }); else yayinlanan.delete(userId);
  }
  function planla(userId, bekle) {
    clearTimeout(zaman.get(userId));
    zaman.set(userId, setTimeout(() => {
      zaman.delete(userId);
      yayinla(userId).catch(e => console.error('[canli-dinleme]', e.message));
    }, bekle));
  }
  function cikar(userId, socketId) {
    const m = canli.get(userId); if (!m || !m.delete(socketId)) return;
    if (!m.size) canli.delete(userId);
    planla(userId, DURMA_PAYI);
  }

  // Bir kisinin su an dinleyen arkadaslari.
  async function liste(userId) {
    const aktif = [...canli.keys()].filter(id => id !== userId && calan(id));
    if (!aktif.length) return [];
    const { rows } = await query(`SELECT u.id,u.username,u.nickname,u.avatar,u.avatar_removed FROM users u
      WHERE u.id = ANY($2::bigint[]) AND ${GORUNUR} AND ${ARKADAS('$1::bigint', 'u.id')}`, [userId, aktif]);
    const l = [];
    for (const u of rows) { const songId = calan(Number(u.id)); const slug = songId && await slugBul(songId); if (slug) l.push({ user_id: Number(u.id), user: kisiVer(u), song: { id: songId, slug } }); }
    return l;
  }

  function bagla(socket) {
    const userId = Number(socket.data.user.id);
    let pencere = 0, adet = 0, sonListe = 0;
    socket.on('dinleme:durum', v => {
      const simdi = Date.now();
      if (simdi - pencere > 10000) { pencere = simdi; adet = 0; }
      const songId = Number(v?.song_id);
      if (v?.playing !== true || !Number.isSafeInteger(songId) || songId < 1) return cikar(userId, socket.id);
      if (++adet > 30) return; // sel korumasi; "durdu" bilgisi her zaman islenir
      if (!canli.has(userId)) canli.set(userId, new Map());
      const m = canli.get(userId), once = m.get(socket.id)?.songId;
      m.set(socket.id, { songId, at: simdi });
      if (once !== songId || yayinlanan.get(userId)?.songId !== songId) planla(userId, DEGISIM_PAYI);
    });
    socket.on('dinleme:liste', async cevap => {
      if (typeof cevap !== 'function') return;
      if (Date.now() - sonListe < 1000) return cevap(null);
      sonListe = Date.now();
      try { cevap(await liste(userId)); } catch (e) { console.error('[canli-dinleme]', e.message); cevap(null); }
    });
    socket.on('disconnect', () => cikar(userId, socket.id));
  }
  // Nabzi kesilenleri (uyuyan telefon, kopan ag) temizle.
  const supurge = setInterval(() => {
    for (const userId of [...yayinlanan.keys()]) if (calan(userId) !== yayinlanan.get(userId).songId && !zaman.has(userId)) planla(userId, 0);
  }, 10000);
  supurge.unref?.();
  return { bagla, liste, tazele: userId => planla(Number(userId), 0) };
}

function registerMusicLive(app, { io, query, authMiddleware }) {
  const canli = createMusicLive({ io, query });
  app.get('/api/me/music-privacy', authMiddleware, async (req, res) => {
    try {
      const { rows } = await query(`SELECT COALESCE(u.show_listening,1)=1 AS acik, COALESCE((SELECT show_online_status FROM dm_user_settings WHERE user_id=u.id),1)=1 AS cevrimici FROM users u WHERE u.id=$1`, [req.user.id]);
      res.json({ show_listening: rows[0]?.acik !== false, show_online_status: rows[0]?.cevrimici !== false });
    } catch (e) { console.error('[canli-dinleme]', e.message); res.status(500).json({ error: 'Ayar okunamadı.' }); }
  });
  app.put('/api/me/music-privacy', authMiddleware, async (req, res) => {
    if (typeof req.body?.show_listening !== 'boolean') return res.status(400).json({ error: 'Geçersiz ayar.' });
    try {
      await query('UPDATE users SET show_listening=$1 WHERE id=$2', [req.body.show_listening ? 1 : 0, req.user.id]);
      canli.tazele(req.user.id); // arkadaslarda aninda kaybolsun / gorunsun
      res.json({ show_listening: req.body.show_listening });
    } catch (e) { console.error('[canli-dinleme]', e.message); res.status(500).json({ error: 'Ayar kaydedilemedi.' }); }
  });
  return canli;
}
module.exports = { registerMusicLive, createMusicLive };
