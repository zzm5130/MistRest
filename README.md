<p align="center">
  <img src="MistRest.png" width="96" alt="云息阁 logo">
</p>

<h1 align="center">云息阁 · MistRest</h1>

<p align="center">说一句此刻的心情，让 AI 为你铺开一处可以呼吸的地方。</p>

<p align="center">
  <code>Flask</code> · <code>原生 HTML/CSS/JS</code> · <code>Canvas 2D</code> · <code>Web Audio</code> · <code>SQLite</code> · <code>DeepSeek</code>
</p>

> **免责声明**：本项目是氛围放松辅助工具，不构成任何医疗建议，也不用于诊断或治疗。如有严重情绪困扰，请及时联系正规心理机构。

---

## 这是什么

云息阁不是白噪音播放器，也不是固定循环的环境音页面。它的核心是一条 **「一句话 → 氛围参数 → 画面 / 声音 / 呼吸同步」** 的实时链路：

1. 你选一个时段（快速放松 / 午休 / 睡前 / 自定义），可以点一个表情，或写一句话；
2. 大模型把这句心情压缩成一组固定结构的氛围参数（场景、声音元素、亮度、节奏、呼吸节律、引导语）；
3. 前端用 Canvas 画光与雾，用 Web Audio 实时合成环境音，用呼吸环同步引导吸—屏—呼；
4. 结束前 60 秒平滑渐弱，不戛然而止；结束后留一个 1–5 的自评；
5. 自评攒够 3 条后，下一场的刺激度、呼气长度会依记录自动微调。

## 特性

- **参数化而非黑盒**：模型只负责选场景与给参数，画面与声音全部由本地代码渲染，可控、可复现。
- **三层兜底**：LLM 失败 → 服务端规则解析（`source=rule`）→ 前端本地解析（`source=local`），断网也不白屏。
- **7 个手工调过的场景**：雨夜林间、山涧溪流、晚风海边、禅房、星空旷野、暖炉小屋、图书馆白噪。
- **自适应闭环**：以最近自评的匿名均值调低刺激、延长呼气，并在 HUD 标注「· 自适应」。
- **零成本音频**：默认用 Web Audio 与 numpy 合成环境音，无需外部音频素材或付费 TTS。
- **隐私优先**：情绪文字只用于当次解析，不落库；服务端仅留场景、时长、自评。
- **无障碍**：键盘可达、焦点管理、光敏模式（关闭闪烁与强动效）、呼吸节律的屏幕阅读器播报。

## 快速开始

需要 Python 3.10+。

```bash
git clone <your-repo-url> mistrest
cd mistrest
python -m pip install -r requirements.txt
```

配置模型 Key（任选其一，未配置时会自动走规则兜底）：

```powershell
# PowerShell
$env:DEEPSEEK_API_KEY = "sk-..."
```

```bash
# macOS / Linux
export DEEPSEEK_API_KEY="sk-..."
```

启动：

```bash
python server/app.py
```

打开 <http://127.0.0.1:8000>。

首次启动会自动在 `server/yunxige.db` 建表，无需手动初始化。

### 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DEEPSEEK_API_KEY` / `LLM_API_KEY` / `DASHSCOPE_API_KEY` / `OPENAI_API_KEY` | 空 | 任一命中即可；为空则纯规则兜底 |
| `LLM_BASE_URL` | `https://api.deepseek.com/v1` | OpenAI 兼容接口地址 |
| `LLM_MODEL` | `deepseek-flash` | 模型名，需与账号可用模型一致 |
| `LLM_TIMEOUT` | `4.5` | 解析超时（秒），超时即降级 |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | 监听地址与端口 |
| `YJ_DB` | `server/yunxige.db` | SQLite 路径 |
| `FLASK_DEBUG` | 空 | 设为 `1` 开启调试 |

## 架构

```
浏览器
├── index.html                  屏幕容器（欢迎 / 模式 / 情绪 / 自定义 / 氛围舱 / 结束 / 静息录 / 我的氛围 / 如何使用）
└── assets/
    ├── css/style.css           暗色主题、渐弱、无障碍样式
    └── js/
        ├── scenes.js           场景库、情绪词表、本地解析、接口封装
        ├── audio.js            Web Audio 合成与分层混音（音量渐入渐出）
        ├── renderer.js         Canvas 2D 光雾与粒子
        ├── records.js          自评统计、柱状图、适应度计算
        └── app.js              主控状态机与流程编排

Flask（server/）
├── app.py                      路由与校验
├── atmosphere.py               提示词、LLM 调用、参数归一化、自适应微调
├── scenes.py                   场景库（后端唯一事实来源）
├── audio.py                    环境音 WAV 合成（numpy / scipy）
└── store.py                    SQLite：session_record / preset
```

一次「入阁」的数据流：

```
情绪文本 ──► POST /api/atmosphere/parse ──► LLM（或规则兜底）
                    │
                    ▼
        {scene, sound_elements, tempo, brightness,
         color_temp, breath_cycle, narrative, fade_speed, adaptive}
                    │
      ┌─────────────┼──────────────┐
      ▼             ▼              ▼
  Renderer       Audio         Breath 环
  （光雾）      （环境音）      （吸—屏—呼）
```

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/scenes` | 场景库列表 |
| `POST` | `/api/atmosphere/parse` | 情绪 → 氛围参数（含 `source` 与 `adaptive`） |
| `POST` | `/api/audio/generate` | 按场景合成可循环环境音（WAV） |
| `GET` | `/api/recordings?limit=50` | 最近的会话记录 |
| `POST` | `/api/recordings` | 写入一条会话记录（同 `/api/session/record`） |
| `DELETE` | `/api/recordings` | 清空全部会话记录 |
| `GET` / `POST` | `/api/presets` | 我的氛围：列表 / 新建 |
| `POST` | `/api/presets/<id>/use` | 标记为最近使用 |
| `DELETE` | `/api/presets/<id>` | 删除预设 |

`/api/atmosphere/parse` 示例：

```bash
curl -X POST http://127.0.0.1:8000/api/atmosphere/parse \
  -H "Content-Type: application/json" \
  -d '{"mode":"sleep","moodId":"tired","text":"今天有点累，想听点雨"}'
```

返回中的 `source` 表明本次走的是 `ai` / `rule` / `local`，`adaptive` 为 `true` 时说明本场已按历史自评调整过。

## 数据与隐私

- 情绪文字只在内存中参与当次解析，**不写入数据库、不落日志**。
- `session_record` 仅保存：场景、时长、自评（1–5）、时间。
- 静息录优先读服务端，本地 `localStorage` 作为离线兜底；「清除全部记录」会同时清空两端。
- 不采集麦克风，不要求登录，无第三方统计脚本。

## 已知取舍

- 音频默认是合成音，质感不如录制素材；若要更好的听感，可用 CC0 素材离线预生成后替换，避免运行时调用付费接口。
- 自适应只做确定性微调（降刺激、延长呼气），不做个性化模型训练。
- 当前为单机演示版：无鉴权、无多用户隔离，部署到公网前请自行补齐。

## 开源协议

[MIT](LICENSE) © 2026 Yunxige (云息阁) contributors

欢迎提 Issue 与 PR。如果你用它做了二次创作，期待在 B 站看到你的作品。
