@echo off
REM Shows what the background app has been doing (start-ups, backups, errors).
if exist "%~dp0..\data\server.log" (
  start "" notepad "%~dp0..\data\server.log"
) else (
  echo No log yet. The log is only written when the app runs via the automatic start.
  pause
)
