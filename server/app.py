# -*- coding: utf-8 -*-
"""云息阁 · Flask 后端（路线 1：云端氛围解析）

启动：
    set LLM_API_KEY=sk-xxx        # 也可用 DEEPSEEK_API_KEY / DASHSCOPE_API_KEY
    python server/app.py

环境变量：
    LLM_BASE_URL  默认 https://api.deepseek.com/v1
    LLM_MODEL     默认 deepseek-flash
    LLM_TIMEOUT   默认 4.5（秒）
    PORT          默认 8000
"""

import logging
import os

from flask import Flask, Response, jsonify, request, send_from_directory

import audio
import store
from atmosphere import API_KEY, BASE_URL, MODEL, parse
from scenes import get_scene, match_name, public_list

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

app = Flask(__name__, static_folder=os.path.join(ROOT, "assets"), static_url_path="/assets")
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024  # 仅接收必要文本，限制请求体
app.json.ensure_ascii = False

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("yunxige.app")

store.init()  # 建表（幂等）


@app.get("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.get("/index.html")
def index_file():
    return send_from_directory(ROOT, "index.html")


@app.get("/MistRest.png")
def logo():
    return send_from_directory(ROOT, "MistRest.png")


@app.post("/api/atmosphere/parse")
def api_parse():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "invalid_json"}), 400

    result = parse(payload)
    log.info("parse mode=%s mood=%s source=%s scene=%s",
             payload.get("mode"), payload.get("emotion_icon"),
             result["source"], result["scene"])
    return jsonify(result)


@app.get("/api/scenes")
def api_scenes():
    """场景库列表（前端可据此热更新，无需改打包资源）。"""
    resp = jsonify(public_list())
    resp.headers["Cache-Control"] = "public, max-age=3600"
    return resp


@app.post("/api/audio/generate")
def api_audio():
    """按场景合成一段可循环的环境音（WAV 流）。"""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "invalid_json"}), 400

    scene_id = match_name(payload.get("scene"))
    if not scene_id:
        return jsonify({"error": "invalid_scene"}), 400
    if not audio.AVAILABLE:
        return jsonify({"error": "audio_unavailable"}), 503

    elements = payload.get("sound_elements")
    if not isinstance(elements, list):
        elements = []

    try:
        data = audio.generate(scene_id, elements, payload.get("duration"))
    except Exception:
        log.exception("audio generate failed scene=%s", scene_id)
        return jsonify({"error": "audio_failed"}), 500

    resp = Response(data, mimetype="audio/wav")
    resp.headers["Cache-Control"] = "private, max-age=300"
    resp.headers["X-YJ-Source"] = "synth"
    resp.headers["X-YJ-Scene"] = scene_id
    return resp


@app.get("/api/recordings")
def api_recordings_list():
    """最近的会话记录，按 id 倒序（新 → 旧）。"""
    try:
        limit = int(request.args.get("limit", "50"))
    except (TypeError, ValueError):
        return jsonify({"error": "invalid_limit"}), 400
    if not 1 <= limit <= 200:
        return jsonify({"error": "invalid_limit"}), 400

    resp = jsonify(store.list_sessions(limit))
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/recordings")
def api_recordings_clear():
    """清空全部会话记录。"""
    store.clear_sessions()
    return jsonify({"ok": True})


@app.post("/api/recordings")
@app.post("/api/session/record")
def api_record():
    """落一条会话记录（仅氛围/时长/自评，不含情绪文本）。

    两个路径同一语义：/api/recordings 为资源化命名，/api/session/record 保留 PRD 8.3 约定。
    """
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "invalid_json"}), 400

    raw_duration = payload.get("duration_sec", payload.get("duration"))
    try:
        duration = int(raw_duration)
    except (TypeError, ValueError):
        return jsonify({"error": "invalid_duration"}), 400
    if not 1 <= duration <= 86400:
        return jsonify({"error": "invalid_duration"}), 400

    raw_rating = payload.get("self_rating")
    if raw_rating in (None, ""):
        rating = None
    else:
        try:
            rating = int(raw_rating)
        except (TypeError, ValueError):
            return jsonify({"error": "invalid_rating"}), 400
        if not 1 <= rating <= 5:
            return jsonify({"error": "invalid_rating"}), 400

    space = str(payload.get("space") or "").strip()[:40]
    if not space:
        return jsonify({"error": "invalid_space"}), 400
    scene_id = match_name(space)
    if scene_id:
        space = get_scene(scene_id)["name"]

    mode = str(payload.get("mode") or "").strip()[:20] or None

    record = store.add_session(mode, space, duration, rating)
    log.info("session record id=%s scene=%s duration=%d rating=%s",
             record["id"], scene_id or "-", duration, rating)
    return jsonify(record), 201


