<#
.SYNOPSIS
Launch AgriMate FastAPI ML Service (port 8000) and Express Backend (port 5001).
#>
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$LocalVenvPy = Join-Path $RepoRoot ".venv_ml\Scripts\python.exe"
$PyExe = if (Test-Path $LocalVenvPy) {
  $LocalVenvPy
} elseif (Test-Path "D:\AGRIMATE_VENV\Scripts\python.exe") {
  "D:\AGRIMATE_VENV\Scripts\python.exe"
} else {
  "python"
}

# Load non-empty variables from backend .env so FastAPI shares ML_API_KEY and config
$EnvFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $EnvFile) {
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
}

$HasDDriveModels = Test-Path "D:\AGRIMATE_MODELS"
$DefaultModelsDir = if ($HasDDriveModels) { "D:\AGRIMATE_MODELS" } else { Join-Path $RepoRoot "AGRIMATE_MODELS" }
$DefaultMlConfig = if ($HasDDriveModels -and (Test-Path (Join-Path $RepoRoot "ml_platform\config.d_drive.yaml"))) {
  Join-Path $RepoRoot "ml_platform\config.d_drive.yaml"
} else {
  Join-Path $RepoRoot "ml_platform\config.yaml"
}

$env:KERAS_BACKEND = if ($env:KERAS_BACKEND) { $env:KERAS_BACKEND } else { "torch" }
$env:AGRIMATE_ENABLE_EXISTING_KERAS = if ($env:AGRIMATE_ENABLE_EXISTING_KERAS) { $env:AGRIMATE_ENABLE_EXISTING_KERAS } else { "true" }
$env:AGRIMATE_ENV = if ($env:AGRIMATE_ENV) { $env:AGRIMATE_ENV } elseif ($env:NODE_ENV) { $env:NODE_ENV } else { "development" }
$env:AGRIMATE_ML_CONFIG = if ($env:AGRIMATE_ML_CONFIG) { $env:AGRIMATE_ML_CONFIG } else { $DefaultMlConfig }
$env:AGRIMATE_MODELS_DIR = if ($env:AGRIMATE_MODELS_DIR) { $env:AGRIMATE_MODELS_DIR } else { $DefaultModelsDir }
$env:ML_SERVICE_URL = if ($env:ML_SERVICE_URL) { $env:ML_SERVICE_URL } else { "http://127.0.0.1:8000" }
if (-not $env:TORCH_HOME -and (Test-Path "D:\AGRIMATE_DATA")) { $env:TORCH_HOME = "D:\AGRIMATE_DATA\.torch_cache" }
if (-not $env:HF_HOME -and (Test-Path "D:\AGRIMATE_DATA")) { $env:HF_HOME = "D:\AGRIMATE_DATA\.hf_cache" }

$LogsDir = Join-Path $RepoRoot "logs"
if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir | Out-Null }
$MlOutLog = Join-Path $LogsDir "fastapi_backend.out.log"
$MlErrLog = Join-Path $LogsDir "fastapi_backend.err.log"

$existingMl = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($existingMl) {
  throw "Port 8000 is already in use. Stop existing services before running start_backend.ps1."
}
$existingBe = Get-NetTCPConnection -LocalPort 5001 -State Listen -ErrorAction SilentlyContinue
if ($existingBe) {
  throw "Port 5001 is already in use. Stop existing services before running start_backend.ps1."
}

Write-Host "Starting AgriMate FastAPI ML Service on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$mlProc = Start-Process -FilePath $PyExe `
  -ArgumentList "-m", "uvicorn", "ml_platform.api.app:app", "--host", "127.0.0.1", "--port", "8000", "--workers", "1" `
  -WorkingDirectory $RepoRoot `
  -RedirectStandardOutput $MlOutLog `
  -RedirectStandardError $MlErrLog `
  -WindowStyle Hidden `
  -PassThru

try {
  $deadline = (Get-Date).AddSeconds(60)
  $mlReady = $false
  while ((Get-Date) -lt $deadline) {
    if ($mlProc.HasExited) {
      throw "FastAPI ML Service exited unexpectedly with code $($mlProc.ExitCode). Check $MlErrLog."
    }
    try {
      $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8000/ready" -TimeoutSec 2 -ErrorAction Stop
      if ($resp.ready -eq $true) {
        $mlReady = $true
        Write-Host "FastAPI ML Service ready (backend=$($resp.active_backend), device=$($resp.device))." -ForegroundColor Green
        break
      }
    } catch {
      # Keep polling until deadline or process exit
    }
    Start-Sleep -Milliseconds 700
  }
  if (-not $mlReady) {
    throw "FastAPI ML Service did not become ready within 60s. Check $MlErrLog."
  }

  Write-Host "Starting AgriMate Express Backend (http://localhost:5001) ..." -ForegroundColor Green
  Set-Location $PSScriptRoot
  if (-not $env:JWT_SECRET) {
    Write-Warning "JWT_SECRET is not set. Copy .env.example to .env and configure JWT_SECRET before serving authenticated requests."
  }
  node server.js
} finally {
  if ($mlProc -and -not $mlProc.HasExited) {
    Write-Host "Stopping FastAPI ML Service (PID $($mlProc.Id)) ..." -ForegroundColor Yellow
    Stop-Process -Id $mlProc.Id -Force -ErrorAction SilentlyContinue
  }
}
