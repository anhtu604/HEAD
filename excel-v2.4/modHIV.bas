Attribute VB_Name = "modHIV"
' =====================================================================
' modHIV - Tu dong hoa Dashboard tinh hinh dich HIV (Power Query + Excel)
' Nhap module nay 1 lan: Alt+F11 > File > Import File > modHIV.bas
' Sau do chay CaiDatLanDau (Alt+F8), luu file duoi dang .xlsm
' Yeu cau: Excel 2016 tro len (Windows) - co Power Query tich hop
' =====================================================================
Option Explicit

Private Const PW_HD As String = "HIVINFO2026"   ' mat khau khoa sheet HUONG_DAN

Private Const COL_XA As String = "Q"
Private Const COL_DT As String = "R"
Private Const COL_TUOI As String = "S"
Private Const COL_GIOI As String = "T"
Private Const COL_TINH As String = "U"

' Giai ma chuoi \uXXXX -> Unicode (VBA editor khong luu duoc tieng Viet co dau)
Private Function U(ByVal s As String) As String
    Dim i As Long, o As String
    i = 1
    Do While i <= Len(s)
        If Mid$(s, i, 2) = "\u" Then
            o = o & ChrW(CLng("&H" & Mid$(s, i + 2, 4)))
            i = i + 6
        Else
            o = o & Mid$(s, i, 1)
            i = i + 1
        End If
    Loop
    U = o
End Function

Private Function NR(ByVal nm As String) As Range
    Set NR = ThisWorkbook.Names(nm).RefersToRange
End Function

Private Function QueryTonTai(ByVal qName As String) As Boolean
    Dim q As Object
    For Each q In ThisWorkbook.Queries
        If q.Name = qName Then QueryTonTai = True: Exit Function
    Next q
End Function

Private Function BangCuaQuery(ByVal sh As Worksheet, ByVal qName As String) As ListObject
    Dim lo As ListObject, cn As String
    For Each lo In sh.ListObjects
        cn = ""
        On Error Resume Next
        cn = lo.QueryTable.WorkbookConnection.Name
        On Error GoTo 0
        If cn = "Query - " & qName Then Set BangCuaQuery = lo: Exit Function
    Next lo
End Function

' ---- 1. Tao / cap nhat 6 query tu ma M o sheet PQ_M ----
Public Sub CaiDatLanDau()
    Dim ws As Worksheet, r As Long, qName As String, mCode As String
    On Error GoTo Loi
    If Not FileDuLieuOK() Then
        ChonFile False
        If Not FileDuLieuOK() Then Exit Sub
    End If
    Application.ScreenUpdating = False
    Set ws = ThisWorkbook.Worksheets("PQ_M")
    On Error Resume Next
    ThisWorkbook.Queries.FastCombine = True   ' bo qua Privacy Levels (tranh loi Formula.Firewall)
    On Error GoTo Loi
    For r = 4 To 12
        qName = CStr(ws.Cells(r, 1).Value)
        mCode = CStr(ws.Cells(r, 3).Value) & CStr(ws.Cells(r, 4).Value) & CStr(ws.Cells(r, 5).Value)
        If Len(qName) > 0 Then
            If QueryTonTai(qName) Then
                ThisWorkbook.Queries(qName).Formula = mCode
            Else
                ThisWorkbook.Queries.Add Name:=qName, Formula:=mCode
            End If
        End If
    Next r
    If QueryTonTai("HIV_DEDUP") Then ThisWorkbook.Queries("HIV_DEDUP").Delete
    For r = 4 To 12
        If Len(CStr(ws.Cells(r, 2).Value)) > 0 Then NoiQueryVaoSheet CStr(ws.Cells(r, 1).Value), CStr(ws.Cells(r, 2).Value)
    Next r
    TaoNut
    Application.CalculateFull
    TaoTreemap
    Application.ScreenUpdating = True
    MsgBox U("\u0110\u00e3 c\u00e0i \u0111\u1eb7t xong Power Query v\u00e0 c\u00e1c n\u00fat b\u1ea5m. H\u00e3y L\u01afU FILE d\u01b0\u1edbi d\u1ea1ng .xlsm (Excel Macro-Enabled Workbook)."), vbInformation
    Exit Sub
Loi:
    Application.ScreenUpdating = True
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

