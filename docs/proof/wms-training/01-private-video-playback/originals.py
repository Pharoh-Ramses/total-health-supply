from hashlib import sha256
import json
from pathlib import Path
from subprocess import check_output

base = "de973a15bc9f2a6391dd4be3ca843b11e15dcb72"
manifest = json.loads(Path("packages/backend/training-videos.json").read_text())
files = check_output(["git", "ls-tree", "-r", "--name-only", base, "docs"], text=True)
for name in files.splitlines():
    if not Path(name).match("docs/*-training/*.mp4"):
        continue
    source = check_output(["git", "show", f"{base}:{name}"])
    assert sha256(source).hexdigest() == manifest.pop(Path(name).stem), name
    print(name, len(source), "bytes match")
assert not manifest, manifest
