<#
.SYNOPSIS
  Cài bản HEAD mới để dùng thử trên Windows, sao lưu dữ liệu và bản HEAD cũ trước khi thay.

.DESCRIPTION
  Thứ tự: kiểm SHA256 tệp mới; dừng nếu HEAD đang mở; sao lưu thư mục dữ liệu và tệp HEAD cũ rồi so từng tệp; đặt bản mới, tạo
  lối tắt, in nơi để bản sao lưu và câu lệnh quay về. Lỗi ở bước nào thì dữ liệu và bản HEAD cũ vẫn như trước khi chạy.
  Tập lệnh không tự tắt HEAD, không gọi mạng và không cần quyền quản trị.

  Chạy được bằng Windows PowerShell 5.1 và PowerShell 7.

.PARAMETER TepMoi
  Tệp HEAD mới (.exe).

.PARAMETER SHA256
  Mã SHA256 mong đợi của tệp mới, 64 ký tự.

.PARAMETER TepHeadCu
  Tệp HEAD đang dùng, nếu không nằm ở nơi cài mặc định. Tệp này được sao lưu và để nguyên tại chỗ.

.PARAMETER KhongCoTepCu
  Xác nhận không còn tệp HEAD cũ dù máy có dữ liệu. Khi đó câu lệnh quay về chỉ khôi phục dữ liệu.

.PARAMETER ThuMucDuLieu
  Thư mục dữ liệu, mặc định %LOCALAPPDATA%\HEAD.

.PARAMETER ThuMucCai
  Nơi đặt HEAD.exe, mặc định %LOCALAPPDATA%\Programs\HEAD.

.PARAMETER ThuMucSaoLuu
  Nơi chứa các bản sao lưu, mặc định %LOCALAPPDATA%\HEAD-sao-luu. Mỗi lần chạy một thư mục có ngày giờ.

.PARAMETER ThuMucLoiTat
  Nơi đặt lối tắt HEAD.lnk, mặc định màn hình nền.

.PARAMETER ChoTrongThu
  Chỉ dùng để thử: giả số byte còn trống của ổ đĩa.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File cai-dat-thu.ps1 -TepMoi "D:\Tải về\HEAD_2.1.0_windows_x64.exe" -SHA256 <64 ký tự> -TepHeadCu "D:\HEAD\HEAD.exe"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $TepMoi,
    [Parameter(Mandatory = $true)] [string] $SHA256,
    [string] $TepHeadCu = "",
    [switch] $KhongCoTepCu,
    [string] $ThuMucDuLieu = (Join-Path $env:LOCALAPPDATA "HEAD"),
    [string] $ThuMucCai = (Join-Path $env:LOCALAPPDATA "Programs\HEAD"),
    [string] $ThuMucSaoLuu = (Join-Path $env:LOCALAPPDATA "HEAD-sao-luu"),
    [string] $ThuMucLoiTat = ([Environment]::GetFolderPath("Desktop")),
    [long] $ChoTrongThu = -1
)

#region Phần chung của cai-dat-thu.ps1 và quay-ve.ps1 (hai bản phải giống hệt nhau; tools/ci/thu-cai-dat.ps1 kiểm)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$PhienBanSaoLuu = 1
$TepMoTa = "sao-luu.json"
$TepKhoa = "head.lock"
$ThuMucWebview = "webview-tmp"

# Lý do dừng do tập lệnh tự nêu thì in nguyên; lỗi của Windows thì nói thêm đang ở bước nào.
$dungRo = $false
$buoc = "kiểm tra"
function Dung([string] $LyDo) { $script:dungRo = $true; throw [InvalidOperationException]::new($LyDo) }

function Get-LyDo($Loi) {
    $e = $Loi.Exception
    if ($script:dungRo) { return $e.Message }
    while ($e.InnerException) { $e = $e.InnerException }
    return "Lỗi khi $($script:buoc): $($e.Message.Trim())"
}

