@echo off
REM Double-click this file to start the to-do website.
REM Keep the window open while you want the site to work.
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing dependencies...
  call npm install --omit=dev
)
call npm start
pause
