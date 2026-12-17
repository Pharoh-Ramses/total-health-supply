import json
from pathlib import Path


def traced_files(trace):
    return {(trace.parent / name).resolve() for name in json.loads(trace.read_text())["files"]}


root = Path("apps/wms/.next/server")
media = root / "app/training/media/[file]/route.js.nft.json"
paths = {path for trace in root.rglob("*.nft.json") for path in traced_files(trace)}
videos = {p for p in paths if p.suffix == ".mp4" and p.parent.name.endswith("-training")}
captions = {p.resolve() for p in Path("docs").glob("*-training/*.vtt")}
assert not videos, videos
assert len(captions) == 8 and captions <= traced_files(media), captions - traced_files(media)
print("Training MP4s across all server traces", len(videos))
print("Local WebVTTs in the training route", len(captions))
