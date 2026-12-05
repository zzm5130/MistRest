# -*- coding: utf-8 -*-
"""云息阁 · 环境音生成（服务端程序化合成）

没有音频大模型额度时，用 NumPy/SciPy 合成一段可无缝循环的氛围底噪：
噪声成形（低通/带通）+ 缓慢起伏，按场景与 sound_elements 组合。

只生成「连续底噪」；鸟鸣、虫鸣、柴火、轻磬等偶发细节仍由前端 Web Audio
定时触发，避免两边重复。返回 16-bit 单声道 WAV 字节流。
"""

import io
import logging
import math
import random
import wave
from collections import OrderedDict

log = logging.getLogger("yunxige.audio")

try:
    import numpy as np
    from scipy.signal import butter, sosfilt

    AVAILABLE = True
except ImportError:  # 缺依赖时由前端 Web Audio 兜底
    AVAILABLE = False


SR = 22050
DEFAULT_SECONDS = 20
MIN_SECONDS = 10
MAX_SECONDS = 30
CROSSFADE = 0.6          # 循环接缝交叉淡化（秒）
CACHE_LIMIT = 12

# 连续层配方：kind=low(低通，粉噪) / band(带通，白噪)
# gain 为相对增益，最终整体做峰值归一
RECIPES = {
    "rain": [
        {"kind": "low", "freq": 420, "q": 0.7, "gain": 0.55},
        {"kind": "band", "freq": 2300, "q": 0.6, "gain": 0.35},
        {"kind": "low", "freq": 620, "q": 0.5, "gain": 0.2, "swell": 0.1, "rate": 0.08},
    ],
    "stream": [
        {"kind": "band", "freq": 1150, "q": 1.4, "gain": 0.5},
        {"kind": "band", "freq": 2700, "q": 0.9, "gain": 0.22},
        {"kind": "low", "freq": 500, "q": 0.6, "gain": 0.25, "swell": 0.06, "rate": 0.11},
    ],
    "sea": [
        {"kind": "low", "freq": 760, "q": 0.6, "gain": 0.55, "swell": 0.45, "rate": 0.068},
        {"kind": "low", "freq": 280, "q": 0.7, "gain": 0.35, "swell": 0.3, "rate": 0.045},
    ],
    "zen": [
        {"kind": "low", "freq": 300, "q": 0.5, "gain": 0.2},
        {"kind": "band", "freq": 4800, "q": 0.7, "gain": 0.015},
    ],
    "star": [
        {"kind": "low", "freq": 520, "q": 0.4, "gain": 0.3, "swell": 0.2, "rate": 0.06},
        {"kind": "band", "freq": 6000, "q": 0.7, "gain": 0.02},
    ],
    "hearth": [
        {"kind": "low", "freq": 260, "q": 0.6, "gain": 0.38, "swell": 0.25, "rate": 0.21},
        {"kind": "low", "freq": 720, "q": 0.5, "gain": 0.16},
    ],
    "library": [
        {"kind": "low", "freq": 1500, "q": 0.4, "gain": 0.32},
        {"kind": "band", "freq": 3000, "q": 0.5, "gain": 0.06},
    ],
}

# sound_elements 中出现的词 → 追加的连续层（偶发类词不在此列）
ELEMENT_LAYERS = [
    (("雨", "细雨", "淅"), {"kind": "band", "freq": 2400, "q": 0.6, "gain": 0.16}),
    (("风", "松风", "晚风", "夜风"), {"kind": "low", "freq": 480, "q": 0.6, "gain": 0.12, "swell": 0.08, "rate": 0.07}),
    (("雪", "落雪"), {"kind": "band", "freq": 5200, "q": 0.5, "gain": 0.04}),
    (("溪", "泉", "涧", "流水", "水"), {"kind": "band", "freq": 1150, "q": 1.2, "gain": 0.14}),
    (("潮", "浪", "海"), {"kind": "low", "freq": 760, "q": 0.6, "gain": 0.12, "swell": 0.12, "rate": 0.07}),
    (("白噪", "低白噪"), {"kind": "low", "freq": 1500, "q": 0.4, "gain": 0.1}),
]

_CACHE = OrderedDict()


