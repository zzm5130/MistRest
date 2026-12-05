/* ═══════════════════════════════════════════════════════
   云息阁 · 本地记录（localStorage，免登录、不上传）
   ═══════════════════════════════════════════════════════ */
window.YJ = window.YJ || {};

YJ.Records = (function () {
  const KEY_HISTORY = 'yunxige_history';
  const KEY_PREF = 'yunxige_pref';
  const MAX = 200;

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 存储不可用则静默 */ }
  }

  function list() {
    const arr = read(KEY_HISTORY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function add(rec) {
    const arr = list();
    arr.unshift(Object.assign({ ts: Date.now() }, rec));
    write(KEY_HISTORY, arr.slice(0, MAX));
  }

  function clear() {
    write(KEY_HISTORY, []);
  }

  function prefs() {
    return Object.assign({
      mode: 'sleep',
      volume: 0.22,
      lightMode: false,
      lastScene: 'rain'
    }, read(KEY_PREF, {}));
  }

  function savePrefs(p) {
    write(KEY_PREF, Object.assign(prefs(), p));
  }

  /* 自适应闭环：最近 12 次自评 → 下一场的刺激强度与呼吸节奏 */
  function adaptation() {
    const rated = list().filter(function (r) {
      return typeof r.self_rating === 'number' && r.self_rating >= 1 && r.self_rating <= 5;
    }).slice(0, 12);

    const out = { active: false, sessions: rated.length, avg: 0, stimScale: 1, breathShift: 0 };
    if (rated.length < 3) return out;

    const avg = rated.reduce(function (sum, r) { return sum + r.self_rating; }, 0) / rated.length;
    out.active = true;
    out.avg = Math.round(avg * 10) / 10;
    out.stimScale = avg < 2.5 ? 0.8 : (avg < 4 ? 0.92 : 1);
    out.breathShift = avg < 2.5 ? 1 : 0;
    return out;
  }

  function fmtDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    if (m <= 0) return s + ' 秒';
    return s ? m + ' 分 ' + s + ' 秒' : m + ' 分';
  }

  function fmtDate(ts) {
    const d = new Date(ts);
    const p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return (d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 最近 7 日使用时长（分钟）柱状图 */
  function renderChart(el, rows) {
    const arr = Array.isArray(rows) ? rows : list();
    const days = [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    for (let i = 6; i >= 0; i--) {
      const day = new Date(now.getTime() - i * 86400000);
      const next = day.getTime() + 86400000;
      const mins = arr
        .filter(function (r) { return r.ts >= day.getTime() && r.ts < next; })
        .reduce(function (sum, r) { return sum + (r.duration_sec || 0); }, 0) / 60;
      days.push({
        label: (day.getMonth() + 1) + '.' + day.getDate(),
        mins: mins
      });
    }

    const max = Math.max.apply(null, days.map(function (d) { return d.mins; }).concat([10]));
    el.innerHTML = days.map(function (d) {
      const h = Math.max(2, Math.round((d.mins / max) * 100));
      const val = d.mins > 0 ? (d.mins >= 10 ? Math.round(d.mins) : d.mins.toFixed(1)) : '';
      return '<div class="chart-col">' +
        (val ? '<span class="chart-val">' + val + '</span>' : '') +
        '<div class="chart-bar" style="height:' + h + '%"></div>' +
        '<span class="chart-day">' + d.label + '</span>' +
        '</div>';
    }).join('');
  }

  function renderList(el, rows) {
    const arr = (Array.isArray(rows) ? rows : list()).slice(0, 16);
    if (!arr.length) {
      el.innerHTML = '<li class="empty-note">还没有留下什么。入阁一次，便会记在这里。</li>';
      return;
    }
    el.innerHTML = arr.map(function (r) {
      const rate = r.self_rating ? '·'.repeat(r.self_rating) : '—';
      return '<li class="record-item">' +
        '<span class="r-scene">' + (r.space || '—') + '</span>' +
        '<span class="r-dur">' + fmtDuration(r.duration_sec || 0) + '</span>' +
        '<span class="r-rate">' + rate + '</span>' +
        '<time>' + fmtDate(r.ts) + '</time>' +
        '</li>';
    }).join('');
  }

  return {
    list: list,
    add: add,
    clear: clear,
    prefs: prefs,
    savePrefs: savePrefs,
    adaptation: adaptation,
    fmtDuration: fmtDuration,
    renderChart: renderChart,
    renderList: renderList
  };
})();
