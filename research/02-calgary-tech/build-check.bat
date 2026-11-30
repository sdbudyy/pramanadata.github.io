@echo off
REM Production build check for the Pramana site. Nothing is pushed or published.
REM Builds the site exactly as GitHub Pages would, saves the log, then serves the built site on port 4322.
cd /d "%~dp0\..\.."
echo Building... (log: research\02-calgary-tech\build_log.txt)
call npm run build > research\02-calgary-tech\build_log.txt 2>&1
echo exit code %ERRORLEVEL% >> research\02-calgary-tech\build_log.txt
type research\02-calgary-tech\build_log.txt
start "" cmd /c "timeout /t 6 >/dev/null & start http://localhost:4322/pramanadata.github.io/"
npm run preview -- --port 4322
pause
