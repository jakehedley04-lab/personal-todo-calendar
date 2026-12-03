@echo off
REM Double-click this file to start the to-do website.
REM Keep the window open while you want the site to work.
cd /d "%~dp0"

REM Windows blocks normal programs from writing inside Program Files.
echo "%~dp0" | find /i "Program Files" >nul
if not errorlevel 1 (
  echo.
  echo  PROBLEM: this folder is inside "Program Files", which Windows locks.
  echo  The app can't install or save your data here.
  echo.
  echo  Fix: move the whole folder to somewhere like C:\todo-calendar
  echo  then double-click start.bat in the new location.
  echo.
  pause
  exit /b 1
)

if not exist node_modules\express (
  echo First run: installing dependencies...
  call npm install --omit=dev
  if errorlevel 1 (
    echo.
    echo  PROBLEM: installing dependencies failed - see the messages above.
    echo  Try moving this folder to C:\todo-calendar and running start.bat again.
    echo.
    pause
    exit /b 1
  )
)
call npm start
pause
