@echo off
setlocal
set "PC_DIR=%~dp0pc"
if not exist "%PC_DIR%\server.cjs" set "PC_DIR=%~dp0."
set "RUNTIME=node.exe"
if exist "%PC_DIR%\node.exe" set "RUNTIME=%PC_DIR%\node.exe"
"%RUNTIME%" "%PC_DIR%\server.cjs" %*
if errorlevel 1 pause
