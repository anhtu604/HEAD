using System.Globalization;

namespace Head.Domain.Js;

/// <summary><c>Number.prototype.toLocaleString("vi-VN")</c> mặc định: nhóm hàng nghìn bằng dấu chấm, tối đa 3 chữ số thập phân sau dấu phẩy.</summary>
public static class ViLocale
{
    private static readonly NumberFormatInfo Groups = new() { NumberGroupSeparator = ".", NumberDecimalSeparator = ",", NumberGroupSizes = [3], NegativeSign = "-" };

    public static string Number(double x)
    {
        if (double.IsNaN(x))
        {
            return "NaN";
        }

        if (double.IsInfinity(x))
        {
            return x > 0 ? "∞" : "-∞";
        }

        // ICU làm tròn theo dạng thập phân ngắn nhất của số (như JS in ra), nửa lên xa số 0.
        if (Math.Abs(x) < 7.9e27 && decimal.TryParse(JsNumber.ToString(Math.Abs(x)), NumberStyles.Float, CultureInfo.InvariantCulture, out var d))
        {
            var r = Math.Round(d, 3, MidpointRounding.AwayFromZero);
            if (r == 0)
            {
                return x < 0 ? "-0" : "0";
            }

            return (x < 0 ? "-" : "") + r.ToString("#,0.###", Groups);
        }

        return x.ToString("#,0.###", Groups);
    }
}