Private Sub NoiQueryVaoSheet(ByVal qName As String, ByVal shName As String)
    Dim sh As Worksheet, lo As ListObject
    Set sh = ThisWorkbook.Worksheets(shName)
    Set lo = BangCuaQuery(sh, qName)
    If lo Is Nothing Then
        ' xoa du lieu tinh cu (KHONG xoa cot de cac cong thuc giu nguyen tham chieu)
        Do While sh.ListObjects.Count > 0
            sh.ListObjects(1).Unlist
        Loop
        sh.Cells.ClearContents
        Set lo = sh.ListObjects.Add(SourceType:=0, Source:= _
            "OLEDB;Provider=Microsoft.Mashup.OleDb.1;Data Source=$Workbook$;Location=" & qName & ";Extended Properties=""""", _
            Destination:=sh.Range("$A$1"))
        With lo.QueryTable
            .CommandType = xlCmdSql
            .CommandText = Array("SELECT * FROM [" & qName & "]")
            .RowNumbers = False
            .FillAdjacentFormulas = False
            .PreserveFormatting = True
            .RefreshOnFileOpen = False
            .BackgroundQuery = False
            .RefreshStyle = xlOverwriteCells
            .SaveData = True
            .AdjustColumnWidth = False
            .PreserveColumnInfo = True
        End With
        On Error Resume Next
        lo.Name = "tbl_" & qName
        On Error GoTo 0
    End If
    lo.QueryTable.Refresh BackgroundQuery:=False
End Sub

' ---- 2. Cap nhat moi ky: chon file du lieu -> bam nut ----
Public Sub CapNhat()
    Dim t As Double, ws As Worksheet, r As Long, sh As Worksheet
    On Error GoTo Loi
    t = Timer
    If Not QueryTonTai("HIV_CLEAN") Then
        CaiDatLanDau
        Exit Sub
    End If
    Application.ScreenUpdating = False
    Application.StatusBar = U("\u0110ang l\u00e0m s\u1ea1ch d\u1eef li\u1ec7u v\u00e0 c\u1eadp nh\u1eadt dashboard...")
    On Error Resume Next
    ThisWorkbook.Queries.FastCombine = True
    On Error GoTo Loi
    If Not FileDuLieuOK() Then
        Application.StatusBar = False
        Application.ScreenUpdating = True
        ChonFile False
        If Not FileDuLieuOK() Then Exit Sub
        Application.ScreenUpdating = False
    End If
    Set ws = ThisWorkbook.Worksheets("PQ_M")
    For r = 4 To 12
        If Len(CStr(ws.Cells(r, 2).Value)) > 0 Then NoiQueryVaoSheet CStr(ws.Cells(r, 1).Value), CStr(ws.Cells(r, 2).Value)
    Next r
    Application.CalculateFull
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Set sh = ThisWorkbook.Worksheets("DATA")
    MsgBox U("\u0110\u00e3 c\u1eadp nh\u1eadt xong. S\u1ed1 h\u1ed3 s\u01a1 sau l\u00e0m s\u1ea1ch:") & " " & Format(Application.WorksheetFunction.CountA(sh.Range("A:A")) - 1, "#,##0") & _
        " | " & Format(Timer - t, "0") & "s", vbInformation
    ThisWorkbook.Worksheets("DASHBOARD").Activate
    Exit Sub
Loi:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

Private Function MSG_NOIBO() As String
    MSG_NOIBO = U("DANH S\u00c1CH N\u1ed8I B\u1ed8 \u2013 c\u00f3 m\u00e3 BN, kh\u00f4ng g\u1eedi ra ngo\u00e0i, kh\u00f4ng l\u01b0u v\u00e0o file dashboard.")
End Function

Private Function MSG_LOCDB() As String
    MSG_LOCDB = U("L\u1ecdc theo DASHBOARD (T\u1ec9nh / Khu v\u1ef1c / X\u00e3 / HTCT / Gi\u1edbi / Tu\u1ed5i / \u0110\u1ed1i t\u01b0\u1ee3ng):")
End Function

Private Function MSG_XEM() As String
    MSG_XEM = U("Xem DS")
End Function

Private Function MSG_KHONGLOC() As String
    MSG_KHONGLOC = U("Kh\u00f4ng \u00e1p d\u1ee5ng b\u1ed9 l\u1ecdc Dashboard \u2013 to\u00e0n b\u1ed9 b\u1ea3n ghi \u0111\u00e3 g\u1ed9p t\u1ef1 \u0111\u1ed9ng.")
End Function

Private Function MSG_QT() As String
    MSG_QT = U("Quy t\u1eafc:")
End Function

Private Function MSG_BDTRONG() As String
    MSG_BDTRONG = U("Sheet BAN_DO_XA ch\u01b0a c\u00f3 d\u1eef li\u1ec7u. B\u1ea5m C\u1eacP NH\u1eacT tr\u01b0\u1edbc.")
End Function

Private Function MSG_BDXONG() As String
    MSG_BDXONG = U("\u0110\u00e3 xu\u1ea5t file b\u1ea3n \u0111\u1ed3 (ch\u1ec9 s\u1ed1 t\u1ed5ng h\u1ee3p theo x\u00e3, kh\u00f4ng c\u00f3 m\u00e3 BN) \u2013 ch\u00e9p v\u00e0o th\u01b0 m\u1ee5c input c\u1ee7a easy-map:")
End Function

Private Function MSG_CHON() As String
    MSG_CHON = U("Ch\u1ecdn FILE D\u1eee LI\u1ec6U xu\u1ea5t t\u1eeb HIV INFO (file ri\u00eang, d\u00f2ng 1 l\u00e0 ti\u00eau \u0111\u1ec1 c\u1ed9t). File x\u1eed l\u00fd n\u00e0y ch\u1ec9 \u0111\u1ecdc v\u00e0o, kh\u00f4ng l\u01b0u h\u1ecd t\u00ean/CCCD/m\u00e3 BN.")
End Function

Private Function TIT_CHON() As String
    TIT_CHON = U("Ch\u1ecdn file d\u1eef li\u1ec7u HIV INFO")
End Function

Private Function MSG_HOICN() As String
    MSG_HOICN = U("\u0110\u00e3 l\u01b0u \u0111\u01b0\u1eddng d\u1eabn. C\u1eadp nh\u1eadt dashboard ngay?")
End Function

Private Function MSG_KHONGFILE() As String
    MSG_KHONGFILE = U("Kh\u00f4ng t\u00ecm th\u1ea5y file d\u1eef li\u1ec7u. B\u1ea5m n\u00fat CH\u1eccN FILE D\u1eee LI\u1ec6U tr\u01b0\u1edbc.")
End Function

Private Function MSG_CHUACD() As String
    MSG_CHUACD = U("Ch\u01b0a c\u00e0i \u0111\u1eb7t Power Query. B\u1ea5m C\u00c0I \u0110\u1eb6T L\u1ea6N \u0110\u1ea6U tr\u01b0\u1edbc.")
End Function

Private Function MSG_DANGXUAT() As String
    MSG_DANGXUAT = U("\u0110ang xu\u1ea5t danh s\u00e1ch c\u1ea7n x\u00e1c minh...")
End Function

Private Function MSG_DAXUAT() As String
    MSG_DAXUAT = U("\u0110\u00e3 xu\u1ea5t danh s\u00e1ch (c\u00f3 m\u00e3 BN \u2013 ch\u1ec9 d\u00f9ng n\u1ed9i b\u1ed9, kh\u00f4ng g\u1eedi ra ngo\u00e0i) v\u00e0o file:")
End Function

Private Function ERRMSG() As String
    ERRMSG = U("C\u00f3 l\u1ed7i khi ch\u1ea1y. Ki\u1ec3m tra: Excel 2016 tr\u1edf l\u00ean; \u0111\u01b0\u1eddng d\u1eabn FILE D\u1eee LI\u1ec6U \u1edf CAI_DAT \u0111\u00fang; file d\u1eef li\u1ec7u kh\u00f4ng b\u1ecb kh\u00f3a; t\u00ean c\u1ed9t gi\u1ed1ng file xu\u1ea5t HIV INFO. Chi ti\u1ebft l\u1ed7i:")
End Function

' ---- Du lieu o FILE RIENG (an toan du lieu): file xu ly chi doc vao, khong luu du lieu dinh danh ----
Private Function DuongDanDL() As String
    DuongDanDL = Trim$(CStr(NR("DuongDanData").Value))
End Function

Private Function ThuMucDL() As String
    Dim p As String
    p = DuongDanDL()
    If InStrRev(p, "\") > 0 Then ThuMucDL = Left$(p, InStrRev(p, "\")) Else ThuMucDL = ThisWorkbook.Path & "\"
End Function

Private Function FileDuLieuOK() As Boolean
    Dim p As String
    p = DuongDanDL()
    If Len(p) = 0 Then Exit Function
    On Error Resume Next
    FileDuLieuOK = (Len(Dir$(p)) > 0)
    On Error GoTo 0
End Function

' Chon file du lieu HIV INFO (luu duong dan vao CAI_DAT)
Public Sub ChonFileDuLieu()
    ChonFile True
End Sub

Private Sub ChonFile(ByVal HoiCapNhat As Boolean)
    Dim f As Variant
    MsgBox MSG_CHON(), vbInformation
    f = Application.GetOpenFilename("Excel (*.xlsx;*.xlsm;*.xls;*.xlsb),*.xlsx;*.xlsm;*.xls;*.xlsb", , TIT_CHON())
    If VarType(f) = vbBoolean Then Exit Sub
    NR("DuongDanData").Value = CStr(f)
    If HoiCapNhat Then
        If MsgBox(MSG_HOICN(), vbYesNo + vbQuestion) = vbYes Then CapNhat
    End If
End Sub

' Tai 1 query vao sheet tam, tra ve mang gia tri (dong 1 = tieu de), roi xoa sheet tam + ket noi
Private Function TaiQueryVaoMang(ByVal qName As String, ByRef soDong As Long) As Variant
    Dim tmp As Worksheet, lo As ListObject, wc As Object
    Set tmp = ThisWorkbook.Worksheets.Add(After:=ThisWorkbook.Worksheets(ThisWorkbook.Worksheets.Count))
    On Error GoTo DonDep
    Set lo = tmp.ListObjects.Add(SourceType:=0, Source:= _
        "OLEDB;Provider=Microsoft.Mashup.OleDb.1;Data Source=$Workbook$;Location=" & qName & ";Extended Properties=""""", _
        Destination:=tmp.Range("$A$1"))
    With lo.QueryTable
        .CommandType = xlCmdSql
        .CommandText = Array("SELECT * FROM [" & qName & "]")
        .BackgroundQuery = False
        .SaveData = False
        .Refresh BackgroundQuery:=False
    End With
    soDong = lo.ListRows.Count
    TaiQueryVaoMang = lo.Range.Value
    Set wc = lo.QueryTable.WorkbookConnection
    lo.Delete
