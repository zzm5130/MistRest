# -*- coding: utf-8 -*-
"""云息阁 · 场景库（后端约束与兜底解析的唯一事实来源）"""

SCENES = [
    {
        "id": "rain", "name": "雨夜林间", "en": "RAIN IN THE WOODS",
        "elements": ["细雨", "松风", "远处夜鸟"], "tone": "冷蓝",
        "breath": [4, 2, 6], "stim": 0.22, "warmth": -0.25,
        "aliases": ["雨", "下雨", "雨夜", "夜雨", "林间", "潮气", "湿润"],
    },
    {
        "id": "stream", "name": "山涧溪流", "en": "MOUNTAIN STREAM",
        "elements": ["溪水潺潺", "山石", "林鸟"], "tone": "青绿",
        "breath": [4, 2, 6], "stim": 0.34, "warmth": -0.1,
        "aliases": ["溪", "泉水", "山涧", "流水", "树林", "山谷"],
    },
    {
        "id": "sea", "name": "晚风海边", "en": "EVENING TIDE",
        "elements": ["潮声", "晚风", "月色"], "tone": "暖蓝",
        "breath": [4, 2, 6], "stim": 0.28, "warmth": 0.05,
        "aliases": ["海", "海浪", "沙滩", "潮", "月亮", "海边"],
    },
    {
        "id": "zen", "name": "禅房", "en": "SILENT ROOM",
        "elements": ["静音", "轻磬", "香雾"], "tone": "米白",
        "breath": [4, 2, 6], "stim": 0.14, "warmth": 0.12,
        "aliases": ["禅", "静坐", "打坐", "茶", "香", "寺庙", "冥想"],
    },
    {
        "id": "star", "name": "星空旷野", "en": "STARRY FIELD",
        "elements": ["虫鸣", "夜风", "微光"], "tone": "深紫",
        "breath": [4, 2, 6], "stim": 0.26, "warmth": -0.1,
        "aliases": ["星", "星空", "宇宙", "旷野", "夜空", "银河"],
    },
    {
        "id": "hearth", "name": "暖炉小屋", "en": "HEARTH",
        "elements": ["柴火噼啪", "雪落", "木头香"], "tone": "暖橙",
        "breath": [4, 2, 6], "stim": 0.3, "warmth": 0.35,
        "aliases": ["火", "炉火", "壁炉", "暖", "冬", "雪", "家"],
    },
    {
        "id": "library", "name": "图书馆白噪", "en": "QUIET LIBRARY",
        "elements": ["均匀低白噪", "翻页", "暖光"], "tone": "暖黄",
        "breath": [4, 2, 6], "stim": 0.18, "warmth": 0.2,
        "aliases": ["图书馆", "书", "白噪", "学习", "工作", "加班", "看资料"],
    },
]

_BY_ID = {s["id"]: s for s in SCENES}

# 顺序即优先级：先命中更具体的意象（雨/溪/海/禅/星/火/书）
_KEYWORDS = [
    (("雨", "下雨", "淅", "湿", "闷雷"), "rain"),
    (("溪", "泉", "涧", "流水", "瀑布"), "stream"),
    (("海", "浪", "沙滩", "潮", "月"), "sea"),
    (("禅", "打坐", "冥想", "香", "茶", "庙", "寺"), "zen"),
    (("星", "银河", "宇宙", "旷野", "夜空"), "star"),
    (("火", "炉", "暖", "雪", "冬", "家"), "hearth"),
    (("图书馆", "书", "白噪", "学习", "工作", "加班", "考"), "library"),
]


def get_scene(scene_id):
    return _BY_ID.get(scene_id) or SCENES[0]


def match_text(text):
    """按关键词把一句话映射到场景 id；无法判断时返回 None。"""
    if not text:
        return None
    for words, scene_id in _KEYWORDS:
        for w in words:
            if w in text:
                return scene_id
    return None


def match_name(value):
    """把 LLM 可能返回的中文场景名/别名归一到 id。"""
    if not value:
        return None
    v = str(value).strip()
    if v in _BY_ID:
        return v
    for s in SCENES:
        if v == s["name"] or v in s["aliases"] or s["name"] in v:
            return s["id"]
    return match_text(v)


def public_list():
    return [
        {
            "id": s["id"], "name": s["name"], "en": s["en"],
            "elements": s["elements"], "tone": s["tone"],
            "breath": s["breath"], "stim": s["stim"],
        }
        for s in SCENES
    ]
