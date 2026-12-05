@echo off
setlocal
set "ROOT=%~dp0"
echo Starting AgriMate integrated stack (FastAPI GPU ML :8000, Express API :5001, Vite UI :5174)...
echo Note: Legacy Flask/TensorFlow service (predict_service.py :5050) is disabled to avoid service conflicts.
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%start_agrimate.ps1" -OpenBrowser
if errorlevel 1 (
  echo.
  echo AgriMate startup encountered an error. Review logs in "%ROOT%logs\".
  pause
  exit /b 1
)
