<#
.SYNOPSIS
Launch AgriMate FastAPI ML Service (port 8000) and Express Backend (port 5001).
#>
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$PyExe = if (Test-Path "D:\AGRIMATE_VENV\Scripts\python.exe") { "D:\AGRIMATE_VENV\Scripts\python.exe" } else { "python" }

$env:TORCH_HOME = if ($env:TORCH_HOME) { $env:TORCH_HOME } else { "D:\AGRIMATE_DATA\.torch_cache" }
$env:HF_HOME = if ($env:HF_HOME) { $env:HF_HOME } else { "D:\AGRIMATE_DATA\.hf_cache" }
$env:AGRIMATE_ML_CONFIG = if ($env:AGRIMATE_ML_CONFIG) { $env:AGRIMATE_ML_CONFIG } else { Join-Path $RepoRoot "ml_platform\config.d_drive.yaml" }
$env:AGRIMATE_MODELS_DIR = if ($env:AGRIMATE_MODELS_DIR) { $env:AGRIMATE_MODELS_DIR } else { "D:\AGRIMATE_MODELS" }
$env:ML_SERVICE_URL = if ($env:ML_SERVICE_URL) { $env:ML_SERVICE_URL } else { "http://127.0.0.1:8000" }

Write-Host "Starting AgriMate FastAPI ML Service on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$mlProc = Start-Process -FilePath $PyExe -ArgumentList "-m", "uvicorn", "ml_platform.api.app:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $RepoRoot -PassThru

try {
  Write-Host "Starting AgriMate Express Backend (http://localhost:5001) ..." -ForegroundColor Green
  Set-Location $PSScriptRoot
  if (-not $env:JWT_SECRET) {
    Write-Warning "JWT_SECRET is not set. Copy .env.example to .env and configure JWT_SECRET before serving authenticated requests."
  }
  node server.js
} finally {
  if ($mlProc -and -not $mlProc.HasExited) {
    Write-Host "Stopping FastAPI ML Service (PID $($mlProc.Id)) ..." -ForegroundColor Yellow
    Stop-Process -Id $mlProc.Id -Force
  }
}
