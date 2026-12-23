/* Muzik Algoritmasi ve Muzik Reklamlari yonetim ekranlari.
 * admin.js'ten once yuklenir; onun yardimcilarini (adminApi, escHtml, toast,
 * showModal, hideModal, ccConfirm, adminToken) calisma aninda kullanir. */

/* ===================== Ortak parcalar ===================== */
const MZ_RENK = { mood: '#338ced', tur: '#e76624', duygu: '#00a888', sanatci: '#d28e05', ortak: '#e24d8b', kisisel: '#0aac23', kalite: '#9887ef', tazelik: '#eb6263' };
const MZ_RUH = { sakin: 'Sakin', huzunlu: 'Hüzünlü', romantik: 'Romantik', neseli: 'Neşeli', enerjik: 'Enerjik', epik: 'Epik', nostaljik: 'Nostaljik', karanlik: 'Karanlık', ofkeli: 'Öfkeli', 'nötr': 'Bilinmiyor' };
const MZ_TUR = { pop: 'Pop', rock: 'Rock', rap: 'Rap', elektronik: 'Elektronik', arabesk: 'Arabesk', halk: 'Halk müziği', sanat: 'Sanat müziği', 'marş': 'Marş', klasik: 'Klasik', soundtrack: 'Oyun ve film', jazz: 'Caz', slow: 'Slow', 'konuşma': 'Müzik değil', 'diğer': 'Bilinmiyor', bilinmiyor: 'Bilinmiyor' };
const mzSayi = n => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
const mzYuzde = (n, b = 0) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '–' : '%' + (Number(n) * 100).toLocaleString('tr-TR', { maximumFractionDigits: b, minimumFractionDigits: 0 }));
const mzPara = n => (Number(n) || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });
const mzGunAdi = g => new Date(g + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
const mzTarih = d => (d ? new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const mzYerelTarih = d => { if (!d) return ''; const t = new Date(d); return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const mzRuh = m => MZ_RUH[m] || m || 'Bilinmiyor';
const mzTur = t => MZ_TUR[t] || t || 'Bilinmiyor';

function mzKpi(ad, deger, simdi, once, { iyiYon = 1, yuzdePuan = false, alt = '' } = {}) {
  let fark = '';
  const a = Number(simdi), b = Number(once);
  if (Number.isFinite(a) && Number.isFinite(b) && once !== null && b > 0) {
    const d = yuzdePuan ? (a - b) * 100 : (a / b - 1) * 100;
    if (Math.abs(d) >= 0.5) {
      const iyi = d * iyiYon > 0;
      fark = `<em class="mz-fark ${iyi ? 'is-iyi' : 'is-kotu'}"><i class="fas fa-arrow-${d > 0 ? 'up' : 'down'}"></i> ${Math.abs(d).toLocaleString('tr-TR', { maximumFractionDigits: 0 })}${yuzdePuan ? ' puan' : '%'}</em>`;
    } else fark = '<em class="mz-fark">değişmedi</em>';
  }
  return `<div class="cc-kpi"><span>${ad}</span><strong>${deger}</strong>${fark || (alt ? `<em class="mz-fark">${alt}</em>` : '')}</div>`;
}
function mzSekmeler(liste, etkin) {
  return `<div class="mz-sekmeler" role="tablist">${liste.map(([id, ad, simge]) => `<button type="button" role="tab" class="mz-sekme${id === etkin ? ' is-active' : ''}" aria-selected="${id === etkin}" data-sekme="${id}"><i class="fas ${simge}"></i> ${ad}</button>`).join('')}</div>`;
}
// Telefonda sekmeler kayar; secili olan gorunur kalsin.
function mzSekmeGoster(main) { const k = main.querySelector('.mz-sekmeler'), e = k?.querySelector('.is-active'); if (e) k.scrollLeft = e.offsetLeft - (k.clientWidth - e.offsetWidth) / 2; }
function mzGunSecici(gun) {
  return `<div class="cc-seg" role="group" aria-label="Dönem">${[[7, '7 gün'], [30, '30 gün'], [90, '90 gün']].map(([g, a]) => `<button type="button" data-gun="${g}" class="${g === gun ? 'is-active' : ''}" aria-pressed="${g === gun}">${a}</button>`).join('')}</div>`;
}
const mzBos = (metin, simge = 'fa-inbox') => `<div class="cc-empty"><i class="fas ${simge}"></i>${metin}</div>`;

/* Yatay cubuk listesi: ad, cubuk, deger. */
function mzCubuklar(satirlar, { renk = '#338ced', bicim = mzSayi, alt = null } = {}) {
  if (!satirlar.length) return mzBos('Bu dönemde veri yok.');
  const ust = Math.max(1e-9, ...satirlar.map(s => s.deger));
  return `<div class="mz-cubuklar">${satirlar.map(s => `<div class="mz-cubuk" title="${escHtml(s.ad)}: ${escHtml(bicim(s.deger))}">
    <span class="mz-cubuk-ad">${escHtml(s.ad)}</span><span class="mz-cubuk-yol"><i style="width:${(s.deger / ust) * 100}%;background:${s.renk || renk}"></i></span>
    <b>${escHtml(bicim(s.deger))}</b>${alt ? `<small>${escHtml(alt(s))}</small>` : ''}</div>`).join('')}</div>`;
}

/* Zaman grafigi: tek eksen, imlecle okunur, altinda tablo gorunumu. */
function mzGrafik(kutu, { etiketler, seriler, tur = 'cizgi', bicim = mzSayi, yukseklik = 200, ust = null }) {
  const W = Math.max(280, kutu.clientWidth || 640), H = yukseklik, sol = 44, sag = 12, tepe = 12, dip = 24;
  const n = etiketler.length, enUst = ust || Math.max(1, ...seriler.flatMap(s => s.veri));
  const guzel = ust || (() => { const k = 10 ** Math.floor(Math.log10(enUst)); return [1, 2, 2.5, 5, 10].map(m => m * k).find(v => v >= enUst); })();
  const y = v => tepe + (H - tepe - dip) * (1 - v / guzel), genis = W - sol - sag;
  const x = i => (tur === 'cubuk' ? sol + genis * ((i + 0.5) / n) : sol + (n === 1 ? genis / 2 : genis * (i / (n - 1))));
  const her = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(genis / 70))));
  const cizgiler = [0, 0.5, 1].map(o => `<line x1="${sol}" x2="${W - sag}" y1="${y(guzel * o)}" y2="${y(guzel * o)}" class="mz-izgara"/><text x="${sol - 8}" y="${y(guzel * o) + 4}" text-anchor="end">${escHtml(bicim(guzel * o))}</text>`).join('');
  const xler = etiketler.map((e, i) => (i % her === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${tur !== 'cubuk' && i === 0 ? 'start' : 'middle'}">${escHtml(e)}</text>` : '')).join('');
  let govde = '';
  if (tur === 'cubuk') {
    const g = Math.max(2, Math.min(24, genis / n - 2));
    govde = seriler[0].veri.map((v, i) => { const yy = y(v), h = H - dip - yy; if (h < 0.5) return ''; const r = Math.min(4, g / 2, h); const x0 = x(i) - g / 2; return `<path d="M${x0} ${H - dip}V${yy + r}Q${x0} ${yy} ${x0 + r} ${yy}H${x0 + g - r}Q${x0 + g} ${yy} ${x0 + g} ${yy + r}V${H - dip}Z" fill="${seriler[0].renk}"/>`; }).join('');
  } else govde = seriler.map(s => `<polyline points="${s.veri.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" fill="none" stroke="${s.renk}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
  kutu.classList.add('mz-grafik');
  kutu.innerHTML = `${seriler.length > 1 ? `<div class="mz-aciklama">${seriler.map(s => `<span><i style="background:${s.renk}"></i>${s.ad}</span>`).join('')}</div>` : ''}
    <div class="mz-tuval"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escHtml(seriler.map(s => s.ad).join(', '))}">${cizgiler}${xler}${govde}<g class="mz-imlec" visibility="hidden"><line y1="${tepe}" y2="${H - dip}"/>${seriler.map(s => `<circle r="4.5" fill="${s.renk}"/>`).join('')}</g></svg><div class="mz-ipucu" hidden></div></div>
    <details class="mz-tablo"><summary>Tablo olarak gör</summary><div class="mz-tablo-ic"><table><thead><tr><th></th>${seriler.map(s => `<th>${s.ad}</th>`).join('')}</tr></thead><tbody>${etiketler.map((e, i) => `<tr><td>${escHtml(e)}</td>${seriler.map(s => `<td>${escHtml(bicim(s.veri[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  const svg = kutu.querySelector('svg'), im = kutu.querySelector('.mz-imlec'), ip = kutu.querySelector('.mz-ipucu');
  const goster = olay => {
    const k = svg.getBoundingClientRect(), px = (olay.clientX - k.left) * (W / k.width);
    const i = Math.min(n - 1, Math.max(0, tur === 'cubuk' ? Math.floor(((px - sol) / genis) * n) : Math.round(((px - sol) / genis) * (n - 1))));
    im.setAttribute('visibility', 'visible'); im.querySelector('line').setAttribute('x1', x(i)); im.querySelector('line').setAttribute('x2', x(i));
    im.querySelectorAll('circle').forEach((c, j) => { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(seriler[j].veri[i])); });
    ip.hidden = false;
    ip.innerHTML = `<b>${escHtml(etiketler[i])}</b>${seriler.map(s => `<span><i style="background:${s.renk}"></i>${s.ad}<strong>${escHtml(bicim(s.veri[i]))}</strong></span>`).join('')}`;
    ip.style.left = Math.min(Math.max(0, x(i) * (k.width / W) - ip.offsetWidth / 2), k.width - ip.offsetWidth) + 'px';
  };
  svg.addEventListener('pointermove', goster); svg.addEventListener('pointerdown', goster);
  svg.addEventListener('pointerleave', () => { im.setAttribute('visibility', 'hidden'); ip.hidden = true; });
}

/* ===================== MUZIK ALGORITMASI ===================== */
const mzD = { sekme: 'genel', gun: 30, veri: null, taslak: null, sarki: { q: '', filtre: '', sayfa: 0 }, deneme: { user: '', song: null, hour: '', mood: '', skipped: [] } };
const MZ_AGIRLIK = [
  ['mood', 'Ruh hali', 'Şarkının hissi oturuma ya da zevke uyuyor mu'],
  ['tur', 'Tür', 'Aynı müzik türü'],
  ['duygu', 'Enerji ve olumluluk', 'Aynı ruh hali içinde bile ne kadar yakın'],
  ['ortak', 'Ortak dinleyiş', 'Bunu dinleyen ve playlistine koyanlar başka ne dinliyor'],
  ['sanatci', 'Sanatçı', 'Sevilen ya da az önce çalan sanatçı'],
  ['kisisel', 'Kişisel geçmiş', 'Bitirdiği, beğendiği, playlistine eklediği şarkılar'],
  ['kalite', 'Genel tutulma', 'Dinleyicilerin ilk saniyelerde geçmediği şarkılar'],
  ['tazelik', 'Yenilik', 'Son üç haftada eklenenlere küçük destek']
];
const MZ_AYAR = [
  ['Oturum ve bağlam', 'fa-headphones', [
    ['oturum', 'Şu an çalana bağlılık', 'Yüksekse sıradaki şarkı çalana, düşükse uzun vadeli zevke yaslanır', '%'],
    ['turSadakati', 'Tür sadakati', 'Farklı türe atlamanın cezası. Türküden sonra rap gelmesini bu engeller', '%'],
    ['zaman', 'Günün saati', 'Kişi geceleri daha sakin dinliyorsa geceleri sakinleşir', '%']]],
  ['Sıralama', 'fa-arrow-down-wide-short', [
    ['gecis', 'Yumuşak geçiş', 'Ardışık şarkılar arasında ani enerji sıçramasını azaltır', '%'],
    ['sanatciAralik', 'Sanatçı aralığı', 'Aynı sanatçı en az bu kadar şarkı sonra gelir', ' şarkı'],
    ['tekrarDakika', 'Tekrar etmeme süresi', 'Yeni çalan bir şarkı bu süre dolmadan önerilmez', ' dk'],
    ['cesitlilik', 'Çeşitlilik', 'Son bir haftada çok çalanları geri atar, çalmayanlara sıra verir', '%'],
    ['erkenGecCeza', 'Geçilen şarkının cezası', 'İlk saniyelerde geçilen şarkı ne kadar geriye düşer', '%']]],
  ['Keşif ve öğrenme', 'fa-compass', [
    ['kesif', 'Keşif oranı', 'Her 100 öneriden kaçı, kişinin hiç duymadığı bir şarkı', '%'],
    ['basariSaniye', 'Başarı eşiği', 'Bu kadar dinlenen öneri tutmuş sayılır', ' sn']]]
];
const MZ_ANAHTAR = [
  ['enabled', 'Öneri motoru', 'Kapalıysa “Bana göre” en çok dinlenenleri gösterir'],
  ['akilliSiradaki', 'Akıllı sıradaki şarkı', 'Karışık modda sıradakini motor seçer. Playlistin dışına hiç çıkmaz'],
  ['ogrenme', 'Sonuçlardan öğren', 'Tutan yönteme kendiliğinden daha çok yer verir'],
  ['komsuTahmin', 'Etiketsizleri tahmin et', 'Türü bilinmeyen şarkıyı, birlikte dinlendiklerinden tahmin eder'],
  ['azTekrar', 'Az tekrarlı karıştırma', 'Playlist karıştırırken yeni çalanları arkaya atar']
];
const MZ_HAZIR = {
  dengeli: ['Dengeli', 'Varsayılan ayar', null],
  yakin: ['Yakın dur', 'Çalana çok benzeyen, sürprizsiz', { mood: 45, tur: 40, duygu: 20, ortak: 20, kisisel: 15, kalite: 5, sanatci: 15, oturum: 85, turSadakati: 90, kesif: 4, gecis: 60 }],
  kesif: ['Keşfe açık', 'Yeni şarkı ve sanatçı ağırlıklı', { mood: 30, tur: 15, ortak: 40, kisisel: 5, sanatci: 5, tazelik: 20, oturum: 50, turSadakati: 40, kesif: 28 }],
  his: ['Hisse göre', 'Tür değişebilir, his değişmez', { mood: 60, tur: 10, duygu: 35, ortak: 20, kisisel: 15, turSadakati: 25, gecis: 75, oturum: 70 }]
};
const MZ_HAVUZ = { ortak: ['Ortak dinleyiş', 'Benzer dinleyicilerin seçimi'], benzer: ['Benzer his ve tür', 'Etiketi yakın şarkılar'], sanatci: ['Sanatçı', 'Sevilen sanatçının diğer şarkıları'], zevk: ['Kendi geçmişi', 'Daha önce sevip dinledikleri'], kesif: ['Keşif', 'Hiç duymadığı şarkılar'] };

async function renderMusicAlgorithm(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  mzD.veri = await adminApi('/music-engine?days=' + mzD.gun);
  if (!mzD.taslak) mzD.taslak = { ...mzD.veri.ayar };
  mzAlgoCiz(main);
}
const mzDegistiMi = () => Object.keys(mzD.veri.ayar).some(k => mzD.veri.ayar[k] !== mzD.taslak[k]);

function mzAlgoCiz(main) {
  const v = mzD.veri;
  main.innerHTML = `<div class="cc-page mz">
    <header class="cc-hero"><div class="cc-hero-icon"><i class="fas fa-wave-square"></i></div>
      <div class="cc-hero-text"><h1>Müzik algoritması</h1><p>Sıradaki şarkıyı ve “Bana göre” listesini seçen motor. ${v.ayar.enabled ? '<span class="cc-pill cc-pill--on"><i class="fas fa-circle"></i> Çalışıyor</span>' : '<span class="cc-pill cc-pill--danger"><i class="fas fa-circle"></i> Kapalı</span>'}</p></div>
      ${mzGunSecici(mzD.gun)}</header>
    ${mzSekmeler([['genel', 'Genel bakış', 'fa-chart-line'], ['ayar', 'Ayarlar', 'fa-sliders'], ['deneme', 'Canlı deneme', 'fa-flask'], ['etiket', 'Şarkı etiketleri', 'fa-tags'], ['sozler', 'Şarkı sözleri', 'fa-align-left'], ['ogrenme', 'Öğrenme', 'fa-brain']], mzD.sekme)}
    <div class="mz-govde" id="mz-govde"></div></div>`;
  main.querySelectorAll('[data-sekme]').forEach(b => b.addEventListener('click', () => { mzD.sekme = b.dataset.sekme; mzAlgoCiz(main); }));
  main.querySelectorAll('[data-gun]').forEach(b => b.addEventListener('click', () => { mzD.gun = Number(b.dataset.gun); renderMusicAlgorithm(main).catch(e => toast(e.message, 'error')); }));
  mzSekmeGoster(main);
  const g = main.querySelector('#mz-govde');
  ({ genel: mzGenel, ayar: mzAyarlar, deneme: mzDeneme, etiket: mzEtiketler, sozler: mzSozler, ogrenme: mzOgrenme })[mzD.sekme](g, main);
}

function mzGenel(g) {
  const { ozet: o, onceki: p, gunluk, saatlik, kaynak, enGecilen, enTutan, katalog: k } = mzD.veri;
  const sarkiListesi = (l, metin) => l.length ? `<ol class="mz-sira">${l.map(s => `<li><span><b>${escHtml(s.title)}</b><small>${escHtml(s.artist_name || '')}</small></span><em>${mzYuzde(s.oran)}<small>${s.n} dinleme</small></em></li>`).join('')}</ol>` : mzBos(metin);
  const KAY = { liste: 'Listeden', oneri: 'Öneriden', playlist: 'Playlistten', arama: 'Aramadan', sayfa: 'Şarkı sayfasından', diger: 'Diğer' };
  g.innerHTML = `
    ${o.n ? '' : `<div class="cc-alert mz-bilgi"><i class="fas fa-circle-info"></i><span>Henüz dinleme sinyali yok. Bu ekran, güncelleme yayına girdikten sonraki dinlemelerle dolar.</span></div>`}
    <div class="cc-kpis">
      ${mzKpi('Tutan dinleme', mzYuzde(o.basari), o.basari, p.basari, { yuzdePuan: true, alt: `${mzD.veri.ayar.basariSaniye} saniyeyi geçen` })}
      ${mzKpi('Erken geçme', mzYuzde(o.gecme), o.gecme, p.gecme, { yuzdePuan: true, iyiYon: -1 })}
      ${mzKpi('Ortalama tamamlama', mzYuzde(o.tamamlama), o.tamamlama, p.tamamlama, { yuzdePuan: true })}
      ${mzKpi('Dinleme süresi', `${(Number(o.saat) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} sa`, o.saat, p.saat)}
      ${mzKpi('Dinleyici', mzSayi(o.kisi), o.kisi, p.kisi)}</div>
    <section class="cc-card"><div class="cc-card-head"><h2>Şarkı nasıl seçiliyor</h2><small>Her öneride bu altı adım çalışır</small></div>
      <ol class="mz-akis">
        <li><b>Sinyal</b><span>${mzSayi(o.n)} dinleme</span><small>Kaç saniye, bitti mi, geçildi mi</small></li>
        <li><b>Profil</b><span>${mzSayi(o.kisi)} kişi</span><small>Uzun vadeli zevk, oturum, saat</small></li>
        <li><b>Aday</b><span>${mzSayi(k.toplam - k.konusma)} şarkı</span><small>${mzSayi(k.yakinlik)} tanesinin ortak dinleyişi var</small></li>
        <li><b>Puan</b><span>8 ölçüt</span><small>Ağırlıklar Ayarlar’da</small></li>
        <li><b>Sıralama</b><span>${mzD.veri.ayar.sanatciAralik} şarkı ara</span><small>Sanatçı aralığı, yumuşak geçiş</small></li>
        <li><b>Öğrenme</b><span>%${mzD.veri.ayar.kesif} keşif</span><small>Tutan yönteme daha çok yer</small></li></ol></section>
    <div class="cc-split">
      <section class="cc-card"><div class="cc-card-head"><h2>Günlük dinleme</h2></div><div id="mz-g1"></div></section>
      <section class="cc-card"><div class="cc-card-head"><h2>Günün saatine göre</h2><small>Dinleme sayısı</small></div><div id="mz-g2"></div></section></div>
    <div class="cc-split">
      <section class="cc-card"><div class="cc-card-head"><h2>Öneri mi, kendi seçimi mi?</h2><small>Tutma oranı</small></div>
        ${mzCubuklar([{ ad: 'Motorun önerdiği', deger: Number(o.oneri_basari) || 0 }, { ad: 'Kendi seçtiği', deger: Number(o.kendi_basari) || 0, renk: '#e76624' }], { bicim: mzYuzde })}
        <p class="cc-note"><i class="fas fa-circle-info"></i> Öneriler kişinin kendi seçimine yaklaştıkça motor iyi çalışıyor demektir. Önerilen: ${mzSayi(o.oneri_n)}, kendi seçtiği: ${mzSayi(o.n - o.oneri_n)}.</p></section>
      <section class="cc-card"><div class="cc-card-head"><h2>Nereden çalınıyor</h2></div>${mzCubuklar(kaynak.map(x => ({ ad: KAY[x.source] || x.source, deger: x.n, basari: x.basari })), { alt: s => `${mzYuzde(s.basari)} tuttu` })}</section></div>
    <div class="cc-split">
      <section class="cc-card"><div class="cc-card-head"><h2>En çok erken geçilen</h2><small>En az 3 dinleme</small></div>${sarkiListesi(enGecilen, 'Yeterli dinleme yok.')}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>En çok tutan</h2><small>En az 3 dinleme</small></div>${sarkiListesi(enTutan, 'Yeterli dinleme yok.')}</section></div>`;
  mzGrafik(g.querySelector('#mz-g1'), { etiketler: gunluk.map(x => mzGunAdi(x.gun)), seriler: [{ ad: 'Dinleme', renk: '#338ced', veri: gunluk.map(x => x.n) }] });
  const s = new Map(saatlik.map(x => [x.saat, x.n]));
  mzGrafik(g.querySelector('#mz-g2'), { tur: 'cubuk', etiketler: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')), seriler: [{ ad: 'Dinleme', renk: '#338ced', veri: Array.from({ length: 24 }, (_, i) => s.get(i) || 0) }] });
}

function mzAyarlar(g, main) {
  const t = mzD.taslak, sn = mzD.veri.sinirlar;
  const kay = ([ad, etiket, acik], birim, renk) => `<div class="mz-kay"><label for="mz-${ad}">${renk ? `<i class="mz-nokta" style="background:${renk}"></i>` : ''}<b>${etiket}</b><small>${acik}</small></label>
    <input type="range" id="mz-${ad}" data-ayar="${ad}" min="${sn[ad][0]}" max="${sn[ad][1]}" step="${ad === 'tekrarDakika' ? 15 : 1}" value="${t[ad]}"><output data-cikti="${ad}" data-birim="${birim || ''}"></output></div>`;
  g.innerHTML = `
    <section class="cc-card"><div class="cc-card-head"><h2>Hazır karakterler</h2><small>Seçmek kaydırıcıları doldurur, kaydedene kadar canlıya geçmez</small></div>
      <div class="mz-hazir">${Object.entries(MZ_HAZIR).map(([id, [ad, acik]]) => `<button type="button" data-hazir="${id}"><b>${ad}</b><small>${acik}</small></button>`).join('')}</div></section>
    <section class="cc-card"><div class="cc-card-head"><h2>Puanı ne belirliyor</h2><small>Önemli olan sayıların birbirine oranı</small></div>
      <div class="mz-pay" id="mz-pay" aria-hidden="true"></div>${MZ_AGIRLIK.map(a => kay(a, 'pay', MZ_RENK[a[0]])).join('')}</section>
    <div class="cc-split">${MZ_AYAR.map(([ad, simge, l]) => `<section class="cc-card"><div class="cc-card-head"><h2><i class="fas ${simge}"></i> ${ad}</h2></div>${l.map(x => kay(x, x[3])).join('')}</section>`).join('')}</div>
      <section class="cc-card"><div class="cc-card-head"><h2><i class="fas fa-toggle-on"></i> Davranış</h2></div><div class="cc-toggle-list mz-anahtarlar">${MZ_ANAHTAR.map(([ad, e, a]) => `<label class="cc-toggle"><input type="checkbox" data-anahtar="${ad}" ${t[ad] ? 'checked' : ''}><span class="cc-switch"></span><span><strong>${e}</strong><small>${a}</small></span></label>`).join('')}</div></section>
    <div class="cc-actionbar"><button type="button" class="cc-btn cc-btn--primary" id="mz-kaydet"><i class="fas fa-floppy-disk"></i> Kaydet</button>
      <button type="button" class="cc-btn" id="mz-dene"><i class="fas fa-flask"></i> Kaydetmeden dene</button><button type="button" class="cc-btn cc-btn--ghost" id="mz-geri">Değişiklikleri geri al</button><span class="cc-actionbar-hint" id="mz-durum"></span></div>`;
  const tazele = () => {
    const top = MZ_AGIRLIK.reduce((x, [ad]) => x + t[ad], 0);
    g.querySelector('#mz-pay').innerHTML = MZ_AGIRLIK.filter(([ad]) => t[ad] > 0).map(([ad, e]) => `<i title="${e}: ${mzYuzde(t[ad] / top)}" style="flex:${t[ad]};background:${MZ_RENK[ad]}"></i>`).join('');
    g.querySelectorAll('[data-cikti]').forEach(o => { const ad = o.dataset.cikti, b = o.dataset.birim; o.textContent = b === 'pay' ? (top ? mzYuzde(t[ad] / top) : '–') : b === '%' ? '%' + t[ad] : ad === 'tekrarDakika' && t[ad] >= 60 ? (t[ad] / 60).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' sa' : t[ad] + b; });
    const d = mzDegistiMi();
    g.querySelector('#mz-durum').textContent = !top ? 'En az bir ölçüt sıfırdan büyük olmalı.' : d ? 'Kaydedilmemiş değişiklik var.' : 'Canlıdaki ayarla aynı.';
    g.querySelector('#mz-kaydet').disabled = !d || !top; g.querySelector('#mz-geri').disabled = !d;
  };
  g.querySelectorAll('[data-ayar]').forEach(i => i.addEventListener('input', () => { t[i.dataset.ayar] = Number(i.value); tazele(); }));
  g.querySelectorAll('[data-anahtar]').forEach(i => i.addEventListener('change', () => { t[i.dataset.anahtar] = i.checked; tazele(); }));
  g.querySelectorAll('[data-hazir]').forEach(b => b.addEventListener('click', () => {
    const acik = Object.fromEntries(MZ_ANAHTAR.map(([ad]) => [ad, t[ad]]));
    mzD.taslak = { ...mzD.veri.varsayilan, ...acik, ...(MZ_HAZIR[b.dataset.hazir][2] || {}) }; mzAyarlar(g, main);
  }));
  g.querySelector('#mz-geri').addEventListener('click', () => { mzD.taslak = { ...mzD.veri.ayar }; mzAyarlar(g, main); });
  g.querySelector('#mz-dene').addEventListener('click', () => { mzD.sekme = 'deneme'; mzAlgoCiz(main); });
  g.querySelector('#mz-kaydet').addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    try { const r = await adminApi('/music-engine', { method: 'PUT', body: JSON.stringify(t) }); mzD.veri.ayar = r.ayar; mzD.taslak = { ...r.ayar }; toast('Müzik algoritması kaydedildi'); mzAlgoCiz(main); }
    catch (err) { toast(err.message, 'error'); tazele(); }
  });
  tazele();
}

function mzSarkiAra(kutu, { yer = 'Şarkı veya sanatçı ara', sec }) {
  kutu.innerHTML = `<div class="mz-ara"><input type="search" placeholder="${yer}" autocomplete="off"><div class="mz-ara-liste" hidden></div></div>`;
  const i = kutu.querySelector('input'), l = kutu.querySelector('.mz-ara-liste'); let z, sira = 0;
  i.addEventListener('input', () => {
    clearTimeout(z); const q = i.value.trim(); if (!q) { l.hidden = true; return; }
    z = setTimeout(async () => {
      const no = ++sira;
      try {
        const r = await adminApi('/music-engine/songs?limit=8&q=' + encodeURIComponent(q)); if (no !== sira) return;
        l.innerHTML = r.liste.map((s, n) => `<button type="button" data-n="${n}"><b>${escHtml(s.title)}</b><small>${escHtml(s.artist_name || '')} · ${mzTur(s.genre)}, ${mzRuh(s.mood).toLocaleLowerCase('tr-TR')}</small></button>`).join('') || '<p>Sonuç yok.</p>';
        l.hidden = false; l.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { l.hidden = true; sec(r.liste[Number(b.dataset.n)]); }));
      } catch (e) { toast(e.message, 'error'); }
    }, 250);
  });
  i.addEventListener('blur', () => setTimeout(() => { l.hidden = true; }, 200));
}

function mzDeneme(g) {
  const d = mzD.deneme;
  g.innerHTML = `<div class="mz-iki">
    <section class="cc-card mz-form"><div class="cc-card-head"><h2>Durum kur</h2></div>
      <label class="cc-field"><span>Dinleyici</span><input id="mz-d-user" placeholder="Kullanıcı adı (boş: yeni misafir)" value="${escHtml(d.user)}"></label>
      <div class="cc-field"><span>Şu an çalan şarkı</span><div id="mz-d-sarki"></div></div>
      <label class="cc-field"><span>Saat</span><select id="mz-d-saat"><option value="">Şimdi</option>${Array.from({ length: 24 }, (_, i) => `<option value="${i}" ${String(i) === String(d.hour) ? 'selected' : ''}>${String(i).padStart(2, '0')}:00</option>`).join('')}</select></label>
      <label class="cc-field"><span>Seçilen ruh hali</span><select id="mz-d-ruh"><option value="">Yok</option>${Object.entries(mzD.veri.ruhHalleri).map(([k, a]) => `<option value="${k}" ${k === d.mood ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <button type="button" class="cc-btn cc-btn--primary" id="mz-d-calistir"><i class="fas fa-play"></i> Çalıştır</button>
      <p class="cc-note"><i class="fas fa-circle-info"></i> ${mzDegistiMi() ? 'Ayarlar sekmesindeki <b>kaydedilmemiş</b> değerlerle çalışır.' : 'Canlıdaki ayarla çalışır.'} Çalan şarkı seçersen sıradakini, seçmezsen “Bana göre” listesini gösterir.</p></section>
    <div id="mz-d-sonuc">${mzBos('Bir dinleyici ya da şarkı seçip çalıştır. Her önerinin neden seçildiğini burada göreceksin.', 'fa-flask')}</div></div>`;
  const sarkiCiz = () => {
    const k = g.querySelector('#mz-d-sarki');
    if (!d.song) return mzSarkiAra(k, { sec: s => { d.song = s; sarkiCiz(); } });
    k.innerHTML = `<div class="mz-secili"><span><b>${escHtml(d.song.title)}</b><small>${escHtml(d.song.artist_name || '')}</small></span><button type="button" class="cc-icon-btn" aria-label="Şarkıyı kaldır"><i class="fas fa-xmark"></i></button></div>${d.skipped.length ? `<small class="cc-muted">${d.skipped.length} şarkı geçilmiş sayılıyor. <button type="button" class="cc-link-btn" id="mz-d-temiz">Sıfırla</button></small>` : ''}`;
    k.querySelector('.cc-icon-btn').addEventListener('click', () => { d.song = null; d.skipped = []; sarkiCiz(); });
    k.querySelector('#mz-d-temiz')?.addEventListener('click', () => { d.skipped = []; sarkiCiz(); calistir(); });
  };
  const calistir = async () => {
    d.user = g.querySelector('#mz-d-user').value.trim(); d.hour = g.querySelector('#mz-d-saat').value; d.mood = g.querySelector('#mz-d-ruh').value;
    const s = g.querySelector('#mz-d-sonuc'); s.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const p = new URLSearchParams({ user: d.user, hour: d.hour, mood: d.mood, song: d.song?.id || '', skipped: d.skipped.join(','), config: JSON.stringify(mzD.taslak) });
      mzDenemeSonuc(s, await adminApi('/music-engine/simulate?' + p), id => { d.skipped.push(id); sarkiCiz(); calistir(); });
    } catch (e) { s.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; }
  };
  g.querySelector('#mz-d-calistir').addEventListener('click', calistir);
  g.querySelector('#mz-d-user').addEventListener('keydown', e => { if (e.key === 'Enter') calistir(); });
  sarkiCiz();
  if (d.user || d.song) calistir();
}

function mzDenemeSonuc(kutu, r, gecildi) {
  const p = r.profil, enUst = Math.max(0.01, ...r.liste.map(x => Object.values(x.katki).reduce((a, b) => a + Math.max(0, b), 0)));
  const CEZA = { tur: 'farklı tür', gecildi: 'daha önce geçmiş', yeniCaldi: 'yakında çaldı' };
  const cip = (l, ad) => l.map(([k]) => `<span class="cc-chip-static">${escHtml(ad(k))}</span>`).join('') || '<span class="cc-muted">bilinmiyor</span>';
  kutu.innerHTML = `<section class="cc-card"><div class="cc-card-head"><h2>${r.kullanici ? '@' + escHtml(r.kullanici) : 'Yeni misafir'}</h2><small>Saat ${String(r.saat).padStart(2, '0')}:00, ${escHtml(r.dilim)}</small></div>
      ${p.dinleme ? `<dl class="cc-dl"><dt>Dinleme</dt><dd>${mzSayi(p.dinleme)} kayıt, ${p.begeni} beğeni, ${p.gizli} gizli</dd><dt>En çok his</dt><dd class="cc-chips">${cip(p.ruh, mzRuh)}</dd><dt>En çok tür</dt><dd class="cc-chips">${cip(p.tur, mzTur)}</dd></dl>` : '<p class="cc-muted">Geçmişi yok. Yalnızca çalan şarkıya ve sitede sevilenlere bakılır.</p>'}
      ${r.hedef.enerji === null ? '' : `<p class="cc-note"><i class="fas fa-bullseye"></i> Aranan his: enerji ${mzYuzde(r.hedef.enerji)}, olumluluk ${mzYuzde(r.hedef.keyif)}. Oturumun payı ${mzYuzde(r.hedef.oturumPayi)}.${Math.abs(p.zaman.enerji) > 0.01 ? ` Bu saatte ${p.zaman.enerji > 0 ? 'daha enerjik' : 'daha sakin'} dinliyor.` : ''}</p>`}</section>
    <section class="cc-card"><div class="cc-card-head"><h2>${r.kaynak ? 'Sırada bunlar var' : '“Bana göre” listesi'}</h2><small>${mzSayi(r.aday)} aday arasından</small></div>
      <div class="mz-aciklama">${MZ_AGIRLIK.map(([ad, e]) => `<span><i style="background:${MZ_RENK[ad]}"></i>${e}</span>`).join('')}</div>
      ${r.liste.length ? `<ol class="mz-oneriler">${r.liste.map(x => `<li><div class="mz-oneri-ust"><span><b>${escHtml(x.title)}</b><small>${escHtml(x.artist || '')} · ${mzTur(x.genre)}, ${mzRuh(x.mood).toLocaleLowerCase('tr-TR')}${x.tahmin ? ' (tahmin)' : ''}</small></span>
          <span class="mz-oneri-sag"><span class="cc-pill ${x.havuz === 'kesif' ? 'cc-pill--info' : 'cc-pill--muted'}">${MZ_HAVUZ[x.havuz]?.[0] || ''}</span>${r.kaynak ? `<button type="button" class="cc-icon-btn" data-gec="${x.id}" title="Bu şarkı geçilseydi?" aria-label="Geçilmiş say"><i class="fas fa-forward-step"></i></button>` : ''}</span></div>
        <div class="mz-kirilim" title="${escHtml(MZ_AGIRLIK.map(([ad, e]) => `${e}: ${mzYuzde(x.katki[ad])}`).join('\n'))}">${MZ_AGIRLIK.filter(([ad]) => x.katki[ad] > 0.004).map(([ad]) => `<i style="width:${(x.katki[ad] / enUst) * 100}%;background:${MZ_RENK[ad]}"></i>`).join('')}</div>
        <small class="mz-neden">${escHtml(x.neden)}${Object.entries(x.ceza).filter(c => c[1] > 0.01).map(([k, c]) => ` <span class="mz-ceza">−${Math.round(c * 100)} ${CEZA[k]}</span>`).join('')}</small></li>`).join('')}</ol>` : mzBos('Bu duruma uyan şarkı bulunamadı.')}</section>`;
  kutu.querySelectorAll('[data-gec]').forEach(b => b.addEventListener('click', () => gecildi(Number(b.dataset.gec))));
}

function mzEtiketler(g, main) {
  const k = mzD.veri.katalog, bilinen = k.toplam - k.bilinmeyen;
  g.innerHTML = `
    <div class="cc-kpis">
      <div class="cc-kpi"><span>Etiketi bilinen</span><strong>${mzYuzde(k.toplam ? bilinen / k.toplam : 0)}</strong><em>${mzSayi(bilinen)} / ${mzSayi(k.toplam)} şarkı</em></div>
      <div class="cc-kpi"><span>Güvenilir etiket</span><strong>${mzSayi(k.guvenilir)}</strong><em>Tanınan eser, elle ya da yapay zekâ</em></div>
      <div class="cc-kpi"><span>Elle düzeltilen</span><strong>${mzSayi(k.elle)}</strong><em>Tarama bunlara dokunmaz</em></div>
      <div class="cc-kpi"><span>Önerilmeyen</span><strong>${mzSayi(k.konusma)}</strong><em>Müzik olmayan kayıtlar</em></div></div>
    <section class="cc-card"><div class="cc-card-head"><h2>Ruh hali haritası</h2><small>Her nokta bir şarkı. Birbirine yakın noktalar art arda iyi gider</small></div>
      <div class="cc-chips" id="mz-harita-ruh"></div><div id="mz-harita"><div class="loading-center"><div class="spinner"></div></div></div></section>
    <div class="cc-split">
      <section class="cc-card"><div class="cc-card-head"><h2>Türler</h2></div>${mzCubuklar(k.tur.map(([ad, n]) => ({ ad: mzTur(ad), deger: n })))}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>Etiketleri iyileştir</h2></div>
        <div class="mz-is"><div><b>Yeniden tara</b><small>Eser ve sanatçı bilgisine göre bütün kataloğu yeniden etiketler. Elle ve yapay zekâyla girilenler korunur.</small></div><button type="button" class="cc-btn" id="mz-tara"><i class="fas fa-rotate"></i> Tara</button></div>
        <div class="mz-is"><div><b>Yapay zekâyla etiketle</b><small>Tanınmayan şarkıların adını ve sanatçısını OpenAI’a gönderip etiket ister. ${mzD.veri.yapayZeka ? 'Kullanımı OpenAI hesabından ücretlendirilir.' : 'Bunun için sunucuya OPENAI_API_KEY eklenmeli.'}</small></div><button type="button" class="cc-btn" id="mz-ai" ${mzD.veri.yapayZeka ? '' : 'disabled'}><i class="fas fa-wand-magic-sparkles"></i> Etiketle</button></div>
        <p class="cc-muted" id="mz-is-durum" role="status"></p></section></div>
    <section class="cc-card"><div class="cc-card-head"><h2>Şarkılar</h2></div>
      <div class="cc-toolbar"><div class="cc-search"><i class="fas fa-magnifying-glass"></i><input type="search" id="mz-s-q" placeholder="Şarkı veya sanatçı ara" value="${escHtml(mzD.sarki.q)}"></div>
        <select id="mz-s-f" aria-label="Süzgeç">${[['', 'Hepsi'], ['bilinmeyen', 'Bilinmeyenler'], ['dusuk', 'Güveni düşük'], ['elle', 'Elle düzeltilen'], ['ai', 'Yapay zekâ']].map(([v, a]) => `<option value="${v}" ${v === mzD.sarki.filtre ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
      <div id="mz-s-liste"></div></section>`;
  const listele = () => mzSarkiListe(g.querySelector('#mz-s-liste'), main);
  let z; g.querySelector('#mz-s-q').addEventListener('input', e => { clearTimeout(z); z = setTimeout(() => { mzD.sarki.q = e.target.value.trim(); mzD.sarki.sayfa = 0; listele(); }, 250); });
  g.querySelector('#mz-s-f').addEventListener('change', e => { mzD.sarki.filtre = e.target.value; mzD.sarki.sayfa = 0; listele(); });
  listele();
  const durum = g.querySelector('#mz-is-durum');
  const bitti = async metin => { await renderMusicAlgorithm(main); const d = main.querySelector('#mz-is-durum'); if (d) d.textContent = metin; };
  g.querySelector('#mz-tara').addEventListener('click', async e => { e.currentTarget.disabled = true; durum.textContent = 'Taranıyor…'; try { const r = await adminApi('/music-engine/scan', { method: 'POST', body: '{}' }); await bitti(`${r.toplam} şarkı tarandı.`); } catch (x) { durum.textContent = x.message; } });
  g.querySelector('#mz-ai').addEventListener('click', async e => {
    if (!await ccConfirm('Etiketi zayıf şarkıların adı ve sanatçısı OpenAI’a gönderilecek. Devam edilsin mi?')) return;
    e.target.closest('button').disabled = true; let yazilan = 0, atla = 0;
    try {
      for (;;) { const r = await adminApi('/music-engine/ai-tag', { method: 'POST', body: JSON.stringify({ offset: atla }) }); yazilan += r.yazilan; atla += r.taninmayan || 0; if (durum.isConnected) durum.textContent = `${yazilan} şarkı etiketlendi…`; if (!r.kalan || r.kalan <= atla || (!r.yazilan && !r.taninmayan)) break; }
      await bitti(`${yazilan} şarkı etiketlendi${atla ? `, ${atla} şarkı tanınmadı` : ''}.`);
    } catch (x) { durum.textContent = `${yazilan} şarkı etiketlendi. Durdu: ${x.message}`; }
  });
  adminApi('/music-engine/songs?limit=500').then(r => mzHarita(g, r.liste)).catch(e => { const h = g.querySelector('#mz-harita'); if (h) h.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; });
}

/* ---------------- Sarki sozleri ---------------- */
const mzS = { q: '', filtre: '', sayfa: 0, tariyor: false };
const MZ_SOZ = { zamanli: ['Zamanlı', 'on'], duz: ['Zamansız', 'warn'], yok: ['Bulunamadı', 'danger'] };
const mzSure = s => { s = Math.round(Number(s) || 0); return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '–'; };
const mzSozDurum = s => s.hidden ? '<span class="cc-pill cc-pill--danger">Gizli</span>' : !s.status ? '<span class="cc-pill">Aranmadı</span>'
  : `<span class="cc-pill cc-pill--${MZ_SOZ[s.status][1]}">${s.status === 'zamanli' && s.timing === 'tahmin' ? 'Zamanı tahmini' : MZ_SOZ[s.status][0]}</span>`;

async function mzSozler(g, main) {
  g.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  const oku = () => adminApi(`/lyrics?q=${encodeURIComponent(mzS.q)}&filter=${mzS.filtre}&offset=${mzS.sayfa * 25}`);
  let v;
  try { v = await oku(); } catch (e) { g.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; return; }
  if (!g.isConnected) return;
  const kpi = () => { const n = v.sayi, bulunan = n.zamanli + n.duz; return `
    <div class="cc-kpi"><span>Zamanlı söz</span><strong>${mzSayi(n.zamanli)}</strong><em>Şarkıyla satır satır ilerler</em></div>
    <div class="cc-kpi"><span>Zamansız söz</span><strong>${mzSayi(n.duz)}</strong><em>Düz metin olarak görünür</em></div>
    <div class="cc-kpi"><span>Bulunamayan</span><strong>${mzSayi(n.yok)}</strong><em>${n.toplam - n.aranmadi ? mzYuzde(bulunan / (n.toplam - n.aranmadi)) : '–'} oranında bulundu</em></div>
    <div class="cc-kpi"><span>Elle girilen</span><strong>${mzSayi(n.elle)}</strong><em>Yükleyenin eklediği sözler</em></div>`; };
  const anahtar = (ad, id, acik, metin) => `<label class="mz-is"><div><b>${ad}</b><small>${metin}</small></div><input type="checkbox" class="mz-anahtar" role="switch" data-ayar="${id}" ${acik ? 'checked' : ''}></label>`;
  g.innerHTML = `<div class="cc-kpis" id="mz-soz-kpi">${kpi()}</div>
    <div class="cc-split">
      <section class="cc-card"><div class="cc-card-head"><h2>Hangi sözler görünsün?</h2></div>
        ${anahtar('Otomatik sözler', 'otomatik', v.ayar.otomatik, 'Şarkı çalarken yeri geldikçe ilerleyen sözler. LRCLIB arşivinden alınır.')}
        ${anahtar('Elle girilen sözler', 'manuel', v.ayar.manuel, 'Yükleyenlerin yazdığı sözler. Kapatınca sitede hiçbir yerde görünmez, silinmez. Açıkken otomatik sözlerin altında ayrı durur.')}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>Sözleri önceden bul</h2></div>
        <div class="mz-is"><div><b>Aranmamış şarkıları tara</b><small>Sözler şarkı ilk çalındığında kendiliğinden aranır. Buradan hepsi önceden bulunabilir. Arşiv yavaş yanıt verdiği için şarkı başına birkaç saniye sürer.</small></div><button type="button" class="cc-btn" id="mz-soz-tara"></button></div>
        <p class="cc-muted" id="mz-soz-durum" role="status"></p></section></div>
    <section class="cc-card"><div class="cc-card-head"><h2>Şarkılar</h2></div>
      <div class="cc-toolbar"><div class="cc-search"><i class="fas fa-magnifying-glass"></i><input type="search" id="mz-soz-q" placeholder="Şarkı veya sanatçı ara" value="${escHtml(mzS.q)}"></div>
        <select id="mz-soz-f" aria-label="Süzgeç">${[['', 'Hepsi'], ['zamanli', 'Zamanlı'], ['tahmin', 'Zamanı tahmini'], ['duz', 'Zamansız'], ['yok', 'Bulunamayan'], ['aranmadi', 'Aranmamış'], ['elle', 'Elle sözü olan'], ['gizli', 'Gizlenen']].map(([d, a]) => `<option value="${d}" ${d === mzS.filtre ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
      <div id="mz-soz-liste"></div></section>`;
  const listeCiz = () => {
    const son = Math.max(1, Math.ceil(v.toplam / 25));
    g.querySelector('#mz-soz-liste').innerHTML = (v.liste.map(s => `<div class="mz-is"><div><b>${escHtml(s.title)}</b><small>${escHtml(s.artist_name || '')}${Number(s.duration_seconds) ? ` · ${mzSure(s.duration_seconds)}` : ''}${s.elle ? ' · elle sözü var' : ''}</small></div>${mzSozDurum(s)}<button type="button" class="cc-btn" data-soz="${s.id}">Düzenle</button></div>`).join('') || mzBos('Bu süzgece uyan şarkı yok.'))
      + (son > 1 ? `<div class="cc-toolbar" style="justify-content:center"><button type="button" class="cc-btn" data-sayfa="-1" ${mzS.sayfa ? '' : 'disabled'}>Önceki</button><span class="cc-muted">${mzS.sayfa + 1} / ${son}</span><button type="button" class="cc-btn" data-sayfa="1" ${mzS.sayfa + 1 < son ? '' : 'disabled'}>Sonraki</button></div>` : '');
  };
  const tazele = async () => { try { v = await oku(); if (!g.isConnected) return; g.querySelector('#mz-soz-kpi').innerHTML = kpi(); listeCiz(); tusYaz(); } catch (e) { toast(e.message, 'error'); } };
  const tus = g.querySelector('#mz-soz-tara'), durum = g.querySelector('#mz-soz-durum');
  const tusYaz = () => { tus.innerHTML = mzS.tariyor ? '<i class="fas fa-stop"></i> Durdur' : `<i class="fas fa-magnifying-glass"></i> Tara (${mzSayi(v.sayi.aranmadi)})`; tus.disabled = !mzS.tariyor && !v.sayi.aranmadi; };
  listeCiz(); tusYaz();
  g.querySelectorAll('[data-ayar]').forEach(k => k.addEventListener('change', async () => {
    k.disabled = true;
    try { v.ayar = (await adminApi('/lyrics/settings', { method: 'PUT', body: JSON.stringify({ [k.dataset.ayar]: k.checked }) })).ayar; toast(k.dataset.ayar === 'manuel' ? (k.checked ? 'Elle girilen sözler görünüyor' : 'Elle girilen sözler gizlendi') : (k.checked ? 'Otomatik sözler görünüyor' : 'Otomatik sözler gizlendi')); }
    catch (e) { k.checked = !k.checked; toast(e.message, 'error'); }
    k.disabled = false;
  }));
  let z; g.querySelector('#mz-soz-q').addEventListener('input', e => { clearTimeout(z); z = setTimeout(() => { mzS.q = e.target.value.trim(); mzS.sayfa = 0; tazele(); }, 250); });
  g.querySelector('#mz-soz-f').addEventListener('change', e => { mzS.filtre = e.target.value; mzS.sayfa = 0; tazele(); });
  g.querySelector('#mz-soz-liste').addEventListener('click', e => {
    const s = e.target.closest('[data-soz]'), p = e.target.closest('[data-sayfa]');
    if (p) { mzS.sayfa += Number(p.dataset.sayfa); tazele(); }
    if (s) mzSozDuzenle(Number(s.dataset.soz), tazele);
  });
  tus.addEventListener('click', async () => {
    if (mzS.tariyor) { mzS.tariyor = false; tus.disabled = true; return; }
    mzS.tariyor = true; tusYaz();
    let islenen = 0, bulunan = 0, son = '';
    try {
      while (mzS.tariyor && g.isConnected) {
        const r = await adminApi('/lyrics/scan', { method: 'POST', body: '{}' });
        islenen += r.islenen; bulunan += r.bulunan;
        durum.textContent = `${islenen} şarkı arandı, ${bulunan} tanesinin sözü bulundu. Kalan: ${r.kalan}`;
        if (!r.kalan || !r.islenen) break;
      }
      son = `${islenen} şarkı arandı, ${bulunan} tanesinin sözü bulundu.`;
    } catch (x) { son = `${islenen} şarkı arandı. Durdu: ${x.message}`; }
    mzS.tariyor = false;
    if (g.isConnected) { durum.textContent = son; tazele(); }
  });
}

async function mzSozDuzenle(id, bitince) {
  let d;
  try { d = await adminApi('/lyrics/' + id); } catch (e) { return toast(e.message, 'error'); }
  const ciz = () => {
    const o = d.otomatik, s = d.sarki, ilk = (o?.satirlar || []).slice(0, 6);
    showModal('Şarkı sözleri', `<div class="mz">
      <p style="margin:0 0 12px"><b>${escHtml(s.title)}</b><br><span class="cc-muted">${escHtml(s.artist_name || '')} · ${mzSure(s.sure)}</span></p>
      ${o ? `<div class="mz-is"><div><b>${mzSozDurum(o)}</b><small>${o.source === 'ses' ? 'Sesten çıkarıldı' : o.source_title ? `${escHtml(o.source_artist)} – ${escHtml(o.source_title)} (${mzSure(o.source_duration)})` : 'Arşivde eşleşme yok'}</small></div>${o.status !== 'yok' ? `<button type="button" class="cc-btn" id="mzs-gizle">${Number(o.hidden) ? 'Göster' : 'Gizle'}</button>` : ''}</div>` : '<p class="cc-muted">Bu şarkının sözleri henüz aranmadı.</p>'}
      ${o?.status === 'zamanli' ? `<div class="mz-is" style="flex-wrap:wrap"><div><b>Zaman kaydırma</b><small>Sözler erken geliyorsa artır, geç geliyorsa azalt (saniye)</small></div><span style="display:flex;gap:6px"><button type="button" class="cc-btn" data-kay="-0.5" aria-label="Yarım saniye azalt">−0,5</button><input type="number" step="0.1" min="-120" max="120" id="mzs-kay" value="${(o.offset_ms / 1000).toFixed(1)}" style="width:84px"><button type="button" class="cc-btn" data-kay="0.5" aria-label="Yarım saniye artır">+0,5</button><button type="button" class="cc-btn cc-btn--primary" id="mzs-kay-yaz">Kaydet</button></span></div>
        <div class="mz-soz-on">${ilk.map(p => `<div><time>${mzSure(p.start)}</time><span>${escHtml(p.text)}</span></div>`).join('')}</div>` : ''}
      <div class="mz-is"><div><b>Başka kayıt seç</b><small>Arşivde şarkı ve sanatçı adıyla ara. Süresi şarkınınkine en yakın olan en iyi oturur.</small></div></div>
      <div class="cc-toolbar"><div class="cc-search"><i class="fas fa-magnifying-glass"></i><input type="search" id="mzs-q" placeholder="Sanatçı ve şarkı adı"></div><button type="button" class="cc-btn" id="mzs-ara">Ara</button></div>
      <div id="mzs-adaylar"></div>
      <div class="cc-toolbar" style="justify-content:flex-end"><button type="button" class="cc-btn" id="mzs-oto"><i class="fas fa-rotate"></i> Otomatik bul</button>${d.sesten ? '<button type="button" class="cc-btn" id="mzs-ses" title="OpenAI hesabından ücretlendirilir"><i class="fas fa-wand-magic-sparkles"></i> Sesten çıkar</button>' : ''}</div></div>`);
    const b = q => document.querySelector(q);
    const yap = async (tus, yol, secenek, mesaj) => { const yazi = tus.innerHTML; tus.disabled = true; tus.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; try { const r = await adminApi(`/lyrics/${id}${yol}`, secenek); d.otomatik = r.otomatik; toast(mesaj); ciz(); bitince(); } catch (e) { toast(e.message, 'error'); tus.disabled = false; tus.innerHTML = yazi; } };
    b('#mzs-gizle')?.addEventListener('click', e => yap(e.currentTarget, '', { method: 'PUT', body: JSON.stringify({ hidden: !Number(o.hidden) }) }, Number(o.hidden) ? 'Sözler görünüyor' : 'Sözler gizlendi'));
    document.querySelectorAll('[data-kay]').forEach(k => k.addEventListener('click', () => { b('#mzs-kay').value = (Number(b('#mzs-kay').value) + Number(k.dataset.kay)).toFixed(1); }));
    b('#mzs-kay-yaz')?.addEventListener('click', e => yap(e.currentTarget, '', { method: 'PUT', body: JSON.stringify({ offset_ms: Math.round(Number(b('#mzs-kay').value) * 1000) }) }, 'Zaman kaydedildi'));
    b('#mzs-oto').addEventListener('click', e => yap(e.currentTarget, '/ara', { method: 'POST', body: '{}' }, 'Yeniden arandı'));
    b('#mzs-ses')?.addEventListener('click', async e => { const t = e.currentTarget; if (await ccConfirm('Şarkının ses dosyası sözleri çıkarmak için OpenAI’a gönderilecek. Devam edilsin mi?')) yap(t, '/ses', { method: 'POST', body: '{}' }, 'Sözler sesten çıkarıldı'); });
    const ara = async () => {
      const kutu = b('#mzs-adaylar'); kutu.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
      try {
        const { liste } = await adminApi(`/lyrics/${id}/adaylar?q=${encodeURIComponent(b('#mzs-q').value.trim())}`);
        if (!kutu.isConnected) return;
        kutu.innerHTML = liste.map(k => `<div class="mz-is"><div><b>${escHtml(k.ad)}</b><small>${escHtml(k.sanatci)} · ${mzSure(k.sure)}${k.fark === null ? '' : Math.abs(k.fark) <= 3 ? ' · süre tutuyor' : ` · ${Math.abs(k.fark)} sn ${k.fark > 0 ? 'uzun' : 'kısa'}`}${k.zamanli ? '' : ' · zamansız'}</small></div><button type="button" class="cc-btn" data-sec="${k.id}">Seç</button></div>`).join('') || mzBos('Kayıt bulunamadı.');
      } catch (e) { kutu.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; }
    };
    b('#mzs-ara').addEventListener('click', ara);
    b('#mzs-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ara(); } });
    b('#mzs-adaylar').addEventListener('click', e => { const t = e.target.closest('[data-sec]'); if (t) yap(t, '/sec', { method: 'POST', body: JSON.stringify({ source_id: Number(t.dataset.sec) }) }, 'Sözler değiştirildi'); });
  };
  ciz();
}

function mzHarita(g, liste) {
  const kutu = g.querySelector('#mz-harita'); if (!kutu) return;
  const l = liste.filter(s => s.mood && s.mood !== 'nötr'); let secili = '';
  // Ayni etiketli sarkilar ayni noktaya duser; kucuk ve sabit bir kaydirma ayirir.
  const kay = (id, t) => (((Number(id) * (t ? 9301 : 4957) + 49297) % 1000) / 1000 - 0.5) * 0.07;
  const say = {}; l.forEach(s => { say[s.mood] = (say[s.mood] || 0) + 1; });
  const ciz = () => {
    g.querySelector('#mz-harita-ruh').innerHTML = [['', 'Hepsi', l.length], ...Object.entries(say).sort((a, b) => b[1] - a[1]).map(([m, n]) => [m, mzRuh(m), n])].map(([m, a, n]) => `<button type="button" class="cc-chip-btn${m === secili ? ' is-active' : ''}" data-m="${m}" aria-pressed="${m === secili}">${a} ${n}</button>`).join('');
    g.querySelectorAll('#mz-harita-ruh button').forEach(b => b.addEventListener('click', () => { secili = b.dataset.m; ciz(); }));
    const W = Math.max(300, kutu.clientWidth), H = Math.min(420, Math.max(280, W * 0.5)), p = 30;
    const x = v => p + (W - 2 * p) * Math.min(1, Math.max(0, v)), y = e => H - p - (H - 2 * p) * Math.min(1, Math.max(0, e));
    kutu.innerHTML = `<div class="mz-tuval"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Enerji ve olumluluğa göre şarkılar"><rect x="${p}" y="${p}" width="${W - 2 * p}" height="${H - 2 * p}" class="mz-harita-zemin" rx="10"/>
      <line x1="${W / 2}" x2="${W / 2}" y1="${p}" y2="${H - p}" class="mz-izgara"/><line x1="${p}" x2="${W - p}" y1="${H / 2}" y2="${H / 2}" class="mz-izgara"/>
      <text x="${p + 10}" y="${p + 18}">Gergin</text><text x="${W - p - 10}" y="${p + 18}" text-anchor="end">Coşkulu</text><text x="${p + 10}" y="${H - p - 10}">Hüzünlü</text><text x="${W - p - 10}" y="${H - p - 10}" text-anchor="end">Huzurlu</text>
      <text x="${W / 2}" y="${H - 9}" text-anchor="middle">Olumluluk →</text><text transform="translate(17 ${H / 2}) rotate(-90)" text-anchor="middle">Enerji →</text>
      ${l.map((s, i) => { const on = !secili || s.mood === secili; return `<circle data-i="${i}" cx="${x(Number(s.valence) + kay(s.id, 0)).toFixed(1)}" cy="${y(Number(s.energy) + kay(s.id, 1)).toFixed(1)}" r="5" class="mz-n${on ? '' : ' is-soluk'}"/>`; }).join('')}</svg><div class="mz-ipucu" hidden></div></div>`;
    const ip = kutu.querySelector('.mz-ipucu'), svg = kutu.querySelector('svg');
    svg.addEventListener('pointermove', e => {
      const k = svg.getBoundingClientRect(); let en = null, u = 14;
      kutu.querySelectorAll('.mz-n:not(.is-soluk)').forEach(c => { const m = Math.hypot(c.cx.baseVal.value * k.width / W - (e.clientX - k.left), c.cy.baseVal.value * k.height / H - (e.clientY - k.top)); if (m < u) { u = m; en = c; } });
      ip.hidden = !en; if (!en) return; const s = l[Number(en.dataset.i)];
      ip.innerHTML = `<b>${escHtml(s.title)}</b><span>${escHtml(s.artist_name || '')}</span><span>${mzRuh(s.mood)}, ${mzTur(s.genre)}</span>`;
      const cx = en.cx.baseVal.value * k.width / W; ip.style.left = Math.min(Math.max(0, cx - ip.offsetWidth / 2), k.width - ip.offsetWidth) + 'px'; ip.style.top = Math.max(0, en.cy.baseVal.value * k.height / H - ip.offsetHeight - 12) + 'px';
    });
    svg.addEventListener('pointerleave', () => { ip.hidden = true; });
  };
  ciz();
}

async function mzSarkiListe(kutu) {
  const d = mzD.sarki, boy = 25;
  try {
    const r = await adminApi(`/music-engine/songs?limit=${boy}&offset=${d.sayfa * boy}&filter=${d.filtre}&q=${encodeURIComponent(d.q)}`);
    if (!kutu.isConnected) return;
    const KAY = { manual: ['Elle', 'cc-pill--on'], ai: ['Yapay zekâ', 'cc-pill--info'], auto: ['Otomatik', 'cc-pill--muted'] };
    const secenek = (h, s) => Object.entries(h).filter(([k]) => k !== 'bilinmiyor').map(([k, a]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${a}</option>`).join('');
    kutu.innerHTML = r.liste.length ? `<div class="mz-sarkilar">${r.liste.map(s => `<div class="mz-sarki" data-id="${s.id}"><span class="mz-sarki-ad"><b>${escHtml(s.title)}</b><small>${escHtml(s.artist_name || '')}</small></span>
        <label><span>Tür</span><select data-a="genre">${secenek(MZ_TUR, s.genre || 'diğer')}</select></label><label><span>Ruh hali</span><select data-a="mood">${secenek(MZ_RUH, s.mood || 'nötr')}</select></label>
        <label><span>Enerji <output>${mzYuzde(s.energy ?? 0.5)}</output></span><input type="range" min="0" max="1" step="0.05" data-a="energy" value="${Number(s.energy ?? 0.5)}"></label>
        <label><span>Olumluluk <output>${mzYuzde(s.valence ?? 0.5)}</output></span><input type="range" min="0" max="1" step="0.05" data-a="valence" value="${Number(s.valence ?? 0.5)}"></label>
        <span class="mz-sarki-son"><span class="cc-pill ${KAY[s.source][1]}">${KAY[s.source][0]}</span><button type="button" class="cc-btn cc-btn--sm cc-btn--primary" data-kaydet hidden>Kaydet</button>${s.source === 'manual' ? '<button type="button" class="cc-link-btn" data-oto>Otomatiğe dön</button>' : ''}</span></div>`).join('')}</div>
      <div class="cc-pager">${r.toplam > boy ? `<button type="button" class="cc-btn cc-btn--sm" data-s="-1" ${d.sayfa ? '' : 'disabled'}>Önceki</button><span>${d.sayfa + 1} / ${Math.ceil(r.toplam / boy)}</span><button type="button" class="cc-btn cc-btn--sm" data-s="1" ${(d.sayfa + 1) * boy < r.toplam ? '' : 'disabled'}>Sonraki</button>` : ''}</div>` : mzBos('Bu süzgece uyan şarkı yok.');
    kutu.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { d.sayfa += Number(b.dataset.s); mzSarkiListe(kutu); }));
    kutu.querySelectorAll('.mz-sarki').forEach(satir => {
      satir.addEventListener('input', e => { satir.querySelector('[data-kaydet]').hidden = false; if (e.target.type === 'range') e.target.closest('label').querySelector('output').textContent = mzYuzde(e.target.value); });
      const gonder = async govde => { try { await adminApi('/music-engine/song/' + satir.dataset.id, { method: 'PUT', body: JSON.stringify(govde) }); toast('Etiket güncellendi'); mzSarkiListe(kutu); } catch (e) { toast(e.message, 'error'); } };
      const al = a => satir.querySelector(`[data-a="${a}"]`).value;
      satir.querySelector('[data-kaydet]').addEventListener('click', () => gonder({ genre: al('genre'), mood: al('mood'), energy: Number(al('energy')), valence: Number(al('valence')) }));
      satir.querySelector('[data-oto]')?.addEventListener('click', () => gonder({ otomatik: true }));
    });
  } catch (e) { kutu.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; }
}

function mzOgrenme(g) {
  const h = mzD.veri.havuz, top = Object.values(h).reduce((t, x) => t + x.n, 0), bas = Object.values(h).reduce((t, x) => t + x.basari, 0), genel = top ? bas / top : 0;
  g.innerHTML = `
    <section class="cc-card"><div class="cc-card-head"><h2>Hangi yöntem tutuyor?</h2><small>Son 30 gün, ${mzSayi(top)} öneri</small></div>
      <div class="mz-kollar">${Object.entries(MZ_HAVUZ).map(([id, [ad, acik]]) => { const x = h[id] || { n: 0, basari: 0, gecme: 0 }, o = x.n ? x.basari / x.n : null, az = x.n < 20;
        return `<div class="mz-kol"><span><b>${ad}</b><small>${acik}</small></span><span class="mz-kol-yol"><i style="width:${(o || 0) * 100}%"></i>${top ? `<u style="left:${genel * 100}%" title="Genel ortalama ${mzYuzde(genel)}"></u>` : ''}</span><b>${mzYuzde(o)}</b><small>${mzSayi(x.n)} öneri</small>
          ${az ? '<span class="cc-pill cc-pill--muted">Veri az</span>' : o > genel + 0.03 ? '<span class="cc-pill cc-pill--on">Öne çıkıyor</span>' : o < genel - 0.03 ? '<span class="cc-pill cc-pill--warn">Geri çekiliyor</span>' : '<span class="cc-pill cc-pill--muted">Ortalamada</span>'}</div>`; }).join('')}</div>
      <p class="cc-note"><i class="fas fa-circle-info"></i> ${top < 30 ? `Öğrenme en az 30 öneriyle başlar, şu an ${top}. O zamana kadar yöntemler eşit sayılır.` : 'Dikey çizgi genel ortalama. Üstünde kalan yöntem %30’a kadar güçlenir, altında kalan %25’e kadar zayıflar. Hiçbiri tamamen kapanmaz.'}</p></section>
    <section class="cc-card"><div class="cc-card-head"><h2>Geriye dönük sınama</h2></div>
      <p class="mz-metin">Her kullanıcının en son keşfettiği şarkılar motordan saklanır, motor onları bilmeden 20 öneri yapar. Saklananların kaçını bulduğu, “herkese en popülerleri göster” yöntemiyle kıyaslanır.</p>
      <button type="button" class="cc-btn cc-btn--primary" id="mz-sina"><i class="fas fa-vial"></i> Şimdiki ayarla sına</button><div id="mz-sina-sonuc"></div></section>`;
  g.querySelector('#mz-sina').addEventListener('click', async e => {
    const b = e.currentTarget, s = g.querySelector('#mz-sina-sonuc'); b.disabled = true; s.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
    try {
      const r = await adminApi('/music-engine/backtest');
      s.innerHTML = r.kullanici ? `${mzCubuklar([{ ad: 'Bu motor', deger: r.motor }, { ad: 'En popülerler', deger: r.populer, renk: '#6b6b80' }, { ad: 'Rastgele', deger: r.rastgele, renk: '#6b6b80' }], { bicim: mzYuzde })}
        <p class="cc-note"><i class="fas fa-circle-info"></i> ${r.kullanici} kullanıcı, ${r.sakli} saklı şarkı. ${r.kullanici < 20 ? 'Az kullanıcıyla sonuç oynaktır; yön gösterir, kesin değildir.' : ''}</p>` : mzBos('Sınama için en az 6 farklı şarkı dinlemiş kullanıcı gerekiyor.');
    } catch (x) { s.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(x.message)}</div>`; } finally { b.disabled = false; }
  });
}

/* ===================== MUZIK REKLAMLARI ===================== */
const mrD = { sekme: 'genel', gun: 30, veri: null, deneme: { user: '', genre: '', mood: '', device: 'telefon', hour: '' } };
const MR_AMAC = { bilinirlik: 'Bilinirlik', tiklama: 'Siteye tıklama', dinletme: 'Sonuna kadar dinletme' };
const MR_GUN = { pzt: 'Pzt', sal: 'Sal', 'çar': 'Çar', per: 'Per', cum: 'Cum', cmt: 'Cmt', paz: 'Paz' };
const MR_DONUS = { even: ['Eşit', 'Az gösterilen öne geçer'], optimized: ['En iyi olan', 'Tıklanan ve bitirilen reklam öğrenilir'], sequential: ['Sıralı', 'Kişiye 1, 2, 3 diye sırayla'] };

async function renderMusicAds(main) {
  main.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
  mrD.veri = await adminApi('/music-ads/panel?days=' + mrD.gun);
  mrCiz(main);
}
function mrCiz(main) {
  const v = mrD.veri, canli = v.reklamlar.filter(a => Number(a.active) && (!a.set_id || (() => { const s = v.setler.find(x => x.id === a.set_id), c = s && v.kampanyalar.find(x => x.id === s.campaign_id); return s?.status === 'active' && c?.status === 'active'; })())).length;
  main.innerHTML = `<div class="cc-page mz"><header class="cc-hero"><div class="cc-hero-icon"><i class="fas fa-bullhorn"></i></div>
      <div class="cc-hero-text"><h1>Müzik reklamları</h1><p>Şarkı aralarında çalan ses reklamları. <span class="cc-pill ${canli ? 'cc-pill--on' : 'cc-pill--muted'}"><i class="fas fa-circle"></i> ${canli} reklam yayında</span></p></div>${mzGunSecici(mrD.gun)}</header>
    ${mzSekmeler([['genel', 'Rapor', 'fa-chart-line'], ['kampanya', 'Kampanyalar', 'fa-layer-group'], ['kural', 'Yayın kuralları', 'fa-clock'], ['deneme', 'Kime çıkar?', 'fa-flask']], mrD.sekme)}<div class="mz-govde" id="mr-govde"></div></div>`;
  main.querySelectorAll('[data-sekme]').forEach(b => b.addEventListener('click', () => { mrD.sekme = b.dataset.sekme; mrCiz(main); }));
  main.querySelectorAll('[data-gun]').forEach(b => b.addEventListener('click', () => { mrD.gun = Number(b.dataset.gun); renderMusicAds(main).catch(e => toast(e.message, 'error')); }));
  mzSekmeGoster(main);
  ({ genel: mrRapor, kampanya: mrKampanyalar, kural: mrKurallar, deneme: mrDeneme })[mrD.sekme](main.querySelector('#mr-govde'), main);
}
const mrOran = (a, b) => (b > 0 ? a / b : null);

function mrRapor(g) {
  const v = mrD.veri, o = v.ozet, p = v.onceki, S = 'baslayan';
  const kirilim = (l, ad) => mzCubuklar(l.filter(x => x[S] > 0).map(x => ({ ad: ad(x.ad), deger: x[S], o: x })), { alt: s => `${mzYuzde(mrOran(s.o.biten, s.o[S]))} bitti, ${mzYuzde(mrOran(s.o.tik, s.o[S]), 1)} tık` });
  const huni = [['Başladı', o[S]], ['%25', o.q25], ['%50', o.q50], ['%75', o.q75], ['Bitti', o.biten]];
  g.innerHTML = `${o[S] ? '' : `<div class="cc-alert mz-bilgi"><i class="fas fa-circle-info"></i><span>Bu dönemde ölçülmüş gösterim yok. Ölçüm, güncelleme yayına girdikten sonra çalan reklamlarla başlar.</span></div>`}
    <div class="cc-kpis">${mzKpi('Gösterim', mzSayi(o[S]), o[S], p[S])}${mzKpi('Ulaşılan kişi', mzSayi(o.erisim), o.erisim, p.erisim)}
      ${mzKpi('Kişi başı gösterim', o.erisim ? (o[S] / o.erisim).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : '–', null, null, { alt: 'sıklık' })}
      ${mzKpi('Sonuna kadar dinlenen', mzYuzde(mrOran(o.biten, o[S])), mrOran(o.biten, o[S]), mrOran(p.biten, p[S]), { yuzdePuan: true })}
      ${mzKpi('Tıklama oranı', mzYuzde(mrOran(o.tik, o[S]), 1), null, null, { alt: `${mzSayi(o.tik)} tıklama` })}
      ${mzKpi('Tahmini gelir', mzPara(o.harcama), o.harcama, p.harcama)}</div>
    <div class="cc-split"><section class="cc-card"><div class="cc-card-head"><h2>Günlük gösterim</h2></div><div id="mr-g1"></div></section>
      <section class="cc-card"><div class="cc-card-head"><h2>Reklamın ne kadarı dinleniyor</h2><small>Başlayanlara oranı</small></div>${o[S] ? `<div class="mz-huni">${huni.map(([a, n]) => `<div><b>${mzYuzde(n / o[S])}</b><span><i style="height:${(n / o[S]) * 100}%"></i></span><small>${a}</small></div>`).join('')}</div>${o.bozuk ? `<p class="cc-note"><i class="fas fa-triangle-exclamation"></i> ${o.bozuk} kez reklam dosyası yüklenemedi.</p>` : ''}` : mzBos('Veri yok.')}</section></div>
    <section class="cc-card"><div class="cc-card-head"><h2>Reklamlar</h2>${v.reklamlar.length ? '<button type="button" class="cc-btn cc-btn--sm" id="mr-csv"><i class="fas fa-download"></i> CSV indir</button>' : ''}</div>
      ${v.reklamlar.length ? `<div class="mz-tablo-ic"><table class="mz-rapor"><thead><tr><th>Reklam</th><th>Gösterim</th><th>Kişi</th><th>Bitirme</th><th>Tıklama</th><th>Oran</th><th>Gelir</th></tr></thead><tbody>${v.reklamlar.map(a => { const x = a.olcu || {}; return `<tr><td><b>${escHtml(a.title)}</b><small>${escHtml(mrYer(a))}</small></td><td>${mzSayi(x[S])}</td><td>${mzSayi(x.erisim)}</td><td>${mzYuzde(mrOran(x.biten, x[S]))}</td><td>${mzSayi(x.tik)}</td><td>${mzYuzde(mrOran(x.tik, x[S]), 1)}</td><td>${mzPara(x.harcama)}</td></tr>`; }).join('')}</tbody></table></div>` : mzBos('Henüz reklam yok. Kampanyalar sekmesinden ekleyebilirsin.')}</section>
    <div class="cc-split mz-ikili"><section class="cc-card"><div class="cc-card-head"><h2>Saate göre</h2><small>Gösterim</small></div><div id="mr-g2"></div></section>
      <section class="cc-card"><div class="cc-card-head"><h2>Çalan müziğin türüne göre</h2></div>${kirilim(v.tur, mzTur)}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>Ruh haline göre</h2></div>${kirilim(v.ruh, mzRuh)}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>Cihaza göre</h2></div>${kirilim(v.cihaz, x => ({ telefon: 'Telefon', bilgisayar: 'Bilgisayar' })[x] || 'Bilinmiyor')}</section></div>`;
  mzGrafik(g.querySelector('#mr-g1'), { etiketler: v.gunluk.map(x => mzGunAdi(x.gun)), seriler: [{ ad: 'Gösterim', renk: '#338ced', veri: v.gunluk.map(x => x.baslayan) }, { ad: 'Sonuna kadar dinlenen', renk: '#e76624', veri: v.gunluk.map(x => x.biten) }] });
  const s = new Map(v.saat.map(x => [Number(x.ad), x[S]]));
  mzGrafik(g.querySelector('#mr-g2'), { tur: 'cubuk', etiketler: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')), seriler: [{ ad: 'Gösterim', renk: '#338ced', veri: Array.from({ length: 24 }, (_, i) => s.get(i) || 0) }] });
  g.querySelector('#mr-csv')?.addEventListener('click', () => {
    // Basinda = + - @ olan hucreler tablo programinda formul sayilir; etkisizlestir.
    const h = x => { let t = String(x ?? ''); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const satir = [['Reklam', 'Kampanya / set', 'Gösterim', 'Kişi', '%25', '%50', '%75', 'Biten', 'Tıklama', 'Gelir'], ...v.reklamlar.map(a => { const x = a.olcu || {}; return [a.title, mrYer(a), x[S] || 0, x.erisim || 0, x.q25 || 0, x.q50 || 0, x.q75 || 0, x.biten || 0, x.tik || 0, (x.harcama || 0).toFixed(2)]; })];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + satir.map(r => r.map(h).join(';')).join('\n')], { type: 'text/csv' })); a.download = `muzik-reklam-${mrD.gun}-gun.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}
function mrYer(a) { const s = mrD.veri.setler.find(x => x.id === a.set_id), c = s && mrD.veri.kampanyalar.find(x => x.id === s.campaign_id); return s ? `${c?.name || ''} / ${s.name}` : 'Genel'; }

function mrHedefYaz(t = {}) {
  const l = [];
  if (t.genres?.length) l.push(t.genres.map(mzTur).join(', ')); if (t.moods?.length) l.push(t.moods.map(mzRuh).join(', '));
  if (t.artists?.length) l.push(t.artists.join(', ')); if (t.dayparts?.length) l.push(t.dayparts.join(', ')); if (t.weekdays?.length) l.push(t.weekdays.map(x => MR_GUN[x]).join(', '));
  if (t.devices?.length === 1) l.push(t.devices[0]); if (t.audience === 'member') l.push('yalnızca üyeler'); if (t.audience === 'guest') l.push('yalnızca misafirler');
  if (t.age_min || t.age_max) l.push(t.age_max ? `${t.age_min || 13}–${t.age_max} yaş` : `${t.age_min} yaş ve üstü`);
  return l.length ? l : ['Herkese'];
}
function mrKampanyalar(g, main) {
  const v = mrD.veri, yenile = () => renderMusicAds(main).catch(e => toast(e.message, 'error'));
  const reklam = a => `<div class="mr-reklam${Number(a.active) ? '' : ' is-kapali'}"><span class="mr-kapak">${a.cover_url ? `<img src="${escHtml(a.cover_url)}" alt="">` : '<i class="fas fa-music"></i>'}</span><span class="mr-reklam-ad"><b>${escHtml(a.title)}</b><small>${a.duration_seconds ? a.duration_seconds + ' sn, ' : ''}${mzSayi(a.olcu?.baslayan)} gösterim, ${mzYuzde(mrOran(a.olcu?.tik, a.olcu?.baslayan), 1)} tık${Number(a.duration_seconds) > 30 ? ' <span class="cc-pill cc-pill--warn">30 sn’den uzun</span>' : ''}</small></span>
    ${Number(a.active) ? '' : '<span class="cc-pill cc-pill--muted">Kapalı</span>'}<button type="button" class="cc-icon-btn" data-is="dinle" data-url="${escHtml(a.audio_url)}" title="Dinle" aria-label="Dinle"><i class="fas fa-play"></i></button><button type="button" class="cc-icon-btn" data-is="reklam-duzenle" data-id="${a.id}" title="Düzenle" aria-label="Düzenle"><i class="fas fa-pen"></i></button><button type="button" class="cc-icon-btn cc-icon-btn--danger" data-is="reklam-sil" data-id="${a.id}" title="Sil" aria-label="Sil"><i class="fas fa-trash"></i></button></div>`;
  const set = s => { const l = v.reklamlar.filter(a => a.set_id === s.id); const cap = [s.cap_day && `günde ${s.cap_day}`, s.cap_week && `haftada ${s.cap_week}`, s.cap_month && `ayda ${s.cap_month}`].filter(Boolean).join(', ');
    return `<div class="mr-set${s.status === 'active' ? '' : ' is-kapali'}"><div class="mr-set-bas"><div><b>${escHtml(s.name)}</b>${s.status === 'active' ? '' : ' <span class="cc-pill cc-pill--muted">Duraklatıldı</span>'}<small>${cap ? 'Kişi başı ' + cap : 'Kişi başı sınır yok'}. ${MR_DONUS[s.rotation][0]} dönüş. Öncelik ${s.priority}/10.${s.free_minutes ? ` Bitirene ${s.free_minutes} dk reklamsız.` : ''}</small></div>
        <span class="mr-dugmeler"><button type="button" class="cc-btn cc-btn--sm" data-is="reklam-ekle" data-set="${s.id}"><i class="fas fa-plus"></i> Reklam</button><button type="button" class="cc-icon-btn" data-is="set-duzenle" data-id="${s.id}" title="Seti düzenle" aria-label="Seti düzenle"><i class="fas fa-pen"></i></button><button type="button" class="cc-icon-btn cc-icon-btn--danger" data-is="set-sil" data-id="${s.id}" title="Seti sil" aria-label="Seti sil"><i class="fas fa-trash"></i></button></span></div>
      <div class="cc-chips mr-hedef">${mrHedefYaz(s.targeting).map(x => `<span class="cc-chip-static">${escHtml(x)}</span>`).join('')}</div>${l.map(reklam).join('') || '<p class="cc-muted">Bu sette reklam yok. Eklemeden yayına çıkmaz.</p>'}</div>`; };
  const kampanya = c => {
    const t = c.tempo || { toplam: 0, bugun: 0, harcama: 0 }, simdi = Date.now(), bitti = c.end_at && new Date(c.end_at) < simdi, bekler = c.start_at && new Date(c.start_at) > simdi, dolu = c.goal_impressions > 0 && t.toplam >= c.goal_impressions;
    const durum = c.status !== 'active' ? ['Duraklatıldı', 'muted'] : bitti ? ['Süresi bitti', 'muted'] : dolu ? ['Hedef doldu', 'info'] : bekler ? ['Başlamayı bekliyor', 'warn'] : ['Yayında', 'on'];
    const oran = c.goal_impressions ? Math.min(1, t.toplam / c.goal_impressions) : null;
    const tempo = t.oran === null || t.oran === undefined || durum[1] !== 'on' ? '' : t.oran < 0.8 ? 'Geride: önceliği artırıldı' : t.oran > 1.1 ? 'Önde: yavaşlatılıyor' : 'Tam zamanında';
    return `<section class="cc-card mr-kampanya"><div class="mr-kmp-bas"><div><h2>${escHtml(c.name)} <span class="cc-pill cc-pill--${durum[1]}">${durum[0]}</span></h2><small>${[c.advertiser && escHtml(c.advertiser), MR_AMAC[c.objective], c.start_at || c.end_at ? `${mzTarih(c.start_at) || '…'} – ${mzTarih(c.end_at) || 'süresiz'}` : 'Süresiz'].filter(Boolean).join(' · ')}</small></div>
        <span class="mr-dugmeler"><label class="cc-toggle mr-anahtar" title="Yayın"><input type="checkbox" data-is="kmp-durum" data-id="${c.id}" ${c.status === 'active' ? 'checked' : ''} aria-label="${escHtml(c.name)} yayında"><span class="cc-switch"></span></label><button type="button" class="cc-btn cc-btn--sm" data-is="set-ekle" data-kmp="${c.id}"><i class="fas fa-plus"></i> Reklam seti</button><button type="button" class="cc-icon-btn" data-is="kmp-duzenle" data-id="${c.id}" title="Kampanyayı düzenle" aria-label="Kampanyayı düzenle"><i class="fas fa-pen"></i></button><button type="button" class="cc-icon-btn cc-icon-btn--danger" data-is="kmp-sil" data-id="${c.id}" title="Kampanyayı sil" aria-label="Kampanyayı sil"><i class="fas fa-trash"></i></button></span></div>
      <div class="mr-ilerleme"><div class="mr-ilerleme-yol">${oran === null ? '' : `<i style="width:${oran * 100}%"></i>`}${t.gecen !== undefined && t.gecen !== null && oran !== null ? `<u style="left:${t.gecen * 100}%" title="Bugün olması gereken yer"></u>` : ''}</div>
        <small>${mzSayi(t.toplam)}${c.goal_impressions ? ` / ${mzSayi(c.goal_impressions)}` : ''} gösterim, bugün ${mzSayi(t.bugun)}${c.daily_impressions ? ` / ${mzSayi(c.daily_impressions)}` : ''}${c.cpm ? `, ${mzPara(t.harcama)}${c.budget_amount ? ` / ${mzPara(c.budget_amount)}` : ''}` : ''}${tempo ? `. ${tempo}.` : ''}</small></div>
      ${v.setler.filter(s => s.campaign_id === c.id).map(set).join('') || '<p class="cc-muted">Reklam seti yok. Kime ve ne sıklıkta gösterileceğini belirlemek için bir set ekle.</p>'}</section>`;
  };
  const genel = v.reklamlar.filter(a => !a.set_id);
  g.innerHTML = `<div class="cc-toolbar"><button type="button" class="cc-btn cc-btn--primary" data-is="kmp-ekle"><i class="fas fa-plus"></i> Yeni kampanya</button><button type="button" class="cc-btn" data-is="reklam-ekle" data-set=""><i class="fas fa-plus"></i> Hedefsiz reklam</button></div>
    ${v.kampanyalar.map(kampanya).join('') || `<section class="cc-card">${mzBos('Henüz kampanya yok. Kampanya tarih ve hedefi, içindeki setler kime çıkacağını belirler.', 'fa-layer-group')}</section>`}
    <section class="cc-card"><div class="cc-card-head"><h2>Genel reklamlar</h2><small>Hedefsiz ve sınırsız; herkese çıkabilir</small></div>${genel.map(reklam).join('') || '<p class="cc-muted">Hedefsiz reklam yok.</p>'}</section>`;
  let ses = null;
  g.addEventListener('click', async e => {
    const b = e.target.closest('button[data-is]'); if (!b) return;
    const id = b.dataset.id, is = b.dataset.is, bul = l => l.find(x => String(x.id) === String(id));
    const sil = async (yol, soru) => { if (!await ccConfirm(soru)) return; try { await adminApi(yol, { method: 'DELETE' }); toast('Silindi'); yenile(); } catch (x) { toast(x.message, 'error'); } };
    if (is === 'kmp-ekle') mrKampanyaForm(null, yenile); if (is === 'kmp-duzenle') mrKampanyaForm(bul(v.kampanyalar), yenile);
    if (is === 'set-ekle') mrSetForm(null, b.dataset.kmp, yenile); if (is === 'set-duzenle') mrSetForm(bul(v.setler), null, yenile);
    if (is === 'reklam-ekle') mrReklamForm(null, b.dataset.set, yenile); if (is === 'reklam-duzenle') mrReklamForm(bul(v.reklamlar), null, yenile);
    if (is === 'kmp-sil') sil('/music-ads/campaigns/' + id, `“${bul(v.kampanyalar).name}” kampanyası ve setleri silinsin mi? Reklamları kapatılıp “Genel” altına taşınır.`);
    if (is === 'set-sil') sil('/music-ads/sets/' + id, `“${bul(v.setler).name}” seti silinsin mi? Reklamları kapatılıp “Genel” altına taşınır.`);
    if (is === 'reklam-sil') sil('/music-ads/' + id, `“${bul(v.reklamlar).title}” reklamı, dosyaları ve ölçümleri kalıcı olarak silinsin mi?`);
    if (is === 'dinle') { const ayni = ses && ses.dugme === b && !ses.a.paused; if (ses) { ses.a.pause(); ses.dugme.querySelector('i').className = 'fas fa-play'; } if (ayni) return; const a = new Audio(b.dataset.url); ses = { a, dugme: b }; b.querySelector('i').className = 'fas fa-pause'; const dur = () => { b.querySelector('i').className = 'fas fa-play'; }; a.onended = dur; a.play().catch(() => { dur(); toast('Ses dosyası açılamadı.', 'error'); }); const goz = setInterval(() => { if (!b.isConnected) { a.pause(); clearInterval(goz); } else if (a.paused) clearInterval(goz); }, 500); }
  });
  g.addEventListener('change', async e => { const i = e.target.closest('[data-is="kmp-durum"]'); if (!i) return; try { await adminApi(`/music-ads/campaigns/${i.dataset.id}/status`, { method: 'PUT', body: JSON.stringify({ status: i.checked ? 'active' : 'paused' }) }); toast(i.checked ? 'Kampanya yayında' : 'Kampanya duraklatıldı'); yenile(); } catch (x) { i.checked = !i.checked; toast(x.message, 'error'); } });
}

/* --- Formlar --- */
const mrAlan = (ad, etiket, ic, not = '') => `<label class="cc-field"><span>${etiket}</span>${ic}${not ? `<small class="cc-muted">${not}</small>` : ''}</label>`;
const mrSec = (id, l, s) => `<select id="${id}">${l.map(([v, a]) => `<option value="${v}" ${String(v) === String(s) ? 'selected' : ''}>${escHtml(a)}</option>`).join('')}</select>`;
function mrFormBagla(kaydet, yenile) {
  document.getElementById('mr-form').addEventListener('submit', async e => {
    e.preventDefault(); const b = e.target.querySelector('[type=submit]'), h = document.getElementById('mr-hata'); b.disabled = true; h.textContent = '';
    try { await kaydet(id => document.getElementById(id).value); hideModal(); toast('Kaydedildi'); yenile(); } catch (x) { h.textContent = x.message; b.disabled = false; }
  });
}
const mrFormSon = '<p id="mr-hata" class="cc-result-error" role="alert"></p><button type="submit" class="cc-btn cc-btn--primary mr-tam">Kaydet</button>';
function mrKampanyaForm(c, yenile) {
  showModal(c ? 'Kampanyayı düzenle' : 'Yeni kampanya', `<form id="mr-form" class="mz">
    ${mrAlan('ad', 'Kampanya adı', `<input id="mr-ad" required maxlength="120" value="${escHtml(c?.name || '')}">`)}
    <div class="cc-form-grid">${mrAlan('', 'Reklamveren', `<input id="mr-rv" maxlength="120" value="${escHtml(c?.advertiser || '')}">`)}${mrAlan('', 'Amaç', mrSec('mr-amac', Object.entries(MR_AMAC), c?.objective))}
      ${mrAlan('', 'Başlangıç', `<input id="mr-bas" type="datetime-local" value="${mzYerelTarih(c?.start_at)}">`)}${mrAlan('', 'Bitiş', `<input id="mr-son" type="datetime-local" value="${mzYerelTarih(c?.end_at)}">`)}
      ${mrAlan('', 'Toplam gösterim hedefi', `<input id="mr-hedef" type="number" min="0" value="${c?.goal_impressions || 0}">`, '0: sınırsız. Tarihlerle birlikte girilirse gösterim günlere yayılır')}${mrAlan('', 'Günlük en çok gösterim', `<input id="mr-gun" type="number" min="0" value="${c?.daily_impressions || 0}">`, '0: sınırsız')}
      ${mrAlan('', '1000 gösterim ücreti (₺)', `<input id="mr-cpm" type="number" min="0" step="0.01" value="${c?.cpm || 0}">`, 'Rapordaki tahmini gelir bununla hesaplanır')}${mrAlan('', 'Bütçe (₺)', `<input id="mr-butce" type="number" min="0" step="0.01" value="${c?.budget_amount || 0}">`, 'Dolunca durur. 0: sınırsız')}</div>
    ${mrAlan('', 'Not', `<textarea id="mr-not" rows="2" maxlength="1000">${escHtml(c?.notes || '')}</textarea>`)}
    <label class="cc-toggle"><input type="checkbox" id="mr-akt" ${!c || c.status === 'active' ? 'checked' : ''}><span class="cc-switch"></span><span><strong>Yayında</strong><small>Set ve reklam eklenince çalmaya başlar</small></span></label>${mrFormSon}</form>`);
  mrFormBagla(al => adminApi('/music-ads/campaigns' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', body: JSON.stringify({ name: al('mr-ad'), advertiser: al('mr-rv'), objective: al('mr-amac'), start_at: al('mr-bas') ? new Date(al('mr-bas')).toISOString() : null, end_at: al('mr-son') ? new Date(al('mr-son')).toISOString() : null, goal_impressions: al('mr-hedef'), daily_impressions: al('mr-gun'), cpm: al('mr-cpm'), budget_amount: al('mr-butce'), notes: al('mr-not'), status: document.getElementById('mr-akt').checked ? 'active' : 'paused' }) }), yenile);
}
function mrSetForm(s, kmp, yenile) {
  const t = s?.targeting || {}, cipler = (ad, etiket, l, sec = []) => `<fieldset class="mr-cipler" data-hedef="${ad}"><legend>${etiket}</legend>${l.map(([v, a]) => `<label class="cc-chip"><input type="checkbox" value="${v}" ${sec?.includes(v) ? 'checked' : ''}><span>${a}</span></label>`).join('')}</fieldset>`;
  showModal(s ? 'Reklam setini düzenle' : 'Yeni reklam seti', `<form id="mr-form" class="mz">
    ${mrAlan('', 'Set adı', `<input id="mr-ad" required maxlength="120" placeholder="Örn. Akşam sanat müziği dinleyenler" value="${escHtml(s?.name || '')}">`)}
    <h3 class="cc-subhead">Kime çıksın</h3><p class="cc-muted">Boş bıraktığın başlık herkesi kapsar.</p>
    ${cipler('genres', 'O an çalan tür', Object.entries(MZ_TUR).filter(([k]) => !['konuşma', 'diğer', 'bilinmiyor'].includes(k)), t.genres)}${cipler('moods', 'O an çalan ruh hali', Object.entries(MZ_RUH).filter(([k]) => k !== 'nötr'), t.moods)}
    ${cipler('dayparts', 'Günün vakti', [['sabah', 'Sabah 06–12'], ['öğleden sonra', 'Öğleden sonra 12–18'], ['akşam', 'Akşam 18–24'], ['gece', 'Gece 00–06']], t.dayparts)}${cipler('weekdays', 'Gün', Object.entries(MR_GUN), t.weekdays)}${cipler('devices', 'Cihaz', [['telefon', 'Telefon'], ['bilgisayar', 'Bilgisayar']], t.devices)}
    <div class="cc-form-grid">${mrAlan('', 'Sanatçılar', `<input id="mr-san" placeholder="Virgülle ayır" value="${escHtml((t.artists || []).join(', '))}">`)}${mrAlan('', 'Kitle', mrSec('mr-kitle', [['all', 'Herkes'], ['member', 'Yalnızca üyeler'], ['guest', 'Yalnızca misafirler']], t.audience))}
      ${mrAlan('', 'En küçük yaş', `<input id="mr-y1" type="number" min="13" max="99" value="${t.age_min || ''}">`, 'Yaş girilirse doğum tarihi bilinmeyene çıkmaz')}${mrAlan('', 'En büyük yaş', `<input id="mr-y2" type="number" min="13" max="99" value="${t.age_max || ''}">`)}</div>
    <h3 class="cc-subhead">Ne sıklıkta</h3><div class="cc-form-grid">${mrAlan('', 'Kişi başı günde', `<input id="mr-c1" type="number" min="0" max="50" value="${s?.cap_day ?? 5}">`, '0: sınırsız')}${mrAlan('', 'Kişi başı haftada', `<input id="mr-c2" type="number" min="0" max="200" value="${s?.cap_week ?? 0}">`)}${mrAlan('', 'Kişi başı ayda', `<input id="mr-c3" type="number" min="0" max="500" value="${s?.cap_month ?? 0}">`)}
      ${mrAlan('', 'Öncelik (1–10)', `<input id="mr-onc" type="number" min="1" max="10" value="${s?.priority ?? 5}">`)}${mrAlan('', 'Reklam dönüşü', mrSec('mr-don', Object.entries(MR_DONUS).map(([k, [a, b]]) => [k, `${a}: ${b}`]), s?.rotation))}${mrAlan('', 'Tempo', mrSec('mr-tem', [['even', 'Günlere yay'], ['fast', 'Olabildiğince hızlı']], s?.pacing))}
      ${mrAlan('', 'Bitirene reklamsız dakika', `<input id="mr-ser" type="number" min="0" max="120" value="${s?.free_minutes ?? 0}">`, 'Örn. 30 yazarsan reklamı bitiren 30 dakika reklam duymaz')}</div>
    <label class="cc-toggle"><input type="checkbox" id="mr-akt" ${!s || s.status === 'active' ? 'checked' : ''}><span class="cc-switch"></span><span><strong>Set açık</strong></span></label>${mrFormSon}</form>`);
  mrFormBagla(al => { const h = { artists: al('mr-san').split(',').map(x => x.trim()).filter(Boolean), audience: al('mr-kitle'), age_min: al('mr-y1'), age_max: al('mr-y2') }; document.querySelectorAll('#mr-form [data-hedef]').forEach(f => { h[f.dataset.hedef] = [...f.querySelectorAll('input:checked')].map(i => i.value); });
    return adminApi('/music-ads/sets' + (s ? '/' + s.id : ''), { method: s ? 'PUT' : 'POST', body: JSON.stringify({ campaign_id: kmp, name: al('mr-ad'), targeting: h, cap_day: al('mr-c1'), cap_week: al('mr-c2'), cap_month: al('mr-c3'), priority: al('mr-onc'), rotation: al('mr-don'), pacing: al('mr-tem'), free_minutes: al('mr-ser'), status: document.getElementById('mr-akt').checked ? 'active' : 'paused' }) }); }, yenile);
}
function mrReklamForm(a, set, yenile) {
  const setler = [['', 'Genel (hedefsiz)'], ...mrD.veri.setler.map(s => [s.id, `${mrD.veri.kampanyalar.find(c => c.id === s.campaign_id)?.name || ''} / ${s.name}`])];
  showModal(a ? 'Reklamı düzenle' : 'Yeni ses reklamı', `<form id="mr-form" class="mz">
    ${mrAlan('', 'Başlık', `<input id="mr-ad" required maxlength="120" value="${escHtml(a?.title || '')}">`)}
    <div class="cc-form-grid">${mrAlan('', 'Reklam seti', mrSec('mr-set', setler, a ? a.set_id || '' : set || ''))}${mrAlan('', 'Setteki sırası', `<input id="mr-sira" type="number" min="0" max="999" value="${a?.sequence || 0}">`, 'Yalnızca sıralı dönüşte')}
      ${mrAlan('', 'Tıklama adresi', `<input id="mr-site" placeholder="https://ornek.com" value="${escHtml(a?.site_url || '')}">`)}${mrAlan('', 'Düğme yazısı', `<input id="mr-cta" maxlength="30" placeholder="Siteye Git" value="${escHtml(a?.cta_text || '')}">`)}
      ${mrAlan('', 'Ses dosyası', `<input id="mr-ses" type="file" accept="audio/*" ${a ? '' : 'required'}>`, a ? 'Değiştirmek için seç' : 'En çok 30 saniye önerilir')}${mrAlan('', 'Kapak görseli', '<input id="mr-kap" type="file" accept="image/*">', 'Kare, en az 600×600')}</div>
    <p class="cc-muted" id="mr-sure">${a?.duration_seconds ? `Süre: ${a.duration_seconds} sn` : ''}</p>
    <div class="cc-form-grid" id="mr-genel">${mrAlan('', 'Öncelik', `<input id="mr-onc" type="number" min="0" value="${a?.priority || 0}">`)}${mrAlan('', 'Boost puanı', `<input id="mr-boost" type="number" min="0" value="${a?.boost_points || 0}">`)}</div>
    ${a ? `<p class="cc-muted">Reklamveren panel kodu: <b>${escHtml(a.portal_code)}</b></p>` : ''}
    <label class="cc-toggle"><input type="checkbox" id="mr-akt" ${!a || Number(a.active) ? 'checked' : ''}><span class="cc-switch"></span><span><strong>Reklam açık</strong></span></label>${mrFormSon}</form>`);
  let sure = a?.duration_seconds || 0; const genel = () => { document.getElementById('mr-genel').hidden = !!document.getElementById('mr-set').value; };
  document.getElementById('mr-set').addEventListener('change', genel); genel();
  // Sure burada olculur: sunucu "reklam bitti" bildirimini buna gore denetler.
  const olc = kaynak => new Promise(c => { const s = new Audio(); s.preload = 'metadata'; const bit = v => { clearTimeout(z); c(v); }; const z = setTimeout(() => bit(0), 8000); s.onloadedmetadata = () => bit(Number.isFinite(s.duration) ? Math.round(s.duration) : 0); s.onerror = () => bit(0); s.src = kaynak; });
  let olcum = !sure && a?.audio_url ? olc(a.audio_url).then(v => { sure = v; }) : Promise.resolve();
  document.getElementById('mr-ses').addEventListener('change', e => { const d = e.target.files[0]; if (!d) return; const u = URL.createObjectURL(d), y = document.getElementById('mr-sure'); y.textContent = 'Süre ölçülüyor…'; olcum = olc(u).then(v => { sure = v; URL.revokeObjectURL(u); y.textContent = v ? `Süre: ${v} sn${v > 30 ? '. 30 saniyeden uzun reklamlar daha çok terk edilir.' : ''}` : 'Süre okunamadı.'; }); });
  mrFormBagla(async al => { await olcum; const f = new FormData(); for (const [k, id] of [['title', 'mr-ad'], ['set_id', 'mr-set'], ['sequence', 'mr-sira'], ['site_url', 'mr-site'], ['cta_text', 'mr-cta'], ['priority', 'mr-onc'], ['boost_points', 'mr-boost']]) f.append(k, al(id)); f.append('duration_seconds', sure); f.append('active', document.getElementById('mr-akt').checked);
    const s = document.getElementById('mr-ses').files[0], k = document.getElementById('mr-kap').files[0]; if (s) f.append('audio', s); if (k) f.append('cover', k);
    const r = await fetch('/api/admin/music-ads' + (a ? '/' + a.id : ''), { method: a ? 'PUT' : 'POST', headers: { 'X-Admin-Token': adminToken }, body: f }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Kaydedilemedi.'); }, yenile);
}

function mrKurallar(g, main) {
  const a = { ...mrD.veri.ayar };
  const secim = (ad, l) => `<div class="mz-hazir" role="radiogroup">${l.map(([v, b, k]) => `<button type="button" role="radio" aria-checked="${a[ad] === v}" class="${a[ad] === v ? 'is-active' : ''}" data-ad="${ad}" data-v="${v}"><b>${b}</b><small>${k}</small></button>`).join('')}</div>`;
  const kay = (ad, e, k, mn, mx, br, gor = true) => `<div class="mz-kay" ${gor ? '' : 'hidden'}><label for="mr-k-${ad}"><b>${e}</b><small>${k}</small></label><input type="range" id="mr-k-${ad}" data-k="${ad}" min="${mn}" max="${mx}" value="${a[ad]}"><output>${ad === 'daily_cap' && !a[ad] ? 'sınırsız' : a[ad] + br}</output></div>`;
  const ciz = () => {
    g.innerHTML = `<section class="cc-card"><div class="cc-card-head"><h2>Ne zaman girsin</h2></div>${secim('mode', [['interval', 'Şarkı sayısına göre', 'Belirli sayıda şarkıda bir'], ['time', 'Süreye göre', 'Dinlerken belirli dakikada bir'], ['random', 'Rastgele', 'Her şarkıda bir olasılıkla']])}
        ${kay('interval', 'Kaç şarkıda bir', 'Bir şarkı en az 20 saniye dinlenince sayılır, aynı şarkı günde bir kez', 1, 20, ' şarkı', a.mode === 'interval')}${kay('minutes', 'Kaç dakikada bir', '30 dakikadan uzun ara verilirse baştan sayılır', 5, 120, ' dk', a.mode === 'time')}
        ${a.mode === 'random' ? secim('random_frequency', [['rare', 'Nadir', 'Şarkıların %15’inde'], ['medium', 'Orta', 'Şarkıların %30’unda'], ['frequent', 'Sık', 'Şarkıların %50’sinde']]) : ''}</section>
      <section class="cc-card"><div class="cc-card-head"><h2>Nasıl girsin</h2></div>${secim('placement', [['between', 'Şarkılar arasında', 'Şarkı bitince ya da değişince'], ['instant', 'Hemen', 'Şarkıyı ortasından keser']])}
        ${kay('ad_count', 'Arka arkaya reklam', 'Bir arada en çok kaç reklam çalsın', 1, 10, ' reklam')}${kay('daily_cap', 'Kişi başı günlük üst sınır', 'Bütün reklamlar toplamı. 0 sınırsız demek', 0, 50, ' reklam')}</section>
      <div class="cc-alert mz-bilgi"><i class="fas fa-circle-info"></i><span>Reklam atlanamaz, ileri sarılamaz ve çalarken başka şarkı açılamaz. VIP ve Plus üyeler hiç reklam duymaz.</span></div>
      <div class="cc-actionbar"><button type="button" class="cc-btn cc-btn--primary" id="mr-k-kaydet" ${Object.keys(a).some(k => a[k] !== mrD.veri.ayar[k]) ? '' : 'disabled'}><i class="fas fa-floppy-disk"></i> Kaydet</button></div>`;
    g.querySelectorAll('[data-ad]').forEach(b => b.addEventListener('click', () => { a[b.dataset.ad] = b.dataset.v; ciz(); }));
    g.querySelectorAll('[data-k]').forEach(i => i.addEventListener('input', () => { a[i.dataset.k] = Number(i.value); const o = i.nextElementSibling; o.textContent = i.dataset.k === 'daily_cap' && !a.daily_cap ? 'sınırsız' : i.value + ({ interval: ' şarkı', minutes: ' dk' }[i.dataset.k] || ' reklam'); g.querySelector('#mr-k-kaydet').disabled = false; }));
    g.querySelector('#mr-k-kaydet').addEventListener('click', async () => { try { mrD.veri.ayar = await adminApi('/music-ad-settings', { method: 'PUT', body: JSON.stringify(a) }); toast('Yayın kuralları kaydedildi'); mrKurallar(g, main); } catch (e) { toast(e.message, 'error'); } });
  };
  ciz();
}

function mrDeneme(g) {
  const d = mrD.deneme;
  g.innerHTML = `<div class="mz-iki"><section class="cc-card mz-form"><div class="cc-card-head"><h2>Dinleyici kur</h2></div>
      ${mrAlan('', 'Kullanıcı', `<input id="mr-d-user" placeholder="Boş: misafir" value="${escHtml(d.user)}">`)}${mrAlan('', 'Çalan tür', mrSec('mr-d-genre', [['', 'Bilinmiyor'], ...Object.entries(MZ_TUR).filter(([k]) => !['konuşma', 'diğer', 'bilinmiyor'].includes(k))], d.genre))}${mrAlan('', 'Ruh hali', mrSec('mr-d-mood', [['', 'Bilinmiyor'], ...Object.entries(MZ_RUH).filter(([k]) => k !== 'nötr')], d.mood))}
      ${mrAlan('', 'Cihaz', mrSec('mr-d-device', [['telefon', 'Telefon'], ['bilgisayar', 'Bilgisayar']], d.device))}${mrAlan('', 'Saat', mrSec('mr-d-hour', [['', 'Şimdi'], ...Array.from({ length: 24 }, (_, i) => [i, String(i).padStart(2, '0') + ':00'])], d.hour))}
      <button type="button" class="cc-btn cc-btn--primary" id="mr-d-bak"><i class="fas fa-play"></i> Bak</button></section><div id="mr-d-sonuc">${mzBos('Hangi reklamın çıkacağını, çıkmayanların neden çıkmadığını burada görürsün.', 'fa-flask')}</div></div>`;
  g.querySelector('#mr-d-bak').addEventListener('click', async () => {
    for (const k of Object.keys(d)) d[k] = g.querySelector('#mr-d-' + k).value.trim();
    const s = g.querySelector('#mr-d-sonuc');
    try {
      const r = await adminApi('/music-ads/simulate?' + new URLSearchParams(d));
      s.innerHTML = `${r.muaf ? '<div class="cc-alert mz-bilgi"><i class="fas fa-crown"></i><span>Bu kullanıcı VIP ya da Plus; gerçekte hiç reklam duymaz.</span></div>' : ''}<section class="cc-card"><div class="cc-card-head"><h2>Reklam sırası gelseydi</h2><small>1000 denemede çıkma payı</small></div>${r.liste.length ? `<div class="mr-olasi">${r.liste.map(x => `<div class="${x.uygun ? '' : 'is-kapali'}"><span><b>${escHtml(x.title)}</b><small>${escHtml([x.kampanya, x.set].filter(Boolean).join(' / '))}</small></span>${x.uygun ? `<span class="mz-cubuk-yol"><i style="width:${x.olasilik * 100}%;background:#338ced"></i></span><b>${mzYuzde(x.olasilik)}</b>` : `<small class="mr-red">${escHtml(x.red.join(' · '))}</small>`}</div>`).join('')}</div>` : mzBos('Hiç reklam yok.')}</section>`;
    } catch (e) { s.innerHTML = `<div class="cc-empty cc-empty--error">${escHtml(e.message)}</div>`; }
  });
}
