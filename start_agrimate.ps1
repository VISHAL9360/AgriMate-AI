<#
.SYNOPSIS
Start the complete AgriMate integrated stack (FastAPI GPU ML service, Express API, Vite frontend).
#>
param(
  [switch]$OpenBrowser,
  [switch]$Wait,
  [int]$ReadyTimeoutSec = 60
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path $PSScriptRoot).Path
$BackendDir = Join-Path $RepoRoot "agri\agrimate\backend"
$FrontendDir = Join-Path $RepoRoot "agri\agrimate"
$LogsDir = Join-Path $RepoRoot "logs"
$PyExe = Join-Path $RepoRoot ".venv_ml\Scripts\python.exe"
$ViteBin = Join-Path $FrontendDir "node_modules\vite\bin\vite.js"
$EnvFile = Join-Path $BackendDir ".env"

if (-not (Test-Path $PyExe)) {
  throw "Python ML environment not found at $PyExe."
}
if (-not (Test-Path $EnvFile)) {
  throw "Backend .env not found at $EnvFile. Copy .env.example to .env and set MONGODB_URI, JWT_SECRET, and ML_API_KEY."
}
if (-not (Test-Path (Join-Path $BackendDir "node_modules"))) {
  throw "Backend node_modules not found. Run 'npm install' in $BackendDir."
}
if (-not (Test-Path $ViteBin)) {
  throw "Frontend Vite binary not found at $ViteBin. Run 'npm install' in $FrontendDir."
}
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
  throw "Node.js executable not found in PATH."
}
$NodeExe = $NodeCmd.Source

