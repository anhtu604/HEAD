"""So hai bản chụp hồ sơ thử nâng cấp: python3 so-sanh.py <trước.json> <sau.json>. In chỗ thêm, mất, đổi, gom theo đường dẫn."""
import collections
import json
import re
import sys


def compare(a, b, path, out):
    if isinstance(a, dict) and isinstance(b, dict):
        for key in list(a) + [k for k in b if k not in a]:
            if key not in b:
                out.append((f"{path}/{key}", "mất", a[key], None))
            elif key not in a:
                out.append((f"{path}/{key}", "thêm", None, b[key]))
            else:
                compare(a[key], b[key], f"{path}/{key}", out)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            compare(x, y, f"{path}/{i}", out)
    elif a != b:
        out.append((path, "đổi", a, b))


def main():
    with open(sys.argv[1], encoding="utf-8") as f, open(sys.argv[2], encoding="utf-8") as g:
        found = []
        compare(json.load(f), json.load(g), "", found)
    groups = collections.OrderedDict()
    for path, kind, a, b in found:
        groups.setdefault((kind, re.sub(r"/\d+(?=/|$)", "/#", path)), []).append((a, b))
    print(f"{len(found)} chỗ khác")
    for (kind, path), values in groups.items():
        a, b = (json.dumps(v, ensure_ascii=False)[:160] for v in values[0])
        print(f"  {kind} {path} ({len(values)}): {a} -> {b}")


main()
