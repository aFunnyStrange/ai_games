@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js 22 or newer. & pause & exit /b 1)
if not exist node_modules\three call npm.cmd ci --registry=https://registry.npmjs.org
node server.js --open
pause