DonDep:
    Dim e As Long, d As String
    e = Err.Number: d = Err.Description
    On Error Resume Next
    If wc Is Nothing And Not lo Is Nothing Then Set wc = lo.QueryTable.WorkbookConnection
    If Not wc Is Nothing Then wc.Delete
    Application.DisplayAlerts = False
    tmp.Delete
    Application.DisplayAlerts = True
    On Error GoTo 0
    If e <> 0 Then Err.Raise e, , d
End Function

' Xuat DS can xac minh + nhat ky gop trung (co ma BN) ra file RIENG, luu canh file du lieu
Public Sub XuatDanhSach()
    Dim nb As Workbook, dsQ As Variant, i As Long, v As Variant, n As Long, fn As String, sh As Worksheet
    On Error GoTo Loi
    If Not FileDuLieuOK() Then MsgBox MSG_KHONGFILE(), vbExclamation: Exit Sub
    If Not QueryTonTai("DS_XAC_MINH") Then MsgBox MSG_CHUACD(), vbExclamation: Exit Sub
    Application.ScreenUpdating = False
    Application.StatusBar = MSG_DANGXUAT()
    On Error Resume Next
    ThisWorkbook.Queries.FastCombine = True
    On Error GoTo Loi
    dsQ = Array("DS_XAC_MINH", "DS_TRUNG")
    Set nb = Workbooks.Add(xlWBATWorksheet)
    For i = 0 To 1
        v = TaiQueryVaoMang(CStr(dsQ(i)), n)
        If i = 0 Then Set sh = nb.Worksheets(1) Else Set sh = nb.Worksheets.Add(After:=nb.Worksheets(nb.Worksheets.Count))
        sh.Name = dsQ(i)
        sh.Range("A1").Resize(UBound(v, 1), UBound(v, 2)).Value = v
        sh.Cells.Font.Name = "Aptos": sh.Cells.Font.Size = 12
        sh.Rows(1).Font.Bold = True
        sh.Columns.AutoFit
    Next i
    fn = ThuMucDL() & "DS_XAC_MINH_" & Format(Now, "yyyymmdd_hhnn") & ".xlsx"
    Application.DisplayAlerts = False
    nb.SaveAs Filename:=fn, FileFormat:=51
    Application.DisplayAlerts = True
    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox MSG_DAXUAT() & vbCrLf & fn, vbInformation
    Exit Sub
Loi:
    Application.DisplayAlerts = True
    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

' Xuat PDF (chi bang tong hop: DASHBOARD, VAN_DE, CHAT_LUONG) - cach AN TOAN de gui ket qua
Public Sub XuatPDF()
    Dim fn As String, thuMuc As String
    On Error GoTo Loi
    thuMuc = ThisWorkbook.Path
    If Len(thuMuc) = 0 Then thuMuc = Left$(ThuMucDL(), Len(ThuMucDL()) - 1)
    fn = thuMuc & "\Dashboard_HIV_" & Format(Now, "yyyymmdd_hhnn") & ".pdf"
    Application.Calculate
    ThisWorkbook.Worksheets(Array("DASHBOARD", "VAN_DE", "CHAT_LUONG")).Select
    ActiveSheet.ExportAsFixedFormat Type:=xlTypePDF, Filename:=fn, Quality:=xlQualityStandard, _
        IncludeDocProperties:=False, IgnorePrintAreas:=False, OpenAfterPublish:=True
    ThisWorkbook.Worksheets("DASHBOARD").Select
    Exit Sub
Loi:
    On Error Resume Next
    ThisWorkbook.Worksheets("DASHBOARD").Select
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

' ---- 3. Loc Dashboard theo van de dang chon o VAN_DE ----
Public Sub XemChiTiet()
    Dim r As Long, sh As Worksheet, tatca As String, v As String
    Set sh = ThisWorkbook.Worksheets("VAN_DE")
    If ActiveSheet.Name <> "VAN_DE" Then sh.Activate: Exit Sub
    r = ActiveCell.Row
    If r < 6 Or r > 25 Or sh.Cells(r, 4).Value = "" Then
        MsgBox U("H\u00e3y b\u1ea5m ch\u1ecdn m\u1ed9t \u00f4 trong d\u00f2ng v\u1ea5n \u0111\u1ec1 (d\u00f2ng 6 \u0111\u1ebfn 25) r\u1ed3i b\u1ea5m l\u1ea1i n\u00fat."), vbInformation
        Exit Sub
    End If
    tatca = NR("ls_GioiF").Cells(1, 1).Value
    v = sh.Range(COL_TINH & r).Value
    If v <> "" Then NR("F_Tinh").Value = v
    NR("F_KV").Value = tatca: NR("sel_HTCT").ClearContents
    v = sh.Range(COL_XA & r).Value: NR("F_Xa").Value = IIf(v = "", tatca, v)
    v = sh.Range(COL_DT & r).Value: NR("F_DT").Value = IIf(v = "", tatca, v)
    v = sh.Range(COL_TUOI & r).Value: NR("F_Tuoi").Value = IIf(v = "", tatca, v)
    v = sh.Range(COL_GIOI & r).Value: NR("F_Gioi").Value = IIf(v = "", tatca, v)
    Application.Goto ThisWorkbook.Worksheets("DASHBOARD").Range("A1"), True
