@echo off
REM Rebuilds Show Captain on Windows. Requires Node.js 20+ (https://nodejs.org).
call npm install || exit /b 1
call npm test || exit /b 1
call npm run dist || exit /b 1
echo.
echo Done. See the "dist" folder.
