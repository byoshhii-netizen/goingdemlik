/*
 * CigCig Sesli Arama — WhatsApp tarzı birebir ve grup sesli arama (WebRTC)
 * - Sinyalleşme socket.io (sunucu) üzerinden; ses doğrudan cihazlar arasında akar.
 * - Grup aramasında her katılımcı diğerleriyle ayrı bağlantı kurar (mesh).
 * - Gelen arama ekranı, zil sesi + titreşim, küçültülebilir arama penceresi,
 *   mikrofon kapatma, hoparlör seçimi (destekleyen tarayıcılarda), konuşan kişi göstergesi.
 */
(function () {
  'use strict';

  const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const fmt = seconds => {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
  };
  const avatarHTML = (user, cls = '') => user?.avatar
    ? `<img class="av-foto cgc-avatar ${cls}" src="${esc(user.avatar)}" alt="" draggable="false" />`
    : `<span class="cgc-avatar cgc-avatar-ph ${cls}">${esc(String(user?.nickname || user?.username || '?').charAt(0).toLocaleUpperCase('tr-TR'))}</span>`;
  const nameOf = user => user?.nickname || user?.username || 'Kullanıcı';
  // Ses odasinda ne kadardir durdugu: "yeni", "12 dk", "3 sa 5 dk", "1 g 4 sa"
  const sure = giris => {
    const dk = Math.floor((Date.now() - new Date(giris).getTime()) / 60000);
    if (!(dk >= 1)) return 'yeni';
    if (dk < 60) return `${dk} dk`;
    const sa = Math.floor(dk / 60);
    return sa < 24 ? `${sa} sa${dk % 60 ? ` ${dk % 60} dk` : ''}` : `${Math.floor(sa / 24)} g${sa % 24 ? ` ${sa % 24} sa` : ''}`;
  };
  const odaMi = () => call?.type === 'group';

  // Ses efekti (ses filtresi) yetkisi. Yonetim panelindeki
  // "call_voice_effects_scope" ayari belirler:
  //   founder  -> yalnizca Kurucu hesabinda gorunur (varsayilan)
  //   everyone -> herkeste gorunur
  //   off      -> hic kimsede gorunmez
  function voiceEffectsAllowed() {
    const scope = String(window.callVoiceEffectsScope || 'founder').toLowerCase();
    if (scope === 'off') return false;
    if (scope === 'everyone') return true;
    try { return Boolean(window.currentUser?.is_founder ?? currentUser?.is_founder); }
    catch { return false; }
  }

  let socket = null;
  let call = null; // aktif arama durumu
  let lastRenderKey = null; // ekranin yapisal imzasi: degismediyse yeniden cizilmez
  let incoming = null; // çalan arama
  let ringer = null;

  // ---------- Zil sesi (dosya gerektirmez) ----------
  function startRinging(outgoing = false) {
    stopRinging();
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.frequency.value = outgoing ? 425 : 660;
      osc2.frequency.value = outgoing ? 425 : 880;
      osc1.connect(gain); osc2.connect(gain);
      osc1.start(); osc2.start();
      let on = false;
      const pattern = outgoing ? [1000, 3000] : [400, 200, 400, 1600];
      let step = 0;
      const tick = () => {
        on = step % 2 === 0;
        gain.gain.setTargetAtTime(on ? (outgoing ? 0.05 : 0.09) : 0, ctx.currentTime, 0.02);
        if (!outgoing && on) { try { navigator.vibrate?.([300, 150, 300]); } catch { /* yoksay */ } }
        const wait = pattern[step % pattern.length];
        step += 1;
        ringer.timer = setTimeout(tick, wait);
      };
      ringer = { ctx, timer: 0 };
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      tick();
    } catch { /* zil opsiyonel */ }
  }
  function stopRinging() {
    if (!ringer) return;
    clearTimeout(ringer.timer);
    ringer.ctx.close().catch(() => {});
    ringer = null;
    try { navigator.vibrate?.(0); } catch { /* yoksay */ }
  }

  // ---------- Mikrofon ----------
  async function getMic() {
    // Kullanici daha once bir mikrofon sectiyse aramaya onunla baslanir.
    let secili = '';
    try { secili = localStorage.getItem('cigcig_call_input') || ''; } catch { /* yoksay */ }
    if (secili) {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: secili } } });
      } catch { /* cihaz takili degilse varsayilana dus */ }
    }
    if (window.CigCigVoice?.acquireMicrophone) return window.CigCigVoice.acquireMicrophone();
    return navigator.mediaDevices.getUserMedia({ audio: true });
  }

  // ---------- Ses efektleri ----------
  // Mikrofon sesi WebAudio zincirinden geçirilir; karşı tarafa işlenmiş ses gider.
  const VOICE_EFFECTS = [
    { id: 'none', label: 'Normal', icon: 'fa-microphone' },
    { id: 'deep', label: 'Kalın', icon: 'fa-user-secret' },
    { id: 'high', label: 'İnce', icon: 'fa-child-reaching' },
    { id: 'robot', label: 'Robot', icon: 'fa-robot' },
    { id: 'echo', label: 'Yankı', icon: 'fa-water' },
    { id: 'radio', label: 'Telsiz', icon: 'fa-tower-broadcast' }
  ];

  // Gecikme hattı tabanlı perde kaydırıcı (iki kanal çapraz geçişli)
  function buildPitchShifter(ctx, ratio) {
    const windowSize = 0.1;
    const input = ctx.createGain();
    const output = ctx.createGain();
    const sweep = ctx.createOscillator();
    sweep.type = 'sawtooth';
    sweep.frequency.value = Math.abs(1 - ratio) / windowSize || 0.001;
    const fade = ctx.createOscillator();
    fade.type = 'triangle';
    fade.frequency.value = sweep.frequency.value;
    const nodes = [sweep, fade];
    for (let index = 0; index < 2; index++) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = windowSize / 2;
      const depth = ctx.createGain();
      depth.gain.value = (ratio < 1 ? 1 : -1) * windowSize / 2;
      const phase = ctx.createGain();
      phase.gain.value = index === 0 ? 1 : -1;
      sweep.connect(phase).connect(depth).connect(delay.delayTime);
      const win = ctx.createGain();
      win.gain.value = 0.5;
      const winDepth = ctx.createGain();
      winDepth.gain.value = index === 0 ? 0.5 : -0.5;
      fade.connect(winDepth).connect(win.gain);
      input.connect(delay).connect(win).connect(output);
      nodes.push(delay, depth, phase, win, winDepth);
    }
    sweep.start(); fade.start();
    return { input, output, nodes };
  }

  function buildEffectChain(ctx, source, effectId) {
    const extra = [];
    let tail = source;
    const connect = node => { tail.connect(node); tail = node; return node; };
    if (effectId === 'deep' || effectId === 'high') {
      const shifter = buildPitchShifter(ctx, effectId === 'deep' ? 0.72 : 1.5);
      tail.connect(shifter.input);
      tail = shifter.output;
      extra.push(...shifter.nodes);
      const tone = ctx.createBiquadFilter();
      tone.type = effectId === 'deep' ? 'lowshelf' : 'highshelf';
      tone.frequency.value = effectId === 'deep' ? 320 : 2200;
      tone.gain.value = 5;
      extra.push(connect(tone));
    } else if (effectId === 'robot') {
      const ring = ctx.createGain();
      ring.gain.value = 0;
      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.value = 58;
      carrier.connect(ring.gain);
      carrier.start();
      extra.push(connect(ring), carrier);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1100;
      band.Q.value = 0.9;
      extra.push(connect(band));
    } else if (effectId === 'echo') {
      const split = tail;
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.23;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.34;
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      const mix = ctx.createGain();
      split.connect(mix);
      split.connect(delay);
      delay.connect(feedback).connect(delay);
      delay.connect(wet).connect(mix);
      tail = mix;
      extra.push(delay, feedback, wet, mix);
    } else if (effectId === 'radio') {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1500;
      band.Q.value = 1.4;
      extra.push(connect(band));
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 4);
      }
      shaper.curve = curve;
      extra.push(connect(shaper));
    }
    return { output: tail, extra };
  }

  // Zinciri (yeniden) kurar; call.stream her zaman karşı tarafa giden akıştır.
  function applyVoiceEffect(effectId) {
    if (!call?.rawStream) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    call.effect = effectId;
    try { localStorage.setItem('cigcig_call_effect', effectId); } catch { /* yoksay */ }
    if (effectId === 'none' && !call.effectCtx) { syncCallChrome(); return; }
    if (!call.effectCtx) {
      call.effectCtx = new Ctx();
      call.effectSource = call.effectCtx.createMediaStreamSource(call.rawStream);
      call.effectDest = call.effectCtx.createMediaStreamDestination();
      const outTrack = call.effectDest.stream.getAudioTracks()[0];
      outTrack.enabled = !call.muted;
      // Eşlere giden parçayı değiştir
      for (const peer of call.peers.values()) {
        const sender = peer.pc.getSenders().find(item => item.track?.kind === 'audio');
        sender?.replaceTrack(outTrack).catch(() => {});
      }
      call.stream = call.effectDest.stream;
    }
    call.effectCtx.resume?.().catch(() => {});
    call.effectNodes?.forEach(node => { try { node.disconnect(); node.stop?.(); } catch { /* yoksay */ } });
    try { call.effectSource.disconnect(); } catch { /* yoksay */ }
    const { output, extra } = buildEffectChain(call.effectCtx, call.effectSource, effectId);
    output.connect(call.effectDest);
    call.effectNodes = extra;
    // Yalnizca dugme durumlari guncellenir: ekran yeniden cizilirse acik olan
    // efekt listesi kapanir ve arama ekrani bir an "gidip gelir".
    syncCallChrome();
  }

  function renderEffectSheet() {
    const root = document.getElementById('cgc-root');
    if (!root || !call || !voiceEffectsAllowed()) return;
    const existing = root.querySelector('.cgc-fx-sheet');
    if (existing) { existing.remove(); return; }
    const sheet = document.createElement('div');
    sheet.className = 'cgc-fx-sheet';
    sheet.innerHTML = `<div class="cgc-fx-head">Ses efekti</div>
      <div class="cgc-fx-grid">${VOICE_EFFECTS.map(effect => `
        <button type="button" class="cgc-fx${(call.effect || 'none') === effect.id ? ' is-on' : ''}" data-fx="${effect.id}">
          <i class="fas ${effect.icon}"></i><span>${effect.label}</span>
        </button>`).join('')}</div>`;
    sheet.addEventListener('click', event => {
      const button = event.target.closest('[data-fx]');
      if (!button) return;
      applyVoiceEffect(button.dataset.fx);
    });
    root.querySelector('.cgc-active')?.appendChild(sheet);
  }

  // ---------- Arayüz ----------
  function ensureRoot() {
    let root = document.getElementById('cgc-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'cgc-root';
      document.body.appendChild(root);
    }
    return root;
  }

  function renderIncoming(snapshot) {
    const root = ensureRoot();
    const isGroup = snapshot.type === 'group';
    const title = isGroup ? snapshot.groupName : nameOf(snapshot.caller);
    const sub = isGroup ? `${nameOf(snapshot.caller)} grup sesli araması başlattı` : 'CigCig sesli arama';
    root.innerHTML = `<section class="cgc-screen cgc-incoming" role="dialog" aria-modal="true" aria-label="Gelen arama">
      <div class="cgc-bg" style="${snapshot.caller?.avatar ? `--cgc-bg:url('${esc(snapshot.caller.avatar)}')` : ''}"></div>
      <div class="cgc-top"><span class="cgc-lock"><i class="fas fa-lock"></i> Cihazlar arası şifreli</span></div>
      <div class="cgc-hero">
        <div class="cgc-pulse">${avatarHTML(snapshot.caller, 'is-xl')}</div>
        <h2>${esc(title)}</h2>
        <p>${esc(sub)}</p>
      </div>
      <div class="cgc-incoming-actions">
        <button type="button" class="cgc-round is-decline" data-act="decline" aria-label="Reddet"><i class="fas fa-phone-slash"></i></button>
        <button type="button" class="cgc-round is-accept" data-act="accept" aria-label="Kabul et"><i class="fas fa-phone"></i></button>
      </div>
      <div class="cgc-incoming-labels"><span>Reddet</span><span>Kabul et</span></div>
    </section>`;
    root.querySelector('[data-act="decline"]').addEventListener('click', () => declineIncoming());
    root.querySelector('[data-act="accept"]').addEventListener('click', () => acceptIncoming());
  }

  function renderCall() {
    if (!call) return;
    const root = ensureRoot();
    const peers = [...call.peers.values()];
    const isGroup = call.type === 'group';
    const title = isGroup ? call.odaAdi : nameOf(call.remoteUser);
    const tiles = isGroup
      ? `<div class="cgc-grid" data-count="${peers.length + 1}">
          <div class="cgc-tile is-me${call.muted ? ' is-muted' : ''}">${avatarHTML(call.me)}<span>Sen</span><small data-giris="${esc(call.giris || '')}"></small>${call.muted ? '<i class="fas fa-microphone-slash cgc-tile-mute"></i>' : ''}</div>
          ${peers.map(peer => `<div class="cgc-tile${peer.speaking ? ' is-speaking' : ''}${peer.muted ? ' is-muted' : ''}" data-peer="${esc(peer.socketId)}">${avatarHTML(peer.user)}<span>${esc(nameOf(peer.user))}</span><small data-giris="${esc(peer.giris || '')}"></small>${peer.muted ? '<i class="fas fa-microphone-slash cgc-tile-mute"></i>' : ''}${peer.state !== 'connected' ? '<em>Bağlanıyor…</em>' : ''}</div>`).join('')}
        </div>`
      : `<div class="cgc-hero"><div class="cgc-pulse${call.connectedAt ? ' is-connected' : ''}${peers[0]?.speaking ? ' is-speaking' : ''}">${avatarHTML(call.remoteUser, 'is-xl')}</div><h2>${esc(title)}</h2><p class="cgc-status" data-status></p></div>`;
    root.innerHTML = `<section class="cgc-screen cgc-active${isGroup ? ' is-group' : ''}${call.minimized ? ' is-minimized' : ''}" role="dialog" aria-label="Sesli arama">
      <div class="cgc-bg" style="${call.remoteUser?.avatar && !isGroup ? `--cgc-bg:url('${esc(call.remoteUser.avatar)}')` : ''}"></div>
      <div class="cgc-top">
        <button type="button" class="cgc-icon" data-act="minimize" aria-label="Küçült"><i class="fas fa-chevron-down"></i></button>
        <span class="cgc-lock"><i class="fas fa-${isGroup ? 'volume-high' : 'lock'}"></i> ${isGroup ? `${esc(title)} · ${esc(call.groupName)}` : 'Cihazlar arası şifreli'}</span>
        <span class="cgc-top-time" data-status-top></span>
      </div>
      ${tiles}
      <div class="cgc-controls">
        <button type="button" class="cgc-round is-ghost${call.speaker ? ' is-on' : ''}" data-act="speaker" aria-label="${call.speaker ? 'Hoparlörü kapat' : 'Hoparlöre al'}" title="${call.speaker ? 'Hoparlörü kapat' : 'Hoparlöre al'}" ${hoparlorGerekli() ? '' : 'hidden'}><i class="fas fa-volume-high"></i></button>
        <button type="button" class="cgc-round is-ghost cgc-dev-btn" data-act="devices" aria-label="Ses cihazları" title="Ses cihazları"><i class="fas fa-sliders"></i></button>
        <button type="button" class="cgc-round is-ghost${call.muted ? ' is-on' : ''}" data-act="mute" aria-label="${call.muted ? 'Mikrofonu aç' : 'Sessize al'}"><i class="fas fa-microphone${call.muted ? '-slash' : ''}"></i></button>
        ${voiceEffectsAllowed() ? `<button type="button" class="cgc-round is-ghost${call.effect && call.effect !== 'none' ? ' is-on' : ''}" data-act="fx" aria-label="Ses efekti"><i class="fas fa-wand-magic-sparkles"></i></button>` : ''}
        ${isGroup ? `<button type="button" class="cgc-round is-ghost${call.deaf ? ' is-on' : ''}" data-act="deaf" aria-label="Sesi kapat" title="Kimseyi duyma"><i class="fas fa-headphones"></i></button>
        <button type="button" class="cgc-round is-ghost" data-act="chat" aria-label="Sohbete geç" title="Sohbete geç"><i class="fas fa-message"></i></button>` : ''}
        <button type="button" class="cgc-round is-decline" data-act="hangup" aria-label="${isGroup ? 'Odadan ayrıl' : 'Aramayı bitir'}"><i class="fas fa-phone-slash"></i></button>
      </div>
    </section>
    <button type="button" class="cgc-pill${call.minimized && !isGroup ? ' is-visible' : ''}" data-act="restore" aria-label="Aramaya dön"><i class="fas fa-phone"></i><span>${esc(title)}</span><b data-status-pill></b></button>`;
    root.querySelector('[data-act="minimize"]').addEventListener('click', () => { call.minimized = true; syncCallChrome(); });
    root.querySelector('[data-act="restore"]').addEventListener('click', () => { call.minimized = false; syncCallChrome(); });
    root.querySelector('[data-act="mute"]').addEventListener('click', toggleMute);
    root.querySelector('[data-act="hangup"]').addEventListener('click', () => hangup());
    root.querySelector('[data-act="speaker"]')?.addEventListener('click', toggleSpeaker);
    root.querySelector('[data-act="devices"]')?.addEventListener('click', renderDeviceSheet);
    root.querySelector('[data-act="fx"]')?.addEventListener('click', renderEffectSheet);
    root.querySelector('[data-act="deaf"]')?.addEventListener('click', toggleDeaf);
    root.querySelector('[data-act="chat"]')?.addEventListener('click', () => {
      call.minimized = true; syncCallChrome();
      if (!location.pathname.startsWith('/grup/' + call.groupSlug)) window.navigate?.('/grup/' + encodeURIComponent(call.groupSlug));
    });
    lastRenderKey = callStructureKey();
    updateStatus();
  }

  // Ekranin yapisal imzasi. Yalnizca bu degisince (katilimci girip cikinca,
  // arama turu degisince) tum ekran yeniden cizilir.
  function callStructureKey() {
    if (!call) return '';
    return [call.type, [...call.peers.keys()].sort().join(','), call.remoteUser?.id || '', call.groupName || ''].join('|');
  }

  // Dugmeleri, durum siniflarini ve efekt listesini yerinde gunceller:
  // innerHTML yeniden yazilmadigi icin ekran gidip gelmez.
  function syncCallChrome() {
    const root = document.getElementById('cgc-root');
    const screen = root?.querySelector('.cgc-active');
    if (call) updateStatus();
    if (!root || !call || !screen) return;
    screen.classList.toggle('is-minimized', !!call.minimized);
    root.querySelector('.cgc-pill')?.classList.toggle('is-visible', !!call.minimized && !odaMi());
    root.querySelector('[data-act="deaf"]')?.classList.toggle('is-on', !!call.deaf);
    const mute = root.querySelector('[data-act="mute"]');
    if (mute) {
      mute.classList.toggle('is-on', !!call.muted);
      mute.setAttribute('aria-label', call.muted ? 'Mikrofonu aç' : 'Sessize al');
      const icon = mute.querySelector('i');
      if (icon) icon.className = `fas fa-microphone${call.muted ? '-slash' : ''}`;
    }
    const speaker = root.querySelector('[data-act="speaker"]');
    if (speaker) {
      speaker.hidden = !hoparlorGerekli();
      speaker.classList.toggle('is-on', !!call.speaker);
    }
    const fx = root.querySelector('[data-act="fx"]');
    if (fx) fx.classList.toggle('is-on', !!(call.effect && call.effect !== 'none'));
    root.querySelectorAll('.cgc-fx-sheet [data-fx]').forEach(button => {
      button.classList.toggle('is-on', (call.effect || 'none') === button.dataset.fx);
    });
    const meTile = root.querySelector('.cgc-tile.is-me');
    if (meTile) {
      meTile.classList.toggle('is-muted', !!call.muted);
      const mark = meTile.querySelector('.cgc-tile-mute');
      if (call.muted && !mark) meTile.insertAdjacentHTML('beforeend', '<i class="fas fa-microphone-slash cgc-tile-mute"></i>');
      if (!call.muted && mark) mark.remove();
    }
    // Secici yerine dataset karsilastirmasi: socket kimligi secicide kacis gerektirebilir.
    root.querySelectorAll('.cgc-tile[data-peer]').forEach(tile => {
      const peer = call.peers.get(tile.dataset.peer);
      if (!peer) return;
      tile.classList.toggle('is-speaking', !!peer.speaking);
      tile.classList.toggle('is-muted', !!peer.muted);
      const mark = tile.querySelector('.cgc-tile-mute');
      if (peer.muted && !mark) tile.insertAdjacentHTML('beforeend', '<i class="fas fa-microphone-slash cgc-tile-mute"></i>');
      if (!peer.muted && mark) mark.remove();
    });
    const pulse = root.querySelector('.cgc-hero .cgc-pulse');
    if (pulse) {
      pulse.classList.toggle('is-connected', !!call.connectedAt);
      if (call.type === 'direct') pulse.classList.toggle('is-speaking', !![...call.peers.values()][0]?.speaking);
    }
    updateStatus();
  }

  // Yapisal bir degisiklik yoksa yerinde guncelle; yoksa bir kez yeniden ciz.
  function refreshCall() {
    if (!call) return;
    // Oda ekrani hic acilmadiysa cizme: cubuk yeter.
    if (odaMi() && call.minimized && !document.querySelector('#cgc-root .cgc-active')) { updateStatus(); return; }
    const root = document.getElementById('cgc-root');
    if (!root?.querySelector('.cgc-active') || callStructureKey() !== lastRenderKey) renderCall();
    else syncCallChrome();
  }

  function statusText() {
    if (!call) return '';
    if (call.type === 'group') return fmt((Date.now() - new Date(call.giris || Date.now()).getTime()) / 1000);
    if (call.connectedAt) return fmt((Date.now() - call.connectedAt) / 1000);
    return call.outgoing ? (call.ringing ? 'Çalıyor…' : 'Aranıyor…') : 'Bağlanıyor…';
  }
  function updateStatus() {
    const text = statusText();
    document.querySelectorAll('#cgc-root [data-status], #cgc-root [data-status-top], #cgc-root [data-status-pill]').forEach(el => { if (el.textContent !== text) el.textContent = text; });
    if (!odaMi()) return;
    document.querySelectorAll('#cgc-root [data-giris]').forEach(el => { const m = el.dataset.giris ? sure(el.dataset.giris) : ''; if (el.textContent !== m) el.textContent = m; });
    odaCubugu(text);
  }

  /* Odadayken hep elinin altinda duran cubuk. Grup sayfasinda sayfanin icine
   * oturur (yazismayi kapatmaz), baska sayfada kucuk bir serit olarak durur. */
  function odaCubugu(zaman) {
    let c = document.getElementById('cgc-oda');
    if (!odaMi()) { c?.remove(); return; }
    // Telefonda ortadaki yuva acik, bilgisayarda kanal listesinin altindaki.
    const yuva = [...document.querySelectorAll('.dg-ses-yuva.is-orta, .dg-ses-yuva.is-ray')].filter(y => y.dataset.grup === call.groupSlug && y.getClientRects().length).pop() || document.body;
    if (!c) {
      c = document.createElement('div');
      c.id = 'cgc-oda'; c.className = 'cgc-oda';
      c.innerHTML = `<button type="button" class="cgc-oda-ad" data-o="ac" aria-label="Ses odasını aç"><i class="fas fa-signal"></i><span><b></b><small></small></span></button>
        <button type="button" data-o="mik"><i class="fas fa-microphone"></i></button><button type="button" data-o="sagir" aria-label="Sesi kapat"><i class="fas fa-headphones"></i></button>
        <button type="button" data-o="cik" class="is-cik" aria-label="Odadan ayrıl" title="Odadan ayrıl"><i class="fas fa-phone-slash"></i></button>`;
      c.addEventListener('click', event => {
        const o = event.target.closest('[data-o]')?.dataset.o;
        if (o === 'ac') openRoom(); else if (o === 'mik') toggleMute(); else if (o === 'sagir') toggleDeaf(); else if (o === 'cik') hangup();
      });
    }
    if (c.parentElement !== yuva) yuva.appendChild(c);
    c.classList.toggle('is-serit', yuva === document.body);
    const yaz = (el, m) => { if (el.textContent !== m) el.textContent = m; };
    yaz(c.querySelector('b'), call.odaAdi);
    yaz(c.querySelector('small'), call.kopuk ? 'Yeniden bağlanıyor…' : `${call.groupName} · ${zaman}`);
    c.classList.toggle('is-kopuk', !!call.kopuk);
    const mik = c.querySelector('[data-o="mik"]'), sagir = c.querySelector('[data-o="sagir"]');
    mik.classList.toggle('is-kapali', !!call.muted); sagir.classList.toggle('is-kapali', !!call.deaf);
    mik.firstElementChild.className = `fas fa-microphone${call.muted ? '-slash' : ''}`;
    mik.setAttribute('aria-label', call.muted ? 'Mikrofonu aç' : 'Mikrofonu kapat');
  }
  function openRoom() { if (!odaMi()) return; call.minimized = false; if (document.querySelector('#cgc-root .cgc-active')) syncCallChrome(); else renderCall(); }

  // Kisa giris/cikis sesi: dosya indirmez, iki notalik bir tik.
  function odaSesi(giris) {
    if (!call?.audioCtx || call.deaf) return;
    try {
      const a = call.audioCtx, t = a.currentTime;
      (giris ? [520, 780] : [620, 410]).forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain();
        o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.09); g.gain.exponentialRampToValueAtTime(0.09, t + i * 0.09 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.12);
        o.connect(g).connect(a.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.14);
      });
    } catch { /* ses istege bagli */ }
  }

  function toast(message, type = 'error') {
    if (typeof window.toast === 'function') window.toast(message, type);
  }

  // ---------- WebRTC ----------
  function createPeer(remoteSocketId, user) {
    const pc = new RTCPeerConnection({ iceServers: call.iceServers, iceCandidatePoolSize: 2 });
    const peer = { socketId: remoteSocketId, user, pc, audio: null, speaking: false, muted: false, state: 'new', pendingCandidates: [], makingOffer: false };
    call.peers.set(remoteSocketId, peer);
    call.stream.getTracks().forEach(track => pc.addTrack(track, call.stream));
    pc.onicecandidate = event => {
      if (event.candidate) signal(remoteSocketId, { candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
    };
    pc.ontrack = event => {
      const [stream] = event.streams;
      if (!stream) return;
      if (!peer.audio) {
        peer.audio = document.createElement('audio');
        peer.audio.autoplay = true;
        peer.audio.setAttribute('playsinline', '');
        peer.audio.className = 'cgc-remote-audio';
        document.body.appendChild(peer.audio);
        if (call.sinkId && peer.audio.setSinkId) peer.audio.setSinkId(call.sinkId).catch(() => {});
      }
      peer.audio.srcObject = stream;
      peer.audio.muted = !!call.deaf;
      peer.audio.play().catch(() => {});
      watchSpeaking(peer, stream);
    };
    pc.onconnectionstatechange = () => {
      peer.state = pc.connectionState;
      if (pc.connectionState === 'connected') {
        if (!call.connectedAt) call.connectedAt = Date.now();
        stopRinging();
        bitHizi();
      }
      if (pc.connectionState === 'failed') {
        try { pc.restartIce(); } catch { /* yoksay */ }
      }
      refreshCall();
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'disconnected') {
        setTimeout(() => { if (pc.iceConnectionState === 'disconnected') { try { pc.restartIce(); } catch { /* yoksay */ } } }, 2500);
      }
    };
    pc.onnegotiationneeded = async () => {
      if (!peer.initiator) return;
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        signal(remoteSocketId, { description: pc.localDescription });
      } catch (error) {
        console.warn('[call] offer hatası', error.message);
      } finally {
        peer.makingOffer = false;
      }
    };
    return peer;
  }

  // Herkes herkese ayri baglanir: oda kalabaliklastikca kisi basi veri azalir.
  function bitHizi() {
    if (!odaMi()) return;
    const hedef = call.peers.size > 8 ? 20000 : call.peers.size > 4 ? 28000 : 44000;
    for (const peer of call.peers.values()) {
      const g = peer.pc.getSenders?.().find(x => x.track?.kind === 'audio');
      if (!g?.getParameters || peer.hiz === hedef) continue;
      try {
        const ayar = g.getParameters();
        if (!ayar.encodings?.length) continue;
        ayar.encodings[0].maxBitrate = hedef;
        g.setParameters(ayar).then(() => { peer.hiz = hedef; }).catch(() => {});
      } catch { /* tarayici desteklemiyor */ }
    }
  }

  function watchSpeaking(peer, stream) {
    try {
      if (!call.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        call.audioCtx = new Ctx();
      }
      const source = call.audioCtx.createMediaStreamSource(stream);
      const analyser = call.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      peer.analyser = analyser;
    } catch { /* gösterge opsiyonel */ }
  }

  function signal(to, data) {
    socket?.emit('call:signal', { callId: call.id, to, data });
  }

  async function handleSignal({ callId, from, data }) {
    if (!call || call.id !== callId) return;
    let peer = call.peers.get(from);
    if (!peer) {
      const participant = call.participantInfo.get(from);
      peer = createPeer(from, participant?.user || { username: '?' });
      peer.giris = participant?.giris; peer.muted = !!participant?.muted;
    }
    const pc = peer.pc;
    try {
      if (data.description) {
        const description = data.description;
        const collision = description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        if (collision && peer.initiator) return; // "kibar olmayan" taraf teklifini korur
        await pc.setRemoteDescription(description);
        for (const candidate of peer.pendingCandidates.splice(0)) await pc.addIceCandidate(candidate).catch(() => {});
        if (description.type === 'offer') {
          await pc.setLocalDescription();
          signal(from, { description: pc.localDescription });
        }
      } else if (data.candidate) {
        if (!pc.remoteDescription) peer.pendingCandidates.push(data.candidate);
        else await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (error) {
      console.warn('[call] sinyal işlenemedi', error.message);
    }
  }

  function closePeer(socketId) {
    const peer = call?.peers.get(socketId);
    if (!peer) return;
    try { peer.pc.close(); } catch { /* yoksay */ }
    if (peer.audio) { peer.audio.srcObject = null; peer.audio.remove(); }
    call.peers.delete(socketId);
  }

  function cleanupCall(reasonText) {
    stopRinging();
    if (!call) return;
    clearInterval(call.timer);
    for (const socketId of [...call.peers.keys()]) closePeer(socketId);
    call.stream?.getTracks().forEach(track => track.stop());
    call.rawStream?.getTracks().forEach(track => track.stop());
    call.effectNodes?.forEach(node => { try { node.disconnect(); node.stop?.(); } catch { /* yoksay */ } });
    call.effectCtx?.close().catch(() => {});
    call.audioCtx?.close().catch(() => {});
    call.wakeLock?.release?.().catch(() => {});
    const duration = call.connectedAt && call.type !== 'group' ? fmt((Date.now() - call.connectedAt) / 1000) : '';
    call = null;
    document.getElementById('cgc-oda')?.remove();
    const root = document.getElementById('cgc-root');
    if (root) {
      root.innerHTML = reasonText ? `<div class="cgc-ended-toast">${esc(reasonText)}${duration ? ` · ${duration}` : ''}</div>` : '';
      setTimeout(() => { if (!call && !incoming) root.innerHTML = ''; }, 2600);
    }
    window.dispatchEvent(new CustomEvent('cigcig:call-state', { detail: { active: false } }));
  }

  async function beginLocal(snapshot, iceServers, { outgoing, remoteUser }) {
    const stream = await getMic();
    call = {
      id: snapshot.callId,
      type: snapshot.type,
      groupId: snapshot.groupId,
      groupName: snapshot.groupName,
      groupSlug: snapshot.groupSlug,
      odaId: snapshot.odaId || 0,
      odaAdi: snapshot.odaAdi || 'Sesli sohbet',
      deaf: false,
      giris: null,
      outgoing,
      ringing: false,
      remoteUser,
      me: null,
      iceServers: iceServers || [{ urls: 'stun:stun.l.google.com:19302' }],
      stream,
      rawStream: stream,
      effect: 'none',
      effectCtx: null,
      effectNodes: null,
      peers: new Map(),
      participantInfo: new Map(),
      muted: false,
      speaker: false,
      sinkId: (() => { try { return localStorage.getItem('cigcig_call_output') || ''; } catch { return ''; } })(),
      canPickSpeaker: typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype,
      // Onceki aramada secilen cihazlar hatirlanir.
      girisId: (() => { try { return localStorage.getItem('cigcig_call_input') || ''; } catch { return ''; } })(),
      connectedAt: null,
      minimized: snapshot.type === 'group',
      timer: 0
    };
    const me = typeof currentUser !== 'undefined' ? currentUser : null; // app.js genel değişkeni
    call.me = { id: me?.id, username: me?.username, nickname: me?.nickname, avatar: me?.avatar_removed ? '' : me?.avatar };
    // Ses odasinda ekran acik tutulmaz: insan saatlerce kalabilir.
    if (call.type !== 'group') try { call.wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* yoksay */ }
    if (call.type === 'group') { call.ben = {}; watchSpeaking(call.ben, stream); }
    call.timer = setInterval(() => {
      updateStatus();
      // Konuşan kişi göstergesi
      let changed = false;
      for (const peer of call ? [...call.peers.values(), ...(call.ben ? [call.ben] : [])] : []) {
        if (!peer.analyser) continue;
        const data = peer.olcum || (peer.olcum = new Uint8Array(peer.analyser.frequencyBinCount));
        peer.analyser.getByteFrequencyData(data);
        const level = data.reduce((sum, value) => sum + value, 0) / data.length;
        const speaking = level > 18 && !(peer === call.ben && call.muted);
        if (speaking !== peer.speaking) { peer.speaking = speaking; changed = true; }
      }
      if (changed) {
        document.querySelector('#cgc-root .cgc-tile.is-me')?.classList.toggle('is-speaking', !!call.ben?.speaking);
        window.dispatchEvent(new CustomEvent('cigcig:ses-konusan', { detail: konusanlar() }));
        document.querySelectorAll('#cgc-root [data-peer]').forEach(tile => tile.classList.toggle('is-speaking', !!call.peers.get(tile.dataset.peer)?.speaking));
        const pulse = document.querySelector('#cgc-root .cgc-active .cgc-pulse');
        if (pulse && call.type === 'direct') pulse.classList.toggle('is-speaking', !![...call.peers.values()][0]?.speaking);
      }
    }, 250);
    window.dispatchEvent(new CustomEvent('cigcig:call-state', { detail: { active: true } }));
  }

  // ---------- Genel API ----------
  function emitAck(event, payload) {
    return new Promise(resolve => {
      if (!socket?.connected) return resolve({ error: 'Bağlantı yok. İnternetini kontrol et.' });
      const timer = setTimeout(() => resolve({ error: 'Sunucu yanıt vermedi' }), 12000);
      socket.emit(event, payload, response => { clearTimeout(timer); resolve(response || {}); });
    });
  }

  const konusanlar = () => call ? [...[...call.peers.values()].filter(p => p.speaking).map(p => String(p.user?.id)), ...(call.ben?.speaking ? [String(call.me?.id)] : [])] : [];

  async function start(target) {
    if (basliyor) return;
    if (call && target.groupSlug && odaMi()) {
      if (call.groupSlug === target.groupSlug && Number(call.odaId) === Number(target.odaId || 0)) { openRoom(); return; }
      hangup(); // baska odaya gecis: once buradan cik
    }
    if (call) { toast('Önce süren aramayı bitir'); return; }
    basliyor = true;
    try { await baslat(target); } finally { basliyor = false; }
  }
  let basliyor = false;
  async function baslat(target) {
    if (!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) { toast('Bu tarayıcı sesli aramayı desteklemiyor'); return; }
    // Mikrofon iznini önce al (Android'de izin penceresi için kullanıcı hareketi gerekir)
    let probe;
    try { probe = await getMic(); } catch (error) { window.CigCigVoice?.showMicrophoneHelp?.(error); return; }
    probe.getTracks().forEach(track => track.stop());
    const response = await emitAck('call:start', target);
    if (response.error) { toast(response.error); return; }
    const snapshot = response.call;
    try {
      await beginLocal(snapshot, response.iceServers, { outgoing: true, remoteUser: response.peer || null });
    } catch (error) {
      socket.emit('call:leave', { callId: snapshot.callId });
      window.CigCigVoice?.showMicrophoneHelp?.(error);
      return;
    }
    if (response.join) {
      const joined = await emitAck('call:join', { callId: snapshot.callId });
      if (!call) return;
      if (joined.error) { toast(joined.error); cleanupCall(''); return; }
      connectToExisting(joined.call);
      odaSesi(true);
      window.dispatchEvent(new CustomEvent('cigcig:call-state', { detail: { active: true } }));
      updateStatus();
      return;
    } else {
      call.ringing = true;
      startRinging(true);
    }
    renderCall();
  }

  // Gruba sonradan katılan kişi: mevcut katılımcılar ona teklif gönderir.
  function connectToExisting(snapshot) {
    for (const participant of snapshot.participants || []) {
      call.participantInfo.set(participant.socketId, participant);
      if (participant.socketId === socket.id) { call.giris = participant.giris; if (odaMi()) call.connectedAt = Date.now(); continue; }
      if (call.type === 'direct' && !call.remoteUser) call.remoteUser = participant.user;
    }
  }

  async function acceptIncoming() {
    const snapshot = incoming;
    if (!snapshot) return;
    stopRinging();
    incoming = null;
    try {
      await beginLocal(snapshot, null, { outgoing: false, remoteUser: snapshot.type === 'direct' ? snapshot.caller : null });
    } catch (error) {
      socket.emit('call:decline', { callId: snapshot.callId });
      ensureRoot().innerHTML = '';
      window.CigCigVoice?.showMicrophoneHelp?.(error);
      return;
    }
    const joined = await emitAck('call:join', { callId: snapshot.callId });
    if (joined.error) { toast(joined.error); cleanupCall(''); return; }
    call.iceServers = joined.iceServers || call.iceServers;
    connectToExisting(joined.call);
    renderCall();
  }

  function declineIncoming(busy = false) {
    if (!incoming) return;
    socket?.emit('call:decline', { callId: incoming.callId, busy });
    incoming = null;
    stopRinging();
    ensureRoot().innerHTML = '';
  }

  function hangup() {
    if (!call) return;
    odaSesi(false);
    const oda = odaMi();
    socket?.emit('call:leave', { callId: call.id });
    cleanupCall(oda ? '' : 'Arama bitti');
  }

  function toggleMute() {
    if (!call) return;
    if (call.deaf && call.muted) { toggleDeaf(); return; } // sesi kapaliyken mikrofonu acmak ikisini de acar
    mikrofonAyarla(!call.muted);
    syncCallChrome();
  }
  function mikrofonAyarla(kapali) {
    call.muted = kapali;
    call.stream.getAudioTracks().forEach(track => { track.enabled = !call.muted; });
    call.rawStream?.getAudioTracks().forEach(track => { track.enabled = !call.muted; });
    socket?.emit('call:mute', { callId: call.id, muted: call.muted, deaf: call.deaf });
  }
  // Sagirlasinca mikrofon da kapanir, geri acinca eski haline doner (Discord'daki gibi).
  function toggleDeaf() {
    if (!call) return;
    call.deaf = !call.deaf;
    for (const peer of call.peers.values()) if (peer.audio) peer.audio.muted = call.deaf;
    if (call.deaf) call.oncekiSessiz = call.muted;
    mikrofonAyarla(call.deaf ? true : !!call.oncekiSessiz);
    syncCallChrome();
  }

  /* Internet kopup gelince sunucu bizi odadan dusurmus olur: ayni odaya sessizce
   * geri gir. Mikrofon acik kaldigi icin yeniden izin sorulmaz. */
  async function yenidenGir() {
    if (!odaMi() || !call.kopuk) return;
    const bu = call;
    for (const id of [...call.peers.keys()]) closePeer(id);
    const c = await emitAck('call:start', { groupSlug: call.groupSlug, odaId: call.odaId });
    if (call !== bu) return;
    if (c.error) { if (socket?.connected) { toast(c.error); cleanupCall(''); } return; }
    call.id = c.call.callId; call.iceServers = c.iceServers || call.iceServers;
    const k = await emitAck('call:join', { callId: call.id, muted: call.muted, deaf: call.deaf });
    if (call !== bu) return;
    if (k.error) { toast(k.error); cleanupCall(''); return; }
    call.kopuk = false;
    call.participantInfo.clear();
    connectToExisting(k.call);
    refreshCall();
  }

  // Bilgisayarda "hoparlore al" diye bir sey yok: zaten hoparlorden caliyor.
  // Tus yalnizca dokunmatik cihazlarda (telefon/tablet) gosterilir.
  function hoparlorGerekli() {
    try {
      if (window.matchMedia?.('(pointer: coarse)')?.matches) return true;
      return (navigator.maxTouchPoints || 0) > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    } catch { return false; }
  }

  // Hoparlor tusu: cihaz SECMEZ, sadece hoparlore alir/kapatir.
  // Cihaz secimi ayri panelde (data-act="devices").
  async function toggleSpeaker() {
    if (!call) return;
    const acilsin = !call.speaker;
    call.speaker = acilsin;
    let uygulandi = false;
    try {
      if (call.canPickSpeaker) {
        const cihazlar = await navigator.mediaDevices.enumerateDevices();
        const cikislar = cihazlar.filter(d => d.kind === 'audiooutput');
        // Hoparlor acikken yuksek sesli cikisi, kapaliyken varsayilani kullan.
        const hoparlor = cikislar.find(d => /speaker|hoparl|loud/i.test(d.label || ''))
          || cikislar.find(d => d.deviceId !== 'default' && d.deviceId !== 'communications');
        const hedef = acilsin ? (hoparlor?.deviceId || 'default') : 'default';
        if (acilsin && call.sinkId && call.sinkId !== 'default') call.oncekiSink = call.sinkId;
        call.sinkId = acilsin ? hedef : (call.oncekiSink && !acilsin ? 'default' : hedef);
        for (const peer of call.peers.values()) {
          if (peer.audio?.setSinkId) { await peer.audio.setSinkId(call.sinkId).catch(() => {}); uygulandi = true; }
        }
      }
    } catch { /* cihaz listesi alinamadi */ }
    // setSinkId yoksa (cogu telefon tarayicisi) ses seviyesiyle yuksek moda gec.
    for (const peer of call.peers.values()) {
      if (peer.audio) peer.audio.volume = acilsin ? 1 : 0.75;
    }
    toast(acilsin ? 'Hoparlör açık' : 'Hoparlör kapalı', 'success');
    syncCallChrome();
  }

  // ---------- Giris / cikis cihazi secimi ----------
  async function cihazlariOku() {
    try {
      // Etiketlerin dolu gelmesi icin mikrofon izni gerekir; arama sirasinda zaten var.
      const hepsi = await navigator.mediaDevices.enumerateDevices();
      return {
        giris: hepsi.filter(d => d.kind === 'audioinput'),
        cikis: hepsi.filter(d => d.kind === 'audiooutput')
      };
    } catch { return { giris: [], cikis: [] }; }
  }

  // Mikrofonu canli degistirir: yeni akisi alir, eslere giden parcayi degistirir.
  async function girisCihaziniSec(deviceId) {
    if (!call) return false;
    try {
      const yeni = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true
      });
      const yeniParca = yeni.getAudioTracks()[0];
      if (!yeniParca) return false;
      yeniParca.enabled = !call.muted;
      // Efekt zinciri varsa kaynagi yenile, yoksa dogrudan eslere ver.
      if (call.effectCtx && call.effectSource) {
        try { call.effectSource.disconnect(); } catch { /* yoksay */ }
        call.rawStream?.getTracks().forEach(t => t.stop());
        call.rawStream = yeni;
        call.effectSource = call.effectCtx.createMediaStreamSource(yeni);
        applyVoiceEffect(call.effect || 'none');
      } else {
        for (const peer of call.peers.values()) {
          const gonderici = peer.pc.getSenders().find(x => x.track?.kind === 'audio');
          await gonderici?.replaceTrack(yeniParca).catch(() => {});
        }
        call.rawStream?.getTracks().forEach(t => t.stop());
        call.rawStream = yeni;
        call.stream = yeni;
      }
      call.girisId = deviceId || '';
      try { localStorage.setItem('cigcig_call_input', deviceId || ''); } catch { /* yoksay */ }
      return true;
    } catch { return false; }
  }

  async function cikisCihaziniSec(deviceId) {
    if (!call) return false;
    if (!call.canPickSpeaker) return false;
    call.sinkId = deviceId || 'default';
    // Tercihi her halukarda sakla: sonradan baglanan eslerin ses ogesine de
    // uygulanir (peer olusturulurken call.sinkId okunuyor).
    try { localStorage.setItem('cigcig_call_output', deviceId || ''); } catch { /* yoksay */ }
    let hata = false, uygulanan = 0;
    for (const peer of call.peers.values()) {
      if (!peer.audio?.setSinkId) continue;
      try { await peer.audio.setSinkId(call.sinkId); uygulanan++; }
      catch { hata = true; }
    }
    // Henuz karsi taraf baglanmadiysa uygulanacak ses ogesi yoktur; bu bir
    // hata degil, secim kaydedildi ve baglanir baglanmaz gecerli olacak.
    if (!call.peers.size) return true;
    return uygulanan > 0 && !hata;
  }

  async function renderDeviceSheet() {
    const root = document.getElementById('cgc-root');
    if (!root || !call) return;
    const varOlan = root.querySelector('.cgc-dev-sheet');
    if (varOlan) { varOlan.remove(); return; }
    const { giris, cikis } = await cihazlariOku();
    const ad = (d, i, on) => esc(d.label || `${on} ${i + 1}`);
    const sheet = document.createElement('div');
    sheet.className = 'cgc-dev-sheet';
    sheet.innerHTML = `
      <div class="cgc-dev-head">
        <span>Ses cihazları</span>
        <button type="button" class="cgc-dev-close" data-dev-close aria-label="Kapat"><i class="fas fa-xmark"></i></button>
      </div>
      <div class="cgc-dev-group">
        <div class="cgc-dev-label"><i class="fas fa-microphone"></i> Giriş cihazı</div>
        ${giris.length ? giris.map((d, i) => `
          <button type="button" class="cgc-dev-row${(call.girisId || '') === d.deviceId || (!call.girisId && i === 0) ? ' is-on' : ''}" data-dev-in="${esc(d.deviceId)}">
            <span>${ad(d, i, 'Mikrofon')}</span><i class="fas fa-check"></i>
          </button>`).join('') : '<p class="cgc-dev-empty">Mikrofon bulunamadı.</p>'}
      </div>
      <div class="cgc-dev-group">
        <div class="cgc-dev-label"><i class="fas fa-volume-high"></i> Çıkış cihazı</div>
        ${call.canPickSpeaker
          ? (cikis.length ? cikis.map((d, i) => `
            <button type="button" class="cgc-dev-row${(call.sinkId || 'default') === d.deviceId ? ' is-on' : ''}" data-dev-out="${esc(d.deviceId)}">
              <span>${ad(d, i, 'Hoparlör')}</span><i class="fas fa-check"></i>
            </button>`).join('') : '<p class="cgc-dev-empty">Ses çıkışı bulunamadı.</p>')
          : '<p class="cgc-dev-empty">Bu tarayıcı çıkış cihazı seçimini desteklemiyor; cihazın kendi ses ayarını kullan.</p>'}
      </div>`;
    sheet.addEventListener('click', async event => {
      if (event.target.closest('[data-dev-close]')) { sheet.remove(); return; }
      const girisTus = event.target.closest('[data-dev-in]');
      if (girisTus) {
        sheet.querySelectorAll('[data-dev-in]').forEach(b => b.classList.remove('is-on'));
        girisTus.classList.add('is-on');
        const oldu = await girisCihaziniSec(girisTus.dataset.devIn);
        toast(oldu ? 'Mikrofon değiştirildi' : 'Mikrofon değiştirilemedi', oldu ? 'success' : 'error');
        return;
      }
      const cikisTus = event.target.closest('[data-dev-out]');
      if (cikisTus) {
        sheet.querySelectorAll('[data-dev-out]').forEach(b => b.classList.remove('is-on'));
        cikisTus.classList.add('is-on');
        const oldu = await cikisCihaziniSec(cikisTus.dataset.devOut);
        toast(oldu ? 'Ses çıkışı değiştirildi' : 'Ses çıkışı değiştirilemedi', oldu ? 'success' : 'error');
      }
    });
    root.querySelector('.cgc-active')?.appendChild(sheet);
  }

  function attachSocket(nextSocket) {
    if (!nextSocket || nextSocket === socket) return;
    socket = nextSocket;
    socket.on('call:incoming', snapshot => {
      if (!snapshot?.callId) return;
      if (call) {
        // Meşgul: birebir aramayı otomatik reddet, grup davetini sessizce yok say.
        if (snapshot.type === 'direct') socket.emit('call:decline', { callId: snapshot.callId, busy: true });
        return;
      }
      incoming = snapshot;
      renderIncoming(snapshot);
      startRinging(false);
    });
    socket.on('call:participant-joined', payload => {
      if (!call || payload.callId !== call.id) return;
      call.participantInfo.set(payload.socketId, { socketId: payload.socketId, user: payload.user, giris: payload.giris, muted: payload.muted });
      if (call.type === 'direct') { call.remoteUser = call.remoteUser || payload.user; call.ringing = false; stopRinging(); }
      // Mevcut katılımcı yeni gelen kişiye teklif başlatır.
      const peer = createPeer(payload.socketId, payload.user);
      peer.initiator = true;
      peer.giris = payload.giris; peer.muted = !!payload.muted;
      odaSesi(true);
      refreshCall();
    });
    socket.on('call:participant-left', payload => {
      if (!call || payload.callId !== call.id) return;
      closePeer(payload.socketId);
      odaSesi(false); bitHizi();
      refreshCall();
    });
    socket.on('call:signal', handleSignal);
    socket.on('call:mute', payload => {
      const peer = call?.peers.get(payload.socketId);
      if (peer) { peer.muted = !!payload.muted; syncCallChrome(); }
    });
    socket.on('call:ended', payload => {
      if (incoming && payload.callId === incoming.callId) {
        incoming = null;
        stopRinging();
        ensureRoot().innerHTML = payload.reason === 'answered-elsewhere' ? '' : '<div class="cgc-ended-toast">Cevapsız arama</div>';
        setTimeout(() => { if (!call && !incoming) ensureRoot().innerHTML = ''; }, 2400);
        return;
      }
      if (!call || payload.callId !== call.id) return;
      const reasons = { declined: 'Arama reddedildi', busy: 'Kullanıcı meşgul', missed: 'Yanıt yok', cancelled: 'Arama iptal edildi', 'answered-elsewhere': 'Başka cihazda yanıtlandı', moved: 'Sesli sohbete başka yerden bağlandın', removed: 'Sesli odadan çıkarıldın', 'room-closed': 'Bu ses odası silindi' };
      cleanupCall(reasons[payload.reason] || 'Arama bitti');
    });
    socket.on('call:answered-elsewhere', payload => {
      if (incoming && payload.callId === incoming.callId) {
        incoming = null;
        stopRinging();
        ensureRoot().innerHTML = '';
      }
    });
    socket.on('disconnect', () => {
      // Birebir aramada ses cihazlar arasinda surer. Odada ise geri gelince yeniden girilir.
      if (odaMi()) { call.kopuk = true; updateStatus(); }
    });
    socket.on('connect', () => { yenidenGir(); });
  }

  window.addEventListener('beforeunload', () => { if (call) socket?.emit('call:leave', { callId: call.id }); });

  window.CigCigCall = {
    attachSocket,
    start,
    startDirect: username => start({ username }),
    startGroup: groupSlug => start({ groupSlug }),
    joinRoom: (groupSlug, odaId = 0) => start({ groupSlug, odaId: Number(odaId) || 0 }),
    room: () => (odaMi() ? { slug: call.groupSlug, odaId: Number(call.odaId) || 0 } : null),
    speaking: konusanlar,
    sure,
    isActive: () => Boolean(call),
    activeGroup: groupId => emitAck('call:active-group', { groupId })
  };
})();