foreach ($port in @(8000, 5001, 5174)) {
  $inUse = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($inUse) {
    $procIds = ($inUse | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
    throw "Port $port is already in use (PID: $procIds). Run .\stop_agrimate.ps1 first."
  }
}

if (-not (Test-Path $LogsDir)) {
  New-Item -ItemType Directory -Path $LogsDir | Out-Null
}

# Load non-empty environment variables from backend/.env into child environment without printing values
Get-Content $EnvFile | ForEach-Object {
  $line = $_.Trim()
  if (-not $line -or $line.StartsWith("#")) { return }
  $idx = $line.IndexOf("=")
  if ($idx -lt 1) { return }
  $k = $line.Substring(0, $idx).Trim()
  $v = $line.Substring($idx + 1).Trim()
  if ($v -and -not [Environment]::GetEnvironmentVariable($k, "Process")) {
    [Environment]::SetEnvironmentVariable($k, $v, "Process")
  }
}

$HasDDriveModels = Test-Path "D:\AGRIMATE_MODELS"
if (-not $env:KERAS_BACKEND) { $env:KERAS_BACKEND = "torch" }
if (-not $env:AGRIMATE_ENABLE_EXISTING_KERAS) { $env:AGRIMATE_ENABLE_EXISTING_KERAS = "true" }
if (-not $env:AGRIMATE_ENV) { $env:AGRIMATE_ENV = if ($env:NODE_ENV) { $env:NODE_ENV } else { "development" } }
if (-not $env:ML_SERVICE_URL) { $env:ML_SERVICE_URL = "http://127.0.0.1:8000" }
if (-not $env:AGRIMATE_MODELS_DIR) {
  $env:AGRIMATE_MODELS_DIR = if ($HasDDriveModels) { "D:\AGRIMATE_MODELS" } else { Join-Path $RepoRoot "AGRIMATE_MODELS" }
}
if (-not $env:AGRIMATE_ML_CONFIG) {
  $env:AGRIMATE_ML_CONFIG = if ($HasDDriveModels -and (Test-Path (Join-Path $RepoRoot "ml_platform\config.d_drive.yaml"))) {
    Join-Path $RepoRoot "ml_platform\config.d_drive.yaml"
  } else {
    Join-Path $RepoRoot "ml_platform\config.yaml"
  }
}

$startedProcs = @()
try {
  Write-Host "[1/3] Starting FastAPI ML Service on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
  $mlOut = Join-Path $LogsDir "fastapi.out.log"
  $mlErr = Join-Path $LogsDir "fastapi.err.log"
  $mlProc = Start-Process -FilePath $PyExe `
    -ArgumentList "-m", "uvicorn", "ml_platform.api.app:app", "--host", "127.0.0.1", "--port", "8000", "--workers", "1" `
    -WorkingDirectory $RepoRoot `
    -RedirectStandardOutput $mlOut `
    -RedirectStandardError $mlErr `
    -WindowStyle Hidden `
    -PassThru
  $startedProcs += $mlProc
  Set-Content -Path (Join-Path $LogsDir "fastapi.pid") -Value $mlProc.Id -NoNewline

  $deadline = (Get-Date).AddSeconds($ReadyTimeoutSec)
  $readyData = $null
  while ((Get-Date) -lt $deadline) {
    if ($mlProc.HasExited) {
      throw "FastAPI ML Service exited with code $($mlProc.ExitCode). Check $mlErr."
    }
    try {
      $r = Invoke-RestMethod -Uri "http://127.0.0.1:8000/ready" -TimeoutSec 2 -ErrorAction Stop
      if ($r.ready -eq $true) {
        $readyData = $r
        break
      }
    } catch {
      # Wait for ML service readiness
    }
    Start-Sleep -Milliseconds 700
  }
  if (-not $readyData) {
    throw "Timed out waiting for FastAPI ML Service readiness at http://127.0.0.1:8000/ready. Check $mlErr."
  }
  Write-Host "      Ready: backend=$($readyData.active_backend), device=$($readyData.device) ($($readyData.gpu_name))" -ForegroundColor Green

  Write-Host "[2/3] Starting Express Backend on http://localhost:5001 ..." -ForegroundColor Cyan
  $beOut = Join-Path $LogsDir "backend.out.log"
  $beErr = Join-Path $LogsDir "backend.err.log"
  $beProc = Start-Process -FilePath $NodeExe `
    -ArgumentList "server.js" `
    -WorkingDirectory $BackendDir `
    -RedirectStandardOutput $beOut `
    -RedirectStandardError $beErr `
    -WindowStyle Hidden `
    -PassThru
  $startedProcs += $beProc
  Set-Content -Path (Join-Path $LogsDir "backend.pid") -Value $beProc.Id -NoNewline

  $deadline = (Get-Date).AddSeconds(30)
  $beHealth = $null
  while ((Get-Date) -lt $deadline) {
    if ($beProc.HasExited) {
      throw "Express Backend exited with code $($beProc.ExitCode). Check $beErr."
    }
    try {
      $h = Invoke-RestMethod -Uri "http://127.0.0.1:5001/api/health" -TimeoutSec 2 -ErrorAction Stop
      if ($h.status -eq "ok") {
        $beHealth = $h
        break
      }
    } catch {
      # Wait for Express backend & MongoDB readiness
    }
    Start-Sleep -Milliseconds 800
  }
  if (-not $beHealth) {
    throw "Timed out waiting for Express Backend at http://127.0.0.1:5001/api/health. Check $beErr."
  }
  Write-Host "      Healthy: database=$($beHealth.database)" -ForegroundColor Green

  Write-Host "[3/3] Starting Vite Frontend on http://localhost:5174 ..." -ForegroundColor Cyan
  $feOut = Join-Path $LogsDir "frontend.out.log"
  $feErr = Join-Path $LogsDir "frontend.err.log"
  $feProc = Start-Process -FilePath $NodeExe `
    -ArgumentList "`"$ViteBin`"", "--port", "5174", "--strictPort" `
    -WorkingDirectory $FrontendDir `
    -RedirectStandardOutput $feOut `
    -RedirectStandardError $feErr `
    -WindowStyle Hidden `
    -PassThru
  $startedProcs += $feProc
  Set-Content -Path (Join-Path $LogsDir "frontend.pid") -Value $feProc.Id -NoNewline

  $deadline = (Get-Date).AddSeconds(30)
  $feUp = $false
  while ((Get-Date) -lt $deadline) {
    if ($feProc.HasExited) {
      throw "Vite Frontend exited with code $($feProc.ExitCode). Check $feErr."
    }
    try {
      $resp = Invoke-WebRequest -Uri "http://localhost:5174" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
      if ($resp.StatusCode -eq 200) {
        $feUp = $true
        break
      }
    } catch {
      # Wait for Vite dev server readiness
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $feUp) {
    throw "Timed out waiting for Vite Frontend at http://localhost:5174. Check $feErr."
  }

  Write-Host ""
  Write-Host "AgriMate is running:" -ForegroundColor Green
  Write-Host "  Frontend : http://localhost:5174 (PID $($feProc.Id))"
  Write-Host "  Backend  : http://localhost:5001/api/health (PID $($beProc.Id))"
  Write-Host "  ML API   : http://127.0.0.1:8000/ready (PID $($mlProc.Id))"
  Write-Host "  Logs     : $LogsDir"
  Write-Host "  Stop     : .\stop_agrimate.ps1"

  if ($OpenBrowser) {
    Start-Process "http://localhost:5174"
  }

  if ($Wait) {
    Write-Host "Supervising AgriMate services (press Ctrl+C or run .\stop_agrimate.ps1 to stop)..." -ForegroundColor Cyan
    try {
      while (-not $mlProc.HasExited -and -not $beProc.HasExited -and -not $feProc.HasExited) {
        Start-Sleep -Seconds 2
      }
      Write-Warning "One or more AgriMate services exited; shutting down remaining services."
    } finally {
      foreach ($p in $startedProcs) {
        if ($p -and -not $p.HasExited) {
          & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null
        }
      }
      Remove-Item (Join-Path $LogsDir "*.pid") -Force -ErrorAction SilentlyContinue
    }
  }
  exit 0
} catch {
  Write-Host "Startup failed: $($_.Exception.Message)" -ForegroundColor Red
  foreach ($p in $startedProcs) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
  Remove-Item (Join-Path $LogsDir "*.pid") -Force -ErrorAction SilentlyContinue
  exit 1
}
