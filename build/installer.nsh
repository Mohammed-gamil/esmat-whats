; Custom branded NSIS installer experience for Whats-Flow (Quart)
; Warm Alabaster onboarding copy + smooth live progress + clear component details.

!define MUI_INSTFILESPAGE_PROGRESSBAR smooth
ShowInstDetails show

; Welcome page onboarding copy
!define MUI_WELCOMEPAGE_TITLE "Welcome to Whats-Flow (Quart)"
!define MUI_WELCOMEPAGE_TEXT "Whats-Flow is a 100% self-contained desktop engine for WhatsApp bulk outreach, smart anti-ban pacing, and lead response tracking.$\r$\n$\r$\nWhat will be installed:$\r$\n  • Desktop App & Embedded Local Server$\r$\n  • Built-in WhatsApp Gateway (Baileys)$\r$\n  • Local SQLite Database (data stays on your PC)$\r$\n$\r$\nNo Node.js, Python, or external browser is required.$\r$\nClick Next to choose your install location."

; Finish page copy
!define MUI_FINISHPAGE_TITLE "Whats-Flow is Ready"
!define MUI_FINISHPAGE_TEXT "Setup has finished installing Whats-Flow (Quart) on your computer.$\r$\n$\r$\nOn first launch, you can pick your Warm Alabaster or Matte Charcoal theme and link your WhatsApp number by scanning the QR code."
!define MUI_FINISHPAGE_RUN_TEXT "Launch Whats-Flow (Quart)"

; Automatically close ANY running process launched from $INSTDIR (regardless of exe name)
; plus whats-flow.exe so updates and uninstalls never fail with "file is open / cannot delete".
!macro _wfKillRunning
  DetailPrint "Closing running Whats-Flow processes..."
  nsExec::ExecToStack 'powershell -NoProfile -WindowStyle Hidden -Command "Get-Process | Where-Object { $$_.Path -and $$_.Path.StartsWith(\"$INSTDIR\", [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue"'
  Pop $0
  Pop $1
  nsExec::ExecToStack 'taskkill /F /T /IM whats-flow.exe'
  Pop $0
  Pop $1
  Sleep 800
!macroend

!macro customCheckAppRunning
  !insertmacro _wfKillRunning
!macroend

!macro customUnInit
  !insertmacro _wfKillRunning
!macroend

; Branded component status messages displayed during installation
!macro customInstall
  !insertmacro _wfKillRunning
  DetailPrint "Setting up Whats-Flow (Quart) runtime components..."
  DetailPrint "Installed: Desktop interface & Warm Alabaster theme assets"
  DetailPrint "Installed: Embedded Node API server & local SQLite engine"
  DetailPrint "Installed: Integrated OpenWA / Baileys WhatsApp gateway"
  DetailPrint "Configured: Per-user install directory (no Admin UAC required)"
!macroend

!macro customUnInstall
  DetailPrint "Removing Whats-Flow (Quart) application files..."
  DetailPrint "Your local campaign data in AppData is preserved."
!macroend