def _bands(freq, q):
    f0 = float(max(20.0, min(SR / 2 - 200, freq)))
    bw = f0 / max(0.3, q)
    lo = max(20.0, f0 - bw / 2)
    hi = min(SR / 2 - 100, f0 + bw / 2)
    if hi <= lo + 20:
        return None
    return lo, hi


def _filter(noise, kind, freq, q):
    if kind == "band":
        bands = _bands(freq, q)
        if not bands:
            return noise
        sos = butter(2, list(bands), btype="bandpass", fs=SR, output="sos")
    else:
        sos = butter(2, min(SR / 2 - 200, freq), btype="lowpass", fs=SR, output="sos")
    return sosfilt(sos, noise)


def _pink(n, rng):
    """频域 1/√f 整形的粉红噪声，比白噪更接近自然底噪。"""
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    f = np.arange(spec.size, dtype=float)
    f[0] = 1.0
    spec /= np.sqrt(f)
    out = np.fft.irfft(spec, n)
    peak = float(np.max(np.abs(out))) or 1.0
    return out / peak


def _layers_for(scene_id, elements):
    layers = [dict(x) for x in RECIPES.get(scene_id, RECIPES["sea"])]
    seen = {(l["kind"], round(float(l["freq"]) / 100)) for l in layers}

    for word, layer in ELEMENT_LAYERS:
        if len(layers) >= 6:
            break
        if not any(w in e for e in elements for w in word):
            continue
        key = (layer["kind"], round(float(layer["freq"]) / 100))
        if key in seen:
            continue
        seen.add(key)
        layers.append(dict(layer))
    return layers


def _render(scene_id, elements, seconds):
    n = int(SR * seconds)
    fade = int(SR * CROSSFADE)
    total = n + fade
    t = np.arange(total, dtype=float) / SR
    rng = np.random.default_rng()

    white = rng.standard_normal(total)
    pink = _pink(total, rng)

    mix = np.zeros(total, dtype=float)
    for l in _layers_for(scene_id, elements):
        base = pink if l["kind"] == "low" else white
        sig = _filter(base, l["kind"], float(l["freq"]), float(l.get("q", 0.7)))

        # 层内 RMS 归一，避免不同频段能量差异过大
        rms = float(np.sqrt(np.mean(sig ** 2))) or 1.0
        sig = sig / rms

        swell = float(l.get("swell", 0))
        if swell > 0:
            rate = float(l.get("rate", 0.08))
            phase = random.random() * math.tau
            mod = 1.0 + swell * np.sin(math.tau * rate * t + phase)
            sig = sig * mod / (1.0 + swell)

        mix += sig * float(l.get("gain", 0.2))

    # 接缝交叉淡化：尾部叠回开头，循环处听不出断点
    out = mix[:n].copy()
    tail = mix[n:n + fade]
    w = np.linspace(0.0, math.pi / 2, fade)
    out[:fade] = out[:fade] * np.sin(w) + tail * np.cos(w)

    peak = float(np.max(np.abs(out))) or 1.0
    return out / peak * 0.6


def _wav_bytes(samples):
    pcm = np.clip(samples, -1.0, 1.0)
    pcm = (pcm * 32767).astype("<i2")
    bio = io.BytesIO()
    with wave.open(bio, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return bio.getvalue()


def generate(scene_id, sound_elements=None, duration=None):
    """返回 WAV 字节流；scene_id 需已归一，duration 单位秒。"""
    if not AVAILABLE:
        raise RuntimeError("numpy/scipy 未安装")

    try:
        seconds = int(duration or DEFAULT_SECONDS)
    except (TypeError, ValueError):
        seconds = DEFAULT_SECONDS
    seconds = max(MIN_SECONDS, min(MAX_SECONDS, seconds))

    elements = [str(e)[:20] for e in (sound_elements or []) if e][:3]
    key = (scene_id, tuple(elements), seconds)

    cached = _CACHE.get(key)
    if cached is not None:
        _CACHE.move_to_end(key)
        return cached

    data = _wav_bytes(_render(scene_id, elements, seconds))
    _CACHE[key] = data
    if len(_CACHE) > CACHE_LIMIT:
        _CACHE.popitem(last=False)

    log.info("audio synth scene=%s elements=%d seconds=%d bytes=%d",
             scene_id, len(elements), seconds, len(data))
    return data
