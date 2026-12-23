"""So hai bản chụp hồ sơ thử nâng cấp: python3 so-sanh.py <trước.json> <sau.json> [chỗ được phép khác ...].
In chỗ thêm, mất, đổi. Mỗi chỗ được phép ghi đúng như dòng in ra. Thừa hay thiếu một chỗ đều thoát mã 1."""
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
    print(f"{len(found)} chỗ khác")
    lines = []
    for path, kind, old, new in found:
        a, b = (re.sub(r"\d{4}-\d\d-\d\d", "<ngày>", json.dumps(v, ensure_ascii=False)) for v in (old, new))
        # Giá trị dài (danh sách tệp, bảng cài đặt) chỉ đối chiếu đường dẫn, phần trong ngoặc vuông để người đọc.
        lines.append(f"{kind} {path}" + (f": {a} -> {b}" if len(a) + len(b) <= 240 else ""))
        print(f"  {lines[-1]}" + ("" if len(a) + len(b) <= 240 else f"   [{a[:200]} -> {b[:200]}]"))
    allowed = sys.argv[3:]
    for line in lines:
        if line not in allowed:
            print(f"KHÔNG ĐƯỢC PHÉP: {line}")
    for line in allowed:
        if line not in lines:
            print(f"THIẾU: {line}")
    sys.exit(sorted(lines) != sorted(allowed))


main()
