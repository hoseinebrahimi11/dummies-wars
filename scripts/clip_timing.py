"""Extract animation timing metadata from Unity AssetBundles.

For each AnimationClip, reads the serialized type tree and locates the stop
time / sample rate so the clip's real duration and frame count are reported.
Also lists TextAsset names (candidate game-data files) without dumping content.

Outputs JSON to stdout. No textures, sprites or animation curves are exported.
"""
import sys, os, json

import UnityPy

TARGETS = ("stoptime", "length", "samplerate", "framerate")


def walk_numbers(node, path="", depth=0, acc=None):
    """Recursively collect numeric fields whose key matches TARGETS."""
    if acc is None:
        acc = []
    if depth > 8:
        return acc
    if isinstance(node, dict):
        for k, v in node.items():
            key = str(k)
            low = key.lower()
            p = f"{path}.{key}" if path else key
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                if any(t in low for t in TARGETS):
                    acc.append((p, v))
            elif isinstance(v, (dict, list)):
                walk_numbers(v, p, depth + 1, acc)
    elif isinstance(node, list):
        for i, v in enumerate(node[:40]):
            walk_numbers(v, f"{path}[{i}]", depth + 1, acc)
    return acc


def clip_timing(obj):
    name = "<unnamed>"
    fps = None
    stop = None
    fields = {}
    try:
        tt = obj.read_typetree()
    except Exception as exc:  # noqa: BLE001
        return {"error": f"{type(exc).__name__}: {exc}"[:160]}
    if isinstance(tt, dict):
        name = str(tt.get("m_Name") or tt.get("name") or "<unnamed>")
    for p, v in walk_numbers(tt):
        fields[p] = v
    for p, v in fields.items():
        if "samplerate" in p.lower() and fps is None:
            fps = v
    # prefer an explicit stop time; fall back to any field literally named length
    ranked = sorted(
        fields.items(),
        key=lambda kv: (0 if "stoptime" in kv[0].lower() else 1, len(kv[0])),
    )
    for p, v in ranked:
        if isinstance(v, (int, float)) and v > 0:
            stop = v
            break
    frames = int(round(stop * fps)) if stop and fps else None
    return {
        "name": name,
        "fps": fps,
        "duration_s": round(stop, 4) if stop else None,
        "frames": frames,
        "fields": {k: v for k, v in list(fields.items())[:6]},
    }


def main(root):
    clips = []
    text_assets = []
    bundle_paths = []
    for dirpath, _d, files in os.walk(root):
        for f in files:
            if f.endswith(".bundle"):
                bundle_paths.append(os.path.join(dirpath, f))
    bundle_paths.sort()

    for p in bundle_paths:
        rel = os.path.relpath(p, root).replace("\\", "/")
        try:
            env = UnityPy.load(p)
        except Exception:  # noqa: BLE001
            continue
        for obj in env.objects:
            t = obj.type.name
            if t == "AnimationClip":
                rec = clip_timing(obj)
                rec["bundle"] = rel
                clips.append(rec)
            elif t == "TextAsset":
                try:
                    ta = obj.read()
                    text_assets.append({
                        "bundle": rel,
                        "name": str(getattr(ta, "m_Name", "<unnamed>")),
                        "script_bytes": len(getattr(ta, "m_Script", b"") or b""),
                    })
                except Exception:  # noqa: BLE001
                    pass

    timed = [c for c in clips if c.get("duration_s")]
    print(json.dumps({
        "clip_total": len(clips),
        "clip_with_duration": len(timed),
        "text_asset_total": len(text_assets),
        "clips": clips,
        "text_assets": text_assets,
    }, indent=1))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
