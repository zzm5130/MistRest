/* ═══════════════════════════════════════════════════════
   云息阁 · 场景与情绪数据
   ═══════════════════════════════════════════════════════ */
window.YJ = window.YJ || {};

/* ── 预设场景库（MVP 基底，可后续热更新为 JSON） ──────── */
YJ.SCENES = [
  {
    id: 'rain', name: '雨夜林间', en: 'RAIN IN THE WOODS',
    elements: ['细雨', '松风', '远处夜鸟'],
    bg: ['#04070a', '#0a1418'], accent: '#8fb2c4', tone: '冷蓝',
    breath: [4, 2, 6], stim: 0.22,
    audio: ['rain', 'wind', 'bird']
  },
  {
    id: 'stream', name: '山涧溪流', en: 'MOUNTAIN STREAM',
    elements: ['溪水潺潺', '山石', '林鸟'],
    bg: ['#050c0a', '#0a1612'], accent: '#86b8a4', tone: '青绿',
    breath: [4, 2, 6], stim: 0.34,
    audio: ['stream', 'bird']
  },
  {
    id: 'sea', name: '晚风海边', en: 'EVENING TIDE',
    elements: ['潮声', '晚风', '月色'],
    bg: ['#05080d', '#0b131b'], accent: '#a3c2d6', tone: '暖蓝',
    breath: [4, 2, 6], stim: 0.28,
    audio: ['sea', 'wind']
  },
  {
    id: 'zen', name: '禅房', en: 'SILENT ROOM',
    elements: ['静音', '轻磬', '香雾'],
    bg: ['#0d0b09', '#151110'], accent: '#d6cbb8', tone: '米白',
    breath: [4, 2, 6], stim: 0.14,
    audio: ['bell']
  },
  {
    id: 'star', name: '星空旷野', en: 'STARRY FIELD',
    elements: ['虫鸣', '夜风', '微光'],
    bg: ['#05050c', '#0b0a17'], accent: '#b7b4d8', tone: '深紫',
    breath: [4, 2, 6], stim: 0.26,
    audio: ['cricket', 'wind']
  },
  {
    id: 'hearth', name: '暖炉小屋', en: 'HEARTH',
    elements: ['柴火噼啪', '雪落', '木头香'],
    bg: ['#0d0705', '#150b07'], accent: '#e0a878', tone: '暖橙',
    breath: [4, 2, 6], stim: 0.30,
    audio: ['fire', 'wind']
  },
  {
    id: 'library', name: '图书馆白噪', en: 'QUIET LIBRARY',
    elements: ['均匀低白噪', '翻页', '暖光'],
    bg: ['#0b0806', '#12100a'], accent: '#d8bc86', tone: '暖黄',
    breath: [4, 2, 6], stim: 0.18,
    audio: ['library']
  }
];

YJ.getScene = function (id) {
  return YJ.SCENES.find(function (s) { return s.id === id; }) || YJ.SCENES[0];
};

/* ── 模式 ─────────────────────────────────────────────── */
YJ.MODES = [
  { key: 'quick',  name: '快速放松', idx: '壹', desc: '五分钟，把呼吸放慢', duration: 300,  stim: 0.65, breath: [4, 2, 4] },
  { key: 'noon',   name: '午休静息', idx: '贰', desc: '十五分钟，浅眠即止', duration: 900,  stim: 0.45, breath: [4, 4, 6] },
  { key: 'sleep',  name: '睡前助眠', idx: '叁', desc: '三十分钟，渐弱入夜', duration: 1800, stim: 0.22, breath: [4, 7, 8] },
  { key: 'custom', name: '自定义',   idx: '肆', desc: '长度与深浅，你自己定', duration: 1200, stim: 0.5,  breath: [4, 2, 6] }
];

YJ.getMode = function (key) {
  return YJ.MODES.find(function (m) { return m.key === key; }) || YJ.MODES[2];
};

/* ── 情绪 ─────────────────────────────────────────────── */
YJ.MOODS = [
  { id: 'agitated', char: '烦', label: '烦躁', scene: 'rain',    stim: 0.18, warmth: -0.25 },
  { id: 'tired',    char: '倦', label: '疲惫', scene: 'hearth',  stim: 0.30, warmth: 0.35  },
  { id: 'anxious',  char: '慌', label: '心慌', scene: 'star',    stim: 0.20, warmth: -0.1  },
  { id: 'calm',     char: '静', label: '平静', scene: 'zen',     stim: 0.14, warmth: 0.12  },
  { id: 'sleepy',   char: '困', label: '想睡', scene: 'sea',     stim: 0.16, warmth: 0.05  },
  { id: 'blank',    char: '空', label: '发空', scene: 'library', stim: 0.22, warmth: 0.2   }
];

