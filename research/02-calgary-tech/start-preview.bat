@echo off
REM Local preview of the Pramana site. Nothing is pushed or published.
REM Keep this window open while you look at the site; close it to stop the preview.
cd /d "%~dp0\..\.."
start "" cmd /c "timeout /t 8 >nul & start http://localhost:4321/pramanadata.github.io/studies/is-calgary-canadas-fastest-growing-tech-city/"
npm run dev
pause
