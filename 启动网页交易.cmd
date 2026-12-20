@echo off
setlocal
set "desk=%~dp0dist\X4Markets.Live"
if exist "%desk%\X4Markets.Live.exe" goto ready
dotnet publish "%~dp0live\X4Markets.Live.csproj" --configuration Release --nologo --output "%desk%" -p:DebugType=None -p:DebugSymbols=false
if errorlevel 1 goto failed
:ready
"%desk%\X4Markets.Live.exe"
if errorlevel 1 goto failed
exit /b 0
:failed
echo See live\README.md for setup and troubleshooting.
pause
exit /b 1
