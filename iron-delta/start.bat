@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
    "runtime\node.exe" server.js --open
    goto done
)
where node >nul 2>nul || (echo Please install Node.js 22 or newer. & pause & exit /b 1)
if not exist node_modules\three\build\three.module.js (
    call npm.cmd ci --registry=https://registry.npmjs.org --ignore-scripts --omit=dev
    if errorlevel 1 goto done
)
node server.js --open
:done
pause