End Sub

Public Sub XoaLoc()
    Dim tatca As String
    tatca = NR("ls_GioiF").Cells(1, 1).Value
    NR("F_Tinh").Value = tatca: NR("F_Xa").Value = tatca: NR("F_Gioi").Value = tatca
    NR("F_Tuoi").Value = tatca: NR("F_DT").Value = tatca
    NR("F_KV").Value = tatca: NR("sel_HTCT").ClearContents
End Sub

' ---- 4. Tao cac nut bam ----
Public Sub TaoNut()
    ThisWorkbook.Worksheets("HUONG_DAN").Unprotect PW_HD
    On Error Resume Next
    ThisWorkbook.Worksheets("HUONG_DAN").Buttons("btnXoaRAW").Delete
    On Error GoTo 0
    ThemNut "DASHBOARD", "btnCapNhat", U("C\u1eacP NH\u1eacT"), "CapNhat", "A20", 150
    ThemNut "DASHBOARD", "btnXoaLoc", U("X\u00d3A L\u1eccC"), "XoaLoc", "B20", 120
    ThemNut "DASHBOARD", "btnPDF", U("XU\u1ea4T PDF"), "XuatPDF", "A22", 150
    ThemNut "VAN_DE", "btnXem", U("XEM V\u1ea4N \u0110\u1ec0 N\u00c0Y TR\u00caN DASHBOARD"), "XemChiTiet", "D4", 220
    ThemNut "HUONG_DAN", "btnCaiDat", U("C\u00c0I \u0110\u1eb6T L\u1ea6N \u0110\u1ea6U"), "CaiDatLanDau", "C4", 190
    ThemNut "HUONG_DAN", "btnChonFile", U("CH\u1eccN FILE D\u1eee LI\u1ec6U"), "ChonFileDuLieu", "C6", 190
    ThemNut "HUONG_DAN", "btnCapNhat2", U("C\u1eacP NH\u1eacT"), "CapNhat", "C8", 190
    ThemNut "HUONG_DAN", "btnXuatDS", U("XU\u1ea4T DS X\u00c1C MINH"), "XuatDanhSach", "C10", 190
    ThemNut "HUONG_DAN", "btnPDF2", U("XU\u1ea4T PDF"), "XuatPDF", "C12", 190
    ThemNut "HUONG_DAN", "btnBanDo", U("XU\u1ea4T FILE B\u1ea2N \u0110\u1ed2"), "XuatBanDo", "C14", 190
    ThemNut "BAN_DO_XA", "btnBanDo2", U("XU\u1ea4T FILE B\u1ea2N \u0110\u1ed2 (easy-map)"), "XuatBanDo", "P2", 230
    ThisWorkbook.Worksheets("HUONG_DAN").Protect Password:=PW_HD, DrawingObjects:=True, Contents:=True
    TaoNutXemDS
End Sub

Private Sub ThemNut(ByVal shName As String, ByVal nm As String, ByVal cap As String, ByVal macroName As String, ByVal anchor As String, ByVal w As Double)
    Dim sh As Worksheet, b As Object, c As Range
    Set sh = ThisWorkbook.Worksheets(shName)
    On Error Resume Next
    sh.Buttons(nm).Delete
    On Error GoTo 0
    Set c = sh.Range(anchor)
    Set b = sh.Buttons.Add(c.Left + 2, c.Top + 1, w, 24)
    b.Name = nm
    b.OnAction = macroName
    b.Characters.Text = cap
    b.Font.Bold = True
    b.Font.Name = "Aptos": b.Font.Size = 12
End Sub

