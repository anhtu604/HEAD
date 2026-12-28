#!/usr/bin/env bash
# Thử nâng cấp 2.0.3 lên bản hiện tại rồi quay về 2.0.3 trên cùng một thư mục dữ liệu giả. Chỉ dùng dữ liệu giả.
#   bash tools/upgrade/thu-nang-cap.sh <thư mục trống> [--fixture]
# Cần: git có commit 2bd15d6, .NET SDK 10, Python 3, và đã chạy oracle/make-synth-linkage.cjs, make-synth-tt05.cjs, tt05-indicators.cjs.
# --fixture: ghi lại hai hồ sơ mẫu tests/Head.App.Tests/Fixtures/head-2.0.3 và head-2.0.3-mot-so từ hồ sơ vừa tạo.
# Mỗi cặp bước chỉ được khác đúng các chỗ ghi đích danh ở cuối tệp này, khác nữa thì lệnh thoát mã 1.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
[ -z "$(ls -A "$out")" ] || { echo "Thư mục $out phải trống."; exit 1; }
old="$out/ma-2.0.3"
tests=tests/Head.App.Tests
option=${2:-}

git -C "$root" worktree add --detach "$old" 2bd15d6 >/dev/null
trap 'git -C "$root" worktree remove --force "$old"' EXIT
cp "$root/$tests/UpgradeProfile.cs" "$root/$tests/UpgradeManual.cs" "$old/$tests/"
for tree in "$old" "$root"; do
  (cd "$tree" && dotnet build $tests -c Debug -v q -nologo -p:SkipWebBuild=true)
done

# step <mã nguồn> <bước> <thư mục dữ liệu> <bản chụp>
step() {
  (cd "$1" && HEAD_UPGRADE_STEP=$2 HEAD_UPGRADE_DIR="$out/$3" HEAD_UPGRADE_OUT="$out/$4.json" \
    HEAD_UPGRADE_SOURCES="$root/oracle/out/linkage" HEAD_UPGRADE_PASSWORD="${password:-}" HEAD_UPGRADE_VERSION=$([ "$1" = "$old" ] && echo 2.0.3 || echo 2.1.0-test) \
    dotnet "$tests/bin/Debug/net10.0/Head.App.Tests.dll" -class Head.App.Tests.UpgradeManual > "$out/$4.log" 2>&1) \
    && echo "đạt: $4" || { echo "LỖI: $4"; cat "$out/$4.log"; exit 1; }
}
# compare <tên> <trước> <sau> [chỗ được phép khác ...]
compare() { local a=$2 b=$3; echo; echo "== $1"; shift 3; python3 "$root/tools/upgrade/so-sanh.py" "$out/$a.json" "$out/$b.json" "$@" && echo "  đúng danh sách" || failed=1; }

# fixture <thư mục dữ liệu> <bản chụp> <hồ sơ mẫu>
fixture() {
  [ "$option" = --fixture ] || return 0
  local dest="$root/$tests/Fixtures/$3"
  mkdir -p "$dest"
  cp "$out/$1/head.db" "$out/$1/keystore.json" "$dest/"
  python3 -c "
import gzip, json, sys
text = json.dumps(json.load(open(sys.argv[1], encoding='utf-8')), ensure_ascii=False, separators=(',', ':'))
open(sys.argv[2], 'wb').write(gzip.compress(text.encode(), 9, mtime=0))" "$out/$2.json" "$dest/snapshot.json.gz"
}

mkdir "$out/goc" "$out/goc-mot-so"
step "$old" create goc 1-tao-bang-203
fixture goc 1-tao-bang-203 head-2.0.3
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

# Giữ lại số 61.000 trong hai số ước tính khác nhau của TP. Hồ Chí Minh.
cp -r "$out/goc" "$out/ban-sao-giu"
step "$root" keep ban-sao-giu 11-giu-mot-so

# Hồ sơ thông thường: mỗi tỉnh một số ước tính.
step "$old" create-one goc-mot-so 12-tao-ho-so-thuong-bang-203
fixture goc-mot-so 12-tao-ho-so-thuong-bang-203 head-2.0.3-mot-so
step "$root" open goc-mot-so 13-mo-ho-so-thuong-bang-ban-moi

