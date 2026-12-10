@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "BUILD_STEP=npm install"
call npm install --offline --no-audit --no-fund
if errorlevel 1 goto :error
set "BUILD_STEP=npm run build"
call npm run build
if errorlevel 1 goto :error
set "BUILD_STEP=npm run verify"
call npm run verify
if errorlevel 1 goto :error
set "BUILD_STEP=npm run offline-check"
call npm run offline-check
if errorlevel 1 goto :error
set "BUILD_STEP=npm run dist:tinh"
call npm run dist:tinh
if errorlevel 1 goto :error
echo Da tao ban TINH trong dist\TINH.
exit /b 0

:error
echo Loi khi chay %BUILD_STEP%. Vui long xem thong bao o tren. 1>&2
exit /b 1
