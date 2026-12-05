/* ═══════════════════════════════════════════════════════
   云息阁 · Canvas 场景渲染
   每个场景 = 一层底色 + 数层缓慢运动的水墨粒子
   ═══════════════════════════════════════════════════════ */
window.YJ = window.YJ || {};

YJ.Renderer = (function () {
  let cvs, ctx;
  let W = 0, H = 0, dpr = 1;
  let sceneId = 'idle';
  let params = { flow: 0.7, stim: 0.35, warmth: 0, detail: 0.8 };
  let S = {};
  let rafId = null, lastTs = 0, clock = 0, frozen = false;

  const rand = function (a, b) { return a + Math.random() * (b - a); };
  const TAU = Math.PI * 2;

  function bg(top, bottom) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function tint() {
    const w = params.warmth || 0;
    if (Math.abs(w) < 0.02) return;
    ctx.fillStyle = w > 0
      ? 'rgba(214,146,86,' + (0.05 * w).toFixed(3) + ')'
      : 'rgba(110,160,196,' + (0.05 * -w).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  /* ── 场景：入阁时的墨雾 ─────────────────────────────── */
  const idle = {
    init: function () {
      S.mist = Array.from({ length: 7 }, function () {
        return {
          x: rand(0, W), y: rand(H * 0.1, H * 0.95),
          r: rand(180, 460), sp: rand(4, 14), a: rand(0.025, 0.07)
        };
      });
    },
    draw: function (dt) {
      bg('#05080b', '#090e13');
      S.mist.forEach(function (m) {
        m.x += m.sp * dt * params.flow;
        if (m.x - m.r > W) m.x = -m.r;
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
        g.addColorStop(0, 'rgba(143,178,196,' + m.a + ')');
        g.addColorStop(1, 'rgba(143,178,196,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      });
      tint();
    }
  };

  /* ── 场景：雨夜林间 ─────────────────────────────────── */
  const rain = {
    init: function () {
      S.trunks = Array.from({ length: 7 }, function (_, i) {
        return { x: (i + 0.5) / 7 * W + rand(-40, 40), w: rand(24, 76) };
      });
      S.drops = Array.from({ length: 190 }, function () {
        return {
          x: rand(-40, W + 40), y: rand(0, H),
          l: rand(9, 30), v: rand(380, 900), a: rand(0.05, 0.24)
        };
      });
      S.fog = Array.from({ length: 4 }, function () {
        return { x: rand(0, W), y: rand(H * 0.55, H * 1.05), r: rand(200, 380), sp: rand(5, 12), a: rand(0.03, 0.06) };
      });
    },
    draw: function (dt) {
      bg('#04070a', '#0a1418');

      const glow = ctx.createRadialGradient(W * 0.5, H * 0.6, 0, W * 0.5, H * 0.6, W * 0.75);
      glow.addColorStop(0, 'rgba(120,162,178,0.07)');
      glow.addColorStop(1, 'rgba(120,162,178,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      S.fog.forEach(function (m) {
        m.x += m.sp * dt * params.flow;
        if (m.x - m.r > W) m.x = -m.r;
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
        g.addColorStop(0, 'rgba(150,180,192,' + m.a + ')');
        g.addColorStop(1, 'rgba(150,180,192,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      });

      S.trunks.forEach(function (t) {
        const g = ctx.createLinearGradient(t.x - t.w, 0, t.x + t.w, 0);
        g.addColorStop(0, 'rgba(2,5,7,0)');
        g.addColorStop(0.5, 'rgba(2,5,7,0.92)');
        g.addColorStop(1, 'rgba(2,5,7,0)');
        ctx.fillStyle = g;
        ctx.fillRect(t.x - t.w, 0, t.w * 2, H);
      });

      ctx.strokeStyle = 'rgba(198,224,232,1)';
      ctx.lineWidth = 1;
      S.drops.forEach(function (d) {
        const v = d.v * (0.55 + params.stim * 0.9) * params.flow;
        d.y += v * dt;
        d.x -= v * dt * 0.16;
        if (d.y > H + 24) { d.y = -24; d.x = rand(-40, W + 40); }
        if (d.x < -30) d.x = W + 30;
        ctx.globalAlpha = d.a * (0.5 + params.detail * 0.7);
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.l * 0.16, d.y + d.l);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      tint();
    }
  };

  /* ── 场景：山涧溪流 ─────────────────────────────────── */
  const stream = {
    init: function () {
      S.stones = Array.from({ length: 9 }, function () {
        return { x: rand(0, W), y: rand(H * 0.55, H * 0.98), rx: rand(26, 90), ry: rand(12, 34), a: rand(0.2, 0.5) };
      });
      S.lines = Array.from({ length: 78 }, function (_, i) {
        return {
          y: H * 0.16 + Math.pow(i / 78, 1.5) * H * 0.9,
          amp: rand(1.5, 6) * (0.4 + i / 78),
          freq: rand(0.004, 0.012) / (0.5 + i / 78),
          sp: rand(0.25, 0.7),
          ph: rand(0, TAU),
          a: rand(0.03, 0.13)
        };
      });
      S.spark = Array.from({ length: 36 }, function () {
        return { x: rand(0, W), y: rand(H * 0.3, H), r: rand(0.6, 1.8), a: rand(0.1, 0.5), sp: rand(3, 12) };
      });
    },
    draw: function (dt) {
      bg('#050c0a', '#0a1712');

      S.stones.forEach(function (s) {
        ctx.fillStyle = 'rgba(4,10,9,' + s.a + ')';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,180,165,0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      S.lines.forEach(function (l) {
        ctx.beginPath();
        for (let x = -10; x <= W + 10; x += 12) {
          const y = l.y + Math.sin(x * l.freq + clock * l.sp + l.ph) * l.amp
                          + Math.sin(x * l.freq * 2.7 + clock * l.sp * 1.6) * l.amp * 0.32;
          if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(150,196,178,' + (l.a * (0.5 + params.detail)) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      S.spark.forEach(function (p) {
        p.x += p.sp * dt * params.flow;
        if (p.x > W) { p.x = 0; p.y = rand(H * 0.3, H); }
        ctx.fillStyle = 'rgba(196,226,214,' + p.a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      });
      tint();
    }
  };

  /* ── 场景：晚风海边 ─────────────────────────────────── */
  const sea = {
    init: function () {
      S.horizon = H * 0.5;
      S.bands = Array.from({ length: 10 }, function (_, i) {
        const k = i / 9;
        return {
          y: S.horizon + Math.pow(k, 1.7) * (H - S.horizon) * 1.02,
          amp: 1.5 + k * 7,
          freq: 0.005 + k * 0.006,
          sp: 0.22 + k * 0.16,
          ph: rand(0, TAU),
          a: 0.02 + k * 0.05
        };
      });
      S.shimmer = Array.from({ length: 22 }, function () {
        return { x: W * 0.72 + rand(-60, 60), y: rand(H * 0.5, H * 0.98), w: rand(6, 40), a: rand(0.04, 0.16) };
      });
    },
    draw: function (dt) {
      bg('#05080d', '#0b131b');

      const mx = W * 0.72, my = H * 0.26;
      const halo = ctx.createRadialGradient(mx, my, 0, mx, my, Math.max(W, H) * 0.42);
      halo.addColorStop(0, 'rgba(216,230,238,0.16)');
      halo.addColorStop(0.22, 'rgba(200,222,236,0.05)');
      halo.addColorStop(1, 'rgba(200,222,236,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(232,240,244,0.55)';
      ctx.beginPath();
      ctx.arc(mx, my, Math.min(W, H) * 0.045, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = 'rgba(170,200,218,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, S.horizon);
      ctx.lineTo(W, S.horizon);
      ctx.stroke();

      S.bands.forEach(function (b) {
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 10) {
          const y = b.y + Math.sin(x * b.freq + clock * b.sp + b.ph) * b.amp
                          + Math.sin(x * b.freq * 3.1 + clock * b.sp * 1.4) * b.amp * 0.25;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, b.y - 10, 0, H);
        g.addColorStop(0, 'rgba(150,192,214,' + b.a + ')');
        g.addColorStop(1, 'rgba(150,192,214,0)');
        ctx.fillStyle = g;
        ctx.fill();
      });

      S.shimmer.forEach(function (s) {
        const wob = Math.sin(clock * 0.6 + s.y * 0.02) * 10;
        ctx.fillStyle = 'rgba(214,232,240,' + s.a * (0.4 + params.detail * 0.6) + ')';
        ctx.fillRect(s.x + wob, s.y, s.w, 1);
      });
      tint();
    }
  };

  /* ── 场景：禅房 ─────────────────────────────────────── */
  const zen = {
    init: function () {
      S.clouds = Array.from({ length: 6 }, function () {
        return { x: rand(0, W), y: rand(H * 0.1, H * 0.9), r: rand(150, 420), sp: rand(3, 9), a: rand(0.02, 0.05) };
      });
      S.smoke = Array.from({ length: 46 }, function () {
        return { life: Math.random(), phase: rand(0, TAU), sp: rand(0.03, 0.06), drift: rand(-8, 8) };
      });
    },
    draw: function (dt) {
      bg('#0d0b09', '#151110');

      const winX = W * 0.78;
      const wg = ctx.createLinearGradient(winX - 90, 0, winX + 60, 0);
      wg.addColorStop(0, 'rgba(214,203,184,0)');
      wg.addColorStop(0.5, 'rgba(214,203,184,0.035)');
      wg.addColorStop(1, 'rgba(214,203,184,0)');
      ctx.fillStyle = wg;
      ctx.fillRect(winX - 90, 0, 150, H);

      S.clouds.forEach(function (c) {
        c.x += c.sp * dt * params.flow;
        if (c.x - c.r > W) c.x = -c.r;
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
        g.addColorStop(0, 'rgba(226,220,208,' + c.a + ')');
        g.addColorStop(1, 'rgba(226,220,208,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, TAU);
        ctx.fill();
      });

      // 香雾：一柱细烟，缓慢升起并散开
      S.smoke.forEach(function (p) {
        p.life += p.sp * dt * (0.6 + params.flow);
        if (p.life > 1) { p.life = 0; p.phase = rand(0, TAU); p.drift = rand(-8, 8); }
        const t = p.life;
        const y = H * 0.98 - t * H * 0.62;
        const x = W * 0.5 + Math.sin(t * 5.2 + p.phase) * (14 + t * 46) + p.drift * t * 8;
        const r = 1.5 + t * 15;
        const a = Math.sin(t * Math.PI) * 0.10 * (1 - t * 0.35);
        ctx.fillStyle = 'rgba(226,220,208,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      });

      ctx.fillStyle = 'rgba(226,220,208,0.18)';
      ctx.fillRect(W * 0.5 - 1, H * 0.86, 2, 6);
      tint();
    }
  };

  /* ── 场景：星空旷野 ─────────────────────────────────── */
  const star = {
    init: function () {
      S.stars = Array.from({ length: 210 }, function () {
        return {
          x: rand(0, W), y: rand(0, H * 0.82),
          r: rand(0.5, 1.7), a: rand(0.15, 0.85),
          ph: rand(0, TAU), sp: rand(0.15, 0.55)
        };
      });
      S.milky = Array.from({ length: 380 }, function () {
        const t = Math.random();
        return {
          x: rand(0, W),
          y: H * 0.62 - t * H * 0.42 + rand(-60, 60),
          r: rand(0.4, 1.1), a: rand(0.05, 0.25)
        };
      });
      S.hills = [
        { y: H * 0.80, a: 0.55, amp: 28, f: 0.0035, ph: rand(0, 6) },
        { y: H * 0.87, a: 0.75, amp: 22, f: 0.0052, ph: rand(0, 6) },
        { y: H * 0.95, a: 0.95, amp: 16, f: 0.0080, ph: rand(0, 6) }
      ];
    },
    draw: function () {
      bg('#05050c', '#0b0a17');

      const haze = ctx.createRadialGradient(W * 0.4, H * 0.42, 0, W * 0.4, H * 0.42, Math.max(W, H) * 0.6);
      haze.addColorStop(0, 'rgba(150,148,200,0.05)');
      haze.addColorStop(1, 'rgba(150,148,200,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, W, H);

      S.milky.forEach(function (m) {
        ctx.fillStyle = 'rgba(206,204,232,' + m.a + ')';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      });

      S.stars.forEach(function (s) {
        const tw = 0.65 + 0.35 * Math.sin(clock * s.sp + s.ph);
        ctx.fillStyle = 'rgba(226,226,244,' + (s.a * tw).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      });

      S.hills.forEach(function (h) {
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 14) {
          const y = h.y + Math.sin(x * h.f + h.ph) * h.amp + Math.sin(x * h.f * 2.3) * h.amp * 0.4;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = 'rgba(3,3,8,' + h.a + ')';
        ctx.fill();
      });
      tint();
    }
  };

  /* ── 场景：暖炉小屋 ─────────────────────────────────── */
  const hearth = {
    init: function () {
      S.embers = Array.from({ length: 40 }, function () {
        return { x: 0, y: 0, life: Math.random(), sp: rand(0.05, 0.12), sway: rand(0.6, 2.2), ph: rand(0, TAU), r: rand(0.6, 1.8) };
      });
      S.wood = Array.from({ length: 3 }, function (_, i) {
        return { y: H * (0.86 + i * 0.012), w: W * (0.32 - i * 0.05), a: 0.5 - i * 0.12 };
      });
    },
    draw: function (dt) {
      bg('#0d0705', '#150b07');

      const cx = W * 0.5, cy = H * 0.86;
      const pulse = 1 + Math.sin(clock * 0.5) * 0.04 + Math.sin(clock * 1.3) * 0.02;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.62 * pulse);
      glow.addColorStop(0, 'rgba(232,150,84,0.20)');
      glow.addColorStop(0.35, 'rgba(214,118,62,0.07)');
      glow.addColorStop(1, 'rgba(214,118,62,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      S.wood.forEach(function (w) {
        ctx.fillStyle = 'rgba(26,14,9,' + w.a + ')';
        ctx.beginPath();
        ctx.ellipse(cx, w.y, w.w, 10 + w.w * 0.05, 0, 0, TAU);
        ctx.fill();
      });

      S.embers.forEach(function (p) {
        p.life += p.sp * dt * (0.6 + params.flow);
        if (p.life > 1) {
          p.life = 0;
          p.ph = rand(0, TAU);
          p.x = cx + rand(-70, 70);
          p.y = cy - rand(0, 26);
        }
        const t = p.life;
        const y = p.y - t * H * 0.34;
        const x = p.x + Math.sin(t * 7 + p.ph) * p.sway * 10;
        const a = (1 - t) * 0.55;
        ctx.fillStyle = 'rgba(240,170,110,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, y, p.r * (1 - t * 0.5), 0, TAU);
        ctx.fill();
      });

      const core = ctx.createRadialGradient(cx, cy - 6, 0, cx, cy - 6, 90 * pulse);
      core.addColorStop(0, 'rgba(246,196,128,0.30)');
      core.addColorStop(0.5, 'rgba(232,140,74,0.12)');
      core.addColorStop(1, 'rgba(232,140,74,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 4, 72 * pulse, 30 * pulse, 0, 0, TAU);
      ctx.fill();
      tint();
    }
  };

  /* ── 场景：图书馆白噪 ───────────────────────────────── */
  const library = {
    init: function () {
      S.rows = [0.30, 0.47, 0.64, 0.81].map(function (k) {
        const shelfY = H * k;
        const books = [];
        let x = 0;
        while (x < W) {
          const bw = rand(5, 15);
          books.push({ x: x, w: bw, h: rand(38, 74), a: rand(0.05, 0.16) });
          x += bw + rand(1.5, 4);
        }
        return { y: shelfY, books: books };
      });
      S.motes = Array.from({ length: 54 }, function () {
        return { x: rand(0, W), y: rand(0, H), r: rand(0.5, 1.4), a: rand(0.06, 0.28), sp: rand(3, 10), ph: rand(0, TAU) };
      });
    },
    draw: function (dt) {
      bg('#0b0806', '#12100a');

      const lx = W * 0.24, ly = H * 0.36;
      const lamp = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.55);
      lamp.addColorStop(0, 'rgba(232,196,132,0.14)');
      lamp.addColorStop(0.35, 'rgba(216,178,118,0.05)');
      lamp.addColorStop(1, 'rgba(216,178,118,0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, W, H);

      S.rows.forEach(function (row) {
        row.books.forEach(function (b) {
          ctx.fillStyle = 'rgba(214,188,140,' + b.a + ')';
          ctx.fillRect(b.x, row.y - b.h, b.w, b.h);
        });
        ctx.fillStyle = 'rgba(214,188,140,0.10)';
        ctx.fillRect(0, row.y, W, 1.5);
        ctx.fillStyle = 'rgba(6,5,3,0.35)';
        ctx.fillRect(0, row.y + 1.5, W, 8);
      });

      S.motes.forEach(function (p) {
        p.y -= p.sp * dt * params.flow * 0.4;
        p.x += Math.sin(clock * 0.3 + p.ph) * dt * 6;
        if (p.y < -10) { p.y = H + 10; p.x = rand(0, W); }
        ctx.fillStyle = 'rgba(232,212,168,' + p.a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      });
      tint();
    }
  };

  const DEFS = { idle: idle, rain: rain, stream: stream, sea: sea, zen: zen, star: star, hearth: hearth, library: library };

  function setup() {
    S = {};
    const def = DEFS[sceneId] || idle;
    if (def.init) def.init();
  }

  function drawOnce() {
    const def = DEFS[sceneId] || idle;
    if (def.draw) def.draw(0.016);
  }

  function loop(ts) {
    if (frozen) return;
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    dt = Math.min(dt, 0.05);
    clock += dt;
    const def = DEFS[sceneId] || idle;
    def.draw(dt);
    rafId = requestAnimationFrame(loop);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cvs.clientWidth || window.innerWidth;
    H = cvs.clientHeight || window.innerHeight;
    cvs.width = Math.floor(W * dpr);
    cvs.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    setup();
    if (frozen) drawOnce();
  }

  return {
    init: function (canvas) {
      cvs = canvas;
      ctx = cvs.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
      requestAnimationFrame(loop);
    },
    setScene: function (id) {
      sceneId = DEFS[id] ? id : 'idle';
      setup();
      if (frozen) drawOnce();
    },
    setParams: function (p) {
      Object.assign(params, p);
    },
    freeze: function (on) {
      frozen = !!on;
      if (frozen) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
        drawOnce();
      } else if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(loop);
      }
    },
    setOpacity: function (v) {
      if (cvs) cvs.style.opacity = String(Math.max(0, Math.min(1, v)));
    }
  };
})();
