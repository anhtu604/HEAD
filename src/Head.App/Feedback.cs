using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Head.App;

/// <summary>
/// <c>app.openFeedback</c>: mở biểu mẫu góp ý (Google Form của chủ dự án, thêm 15/12/2026) trong trình duyệt mặc định của
/// máy. Địa chỉ cố định ở đây, không nhận địa chỉ từ giao diện, nên cầu nối không thành lối mở trang tùy ý; gói giao diện
/// không chứa địa chỉ mạng nào (mục 14.2). HEAD không gửi gì: không kèm tham số, tuyến, địa bàn hay dữ liệu; trình duyệt tự
/// tải trang. Webview vẫn chặn mọi điều hướng ra ngoài (mục 12.1).
/// </summary>
internal static class Feedback
{
    public const string FormUrl = "https://forms.gle/1TAzmfuMEjz8kurB9";

    public static JsonNode Open()
    {
        var info = OperatingSystem.IsWindows() ? new ProcessStartInfo(FormUrl) { UseShellExecute = true }
            : OperatingSystem.IsMacOS() ? WithArg("/usr/bin/open")
            : WithArg("xdg-open");
        try
        {
            using var process = Process.Start(info);
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or FileNotFoundException)
        {
            throw new BridgeException("feedback.failed", $"Không mở được trình duyệt. Mở thủ công địa chỉ {FormUrl}");
        }

        return new JsonObject { ["opened"] = true, ["url"] = FormUrl };
    }

    private static ProcessStartInfo WithArg(string tool)
    {
        var info = new ProcessStartInfo(tool) { UseShellExecute = false, CreateNoWindow = true };
        info.ArgumentList.Add(FormUrl);
        return info;
    }
}
