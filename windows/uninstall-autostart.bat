@echo off
REM Double-click to STOP the to-do calendar starting automatically, and stop it now.
REM Your data is not touched.
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "Stop-ScheduledTask -TaskName 'TodoCalendar' -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName 'TodoCalendar' -Confirm:$false -ErrorAction SilentlyContinue; Remove-NetFirewallRule -DisplayName 'To-do calendar (Tailscale only)' -ErrorAction SilentlyContinue; Write-Host 'Automatic start removed and the app stopped. Use start.bat to run it in a window.'"
pause
