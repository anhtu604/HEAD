<#
.SYNOPSIS
  Thử build/cai-dat-thu.ps1 và build/quay-ve.ps1 trong thư mục giả. Không đụng %LOCALAPPDATA%\HEAD của máy.

.DESCRIPTION
  Hồ sơ giả là tests/Head.App.Tests/Fixtures/head-2.0.3, "tệp HEAD" là tệp giả, đường dẫn có dấu cách, ngoặc và tiếng Việt.
  Sau mỗi lỗi, so từng tệp ở nơi để dữ liệu, bản cài và lối tắt với lúc trước khi chạy. Có một ca hỏng thì mã thoát là 1.

.PARAMETER Shell
  Chương trình chạy hai tập lệnh: powershell (Windows PowerShell 5.1) hoặc pwsh.

.PARAMETER KetQua
  Thư mục để nhật ký.

.PARAMETER Head
  HEAD.exe thật đã dựng, để thử trường hợp HEAD đang mở. Bỏ trống thì chỉ thử bằng tệp khóa.

.PARAMETER DiaNho
  Thư mục trên một ổ rất nhỏ, để bản sao lưu hết chỗ giữa chừng. Bỏ trống trên Windows thì tự tạo ổ ảo 16 MB (cần quyền quản trị).
#>
param([string] $Shell = "powershell", [Parameter(Mandatory = $true)] [string] $KetQua, [string] $Head = "", [string] $DiaNho = "")

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$goc = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$onWindows = ($PSVersionTable.PSEdition -eq "Desktop") -or $IsWindows
$cai = Join-Path $goc "build/cai-dat-thu.ps1"
$ho = Join-Path $goc "tests/Head.App.Tests/Fixtures/head-2.0.3"
[IO.Directory]::CreateDirectory($KetQua) | Out-Null
$KetQua = (Resolve-Path -LiteralPath $KetQua).Path
$tamGoc = Join-Path ([IO.Path]::GetTempPath()) ("Thử cài đặt [HEAD] " + [Guid]::NewGuid().ToString("N").Substring(0, 8))
$nhatKy = New-Object System.Collections.ArrayList
$hong = 0
$so = 0

function Write-NhatKy([string] $Dong) { Write-Host $Dong; [void]$nhatKy.Add($Dong) }

# Ảnh chụp độc lập với hai tập lệnh: mọi thư mục và tệp (kể cả head.lock), kích thước, SHA256.
function Get-Anh([string[]] $ThuMuc) {
    $dong = @()
    foreach ($t in $ThuMuc) {
        if (-not (Test-Path -LiteralPath $t)) { $dong += "$t : không có"; continue }
        foreach ($m in @(Get-ChildItem -LiteralPath $t -Recurse -Force)) {
            if ($m.PSIsContainer) { $dong += "$($m.FullName)/" } else { $dong += "$($m.FullName) $($m.Length) $((Get-FileHash -LiteralPath $m.FullName -Algorithm SHA256).Hash)" }
        }
    }
    return ($dong | Sort-Object) -join "`n"
}

function New-Canh([switch] $ChuaCai, [switch] $CuNoiKhac) {
    $script:so++
    $r = Join-Path $tamGoc "ca $so"
    $c = [pscustomobject]@{
        goc = $r; duLieu = (Join-Path $r "Dữ liệu người dùng/HEAD"); cai = (Join-Path $r "Chương trình/HEAD"); luu = (Join-Path $r "Bản sao lưu")
        loiTat = (Join-Path $r "Màn hình nền"); moi = (Join-Path $r "Tải về/HEAD bản mới.exe"); cu = ""; sha = ""
    }
    foreach ($d in @("Dữ liệu người dùng", "Chương trình", "Màn hình nền", "Tải về")) { [IO.Directory]::CreateDirectory((Join-Path $r $d)) | Out-Null }
    [IO.File]::WriteAllText($c.moi, "HEAD giả bản mới $so")
    $c.sha = (Get-FileHash -LiteralPath $c.moi -Algorithm SHA256).Hash
    if (-not $ChuaCai) {
        [IO.Directory]::CreateDirectory((Join-Path $c.duLieu "backup/Thư mục trống")) | Out-Null
        [IO.File]::Copy((Join-Path $ho "head.db"), (Join-Path $c.duLieu "head.db"))
        [IO.File]::Copy((Join-Path $ho "keystore.json"), (Join-Path $c.duLieu "keystore.json"))
        [IO.File]::WriteAllText((Join-Path $c.duLieu "backup/Bản cũ [1].db"), "sao lưu giả")
        [IO.File]::WriteAllText((Join-Path $c.duLieu "rỗng.txt"), "")
        # Chỉ webview-tmp ở gốc bị bỏ qua; thư mục cùng tên nằm sâu hơn vẫn phải được sao lưu.
        [IO.Directory]::CreateDirectory((Join-Path $c.duLieu "backup/webview-tmp")) | Out-Null
        [IO.File]::WriteAllText((Join-Path $c.duLieu "backup/webview-tmp/giữ.txt"), "phải sao lưu")
        # Dấu phiên bản và bản cũ do HEAD tự giữ lại (QĐ-T93) cũng phải được sao lưu và trả về nguyên vẹn.
        [IO.File]::WriteAllText((Join-Path $c.duLieu "phien-ban.json"), "dấu phiên bản giả")
        [IO.Directory]::CreateDirectory((Join-Path $c.duLieu "backup/ban-cu/2.0.3-20261228T094500Z/du-lieu")) | Out-Null
        [IO.File]::WriteAllText((Join-Path $c.duLieu "backup/ban-cu/2.0.3-20261228T094500Z/du-lieu/head.db"), "bản lưu giả")
        [IO.File]::WriteAllText((Join-Path $c.loiTat "HEAD.lnk"), "lối tắt cũ giả")
        $c.cu = Join-Path $c.cai "HEAD.exe"
        if ($CuNoiKhac) { $c.cu = Join-Path $r "Tải về/HEAD_2.0.3.exe" }
        [IO.Directory]::CreateDirectory((Split-Path -Parent $c.cu)) | Out-Null
        [IO.File]::WriteAllText($c.cu, "HEAD giả 2.0.3")
    }
    return $c
}

