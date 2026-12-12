using Head.Domain.Js;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Tiers;

/// <summary>Mã bốn tuyến.</summary>
public static class TierIds
{
    public const string Commune = "XA";
    public const string Province = "TINH";
    public const string Institute = "VIEN";
    public const string Central = "TW";
}

/// <summary>Địa bàn của tuyến (<c>area</c>): tỉnh, xã theo tên hoặc mã, Viện theo mã.</summary>
public sealed record TierArea(
    string? ProvinceCode = null, string? ProvinceName = null, string? CommuneCode = null, string? CommuneName = null, string? Institute = null);

/// <summary>Tuyến người dùng chọn ở trang chào (<c>window.HEADTier</c>).</summary>
/// <param name="SelectedInstitute">Viện đã chọn ghi trong cấu hình (<c>config.selectedInstitute</c>), chỉ ở tuyến Viện.</param>
public sealed record Tier(string Id, TierArea Area, Institute? SelectedInstitute = null)
{
    /// <summary>Cấu hình của tuyến trong <c>tiers.json</c>; mã lạ thì null.</summary>
    public TierConfig? Config => TierRegistry.Tiers.GetValueOrDefault(Id);
}

/// <summary>Nhãn của tuyến (<c>getTierMeta</c>).</summary>
public sealed record TierMeta(string Id, string Label, string ShortLabel, string AreaLabel, string FullLabel, string CompareLabel);

/// <summary>Cách so sánh số còn sống, tử vong với số tham chiếu (<c>getCompareInfo</c>).</summary>
/// <param name="Mode">XA (so với toàn tỉnh), TINH (với khu vực và cả nước), VIEN, TW (với cả nước).</param>
/// <param name="Institute">Viện tương ứng (tuyến Viện: Viện đã chọn; tuyến tỉnh: Viện phụ trách tỉnh).</param>
public sealed record CompareInfo(
    string Mode, string Key, string Title, string RegionLabel, string LocalName, bool IsIphcm, Institute? Institute);

/// <summary>Phạm vi dữ liệu và nhãn theo tuyến (legacy/src/app.js, khoảng dòng 2030–2300).</summary>
public static partial class TierScope
{
    /// <summary>
    /// Bản dựng dùng cho phân tích (<c>fi</c>, <c>ht</c> sau <c>applyTierUiToShell</c>): theo <c>scope.legacyVariant</c> của tuyến,
    /// không có tuyến thì theo bản dựng.
    /// </summary>
    public static bool InstituteVariant(Tier? tier, bool instituteBuild) =>
        tier?.Config?.LegacyVariant is { } legacy ? legacy == TierIds.Institute : instituteBuild;

    /// <summary><c>getTierKey</c>: khóa của tuyến và địa bàn.</summary>
    public static string Key(Tier? tier) =>
        tier is null
            ? ""
            : string.Join("|", tier.Id, tier.Area.ProvinceCode ?? "", tier.Area.CommuneCode ?? "", tier.Area.Institute ?? "");

    /// <summary><c>getSelectedInstitute</c>: Viện của tuyến Viện, theo cấu hình rồi theo mã Viện của địa bàn.</summary>
    public static Institute? SelectedInstitute(Tier? tier)
    {
        if (tier is null || tier.Id != TierIds.Institute)
        {
            return null;
        }

        if (tier.SelectedInstitute is not null)
        {
            return tier.SelectedInstitute;
        }

        return string.IsNullOrEmpty(tier.Area.Institute) ? null : TierRegistry.FindInstitute(tier.Area.Institute);
    }

    /// <summary><c>formatInstituteRegionLabel</c>: "Khu vực miền Bắc (VSDT TW · 18 tỉnh)".</summary>
    public static string InstituteRegionLabel(Institute? inst)
    {
        if (inst is null)
        {
            return "Khu vực";
        }

        var count = inst.Provinces.Count;
        var suffix = count != 0 ? $" · {count} tỉnh" : "";
        (string Prefix, string Tag)? preset = inst.Id switch
        {
            "NIHE" => ("Khu vực miền Bắc", "VSDT TW"),
            "IPHCM" => ("KVPN", "Pasteur TP.HCM"),
            "IPNT" => ("Khu vực Nam Trung Bộ", "Pasteur Nha Trang"),
            "TIHE" => ("Khu vực Tây Nguyên", "VSDT Tây Nguyên"),
            _ => null,
        };
        if (preset is { } p)
        {
            return $"{p.Prefix} ({p.Tag}{suffix})";
        }

        var source = inst.ShortName.Length > 0 ? inst.ShortName : inst.Id;
        var tag = VienPrefix().Replace(source, "", 1);
        var prefix = inst.RegionLabel.Length > 0 ? $"Khu vực {inst.RegionLabel}" : $"Khu vực {tag}";
        return $"{prefix} ({tag}{suffix})";
    }

