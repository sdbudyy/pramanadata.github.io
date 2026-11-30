@echo off
REM Study 02: rebuild the StatCan evidence files. Double-click to run.
cd /d "%~dp0"
echo Pulling from Statistics Canada... > pull_log.txt
python pull_statcan.py >> pull_log.txt 2>&1
if errorlevel 1 py pull_statcan.py >> pull_log.txt 2>&1
type pull_log.txt
echo.
echo Done. You can close this window and tell Claude it ran.
pause
