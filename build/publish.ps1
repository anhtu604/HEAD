<#
.SYNOPSIS
  Dựng HEAD cho Windows, macOS (chip Apple và Intel), Ubuntu, đặt trong thư mục dist/ ở gốc repo.

.DESCRIPTION
  Mỗi bản là một tệp duy nhất, tự mang theo .NET (người dùng không cần cài .NET); giao diện web, icon và thư viện gốc
  (Photino, SQLite3MC, libsodium) nằm trong tệp. Thư viện gốc được .NET giải nén vào thư mục tạm của người dùng ở lần chạy
  đầu. Tên tệp theo mục 15.2 của docs/HEAD2_THIET_KE.md: HEAD_<phiên bản>_<hệ điều hành>_<kiến trúc>.

  Bản macOS là gói HEAD.app nén zip (HEAD_<phiên bản>_macos_<arm64|x64>.zip), dựng được trên mọi hệ điều hành: tệp chạy một
  tệp được tools/Head.MacApp đặt vào HEAD.app (Info.plist, icon) và ký tạm (ad-hoc) cả gói như `codesign --sign -`, không cần
  máy Mac hay tài khoản Apple. Chưa có chữ ký Developer ID (giai đoạn P5) nên lần mở đầu tiên macOS hỏi: mở Cài đặt hệ thống
  › Quyền riêng tư và bảo mật, chọn "Vẫn mở".

  Chạy được bằng Windows PowerShell 5.1 và PowerShell 7 (pwsh) trên cả ba hệ điều hành.

.PARAMETER Target
  Các bản cần dựng: win-x64, osx-arm64, osx-x64, linux-x64 hoặc all (mặc định).

.EXAMPLE
  ./build/publish.ps1
  ./build/publish.ps1 -Target win-x64