' ---- 6. XEM DANH SACH ca theo tung dong o sheet CHAT_LUONG ----
' Lay truc tiep tu FILE DU LIEU (qua query tam), mo ra cua so Excel MOI CHUA LUU; file xu ly khong giu lai ma BN.
Private Function DieuKienM(ByVal nhan As String) As String
    Select Case nhan
        Case U("Thi\u1ebfu CCCD/CMND"): DieuKienM = U("[#""Thi\u1ebfu CCCD""] = 1 and [#""Tr\u1ea1ng th\u00e1i 2""] = ""C\u00f2n s\u1ed1ng""")
        Case U("Thi\u1ebfu x\u00e3/ph\u01b0\u1eddng"): DieuKienM = U("[#""Thi\u1ebfu x\u00e3""] = 1 and [#""Tr\u1ea1ng th\u00e1i 2""] = ""C\u00f2n s\u1ed1ng""")
        Case U("Thi\u1ebfu \u0111\u1ed1i t\u01b0\u1ee3ng"): DieuKienM = U("[#""Thi\u1ebfu \u0111\u1ed1i t\u01b0\u1ee3ng""] = 1 and [#""Tr\u1ea1ng th\u00e1i 2""] = ""C\u00f2n s\u1ed1ng""")
        Case U("Thi\u1ebfu \u0111\u01b0\u1eddng l\u00e2y"): DieuKienM = U("[#""Thi\u1ebfu \u0111\u01b0\u1eddng l\u00e2y""] = 1 and [#""Tr\u1ea1ng th\u00e1i 2""] = ""C\u00f2n s\u1ed1ng""")
        Case U("HTCT c\u1ea7n r\u00e0 so\u00e1t"): DieuKienM = U("[#""HTCT c\u1ea7n r\u00e0 so\u00e1t""] = 1 and [#""Tr\u1ea1ng th\u00e1i 2""] = ""C\u00f2n s\u1ed1ng""")
        Case U("\u0110\u1ed1i t\u01b0\u1ee3ng nguy c\u01a1 kh\u00f4ng ph\u00f9 h\u1ee3p v\u1edbi \u0111\u01b0\u1eddng l\u00e2y truy\u1ec1n"): DieuKienM = U("[#""L\u1ed7i \u0110T\u2013\u0110L""] = 1")
        Case U("Ng\u00e0y b\u1eaft \u0111\u1ea7u \u0111i\u1ec1u tr\u1ecb ARV tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh"): DieuKienM = U("[#""ARV tr\u01b0\u1edbc XNK\u0110""] = 1")
        Case U("T\u00ecnh tr\u1ea1ng AIDS nh\u01b0ng thi\u1ebfu ng\u00e0y ch\u1ea9n \u0111o\u00e1n AIDS"): DieuKienM = U("[#""AIDS thi\u1ebfu ng\u00e0y""] = 1")
        Case U("Ng\u00e0y t\u1eed vong tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh"): DieuKienM = U("[#""TV tr\u01b0\u1edbc XNK\u0110""] = 1")
        Case U("C\u00f3 ng\u00e0y t\u1eed vong nh\u01b0ng tr\u1ea1ng th\u00e1i v\u1eabn c\u00f2n s\u1ed1ng"): DieuKienM = U("[#""C\u00f3 ng\u00e0y TV nh\u01b0ng c\u00f2n s\u1ed1ng""] = 1")
        Case U("Ph\u1ee5 n\u1eef mang thai nh\u01b0ng gi\u1edbi t\u00ednh kh\u00f4ng ph\u1ea3i n\u1eef"): DieuKienM = U("[#""PNMT gi\u1edbi nam""] = 1")
        Case U("Thi\u1ebfu ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh ho\u1eb7c c\u00f3 ng\u00e0y sau ng\u00e0y xu\u1ea5t d\u1eef li\u1ec7u"): DieuKienM = U("[#""Ng\u00e0y kh\u00f4ng h\u1ee3p l\u1ec7""] = 1")
        Case U("N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7"): DieuKienM = U("[#""N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7""] = 1")
        Case U("Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 s\u1ed1 CCCD/CMND/BHYT"): DieuKienM = U("[#""Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 gi\u1ea5y t\u1edd""] = 1")
        Case U("Nghi tr\u00f9ng (HIV INFO)"): DieuKienM = U("[#""Nghi tr\u00f9ng (HIV INFO)""] = 1")
        Case U("Tr\u00f9ng CCCD"): DieuKienM = U("[#""Nh\u00f3m tr\u00f9ng CCCD""] = 1")
        Case U("Tr\u00f9ng t\u1ed5 h\u1ee3p"): DieuKienM = U("[#""Nh\u00f3m tr\u00f9ng t\u1ed5 h\u1ee3p""] = 1")
        Case U("Tr\u00f9ng H\u1ecd t\u00ean + N\u0103m sinh + Ng\u00e0y XNK\u0110"): DieuKienM = U("[#""Nh\u00f3m tr\u00f9ng ng\u00e0y XNK\u0110""] = 1")
        Case U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 l\u1ed7i logic"): DieuKienM = U("[#""S\u1ed1 l\u1ed7i logic""] > 0")
        Case U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 c\u1edd (l\u1ed7i logic ho\u1eb7c tr\u00f9ng)"): DieuKienM = U("[#""S\u1ed1 l\u1ed7i""] > 0")
        Case Else: DieuKienM = ""
    End Select
End Function

' Cot chi tiet loi (M) cho tung dong
Private Function ChiTietM(ByVal nhan As String) As String
    Select Case nhan
        Case U("Thi\u1ebfu CCCD/CMND"): ChiTietM = U("[#""CT|Thi\u1ebfu CCCD""]")
        Case U("Thi\u1ebfu x\u00e3/ph\u01b0\u1eddng"): ChiTietM = U("[#""CT|Thi\u1ebfu x\u00e3""]")
        Case U("Thi\u1ebfu \u0111\u1ed1i t\u01b0\u1ee3ng"): ChiTietM = U("[#""CT|Thi\u1ebfu \u0111\u1ed1i t\u01b0\u1ee3ng""]")
        Case U("Thi\u1ebfu \u0111\u01b0\u1eddng l\u00e2y"): ChiTietM = U("[#""CT|Thi\u1ebfu \u0111\u01b0\u1eddng l\u00e2y""]")
        Case U("HTCT c\u1ea7n r\u00e0 so\u00e1t"): ChiTietM = U("[#""CT|HTCT c\u1ea7n r\u00e0 so\u00e1t""]")
        Case U("\u0110\u1ed1i t\u01b0\u1ee3ng nguy c\u01a1 kh\u00f4ng ph\u00f9 h\u1ee3p v\u1edbi \u0111\u01b0\u1eddng l\u00e2y truy\u1ec1n"): ChiTietM = U("[#""CT|L\u1ed7i \u0110T\u2013\u0110L""]")
        Case U("Ng\u00e0y b\u1eaft \u0111\u1ea7u \u0111i\u1ec1u tr\u1ecb ARV tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh"): ChiTietM = U("[#""CT|ARV tr\u01b0\u1edbc XNK\u0110""]")
        Case U("T\u00ecnh tr\u1ea1ng AIDS nh\u01b0ng thi\u1ebfu ng\u00e0y ch\u1ea9n \u0111o\u00e1n AIDS"): ChiTietM = U("[#""CT|AIDS thi\u1ebfu ng\u00e0y""]")
        Case U("Ng\u00e0y t\u1eed vong tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh"): ChiTietM = U("[#""CT|TV tr\u01b0\u1edbc XNK\u0110""]")
        Case U("C\u00f3 ng\u00e0y t\u1eed vong nh\u01b0ng tr\u1ea1ng th\u00e1i v\u1eabn c\u00f2n s\u1ed1ng"): ChiTietM = U("[#""CT|C\u00f3 ng\u00e0y TV nh\u01b0ng c\u00f2n s\u1ed1ng""]")
        Case U("Ph\u1ee5 n\u1eef mang thai nh\u01b0ng gi\u1edbi t\u00ednh kh\u00f4ng ph\u1ea3i n\u1eef"): ChiTietM = U("[#""CT|PNMT gi\u1edbi nam""]")
        Case U("Thi\u1ebfu ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh ho\u1eb7c c\u00f3 ng\u00e0y sau ng\u00e0y xu\u1ea5t d\u1eef li\u1ec7u"): ChiTietM = U("[#""CT|Ng\u00e0y kh\u00f4ng h\u1ee3p l\u1ec7""]")
        Case U("N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7"): ChiTietM = U("[#""CT|N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7""]")
        Case U("Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 s\u1ed1 CCCD/CMND/BHYT"): ChiTietM = U("[#""CT|Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 gi\u1ea5y t\u1edd""]")
        Case U("Nghi tr\u00f9ng (HIV INFO)"): ChiTietM = U("[#""CT|Nghi tr\u00f9ng (HIV INFO)""]")
        Case U("Tr\u00f9ng CCCD"): ChiTietM = U("[#""CT|Tr\u00f9ng CCCD""]")
        Case U("Tr\u00f9ng t\u1ed5 h\u1ee3p"): ChiTietM = U("[#""CT|Tr\u00f9ng t\u1ed5 h\u1ee3p""]")
        Case U("Tr\u00f9ng H\u1ecd t\u00ean + N\u0103m sinh + Ng\u00e0y XNK\u0110"): ChiTietM = U("[#""CT|Tr\u00f9ng ng\u00e0y XNK\u0110""]")
        Case U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 l\u1ed7i logic"): ChiTietM = CtTong(9)
        Case U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 c\u1edd (l\u1ed7i logic ho\u1eb7c tr\u00f9ng)"): ChiTietM = CtTong(13)
        Case Else: ChiTietM = """"""
    End Select
End Function

' Danh sach ten co loi (M list); n = 9 (chi loi logic) hoac 12 (ca trung lap)
Private Function DSLoi(ByVal n As Long) As String
    Dim s As String
    s = "{"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("L\u1ed7i \u0110T\u2013\u0110L") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("ARV tr\u01b0\u1edbc XNK\u0110") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("AIDS thi\u1ebfu ng\u00e0y") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("TV tr\u01b0\u1edbc XNK\u0110") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("C\u00f3 ng\u00e0y TV nh\u01b0ng c\u00f2n s\u1ed1ng") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("PNMT gi\u1edbi nam") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Ng\u00e0y kh\u00f4ng h\u1ee3p l\u1ec7") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 gi\u1ea5y t\u1edd") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Nghi tr\u00f9ng (HIV INFO)") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Tr\u00f9ng CCCD") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Tr\u00f9ng t\u1ed5 h\u1ee3p") & """"
    s = s & IIf(Len(s) > 1, ",", "") & """" & U("Tr\u00f9ng ng\u00e0y XNK\u0110") & """"
    s = s & "}"
    DSLoi = "List.FirstN(" & s & ", " & n & ")"
End Function

Private Function CtTong(ByVal n As Long) As String
    CtTong = "Text.Combine(List.Transform(List.Select(" & DSLoi(n) & ", (c) => Record.Field(_, c) = 1), " & _
        "(c) => c & "": "" & (let t = Record.FieldOrDefault(_, ""CT|"" & c, null) in if t = null then """" else t)), "" | "")"