# Giữ lại bản cũ (QĐ-T93): bản mới mở lần đầu, nhập thêm, đổi mật khẩu; 2.0.3 mở bản lưu bằng mật khẩu mới, không mở được bằng mật khẩu cũ.
cp -r "$out/goc" "$out/ban-sao-luu"
password=mat-khau-da-doi-2
step "$root" archive ban-sao-luu 14-giu-lai-ban-cu
cp -r "$out"/ban-sao-luu/backup/ban-cu/*/du-lieu "$out/ban-luu-203"
cp -r "$out/ban-luu-203" "$out/ban-luu-tu-choi"
step "$old" open ban-luu-203 15-mo-ban-luu-bang-203
step "$old" refuse ban-luu-tu-choi 16-mat-khau-cu-khong-mo-duoc-ban-luu
step "$old" refuse ban-sao-luu 17-mat-khau-cu-khong-mo-duoc-du-lieu
password=

# Mọi chỗ được phép khác, ghi đích danh. Ba trường mới của thẻ 95-95-95 là phần bản mới thêm, không đổi trường nào của 2.0.3.
# Bốn trường UX06 (ca mới theo nhóm, số cần thêm, đã xét nghiệm, đọc được) cũng chỉ là phần thêm vào.
failed=0
c=analysis.run/epi/cascade
tw=("thêm /TW/$c/estimateYear: null -> null" "thêm /TW/$c/estimateSource: null -> \"\"" "thêm /TW/$c/estimateConflict: null -> null"
  "thêm /TW/$c/lacking: null -> [236529, 308, 491]" "thêm /TW/$c/tested: null -> 163" "thêm /TW/$c/interpretable: null -> 141" "thêm /TW/analysis.run/epi/movement")
them=("thêm /TINH/$c/tested: null -> 28" "thêm /TINH/$c/interpretable: null -> 27" "thêm /TINH/analysis.run/epi/movement")
tinh=("${them[@]}" "thêm /TINH/$c/lacking: null -> [57805, 44, 73]"
  "thêm /TINH/$c/estimateYear: null -> null" "thêm /TINH/$c/estimateSource: null -> \"\"" "thêm /TINH/$c/estimateConflict: null -> null")
compare "2.0.3 so với bản mới mở lần đầu: hai số ước tính khác nhau" 1-tao-bang-203 2-mo-bang-ban-moi "${tw[@]}" "${them[@]}" "thêm /TINH/$c/lacking: null -> [null, 44, 73]" \
  "đổi /TINH/$c/estimate: 61000 -> null" "đổi /TINH/$c/rates/0: 0.002377049180327869 -> null" \
  "thêm /TINH/$c/estimateYear: null -> null" "thêm /TINH/$c/estimateSource: null -> null" \
  "thêm /TINH/$c/estimateConflict: null -> \"Số người nhiễm ước tính chưa ghi năm có hai số khác nhau (60.500 và 61.000), cần giữ lại một số.\""
compare "2.0.3 so với bản mới sau khi giữ lại 61.000" 1-tao-bang-203 11-giu-mot-so "${tw[@]}" "${tinh[@]}" \
  "đổi /settings/plhiv.estimates/Thành phố Hồ Chí Minh: 60500 -> 61000"
compare "Hồ sơ thông thường: 2.0.3 so với bản mới" 12-tao-ho-so-thuong-bang-203 13-mo-ho-so-thuong-bang-ban-moi "${tw[@]}" "${tinh[@]}"
compare "2.0.3 lúc đầu so với 2.0.3 mở bản lưu" 1-tao-bang-203 15-mo-ban-luu-bang-203
compare "Bản mới: trước và sau khi đóng, mở lại" 3-them-tt05 4-mo-lai-bang-ban-moi
compare "2.0.3 lúc đầu so với 2.0.3 mở hồ sơ đã qua bản mới" 1-tao-bang-203 5-quay-ve-203 \
  "đổi /data/datasets" "đổi /sourceRows" \
  'thêm /settings/plhiv.estimatesByYear: null -> {"Hồ Chí Minh|2025": {"value": 64000, "source": "", "date": "<ngày>"}, "Hồ Chí Minh|2026": {"value": 65000, "source": "Quyết định giả", "date": "<ngày>"}}' \
  'thêm /settings/tt05.targets: null -> [{"province": "79", "year": 2025, "row": 11, "value": 300, "date": "<ngày>"}, {"province": "79", "year": 2026, "row": 1, "value": 4321, "date": "<ngày>"}]' \
  'thêm /settings/tt05.estimates: null -> [{"province": "79", "year": 2026, "group": "TG", "value": 50, "date": "<ngày>", "source": "Khảo sát giả"}]'
compare "Bản mới: trước và sau khi 2.0.3 chỉ mở xem" 4-mo-lai-bang-ban-moi 6-len-lai-ban-moi
compare "Bản mới: trước và sau khi 2.0.3 sửa một số ước tính" 6-len-lai-ban-moi 8-len-lai-sau-khi-sua \
  "đổi /settings/plhiv.estimates/Hồ Chí Minh|Thành phố Hồ Chí Minh: 61000 -> 62000"
# Nạp lại HMED chỉ đổi thứ tự tệp trong danh sách.
compare "2.0.3 lúc đầu so với 2.0.3 mở tệp HMED do bản mới lưu" 1-tao-bang-203 10-mo-hmed-moi-bang-203 "đổi /data/datasets" \
  'đổi /sourceRows/1/0: "hmed" -> "a6"' 'đổi /sourceRows/1/1: "HMED_HoChiMinh_GhepNoi_T11.xlsx" -> "A6_Xa_gon.xlsx"' 'đổi /sourceRows/1/2: "14" -> "47"' \
  'đổi /sourceRows/2/1: "HMED_DongNai_T11.xlsx" -> "HMED_HoChiMinh_GhepNoi_T11.xlsx"' 'đổi /sourceRows/2/2: "201" -> "14"' \
  'đổi /sourceRows/3/0: "a6" -> "hmed"' 'đổi /sourceRows/3/1: "A6_Xa_gon.xlsx" -> "HMED_DongNai_T11.xlsx"' 'đổi /sourceRows/3/2: "47" -> "201"'
exit $failed