#>
[CmdletBinding()]
param(
    [ValidateSet("all", "win-x64", "osx-arm64", "osx-x64", "linux-x64")]
    [string[]] $Target = @("all")
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
$work = Join-Path $root "artifacts/publish"
$project = Join-Path $root "src/Head.App/Head.App.csproj"
$webApp = Join-Path $root "web/app"

# Biến tự động $IsWindows chỉ có ở PowerShell 6 trở lên; Windows PowerShell 5.1 chỉ chạy trên Windows.
$onWindows = ($PSVersionTable.PSEdition -eq "Desktop") -or $IsWindows

# Định danh gói macOS (CFBundleIdentifier). Tạm đặt; chốt cùng nguồn phát hành ở giai đoạn P5 (mục 15 của thiết kế).
$bundleId = "vn.head.desktop"
$macTool = Join-Path $root "tools/Head.MacApp/Head.MacApp.csproj"
$icns = Join-Path $root "src/Head.App/Assets/head.icns"

$names = @{
    "win-x64"   = @{ Os = "windows"; Arch = "x64"; Ext = ".exe"; Exe = "HEAD.exe" }
    "osx-arm64" = @{ Os = "macos"; Arch = "arm64"; Ext = ".zip"; Exe = "HEAD" }
    "osx-x64"   = @{ Os = "macos"; Arch = "x64"; Ext = ".zip"; Exe = "HEAD" }
    "linux-x64" = @{ Os = "linux"; Arch = "x64"; Ext = ""; Exe = "HEAD" }
}

$targets = @(if ($Target -contains "all") { "win-x64", "osx-arm64", "osx-x64", "linux-x64" } else { $Target | Select-Object -Unique })

# Phiên bản lấy từ Directory.Build.props (một nơi duy nhất ghi phiên bản).
[xml] $props = Get-Content -Raw -Encoding UTF8 (Join-Path $root "Directory.Build.props")
$node = $props.SelectSingleNode("/Project/PropertyGroup/Version")
$version = if ($node) { $node.InnerText.Trim() } else { "" }
if (-not $version) {
    throw "Không đọc được <Version> trong Directory.Build.props."
}
$copyrightNode = $props.SelectSingleNode("/Project/PropertyGroup/Copyright")
$copyright = if ($copyrightNode) { $copyrightNode.InnerText.Trim() } else { "" }

# Giao diện web được dự án .NET tự dựng (npm run build) khi mã web mới hơn bản đã dựng; cần cài gói trước.
if (-not (Test-Path (Join-Path $webApp "node_modules"))) {
    Write-Host "Cài gói của giao diện web (npm ci)…"
    Push-Location $webApp
    try {
        npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm ci lỗi (mã $LASTEXITCODE)." }
    }
    finally {
        Pop-Location
    }
}

New-Item -ItemType Directory -Force -Path $dist | Out-Null
$results = @()

foreach ($rid in $targets) {
    $n = $names[$rid]
    $out = Join-Path $work $rid
    if (Test-Path $out) {
        Remove-Item -Recurse -Force $out
    }

    Write-Host ""
    Write-Host "== Dựng $rid (phiên bản $version) =="
    # PublishSingleFile + SelfContained: một tệp mang theo .NET. IncludeNativeLibrariesForSelfExtract: thư viện gốc nằm trong
    # tệp, giải nén khi chạy. EnableCompressionInSingleFile: nén các assembly (tệp nhỏ khoảng một nửa, mở chậm hơn chút).
    # DebugType=none: không có tệp .pdb đi kèm. EnableMacOSCodeSign: .NET SDK ký tạm tệp chạy macOS kể cả khi dựng trên
    # Windows, Linux (Head.MacApp cần chữ ký này để lấy thông tin đoạn mã rồi ký lại cho cả gói).
    dotnet publish $project -c Release -r $rid --self-contained true `
        -p:PublishSingleFile=true `
        -p:IncludeNativeLibrariesForSelfExtract=true `
        -p:EnableCompressionInSingleFile=true `
        -p:EnableMacOSCodeSign=true `
        -p:DebugType=none `
        -p:DebugSymbols=false `
        -o $out -nologo
    if ($LASTEXITCODE -ne 0) {
        throw "dotnet publish $rid lỗi (mã $LASTEXITCODE)."
    }

    # Bản phát hành phải đúng một tệp: có tệp nào khác là thiếu cấu hình gói, dừng thay vì phát hành thiếu.
    $files = @(Get-ChildItem -Path $out -Recurse -File)
    $extra = @($files | Where-Object { $_.Name -ne $n.Exe })
    if ($extra.Count -gt 0 -or $files.Count -ne 1) {
        $list = ($files | ForEach-Object { $_.FullName.Substring($out.Length + 1) }) -join ", "
        throw "Bản $rid không phải một tệp duy nhất: $list"
    }

    $name = "HEAD_${version}_$($n.Os)_$($n.Arch)$($n.Ext)"
    $dest = Join-Path $dist $name

    if ($n.Os -eq "macos") {
        # Gói HEAD.app nén zip, ký tạm cả gói; công cụ tự đọc lại và kiểm tra chữ ký, quyền Unix trước khi xong.
        dotnet run --project $macTool -c Release -- `
            --exe $files[0].FullName --icns $icns --version $version --bundle-id $bundleId `
            --copyright $copyright --out $dest
        if ($LASTEXITCODE -ne 0) { throw "Đóng gói HEAD.app ($rid) lỗi (mã $LASTEXITCODE)." }
    }
    else {
        Copy-Item -Force $files[0].FullName $dest
        if (-not $onWindows -and $rid -ne "win-x64") {
            chmod +x $dest
        }
    }

    $hash = (Get-FileHash -Algorithm SHA256 $dest).Hash.ToLowerInvariant()
    $results += [pscustomobject]@{ "Tệp" = $name; MB = [math]::Round((Get-Item $dest).Length / 1MB, 1); SHA256 = $hash }
}

# Tổng kiểm SHA-256 của mọi bản đang có trong dist/ (cả bản dựng ở lần chạy khác hoặc tải từ GitHub Actions).
$sums = Get-ChildItem -Path $dist -File -Filter "HEAD_*" | Sort-Object Name | ForEach-Object {
    "$((Get-FileHash -Algorithm SHA256 $_.FullName).Hash.ToLowerInvariant())  $($_.Name)"
}
Set-Content -Path (Join-Path $dist "SHA256SUMS.txt") -Value $sums -Encoding Ascii

Write-Host ""
$results | Format-Table -AutoSize | Out-String | Write-Host
Write-Host "Đã ghi vào $dist"
if ($targets -contains "linux-x64") {
    Write-Host "Ubuntu cần gói libwebkit2gtk-4.1-0; tệp chép từ Windows sang cần chmod +x trước khi chạy."
}
if (($targets -contains "osx-arm64") -or ($targets -contains "osx-x64")) {
    Write-Host "macOS: giải nén zip, kéo HEAD.app vào Applications; lần đầu mở, vào Cài đặt hệ thống › Quyền riêng tư và bảo mật › Vẫn mở."
}
