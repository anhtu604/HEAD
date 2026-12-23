<#
.SYNOPSIS
  Quay về bản HEAD cũ từ bản sao lưu do cai-dat-thu.ps1 tạo.

.DESCRIPTION
  Kiểm bản sao lưu; dừng nếu HEAD đang mở; chép bản sao ra cạnh thư mục dữ liệu và so từng tệp; đổi tên thư mục dữ liệu hiện tại
  để giữ lại; đặt dữ liệu cũ, tệp HEAD cũ và lối tắt cũ về chỗ. Không xóa dữ liệu nào. Lỗi thì mọi thứ trở lại như trước khi chạy.

  Chạy được bằng Windows PowerShell 5.1 và PowerShell 7.

.PARAMETER BanSaoLuu
  Thư mục sao lưu. Mặc định là thư mục chứa tập lệnh này, vì cai-dat-thu.ps1 chép tập lệnh vào từng bản sao lưu.

.PARAMETER ChoTrongThu
  Chỉ dùng để thử: giả số byte còn trống của ổ đĩa.
#>
[CmdletBinding()]
param(
    [string] $BanSaoLuu = "",
    [long] $ChoTrongThu = -1
)

#region Phần chung của cai-dat-thu.ps1 và quay-ve.ps1 (hai bản phải giống hệt nhau; tools/ci/thu-cai-dat.ps1 kiểm)
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$PhienBanSaoLuu = 1
$TepMoTa = "sao-luu.json"
$TepKhoa = "head.lock"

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