@app.get("/api/presets")
def api_presets_list():
    """我的氛围：用户存下的场景 + 参数 + 呼吸节奏。"""
    try:
        limit = int(request.args.get("limit", "50"))
    except (TypeError, ValueError):
        return jsonify({"error": "invalid_limit"}), 400
    if not 1 <= limit <= 200:
        return jsonify({"error": "invalid_limit"}), 400

    resp = jsonify(store.list_presets(limit))
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/presets")
def api_preset_create():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "invalid_json"}), 400

    name = str(payload.get("name") or "").strip()[:24]
    if not name:
        return jsonify({"error": "invalid_name"}), 400

    scene_id = match_name(payload.get("scene") or payload.get("scene_id"))
    if not scene_id:
        return jsonify({"error": "invalid_scene"}), 400

    mode = payload.get("mode")
    mode = mode if mode in ("quick", "noon", "sleep", "custom") else None

    try:
        duration = int(payload.get("duration_sec", payload.get("duration")))
    except (TypeError, ValueError):
        return jsonify({"error": "invalid_duration"}), 400
    if not 60 <= duration <= 7200:
        return jsonify({"error": "invalid_duration"}), 400

    raw_params = payload.get("params")
    if not isinstance(raw_params, dict):
        return jsonify({"error": "invalid_params"}), 400
    ranges = {
        "volume": (0.0, 1.0), "ambience": (0.0, 1.0), "detail": (0.0, 1.0),
        "flow": (0.0, 1.0), "stim": (0.05, 1.0), "warmth": (-1.0, 1.0),
    }
    params = {}
    for key, (lo, hi) in ranges.items():
        try:
            val = float(raw_params.get(key, 0))
        except (TypeError, ValueError):
            return jsonify({"error": "invalid_params"}), 400
        params[key] = round(min(hi, max(lo, val)), 3)

    raw_breath = payload.get("breath")
    if not isinstance(raw_breath, list) or len(raw_breath) != 3:
        return jsonify({"error": "invalid_breath"}), 400
    breath = []
    for item in raw_breath:
        try:
            val = int(item)
        except (TypeError, ValueError):
            return jsonify({"error": "invalid_breath"}), 400
        breath.append(min(20, max(1, val)))

    preset = store.add_preset(name, scene_id, mode, params, breath, duration)
    log.info("preset create id=%s scene=%s duration=%d", preset["id"], scene_id, duration)
    return jsonify(preset), 201


@app.post("/api/presets/<int:pid>/use")
def api_preset_use(pid):
    if not store.touch_preset(pid):
        return jsonify({"error": "not_found"}), 404
    return jsonify({"ok": True})


@app.delete("/api/presets/<int:pid>")
def api_preset_delete(pid):
    if not store.delete_preset(pid):
        return jsonify({"error": "not_found"}), 404
    log.info("preset delete id=%s", pid)
    return jsonify({"ok": True})


@app.errorhandler(413)
def too_large(_err):
    return jsonify({"error": "payload_too_large"}), 413


if __name__ == "__main__":
    if API_KEY:
        log.info("LLM 已启用：%s · %s", BASE_URL, MODEL)
    else:
        log.warning("未配置 LLM_API_KEY，当前为服务端规则兜底（source=rule）")
    if not audio.AVAILABLE:
        log.warning("未安装 numpy/scipy，环境音接口返回 503，前端 Web Audio 兜底")
    app.run(
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        debug=os.getenv("FLASK_DEBUG") == "1",
    )
