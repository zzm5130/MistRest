/* ═══════════════════════════════════════════════════════
   云息阁 · 程序化环境音（Web Audio）
   不依赖任何音频素材：噪声成形 + 定时触发 + 全局淡入淡出
   同时发声轨 ≤ 4 条，所有音效必经增益包络与限幅
   ═══════════════════════════════════════════════════════ */
window.YJ = window.YJ || {};

YJ.Audio = (function () {
  let ctx = null;
  let master = null;      // 会话总音量（淡入淡出都走这里）
  let limiter = null;     // 限幅，防爆音
  let mainBus = null;
  let detailBus = null;
  let synthGain = null;   // 前端合成底噪（服务端音频到达后淡出）
  let bedBus = null;      // 服务端生成的环境音
  let noise = null;

  let bedSource = null;
  let bedGain = null;
  let bedToken = 0;       // 丢弃过期的解码结果（换场景/退出时）

  let sources = [];       // 需要 stop 的节点
  let timers = [];        // 定时触发句柄
  let running = false;

  let volume = 0.22;
  let level = 1;          // 会话渐弱系数
  let ambience = 0.7;
  let detail = 0.6;
  let muted = false;

  /* ── 初始化 ─────────────────────────────────────────── */
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 18;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;

    master = ctx.createGain();
    master.gain.value = 0;

    mainBus = ctx.createGain();
    mainBus.gain.value = ambience;
    detailBus = ctx.createGain();
    detailBus.gain.value = detail;

    synthGain = ctx.createGain();
    synthGain.gain.value = 1;
    bedBus = ctx.createGain();
    bedBus.gain.value = ambience;

    mainBus.connect(synthGain);
    synthGain.connect(master);
    // 偶发细节声（鸟鸣/柴火/轻磬）不随底噪淡出，始终叠在最上层
    detailBus.connect(master);
    bedBus.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);

    noise = pinkNoise(4);
  }

  /* 粉红噪声：比白噪更接近自然声底 */
  function pinkNoise(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return buf;
  }

  function applyMaster(sec) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const target = muted ? 0 : volume * level;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(target, t + Math.max(0.05, sec));
  }

  /* ── 一条噪声轨 ─────────────────────────────────────── */
  function track(o) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.value = o.freq || 1000;
    f.Q.value = o.q == null ? 0.7 : o.q;

    const g = ctx.createGain();
    g.gain.value = 0;

    src.connect(f);
    f.connect(g);
    g.connect(o.bus === 'detail' ? detailBus : mainBus);

    const t = ctx.currentTime;
    g.gain.linearRampToValueAtTime(o.gain || 0.1, t + 3);

    if (o.lfo) {
      const l = ctx.createOscillator();
      l.frequency.value = o.lfoRate || 0.1;
      const lg = ctx.createGain();
      lg.gain.value = o.lfo;
      l.connect(lg);
      lg.connect(f.frequency);
      l.start();
      sources.push(l);
    }
    if (o.swell) {
      const l = ctx.createOscillator();
      l.frequency.value = o.swellRate || 0.07;
      const lg = ctx.createGain();
      lg.gain.value = o.swell;
      l.connect(lg);
      lg.connect(g.gain);
      l.start();
      sources.push(l);
    }

    src.start(0, Math.random() * 3);
    sources.push(src);
    return g;
  }

  /* ── 定时触发声音 ───────────────────────────────────── */
  function every(fn, minSec, maxSec) {
    if (!running) return;
    const wait = (minSec + Math.random() * (maxSec - minSec)) * 1000;
    timers.push(setTimeout(function () {
      if (!running) return;
      fn();
      every(fn, minSec, maxSec);
    }, wait));
  }

  function bell() {
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 9);
    [[196, 1], [294, 0.32], [493, 0.1]].forEach(function (p) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = p[0] * (1 + (Math.random() - 0.5) * 0.003);
      const og = ctx.createGain();
      og.gain.value = p[1];
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 9.2);
    });
    g.connect(mainBus);
  }

  function crackle() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1300 + Math.random() * 2800;
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.012 + Math.random() * 0.028, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07 + Math.random() * 0.12);
    src.connect(f);
    f.connect(g);
    g.connect(detailBus);
    src.start(t, Math.random() * 3);
    src.stop(t + 0.35);
  }

  function cricket() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 3100 + Math.random() * 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.009, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    const l = ctx.createOscillator();
    l.frequency.value = 21 + Math.random() * 6;
    const lg = ctx.createGain();
    lg.gain.value = 0.004;
    l.connect(lg);
    lg.connect(g.gain);
    o.connect(g);
    g.connect(detailBus);
    o.start(t);
    l.start(t);
    o.stop(t + 0.32);
    l.stop(t + 0.32);
  }

  function bird() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1500 + Math.random() * 500, t);
    o.frequency.exponentialRampToValueAtTime(2300 + Math.random() * 600, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(1500, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.005, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    g.connect(detailBus);
    o.start(t);
    o.stop(t + 0.3);
  }

  /* ── 场景配方 ───────────────────────────────────────── */
  const RECIPES = {
    rain: function () {
      track({ type: 'bandpass', freq: 2300, q: 0.55, gain: 0.14, bus: 'detail' });
      track({ type: 'lowpass', freq: 420, q: 0.7, gain: 0.12 });
      track({ type: 'lowpass', freq: 620, q: 0.5, gain: 0.05, lfo: 160, lfoRate: 0.08 });
      every(bird, 24, 52);
    },
    stream: function () {
      track({ type: 'bandpass', freq: 1150, q: 1.5, gain: 0.13 });
      track({ type: 'bandpass', freq: 2700, q: 0.9, gain: 0.045, lfo: 800, lfoRate: 0.13, bus: 'detail' });
      track({ type: 'lowpass', freq: 620, q: 0.6, gain: 0.07 });
      every(bird, 16, 38);
    },
    sea: function () {
      track({ type: 'lowpass', freq: 860, q: 0.6, gain: 0.11, swell: 0.085, swellRate: 0.068 });
      track({ type: 'lowpass', freq: 300, q: 0.7, gain: 0.08, swell: 0.05, swellRate: 0.045 });
      track({ type: 'lowpass', freq: 540, q: 0.4, gain: 0.035, lfo: 200, lfoRate: 0.05 });
    },
    zen: function () {
      track({ type: 'lowpass', freq: 300, q: 0.5, gain: 0.018 });
      every(bell, 26, 48);
    },
    star: function () {
      track({ type: 'lowpass', freq: 520, q: 0.4, gain: 0.05, lfo: 140, lfoRate: 0.06 });
      every(cricket, 1.6, 4.6);
    },
    hearth: function () {
      track({ type: 'lowpass', freq: 260, q: 0.6, gain: 0.062, swell: 0.02, swellRate: 0.21 });
      track({ type: 'lowpass', freq: 720, q: 0.5, gain: 0.03 });
      every(crackle, 0.25, 1.1);
    },
    library: function () {
      track({ type: 'lowpass', freq: 1500, q: 0.4, gain: 0.06 });
      track({ type: 'bandpass', freq: 3000, q: 0.5, gain: 0.012, bus: 'detail' });
    }
  };

  function teardown() {
    timers.forEach(clearTimeout);
    timers = [];
    sources.forEach(function (s) {
      try { s.stop(); } catch (e) { /* 已停止 */ }
    });
    sources = [];
  }

  /* ── 服务端环境音：解码后循环播放，与前端合成底噪交叉淡化 ── */
  function decode(data) {
    return new Promise(function (resolve) {
      let settled = false;
      const done = function (buf) {
        if (settled) return;
        settled = true;
        resolve(buf || null);
      };
      const p = ctx.decodeAudioData(data.slice(0), done, function () { done(null); });
      if (p && p.then) p.then(done).catch(function () { done(null); });
    });
  }

  function killBed(fade) {
    const src = bedSource;
    const g = bedGain;
    bedSource = null;
    bedGain = null;
    if (!src || !ctx) return;

    const t = ctx.currentTime;
    const dur = Math.max(0.15, fade || 1.5);
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + dur);
    } catch (e) { /* 忽略 */ }
    try { src.stop(t + dur + 0.1); } catch (e) { /* 已停止 */ }
  }

  function setBed(data) {
    ensure();
    const token = ++bedToken;

    decode(data).then(function (buf) {
      if (!buf || token !== bedToken) return;
      killBed(2.5);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(bedBus);
      src.start(0);

      const t = ctx.currentTime;
      g.gain.linearRampToValueAtTime(0.9, t + 3);
      synthGain.gain.cancelScheduledValues(t);
      synthGain.gain.setValueAtTime(synthGain.gain.value, t);
      synthGain.gain.linearRampToValueAtTime(0, t + 3);

      bedSource = src;
      bedGain = g;
    });
  }

  /* ── 对外接口 ───────────────────────────────────────── */
  return {
    start: function (sceneId) {
      ensure();
      teardown();
      bedToken++;
      killBed(1.2);
      running = true;
      level = 1;

      const t = ctx.currentTime;
      synthGain.gain.cancelScheduledValues(t);
      synthGain.gain.setValueAtTime(synthGain.gain.value, t);
      synthGain.gain.linearRampToValueAtTime(1, t + 0.8);

      applyMaster(3);
      const recipe = RECIPES[sceneId] || RECIPES.sea;
      recipe();
    },

    /* 服务端生成的环境音（ArrayBuffer），失败时保持前端合成 */
    setBed: setBed,

    stop: function (fadeSec) {
      if (!ctx) return;
      running = false;
      bedToken++;
      killBed(fadeSec || 2);
      timers.forEach(clearTimeout);
      timers = [];
      applyMaster(fadeSec || 2);
      setTimeout(teardown, (fadeSec || 2) * 1000 + 200);
    },

    /* 会话渐弱：level 0 → 1 */
    setLevel: function (v, sec) {
      level = Math.max(0, Math.min(1, v));
      if (!ctx) return;
      const target = muted ? 0 : volume * level;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(target, t + Math.max(0.1, sec || 0.3));
    },

    setVolume: function (v) {
      volume = Math.max(0, Math.min(1, v));
      applyMaster(0.8);
    },

    setAmbience: function (v) {
      ambience = Math.max(0, Math.min(1.4, v));
      if (mainBus) mainBus.gain.value = ambience;
      if (bedBus) bedBus.gain.value = ambience;
    },

    setDetail: function (v) {
      detail = Math.max(0, Math.min(1.4, v));
      if (detailBus) detailBus.gain.value = detail;
    },

    setMuted: function (m) {
      muted = !!m;
      applyMaster(0.7);
    },

    isMuted: function () { return muted; }
  };
})();