# Mọi tệp trong thư mục: đường dẫn tương đối, kích thước, SHA256. Bỏ head.lock: tệp khóa rỗng, HEAD tự tạo lại.
function Get-DanhSachTep([string] $ThuMuc) {
    $ds = @()
    foreach ($m in @(Get-ChildItem -LiteralPath $ThuMuc -Recurse -Force)) {
        if ($m.Attributes -band [IO.FileAttributes]::ReparsePoint) { Dung "Có liên kết trong thư mục, không sao lưu được: $($m.FullName)" }
        if ($m.PSIsContainer) { continue }
        $ten = $m.FullName.Substring($ThuMuc.Length + 1).Replace('\', '/')
        if ($ten -eq $TepKhoa) { continue }
        $ds += [pscustomobject]@{ ten = $ten; kichThuoc = [long]$m.Length; sha256 = (Get-Bam $m.FullName) }
    }
    return , @($ds | Sort-Object -Property ten)
}

function Get-DanhSachThuMuc([string] $ThuMuc) {
    return , @(Get-ChildItem -LiteralPath $ThuMuc -Recurse -Force -Directory | ForEach-Object { $_.FullName.Substring($ThuMuc.Length + 1).Replace('\', '/') } | Sort-Object)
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
#endregion

# Mỗi lần đổi tên hoặc đặt tệp được ghi lại, để lỗi giữa chừng thì làm ngược.
$daLam = New-Object System.Collections.ArrayList
function Move-Muc([string] $Tu, [string] $Den) {
    if (Test-Path -LiteralPath $Den) { Dung "Đã có $Den." }
    if (Test-Path -LiteralPath $Tu -PathType Container) { [IO.Directory]::Move($Tu, $Den) } else { [IO.File]::Move($Tu, $Den) }
    [void]$daLam.Add(@($Tu, $Den))
}

$khoa = $null
$tam = $null
$tepTam = @()
try {
    # 1. Bản sao lưu đúng do cai-dat-thu.ps1 tạo và còn nguyên.
    # Không đặt mặc định ở param: PowerShell 5.1 chạy bằng -File thì $PSScriptRoot ở đó còn trống.
    if (-not $BanSaoLuu) { $BanSaoLuu = $PSScriptRoot }
    $BanSaoLuu = Get-DuongDanDu $BanSaoLuu
    $tepMoTaDu = Join-Path $BanSaoLuu $TepMoTa
    if (-not (Test-Path -LiteralPath $tepMoTaDu -PathType Leaf)) { Dung "$BanSaoLuu không phải bản sao lưu do cai-dat-thu.ps1 tạo." }
    try { $m = ConvertFrom-Json ([IO.File]::ReadAllText($tepMoTaDu)) } catch { Dung "Không đọc được $tepMoTaDu." }
    $co = @($m.PSObject.Properties | ForEach-Object { $_.Name })
    foreach ($can in @("taoBoi", "phienBan", "luc", "thuMucDuLieu", "coDuLieu", "tep", "thuMucCon", "tepHeadCu", "tepHeadMoi", "loiTat", "coLoiTat")) {
        if ($co -notcontains $can) { Dung "Bản sao lưu thiếu thông tin: $can." }
    }
    if ($m.taoBoi -ne "HEAD cai-dat-thu.ps1" -or $m.phienBan -ne $PhienBanSaoLuu) { Dung "$BanSaoLuu không phải bản sao lưu do cai-dat-thu.ps1 tạo." }
    $duLieu = $m.thuMucDuLieu
    $nguon = Join-Path $BanSaoLuu "du-lieu"
    $can = [long]0
    if ($m.coDuLieu) {
        if (-not (Test-Path -LiteralPath $nguon -PathType Container)) { Dung "Bản sao lưu thiếu thư mục du-lieu." }
        $khac = Compare-DanhSach $m.tep (Get-DanhSachTep $nguon)
        if ($khac) { Dung "Bản sao lưu bị hỏng: $khac." }
        foreach ($t in @($m.tep)) { $can += $t.kichThuoc }
    }
    $exeLuu = Join-Path $BanSaoLuu "HEAD-cu.exe"
    if ($m.tepHeadCu) {
        if (-not (Test-Path -LiteralPath $exeLuu -PathType Leaf) -or (Get-Bam $exeLuu) -ne $m.tepHeadCu.sha256) { Dung "Tệp HEAD cũ trong bản sao lưu bị thiếu hoặc hỏng." }
    }
    if ($m.coLoiTat -and -not (Test-Path -LiteralPath (Join-Path $BanSaoLuu "HEAD-cu.lnk") -PathType Leaf)) { Dung "Bản sao lưu thiếu lối tắt cũ." }
    Write-Host "1. Bản sao lưu lúc $($m.luc) còn nguyên."

    # 2. HEAD đang đóng.
    $exeMoi = $m.tepHeadMoi.duongDan
    $exeCu = ""
    if ($m.tepHeadCu) { $exeCu = $m.tepHeadCu.duongDan }
    Assert-KhongChay @($exeMoi, $exeCu)
    $khoa = Enter-Khoa $duLieu
    Write-Host "2. HEAD đang đóng."

    $buoc = "chép bản sao lưu ra"
    # 3. Chép ra cạnh chỗ cần đặt và so từng tệp, trước khi đụng tới dữ liệu hiện tại.
    $gio = Get-Date -Format "yyyy-MM-dd_HHmmss"
    $duoi = "truoc-quay-ve-$gio"
    if ($m.coDuLieu) {
        Assert-ChoTrong $duLieu $can
        $tam = "$duLieu.dang-khoi-phuc-$gio"
        Copy-ThuMuc $nguon $tam $m.tep $m.thuMucCon
        $khac = Compare-DanhSach $m.tep (Get-DanhSachTep $tam)
        if ($khac) { Dung "Dữ liệu chép ra không khớp bản sao lưu: $khac." }
    }
    $datExe = ""
    if ($exeCu -and -not ((Test-Path -LiteralPath $exeCu -PathType Leaf) -and (Get-Bam $exeCu) -eq $m.tepHeadCu.sha256)) {
        [IO.Directory]::CreateDirectory((Split-Path -Parent $exeCu)) | Out-Null
        $datExe = "$exeCu.dang-khoi-phuc-$gio"
        $tepTam += $datExe
        [IO.File]::Copy($exeLuu, $datExe, $false)
        if ((Get-Bam $datExe) -ne $m.tepHeadCu.sha256) { Dung "Tệp HEAD cũ chép ra không khớp." }
    }
    $datLoiTat = ""
    if ($m.coLoiTat) {
        [IO.Directory]::CreateDirectory((Split-Path -Parent $m.loiTat)) | Out-Null
        $datLoiTat = "$($m.loiTat).dang-khoi-phuc-$gio"
        $tepTam += $datLoiTat
        [IO.File]::Copy((Join-Path $BanSaoLuu "HEAD-cu.lnk"), $datLoiTat, $false)
    }

    $buoc = "đặt bản cũ về chỗ"
    # 4. Đổi tên để giữ lại những gì đang có, rồi đặt bản cũ vào. Nhả khóa vì Windows không đổi tên thư mục còn tệp đang mở.
    Exit-Khoa $khoa; $khoa = $null
    $giuDuLieu = ""
    if (Test-Path -LiteralPath $duLieu -PathType Container) {
        $giuDuLieu = "$duLieu.$duoi"
        try { Move-Muc $duLieu $giuDuLieu }
        catch [IO.IOException] { Dung "Không đổi tên được thư mục dữ liệu vì có chương trình đang mở tệp bên trong. Đóng chương trình đó rồi chạy lại." }
    }
    if ($m.coDuLieu) { Move-Muc $tam $duLieu }
    if ((Test-Path -LiteralPath $exeMoi -PathType Leaf) -and ($datExe -or -not $exeMoi.Equals($exeCu, [StringComparison]::OrdinalIgnoreCase))) { Move-Muc $exeMoi "$exeMoi.$duoi" }
    if ($datExe) {
        if (Test-Path -LiteralPath $exeCu) { Move-Muc $exeCu "$exeCu.$duoi" }
        Move-Muc $datExe $exeCu
    }
    if (Test-Path -LiteralPath $m.loiTat -PathType Leaf) { Move-Muc $m.loiTat "$($m.loiTat).$duoi" }
    if ($datLoiTat) { Move-Muc $datLoiTat $m.loiTat }

    if ($m.coDuLieu) {
        $khac = Compare-DanhSach $m.tep (Get-DanhSachTep $duLieu)
        if ($khac) { Dung "Dữ liệu sau khi đặt về không khớp bản sao lưu: $khac." }
        Write-Host "3. Dữ liệu đã trở lại như lúc $($m.luc), khớp $(@($m.tep).Count) tệp: $duLieu"
    }
    else { Write-Host "3. Lúc sao lưu máy chưa có dữ liệu HEAD, nên không có dữ liệu để đặt về." }
    if ($exeCu) { Write-Host "4. Tệp HEAD cũ: $exeCu" } else { Write-Host "4. Lúc sao lưu không có tệp HEAD cũ." }
    if ($giuDuLieu) {
        Write-Host "Dữ liệu nhập sau khi cài bản mới không có trong bản quay về."
        Write-Host "Thư mục đang giữ dữ liệu đó: $giuDuLieu"
    }
    # Lối tắt trỏ tới bản mới không còn dùng được; bản cũ của nó (nếu có) đã đặt về ở trên.
    $loiTatMoi = "$($m.loiTat).$duoi"
    if (Test-Path -LiteralPath $loiTatMoi -PathType Leaf) { [IO.File]::Delete($loiTatMoi) }
    exit 0
}
catch {
    $loi = Get-LyDo $_
    $sach = $true
    for ($i = $daLam.Count - 1; $i -ge 0; $i--) {
        $tu, $den = $daLam[$i]
        try { if (Test-Path -LiteralPath $den -PathType Container) { [IO.Directory]::Move($den, $tu) } else { [IO.File]::Move($den, $tu) } }
        catch { $sach = $false; Write-Host "Chưa trả được $den về $tu`: $($_.Exception.Message)" }
    }
    try {
        foreach ($t in $tepTam) { if ($sach -and (Test-Path -LiteralPath $t)) { [IO.File]::Delete($t) } }
        foreach ($t in @($tam)) { if ($sach -and $t -and (Test-Path -LiteralPath $t)) { [IO.Directory]::Delete($t, $true) } }
    }
    catch { Write-Host "Chưa dọn hết: $($_.Exception.Message)" }
    try { Exit-Khoa $khoa } catch { Write-Host "Chưa nhả khóa: $($_.Exception.Message)" }
    Write-Host "DỪNG: $loi"
    if ($sach) { Write-Host "Chưa quay về. Dữ liệu và bản HEAD hiện tại giữ nguyên." } else { Write-Host "Không xóa gì. Dữ liệu nằm ở các đường dẫn nêu trên và trong $BanSaoLuu." }
    exit 1
}