End Function

Private Function DanhSachNhan() As String
    Dim s As String
    s = "|"
    s = s & U("Thi\u1ebfu CCCD/CMND") & "|"
    s = s & U("Thi\u1ebfu x\u00e3/ph\u01b0\u1eddng") & "|"
    s = s & U("Thi\u1ebfu \u0111\u1ed1i t\u01b0\u1ee3ng") & "|"
    s = s & U("Thi\u1ebfu \u0111\u01b0\u1eddng l\u00e2y") & "|"
    s = s & U("HTCT c\u1ea7n r\u00e0 so\u00e1t") & "|"
    s = s & U("\u0110\u1ed1i t\u01b0\u1ee3ng nguy c\u01a1 kh\u00f4ng ph\u00f9 h\u1ee3p v\u1edbi \u0111\u01b0\u1eddng l\u00e2y truy\u1ec1n") & "|"
    s = s & U("Ng\u00e0y b\u1eaft \u0111\u1ea7u \u0111i\u1ec1u tr\u1ecb ARV tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh") & "|"
    s = s & U("T\u00ecnh tr\u1ea1ng AIDS nh\u01b0ng thi\u1ebfu ng\u00e0y ch\u1ea9n \u0111o\u00e1n AIDS") & "|"
    s = s & U("Ng\u00e0y t\u1eed vong tr\u01b0\u1edbc ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh") & "|"
    s = s & U("C\u00f3 ng\u00e0y t\u1eed vong nh\u01b0ng tr\u1ea1ng th\u00e1i v\u1eabn c\u00f2n s\u1ed1ng") & "|"
    s = s & U("Ph\u1ee5 n\u1eef mang thai nh\u01b0ng gi\u1edbi t\u00ednh kh\u00f4ng ph\u1ea3i n\u1eef") & "|"
    s = s & U("Thi\u1ebfu ng\u00e0y XN kh\u1eb3ng \u0111\u1ecbnh ho\u1eb7c c\u00f3 ng\u00e0y sau ng\u00e0y xu\u1ea5t d\u1eef li\u1ec7u") & "|"
    s = s & U("N\u0103m sinh kh\u00f4ng h\u1ee3p l\u1ec7") & "|"
    s = s & U("Kh\u00f4ng c\u00f3 th\u1ef1c t\u1ebf nh\u01b0ng c\u00f3 s\u1ed1 CCCD/CMND/BHYT") & "|"
    s = s & U("Nghi tr\u00f9ng (HIV INFO)") & "|"
    s = s & U("Tr\u00f9ng CCCD") & "|"
    s = s & U("Tr\u00f9ng t\u1ed5 h\u1ee3p") & "|"
    s = s & U("Tr\u00f9ng H\u1ecd t\u00ean + N\u0103m sinh + Ng\u00e0y XNK\u0110") & "|"
    s = s & U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 l\u1ed7i logic") & "|"
    s = s & U("H\u1ed3 s\u01a1 c\u00f3 \u00edt nh\u1ea5t 1 c\u1edd (l\u1ed7i logic ho\u1eb7c tr\u00f9ng)") & "|"
    DanhSachNhan = s
End Function

