@echo off
title WhatsApp AI Sales Agent - Build Single EXE
color 0B
cls

echo ======================================================================
echo  WhatsApp AI Sales Agent - Single-EXE Builder for Windows
echo  Produces ONE Setup.exe (dashboard + OpenWA gateway inside)
echo ======================================================================
echo.

:: 0. Must run from the project root
if not exist package.json (
    echo [X] ERROR: Run this file from the project root folder
    echo     (the folder containing package.json).
    pause
    exit /b 1
)

:: 1. Node.js check (auto-install via winget, same as run-agent.bat)
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [!] Node.js not found - installing LTS...
    powershell -Command "start-process winget -ArgumentList 'install --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements' -Wait" 2>nul
    set "PATH=%ProgramFiles%\nodejs;%APPDATA%\npm;%PATH%"
)
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [X] ERROR: Node.js is required. Install it from https://nodejs.org then re-run.
    pause
    exit /b 1
)
node --version
echo.

:: 2. Python check (only needed once, for icons - skipped if icon.ico exists)
if not exist public\icon.ico (
    where python >nul 2>nul
    if %errorlevel% neq 0 (
        echo [!] Python not found - installing to generate app icons...
        powershell -Command "start-process winget -ArgumentList 'install --id Python.Python.3.12 --silent --accept-package-agreements --accept-source-agreements' -Wait" 2>nul
        set "PATH=%LocalAppData%\Programs\Python\Python312;%LocalAppData%\Programs\Python\Python312\Scripts;%PATH%"
    )
    echo [*] Generating app icons...
    python scripts\generate-icons.py
    if %errorlevel% neq 0 (
        echo [X] ERROR: icon generation failed.
        pause
        exit /b 1
    )
) else (
    echo [v] Icons already present - skipping generation.
)
echo.

:: 3. Dependencies
echo [*] Installing app dependencies (first run takes a few minutes)...
call npm install --no-audit --no-fund
if %errorlevel% neq 0 (
    echo [X] ERROR: npm install failed.
    pause
    exit /b 1
)
echo.

:: 4. OpenWA gateway sidecar (bundled INSIDE the exe)
echo [*] Fetching and building OpenWA gateway sidecar...
call npm run openwa:fetch
if %errorlevel% neq 0 (
    echo.
    echo [!] WARNING: OpenWA sidecar build failed - continuing WITHOUT bundled gateway.
    echo [!] The exe will still work, but needs an external gateway URL in Settings.
    echo.
    pause
)
echo.

:: 5. Production build (Next.js standalone server)
echo [*] Building production app...
call npm run build
if %errorlevel% neq 0 (
    echo [X] ERROR: production build failed.
    pause
    exit /b 1
)
call npm run standalone:prepare
if %errorlevel% neq 0 (
    echo [X] ERROR: standalone prepare failed.
    pause
    exit /b 1
)
call npm run openwa:bundle
if %errorlevel% neq 0 (
    echo [X] ERROR: openwa bundle failed.
    pause
    exit /b 1
)
echo.

:: 6. Make the single Setup.exe
echo [*] Packaging single Windows Setup.exe (this takes a few minutes)...
if not exist "%~d0\temp" mkdir "%~d0\temp" 2>nul
set "TEMP=%~d0\temp"
set "TMP=%~d0\temp"
call npx electron-forge make --platform=win32
if %errorlevel% neq 0 (
    echo [X] ERROR: packaging failed.
    pause
    exit /b 1
)
echo.
echo ======================================================================
echo  SUCCESS! Your single-file installer is ready:
echo.
dir /b out\make\squirrel.windows\x64\*.exe 2>nul
echo.
echo  Full path: %CD%\out\make\squirrel.windows\x64\
echo  Double-click the Setup.exe on ANY Windows PC - no Node.js needed.
echo ======================================================================
echo.
explorer out\make\squirrel.windows\x64
pause