# Chạy một tập lệnh trong tiến trình riêng, trả mã thoát và chữ in ra.
function Invoke-Lenh([string] $Tep, [hashtable] $ThamSo) {
    $chay = Join-Path $tamGoc "chay.ps1"
    $dong = @('[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)', '$p = @{}')
    foreach ($k in $ThamSo.Keys) {
        if ($ThamSo[$k] -is [bool]) { $dong += "`$p['$k'] = `$$($ThamSo[$k])" } else { $dong += "`$p['$k'] = '$("$($ThamSo[$k])".Replace("'", "''"))'" }
    }
    $dong += "& '$($Tep.Replace("'", "''"))' @p"
    $dong += 'exit $LASTEXITCODE'
    [IO.File]::WriteAllText($chay, ($dong -join "`n"), [Text.UTF8Encoding]::new($true))
    $ErrorActionPreference = "Continue"
    $ra = @(& $Shell -NoProfile -ExecutionPolicy Bypass -File $chay 2>&1 | ForEach-Object { "$_" })
    return [pscustomobject]@{ ma = $LASTEXITCODE; chu = ($ra -join "`n") }
}

function Invoke-Cai($c, [hashtable] $Them = @{}) {
    $p = @{ TepMoi = $c.moi; SHA256 = $c.sha; ThuMucDuLieu = $c.duLieu; ThuMucCai = $c.cai; ThuMucSaoLuu = $c.luu; ThuMucLoiTat = $c.loiTat }
    foreach ($k in $Them.Keys) { $p[$k] = $Them[$k] }
    return Invoke-Lenh $cai $p
}

function Get-BanSao($c) { return @(Get-ChildItem -LiteralPath $c.luu -Directory)[0].FullName }

function Write-Ca([string] $Ten, [string[]] $Loi, $KetQuaLenh) {
    $loi = @($Loi | Where-Object { $_ })
    if ($loi.Count -eq 0) { Write-NhatKy "ĐẠT   $Ten" } else { $script:hong++; Write-NhatKy "HỎNG  $Ten"; foreach ($l in $loi) { Write-NhatKy "        $l" } }
    foreach ($d in $KetQuaLenh.chu.Split("`n")) { if ($d.Trim()) { Write-NhatKy ("        | " + $d.TrimEnd().Replace($tamGoc, "<thư mục thử>")) } }
}

function Test-Ma($k, [int] $Ma, [string] $Chu) {
    foreach ($xau in @("Chưa dọn hết", "Chưa trả", "Chưa nhả", "cannot be found")) { if ($k.chu.Contains($xau)) { "in: $xau" } }
    if ($k.ma -ne $Ma) { "mã thoát $($k.ma), cần $Ma" }
    if ($Chu -and -not $k.chu.Contains($Chu)) { "không in: $Chu" }
}

# Quay về xong phải nói rõ dữ liệu nhập sau khi cài không có trong bản quay về, và đang nằm ở thư mục nào. Bỏ dấu xuống dòng vì PowerShell có thể ngắt dòng dài.
function Test-GiuLai($k, [string] $ThuMuc) {
    $chu = $k.chu.Replace("`r", "").Replace("`n", "")
    foreach ($x in @("Dữ liệu nhập sau khi cài bản mới không có trong bản quay về.", "Thư mục đang giữ dữ liệu đó: $ThuMuc")) { if (-not $chu.Contains($x)) { "không in: $x" } }
}

# Cài xong trên máy đã có dữ liệu thì nhắc cách xử lý khi có hai số ước tính khác nhau; máy mới thì không.
function Test-NhacGiuSo($k, [bool] $Can) {
    $chu = $k.chu.Replace("`r", "").Replace("`n", "")
    foreach ($x in @("Việc cần làm sau khi cài", "mở Báo cáo, vào Chỉ tiêu và số ước tính", "bấm `"Giữ số này`"", "Trước khi chọn, cả hai số vẫn còn trong máy. Sau khi chọn, số kia bị thay và chỉ còn trong bản sao lưu.")) { if ($chu.Contains($x) -ne $Can) { "$(if ($Can) { 'không in' } else { 'in thừa' }): $x" } }
}

# Chạy lệnh cài phải lỗi: dữ liệu, bản cài, lối tắt, tệp tải về y nguyên và không để lại bản sao lưu làm dở.
function Test-CaiLoi([string] $Ten, $c, [string] $Chu, [hashtable] $Them = @{}, [scriptblock] $GiuMo = $null, [string] $Luu = "") {
    $noi = @($c.duLieu, $c.cai, $c.loiTat, (Join-Path $c.goc "Tải về"))
    $truoc = Get-Anh $noi
    $giu = $null
    if ($GiuMo) { $giu = & $GiuMo }
    try { $k = Invoke-Cai $c $Them } finally { if ($giu) { $giu.Dispose() } }
    $loi = @(Test-Ma $k 1 $Chu)
    if (-not $k.chu.Contains("DỪNG:")) { $loi += "không in DỪNG" }
    if ((Get-Anh $noi) -ne $truoc) { $loi += "dữ liệu hoặc bản cũ bị đổi" }
    if (-not $Luu) { $Luu = $c.luu }
    if ((Test-Path -LiteralPath $Luu) -and @(Get-ChildItem -LiteralPath $Luu -Filter "*.dang-lam").Count -gt 0) { $loi += "còn bản sao lưu làm dở" }
    Write-Ca $Ten $loi $k
}

# webview-tmp ở gốc dữ liệu, có một tệp để giữ và một tệp mà đường dẫn dài hơn 260 ký tự. PowerShell 5.1 không tạo thẳng được đường dẫn
# dài, nên tạo nhánh ở chỗ ngắn rồi chuyển vào.
function New-Webview($c) {
    $w = [pscustomobject]@{ goc = (Join-Path $c.duLieu "webview-tmp"); giu = ""; ngan = (Join-Path ([IO.Path]::GetTempPath()) ("w" + [Guid]::NewGuid().ToString("N").Substring(0, 6))); nhanh = ""; dai = 0 }
    $duoi = ("n" * 60), ("m" * 60) -join [IO.Path]::DirectorySeparatorChar
    [IO.Directory]::CreateDirectory((Join-Path $w.ngan $duoi)) | Out-Null
    [IO.File]::WriteAllText((Join-Path (Join-Path $w.ngan $duoi) "tệp dài.txt"), "nội dung dài")
    $cha = Join-Path $w.goc "phiên"
    while ($cha.Length -lt 200) { $cha = Join-Path $cha ("k" * [Math]::Max(1, [Math]::Min(40, 200 - $cha.Length))) }
    [IO.Directory]::CreateDirectory($cha) | Out-Null
    $w.giu = Join-Path $w.goc "phiên/Cookies"
    [IO.File]::WriteAllText($w.giu, "đang giữ")
    $w.nhanh = Join-Path $cha "x"
    [IO.Directory]::Move($w.ngan, $w.nhanh)
    $w.dai = ($w.nhanh + "/" + $duoi + "/tệp dài.txt").Length
    return $w
}

# Lấy nhánh dài ra, kiểm hai tệp còn nguyên rồi dọn webview-tmp của ca thử.
function Remove-Webview($w) {
    if (-not (Test-Path -LiteralPath $w.nhanh)) { return "webview-tmp bị mất hoặc bị chuyển đi" }
    [IO.Directory]::Move($w.nhanh, $w.ngan)
    $tep = Join-Path (Join-Path (Join-Path $w.ngan ("n" * 60)) ("m" * 60)) "tệp dài.txt"
    if (-not (Test-Path -LiteralPath $tep) -or [IO.File]::ReadAllText($tep) -ne "nội dung dài") { "tệp đường dẫn dài bị đổi" }
    if ([IO.File]::ReadAllText($w.giu) -ne "đang giữ") { "tệp đang giữ bị đổi" }
    [IO.Directory]::Delete($w.ngan, $true); [IO.Directory]::Delete($w.goc, $true)
}

function Open-Giu([string] $Tep, [IO.FileShare] $Chung) { return [IO.File]::Open($Tep, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, $Chung) }

# Mỗi tệp trong thư mục: đường dẫn tương đối và SHA256, bỏ head.lock ở gốc.
function Get-Bang([string] $ThuMuc) {
    $b = @{}
    if (Test-Path -LiteralPath $ThuMuc) {
        foreach ($t in @(Get-ChildItem -LiteralPath $ThuMuc -Recurse -Force | Where-Object { -not $_.PSIsContainer })) {
            $ten = $t.FullName.Substring($ThuMuc.Length + 1).Replace('\', '/')
            if ($ten -ne "head.lock") { $b[$ten] = (Get-FileHash -LiteralPath $t.FullName -Algorithm SHA256).Hash }
        }
    }
    return $b
}

function Copy-Cay([string] $Tu, [string] $Den) {
    [IO.Directory]::CreateDirectory($Den) | Out-Null
    foreach ($m in @(Get-ChildItem -LiteralPath $Tu -Force)) { if ($m.PSIsContainer) { Copy-Cay $m.FullName (Join-Path $Den $m.Name) } else { [IO.File]::Copy($m.FullName, (Join-Path $Den $m.Name)) } }
}

# Lệnh quay về bị tắt đột ngột sau từng bước, rồi chạy lại đúng lệnh. Chạy lại phải khôi phục đủ, và mọi tệp của bản mới còn trong các
# thư mục được giữ lại. Ngay sau khi bị ngắt: dữ liệu của bản mới còn sót thì keystore.json của nó còn đó; keystore.json cũ đã về thì mọi tệp cũ đã về.
function Test-Ngat {
    $nhac = "Nếu lệnh bị ngắt giữa chừng, đừng mở HEAD và đừng tạo tài khoản mới. Chạy lại đúng lệnh này."
    $c = New-Canh
    $noi = @($c.duLieu, $c.loiTat)
    $truoc = Get-Anh $noi; $cu = Get-Bang $c.duLieu; $exeCu = (Get-FileHash -LiteralPath $c.cu).Hash
    $k = Invoke-Cai $c
    if ($k.ma -ne 0) { Write-Ca "Ngắt lệnh quay về: cài trước" @("mã thoát $($k.ma)") $k; return }
    $quay = Join-Path (Get-BanSao $c) "quay-ve.ps1"
    # Mọi tệp đều khác bản cũ để biết chắc tệp nào của bản nào.
    foreach ($t in @("head.db", "keystore.json", "rỗng.txt", "phien-ban.json", "backup/ban-cu/2.0.3-20261228T094500Z/du-lieu/head.db", "backup/Bản cũ [1].db", "backup/webview-tmp/giữ.txt")) { [IO.File]::AppendAllText((Join-Path $c.duLieu $t), "bản mới đã ghi") }
    [IO.File]::WriteAllText((Join-Path $c.duLieu "tệp của bản mới.txt"), "x")
    $moi = Get-Bang $c.duLieu
    $luuCanh = "$($c.goc) gốc"
    Copy-Cay $c.goc $luuCanh
    $anhLuu = Get-Anh @($c.luu)
    $cha = Split-Path -Parent $c.duLieu
    $xong = $false
    for ($n = 1; $n -le 40 -and -not $xong; $n++) {
        if ($n -gt 1) { Remove-Item -LiteralPath $c.goc -Recurse -Force; Copy-Cay $luuCanh $c.goc }
        $k1 = Invoke-Lenh $quay @{ NgatThu = $n }
        if ($k1.ma -eq 0) { $xong = $true; break }
        $loi = @()
        if ($k1.chu.Contains("DỪNG:")) { $loi += "không phải bị ngắt mà tự dừng" }
        if (-not $k1.chu.Replace("`r", "").Replace("`n", "").Contains($nhac)) { $loi += "không in câu nhắc trước khi đổi dữ liệu" }
        $dang = Get-Bang $c.duLieu
        $conMoi = @($moi.Keys | Where-Object { $dang[$_] -eq $moi[$_] })
        if ($conMoi.Count -gt 0 -and $dang["keystore.json"] -ne $moi["keystore.json"]) { $loi += "keystore.json rời đi khi còn $($conMoi -join ', ')" }
        if ($dang["keystore.json"] -eq $cu["keystore.json"] -and @($cu.Keys | Where-Object { $dang[$_] -ne $cu[$_] }).Count -gt 0) { $loi += "keystore.json về trước các tệp khác" }
        # Lệnh đặt tên thư mục theo giây.
        Start-Sleep -Milliseconds 1100
        if ($n -eq 5) {
            # Bị ngắt lần nữa ở lần chạy lại.
            $k1 = Invoke-Lenh $quay @{ NgatThu = 4 }
            if ($k1.ma -eq 0) { $loi += "ca thử không ngắt được lần hai" }
            Start-Sleep -Milliseconds 1100
            $k1 = Invoke-Lenh $quay @{ ChoTrongThu = 1000 }
            $loi += @(Test-Ma $k1 1 "đừng tạo tài khoản mới. Xử lý lý do trên")
        }
        $k = Invoke-Lenh $quay @{}
        $loi += @(Test-Ma $k 0 "Dữ liệu đã trở lại")
        if (-not $k.chu.Contains("Lần chạy trước bị ngắt giữa chừng.") -and @(Get-ChildItem -LiteralPath $cha -Directory | Where-Object { $_.Name -like "HEAD.dang-khoi-phuc-*" }).Count -gt 0) { $loi += "không nói lần trước bị ngắt" }
        [IO.File]::Delete((Join-Path $c.duLieu "head.lock"))
        foreach ($t in @(Get-ChildItem -LiteralPath $c.loiTat | Where-Object { $_.Name -ne "HEAD.lnk" })) { [IO.File]::Delete($t.FullName) }
        if ((Get-Anh $noi) -ne $truoc) { $loi += "dữ liệu hoặc lối tắt không giống ban đầu" }
        if ((Get-FileHash -LiteralPath $c.cu).Hash -ne $exeCu) { $loi += "tệp HEAD cũ không về chỗ" }
        if ((Get-Anh @($c.luu)) -ne $anhLuu) { $loi += "bản sao lưu bị đổi" }
        $giu = @(Get-ChildItem -LiteralPath $cha -Directory | Where-Object { $_.Name -like "HEAD.truoc-quay-ve-*" })
        $co = @{}
        $chu = $k.chu.Replace("`r", "").Replace("`n", "")
        foreach ($g in $giu) {
            $b = Get-Bang $g.FullName; foreach ($t in $b.Keys) { $co["$t $($b[$t])"] = 1 }
            if (@($b.Keys).Count -gt 0 -and -not $chu.Contains($g.FullName)) { $loi += "không nêu thư mục $($g.Name)" }
        }
        foreach ($t in $moi.Keys) { if (-not $co.ContainsKey("$t $($moi[$t])")) { $loi += "mất tệp của bản mới: $t" } }
        if (@(Get-ChildItem -LiteralPath $c.cai | Where-Object { $_.Name -like "HEAD.exe.truoc-quay-ve-*" -and (Get-FileHash -LiteralPath $_.FullName).Hash -eq $c.sha }).Count -lt 1) { $loi += "mất tệp HEAD mới" }
        if ($loi.Count -gt 0) { Write-Ca "Ngắt lệnh quay về sau bước $n rồi chạy lại" $loi $k } else { Write-Ca "Ngắt lệnh quay về sau bước $n rồi chạy lại" @() ([pscustomobject]@{ chu = "" }) }
    }
    Write-Ca "Đã ngắt đủ mọi bước ($($n - 1) bước), lần cuối chạy trọn" @($(if (-not $xong) { "chưa hết bước" }), $(if ($n -lt 15) { "chỉ có $($n - 1) bước" })) $k1
}

[IO.Directory]::CreateDirectory($tamGoc) | Out-Null
$dia = ""
try {
    $phienBan = (& $Shell -NoProfile -Command '$PSVersionTable.PSVersion.ToString() + [char]32 + $PSVersionTable.PSEdition')
    Write-NhatKy "Chạy bằng $Shell $phienBan, $([Environment]::OSVersion.VersionString)"

    # Hai tập lệnh chạy độc lập nên cùng chép một phần chung; phần này phải giống nhau.
    $chung = @($cai, (Join-Path $goc "build/quay-ve.ps1") | ForEach-Object { $x = [IO.File]::ReadAllText($_); $x.Substring($x.IndexOf("#region"), $x.IndexOf("#endregion") - $x.IndexOf("#region")) })
    Write-Ca "Phần chung của hai tập lệnh giống nhau" @($(if ($chung[0] -ne $chung[1]) { "khác nhau" })) ([pscustomobject]@{ chu = "" })

    # --- Lỗi khi cài: mọi thứ phải y nguyên ---
    $c = New-Canh; Test-CaiLoi "Sai SHA256" $c "sai SHA256" @{ SHA256 = ("0" * 64) }
    $c = New-Canh; Test-CaiLoi "SHA256 thiếu ký tự" $c "đủ 64 ký tự" @{ SHA256 = "abc" }
    $c = New-Canh; [IO.File]::WriteAllText((Join-Path $c.duLieu "head.lock"), "")
    Test-CaiLoi "HEAD đang mở (giữ head.lock)" $c "HEAD đang mở" @{} { Open-Giu (Join-Path $c.duLieu "head.lock") ([IO.FileShare]::None) }.GetNewClosure()
    $c = New-Canh; Test-CaiLoi "Có dữ liệu nhưng không chỉ tệp HEAD cũ" $c "-TepHeadCu" @{ ThuMucCai = (Join-Path $c.goc "Chỗ khác") }
    $c = New-Canh; Test-CaiLoi "Thiếu chỗ trống" $c "thiếu chỗ trống" @{ ChoTrongThu = 1000 }
    $c = New-Canh; Test-CaiLoi "Nơi sao lưu nằm trong thư mục dữ liệu" $c "không được nằm trong" @{ ThuMucSaoLuu = (Join-Path $c.duLieu "sao lưu") }
    $c = New-Canh; Test-CaiLoi "Có chương trình khác đang giữ head.db" $c "Lỗi khi sao lưu" @{} { Open-Giu (Join-Path $c.duLieu "head.db") ([IO.FileShare]::None) }.GetNewClosure()

    # Tệp sót HEAD.exe.cu không có trong bản sao lưu nào còn nguyên: dừng, không xóa.
    $c = New-Canh; [IO.File]::WriteAllText("$($c.cu).cu", "tệp lạ")
    Test-CaiLoi "Còn HEAD.exe.cu không trùng bản sao lưu nào" $c "Còn tệp của lần cài trước"

    if (-not $DiaNho -and $onWindows) {
        $tepDia = Join-Path ([IO.Path]::GetTempPath()) "head-thu-$PID.vhd"
        $chu = [string]@("T", "U", "V", "W" | Where-Object { -not (Test-Path "${_}:\") })[0]
        $tepLenhDia = Join-Path ([IO.Path]::GetTempPath()) "head-thu-$PID.txt"
        Set-Content -LiteralPath $tepLenhDia -Encoding Ascii -Value "create vdisk file=`"$tepDia`" maximum=16 type=fixed", "select vdisk file=`"$tepDia`"", "attach vdisk", "create partition primary", "format fs=ntfs quick label=HEADTHU", "assign letter=$chu"
        $dp = (diskpart /s $tepLenhDia) -join "`n"
        $dia = $tepDia
        if (Test-Path "${chu}:\") { $DiaNho = "${chu}:\Sao lưu" } else { Write-NhatKy "Không tạo được ổ ảo: $dp" }
    }
    if ($DiaNho) {
        $c = New-Canh
        $lon = [byte[]]::new(24MB); [Random]::new(7).NextBytes($lon); [IO.File]::WriteAllBytes((Join-Path $c.duLieu "tệp lớn giả.bin"), $lon)
        Test-CaiLoi "Ổ đĩa đầy giữa chừng khi đang chép bản sao lưu (ổ thật 16 MB)" $c "Lỗi khi sao lưu" @{ ThuMucSaoLuu = $DiaNho; ChoTrongThu = 1000000000 } $null $DiaNho
    }
    else { $hong++; Write-NhatKy "HỎNG  Chưa thử được ổ đĩa đầy: không có ổ nhỏ" }

    if ($onWindows) {
        $c = New-Canh; Test-CaiLoi "Tệp HEAD cũ bị giữ, không thay được (lỗi sau khi sao lưu)" $c "Lỗi khi đặt bản mới" @{} { [IO.File]::Open($c.cu, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read) }.GetNewClosure()
        $c = New-Canh; Test-CaiLoi "Không ghi được lối tắt (lỗi ở bước cuối)" $c "Lỗi khi tạo lối tắt" @{} { [IO.File]::Open((Join-Path $c.loiTat "HEAD.lnk"), [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read) }.GetNewClosure()

        # Tiến trình thật chạy từ tệp HEAD cũ, trên một thư mục dữ liệu khác nên chỉ lộ ra qua đường dẫn tiến trình.
        $c = New-Canh; [IO.File]::Copy((Join-Path $env:SystemRoot "System32\PING.EXE"), $c.cu, $true)
        $p = Start-Process -FilePath $c.cu -ArgumentList "-n", "60", "127.0.0.1" -PassThru -WindowStyle Hidden
        try { Start-Sleep -Seconds 1; Test-CaiLoi "Tệp HEAD cũ đang chạy" $c "HEAD đang mở" } finally { if (-not $p.HasExited) { $p.Kill(); $p.WaitForExit() } }

        if ($Head) {
            $c = New-Canh
            $Head = (Resolve-Path -LiteralPath $Head).Path
            $p = Start-Process -FilePath $Head -ArgumentList "--data-dir", "`"$($c.duLieu)`"", "--exit-after-seconds", "120" -PassThru
            try {
                $khoa = Join-Path $c.duLieu "head.lock"
                for ($i = 0; $i -lt 60 -and -not (Test-Path -LiteralPath $khoa); $i++) { Start-Sleep -Milliseconds 500 }
                Start-Sleep -Seconds 3
                $k = Invoke-Cai $c
                $loi = @(Test-Ma $k 1 "HEAD đang mở")
                if ($p.HasExited) { $loi += "HEAD bị tắt" }
                if (Test-Path -LiteralPath $c.luu) { $loi += "đã tạo bản sao lưu" }
                if ([IO.File]::ReadAllText($c.cu) -ne "HEAD giả 2.0.3") { $loi += "bản cũ bị đổi" }
                Write-Ca "HEAD thật đang mở trên thư mục dữ liệu; tập lệnh không tắt HEAD" $loi $k
            }
            finally { if (-not $p.HasExited) { $p.Kill(); $p.WaitForExit() } }
        }

        # --- Cài rồi quay về ---
        foreach ($noiKhac in @($false, $true)) {
            $ten = $(if ($noiKhac) { "tệp cũ ở nơi khác" } else { "thay tệp cũ tại chỗ" })
            $c = New-Canh -CuNoiKhac:$noiKhac
            [IO.File]::WriteAllText((Join-Path $c.duLieu "head.lock"), "")
            $noi = @($c.duLieu, $c.cai, $c.loiTat, (Join-Path $c.goc "Tải về"))
            $truoc = Get-Anh $noi
            $duLieuTruoc = Get-Anh @($c.duLieu)
            $them = @{}; if ($noiKhac) { $them = @{ TepHeadCu = $c.cu } }
            $k = Invoke-Cai $c $them
            $loi = @(Test-Ma $k 0 "Quay về bản cũ")
            $loi += @(Test-NhacGiuSo $k $true)
            $dich = Join-Path $c.cai "HEAD.exe"
            if (-not (Test-Path -LiteralPath $dich) -or (Get-FileHash -LiteralPath $dich).Hash -ne $c.sha) { $loi += "bản mới không đúng" }
            if ((Get-Anh @($c.duLieu)) -ne $duLieuTruoc) { $loi += "cài xong dữ liệu bị đổi" }
            $byte = [IO.File]::ReadAllBytes((Join-Path $c.loiTat "HEAD.lnk"))
            if (-not [Text.Encoding]::Unicode.GetString($byte).Contains("Chương trình") -and -not [Text.Encoding]::Unicode.GetString($byte, 1, $byte.Length - 1).Contains("Chương trình")) { $loi += "lối tắt không giữ được tên tiếng Việt" }
            Write-Ca "Cài, $ten" $loi $k
            $lenh = @($k.chu.Split("`n") | Where-Object { $_.StartsWith("powershell -ExecutionPolicy Bypass -File ") })
            $luu = Get-BanSao $c

            # Dùng bản mới một lúc: dữ liệu đổi, thêm tệp.
            [IO.File]::AppendAllText((Join-Path $c.duLieu "head.db"), "bản mới đã ghi"); [IO.File]::WriteAllText((Join-Path $c.duLieu "tệp của bản mới.txt"), "x"); [IO.File]::Delete((Join-Path $c.duLieu "rỗng.txt"))
            $sauDung = Get-Anh $noi
            $quay = Join-Path $luu "quay-ve.ps1"

            # Lỗi khi quay về: mọi thứ y nguyên.
            $giu = Open-Giu (Join-Path $c.duLieu "head.lock") ([IO.FileShare]::None)
            try { $k = Invoke-Lenh $quay @{} } finally { $giu.Dispose() }
            Write-Ca "Quay về khi HEAD đang mở" @((Test-Ma $k 1 "HEAD đang mở"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" })) $k
            $giu = [IO.File]::Open((Join-Path $c.duLieu "keystore.json"), [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
            try { $k = Invoke-Lenh $quay @{} } finally { $giu.Dispose() }
            Write-Ca "Quay về khi có chương trình giữ tệp dữ liệu" @((Test-Ma $k 1 "Không đổi tên được"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" })) $k
            $giu = [IO.File]::Open($dich, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
            try { $k = Invoke-Lenh $quay @{} } finally { $giu.Dispose() }
            Write-Ca "Quay về lỗi sau khi đã đổi tên dữ liệu: trả lại như cũ" @((Test-Ma $k 1 "Lỗi khi đặt bản cũ về chỗ"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" }), $(if (@(Get-ChildItem -LiteralPath (Split-Path -Parent $c.duLieu)).Count -ne 1) { "còn thư mục thừa" })) $k
            $k = Invoke-Lenh $quay @{ ChoTrongThu = 1000 }
            Write-Ca "Quay về khi thiếu chỗ trống" @((Test-Ma $k 1 "thiếu chỗ trống"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" })) $k
            $hongTep = Join-Path $luu "du-lieu/keystore.json"; $goc1 = [IO.File]::ReadAllBytes($hongTep)
            [IO.File]::WriteAllText($hongTep, "hỏng")
            $k = Invoke-Lenh $quay @{}
            Write-Ca "Quay về khi bản sao lưu hỏng" @((Test-Ma $k 1 "Bản sao lưu bị hỏng"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" })) $k
            [IO.File]::WriteAllBytes($hongTep, $goc1)
            $k = Invoke-Lenh $quay @{ BanSaoLuu = $c.loiTat }
            Write-Ca "Quay về từ thư mục không phải bản sao lưu" @((Test-Ma $k 1 "không phải bản sao lưu"), $(if ((Get-Anh $noi) -ne $sauDung) { "có tệp bị đổi" })) $k

            # Quay về bằng đúng câu lệnh đã in ra. Tệp khóa rỗng không nằm trong bản sao lưu.
            $loi = @()
            if ($lenh.Count -ne 1) { $loi += "không có đúng một câu lệnh quay về" }
            $duoi = $lenh[0].Trim().Substring("powershell ".Length)
            # Tiến trình con dùng chung bảng mã UTF-8 của cửa sổ này. Mở cửa sổ riêng thì PowerShell 5.1 ghi ra bằng bảng mã cũ, mất dấu tiếng Việt.
            $mo = New-Object Diagnostics.ProcessStartInfo $Shell, $duoi
            $mo.UseShellExecute = $false; $mo.RedirectStandardOutput = $true; $mo.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)
            $p = [Diagnostics.Process]::Start($mo)
            $ra = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
            $k = [pscustomobject]@{ ma = $p.ExitCode; chu = "powershell $duoi`n" + $ra }
            $loi += @(Test-Ma $k 0 "")
            $giuLai = @(Get-ChildItem -LiteralPath (Split-Path -Parent $c.duLieu) -Directory | Where-Object { $_.Name -like "HEAD.truoc-quay-ve-*" })
            if ($giuLai.Count -ne 1 -or -not (Test-Path -LiteralPath (Join-Path $giuLai[0].FullName "tệp của bản mới.txt"))) { $loi += "không giữ lại dữ liệu của bản mới" }
            else { $loi += @(Test-GiuLai $k $giuLai[0].FullName) }
            $giuExe = @(Get-ChildItem -LiteralPath $c.cai | Where-Object { $_.Name -like "HEAD.exe.truoc-quay-ve-*" })
            if ($giuExe.Count -ne 1) { $loi += "không giữ lại tệp HEAD mới" } else { [IO.File]::Delete($giuExe[0].FullName) }
            [IO.File]::WriteAllText((Join-Path $c.duLieu "head.lock"), "")
            if ($noiKhac -and @(Get-ChildItem -LiteralPath $c.cai).Count -eq 0) { [IO.Directory]::Delete($c.cai) }
            $sau = Get-Anh $noi
            if ($sau -ne $truoc) { $loi += "không giống ban đầu: " + ((Compare-Object $truoc.Split("`n") $sau.Split("`n") | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }) -join "; ") }
            Write-Ca "Quay về bằng câu lệnh đã in, $ten`: từng tệp giống ban đầu" $loi $k
        }

        # --- Ngắt lệnh quay về ở từng bước ---
        Test-Ngat

        # --- webview-tmp còn tệp bị giữ và đường dẫn dài: cài và quay về đều phải xong khi tệp vẫn bị giữ ---
        $c = New-Canh
        $noi = @($c.duLieu, $c.cai, $c.loiTat)
        $truoc = Get-Anh $noi
        $w = New-Webview $c
        $loiW = @(); $giu = Open-Giu $w.giu ([IO.FileShare]::None)
        try {
            $k = Invoke-Cai $c
            $loi = @(Test-Ma $k 0 "Đã sao lưu 7 tệp")
            if ($w.dai -le 260) { $loi += "đường dẫn thử chỉ dài $($w.dai)" }
            if ((Get-FileHash -LiteralPath $c.cu).Hash -ne $c.sha) { $loi += "bản mới không đúng" }
            $luu = Get-BanSao $c
            if (Test-Path -LiteralPath (Join-Path $luu "du-lieu/webview-tmp")) { $loi += "đã sao lưu webview-tmp" }
            if (-not (Test-Path -LiteralPath (Join-Path $luu "du-lieu/backup/webview-tmp/giữ.txt"))) { $loi += "thiếu webview-tmp không ở gốc" }
            Write-Ca "Cài khi webview-tmp có tệp bị giữ và đường dẫn $($w.dai) ký tự" $loi $k

            [IO.File]::AppendAllText((Join-Path $c.duLieu "head.db"), "bản mới đã ghi")
            $k = Invoke-Lenh (Join-Path $luu "quay-ve.ps1") @{}
            $loi = @(Test-Ma $k 0 "Dữ liệu đã trở lại")
        }
        finally { $giu.Dispose(); $loiW = @(Remove-Webview $w) }
        $loi += $loiW
        $giuLai = @(Get-ChildItem -LiteralPath (Split-Path -Parent $c.duLieu) -Directory | Where-Object { $_.Name -like "HEAD.truoc-quay-ve-*" })
        if ($giuLai.Count -ne 1 -or (Get-Item -LiteralPath (Join-Path $giuLai[0].FullName "head.db")).Length -le (Get-Item -LiteralPath (Join-Path $c.duLieu "head.db")).Length) { $loi += "không giữ lại dữ liệu của bản mới" }
        foreach ($t in @(Get-ChildItem -LiteralPath $c.cai | Where-Object { $_.Name -like "HEAD.exe.truoc-quay-ve-*" })) { [IO.File]::Delete($t.FullName) }
        if ((Get-Anh $noi) -ne $truoc) { $loi += "không giống ban đầu" }
        Write-Ca "Quay về khi webview-tmp có tệp bị giữ và đường dẫn $($w.dai) ký tự" $loi $k

        # --- Không xóa được HEAD.exe.cu: tệp đang được nạp vào bộ nhớ thì Windows cho đổi tên nhưng không cho xóa ---
        Add-Type -Namespace HeadThu -Name Nap -MemberDefinition '[DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr LoadLibraryExW(string f, IntPtr z, uint c); [DllImport("kernel32")] public static extern bool FreeLibrary(IntPtr h);'
        $c = New-Canh; [IO.File]::Copy((Join-Path $env:SystemRoot "System32\PING.EXE"), $c.cu, $true)
        $sot = "$($c.cu).cu"; $bamCu = (Get-FileHash -LiteralPath $c.cu).Hash; $duLieuTruoc = Get-Anh @($c.duLieu)
        $nap = [HeadThu.Nap]::LoadLibraryExW($c.cu, [IntPtr]::Zero, 0x20)
        try {
            $k = Invoke-Cai $c
            $loi = @(Test-Ma $k 0 "Quay về bản cũ")
            if ($nap -eq [IntPtr]::Zero) { $loi += "ca thử không nạp được tệp" }
            if (-not $k.chu.Replace("`r", "").Replace("`n", "").Contains("CẢNH BÁO: bản mới đã cài xong, nhưng chưa xóa được tệp HEAD cũ: $sot")) { $loi += "không cảnh báo kèm đường dẫn" }
            if (-not (Test-Path -LiteralPath $sot)) { $loi += "ca thử không giữ được HEAD.exe.cu" }
            if ((Get-FileHash -LiteralPath $c.cu).Hash -ne $c.sha) { $loi += "bản mới không đúng" }
            if (-not (Test-Path -LiteralPath (Join-Path $c.loiTat "HEAD.lnk"))) { $loi += "thiếu lối tắt" }
            if ((Get-Anh @($c.duLieu)) -ne $duLieuTruoc) { $loi += "dữ liệu bị đổi" }
            Write-Ca "Cài xong nhưng không xóa được HEAD.exe.cu: thành công kèm cảnh báo" $loi $k
        }
        finally { if ($nap -ne [IntPtr]::Zero) { [void][HeadThu.Nap]::FreeLibrary($nap) } }

        # Bản sao lưu giữ tệp đó mà hỏng thì không được dọn; còn nguyên thì dọn và cài tiếp.
        $luu = Get-BanSao $c; $anhLuu = Get-Anh @($luu)
        [IO.File]::WriteAllText($c.moi, "HEAD giả bản mới hơn"); $c.sha = (Get-FileHash -LiteralPath $c.moi).Hash
        $hongTep = Join-Path $luu "du-lieu/keystore.json"; $goc1 = [IO.File]::ReadAllBytes($hongTep)
        [IO.File]::WriteAllText($hongTep, "hỏng")
        Start-Sleep -Seconds 1
        Test-CaiLoi "Còn HEAD.exe.cu, bản sao lưu giữ tệp đó đã hỏng" $c "Còn tệp của lần cài trước"
        [IO.File]::WriteAllBytes($hongTep, $goc1)
        Start-Sleep -Seconds 1
        $k = Invoke-Cai $c
        $loi = @(Test-Ma $k 0 "Đã dọn tệp HEAD cũ của lần cài trước")
        if (Test-Path -LiteralPath $sot) { $loi += "còn HEAD.exe.cu" }
        if ((Get-FileHash -LiteralPath $c.cu).Hash -ne $c.sha) { $loi += "bản mới không đúng" }
        if ((Get-Anh @($luu)) -ne $anhLuu -or (Get-FileHash -LiteralPath (Join-Path $luu "HEAD-cu.exe")).Hash -ne $bamCu) { $loi += "bản sao lưu cũ bị đổi" }
        if ((Get-Anh @($c.duLieu)) -ne $duLieuTruoc) { $loi += "dữ liệu bị đổi" }
        Write-Ca "Lần cài sau: dọn HEAD.exe.cu trùng bản sao lưu rồi cài được" $loi $k

        # --- Máy chưa từng cài ---
        $c = New-Canh -ChuaCai
        $k = Invoke-Cai $c
        $loi = @(Test-Ma $k 0 "Đã sao lưu 0 tệp")
        $loi += @(Test-NhacGiuSo $k $false)
        if (Test-Path -LiteralPath $c.duLieu) { $loi += "tập lệnh tự tạo thư mục dữ liệu" }
        Write-Ca "Máy chưa từng cài" $loi $k
        [IO.Directory]::CreateDirectory($c.duLieu) | Out-Null; [IO.File]::WriteAllText((Join-Path $c.duLieu "head.db"), "mới")
        $k = Invoke-Lenh (Join-Path (Get-BanSao $c) "quay-ve.ps1") @{}
        $loi = @(Test-Ma $k 0 "chưa có dữ liệu")
        if ((Test-Path -LiteralPath $c.duLieu) -or @(Get-ChildItem -LiteralPath (Split-Path -Parent $c.duLieu)).Count -ne 1) { $loi += "không giữ lại dữ liệu mới" }
        else { $loi += @(Test-GiuLai $k @(Get-ChildItem -LiteralPath (Split-Path -Parent $c.duLieu))[0].FullName) }
        if (@(Get-ChildItem -LiteralPath $c.loiTat).Count -ne 0) { $loi += "còn lối tắt" }
        Write-Ca "Máy chưa từng cài: quay về, dữ liệu mới được giữ lại" $loi $k
    }
    else {
        $c = New-Canh; Test-CaiLoi "Không tạo được lối tắt (không phải Windows)" $c "Lỗi khi tạo lối tắt"
        Write-NhatKy "Không phải Windows: bỏ qua các ca cài thành công và quay về."
    }
}
finally {
    if ($dia -and (Test-Path -LiteralPath $dia)) {
        Set-Content -LiteralPath $tepLenhDia -Encoding Ascii -Value "select vdisk file=`"$dia`"", "detach vdisk"
        diskpart /s $tepLenhDia | Out-Null
        Remove-Item -LiteralPath $dia, $tepLenhDia
    }
    Write-NhatKy "Số ca hỏng: $hong"
    [IO.File]::WriteAllLines((Join-Path $KetQua "cai-dat-$([IO.Path]::GetFileNameWithoutExtension($Shell)).log"), [string[]]$nhatKy.ToArray())
    if (Test-Path -LiteralPath $tamGoc) { Remove-Item -LiteralPath $tamGoc -Recurse -Force }
}
if ($hong -gt 0) { exit 1 }
