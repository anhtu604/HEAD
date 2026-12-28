#!/usr/bin/env bash
# Thử vỏ ứng dụng HEAD (thiết kế Phụ lục D): mở ứng dụng hai lần liên tiếp, giao diện tự kiểm tra cầu nối, chặn mạng,
# chặn điều hướng và lưu trữ webview. Một máy chủ cục bộ ghi lại mọi yêu cầu tới địa chỉ thử thoát: phải không có yêu cầu nào.
#
#   tools/ci/shell-smoke.sh <thư mục kết quả> [lệnh bọc, ví dụ "xvfb-run -a"]
# Cần bản dựng Release của src/Head.App (dotnet build -c Release).
set -euo pipefail

out="${1:?Thiếu thư mục kết quả}"
wrap="${2:-}"
mkdir -p "$out"
port=8765
probe="http://127.0.0.1:$port/"
python_bin="$(command -v python3 || command -v python)"
# Windows in ra bằng cp1252, không in được tiếng Việt.
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8

# Máy chủ ghi nhận: trả 200 cho mọi yêu cầu và ghi dòng truy cập vào probe-hits.log.
"$python_bin" -m http.server "$port" --bind 127.0.0.1 --directory "$out" 2> "$out/probe-hits.log" &
server=$!
trap 'kill $server 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then break; fi
  sleep 0.2
done
: > "$out/probe-hits.log" # bỏ dòng do chính phép kiểm tra cổng ở trên sinh ra

status=0
# Thư mục dữ liệu riêng cho phép thử (không đụng dữ liệu thật của máy). Lần 1 tạo tài khoản thử và để phiên mở.
data_dir="$out/data"
rm -rf "$data_dir"
for run in 1 2; do
  report="$out/shell-report-$run.json"
  set +e
  $wrap dotnet run --project src/Head.App -c Release --no-build -- \
    --report "$report" --exit-after-report --exit-after-seconds 90 --escape-probe "$probe" \
    --data-dir "$data_dir" --session-probe
  code=$?
  set -e
  echo "Lần $run: mã thoát $code"
  # Không dựa vào mã thoát: trên macOS Photino kết thúc tiến trình khi đóng cửa sổ, mã thoát luôn là 0 (đo ở P0).
  if [ ! -f "$report" ]; then
    echo "Không có báo cáo (trang có thể đã bị điều hướng đi)"
    status=1
  else
    cat "$report"
    grep -q '"failed": 0' "$report" || status=1
  fi
done

# Đóng cửa sổ phải khóa phiên và đóng CSDL (thiết kế 11.3, 12.1): kết nối cuối đóng đúng cách thì SQLite dồn WAL vào
# tệp chính và xóa head.db-wal. Trên macOS việc này chỉ xảy ra nếu trình xử lý sự kiện đóng cửa sổ đã chạy.
if [ ! -f "$data_dir/head.db" ] || [ ! -f "$data_dir/keystore.json" ]; then
  echo "Phép thử phiên không tạo được CSDL và keystore"
  status=1
elif [ -f "$data_dir/head.db-wal" ]; then
  echo "Còn head.db-wal sau khi thoát: CSDL không được đóng khi đóng cửa sổ"
  status=1
else
  echo "Đóng cửa sổ đã đóng CSDL (không còn head.db-wal)"
fi

# Giữ lại bản cũ khi cập nhật (QĐ-T93): sửa dấu phiên bản như thể bản 0.0.1 đã dùng dữ liệu, mở lần ba. HEAD thật phải để lại đúng một
# bản lưu, đủ mô tả và hướng dẫn, với head.db giống từng byte tệp trước khi mở.
"$python_bin" - "$data_dir" <<'PY' || status=1
import hashlib, json, pathlib, sys
data = pathlib.Path(sys.argv[1])
mark = data / "phien-ban.json"
value = json.loads(mark.read_text(encoding="utf-8"))
assert value["open"] is False, "dấu vẫn ghi đang mở sau khi đóng cửa sổ"
assert not (data / "backup" / "ban-cu").exists(), "cùng phiên bản mà đã lưu bản cũ"
value["version"] = "0.0.1"
mark.write_text(json.dumps(value), encoding="utf-8")
(data.parent / "head-db.sha256").write_text(hashlib.sha256((data / "head.db").read_bytes()).hexdigest())
PY
set +e
$wrap dotnet run --project src/Head.App -c Release --no-build -- \
  --report "$out/shell-report-3.json" --exit-after-report --exit-after-seconds 90 --escape-probe "$probe" \
  --data-dir "$data_dir" --session-probe
echo "Lần 3: mã thoát $?"
set -e
"$python_bin" - "$data_dir" <<'PY' || status=1
import hashlib, json, pathlib, sys
data = pathlib.Path(sys.argv[1])
kept = list((data / "backup" / "ban-cu").iterdir())
assert len(kept) == 1, f"cần đúng một bản lưu, có {len(kept)}"
manifest = json.loads((kept[0] / "ban-luu.json").read_text(encoding="utf-8"))
assert manifest["from"] == "0.0.1" and (kept[0] / "HUONG_DAN.txt").exists()
copied = hashlib.sha256((kept[0] / "du-lieu" / "head.db").read_bytes()).hexdigest()
assert copied == (data.parent / "head-db.sha256").read_text(), "head.db trong bản lưu khác tệp trước khi mở"
assert (kept[0] / "du-lieu" / "keystore.json").exists()
print("Giữ lại bản cũ: đạt")
PY

# Thư mục tạm của webview còn sót sau khi đóng (lần chạy sau sẽ xóa; ở đây chỉ ghi nhận).
echo "Thư mục tạm webview còn lại sau lần chạy thứ hai: $(ls "$data_dir/webview-tmp" 2>/dev/null | wc -l | tr -d ' ')"

# Đối chứng: một yêu cầu thật phải được ghi nhận, để "0 yêu cầu" của ứng dụng có ý nghĩa.
curl -s -o /dev/null "${probe}control" || true
sleep 1
if ! grep -q 'GET /control' "$out/probe-hits.log"; then
  echo "Máy chủ thử không ghi nhận yêu cầu đối chứng: phép thử thoát không có giá trị"
  status=1
fi
hits="$(grep -v 'GET /control' "$out/probe-hits.log" | grep -c '"GET\|"POST\|"HEAD' || true)"
echo "Yêu cầu từ ứng dụng tới máy chủ thử thoát: $hits"
if [ "$hits" != "0" ]; then
  cat "$out/probe-hits.log"
  status=1
fi
exit $status
