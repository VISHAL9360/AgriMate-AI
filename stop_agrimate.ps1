<#
.SYNOPSIS
Cleanly stop all AgriMate services (Frontend 5174, Express Backend 5001, FastAPI ML Service 8000).
#>
$ErrorActionPreference = "Continue"
$RepoRoot = (Resolve-Path $PSScriptRoot).Path
$LogsDir = Join-Path $RepoRoot "logs"

function Stop-PidTree {
  param([int]$TargetPid, [string]$Label)
  $proc = Get-Process -Id $TargetPid -ErrorAction SilentlyContinue
  if (-not $proc) { return $false }
  & taskkill.exe /PID $TargetPid /T /F 2>$null | Out-Null
  Start-Sleep -Milliseconds 200
  if (Get-Process -Id $TargetPid -ErrorAction SilentlyContinue) {
    Stop-Process -Id $TargetPid -Force -ErrorAction SilentlyContinue
  }
  Write-Host "Stopped $Label (PID $TargetPid)." -ForegroundColor Yellow
  return $true
}

$pidFiles = @(
  @{ Name = "Vite Frontend"; File = (Join-Path $LogsDir "frontend.pid") },
  @{ Name = "Express Backend"; File = (Join-Path $LogsDir "backend.pid") },
  @{ Name = "FastAPI ML Service"; File = (Join-Path $LogsDir "fastapi.pid") }
)

foreach ($entry in $pidFiles) {
  if (Test-Path $entry.File) {
    $rawPid = (Get-Content $entry.File -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($rawPid -match '^\d+$') {
      [void](Stop-PidTree -TargetPid ([int]$rawPid) -Label $entry.Name)
    }
    Remove-Item $entry.File -Force -ErrorAction SilentlyContinue
  }
}

$portMap = @(
  @{ Port = 5174; Label = "Vite Frontend (port 5174)" },
  @{ Port = 5001; Label = "Express Backend (port 5001)" },
  @{ Port = 8000; Label = "FastAPI ML Service (port 8000)" }
)

foreach ($pm in $portMap) {
  $conns = Get-NetTCPConnection -LocalPort $pm.Port -State Listen -ErrorAction SilentlyContinue
  if ($conns) {
    $conns | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
      [void](Stop-PidTree -TargetPid ([int]$_) -Label $pm.Label)
    }
  }
}

Start-Sleep -Milliseconds 300
$remaining = Get-NetTCPConnection -LocalPort 8000,5001,5174 -State Listen -ErrorAction SilentlyContinue
if ($remaining) {
  Write-Warning "Some AgriMate ports still appear active; check running processes."
  exit 1
}

Write-Host "All AgriMate services stopped and ports 8000, 5001, 5174 are free." -ForegroundColor Green
exit 0