Private Function LocM(ByVal tenO As String, ByVal cot As String) As String
    Dim v As String
    v = CStr(NR(tenO).Value)
    If v = "*" Or v = "" Then Exit Function
    LocM = " and [#""" & cot & """] = """ & Replace(v, """", """""") & """"
End Function

' Hien trang cu tru: chon nhieu (danh dau x o DASHBOARD cot U)
Private Function LocHTCT() As String
    Dim c As Range, ds As String
    For Each c In NR("sel_HTCT").Cells
        If Len(Trim$(CStr(c.Value))) > 0 Then
            ds = ds & IIf(Len(ds) > 0, ",", "") & """" & Replace(CStr(c.Offset(0, -2).Value), """", """""") & """"
        End If
    Next c
    If Len(ds) > 0 Then LocHTCT = " and List.Contains({" & ds & "}, [#""HTCT t\u1ec9nh HT""])"
End Function

Private Function TenHTCT() As String
    Dim c As Range, ds As String
    For Each c In NR("sel_HTCT").Cells
        If Len(Trim$(CStr(c.Value))) > 0 Then ds = ds & IIf(Len(ds) > 0, "; ", "") & CStr(c.Offset(0, -2).Value)
    Next c
    If Len(ds) = 0 Then ds = "*"
    TenHTCT = ds
End Function

Public Sub XemDS()
    Dim sh As Worksheet, r As Long, cot As Long, nhan As String, dk As String, m As String, d As Date
    Dim v As Variant, n As Long, nb As Workbook, ws As Worksheet, locTxt As String, laGop As Boolean, laTrung As Boolean
    On Error GoTo Loi
    Set sh = ThisWorkbook.Worksheets("CHAT_LUONG")
    r = sh.Buttons(Application.Caller).TopLeftCell.Row
    cot = sh.Buttons(Application.Caller).TopLeftCell.Column
    If Not FileDuLieuOK() Then MsgBox MSG_KHONGFILE(), vbExclamation: Exit Sub
    If Not QueryTonTai("HIV_FULL") Then MsgBox MSG_CHUACD(), vbExclamation: Exit Sub
    If cot >= 13 Then
        ' ---- danh sach ban ghi da gop tu dong (muc 0): ca chinh - ca bi gop - truong lay bo sung ----
        laGop = True
        nhan = CStr(sh.Cells(r, 11).Value)
        If IsNumeric(Left$(nhan, 1)) Then
            m = "let N = DS_TRUNG, L = Table.SelectRows(N, each Text.StartsWith([#""B\u01b0\u1edbc""], """ & Left$(nhan, 1) & """)) in L"
        Else
            m = "let N = DS_TRUNG in N"
        End If
        m = U(m)
        locTxt = MSG_KHONGLOC()
    Else
        nhan = CStr(sh.Cells(r, 1).Value)
        dk = DieuKienM(nhan)
        If dk = "" Then Exit Sub
        laTrung = (InStr(1, dk, U("Nh\u00f3m tr\u00f9ng"), vbBinaryCompare) > 0)
        d = NR("NgayChot").Value
        m = "[#""Ng\u00e0y XNK\u0110""] <> null and [#""Ng\u00e0y XNK\u0110""] <= #date(" & Year(d) & "," & Month(d) & "," & Day(d) & ") and " & dk
    m = m & LocM("c_Tinh", U("T\u1ec9nh HT"))
    m = m & LocM("c_KV", U("Khu v\u1ef1c (t\u1ec9nh c\u0169)"))
    m = m & LocM("c_Xa", U("X\u00e3 HT"))
    m = m & LocM("c_Gioi", U("Gi\u1edbi"))
    m = m & LocM("c_Tuoi", U("Nh\u00f3m tu\u1ed5i C\u0110"))
    m = m & LocM("c_DT", U("\u0110\u1ed1i t\u01b0\u1ee3ng 2"))
        m = m & LocHTCT()
        m = "let Nguon = HIV_FULL, Loc = Table.SelectRows(Nguon, each " & m & "), " & _
            "CT = Table.AddColumn(Loc, ""L\u1ed7i c\u1ea7n r\u00e0 so\u00e1t (chi ti\u1ebft)"", each " & ChiTietM(nhan) & ", type text), " & _
            "Chon = Table.SelectColumns(CT, {""M\u00e3 BN"",""L\u1ed7i c\u1ea7n r\u00e0 so\u00e1t (chi ti\u1ebft)"",""X\u00e3 HT"",""Khu v\u1ef1c (t\u1ec9nh c\u0169)"",""T\u1ec9nh HT"",""C\u01a1 s\u1edf \u0110T"",""Gi\u1edbi"",""N\u0103m sinh"",""Ng\u00e0y XNK\u0110""}), " & _
            "SapXep = Table.Sort(Chon, {{""T\u1ec9nh HT"", Order.Ascending}, {""X\u00e3 HT"", Order.Ascending}, {""M\u00e3 BN"", Order.Ascending}}) in SapXep"
        m = U(m)
        locTxt = MSG_LOCDB() & " " & NR("c_Tinh").Value & " / " & NR("c_KV").Value & " / " & NR("c_Xa").Value & _
            " / " & TenHTCT() & " / " & NR("c_Gioi").Value & " / " & NR("c_Tuoi").Value & " / " & NR("c_DT").Value
    End If
    Application.ScreenUpdating = False
    Application.StatusBar = MSG_DANGXUAT()
    On Error Resume Next
    ThisWorkbook.Queries.FastCombine = True
    If QueryTonTai("DS_TAM") Then ThisWorkbook.Queries("DS_TAM").Delete
    On Error GoTo Loi
    ThisWorkbook.Queries.Add Name:="DS_TAM", Formula:=m
    v = TaiQueryVaoMang("DS_TAM", n)
    ThisWorkbook.Queries("DS_TAM").Delete
    Set nb = Workbooks.Add(xlWBATWorksheet)
    Set ws = nb.Worksheets(1)
    ws.Cells.Font.Name = "Aptos": ws.Cells.Font.Size = 12
    ws.Range("A1").Value = MSG_NOIBO() & " " & nhan & " (" & n & ")"
    ws.Range("A1").Font.Bold = True: ws.Range("A1").Font.Color = RGB(192, 0, 0)
    ws.Range("A2").Value = locTxt
    ws.Range("A2").Font.Italic = True
    ws.Range("A3").Value = MSG_QT() & " " & QuyTac(IIf(laGop, "GOP", nhan))
    ws.Range("A3").Font.Color = RGB(31, 78, 121)
    ws.Range("A5").Resize(UBound(v, 1), UBound(v, 2)).Value = v
    If n = 0 Then ws.Range("A6").EntireRow.ClearContents
    If laTrung Then
        ws.Range("A5").Value = U("M\u00e3 BN (ca x\u1eed l\u00fd)")
        ws.Range("B5").Value = U("Tr\u00f9ng v\u1edbi m\u00e3 BN n\u00e0o / c\u1ea7n r\u00e0 so\u00e1t")
    End If
    ws.Rows(5).Font.Bold = True
    ws.Rows(5).Interior.Color = RGB(221, 235, 247)
    If laGop Then
        ws.Columns("C").NumberFormat = "dd/mm/yyyy"
        ws.Columns("E:F").NumberFormat = "dd/mm/yyyy"
        ws.Columns("A:I").AutoFit
        ws.Columns("G").ColumnWidth = 80
        ws.Columns("G").WrapText = True
    Else
        ws.Columns("I").NumberFormat = "dd/mm/yyyy"
        ws.Columns("A:I").AutoFit
        ws.Columns("B").ColumnWidth = 90
        ws.Columns("B").WrapText = True
    End If
    ws.Range("A1:A3").WrapText = False
    ActiveWindow.FreezePanes = False
    ws.Range("A6").Select
    ActiveWindow.FreezePanes = True
    nb.Saved = True
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub
Loi:
    On Error Resume Next
    If QueryTonTai("DS_TAM") Then ThisWorkbook.Queries("DS_TAM").Delete
    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

Private Function QuyTac(ByVal nhan As String) As String
    Dim c As Range
    On Error Resume Next
    For Each c In NR("rng_QuyTac").Columns(1).Cells
        If CStr(c.Value) = nhan Then QuyTac = CStr(c.Offset(0, 1).Value): Exit Function
    Next c
End Function

' Dat nut "Xem DS" canh moi dong co trong danh sach (cot D) va muc 0 gop trung (cot M) sheet CHAT_LUONG
Private Sub TaoNutXemDS()
    Dim sh As Worksheet, r As Long, ds As String, b As Object, nhan As String, c As Range
    Set sh = ThisWorkbook.Worksheets("CHAT_LUONG")
    For r = sh.Buttons.Count To 1 Step -1
        If Left$(sh.Buttons(r).Name, 6) = "btnDS_" Then sh.Buttons(r).Delete
    Next r
    ds = DanhSachNhan()
    For r = 4 To 90
        nhan = CStr(sh.Cells(r, 1).Value)
        If Len(nhan) > 0 And InStr(1, ds, "|" & nhan & "|", vbBinaryCompare) > 0 Then ThemNutDS sh, sh.Cells(r, 4), "btnDS_" & r
    Next r
    For r = 6 To 9
        If Len(CStr(sh.Cells(r, 11).Value)) > 0 Then ThemNutDS sh, sh.Cells(r, 13), "btnDS_G" & r
    Next r
End Sub

Private Sub ThemNutDS(ByVal sh As Worksheet, ByVal c As Range, ByVal nm As String)
    Dim b As Object
    Set b = sh.Buttons.Add(c.Left + 2, c.Top + 1, c.Width - 4, c.Height - 2)
    b.Name = nm
    b.OnAction = "XemDS"
    b.Characters.Text = MSG_XEM()
    b.Font.Name = "Aptos": b.Font.Size = 12
End Sub

' ---- 7. Xuat file ban do (easy-map): sheet "Du lieu xa" + "Tu dien du lieu"; chi so tong hop, khong co ma BN ----
Public Sub XuatBanDo()
    Dim src As Worksheet, nb As Workbook, ws As Worksheet, rg As Range, fn As String, thuMuc As String
    On Error GoTo Loi
    Set src = ThisWorkbook.Worksheets("BAN_DO_XA")
    Set rg = src.Range("A1").CurrentRegion
    If rg.Rows.Count < 2 Then MsgBox MSG_BDTRONG(), vbExclamation: Exit Sub
    Application.ScreenUpdating = False
    Set nb = Workbooks.Add(xlWBATWorksheet)
    Set ws = nb.Worksheets(1)
    ws.Name = U("D\u1eef li\u1ec7u x\u00e3")
    ws.Range("A1").Resize(rg.Rows.Count, rg.Columns.Count).Value = rg.Value
    ws.Cells.Font.Name = "Aptos": ws.Cells.Font.Size = 12
    ws.Rows(1).Font.Bold = True
    ws.Columns.AutoFit
    Set rg = NR("rng_TuDienBD")
    Set ws = nb.Worksheets.Add(After:=nb.Worksheets(1))
    ws.Name = U("T\u1eeb \u0111i\u1ec3n d\u1eef li\u1ec7u")
    ws.Range("A1").Resize(rg.Rows.Count, rg.Columns.Count).Value = rg.Value
    ws.Cells.Font.Name = "Aptos": ws.Cells.Font.Size = 12
    ws.Rows(1).Font.Bold = True
    ws.Columns("A").ColumnWidth = 36
    ws.Columns("B").ColumnWidth = 100
    ws.Columns("B").WrapText = True
    nb.Worksheets(1).Activate
    thuMuc = ThisWorkbook.Path
    If Len(thuMuc) = 0 Then thuMuc = Left$(ThuMucDL(), Len(ThuMucDL()) - 1)
    fn = thuMuc & "\BanDo_Xa_" & Format(Now, "yyyymmdd_hhnn") & ".xlsx"
    Application.DisplayAlerts = False
    nb.SaveAs Filename:=fn, FileFormat:=51
    Application.DisplayAlerts = True
    Application.ScreenUpdating = True
    MsgBox MSG_BDXONG() & vbCrLf & fn, vbInformation
    Exit Sub
Loi:
    Application.DisplayAlerts = True
    Application.ScreenUpdating = True
    MsgBox ERRMSG() & vbCrLf & Err.Description, vbExclamation
End Sub

' ---- 5. Ve treemap nhom doi tuong (Excel 2016+) thay cho bieu do thanh tam thoi ----
Public Sub TaoTreemap()
    TaoMotTreemap "TM_MPH", "$A$1668:$B$1683", U("S\u1ed1 HIV m\u1edbi ph\u00e1t hi\u1ec7n theo nh\u00f3m \u0111\u1ed1i t\u01b0\u1ee3ng (9 n\u0103m g\u1ea7n nh\u1ea5t)")
    TaoMotTreemap "TM_CS", "$A$1758:$B$1773", U("S\u1ed1 HIV c\u00f2n s\u1ed1ng theo nh\u00f3m \u0111\u1ed1i t\u01b0\u1ee3ng")
    TaoMotTreemap "TM_TV", "$A$1811:$B$1826", U("S\u1ed1 HIV t\u1eed vong theo nh\u00f3m \u0111\u1ed1i t\u01b0\u1ee3ng")
End Sub

Private Sub TaoMotTreemap(ByVal nm As String, ByVal addr As String, ByVal title As String)
    Dim sh As Worksheet, co As ChartObject, shp As Shape
    Dim L As Double, T As Double, W As Double, H As Double
    Set sh = ThisWorkbook.Worksheets("DASHBOARD")
    On Error Resume Next
    Set co = sh.ChartObjects(nm)
    On Error GoTo 0
    If co Is Nothing Then Exit Sub
    L = co.Left: T = co.Top: W = co.Width: H = co.Height
    On Error GoTo KhongHoTro
    Set shp = sh.Shapes.AddChart2(-1, 117, L, T, W, H)
    With shp.Chart
        .SetSourceData Source:=ThisWorkbook.Worksheets("TINH_TOAN").Range(addr)
        .HasTitle = True
        .ChartTitle.Text = title
        .HasLegend = False
        .ChartArea.Font.Name = "Aptos"
        .ChartArea.Font.Size = 12
        With .FullSeriesCollection(1)
            .HasDataLabels = True
            .DataLabels.ShowCategoryName = True
            .DataLabels.ShowValue = True
        End With
    End With
    co.Delete
    shp.Name = nm & "_TM"
    Exit Sub
KhongHoTro:
    On Error Resume Next
    If Not shp Is Nothing Then shp.Delete
End Sub
