using System.Net;

namespace Head.Update;

/// <summary>
/// Tải tệp mô tả, chữ ký và gói qua HTTPS. Chỉ gửi yêu cầu GET tới địa chỉ khai báo lúc build; không cookie, không gửi
/// thông tin về người dùng hay máy (User-Agent chỉ có tên và phiên bản HEAD).
/// </summary>
public sealed class UpdateClient(HttpClient http)
{
    public static readonly TimeSpan MetadataTimeout = TimeSpan.FromSeconds(20);

    /// <summary>HttpClient cho bộ cập nhật: theo proxy của hệ thống, tự theo chuyển hướng HTTPS (GitHub chuyển sang máy chủ tệp).</summary>
    public static HttpClient CreateHttpClient(string appVersion)
    {
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = true,
            MaxAutomaticRedirections = 5,
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.None,
            ConnectTimeout = TimeSpan.FromSeconds(15),
        };
        var client = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"HEAD/{appVersion.Split('+')[0]}");
        return client;
    }

    /// <summary>Tệp mô tả và chữ ký từ nguồn đầu tiên trả lời được.</summary>
    public async Task<(byte[] Manifest, byte[] Signature, UpdateSource Source)> FetchAsync(SourceList sources, CancellationToken cancel)
    {
        // Nguồn trả lời 404 cho tệp mô tả: máy chủ vẫn kết nối được nhưng chưa có bản phát hành nào (GitHub trả 404 cho
        // releases/latest khi kho chưa có Release). Mọi nguồn đều 404 thì báo riêng, không báo "không kết nối được".
        var notPublished = 0;
        foreach (var source in sources.Sources)
        {
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
                timeout.CancelAfter(MetadataTimeout);
                var manifest = await GetSmallAsync(new Uri(source.Manifest), ReleaseManifest.MaxBytes, timeout.Token).ConfigureAwait(false);
                var signature = await GetSmallAsync(new Uri(source.Signature), ReleaseSignature.MaxBytes, timeout.Token).ConfigureAwait(false);
                return (manifest, signature, source);
            }
            catch (Exception ex) when (!cancel.IsCancellationRequested && ex is HttpRequestException or IOException or OperationCanceledException)
            {
                // Thử nguồn kế tiếp.
                if (ex is HttpRequestException { StatusCode: HttpStatusCode.NotFound })
                {
                    notPublished++;
                }
            }
        }

        cancel.ThrowIfCancellationRequested();
        if (notPublished > 0 && notPublished == sources.Sources.Length)
        {
            throw new UpdateException("update.unpublished", "Nguồn cập nhật chưa có bản phát hành nào. Thử lại sau, hoặc cập nhật từ tệp do đơn vị phát hành gửi.");
        }

        throw new UpdateException("update.network", "Không kết nối được nguồn cập nhật. Kiểm tra mạng, hoặc cập nhật từ tệp do đơn vị phát hành gửi.");
    }

    /// <summary>Tải gói vào <paramref name="target"/>; báo số byte đã nhận. Dừng nếu máy chủ gửi nhiều hơn cỡ đã ký.</summary>
    public async Task DownloadAsync(Uri uri, string target, long expectedSize, IProgress<long>? progress, CancellationToken cancel)
    {
        try
        {
            using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancel).ConfigureAwait(false);
            response.EnsureSuccessStatusCode();
            await using var source = await response.Content.ReadAsStreamAsync(cancel).ConfigureAwait(false);
            await using var output = new FileStream(target, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, useAsync: true);
            var buffer = new byte[1 << 16];
            long received = 0;
            var lastReport = 0L;
            int read;
            while ((read = await source.ReadAsync(buffer, cancel).ConfigureAwait(false)) > 0)
            {
                received += read;
                if (received > expectedSize)
                {
                    throw PackageFile.Corrupt();
                }

                await output.WriteAsync(buffer.AsMemory(0, read), cancel).ConfigureAwait(false);
                if (received - lastReport >= 256 * 1024 || received == expectedSize)
                {
                    lastReport = received;
                    progress?.Report(received);
                }
            }
        }
        catch (Exception ex) when (!cancel.IsCancellationRequested && ex is HttpRequestException or IOException)
        {
            throw new UpdateException("update.network", "Mất kết nối khi tải bản mới. Thử lại sau, hoặc cập nhật từ tệp.");
        }
    }

    private async Task<byte[]> GetSmallAsync(Uri uri, int max, CancellationToken cancel)
    {
        using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancel).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength > max)
        {
            throw new HttpRequestException("Tệp quá lớn.");
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancel).ConfigureAwait(false);
        using var copy = new MemoryStream();
        var buffer = new byte[8192];
        int read;
        while ((read = await stream.ReadAsync(buffer, cancel).ConfigureAwait(false)) > 0)
        {
            if (copy.Length + read > max)
            {
                throw new HttpRequestException("Tệp quá lớn.");
            }

            copy.Write(buffer, 0, read);
        }

        return copy.ToArray();
    }
}
