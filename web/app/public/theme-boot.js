// Đặt giao diện sáng/tối trước lần vẽ đầu, tránh chớp trắng. Lựa chọn của người dùng do C# gửi về sau khi đăng nhập;
// trước đó theo hệ điều hành. Không dùng localStorage (webview không lưu dữ liệu, thiết kế mục 12.1).
document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

// Gửi lỗi của trang về nhật ký kỹ thuật của C# (không chứa dữ liệu ca bệnh).
(function () {
  function report(level, message, source) {
    try {
      window.external.sendMessage(JSON.stringify({ id: 0, method: "host.log", params: { level: level, message: String(message), source: String(source || "") } }));
    } catch (_) {}
  }
  window.addEventListener("error", function (e) {
    report("error", e.message || (e.target && e.target.src) || "lỗi tải tài nguyên", (e.filename || "") + ":" + (e.lineno || ""));
  }, true);
  window.addEventListener("unhandledrejection", function (e) { report("error", e.reason, "promise"); });
  document.addEventListener("securitypolicyviolation", function (e) { report("csp", e.violatedDirective, e.blockedURI); });
})();
