using System.Text.Json.Serialization;

namespace Head.Engine.Linkage;

/// <summary>Đọc, ghi JSON của kết quả ghép nối (tên trường như HEAD 1.0).</summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(HivLinkRecord))]
[JsonSerializable(typeof(LinkResult))]
[JsonSerializable(typeof(List<CombinedRow>))]
[JsonSerializable(typeof(List<LinkComparison>))]
[JsonSerializable(typeof(CombinedSummary))]
[JsonSerializable(typeof(List<A6Row>))]
[JsonSerializable(typeof(A6Row))]
[JsonSerializable(typeof(LinkComparison))]
[JsonSerializable(typeof(TreatmentConnection))]
[JsonSerializable(typeof(DeathCauseResult))]
[JsonSerializable(typeof(DeathSummary))]
[JsonSerializable(typeof(DeathCase))]
[JsonSerializable(typeof(List<CascadePerson>))]
[JsonSerializable(typeof(CascadeResult))]
public sealed partial class LinkJson : JsonSerializerContext;
