@echo off
REM Double-click after updating the app's files, so the background app picks up the new version.
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (-not (Get-ScheduledTask -TaskName 'TodoCalendar' -ErrorAction SilentlyContinue)) { Write-Host 'Automatic start is not installed. Run install-autostart.bat first (or use start.bat).'; exit }; Stop-ScheduledTask -TaskName 'TodoCalendar'; Start-Sleep -Seconds 2; Start-ScheduledTask -TaskName 'TodoCalendar'; Write-Host 'Restarted. Refresh the page on your phone.'"
pause
