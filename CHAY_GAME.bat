@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Game So Sanh - Xuong phim chibi 3D
rem ======================================================================
rem  GAME SO SANH - bam dup file nay la chay.
rem  - Neu chua co phan mem: tu tai tu GitHub vao thu muc canh file nay.
rem  - Tu kiem tra va cai: Python, Node.js, ffmpeg, trinh duyet quay video,
rem    giong doc tam, thu vien game. Moi thu cai rieng trong .runtime va
rem    .venv cua thu muc phan mem (khong can quyen admin).
rem  - Sau do tu mo TRINH DUYET: moi thao tac lam tren trang web.
rem  - Tu lan 2: chay ngam, khong hien cua so nay.
rem    (Muon xem log truc tiep: CHAY_GAME.bat hien)
rem ======================================================================

set "HERE=%~dp0"
set "APP=%HERE%"
if exist "%HERE%src\engine.js" goto :have_app
set "APP=%HERE%game-sosanh\"
if exist "%APP%src\engine.js" goto :have_app

echo.
echo  [1/3] Chua co phan mem - dang tai tu GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol='Tls12';" ^
  "$z=Join-Path $env:TEMP 'game-sosanh.zip'; $t=Join-Path $env:TEMP 'game-sosanh-x';" ^
  "Invoke-WebRequest -UseBasicParsing 'https://github.com/alohabeauty36-bot/game-sosanh/archive/refs/heads/main.zip' -OutFile $z;" ^
  "if (Test-Path $t) { Remove-Item $t -Recurse -Force }; Expand-Archive $z $t -Force;" ^
  "Move-Item (Join-Path $t 'game-sosanh-main') '%HERE%game-sosanh'; Remove-Item $z,$t -Recurse -Force"
if not exist "%APP%src\engine.js" (
  echo  Khong tai duoc phan mem. Kiem tra ket noi Internet roi chay lai.
  pause & exit /b 1
)

:have_app
cd /d "%APP%"

rem ---------- tim Python 3.10+ ----------
set "PY="
if exist ".runtime\python\python.exe" set PY="%CD%\.runtime\python\python.exe"
if not defined PY call :try_py py -3.12
if not defined PY call :try_py py -3.11
if not defined PY call :try_py py -3
if not defined PY call :try_py python
if defined PY goto :have_py

echo.
echo  [2/3] Chua co Python 3.10+ - dang tai Python 3.12 (cai rieng, khong can admin)...
set "PYEXE=%TEMP%\python-3.12.8-amd64.exe"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "[Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing 'https://www.python.org/ftp/python/3.12.8/python-3.12.8-amd64.exe' -OutFile '%PYEXE%'"
if not exist "%PYEXE%" (
  echo  Khong tai duoc Python. Kiem tra ket noi Internet roi chay lai.
  pause & exit /b 1
)
"%PYEXE%" /quiet InstallAllUsers=0 TargetDir="%CD%\.runtime\python" PrependPath=0 Include_launcher=0 Include_test=0 Include_doc=0 Shortcuts=0 AssociateFiles=0
del "%PYEXE%" >nul 2>&1
if not exist ".runtime\python\python.exe" (
  echo  Cai Python khong thanh cong.
  pause & exit /b 1
)
set PY="%CD%\.runtime\python\python.exe"

:have_py
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
rem Da cai lan dau roi -> chay ngam (khong cua so), trinh duyet tu mo.
if "%~1"=="" if exist ".venv\Scripts\pythonw.exe" if exist "web\dist\game.js" (
  start "" ".venv\Scripts\pythonw.exe" tools\gss.py app
  exit /b 0
)
echo.
echo  [3/3] Lan dau: dang cai moi truong. Trinh duyet se tu mo de ban theo doi.
echo        Moi thao tac lam tren trinh duyet - khong can go gi o day.
%PY% tools\gss.py %*
echo.
pause
exit /b 0

:try_py
rem %* = lenh python; chi nhan neu la Python that (khong phai loi tat Microsoft Store) va >= 3.10
for /f "delims=" %%V in ('%* -c "import sys;print(1 if sys.version_info>=(3,10) else 0)" 2^>nul') do (
  if "%%V"=="1" set "PY=%*"
)
exit /b 0
