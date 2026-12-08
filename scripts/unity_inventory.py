"""Report animation/mechanics metadata from Unity AssetBundles.

Reads clip names, durations, sample rates and animator-state names only.
Never exports textures, sprites or raw animation curves.
"""
import sys, os, json, collections

import UnityPy

MAX_PRINT = 400


def clip_meta(obj):
    """Pull timing facts from an AnimationClip object."""
    try:
        clip = obj.read()
    except Exception as exc:  # noqa: BLE001
        return {"error": f"{type(exc).__name__}: {exc}"}
    name = getattr(clip, "m_Name", None) or getattr(clip, "name", "<unnamed>")
    rate = getattr(clip, "m_SampleRate", None)
    length = getattr(clip, "m_Length", None)
    if length is None:
        stop = getattr(clip, "m_StopTime", None)
        start = getattr(clip, "m_StartTime", 0) or 0
        length = (stop - start) if stop is not None else None
    curves = None
    for attr in ("m_PositionCurves", "m_RotationCurves", "m_ScaleCurves", "m_FloatCurves"):
        v = getattr(clip, attr, None)
        if isinstance(v, list):
            curves = (curves or 0) + len(v)
    return {
        "name": str(name),
        "length": round(length, 4) if isinstance(length, (int, float)) else None,
        "fps": rate,
        "frames": int(round(length * rate)) if isinstance(length, (int, float)) and rate else None,
        "curves": curves,
    }


def main(root):
    type_counts = collections.Counter()
    clips = []
    animators = []
    scripts = collections.Counter()
    scanned = 0
    failed = []

    paths = []
    for dirpath, _dirs, files in os.walk(root):
        for f in files:
            if f.endswith(".bundle") or f.endswith(".unity3d"):
                paths.append(os.path.join(dirpath, f))
    paths.sort()

    for p in paths:
        rel = os.path.relpath(p, root).replace("\\", "/")
        try:
            env = UnityPy.load(p)
        except Exception as exc:  # noqa: BLE001
            failed.append({"bundle": rel, "error": f"{type(exc).__name__}: {exc}"[:200]})
            continue
        scanned += 1
        for obj in env.objects:
            t = obj.type.name
            type_counts[t] += 1
            if t == "AnimationClip":
                meta = clip_meta(obj)
                meta["bundle"] = rel
                clips.append(meta)
            elif t == "AnimatorController":
                try:
                    ac = obj.read()
                    animators.append({"bundle": rel, "name": str(getattr(ac, "m_Name", "<unnamed>"))})
                except Exception:  # noqa: BLE001
                    pass
            elif t == "MonoScript":
                try:
                    ms = obj.read()
                    cls = getattr(ms, "m_ClassName", None)
                    if cls:
                        scripts[str(cls)] += 1
                except Exception:  # noqa: BLE001
                    pass

    out = {
        "bundles_found": len(paths),
        "bundles_scanned": scanned,
        "bundles_failed": failed[:20],
        "object_type_counts": dict(type_counts.most_common(30)),
        "animation_clip_count": len(clips),
        "animator_controller_count": len(animators),
        "monoscript_class_count": len(scripts),
        "clips": sorted(clips, key=lambda c: c["name"].lower())[:MAX_PRINT],
        "animators": animators[:MAX_PRINT],
        "monoscript_classes": [k for k, _ in scripts.most_common(MAX_PRINT)],
    }
    print(json.dumps(out, indent=1)[:120000])


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
