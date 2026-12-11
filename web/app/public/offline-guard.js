// Lớp chặn thứ hai (thiết kế mục 12.1): chặn điều hướng ra khỏi giao diện HEAD ngay trong trang.
// CSP chặn tải tài nguyên (fetch, ảnh, script, khung, biểu mẫu) nhưng không chặn điều hướng cả trang hay cửa sổ mới.
// Trên Windows còn có proxy của WebView2; trên macOS và Ubuntu, Photino không cho đặt proxy hay chặn điều hướng từ C#,
// nên lớp này là lớp chặn điều hướng duy nhất ở đó.
(function () {
  "use strict";
  var home = location.protocol + "//" + location.host;
  var blocked = [];

  function isOutside(url) {
    try {
      var u = new URL(url, location.href);
      return u.protocol + "//" + u.host !== home;
    } catch (_) {
      return true;
    }
  }

  function block(kind, url) {
    blocked.push({ kind: kind, url: String(url) });
    try {
      window.external.sendMessage(
        JSON.stringify({ id: 0, method: "host.log", params: { level: "navigation", message: kind, source: String(url) } }),
      );
    } catch (_) {}
  }

  // Đọc được để giao diện kiểm tra, không sửa được từ bên ngoài.
  Object.defineProperty(window, "__headGuard", {
    value: Object.freeze({ blocked: function () { return blocked.slice(); } }),
  });

  // 1. Mọi điều hướng của trang (gán location, bấm liên kết, gửi biểu mẫu) qua Navigation API, nếu webview có.
  if (window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigate", function (event) {
      if (isOutside(event.destination.url) && event.cancelable) {
        event.preventDefault();
        block("navigate", event.destination.url);
      }
    });
  }

  // 2. Bấm liên kết ra ngoài, kể cả liên kết mở cửa sổ mới (target=_blank), mà Navigation API không thấy.
  document.addEventListener(
    "click",
    function (event) {
      var target = event.target;
      var anchor = target && target.closest ? target.closest("a[href]") : null;
      if (anchor && isOutside(anchor.href)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        block("link", anchor.href);
      }
    },
    true,
  );

  // 3. Mở cửa sổ mới bằng mã.
  var nativeOpen = window.open;
  window.open = function (url) {
    if (url == null || url === "" || isOutside(url)) {
      block("window.open", url);
      return null;
    }
    return nativeOpen.apply(window, arguments);
  };

  // 4. Gán location trực tiếp khi webview chưa có Navigation API: không chặn được hoàn toàn trong trang; mã HEAD không
  // điều hướng bằng cách này, CSP chặn mã lạ. Phép thử P0 kiểm tra từng webview có Navigation API hay không.
})();