    private static string Pad2(string s) => s.Length >= 2 ? s : s.PadLeft(2, '0');

    /// <summary><c>getProvinceInstitute</c>: Viện phụ trách tỉnh của tuyến tỉnh; không chọn tuyến thì Viện Pasteur TP.HCM.</summary>
    public static Institute? ProvinceInstitute(Tier? tier)
    {
        if (tier is null)
        {
            return TierRegistry.FindInstitute("IPHCM");
        }

        if (tier.Id != TierIds.Province)
        {
            return null;
        }

        var code = !string.IsNullOrEmpty(tier.Area.ProvinceCode) ? Pad2(tier.Area.ProvinceCode) : "";
        var name = !string.IsNullOrEmpty(tier.Area.ProvinceName) ? TextNormalizer.ProvinceKey(tier.Area.ProvinceName) : "";
        if (code.Length == 0 && name.Length == 0)
        {
            return TierRegistry.FindInstitute("IPHCM");
        }

        return TierRegistry.Institutes.FirstOrDefault(inst => inst.Provinces.Any(p =>
            (code.Length > 0 && Pad2(p.Code) == code) || (name.Length > 0 && TextNormalizer.ProvinceKey(p.Name) == name)));
    }

    /// <summary><c>formatProvinceShortName</c>: bỏ tiền tố "Tỉnh", "Thành phố".</summary>
    public static string ProvinceShortName(string? name) => JsString.Trim(ProvincePrefix().Replace(name ?? "", "", 1));

    /// <summary><c>getCompareMode</c>.</summary>
    public static string CompareMode(Tier? tier, bool instituteBuild) => tier?.Id switch
    {
        TierIds.Commune => TierIds.Commune,
        TierIds.Central => TierIds.Central,
        TierIds.Institute => TierIds.Institute,
        null when instituteBuild => TierIds.Institute,
        _ => TierIds.Province,
    };

    /// <summary><c>getCompareInfo</c>; <paramref name="instituteBuild"/> là bản dựng (<c>ht</c>) khi chưa chọn tuyến.</summary>
    public static CompareInfo Compare(Tier? tier, bool instituteBuild)
    {
        var mode = CompareMode(tier, instituteBuild);
        if (mode == TierIds.Commune)
        {
            var provName = !string.IsNullOrEmpty(tier!.Area.ProvinceName) ? TextNormalizer.StripProvincePrefix(tier.Area.ProvinceName) : "";
            return new CompareInfo(
                mode,
                "XA:" + (!string.IsNullOrEmpty(tier.Area.ProvinceCode) ? tier.Area.ProvinceCode : provName),
                "Số HIV còn sống, tử vong so với toàn tỉnh" + (provName.Length > 0 ? " (" + provName + ")" : ""),
                "Toàn tỉnh" + (provName.Length > 0 ? " " + provName : ""),
                "Địa phương (theo bộ lọc)",
                false,
                null);
        }

        if (mode == TierIds.Central)
        {
            return new CompareInfo(mode, "TW", "Số HIV còn sống, tử vong so với cả nước", "", "Địa phương (theo bộ lọc)", false, null);
        }

        if (mode == TierIds.Institute)
        {
            var inst = SelectedInstitute(tier);
            var regionLabel = inst is not null ? InstituteRegionLabel(inst) : "Khu vực của Viện (theo bộ lọc)";
            return new CompareInfo(
                mode, "VIEN:" + (inst?.Id ?? ""), "Số HIV còn sống, tử vong: Khu vực so với cả nước", regionLabel, regionLabel, inst?.Id == "IPHCM", inst);
        }

        var provinceInst = ProvinceInstitute(tier);
        var shortName = !string.IsNullOrEmpty(tier?.Area.ProvinceName) ? ProvinceShortName(tier.Area.ProvinceName) : "";
        return new CompareInfo(
            TierIds.Province,
            "TINH:" + (provinceInst?.Id ?? "IPHCM"),
            "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước",
            provinceInst is not null ? InstituteRegionLabel(provinceInst) : "KVPN",
            shortName.Length > 0 ? $"{shortName} (theo bộ lọc)" : "Tỉnh (theo bộ lọc)",
            provinceInst is null || provinceInst.Id == "IPHCM",
            provinceInst);
    }

