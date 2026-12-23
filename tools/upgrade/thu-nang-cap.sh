#!/usr/bin/env bash
# Thử nâng cấp 2.0.3 lên bản hiện tại rồi quay về 2.0.3 trên cùng một thư mục dữ liệu giả. Chỉ dùng dữ liệu giả.
#   bash tools/upgrade/thu-nang-cap.sh <thư mục trống> [--fixture]
# Cần: git có commit 2bd15d6, .NET SDK 10, Python 3, và đã chạy oracle/make-synth-linkage.cjs, make-synth-tt05.cjs, tt05-indicators.cjs.
# --fixture: ghi lại hồ sơ mẫu tests/Head.App.Tests/Fixtures/head-2.0.3 từ hồ sơ vừa tạo.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
[ -z "$(ls -A "$out")" ] || { echo "Thư mục $out phải trống."; exit 1; }
old="$out/ma-2.0.3"
tests=tests/Head.App.Tests

git -C "$root" worktree add --detach "$old" 2bd15d6 >/dev/null
trap 'git -C "$root" worktree remove --force "$old"' EXIT
cp "$root/$tests/UpgradeProfile.cs" "$root/$tests/UpgradeManual.cs" "$old/$tests/"
for tree in "$old" "$root"; do
  (cd "$tree" && dotnet build $tests -c Debug -v q -nologo -p:SkipWebBuild=true)
done

# step <mã nguồn> <bước> <thư mục dữ liệu> <bản chụp>
step() {
  (cd "$1" && HEAD_UPGRADE_STEP=$2 HEAD_UPGRADE_DIR="$out/$3" HEAD_UPGRADE_OUT="$out/$4.json" \
    HEAD_UPGRADE_SOURCES="$root/oracle/out/linkage" HEAD_UPGRADE_VERSION=$([ "$1" = "$old" ] && echo 2.0.3 || echo 2.1.0-test) \
    dotnet "$tests/bin/Debug/net10.0/Head.App.Tests.dll" -class Head.App.Tests.UpgradeManual > "$out/$4.log" 2>&1) \
    && echo "đạt: $4" || { echo "LỖI: $4"; cat "$out/$4.log"; exit 1; }
}
compare() { echo; echo "== $1"; python3 "$root/tools/upgrade/so-sanh.py" "$out/$2.json" "$out/$3.json"; }

mkdir "$out/goc"
step "$old" create goc 1-tao-bang-203
if [ "${2:-}" = --fixture ]; then
  dest="$root/$tests/Fixtures/head-2.0.3"
  mkdir -p "$dest"
  cp "$out/goc/head.db" "$out/goc/keystore.json" "$dest/"
  python3 -c "
import gzip, json, sys
text = json.dumps(json.load(open(sys.argv[1], encoding='utf-8')), ensure_ascii=False, separators=(',', ':'))
open(sys.argv[2], 'wb').write(gzip.compress(text.encode(), 9, mtime=0))" "$out/1-tao-bang-203.json" "$dest/snapshot.json.gz"
fi
cp -r "$out/goc" "$out/ban-sao"
step "$root" open ban-sao 2-mo-bang-ban-moi
step "$root" tt05 ban-sao 3-them-tt05
step "$root" open ban-sao 4-mo-lai-bang-ban-moi
step "$old" open ban-sao 5-quay-ve-203
step "$root" open ban-sao 6-len-lai-ban-moi
step "$old" estimate ban-sao 7-sua-uoc-tinh-bang-203
step "$root" open ban-sao 8-len-lai-sau-khi-sua

# Tệp HMED do bản mới lưu có thêm ngày điều trị lao (G07e). Nạp lại đúng hai tệp cũ nên 2.0.3 phải ra đúng số cũ.
cp -r "$out/goc" "$out/ban-sao-hmed"
step "$root" hmed ban-sao-hmed 9-nap-lai-hmed-bang-ban-moi
step "$old" open ban-sao-hmed 10-mo-hmed-moi-bang-203

compare "2.0.3 so với bản mới mở lần đầu" 1-tao-bang-203 2-mo-bang-ban-moi
compare "Bản mới: trước và sau khi đóng, mở lại" 3-them-tt05 4-mo-lai-bang-ban-moi
compare "2.0.3 lúc đầu so với 2.0.3 mở hồ sơ đã qua bản mới" 1-tao-bang-203 5-quay-ve-203
compare "Bản mới: trước và sau khi 2.0.3 chỉ mở xem" 4-mo-lai-bang-ban-moi 6-len-lai-ban-moi
compare "Bản mới: trước và sau khi 2.0.3 sửa một số ước tính" 6-len-lai-ban-moi 8-len-lai-sau-khi-sua
compare "2.0.3 lúc đầu so với 2.0.3 mở tệp HMED do bản mới lưu" 1-tao-bang-203 10-mo-hmed-moi-bang-203
