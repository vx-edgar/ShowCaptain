@echo off
REM Rebuilds Show Captain on Windows. Requires Node.js 20+ (https://nodejs.org).
call npm install || exit /b 1
call npm test || exit /b 1
call npm run dist || exit /b 1
copy /Y "docs\manual.html" "dist\Show Captain Manual.html" >nul
echo.
echo Done. See the "dist" folder.