function Get-DuongDanDu([string] $DuongDan) {
    $du = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($DuongDan)
    return [IO.Path]::GetFullPath($du).TrimEnd('\', '/')
}

function Test-NamTrong([string] $Con, [string] $Cha) {
    $dau = $Cha + [IO.Path]::DirectorySeparatorChar
    return $Con.Equals($Cha, [StringComparison]::OrdinalIgnoreCase) -or $Con.StartsWith($dau, [StringComparison]::OrdinalIgnoreCase)
}

# Không dùng Get-FileHash: ở PowerShell 5.1 tệp không đọc được thì lệnh này chỉ cảnh báo rồi trả về rỗng.
function Get-Bam([string] $Tep) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $luong = $null
    try {
        $luong = [IO.File]::Open($Tep, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
        return [BitConverter]::ToString($sha.ComputeHash($luong)).Replace("-", "").ToLowerInvariant()
    }
    finally { if ($luong) { $luong.Dispose() }; $sha.Dispose() }
}

# Các mục nằm ngay ở gốc, trừ tệp head.lock và thư mục webview-tmp. HEAD tự tạo lại cả hai; webview-tmp có thể còn tệp bị giữ và
# đường dẫn quá dài nên không mở vào. Mục trùng tên nằm sâu hơn vẫn được tính.
function Get-MucGoc([string] $ThuMuc) {
    foreach ($m in @(Get-ChildItem -LiteralPath $ThuMuc -Force)) {
        if ($m.PSIsContainer) { if ($m.Name -eq $ThuMucWebview) { continue } } elseif ($m.Name -eq $TepKhoa) { continue }
        $m
    }
}

function Get-MoiMuc([string] $ThuMuc) {
    foreach ($m in @(Get-MucGoc $ThuMuc)) {
        $m
        if ($m.PSIsContainer -and -not ($m.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Get-ChildItem -LiteralPath $m.FullName -Recurse -Force }
    }
}

# Mọi tệp trong thư mục: đường dẫn tương đối, kích thước, SHA256.
function Get-DanhSachTep([string] $ThuMuc) {
    $ds = @()
    foreach ($m in @(Get-MoiMuc $ThuMuc)) {
        if ($m.Attributes -band [IO.FileAttributes]::ReparsePoint) { Dung "Có liên kết trong thư mục, không sao lưu được: $($m.FullName)" }
        if ($m.PSIsContainer) { continue }
        $ten = $m.FullName.Substring($ThuMuc.Length + 1).Replace('\', '/')
        $ds += [pscustomobject]@{ ten = $ten; kichThuoc = [long]$m.Length; sha256 = (Get-Bam $m.FullName) }
    }
    return , @($ds | Sort-Object -Property ten)
}

function Get-DanhSachThuMuc([string] $ThuMuc) {
    return , @(Get-MoiMuc $ThuMuc | Where-Object { $_.PSIsContainer } | ForEach-Object { $_.FullName.Substring($ThuMuc.Length + 1).Replace('\', '/') } | Sort-Object)
}

# So hai danh sách: số tệp, tên, kích thước, SHA256 từng tệp. Trả về chỗ khác đầu tiên, giống nhau thì chuỗi rỗng.
function Compare-DanhSach($Truoc, $Sau) {
    $Truoc = @($Truoc); $Sau = @($Sau)
    if ($Truoc.Count -ne $Sau.Count) { return "số tệp $($Truoc.Count) khác $($Sau.Count)" }
    $bang = @{}
    foreach ($t in $Sau) { $bang[$t.ten] = $t }
    foreach ($t in $Truoc) {
        if (-not $bang.ContainsKey($t.ten)) { return "thiếu tệp $($t.ten)" }
        $s = $bang[$t.ten]
        if ([long]$t.kichThuoc -ne [long]$s.kichThuoc) { return "khác kích thước $($t.ten)" }
        if ($t.sha256 -ne $s.sha256) { return "khác SHA256 $($t.ten)" }
    }
    return ""
}

function Copy-ThuMuc([string] $Nguon, [string] $Dich, $Tep, $ThuMuc) {
    [IO.Directory]::CreateDirectory($Dich) | Out-Null
    foreach ($d in @($ThuMuc)) { [IO.Directory]::CreateDirectory([IO.Path]::Combine($Dich, $d)) | Out-Null }
    foreach ($t in @($Tep)) { [IO.File]::Copy([IO.Path]::Combine($Nguon, $t.ten), [IO.Path]::Combine($Dich, $t.ten), $false) }
}

function Assert-ChoTrong([string] $ThuMuc, [long] $Can) {
    $trong = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($ThuMuc)).AvailableFreeSpace
    if ($ChoTrongThu -ge 0) { $trong = $ChoTrongThu }
    $can = $Can + 50MB
    if ($trong -lt $can) { Dung ("Ổ đĩa chứa $ThuMuc thiếu chỗ trống: cần {0:N0} MB, còn {1:N0} MB." -f ($can / 1MB), ($trong / 1MB)) }
}

# HEAD giữ head.lock suốt lúc chạy. Mở được tệp khóa nghĩa là HEAD đang đóng, và khi còn giữ thì HEAD không mở lên được.
function Enter-Khoa([string] $ThuMuc) {
    if (-not (Test-Path -LiteralPath $ThuMuc -PathType Container)) { return $null }
    $tep = Join-Path $ThuMuc $TepKhoa
    $moi = -not (Test-Path -LiteralPath $tep)
    try { $luong = [IO.File]::Open($tep, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::Read, [IO.FileShare]::Read) }
    catch [IO.IOException] { Dung "HEAD đang mở. Hãy tự đóng HEAD (đóng cửa sổ HEAD), rồi chạy lại lệnh này." }
    return [pscustomobject]@{ luong = $luong; tep = $tep; moi = $moi }
}

function Exit-Khoa($Khoa) {
    if ($null -eq $Khoa) { return }
    $Khoa.luong.Dispose()
    if ($Khoa.moi) { [IO.File]::Delete($Khoa.tep) }
}

function Assert-KhongChay([string[]] $Tep) {
    foreach ($p in @(Get-Process)) {
        $duong = $null
        try { $duong = $p.Path } catch { $duong = $null }
        if ($duong -and (@($Tep | Where-Object { $_ -and $_.Equals($duong, [StringComparison]::OrdinalIgnoreCase) }).Count -gt 0)) {
            Dung "HEAD đang mở ($duong). Hãy tự đóng HEAD, rồi chạy lại lệnh này."
        }
    }
}

# Bản sao lưu đúng do cai-dat-thu.ps1 tạo và còn nguyên từng tệp thì trả về phần mô tả, không thì dừng.
function Assert-BanSaoLuu([string] $ThuMuc) {
    $tepMoTaDu = Join-Path $ThuMuc $TepMoTa
    if (-not (Test-Path -LiteralPath $tepMoTaDu -PathType Leaf)) { Dung "$ThuMuc không phải bản sao lưu do cai-dat-thu.ps1 tạo." }
    try { $m = ConvertFrom-Json ([IO.File]::ReadAllText($tepMoTaDu)) } catch { Dung "Không đọc được $tepMoTaDu." }
    $co = @($m.PSObject.Properties | ForEach-Object { $_.Name })
    foreach ($x in @("taoBoi", "phienBan", "luc", "thuMucDuLieu", "coDuLieu", "tep", "thuMucCon", "tepHeadCu", "tepHeadMoi", "loiTat", "coLoiTat")) {
        if ($co -notcontains $x) { Dung "Bản sao lưu thiếu thông tin: $x." }
    }
    if ($m.taoBoi -ne "HEAD cai-dat-thu.ps1" -or $m.phienBan -ne $PhienBanSaoLuu) { Dung "$ThuMuc không phải bản sao lưu do cai-dat-thu.ps1 tạo." }
    if ($m.coDuLieu) {
        $nguon = Join-Path $ThuMuc "du-lieu"
        if (-not (Test-Path -LiteralPath $nguon -PathType Container)) { Dung "Bản sao lưu thiếu thư mục du-lieu." }
        $khac = Compare-DanhSach $m.tep (Get-DanhSachTep $nguon)
        if ($khac) { Dung "Bản sao lưu bị hỏng: $khac." }
    }
    if ($m.tepHeadCu) {
        $exe = Join-Path $ThuMuc "HEAD-cu.exe"
        if (-not (Test-Path -LiteralPath $exe -PathType Leaf) -or (Get-Bam $exe) -ne $m.tepHeadCu.sha256) { Dung "Tệp HEAD cũ trong bản sao lưu bị thiếu hoặc hỏng." }
    }
    if ($m.coLoiTat -and -not (Test-Path -LiteralPath (Join-Path $ThuMuc "HEAD-cu.lnk") -PathType Leaf)) { Dung "Bản sao lưu thiếu lối tắt cũ." }
    return $m
}
#endregion

# WScript.Shell làm hỏng tên có dấu tiếng Việt, nên tạo lối tắt bằng IShellLinkW.
function New-LoiTat([string] $Tep, [string] $Dich) {
    if (-not ("HeadCaiDat.LoiTat" -as [type])) {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
namespace HeadCaiDat {
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW {
        void GetPath(IntPtr file, int max, IntPtr data, uint flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription(IntPtr name, int max);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory(IntPtr dir, int max);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments(IntPtr args, int max);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int cmd);
        void SetShowCmd(int cmd);
        void GetIconLocation(IntPtr path, int max, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr window, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }
    public static class LoiTat {
        public static void Tao(string tep, string dich, string thuMuc) {
            var link = (IShellLinkW)new ShellLink();
            link.SetPath(dich);
            link.SetWorkingDirectory(thuMuc);
            link.SetDescription("HEAD");
            ((IPersistFile)link).Save(tep, true);
        }
    }
}
"@
    }
    [HeadCaiDat.LoiTat]::Tao($Tep, $Dich, (Split-Path -Parent $Dich))
}

# Tệp HEAD còn sót của lần cài trước chỉ được xóa khi một bản sao lưu còn nguyên đang giữ đúng tệp đó.
function Test-CoTrongSaoLuu([string] $Tep) {
    $bam = Get-Bam $Tep
    foreach ($d in @(Get-ChildItem -LiteralPath $ThuMucSaoLuu -Directory | Where-Object { $_.Name -notlike "*.dang-lam" })) {
        try {
            $exe = Join-Path $d.FullName "HEAD-cu.exe"
            if (-not (Test-Path -LiteralPath $exe -PathType Leaf) -or (Get-Bam $exe) -ne $bam) { continue }
            if ((Assert-BanSaoLuu $d.FullName).tepHeadCu) { return $true }
        }
        catch { $script:dungRo = $false }
    }
    return $false
}

$khoa = $null
$tam = $null
$trangThai = @{ daDoi = $false; daTaoLoiTat = $false }
$dich = ""; $dichCu = ""; $dichMoi = ""; $loiTat = ""; $banSao = ""
try {
    $TepMoi = Get-DuongDanDu $TepMoi
    $ThuMucDuLieu = Get-DuongDanDu $ThuMucDuLieu
    $ThuMucCai = Get-DuongDanDu $ThuMucCai
    $ThuMucSaoLuu = Get-DuongDanDu $ThuMucSaoLuu
    $ThuMucLoiTat = Get-DuongDanDu $ThuMucLoiTat
    $dich = Join-Path $ThuMucCai "HEAD.exe"
    $loiTat = Join-Path $ThuMucLoiTat "HEAD.lnk"

    # 1. Tệp mới đúng SHA256.
    $SHA256 = $SHA256.Trim().ToLowerInvariant()
    if ($SHA256 -notmatch '^[0-9a-f]{64}$') { Dung "SHA256 mong đợi phải đủ 64 ký tự 0-9, a-f." }
    if (-not (Test-Path -LiteralPath $TepMoi -PathType Leaf)) { Dung "Không thấy tệp HEAD mới: $TepMoi" }
    $bamMoi = Get-Bam $TepMoi
    if ($bamMoi -ne $SHA256) { Dung "Tệp HEAD mới sai SHA256. Mong đợi $SHA256, thực tế $bamMoi. Không cài tệp này." }
    Write-Host "1. Tệp mới đúng SHA256."

    # 2. HEAD đang đóng.
    $quay = Join-Path $PSScriptRoot "quay-ve.ps1"
    if (-not (Test-Path -LiteralPath $quay -PathType Leaf)) { Dung "Thiếu quay-ve.ps1 cạnh tập lệnh này." }
    foreach ($cap in @(@($ThuMucSaoLuu, $ThuMucDuLieu), @($ThuMucDuLieu, $ThuMucSaoLuu), @($ThuMucCai, $ThuMucDuLieu), @($ThuMucDuLieu, $ThuMucCai), @($ThuMucSaoLuu, $ThuMucCai))) {
        if (Test-NamTrong $cap[0] $cap[1]) { Dung "Thư mục $($cap[0]) không được nằm trong $($cap[1])." }
    }
    if ($TepHeadCu) {
        $TepHeadCu = Get-DuongDanDu $TepHeadCu
        if (-not (Test-Path -LiteralPath $TepHeadCu -PathType Leaf)) { Dung "Không thấy tệp HEAD cũ: $TepHeadCu" }
        if (-not $TepHeadCu.Equals($dich, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $dich)) { Dung "Đã có $dich nhưng -TepHeadCu chỉ tệp khác. Chọn -ThuMucCai khác hoặc bỏ -TepHeadCu." }
    }
    elseif (Test-Path -LiteralPath $dich -PathType Leaf) { $TepHeadCu = $dich }
    if ($TepHeadCu -and $TepMoi.Equals($TepHeadCu, [StringComparison]::OrdinalIgnoreCase)) { Dung "Tệp mới và tệp HEAD cũ là một." }
    $coDuLieu = Test-Path -LiteralPath $ThuMucDuLieu -PathType Container
    if ($coDuLieu -and -not $TepHeadCu -and -not $KhongCoTepCu) { Dung "Máy có dữ liệu HEAD nhưng không thấy tệp HEAD cũ. Chỉ tệp đó bằng -TepHeadCu, hoặc thêm -KhongCoTepCu nếu không còn." }
    Assert-KhongChay @($TepHeadCu, $dich)
    $khoa = Enter-Khoa $ThuMucDuLieu
    Write-Host "2. HEAD đang đóng."

    $buoc = "sao lưu"
    # 3. Sao lưu vào thư mục tạm, so từng tệp, rồi mới đổi sang tên có ngày giờ.
    $tep = @(); $thuMucCon = @()
    if ($coDuLieu) { $tep = Get-DanhSachTep $ThuMucDuLieu; $thuMucCon = Get-DanhSachThuMuc $ThuMucDuLieu }
    $can = [long]0
    foreach ($t in $tep) { $can += $t.kichThuoc }
    $thongTinCu = $null
    if ($TepHeadCu) {
        $thongTinCu = [pscustomobject]@{ duongDan = $TepHeadCu; kichThuoc = [long](Get-Item -LiteralPath $TepHeadCu).Length; sha256 = (Get-Bam $TepHeadCu) }
        $can += $thongTinCu.kichThuoc
    }
    Assert-ChoTrong $ThuMucSaoLuu $can
    Assert-ChoTrong $ThuMucCai ((Get-Item -LiteralPath $TepMoi).Length)
    $gio = Get-Date -Format "yyyy-MM-dd_HHmmss"
    $banSao = Join-Path $ThuMucSaoLuu $gio
    if (Test-Path -LiteralPath $banSao) { Dung "Đã có bản sao lưu $banSao. Chờ một giây rồi chạy lại." }
    $tam = "$banSao.dang-lam"
    [IO.Directory]::CreateDirectory($tam) | Out-Null
    if ($coDuLieu) {
        $noi = Join-Path $tam "du-lieu"
        Copy-ThuMuc $ThuMucDuLieu $noi $tep $thuMucCon
        $khac = Compare-DanhSach $tep (Get-DanhSachTep $noi)
        if ($khac) { Dung "Bản sao lưu không khớp dữ liệu: $khac." }
        $khac = Compare-DanhSach $tep (Get-DanhSachTep $ThuMucDuLieu)
        if ($khac) { Dung "Dữ liệu đổi trong lúc sao lưu: $khac." }
    }
    if ($thongTinCu) {
        $noi = Join-Path $tam "HEAD-cu.exe"
        [IO.File]::Copy($TepHeadCu, $noi, $false)
        if ((Get-Item -LiteralPath $noi).Length -ne $thongTinCu.kichThuoc -or (Get-Bam $noi) -ne $thongTinCu.sha256) { Dung "Bản sao lưu tệp HEAD cũ không khớp." }
    }
    $coLoiTat = Test-Path -LiteralPath $loiTat -PathType Leaf
    if ($coLoiTat) { [IO.File]::Copy($loiTat, (Join-Path $tam "HEAD-cu.lnk"), $false) }
    [IO.File]::Copy($quay, (Join-Path $tam "quay-ve.ps1"), $false)
    $moTa = [pscustomobject]@{
        taoBoi = "HEAD cai-dat-thu.ps1"; phienBan = $PhienBanSaoLuu; luc = $gio
        thuMucDuLieu = $ThuMucDuLieu; coDuLieu = $coDuLieu; tep = @($tep); thuMucCon = @($thuMucCon)
        tepHeadCu = $thongTinCu; tepHeadMoi = [pscustomobject]@{ duongDan = $dich; sha256 = $bamMoi }
        loiTat = $loiTat; coLoiTat = $coLoiTat
    }
    [IO.File]::WriteAllText((Join-Path $tam $TepMoTa), (ConvertTo-Json $moTa -Depth 5), [Text.UTF8Encoding]::new($false))
    [IO.Directory]::Move($tam, $banSao)
    $tam = $null
    Write-Host "3. Đã sao lưu $(@($tep).Count) tệp dữ liệu, so khớp từng tệp."

    $buoc = "đặt bản mới"
    # 4. Đặt bản mới, tạo lối tắt. Bản cũ ở cùng chỗ được giữ tên khác cho tới khi xong mọi bước.
    [IO.Directory]::CreateDirectory($ThuMucCai) | Out-Null
    $dichMoi = "$dich.moi"; $dichCu = "$dich.cu"
    foreach ($t in @($dichMoi, $dichCu)) {
        if (-not (Test-Path -LiteralPath $t)) { continue }
        if ($t -ne $dichCu -or -not (Test-Path -LiteralPath $t -PathType Leaf) -or -not (Test-CoTrongSaoLuu $t)) { Dung "Còn tệp của lần cài trước: $t. Kiểm tra rồi chuyển đi nơi khác." }
        $buoc = "dọn tệp HEAD cũ của lần cài trước ($t)"
        [IO.File]::Delete($t)
        Write-Host "   Đã dọn tệp HEAD cũ của lần cài trước, bản sao lưu đang giữ tệp này: $t"
        $buoc = "đặt bản mới"
    }
    [IO.File]::Copy($TepMoi, $dichMoi, $false)
    if ((Get-Bam $dichMoi) -ne $SHA256) { Dung "Tệp HEAD mới chép sang nơi cài không khớp SHA256." }
    if (Test-Path -LiteralPath $dich) { [IO.File]::Move($dich, $dichCu) }
    $trangThai.daDoi = $true
    [IO.File]::Move($dichMoi, $dich)
    [IO.Directory]::CreateDirectory($ThuMucLoiTat) | Out-Null
    $trangThai.daTaoLoiTat = $true
    $buoc = "tạo lối tắt"
    New-LoiTat $loiTat $dich
    $trangThai.daDoi = $false; $trangThai.daTaoLoiTat = $false
    # Từ đây bản mới đã cài xong. Dọn không được thì chỉ cảnh báo.
    $canhBao = @()
    try { if (Test-Path -LiteralPath $dichCu) { [IO.File]::Delete($dichCu) } }
    catch { $canhBao += "chưa xóa được tệp HEAD cũ: $dichCu. Bản sao lưu đã giữ tệp này; lần cài sau sẽ tự dọn." }
    try { Exit-Khoa $khoa } catch { $canhBao += "chưa xóa được tệp khóa: $($khoa.tep)." }
    $khoa = $null

    Write-Host "4. Đã đặt bản mới: $dich"
    Write-Host "   Lối tắt: $loiTat"
    if ($TepHeadCu -and -not $TepHeadCu.Equals($dich, [StringComparison]::OrdinalIgnoreCase)) {
        Write-Host "   Bản cũ vẫn ở $TepHeadCu. Đừng mở bản cũ trên dữ liệu đã dùng với bản mới; muốn dùng lại thì chạy lệnh quay về."
    }
    foreach ($x in $canhBao) { Write-Host "CẢNH BÁO: bản mới đã cài xong, nhưng $x" }
    if ($coDuLieu) {
        Write-Host ""
        Write-Host "Việc cần làm sau khi cài: nếu HEAD báo có hai số người nhiễm ước tính khác nhau, mở Báo cáo, vào Chỉ tiêu và số ước tính,"
        Write-Host "rồi bấm `"Giữ số này`" ở số đúng. Trong lúc chờ chọn, 95 thứ nhất để trống."
        Write-Host "Trước khi chọn, cả hai số vẫn còn trong máy. Sau khi chọn, số kia bị thay và chỉ còn trong bản sao lưu."
    }
    Write-Host ""
    Write-Host "Bản sao lưu: $banSao"
    Write-Host "Quay về bản cũ, dữ liệu trở lại như lúc $gio (đóng HEAD trước khi chạy):"
    Write-Host "powershell -ExecutionPolicy Bypass -File `"$(Join-Path $banSao 'quay-ve.ps1')`""
    Write-Host "Nếu lệnh bị ngắt giữa chừng, đừng mở HEAD và đừng tạo tài khoản mới. Chạy lại đúng lệnh này."
    exit 0
}
catch {
    $loi = Get-LyDo $_
    # Trả tệp HEAD cũ và lối tắt về như trước.
    try {
        if ($trangThai.daDoi) {
            if (Test-Path -LiteralPath $dichCu) {
                if (Test-Path -LiteralPath $dich) { [IO.File]::Delete($dich) }
                [IO.File]::Move($dichCu, $dich)
            }
            elseif ((Test-Path -LiteralPath $dich) -and -not (Test-Path -LiteralPath $dichMoi)) { [IO.File]::Delete($dich) }
        }
        if ($trangThai.daTaoLoiTat) {
            $luu = Join-Path $banSao "HEAD-cu.lnk"
            if (Test-Path -LiteralPath $luu) {
                if (-not (Test-Path -LiteralPath $loiTat) -or (Get-Bam $luu) -ne (Get-Bam $loiTat)) { [IO.File]::Copy($luu, $loiTat, $true) }
            }
            elseif (Test-Path -LiteralPath $loiTat -PathType Leaf) { [IO.File]::Delete($loiTat) }
        }
    }
    catch { Write-Host "Chưa trả lại hết: $($_.Exception.Message). Bản cũ còn trong $banSao." }
    try {
        if ($dichMoi -and $loi -notlike "Còn tệp của lần cài trước*" -and (Test-Path -LiteralPath $dichMoi)) { [IO.File]::Delete($dichMoi) }
        if ($tam -and (Test-Path -LiteralPath $tam)) { [IO.Directory]::Delete($tam, $true) }
    }
    catch { Write-Host "Chưa dọn hết: $($_.Exception.Message)" }
    try { Exit-Khoa $khoa } catch { Write-Host "Chưa nhả khóa: $($_.Exception.Message)" }
    Write-Host "DỪNG: $loi"
    Write-Host "Chưa cài bản mới. Dữ liệu và bản HEAD cũ giữ nguyên."
    exit 1
}
