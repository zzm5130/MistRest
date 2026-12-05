# -*- coding: utf-8 -*-
"""云息阁 · 会话记录（SQLite，演示版）

字段与 PRD 10.1 一致：id / created_at / mode / space / duration_sec / self_rating。
只存氛围与时长，不存情绪文本；前端仍以 localStorage 为主，这里做服务端留档。
"""

import datetime
import json
import os
import sqlite3

DB_PATH = os.getenv("YJ_DB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "yunxige.db"))

_SCHEMA = """
CREATE TABLE IF NOT EXISTS session_record (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at   TEXT    NOT NULL,
    mode         TEXT,
    space        TEXT    NOT NULL,
    duration_sec INTEGER NOT NULL,
    self_rating  INTEGER
);

CREATE TABLE IF NOT EXISTS preset (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at   TEXT    NOT NULL,
    name         TEXT    NOT NULL,
    scene_id     TEXT    NOT NULL,
    mode         TEXT,
    params_json  TEXT    NOT NULL,
    breath_json  TEXT    NOT NULL,
    duration_sec INTEGER NOT NULL,
    last_used_at TEXT
);
"""


def _connect():
    conn = sqlite3.connect(DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    return conn


def init():
    with _connect() as conn:
        conn.executescript(_SCHEMA)


def add_session(mode, space, duration_sec, self_rating=None):
    created_at = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO session_record (created_at, mode, space, duration_sec, self_rating)"
            " VALUES (?, ?, ?, ?, ?)",
            (created_at, mode, space, int(duration_sec), self_rating),
        )
        return {
            "id": cur.lastrowid,
            "created_at": created_at,
            "mode": mode,
            "space": space,
            "duration_sec": int(duration_sec),
            "self_rating": self_rating,
        }


def list_sessions(limit=50):
    """最近的会话记录，新 → 旧。"""
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, created_at, mode, space, duration_sec, self_rating"
            " FROM session_record ORDER BY id DESC LIMIT ?",
            (int(limit),),
        ).fetchall()
    return [dict(r) for r in rows]


def clear_sessions():
    """清空会话记录。"""
    with _connect() as conn:
        conn.execute("DELETE FROM session_record")
    return True


# ── 个人氛围库 ──────────────────────────────────────────

def _preset_row(row):
    item = dict(row)
    try:
        item["params"] = json.loads(item.pop("params_json"))
    except (TypeError, ValueError):
        item["params"] = {}
    try:
        item["breath"] = json.loads(item.pop("breath_json"))
    except (TypeError, ValueError):
        item["breath"] = [4, 2, 6]
    return item


def add_preset(name, scene_id, mode, params, breath, duration_sec):
    created_at = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO preset (created_at, name, scene_id, mode, params_json, breath_json, duration_sec)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (created_at, name, scene_id, mode,
             json.dumps(params, ensure_ascii=False),
             json.dumps(breath), int(duration_sec)),
        )
        pid = cur.lastrowid
    return get_preset(pid)


def get_preset(pid):
    with _connect() as conn:
        row = conn.execute(
            "SELECT id, created_at, name, scene_id, mode, params_json, breath_json,"
            " duration_sec, last_used_at FROM preset WHERE id = ?",
            (int(pid),),
        ).fetchone()
    return _preset_row(row) if row else None


def list_presets(limit=50):
    """我的氛围，按最近使用优先，其次创建时间倒序。"""
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, created_at, name, scene_id, mode, params_json, breath_json,"
            " duration_sec, last_used_at FROM preset"
            " ORDER BY COALESCE(last_used_at, created_at) DESC, id DESC LIMIT ?",
            (int(limit),),
        ).fetchall()
    return [_preset_row(r) for r in rows]


def touch_preset(pid):
    used_at = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    with _connect() as conn:
        cur = conn.execute("UPDATE preset SET last_used_at = ? WHERE id = ?", (used_at, int(pid)))
    return cur.rowcount > 0


def delete_preset(pid):
    with _connect() as conn:
        cur = conn.execute("DELETE FROM preset WHERE id = ?", (int(pid),))
    return cur.rowcount > 0
