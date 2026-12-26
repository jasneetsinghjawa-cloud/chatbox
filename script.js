(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const GREETING =
    "Radio check, radio check. This is Anna, third floor. Door's barricaded, tiffin's rationed, and I've got all night. Ask me anything: homework, plans, stories. Over.";
  const HISTORY_KEY = 'dead_signal_history_v1';

  /* ---------- Audio State & Welcome Sync ---------- */
  let ac = null;
  let soundOn = true;
  let volume = 0.8;
  let masterGain = null;
  let bgStarted = false;
  let inWelcome = Boolean($('#welcomeOverlay'));

  function updateAudioGain(timeConstant = 0.35) {
    if (!masterGain || !ac) return;
    const level = inWelcome ? 0.85 : 0.28;
    const target = soundOn ? Math.max(0.0001, volume * level) : 0.0001;
    masterGain.gain.setTargetAtTime(target, ac.currentTime, timeConstant);
  }

  /* ---------- 3-Second Welcome Sequence ---------- */
  const welcomeEl = $('#welcomeOverlay');
  const welcomeSkip = $('#welcomeSkip');
  let welcomeTimer = 0;
  let dismissed = false;

  function beginWelcomePlayback() {
    if (!welcomeEl || welcomeEl.classList.contains('is-playing')) return;
    welcomeEl.classList.remove('awaiting-gesture');
    welcomeEl.classList.add('is-playing');
    const duration = reduce ? 400 : 2850;
    welcomeTimer = setTimeout(dismissWelcome, duration);
  }

  function dismissWelcome() {
    if (dismissed || !welcomeEl) return;
    dismissed = true;
    clearTimeout(welcomeTimer);
    inWelcome = false;
    updateAudioGain(0.55);
    welcomeEl.classList.add('is-exiting');
    setTimeout(() => {
      welcomeEl.remove();
      const m = $('#msg');
      if (m && !window.matchMedia('(pointer: coarse)').matches) {
        m.focus({ preventScroll: true });
      }
    }, 600);
  }

  if (welcomeEl) {
    if (welcomeSkip) {
      welcomeSkip.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissWelcome();
      });
    }
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !dismissed) {
          dismissWelcome();
        }
      },
      { once: true }
    );
  }

  /* ---------- Dark Ambient Background Sound ---------- */

  function startAmbientBg() {
    if (bgStarted || !ac) return;
    bgStarted = true;
    try {
      const t = ac.currentTime;
      masterGain = ac.createGain();
      masterGain.gain.setValueAtTime(0.0001, t);
      masterGain.connect(ac.destination);

      // Layer 1: Deep detuned sub-bass room drone
      const droneFilter = ac.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 120;
      droneFilter.connect(masterGain);

      [
        [46, 'sine', 0.28],
        [46.5, 'sine', 0.24],
        [69, 'triangle', 0.11],
      ].forEach(([freq, type, lvl]) => {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.value = lvl;
        osc.connect(g).connect(droneFilter);
        osc.start(t);
      });

      // Layer 2: Hollow corridor air (looping brown noise + slow sweeping filter)
      const len = ac.sampleRate * 4;
      const noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.025 * white) / 1.025;
        data[i] = lastOut * 3.2;
      }
      const noiseSrc = ac.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const airFilter = ac.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 230;
      airFilter.Q.value = 1.4;

      const airLfo = ac.createOscillator();
      const airLfoGain = ac.createGain();
      airLfo.frequency.value = 0.07;
      airLfoGain.gain.value = 110;
      airLfo.connect(airLfoGain).connect(airFilter.frequency);

      const airGain = ac.createGain();
      airGain.gain.value = 0.22;
      noiseSrc.connect(airFilter).connect(airGain).connect(masterGain);
      noiseSrc.start(t);
      airLfo.start(t);

      // Layer 3: Distant eerie minor-second shimmer pad
      const padFilter = ac.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 280;

      const padGain = ac.createGain();
      padGain.gain.value = 0.022;

      const padLfo = ac.createOscillator();
      const padLfoGain = ac.createGain();
      padLfo.frequency.value = 0.055;
      padLfoGain.gain.value = 0.02;
      padLfo.connect(padLfoGain).connect(padGain.gain);

      [138.59, 146.83].forEach((freq) => {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.connect(padFilter);
        osc.start(t);
      });

      padFilter.connect(padGain).connect(masterGain);
      padLfo.start(t);

      updateAudioGain(inWelcome ? 0.35 : 0.8);
    } catch {
      bgStarted = false;
    }
  }

  function ensureAudio() {
    if (!soundOn) return;
    try {
      if (!ac) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (C) ac = new C();
      }
      if (ac && ac.state === 'suspended') {
        ac.resume()
          .then(() => {
            if (ac && ac.state === 'running') {
              startAmbientBg();
              if (welcomeEl && !dismissed) beginWelcomePlayback();
            }
          })
          .catch(() => {});
      } else if (ac && ac.state === 'running') {
        startAmbientBg();
        if (welcomeEl && !dismissed) beginWelcomePlayback();
      }
    } catch {
      ac = null;
    }
  }

  ensureAudio();
  if (welcomeEl && (!ac || ac.state !== 'running')) {
    welcomeEl.classList.add('awaiting-gesture');
  }

  function playSendSound() {
    if (!soundOn || !ac || ac.state !== 'running') return;
    try {
      const t = ac.currentTime;
      const lvl = Math.max(0.02, volume * 0.28);

      // Subtle tactile radio PTT thump
      const thump = ac.createOscillator();
      const thumpGain = ac.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(190, t);
      thump.frequency.exponentialRampToValueAtTime(95, t + 0.065);
      thumpGain.gain.setValueAtTime(0.0001, t);
      thumpGain.gain.exponentialRampToValueAtTime(lvl * 0.65, t + 0.008);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      thump.connect(thumpGain).connect(ac.destination);
      thump.start(t);
      thump.stop(t + 0.085);

      // Soft warm transmit confirmation tone
      const toneOsc = ac.createOscillator();
      const toneGain = ac.createGain();
      toneOsc.type = 'triangle';
      toneOsc.frequency.setValueAtTime(620, t + 0.015);
      toneOsc.frequency.exponentialRampToValueAtTime(760, t + 0.09);
      toneGain.gain.setValueAtTime(0.0001, t + 0.015);
      toneGain.gain.exponentialRampToValueAtTime(lvl * 0.28, t + 0.03);
      toneGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      toneOsc.connect(toneGain).connect(ac.destination);
      toneOsc.start(t + 0.015);
      toneOsc.stop(t + 0.15);

      // Brief filtered radio air squelch
      const len = Math.floor(ac.sampleRate * 0.05);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buf;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 1.2;
      const nGain = ac.createGain();
      nGain.gain.value = lvl * 0.22;
      src.connect(bp).connect(nGain).connect(ac.destination);
      src.start(t);
    } catch {
      /* ignore */
    }
  }
  document.addEventListener('pointerdown', ensureAudio, { passive: true });
  document.addEventListener('keydown', ensureAudio);

  const volEl = $('#vol');
  if (volEl) {
    volEl.addEventListener('input', () => {
      volume = Number(volEl.value) / 100;
      updateAudioGain(0.08);
    });
  }

  const soundBtn = $('#soundBtn');
  const soundLabel = $('#soundLabel');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      soundOn = !soundOn;
      soundBtn.setAttribute('aria-pressed', String(soundOn));
      if (soundLabel) soundLabel.textContent = soundOn ? 'Audio on' : 'Audio off';
      if (soundOn) ensureAudio();
      updateAudioGain(0.25);
    });
  }

  /* ---------- Atmospheric Dust Canvas ---------- */
  (function initDust() {
    const c = $('#dust');
    if (!c || reduce) return;
    const x = c.getContext('2d');
    if (!x) return;

    let w = 0;
    let h = 0;
    const particles = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < 64; i++) {
      particles.push({
        x: Math.random(),
        y: Math.random(),
        r: rnd(0.6, 2.0),
        vy: rnd(-0.01, 0.024),
        vx: rnd(-0.008, 0.008),
        a: rnd(0.14, 0.48),
        ember: Math.random() < 0.2,
        ph: Math.random() * 6.28,
      });
    }

    let last = performance.now();
    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden) {
        last = t;
        return;
      }
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      x.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.x += (p.vx + Math.sin(t / 1900 + p.ph) * 0.003) * dt;
        p.y += p.vy * dt;
        if (p.y > 1.02) p.y = -0.02;
        if (p.y < -0.03) p.y = 1.02;
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;

        const fl = 0.6 + 0.4 * Math.sin(t / 420 + p.ph);
        x.beginPath();
        x.arc(p.x * w, p.y * h, p.r, 0, 6.283);
        x.fillStyle = p.ember
          ? 'rgba(235, 70, 65,' + (p.a * fl).toFixed(3) + ')'
          : 'rgba(215, 210, 212,' + (p.a * 0.42).toFixed(3) + ')';
        x.fill();
      }
    }
    requestAnimationFrame(frame);
  })();

  /* ---------- Subtle Parallax & Periodic Spooky Flicker ---------- */
  const bgDoll = $('#bgDoll');
  const bgFlicker = $('#bgFlicker');

  if (!reduce && bgDoll) {
    window.addEventListener(
      'pointermove',
      (e) => {
        const nx = (e.clientX / window.innerWidth - 0.5) * -10;
        const ny = (e.clientY / window.innerHeight - 0.5) * -8;
        bgDoll.style.setProperty('--px', nx.toFixed(1) + 'px');
        bgDoll.style.setProperty('--py', ny.toFixed(1) + 'px');
      },
      { passive: true }
    );
  }

  function triggerFlicker() {
    if (reduce || !bgFlicker || document.hidden) return;
    bgFlicker.classList.remove('on');
    void bgFlicker.offsetWidth;
    bgFlicker.classList.add('on');
  }

  (function scheduleSpookyEvent() {
    setTimeout(() => {
      if (!document.hidden) triggerFlicker();
      scheduleSpookyEvent();
    }, rnd(14000, 26000));
  })();

  /* ---------- Sidebar ---------- */
  const shell = $('#shell');
  const sidebarToggle = $('#sidebarToggle');
  const sidebarBackdrop = $('#sidebarBackdrop');

  function setSidebar(open) {
    shell.classList.toggle('sidebar-open', open);
    sidebarToggle.setAttribute('aria-expanded', String(open));
  }

  sidebarToggle.addEventListener('click', () => {
    setSidebar(!shell.classList.contains('sidebar-open'));
  });
  sidebarBackdrop.addEventListener('click', () => setSidebar(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && shell.classList.contains('sidebar-open') && window.innerWidth < 820) {
      setSidebar(false);
    }
  });

  /* ---------- Chat & History State ---------- */
  const chatWrap = $('#chatWrap');
  const log = $('#log');
  const form = $('#composer');
  const input = $('#msg');
  const sendBtn = $('#sendBtn');
  const chips = $('#chips');
  const historyList = $('#historyList');
  const historyEmpty = $('#historyEmpty');

  let turns = [];
  let currentChatId = null;
  let busy = false;
  let ctl = null;
  let notedOffline = false;
  let offlineCount = 0;

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 30)));
    } catch {
      /* ignore quota errors */
    }
  }

  function syncCurrentToHistory() {
    if (!turns.length) return;
    const firstUser = turns.find((t) => t.role === 'user');
    if (!firstUser) return;

    const title = firstUser.content.trim().slice(0, 42) || 'Untitled transmission';
    const items = loadHistory();
    if (!currentChatId) currentChatId = 'chat_' + Date.now();

    const idx = items.findIndex((c) => c.id === currentChatId);
    const record = { id: currentChatId, title, turns: turns.slice(), updatedAt: Date.now() };
    if (idx >= 0) items[idx] = record;
    else items.unshift(record);

    saveHistory(items);
    renderHistory();
  }

  function renderHistory() {
    const items = loadHistory();
    historyList.querySelectorAll('.history-item').forEach((n) => n.remove());
    historyEmpty.style.display = items.length ? 'none' : 'block';

    items.forEach((item) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'history-item' + (item.id === currentChatId ? ' active' : '');
      row.setAttribute('role', 'listitem');

      const span = document.createElement('span');
      span.className = 'history-title';
      span.textContent = item.title;

      const del = document.createElement('span');
      del.className = 'history-del';
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', 'Delete chat');
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadHistory().filter((c) => c.id !== item.id);
        saveHistory(next);
        if (currentChatId === item.id) {
          currentChatId = null;
          resetChat(false);
        } else {
          renderHistory();
        }
      });

      row.append(span, del);
      row.addEventListener('click', () => {
        if (busy) return;
        loadConversation(item);
        if (window.innerWidth < 820) setSidebar(false);
      });

      historyList.appendChild(row);
    });
  }

  function updateLayoutState() {
    const hasTurns = turns.length > 0;
    chatWrap.classList.toggle('has-chat', hasTurns);
  }

  const scrollDown = () => {
    log.scrollTop = log.scrollHeight;
  };

  function bars() {
    const b = document.createElement('span');
    b.className = 'bars';
    b.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i++) b.appendChild(document.createElement('i'));
    return b;
  }

  function addYou(text) {
    const d = document.createElement('div');
    d.className = 'msg you';
    d.textContent = text;
    log.appendChild(d);
    scrollDown();
  }

  function addSys(text) {
    const d = document.createElement('div');
    d.className = 'sys';
    d.textContent = text;
    log.appendChild(d);
    scrollDown();
  }

  function addAi(text, waiting = false) {
    const d = document.createElement('article');
    d.className = 'msg ai' + (waiting ? ' wait' : '');
    const head = document.createElement('div');
    head.className = 'ai-head';
    const who = document.createElement('span');
    who.textContent = 'Anna · CH 3';
    const rx = document.createElement('span');
    rx.className = 'rx';
    rx.textContent = waiting ? '…' : 'RX';
    head.append(bars(), who, rx);

    const p = document.createElement('p');
    p.className = 'ai-text';
    p.textContent = text;
    d.append(head, p);
    log.appendChild(d);
    scrollDown();

    return {
      done(nextText) {
        d.classList.remove('wait');
        rx.textContent = 'RX';
        if (nextText != null) p.textContent = nextText;
        scrollDown();
      },
      remove() {
        d.remove();
      },
    };
  }

  function setBusy(b) {
    busy = b;
    sendBtn.textContent = b ? 'Stop' : 'Send';
    sendBtn.classList.toggle('stop', b);
    chips.querySelectorAll('button').forEach((c) => {
      c.disabled = b;
    });
  }

  async function sample(messages, { signal }) {
    let res;
    try {
      res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
        signal,
      });
    } catch {
      throw { code: signal.aborted ? 'cancelled' : 'offline' };
    }
    const data = await res.json().catch(() => null);
    if (signal.aborted) throw { code: 'cancelled' };
    if (res.status === 404) throw { code: 'offline' };
    if (!res.ok || !data) throw { code: (data && data.error) || 'upstream' };
    return data;
  }

  const COPY = {
    no_key: 'Server has no API key yet. Add GROQ_API_KEY in the hosting settings and redeploy.',
    upstream: 'The signal dropped. Press Send to try again.',
    rate_limited: 'Too many transmissions too fast. Wait a moment, then try again.',
    empty_completion: 'Nothing came through. Try rephrasing.',
    bad_request: 'That message did not go through. Try again.',
  };
  const OFFLINE = [
    "Copy that. The line to the main server is down, so these are test transmissions only. Check the website's server setup. Over.",
    'Still on test signal. Barricade is holding, tiffin is rationed. Real replies need the server connected. Over.',
    'Static on the line. Try again in a little while. Over.',
  ];

  async function send(raw) {
    const text = (raw || '').trim();
    if (!text || busy) return;

    playSendSound();
    addYou(text);
    turns.push({ role: 'user', content: text });
    updateLayoutState();
    input.value = '';
    autosize();

    setBusy(true);
    const ai = addAi('Listening on CH 3…', true);
    ctl = new AbortController();

    try {
      const recent = turns.slice(-14);
      while (recent.length && recent[0].role !== 'user') recent.shift();
      const res = await sample(recent, { signal: ctl.signal });
      ai.done(res.text);
      turns.push({ role: 'assistant', content: res.text });
      if (res.truncated) addSys('Transmission cut short. Ask for less at a time.');
      if (Math.random() < 0.25) triggerFlicker();
      syncCurrentToHistory();
    } catch (e) {
      const code = e && e.code;
      if (code === 'offline') {
        const canned = OFFLINE[Math.min(offlineCount, OFFLINE.length - 1)];
        ai.done(canned);
        turns.push({ role: 'assistant', content: canned });
        offlineCount++;
        if (!notedOffline) {
          notedOffline = true;
          addSys('Demo mode: the chat server is not reachable.');
        }
        syncCurrentToHistory();
      } else if (code === 'cancelled') {
        ai.remove();
        addSys('— transmission cut —');
      } else {
        ai.done(COPY[code] || COPY.upstream);
      }
    } finally {
      ctl = null;
      setBusy(false);
      if (!window.matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
    }
  }

  function loadConversation(item) {
    if (ctl) ctl.abort();
    currentChatId = item.id;
    turns = Array.isArray(item.turns) ? item.turns.slice() : [];
    log.textContent = '';
    addAi(GREETING, false);
    turns.forEach((t) => {
      if (t.role === 'user') addYou(t.content);
      else addAi(t.content, false);
    });
    updateLayoutState();
    renderHistory();
  }

  function resetChat(saveBeforeReset = true) {
    if (saveBeforeReset) syncCurrentToHistory();
    if (ctl) ctl.abort();
    currentChatId = null;
    turns = [];
    offlineCount = 0;
    log.textContent = '';
    addAi(GREETING, false);
    updateLayoutState();
    renderHistory();
    if (window.innerWidth < 820) setSidebar(false);
    input.focus({ preventScroll: true });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) {
      if (ctl) ctl.abort();
      return;
    }
    send(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    form.style.borderRadius = input.scrollHeight > 44 ? '22px' : '999px';
  }

  input.addEventListener('input', () => {
    autosize();
  });

  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b && !busy) {
      send(b.dataset.msg);
    }
  });

  $('#resetBtn').addEventListener('click', () => resetChat(true));

  renderHistory();
  resetChat(false);
})();
