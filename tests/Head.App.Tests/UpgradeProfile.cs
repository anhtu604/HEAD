using System.Globalization;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// Hồ sơ giả để thử nâng cấp từ 2.0.3: tạo thư mục dữ liệu, rồi chụp lại mọi thứ người dùng đã nạp, nhập, quyết định và các số chính.
/// Chỉ dùng lệnh có ở cả 2.0.3 và bản hiện tại, vì <c>tools/upgrade/thu-nang-cap.sh</c> chép tệp này vào mã 2.0.3 rồi dựng ở đó.
/// Dữ liệu lấy từ các tệp giả của <c>oracle/make-synth-linkage.cjs</c>.
/// </summary>
internal sealed class UpgradeProfile : IDisposable
{
    public const string Password = "mat-khau-thu-nghiem-1";
    public const string Province = "79";

    /// <summary>Tệp giả của từng nguồn; ít và nhỏ để thư mục mẫu lưu trong repo gọn.</summary>
    private static readonly string[] HmedFiles = ["HMED_HoChiMinh_GhepNoi_T11.xlsx", "HMED_DongNai_T11.xlsx"];

    // 01/12/2026 15:30 giờ Việt Nam, như đồng hồ của oracle.
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 8, 30, 0, TimeSpan.Zero);
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly LinkBridge link;

    private UpgradeProfile(string directory, string version, SessionManager? session = null)
    {
        var clock = new FixedClock(Now);
        Session = session ?? new SessionManager(directory, version);
        Work = new WorkBridge(Session, directory, clock);
        analysis = new AnalysisBridge(Session, clock);
        hmed = new HmedBridge(Session, clock);
        link = new LinkBridge(Session, analysis, hmed, clock);
    }

    public SessionManager Session { get; }

    public WorkBridge Work { get; }

    public void Dispose()
    {
        Session.Dispose();
        SqliteConnection.ClearAllPools();
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    /// <summary>Mở thư mục đã có bằng mật khẩu, như người dùng đăng nhập.</summary>
    public static UpgradeProfile Open(string directory, string version, string password = Password, SessionManager? session = null)
    {
        var profile = new UpgradeProfile(directory, version, session);
        var result = profile.Session.Unlock(password);
        return result.Outcome == UnlockOutcome.Success ? profile : throw new InvalidOperationException($"Không mở được: {result.Outcome}");
    }

    /// <param name="twoEstimates">Thêm số ước tính thứ hai, khác số thứ nhất, dưới một tên khác của cùng tỉnh. Hồ sơ thông thường thì không.</param>
    public static UpgradeProfile Create(string directory, string sources, string version, bool twoEstimates)
    {
        var profile = new UpgradeProfile(directory, version);
        profile.Session.CreateAccount("Cán bộ thử", Password, withRecovery: true);
        profile.Fill(sources, twoEstimates);
        return profile;
    }

    public JsonNode Call(string method, JsonObject? p = null)
    {
        var tier = Work.CurrentTier();
        return method.Split('.')[0] switch
        {
            "analysis" => analysis.Begin(method, p, tier)()!,
            "hmed" => hmed.Begin(method, p)()!,
            "link" => link.Begin(method, p ?? [], tier)()!,
            _ => Work.Invoke(method, p)!,
        };
    }

    public void SetTier(string id)
    {
        var area = new JsonObject { ["provinceCode"] = Province };
        if (id == "XA") area["communeCode"] = Head.Engine.Geo.AreaCatalog.Default.FindProvince(Province)!.Communes[0].Code;
        Work.Invoke("tier.set", id is "XA" or "TINH" ? new JsonObject { ["id"] = id, ["area"] = area } : new JsonObject { ["id"] = id });
    }

    /// <summary>Khóa địa bàn của ô Dân số và ô Số ước tính ở tuyến đang chọn.</summary>
    public (string Population, string Estimate) AreaKeys()
    {
        var epi = Call("analysis.run")["epi"]!;
        return ((epi["population"] ?? epi["populationInfo"])!["key"]!.GetValue<string>(), epi["cascade"]!["key"]!.GetValue<string>());
    }

    private static string Source(string sources, string name)
    {
        var path = Path.Combine(sources, name);
        File.SetLastWriteTimeUtc(path, new DateTime(2026, 11, 30, 20, 0, 0, DateTimeKind.Utc));
        return path;
    }

    /// <summary>Nạp lại hai tệp HMED bằng bản đang chạy, thay tệp cũ. Trả số bệnh nhân có ngày bắt đầu điều trị lao đã lưu.</summary>
    public int ReloadHmed(string sources)
    {
        Work.CommitHmedImport(Work.PrepareHmedImport([.. HmedFiles.Select(f => Source(sources, f))], true, []));
        hmed.Forget();
        return Rows("SELECT cells FROM source_rows").Count(r => r![0]!.GetValue<string>().Contains("\"tbStarts\":[{", StringComparison.Ordinal));
    }

    private void Fill(string sources, bool twoEstimates)
    {
        string Fake(string name) => Source(sources, name);

        Work.CommitImport(Work.PrepareImport(DatasetKinds.HivInfo, Fake("HIVINFO_GhepNoi.xlsx")));
        Work.CommitHmedImport(Work.PrepareHmedImport([.. HmedFiles.Select(Fake)], true, Work.HmedKnownFiles()));
        SetTier("XA");
        Work.CommitHmedImport(Work.PrepareA6Import([Fake("A6_Xa_gon.xlsx")], true, Work.KnownFiles(DatasetKinds.A6)));
        analysis.Forget();
        hmed.Forget();

        // Tuyến Trung ương: dân số và số ước tính của cả nước (khóa dài), gỡ gộp trùng toàn quốc.
        SetTier("TW");
        Numbers(98_765_432, 250_000);
        Call("analysis.kvpnSet", new JsonObject { ["natAlive"] = "240000", ["natDead"] = "110000", ["natDate"] = "2026-09-30" });
        SetTier("TINH");
        Numbers(13_579_000, 61_000);

        // Số nhập khi lọc đúng một cách viết tên tỉnh. Tệp giả ghi tỉnh theo hai cách nên số 61.000 ở trên có khóa gồm cả hai tên.
        // Hồ sơ thông thường: mỗi tỉnh một số, thêm số của một tỉnh khác.
        Call("analysis.estimateSet", twoEstimates ? new JsonObject { ["key"] = "Thành phố Hồ Chí Minh", ["value"] = 60_500 } : new JsonObject { ["key"] = "Đồng Nai", ["value"] = 12_000 });
        Call("analysis.kvpnSet", new JsonObject { ["natAlive"] = "240000", ["natDead"] = "110000", ["natDate"] = "2026-09-30", ["regAlive"] = "90000", ["regDead"] = "40000", ["regDate"] = "2026-09-30" });
        Call("analysis.tt07Set", new JsonObject { ["d1"] = "entry", ["d2"] = "htct", ["d3"] = "recentTestDate", ["d4"] = "exclude", ["d5"] = "permanent" });
        Call("analysis.phcrSet", new JsonObject { ["minExcess"] = 3 });

        // Quyết định gộp trùng: gỡ hai nhóm đầu, chọn thành viên thứ hai.
        var groups = Call("analysis.dedupGroups")["groups"]!.AsArray().Take(2).Select(g => (JsonNode?)new JsonObject
        {
            ["id"] = g!["id"]!.GetValue<string>(),
            ["srcs"] = new JsonArray(g["members"]!.AsArray().Skip(1).Take(1).Select(m => (JsonNode?)m!["src"]!.DeepClone()).ToArray()),
        }).ToArray();
        analysis.BeginDedupChange("analysis.dedupApply", new JsonObject { ["groups"] = new JsonArray(groups) }, Work.CurrentTier())()();
        analysis.Forget();
        Session.SetIdleTimeout(30);
    }

    private void Numbers(double population, double estimate)
    {
        var (people, plhiv) = AreaKeys();
        Call("analysis.populationSet", new JsonObject { ["key"] = people, ["value"] = population });
        Call("analysis.estimateSet", new JsonObject { ["key"] = plhiv, ["value"] = estimate });
    }

    /// <summary>
    /// Mọi thứ đang lưu (tài khoản, tệp, cài đặt, quyết định gộp trùng) và kết quả các màn ở tuyến Tỉnh và Trung ương.
    /// Chụp xong trả tuyến về như cũ.
    /// </summary>
    public JsonObject Snapshot()
    {
        var tier = Work.Invoke("tier.get", null);
        var db = Session.Database;
        var settings = new JsonObject();
        foreach (var (key, value) in db.Settings.ListPrefix("").OrderBy(s => s.Key, StringComparer.Ordinal)) settings[key] = JsonNode.Parse(value);
        var data = Call("data.list").AsObject();
        data.Remove("storageBytes");
        var result = new JsonObject
        {
            ["user"] = Session.UserName,
            ["recovery"] = Session.HasRecovery,
            ["idleMinutes"] = (int)Session.IdleTimeout.TotalMinutes,
            ["schema"] = HeadDatabase.SchemaVersion(db.Connection),
            ["settings"] = settings,
            ["data"] = data,
            ["dedup"] = Rows("SELECT group_key, choice, decided_at FROM dedup_decisions ORDER BY group_key"),
            ["sourceRows"] = Rows("SELECT d.kind, d.file_name, COUNT(*) FROM source_rows r JOIN datasets d ON d.id = r.dataset_id GROUP BY d.id ORDER BY d.id"),
            ["tier"] = tier?.DeepClone(),
        };
        foreach (var id in new[] { "TINH", "TW" })
        {
            SetTier(id);
            analysis.Forget();
            var screens = new JsonObject();
            foreach (var method in new[] { "analysis.run", "analysis.dedupGroups", "analysis.issues", "analysis.tt07", "hmed.run", "link.run", "link.cascade" })
                screens[method] = Clean(Call(method).DeepClone());
            result[id] = screens;
        }

        // Trả lại đúng giá trị cũ: tier.set ghi cả giờ sửa nhưng giá trị không đổi.
        db.Settings.Set(WorkBridge.TierSettingKey, settings[WorkBridge.TierSettingKey]!.ToJsonString(), Now);
        return result;
    }

    private JsonArray Rows(string sql)
    {
        using var command = Session.Database.Connection.CreateCommand();
        command.CommandText = sql;
        using var reader = command.ExecuteReader();
        var rows = new JsonArray();
        while (reader.Read())
            rows.Add(new JsonArray(Enumerable.Range(0, reader.FieldCount).Select(i => (JsonNode?)JsonValue.Create(Convert.ToString(reader.GetValue(i), CultureInfo.InvariantCulture))).ToArray()));
        return rows;
    }

    /// <summary>Bỏ thời gian chạy, thứ duy nhất đổi giữa hai lần chạy cùng dữ liệu.</summary>
    private static JsonNode Clean(JsonNode node)
    {
        if (node is JsonObject o)
        {
            o.Remove("elapsedMs");
            foreach (var (_, child) in o) if (child is not null) Clean(child);
        }
        else if (node is JsonArray a)
        {
            foreach (var child in a) if (child is not null) Clean(child);
        }

        return node;
    }
}
