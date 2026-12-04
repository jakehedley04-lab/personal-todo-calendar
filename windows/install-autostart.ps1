# Makes the to-do calendar start automatically when Windows starts.
# It runs in the background (no window), even before anyone logs in, and restarts
# itself if it ever stops. Run it with "install-autostart.bat" (which asks for admin).
$ErrorActionPreference = 'Stop'
$TaskName = 'TodoCalendar'
$Port = 3000
$RuleName = 'To-do calendar (Tailscale only)'
$AppDir = Split-Path -Parent $PSScriptRoot

function Fail($msg) {
  Write-Host ""
  Write-Host "PROBLEM: $msg" -ForegroundColor Red
  Write-Host ""
  exit 1
}

Write-Host ""
Write-Host "To-do calendar - set up automatic start" -ForegroundColor Cyan
Write-Host "App folder: $AppDir"

if ($AppDir -like '*Program Files*') { Fail "This folder is inside Program Files. Move it to C:\todo-calendar first." }
if (-not (Test-Path (Join-Path $AppDir 'src\server.js'))) { Fail "Can't find src\server.js. Keep this script in the app's 'windows' folder." }

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { Fail "Node.js isn't installed. Install the LTS version from https://nodejs.org, then run this again." }
Write-Host "Node.js:    $node"

# Install dependencies if needed
if (-not (Test-Path (Join-Path $AppDir 'node_modules\express'))) {
  Write-Host "Installing dependencies (first time only)..."
  Push-Location $AppDir
  & npm.cmd install --omit=dev
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { Fail "Installing dependencies failed (see above)." }
}

# Remove any older version of the task (stopping it frees the port)
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Replacing the existing automatic start..."
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Start-Sleep -Seconds 2
}

# The app must not already be running in a window (start.bat), or the port is taken.
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
  Fail "Something is already using port $Port - probably the app's black start.bat window. Close it, then run this again."
}

New-Item -ItemType Directory -Force -Path (Join-Path $AppDir 'data') | Out-Null

$action = New-ScheduledTaskAction -Execute $node `
  -Argument '--disable-warning=ExperimentalWarning src\server.js --log-file=data\server.log' `
  -WorkingDirectory $AppDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
# No time limit (the default would stop it after 3 days); restart every minute if it stops.
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Description 'Runs the personal to-do calendar website in the background.' | Out-Null
Write-Host "Automatic start installed (Task Scheduler: $TaskName)." -ForegroundColor Green

# Let devices on your Tailscale network reach the app (and nobody else on the network).
Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Action Allow -Protocol TCP `
  -LocalPort $Port -RemoteAddress @('100.64.0.0/10', 'fd7a:115c:a1e0::/48') -Profile Any | Out-Null
Write-Host "Firewall rule added: Tailscale devices can reach port $Port." -ForegroundColor Green

# Start it now and check it answers
Start-ScheduledTask -TaskName $TaskName
Write-Host "Starting..."
$ok = $false
for ($i = 0; $i -lt 15; $i++) {
  Start-Sleep -Seconds 1
  try {
    Invoke-WebRequest -Uri "http://localhost:$Port/login" -UseBasicParsing -TimeoutSec 3 | Out-Null
    $ok = $true
    break
  } catch { }
}
Write-Host ""
if ($ok) {
  Write-Host "All done! The to-do calendar is running at http://localhost:$Port" -ForegroundColor Green
  Write-Host "It will now start by itself every time Windows starts. No window needed."
} else {
  Write-Host "The automatic start is installed, but the app didn't answer yet." -ForegroundColor Yellow
  Write-Host "Wait a minute and open http://localhost:$Port. If it still fails, double-click"
  Write-Host "windows\open-log.bat to see what went wrong."
}
Write-Host ""
