/* ═══════════════════════════════════════════════════════
   云息阁 · 主控
   全流程：模式 → 情绪 → 氛围舱（画面/声音/呼吸同步） → 渐弱 → 自评
   ═══════════════════════════════════════════════════════ */
(function () {
  const $ = function (id) { return document.getElementById(id); };
  const prefs = YJ.Records.prefs();

  const FADE_SECONDS = 60;   // 结束前渐弱时长

  const state = {
    mode: prefs.mode,
    mood: null,
    text: '',
    atm: null,
    scene: YJ.getScene(prefs.lastScene),
    light: !!prefs.lightMode,
    sound: true,
    breathOn: true,
    volume: prefs.volume,
    ambience: 0.7,
    detail: 0.6,
    flow: 0.7,
    warmth: 0,
    stim: 0.35,
    duration: 1800,
    customMin: 20,
    customBreath: [4, 2, 6],
    preset: null,
    narrativeOn: prefs.narrativeOn !== false,
    left: 0,
    timerId: null,
    startedAt: 0,
    fading: false,
    leaving: false,
    rating: 0,
    lastDuration: 0
  };

  const canvas = $('sceneCanvas');

  /* ── 屏幕切换 ───────────────────────────────────────── */
  function showScreen(id) {
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) {
      if (s.id === id) s.setAttribute('data-active', '');
      else s.removeAttribute('data-active');
    });
    if (id !== 'screenSpace' && id !== 'screenEnd') {
      canvas.style.transition = 'opacity .6s linear';
      YJ.Renderer.setScene('idle');
      YJ.Renderer.setOpacity(1);
    }
    if (id !== 'screenSpace') document.body.classList.remove('ui-idle');
    document.body.classList.toggle('in-space', id === 'screenSpace' || id === 'screenEnd');

    const next = $(id);
    if (next) {
      try { next.focus({ preventScroll: true }); } catch (err) { next.focus(); }
    }
  }

  /* ── 一 · 模式列表 ─────────────────────────────────── */
  function buildModes() {
    $('modeList').innerHTML = YJ.MODES.map(function (m) {
      return '<button class="mode" type="button" data-mode="' + m.key + '">' +
        '<span class="mode__idx">' + m.idx + '</span>' +
        '<span class="mode__name">' + m.name + '</span>' +
        '<span class="mode__desc">' + m.desc + '</span>' +
        '</button>';
    }).join('');

    $('modeList').addEventListener('click', function (e) {
      const btn = e.target.closest('.mode');
      if (!btn) return;
      state.preset = null;
      state.mode = btn.dataset.mode;
      const mode = YJ.getMode(state.mode);
      state.duration = state.mode === 'custom' ? state.customMin * 60 : mode.duration;
      $('moodModeLabel').textContent = mode.name;
      updatePreview();
      if (state.mode === 'custom') syncCustom();
      showScreen(state.mode === 'custom' ? 'screenCustom' : 'screenMood');
    });
  }

  /* ── 二 · 自定义参数 ───────────────────────────────── */
  function customDefs() {
    const defs = [{
      key: 'durationMin', label: '时长', min: 5, max: 60, step: 5,
      fmt: function (v) { return v + ' 分钟'; },
      get: function () { return state.customMin; },
      set: function (v) { state.customMin = v; state.duration = v * 60; }
    }];

    SLIDERS.forEach(function (s) {
      defs.push({
        key: s.key, label: s.label, min: s.min, max: s.max, step: s.step, fmt: s.fmt,
        get: function () { return state[s.key]; },
        set: function (v) { state[s.key] = v; }
      });
    });

    [
      { key: 'breathIn', label: '吸气', i: 0 },
      { key: 'breathHold', label: '屏息', i: 1 },
      { key: 'breathOut', label: '呼气', i: 2 }
    ].forEach(function (b) {
      defs.push({
        key: b.key, label: b.label, min: 3, max: 10, step: 1,
        fmt: function (v) { return v + ' 秒'; },
        get: function () { return state.customBreath[b.i]; },
        set: function (v) { state.customBreath[b.i] = v; }
      });
    });

    return defs;
  }

  let customFields = null;

  function buildCustom() {
    const defs = customDefs();
    customFields = defs;

    $('customGrid').innerHTML = defs.map(function (d) {
      const v = d.get();
      const p = ((v - d.min) / (d.max - d.min)) * 100;
      return '<div class="slider">' +
        '<label class="slider-label" for="cs-' + d.key + '"><span>' + d.label + '</span><b data-cout="' + d.key + '">' + d.fmt(v) + '</b></label>' +
        '<input id="cs-' + d.key + '" type="range" data-ckey="' + d.key + '" min="' + d.min + '" max="' + d.max + '" step="' + d.step + '" value="' + v + '" aria-valuetext="' + d.label + ' ' + d.fmt(v) + '" style="--p:' + p.toFixed(1) + '%">' +
        '</div>';
    }).join('');

    $('customGrid').addEventListener('input', function (e) {
      const input = e.target;
      if (!input.dataset.ckey) return;
      const d = defs.find(function (x) { return x.key === input.dataset.ckey; });
      const v = parseFloat(input.value);
      d.set(v);
      input.style.setProperty('--p', (((v - d.min) / (d.max - d.min)) * 100).toFixed(1) + '%');
      input.setAttribute('aria-valuetext', d.label + ' ' + d.fmt(v));
      $('customGrid').querySelector('[data-cout="' + d.key + '"]').textContent = d.fmt(v);
    });
  }

  function syncCustom() {
    if (!customFields) return;
    customFields.forEach(function (d) {
      const input = $('cs-' + d.key);
      if (!input) return;
      const v = d.get();
      input.value = v;
      input.style.setProperty('--p', (((v - d.min) / (d.max - d.min)) * 100).toFixed(1) + '%');
      input.setAttribute('aria-valuetext', d.label + ' ' + d.fmt(v));
      const out = $('customGrid').querySelector('[data-cout="' + d.key + '"]');
      if (out) out.textContent = d.fmt(v);
    });
  }

  /* ── 二 · 情绪输入 ─────────────────────────────────── */
  function buildMoods() {
    $('moodGrid').innerHTML = YJ.MOODS.map(function (m) {
      return '<button class="mood-item" type="button" data-mood="' + m.id + '" aria-pressed="false">' +
        '<span class="mood-item__ring">' + m.char + '</span>' +
        '<span class="mood-item__label">' + m.label + '</span>' +
        '</button>';
    }).join('');

    $('moodGrid').addEventListener('click', function (e) {
      const btn = e.target.closest('.mood-item');
      if (!btn) return;
      const same = btn.getAttribute('aria-pressed') === 'true';
      Array.prototype.forEach.call(document.querySelectorAll('.mood-item'), function (b) {
        b.setAttribute('aria-pressed', 'false');
      });
      state.mood = same ? null : btn.dataset.mood;
      if (!same) btn.setAttribute('aria-pressed', 'true');
      updatePreview();
    });

    $('moodText').addEventListener('input', function (e) {
      state.text = e.target.value;
      updatePreview();
    });
  }

  function updatePreview() {
    const atm = YJ.localParse({ mode: state.mode, moodId: state.mood, text: state.text });
    const sc = YJ.getScene(atm.scene);
    const el = $('moodPreviewText');
    if (el) el.textContent = '将为你铺开 · ' + sc.name + ' · ' + sc.elements[0];
  }

  /* ── 自适应闭环：聚合近期自评，微调下一场 ───────────── */
  function historySummary() {
    const a = YJ.Records.adaptation();
    return a.active ? { sessions: a.sessions, avg_rating: a.avg } : null;
  }

  function applyLocalAdapt(atm) {
    const adapt = YJ.Records.adaptation();
    if (!atm || !adapt.active || atm.source !== 'local') return atm;
    if (adapt.stimScale === 1 && !adapt.breathShift) return atm;
    const base = atm.stim != null ? atm.stim : state.scene.stim;
    atm.adaptive = true;
    atm.stim = Math.max(0.08, Math.min(0.9, base * adapt.stimScale));
    if (adapt.breathShift && Array.isArray(atm.breath_cycle) && atm.breath_cycle.length === 3) {
      atm.breath_cycle = [atm.breath_cycle[0], atm.breath_cycle[1],
        Math.min(10, atm.breath_cycle[2] + adapt.breathShift)];
    }
    return atm;
  }

  /* ── 三 · 入阁 ─────────────────────────────────────── */
  function enter() {
    const btn = $('btnEnter');
    btn.disabled = true;
    btn.querySelector('span').textContent = '入阁中…';

    YJ.parseAtmosphere({ mode: state.mode, moodId: state.mood, text: state.text, history: historySummary() })
      .then(function (atm) {
        btn.disabled = false;
        btn.querySelector('span').textContent = '入　阁';
        startSession(atm);
      });
  }

  function lockedBreath() {
    if (state.preset && Array.isArray(state.preset.breath) && state.preset.breath.length === 3) {
      return state.preset.breath.slice(0, 3);
    }
    return state.customBreath;
  }

  function startSession(atm) {
    applyLocalAdapt(atm);
    const scene = YJ.getScene(atm.scene);
    const custom = state.mode === 'custom';
    const locked = custom || !!state.preset;   // 自定义/我的氛围：参数以用户设定为准
    state.atm = atm;
    state.scene = scene;
    state.fading = false;
    state.leaving = false;
    state.rating = 0;

    document.documentElement.style.setProperty('--accent', scene.accent);

    // 画面
    YJ.Renderer.setScene(scene.id);
    YJ.Renderer.setOpacity(1);
    canvas.style.transition = 'opacity .6s linear';
    YJ.Renderer.setParams({
      flow: 0.35 + state.flow * 0.9,
      stim: locked ? state.stim : (atm.stim != null ? atm.stim : scene.stim),
      warmth: locked ? state.warmth : (atm.warmth || 0),
      detail: 0.5 + state.detail * 0.6
    });

    // 声音
    YJ.Audio.setMuted(!state.sound);
    YJ.Audio.setVolume(state.volume);
    YJ.Audio.setAmbience(state.ambience * 1.4);
    YJ.Audio.setDetail(state.detail * 1.3);
    YJ.Audio.start(scene.id);
    requestBed(scene, atm.sound_elements);

    // 呼吸
    Breath.setCycle(locked ? lockedBreath() : (atm.breath_cycle || scene.breath));
    Breath.start();
    syncBreathA11y();
    document.body.classList.toggle('breath-off', !state.breathOn);

    // HUD
    $('hudScene').textContent = scene.name;
    const mood = YJ.MOODS.find(function (m) { return m.id === state.mood; });
    const sourceLabel = atm.source === 'ai' ? '云端调息'
      : atm.source === 'preset' ? '我的氛围' : '就地调息';
    $('hudMeta').textContent = YJ.getMode(state.mode).name +
      ' · ' + (mood ? mood.label : (atm.source === 'preset' ? '预设' : '未述')) +
      ' · ' + sourceLabel + (atm.adaptive ? ' · 自适应' : '');

    // 定时
    state.duration = state.duration || YJ.getMode(state.mode).duration;
    state.startedAt = Date.now();
    state.left = state.duration;
    $('hudFade').removeAttribute('data-on');
    $('hudFade').textContent = '';
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 1000);
    renderTimer();
    Narrative.start(atm, scene, state.duration, fadeWindow());

    showScreen('screenSpace');
    closePanel(true);
    closeSheet(true);
    YJ.Records.savePrefs({ mode: state.mode, lastScene: scene.id, volume: state.volume });
    wake();
  }

  /* 服务端环境音：先响前端合成，WAV 到达后交叉淡化过去 */
  let bedReq = 0;
  function requestBed(scene, elements) {
    const id = ++bedReq;
    YJ.fetchAmbience({ scene: scene.id, sound_elements: elements, duration: 20 })
      .then(function (buf) {
        if (!buf || id !== bedReq) return;
        YJ.Audio.setBed(buf);
      });
  }

  /* ── 呼吸引导 ──────────────────────────────────────── */
  const Breath = {
    cycle: [4, 2, 6],
    total: 12,
    t0: 0,
    raf: null,
    running: false,
    setCycle: function (c) {
      if (!c || c.length < 3) return;
      this.cycle = c.slice(0, 3).map(function (n) { return Math.max(1, Number(n) || 1); });
      this.total = this.cycle[0] + this.cycle[1] + this.cycle[2];
      this.t0 = performance.now();
    },
    start: function () {
      this.running = true;
      this.t0 = performance.now();
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(this.frame.bind(this));
    },
    stop: function () {
      this.running = false;
      cancelAnimationFrame(this.raf);
    },
    frame: function (now) {
      if (!this.running) return;
      const inhale = this.cycle[0], hold = this.cycle[1], exhale = this.cycle[2];
      const e = ((now - this.t0) / 1000) % this.total;
      const ease = function (t) { return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t))); };

      let phase, scale;
      if (e < inhale) {
        phase = '吸';
        scale = 0.74 + 0.26 * ease(e / inhale);
      } else if (e < inhale + hold) {
        phase = '屏';
        scale = 1;
      } else {
        phase = '呼';
        scale = 1 - 0.26 * ease((e - inhale - hold) / exhale);
      }

      $('breathRing').style.setProperty('--bs', scale.toFixed(3));
      const label = $('breathLabel');
      if (label.textContent !== phase) label.textContent = phase;
      $('breathBar').style.width = ((e / this.total) * 100).toFixed(1) + '%';

      this.raf = requestAnimationFrame(this.frame.bind(this));
    }
  };

  function syncBreathA11y() {
    const c = Breath.cycle;
    const el = $('breathA11y');
    if (el) el.textContent = '呼吸引导：吸气 ' + c[0] + ' 秒，屏息 ' + c[1] + ' 秒，呼气 ' + c[2] + ' 秒';
  }

  /* ── AI 引导叙事 ──────────────────────────────────── */
  function fadeWindow() {
    return Math.min(FADE_SECONDS, Math.max(20, state.duration * 0.25));
  }

  function narrativeLines(atm, scene) {
    const raw = (atm && atm.scene === scene.id && Array.isArray(atm.narrative)) ? atm.narrative : null;
    const list = [];

    if (raw) {
      raw.forEach(function (item) {
        if (typeof item === 'string' && item.trim()) {
          list.push({ at: 0, text: item.trim() });
        } else if (item && typeof item.text === 'string' && item.text.trim()) {
          list.push({ at: Number(item.at) || 0, text: item.text.trim() });
        }
      });
    }
    if (list.length >= 2) {
      list.sort(function (a, b) { return a.at - b.at; });
      return list.slice(0, 4);
    }

    const first = (scene.elements && scene.elements[0]) || scene.name;
    const second = (scene.elements && scene.elements[1]) || first;
    return [
      { at: 0, text: scene.name + '已经铺开了，先不必做什么。' },
      { at: 34, text: '听一听' + first + '，呼吸可以再慢一点。' },
      { at: 64, text: '把注意力交给' + second + '，其余的稍后再说。' },
      { at: 88, text: '快结束了，慢慢回来，不必着急。' }
    ];
  }

  const Narrative = {
    el: null,
    timers: [],
    hideTimer: null,
    clear: function () {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
      if (this.el) this.el.removeAttribute('data-show');
    },
    start: function (atm, scene, duration, fade) {
      this.clear();
      if (!this.el || !state.narrativeOn) return;
      if (atm && atm.narrative_enable === false) return;

      const self = this;
      const lines = narrativeLines(atm, scene);
      const safeEnd = Math.max(20, duration - Math.max(fade, 60) - 15);
      const elapsed = Math.max(0, state.duration - state.left);
      let last = -5;

      lines.forEach(function (line) {
        const at = Math.max(0, Math.min(100, line.at));
        let due = Math.round(duration * at / 100);
        due = Math.max(due + 5, last + 8);
        last = due;
        if (due > safeEnd || due < elapsed) return;
        self.timers.push(setTimeout(function () {
          self.show(line.text);
        }, (due - elapsed) * 1000));
      });
    },
    show: function (text) {
      const self = this;
      if (!this.el) return;
      this.el.textContent = text;
      this.el.setAttribute('data-show', '');
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function () {
        self.el.removeAttribute('data-show');
      }, 14000);
    }
  };

  /* ── 定时 & 渐弱 ───────────────────────────────────── */
  function renderTimer() {
    const m = Math.floor(Math.max(0, state.left) / 60);
    const s = Math.max(0, state.left) % 60;
    $('hudTimer').textContent = (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
  }

  function tick() {
    state.left--;
    renderTimer();

    const fadeWindow = Math.min(FADE_SECONDS, Math.max(20, state.duration * 0.25));
    if (state.left <= fadeWindow && state.left > 0) {
      const f = state.left / fadeWindow;
      if (!state.fading) {
        state.fading = true;
        $('hudFade').setAttribute('data-on', '');
        $('hudFade').textContent = '渐弱中';
        canvas.style.transition = 'opacity 1.2s linear';
      }
      YJ.Renderer.setOpacity(f);
      YJ.Audio.setLevel(f, 1.2);
    }

    if (state.left <= 0) endSession();
  }

  /* ── 结束 ──────────────────────────────────────────── */
  function endSession() {
    if ($('screenEnd').hasAttribute('data-active')) return;
    clearInterval(state.timerId);
    state.timerId = null;
    Narrative.clear();
    Breath.stop();
    YJ.Audio.stop(3);
    bedReq++;
    state.lastDuration = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));

    $('endMeta').textContent = state.scene.name + ' · ' + YJ.Records.fmtDuration(state.lastDuration);
    state.rating = 0;
    renderRating();
    canvas.style.transition = 'opacity 3s linear';
    YJ.Renderer.setOpacity(state.leaving ? 0 : 0.55);
    showScreen('screenEnd');
  }

  function renderRating() {
    $('rating').innerHTML = [1, 2, 3, 4, 5].map(function (v) {
      return '<button type="button" data-v="' + v + '" aria-pressed="' + (state.rating === v) + '">' + v + '</button>';
    }).join('');
    $('ratingHint').textContent = state.rating
      ? ['', '还绷着', '松了一点', '松下来了', '很轻了', '几乎睡着'][state.rating]
      : '不必勉强，如实即可';
  }

  function leaveSpace() {
    if (state.leaving) return;
    state.leaving = true;
    clearInterval(state.timerId);
    state.timerId = null;
    Narrative.clear();
    closePanel(true);
    closeSheet(true);
    YJ.Audio.setLevel(0, 4);
    canvas.style.transition = 'opacity 4s linear';
    YJ.Renderer.setOpacity(0);
    setTimeout(endSession, 4000);
  }

  /* ── 微调面板 ──────────────────────────────────────── */
  const SLIDERS = [
    { key: 'volume',   label: '音量',     min: 0, max: 1,  step: 0.01, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'ambience', label: '环境声',   min: 0, max: 1,  step: 0.01, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'detail',   label: '细节声',   min: 0, max: 1,  step: 0.01, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'flow',     label: '画面流动', min: 0, max: 1,  step: 0.01, fmt: function (v) { return Math.round(v * 100) + '%'; } },
    { key: 'warmth',   label: '暖冷色调', min: -1, max: 1, step: 0.01, fmt: function (v) { return v > 0.1 ? '暖 ' + Math.round(v * 100) : v < -0.1 ? '冷 ' + Math.round(-v * 100) : '中性'; } },
    { key: 'stim',     label: '刺激强度', min: 0.05, max: 1, step: 0.01, fmt: function (v) { return Math.round(v * 100) + '%'; } }
  ];

  function sliderValueText(def, v) {
    return def.label + ' ' + def.fmt(v);
  }

  function buildSliders() {
    $('panelGrid').innerHTML = SLIDERS.map(function (s) {
      const v = state[s.key];
      const p = ((v - s.min) / (s.max - s.min)) * 100;
      return '<div class="slider">' +
        '<label class="slider-label" for="sl-' + s.key + '"><span>' + s.label + '</span><b data-out="' + s.key + '">' + s.fmt(v) + '</b></label>' +
        '<input id="sl-' + s.key + '" type="range" data-key="' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + v + '" aria-valuetext="' + sliderValueText(s, v) + '" style="--p:' + p.toFixed(1) + '%">' +
        '</div>';
    }).join('');

    $('panelGrid').addEventListener('input', function (e) {
      const input = e.target;
      if (!input.dataset.key) return;
      const def = SLIDERS.find(function (s) { return s.key === input.dataset.key; });
      const v = parseFloat(input.value);
      state[input.dataset.key] = v;
      input.style.setProperty('--p', (((v - def.min) / (def.max - def.min)) * 100).toFixed(1) + '%');
      input.setAttribute('aria-valuetext', sliderValueText(def, v));
      $('panelGrid').querySelector('[data-out="' + def.key + '"]').textContent = def.fmt(v);
      applyParam(def.key, v);
    });
  }

  function applyParam(key, v) {
    if (key === 'volume') YJ.Audio.setVolume(v);
    if (key === 'ambience') YJ.Audio.setAmbience(v * 1.4);
    if (key === 'detail') {
      YJ.Audio.setDetail(v * 1.3);
      YJ.Renderer.setParams({ detail: 0.5 + v * 0.6 });
    }
    if (key === 'flow') YJ.Renderer.setParams({ flow: 0.35 + v * 0.9 });
    if (key === 'warmth') YJ.Renderer.setParams({ warmth: v });
    if (key === 'stim') YJ.Renderer.setParams({ stim: v });
  }

  function syncSliders() {
    Array.prototype.forEach.call($('panelGrid').querySelectorAll('input[type="range"]'), function (input) {
      const def = SLIDERS.find(function (s) { return s.key === input.dataset.key; });
      const v = state[def.key];
      input.value = v;
      input.style.setProperty('--p', (((v - def.min) / (def.max - def.min)) * 100).toFixed(1) + '%');
      input.setAttribute('aria-valuetext', sliderValueText(def, v));
      $('panelGrid').querySelector('[data-out="' + def.key + '"]').textContent = def.fmt(v);
    });
  }

  let panelReturn = null;
  function openPanel() {
    syncSliders();
    panelReturn = document.activeElement;
    $('panel').removeAttribute('inert');
    $('panel').setAttribute('data-open', '');
    $('panel').setAttribute('aria-hidden', 'false');
    $('btnTune').setAttribute('aria-expanded', 'true');
    try { $('panel').focus({ preventScroll: true }); } catch (err) { $('panel').focus(); }
    wake();
  }
  function closePanel(silent) {
    if (!$('panel').hasAttribute('data-open')) return;
    const back = panelReturn;
    $('panel').removeAttribute('data-open');
    $('panel').setAttribute('aria-hidden', 'true');
    $('panel').setAttribute('inert', '');
    $('btnTune').setAttribute('aria-expanded', 'false');
    if (!silent && back && back.focus) back.focus();
    if (!silent) wake();
  }
  function togglePanel() {
    if ($('panel').hasAttribute('data-open')) closePanel(); else openPanel();
  }

  /* ── 抽屉：换境 / 定时 ─────────────────────────────── */
  let sheetReturn = null;
  function openSheet(html, label) {
    sheetReturn = document.activeElement;
    if (label) $('sheet').setAttribute('aria-label', label);
    $('sheetInner').innerHTML = html;
    $('sheet').removeAttribute('inert');
    $('sheet').setAttribute('data-open', '');
    $('sheet').setAttribute('aria-hidden', 'false');
    if (sheetReturn && sheetReturn.setAttribute) sheetReturn.setAttribute('aria-expanded', 'true');
    const first = $('sheet').querySelector('button');
    try { (first || $('sheet')).focus({ preventScroll: true }); } catch (err) { (first || $('sheet')).focus(); }
  }
  function closeSheet(silent) {
    if (!$('sheet').hasAttribute('data-open')) return;
    const back = sheetReturn;
    $('sheet').removeAttribute('data-open');
    $('sheet').setAttribute('aria-hidden', 'true');
    $('sheet').setAttribute('inert', '');
    [$('btnScene'), $('btnTimer')].forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    if (!silent && back && back.focus) back.focus();
  }

  function openSceneSheet() {
    openSheet(
      '<div class="sheet__title">换　境</div><div class="opt-grid">' +
      YJ.SCENES.map(function (s) {
        return '<button class="opt" type="button" data-scene="' + s.id + '" aria-pressed="' + (s.id === state.scene.id) + '">' +
          '<span>' + s.name + '</span><small>' + s.tone + '</small></button>';
      }).join('') + '</div>',
      '换境'
    );
  }

  function openTimerSheet() {
    const opts = [5, 10, 15, 20, 30, 45, 60];
    openSheet(
      '<div class="sheet__title">定　时</div><div class="opt-grid">' +
      opts.map(function (m) {
        const on = Math.round(state.duration / 60) === m;
        return '<button class="opt" type="button" data-min="' + m + '" aria-pressed="' + on + '">' +
          '<span>' + m + ' 分钟</span><small>' + (m >= 30 ? '渐弱入夜' : '到点淡出') + '</small></button>';
      }).join('') +
      '</div>',
      '定时'
    );
  }

  $('sheet').addEventListener('click', function (e) {
    const sceneBtn = e.target.closest('[data-scene]');
    const minBtn = e.target.closest('[data-min]');

    if (sceneBtn) {
      const sc = YJ.getScene(sceneBtn.dataset.scene);
      state.scene = sc;
      document.documentElement.style.setProperty('--accent', sc.accent);
      YJ.Renderer.setScene(sc.id);
      YJ.Audio.start(sc.id);
      requestBed(sc, null);
      $('hudScene').textContent = sc.name;
      $('hudMeta').textContent = $('hudMeta').textContent.replace(/^[^·]+/, YJ.getMode(state.mode).name);
      Narrative.start(state.atm, sc, state.duration, fadeWindow());
      YJ.Records.savePrefs({ lastScene: sc.id });
      closeSheet();
      wake();
      return;
    }

    if (minBtn) {
      const mins = parseInt(minBtn.dataset.min, 10);
      state.duration = mins * 60;
      state.left = state.duration;
      state.startedAt = Date.now();
      state.fading = false;
      $('hudFade').removeAttribute('data-on');
      canvas.style.transition = 'opacity .6s linear';
      YJ.Renderer.setOpacity(1);
      YJ.Audio.setLevel(1, 1.5);
      renderTimer();
      Narrative.start(state.atm, state.scene, state.duration, fadeWindow());
      closeSheet();
      wake();
      return;
    }

    if (e.target === $('sheet')) closeSheet();
  });

  /* ── 光敏模式 ──────────────────────────────────────── */
  function syncLight() {
    document.body.classList.toggle('light-mode', state.light);
    YJ.Renderer.freeze(state.light);
    [$('btnLightMode'), $('btnLightMode2')].forEach(function (b) {
      if (b) b.setAttribute('aria-pressed', String(state.light));
    });
    YJ.Records.savePrefs({ lightMode: state.light });
  }
  function toggleLight() {
    state.light = !state.light;
    syncLight();
    if (state.light) toast('光敏模式已开启，动效已减弱');
  }

  /* ── 悬浮条自动隐藏 ────────────────────────────────── */
  let idleTimer = null;
  function wake() {
    document.body.classList.remove('ui-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if ($('panel').hasAttribute('data-open')) return;
      if ($('sheet').hasAttribute('data-open')) return;
      if ($('dock').contains(document.activeElement)) return;
      if (!$('screenSpace').hasAttribute('data-active')) return;
      document.body.classList.add('ui-idle');
    }, 3800);
  }

  /* ── Toast ─────────────────────────────────────────── */
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.setAttribute('data-show', '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.removeAttribute('data-show'); }, 2400);
  }

  /* ── 我的氛围 ──────────────────────────────────────── */
  let presetCache = [];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function presetMeta(p) {
    const scene = YJ.getScene(p.scene_id);
    const mode = p.mode ? YJ.getMode(p.mode) : null;
    const b = (Array.isArray(p.breath) && p.breath.length === 3) ? p.breath : [4, 2, 6];
    return scene.name + ' · ' + (mode ? mode.name : '自由') + ' · ' +
      YJ.Records.fmtDuration(p.duration_sec) + ' · 呼吸 ' + b.join('/');
  }

  function renderPresets(list) {
    presetCache = Array.isArray(list) ? list : [];
    const el = $('presetList');
    if (!el) return;
    if (!presetCache.length) {
      el.innerHTML = '<li class="empty-note">还没有存下任何氛围。<br>入阁后，在「微调」里点「存下此刻」。</li>';
      return;
    }
    el.innerHTML = presetCache.map(function (p) {
      return '<li class="preset-item">' +
        '<div class="preset-main">' +
          '<span class="preset-name">' + esc(p.name) + '</span>' +
          '<span class="preset-meta">' + esc(presetMeta(p)) + '</span>' +
        '</div>' +
        '<div class="preset-actions">' +
          '<button class="ghost-btn" type="button" data-apply="' + p.id + '">进入</button>' +
          '<button class="ghost-btn danger" type="button" data-del="' + p.id + '">删除</button>' +
        '</div>' +
      '</li>';
    }).join('');
  }

  function openPresets() {
    $('presetList').innerHTML = '<li class="empty-note">正在取出…</li>';
    showScreen('screenPresets');
    YJ.fetchPresets().then(renderPresets);
  }

  function applyPreset(p) {
    const scene = YJ.getScene(p.scene_id);
    const params = p.params || {};
    state.preset = p;
    if (p.mode) state.mode = p.mode;
    state.scene = scene;
    state.mood = null;
    state.text = '';
    SLIDERS.forEach(function (s) {
      if (params[s.key] != null) state[s.key] = Number(params[s.key]);
    });
    state.duration = p.duration_sec;
    YJ.Records.savePrefs({ mode: state.mode, lastScene: scene.id, volume: state.volume });
    YJ.usePreset(p.id);
    startSession({
      source: 'preset',
      scene: scene.id,
      mood: null,
      stim: state.stim,
      warmth: state.warmth,
      breath_cycle: lockedBreath(),
      sound_elements: null
    });
    toast('已回到 · ' + p.name);
  }

  function openSavePreset() {
    const mins = Math.max(1, Math.round(state.duration / 60));
    const dflt = state.scene.name + ' · ' + mins + ' 分钟';
    openSheet(
      '<div class="sheet__title">存下此刻</div>' +
      '<p class="sheet__hint">场景、浓淡与呼吸节奏会一并存进「我的氛围」，下次一键回到这里。</p>' +
      '<input class="sheet__input" id="presetName" type="text" maxlength="24" ' +
        'placeholder="给这份氛围起个名字" value="' + esc(dflt) + '">' +
      '<div class="sheet__actions">' +
        '<button class="primary-btn" type="button" data-sheet-save>存入</button>' +
        '<button class="ghost-btn" type="button" data-sheet-close>取消</button>' +
      '</div>',
      '存下此刻'
    );
    const input = $('presetName');
    if (input) {
      try { input.focus({ preventScroll: true }); input.select(); } catch (err) { input.focus(); }
    }
  }

  function submitPreset() {
    const input = $('presetName');
    const name = input ? input.value.trim() : '';
    if (!name) {
      toast('先给它一个名字');
      if (input) input.focus();
      return;
    }
    const btn = $('sheet').querySelector('[data-sheet-save]');
    if (btn) btn.disabled = true;

    const locked = state.mode === 'custom' || !!state.preset;
    const effStim = locked ? state.stim
      : (state.atm && state.atm.stim != null ? state.atm.stim : state.scene.stim);
    const effWarmth = locked ? state.warmth : (state.atm ? (state.atm.warmth || 0) : 0);

    YJ.createPreset({
      name: name,
      scene: state.scene.id,
      mode: state.mode,
      duration_sec: state.duration,
      params: {
        volume: state.volume,
        ambience: state.ambience,
        detail: state.detail,
        flow: state.flow,
        warmth: effWarmth,
        stim: effStim
      },
      breath: Breath.cycle.slice(0, 3)
    }).then(function () {
      closeSheet();
      toast('已存入我的氛围');
    }).catch(function () {
      if (btn) btn.disabled = false;
      toast('没存上，稍后再试');
    });
  }

  /* ── 事件绑定 ──────────────────────────────────────── */
  function bind() {
    $('btnEnter').addEventListener('click', enter);
    $('btnSkip').addEventListener('click', function () {
      startSession(YJ.localParse({ mode: state.mode, moodId: state.mood }));
    });
    $('btnBackHome').addEventListener('click', function () {
      showScreen(state.mode === 'custom' ? 'screenCustom' : 'screenWelcome');
    });
    $('btnCustomBack').addEventListener('click', function () {
      showScreen('screenWelcome');
    });
    $('btnCustomNext').addEventListener('click', function () {
      showScreen('screenMood');
    });
    $('moodText').addEventListener('keydown', function (e) { if (e.key === 'Enter') enter(); });

    $('btnSound').addEventListener('click', function () {
      state.sound = !state.sound;
      YJ.Audio.setMuted(!state.sound);
      this.setAttribute('aria-pressed', String(state.sound));
      toast(state.sound ? '声音已开' : '声音已静');
      wake();
    });

    $('btnBreath').addEventListener('click', function () {
      state.breathOn = !state.breathOn;
      this.setAttribute('aria-pressed', String(state.breathOn));
      document.body.classList.toggle('breath-off', !state.breathOn);
      if (state.breathOn) Breath.start(); else Breath.stop();
      wake();
    });

    $('btnTune').addEventListener('click', togglePanel);
    $('btnPanelClose').addEventListener('click', function () { closePanel(); });
    $('btnScene').addEventListener('click', openSceneSheet);
    $('btnTimer').addEventListener('click', openTimerSheet);
    $('btnLeave').addEventListener('click', leaveSpace);

    $('btnRegenerate').addEventListener('click', function () {
      const btn = this;
      btn.disabled = true;
      YJ.parseAtmosphere({ mode: state.mode, moodId: state.mood, text: state.text, history: historySummary() })
        .then(function (atm) {
          btn.disabled = false;
          applyLocalAdapt(atm);
          const sc = YJ.getScene(atm.scene);
          const custom = state.mode === 'custom' || !!state.preset;
          state.scene = sc;
          document.documentElement.style.setProperty('--accent', sc.accent);
          YJ.Renderer.setScene(sc.id);
          YJ.Renderer.setParams({
            stim: custom ? state.stim : (atm.stim || sc.stim),
            warmth: custom ? state.warmth : (atm.warmth || 0)
          });
          YJ.Audio.start(sc.id);
          requestBed(sc, atm.sound_elements);
          Breath.setCycle(custom ? lockedBreath() : (atm.breath_cycle || sc.breath));
          syncBreathA11y();
          $('hudScene').textContent = sc.name;
          const meta = $('hudMeta');
          meta.textContent = meta.textContent.replace(/ · 自适应$/, '') + (atm.adaptive ? ' · 自适应' : '');
          Narrative.start(atm, sc, state.duration, fadeWindow());
          closePanel();
          toast('已重新调息 · ' + sc.name);
        });
    });

    $('btnNarrative').addEventListener('click', function () {
      state.narrativeOn = !state.narrativeOn;
      this.setAttribute('aria-pressed', String(state.narrativeOn));
      YJ.Records.savePrefs({ narrativeOn: state.narrativeOn });
      if (state.narrativeOn) {
        Narrative.start(state.atm, state.scene, state.duration, fadeWindow());
        toast('引导叙事已开');
      } else {
        Narrative.clear();
        toast('引导叙事已关');
      }
      wake();
    });

    $('btnLightMode').addEventListener('click', toggleLight);
    $('btnLightMode2').addEventListener('click', toggleLight);

    document.addEventListener('mousemove', wake, { passive: true });
    document.addEventListener('touchstart', wake, { passive: true });
    document.addEventListener('focusin', wake);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closePanel(); closeSheet(); }
      wake();
    });

    $('rating').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-v]');
      if (!btn) return;
      state.rating = parseInt(btn.dataset.v, 10);
      renderRating();
    });

    $('btnSaveSession').addEventListener('click', function () {
      const rec = {
        mode: YJ.getMode(state.mode).name,
        space: state.scene.name,
        duration_sec: state.lastDuration,
        self_rating: state.rating || null
      };
      YJ.Records.add(rec);
      YJ.recordSession(rec);
      state.rating = 0;
      showScreen('screenWelcome');
      toast('已存入静息录');
    });

    $('btnDiscard').addEventListener('click', function () {
      state.rating = 0;
      showScreen('screenWelcome');
    });

    $('btnRecords').addEventListener('click', function () {
      YJ.Records.renderChart($('recordsChart'));
      YJ.Records.renderList($('recordsList'));
      showScreen('screenRecords');
      // 先显示本机记录，再用服务端记录覆盖；服务端为空则保留本地
      YJ.fetchRecordings().then(function (rows) {
        if (!rows || !rows.length) return;
        YJ.Records.renderChart($('recordsChart'), rows);
        YJ.Records.renderList($('recordsList'), rows);
      });
    });

    $('btnGuide').addEventListener('click', function () {
      showScreen('screenGuide');
    });

    $('btnGuideBack').addEventListener('click', function () {
      showScreen('screenWelcome');
    });

    $('btnRecordsBack').addEventListener('click', function () {
      showScreen('screenWelcome');
    });

    $('btnPresets').addEventListener('click', openPresets);
    $('btnPresetsBack').addEventListener('click', function () {
      showScreen('screenWelcome');
    });
    $('btnSavePreset').addEventListener('click', openSavePreset);

    $('presetList').addEventListener('click', function (e) {
      const applyBtn = e.target.closest('[data-apply]');
      const delBtn = e.target.closest('[data-del]');

      if (applyBtn) {
        const p = presetCache.find(function (x) { return String(x.id) === applyBtn.dataset.apply; });
        if (p) applyPreset(p);
        return;
      }

      if (delBtn) {
        if (!delBtn.dataset.armed) {
          delBtn.dataset.armed = '1';
          delBtn.textContent = '确认删除';
          setTimeout(function () {
            delete delBtn.dataset.armed;
            delBtn.textContent = '删除';
          }, 4000);
          return;
        }
        const id = delBtn.dataset.del;
        delBtn.disabled = true;
        YJ.deletePreset(id).then(function () {
          renderPresets(presetCache.filter(function (x) { return String(x.id) !== id; }));
          toast('已删除');
        }).catch(function () {
          delBtn.disabled = false;
          toast('删除失败，稍后再试');
        });
      }
    });

    $('sheetInner').addEventListener('click', function (e) {
      if (e.target.closest('[data-sheet-close]')) { closeSheet(); return; }
      if (e.target.closest('[data-sheet-save]')) submitPreset();
    });

    $('sheetInner').addEventListener('keydown', function (e) {
      if (e.target.id === 'presetName' && e.key === 'Enter') {
        e.preventDefault();
        submitPreset();
      }
    });

    $('btnClearRecords').addEventListener('click', function () {
      const btn = this;
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = '再点一次，确认清除';
        setTimeout(function () {
          delete btn.dataset.armed;
          btn.textContent = '清除全部记录';
        }, 4000);
        return;
      }
      YJ.Records.clear();
      YJ.clearRecordings();
      YJ.Records.renderChart($('recordsChart'), []);
      YJ.Records.renderList($('recordsList'), []);
      delete btn.dataset.armed;
      btn.textContent = '清除全部记录';
      toast('记录已清除');
    });
  }

  /* ── 启动 ──────────────────────────────────────────── */
  function boot() {
    YJ.Renderer.init(canvas);
    YJ.Renderer.setScene('idle');
    Narrative.el = $('narrative');
    $('btnNarrative').setAttribute('aria-pressed', String(state.narrativeOn));
    buildModes();
    buildCustom();
    buildMoods();
    buildSliders();
    bind();

    const mode = YJ.getMode(state.mode);
    state.duration = state.mode === 'custom' ? state.customMin * 60 : mode.duration;
    $('moodModeLabel').textContent = mode.name;
    updatePreview();

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) state.light = true;
    syncLight();

    showScreen('screenWelcome');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
