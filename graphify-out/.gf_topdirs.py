import json
from collections import Counter
from pathlib import Path

r = json.loads(Path("graphify-out/.graphify_detect.json").read_text(encoding="utf-8"))
root = r.get("scan_root", "")
c = Counter()
for cat, fl in r.get("files", {}).items():
    for f in fl:
        f2 = f.replace(chr(92), "/")
        rel = f2[len(root):].lstrip("/") if root and f2.startswith(root) else f2
        parts = rel.split("/")
        c[parts[0] if len(parts) > 1 else "(root)"] += 1
for name, n in c.most_common():
    print(n, name)