    /// <summary><c>getTierMeta</c>.</summary>
    public static TierMeta Meta(Tier? tier, bool instituteBuild)
    {
        if (tier is null)
        {
            var label = instituteBuild ? "Bản VIỆN" : "Bản TỈNH";
            return new TierMeta(
                instituteBuild ? TierIds.Institute : TierIds.Province, label, label, "", label,
                instituteBuild ? "Khu vực của Viện so với cả nước" : "So với khu vực và cả nước");
        }

        var a = tier.Area;
        var areaLabel = tier.Id switch
        {
            TierIds.Commune => string.Join(", ", new[] { a.CommuneName, a.ProvinceName }.Where(x => !string.IsNullOrEmpty(x))),
            TierIds.Province => a.ProvinceName ?? "",
            TierIds.Institute => SelectedInstitute(tier) is { } inst ? inst.Name : a.Institute ?? "",
            TierIds.Central => "Toàn quốc (34 tỉnh/TP · 4 Viện)",
            _ => "",
        };
        var config = tier.Config;
        var tierLabel = !string.IsNullOrEmpty(config?.Label) ? config.Label : tier.Id;
        var shortLabel = !string.IsNullOrEmpty(config?.ShortLabel) ? config.ShortLabel : tierLabel;
        return new TierMeta(
            tier.Id, tierLabel, shortLabel, areaLabel, areaLabel.Length > 0 ? $"{tierLabel} — {areaLabel}" : tierLabel,
            config?.CompareUnitLabel ?? "");
    }

    /// <summary><c>matchProvinceNameOrCode</c>: theo khóa tên tỉnh; tỉnh của hồ sơ trống hoặc không xác định thì theo mã.</summary>
    public static bool MatchProvince(string? provName, string? provCode, string? targetName, string? targetCode)
    {
        if (!string.IsNullOrEmpty(targetName) && !string.IsNullOrEmpty(provName) && provName != RecordNormalizer.UnknownPlace
            && TextNormalizer.ProvinceKey(provName) == TextNormalizer.ProvinceKey(targetName))
        {
            return true;
        }

        return !string.IsNullOrEmpty(targetCode) && !string.IsNullOrEmpty(provCode)
            && (string.IsNullOrEmpty(provName) || provName == RecordNormalizer.UnknownPlace)
            && Pad2(provCode) == Pad2(targetCode);
    }

    /// <summary><c>matchCommuneNameOrCode</c>: một trong ba khóa tên xã (<c>ee</c>) trùng, hoặc trùng mã xã.</summary>
    public static bool MatchCommune(string? commName, string? commCode, string? targetName, string? targetCode)
    {
        if (!string.IsNullOrEmpty(targetName) && !string.IsNullOrEmpty(commName) && commName != RecordNormalizer.UnknownPlace)
        {
            var k1 = TextNormalizer.CommuneKeys(commName);
            var k2 = TextNormalizer.CommuneKeys(targetName);
            if (k1[0] == k2[0] || k1[1] == k2[1] || k1[2] == k2[2])
            {
                return true;
            }
        }

        return !string.IsNullOrEmpty(targetCode) && !string.IsNullOrEmpty(commCode) && commCode == targetCode;
    }

    /// <summary><c>isInTierScope</c>: hồ sơ thuộc địa bàn của tuyến (không chọn tuyến hoặc tuyến trung ương: mọi hồ sơ).</summary>
    public static bool InScope(CaseRecord rec, Tier? tier)
    {
        if (tier is null || tier.Id == TierIds.Central)
        {
            return true;
        }

        var a = tier.Area;
        switch (tier.Id)
        {
            case TierIds.Province:
                return MatchProvince(rec.Province, rec.ProvinceCode, a.ProvinceName, a.ProvinceCode);
            case TierIds.Commune:
                return MatchProvince(rec.Province, rec.ProvinceCode, a.ProvinceName, a.ProvinceCode)
                    && MatchCommune(rec.Commune, rec.CommuneCode, a.CommuneName, a.CommuneCode);
            case TierIds.Institute:
                var inst = SelectedInstitute(tier);
                return inst is null || inst.Provinces.Any(p => MatchProvince(rec.Province, rec.ProvinceCode, p.Name, p.Code));
            default:
                return true;
        }
    }

    /// <summary><c>isInTierBenchScope</c>: phạm vi của số so sánh; tuyến xã so với cả tỉnh.</summary>
    public static bool InBenchScope(CaseRecord rec, Tier? tier) =>
        tier is not null && tier.Id == TierIds.Commune
            ? MatchProvince(rec.Province, rec.ProvinceCode, tier.Area.ProvinceName, tier.Area.ProvinceCode)
            : InScope(rec, tier);

    [System.Text.RegularExpressions.GeneratedRegex("^Viện" + JsString.Ws + "+", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex VienPrefix();

    [System.Text.RegularExpressions.GeneratedRegex("^(Tỉnh|Thành phố)" + JsString.Ws + "+", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex ProvincePrefix();
}