/* ── 一句话文本 → 场景（关键词映射，本地兜底用） ───────── */
const KEYWORD_MAP = [
  { re: /雨|潮|湿|淅|闷/,        scene: 'rain'    },
  { re: /溪|水|山|林|泉|树/,      scene: 'stream'  },
  { re: /海|浪|潮|沙滩|月/,       scene: 'sea'     },
  { re: /禅|静|坐|空|庙|茶|香/,   scene: 'zen'     },
  { re: /星|夜|宇宙|野|远/,       scene: 'star'    },
  { re: /火|暖|冷|冬|雪|家/,      scene: 'hearth'  },
  { re: /累|忙|工作|书|学|考|加班/, scene: 'library' }
];

function localParse(input) {
  const text = (input.text || '').trim();
  const mode = YJ.getMode(input.mode);
  const mood = YJ.MOODS.find(function (m) { return m.id === input.moodId; });

  let sceneId = mood ? mood.scene : 'sea';
  if (text) {
    for (let i = 0; i < KEYWORD_MAP.length; i++) {
      if (KEYWORD_MAP[i].re.test(text)) { sceneId = KEYWORD_MAP[i].scene; break; }
    }
  }
  const scene = YJ.getScene(sceneId);
  const baseStim = mood ? mood.stim : scene.stim;

  return {
    source: 'local',
    scene: scene.id,
    scene_name: scene.name,
    sound_elements: scene.elements,
    tempo: 'slow',
    brightness: Math.max(0.12, 1 - baseStim - 0.25),
    color_temp: (mood && mood.warmth > 0) ? 'warm' : 'warm_cool',
    narrative_enable: true,
    breath_cycle: mode.breath.slice(),
    fade_speed: 0.02,
    stim: Math.min(0.9, Math.max(0.08, baseStim * (0.75 + mode.stim * 0.5))),
    warmth: mood ? mood.warmth : 0
  };
}

/* ── 氛围解析：先请求后端，失败一律本地兜底（AC6） ─────── */
YJ.parseAtmosphere = function (input) {
  const ctrl = new AbortController();
  // 云端 LLM 解析通常 1–4s，超时后交给本地兜底，不阻塞入阁
  const timer = setTimeout(function () { ctrl.abort(); }, 7000);

  return fetch('/api/atmosphere/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: input.mode,
      emotion_icon: input.moodId || null,
      emotion_text: input.text || null,
      history: input.history || null
    }),
    signal: ctrl.signal
  })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    })
    .then(function (data) {
      if (!data || !data.scene) throw new Error('bad payload');
      return Object.assign({ source: 'ai' }, data);
    })
    .catch(function () {
      return localParse(input);
    })
    .finally(function () { clearTimeout(timer); });
};

YJ.localParse = localParse;

/* ── 环境音生成：服务端合成底噪，失败则保持前端合成 ───── */
YJ.fetchAmbience = function (input) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 8000);

  return fetch('/api/audio/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scene: input.scene,
      sound_elements: input.sound_elements || null,
      duration: input.duration || 20
    }),
    signal: ctrl.signal
  })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.arrayBuffer();
    })
    .catch(function () {
      return null;
    })
    .finally(function () { clearTimeout(timer); });
};

/* ── 会话记录：服务端留档（不含情绪文本），失败静默 ───── */
YJ.recordSession = function (rec) {
  return fetch('/api/recordings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: rec.mode || null,
      space: rec.space,
      duration_sec: rec.duration_sec,
      self_rating: rec.self_rating || null
    })
  })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    })
    .catch(function () {
      return null;
    });
};

/* ── 静息录：服务端读取与清空，失败静默走本地 ─────────── */
YJ.fetchRecordings = function () {
  return fetch('/api/recordings')
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    })
    .then(function (rows) {
      if (!Array.isArray(rows)) throw new Error('bad payload');
      return rows.map(function (r) {
        return {
          ts: Date.parse(r.created_at) || Date.now(),
          mode: r.mode,
          space: r.space,
          duration_sec: r.duration_sec,
          self_rating: r.self_rating
        };
      });
    })
    .catch(function () {
      return null;
    });
};

YJ.clearRecordings = function () {
  return fetch('/api/recordings', { method: 'DELETE' })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    })
    .catch(function () {
      return null;
    });
};

/* ── 我的氛围：服务端存取 ───────────────────────────────── */
YJ.fetchPresets = function () {
  return fetch('/api/presets')
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    })
    .catch(function () {
      return [];
    });
};

YJ.createPreset = function (p) {
  return fetch('/api/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p)
  })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    });
};

YJ.usePreset = function (id) {
  return fetch('/api/presets/' + id + '/use', { method: 'POST' })
    .then(function (res) { return res.ok; })
    .catch(function () { return false; });
};

YJ.deletePreset = function (id) {
  return fetch('/api/presets/' + id, { method: 'DELETE' })
    .then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    });
};
