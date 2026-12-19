@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0" || goto folder_error
set "NODEBIN=%~dp0runtime\node.exe"
if not exist "%NODEBIN%" goto incomplete
if not exist "server.mjs" goto incomplete
if not exist "offline\pinyin.mjs" goto incomplete
if /i "%~1"=="demo" (
  "%NODEBIN%" server.mjs demo
) else (
  "%NODEBIN%" server.mjs first-run --open
)
if errorlevel 1 goto failed
exit /b 0

:folder_error
echo 請將整份 ZIP 解壓縮至本機可寫入的資料夾，再執行 start.cmd。
goto failed

:incomplete
echo 找不到完整的程式檔案。請將整份 ZIP 解壓縮，保留 runtime 和 offline 資料夾。
echo Windows x64 免安裝版已包含 runtime\node.exe。

:failed
echo 啟動失敗，請確認上方訊息。若需重新解壓縮，請先保留原本的 data 資料夾。
pause
exit /b 1
