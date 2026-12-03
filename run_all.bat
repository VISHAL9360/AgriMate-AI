@echo off
setlocal
set "ROOT=%~dp0"
echo Starting AgriMate Project...

if exist "%ROOT%tf_env\Scripts\python.exe" (
  start "TF Model Service" cmd /k "cd /d "%ROOT%" && "%ROOT%tf_env\Scripts\python.exe" predict_service.py"
) else (
  start "TF Model Service" cmd /k "cd /d "%ROOT%" && python predict_service.py"
)

timeout /t 3 /nobreak >nul

start "Backend Server" cmd /k "cd /d "%ROOT%agri\agrimate\backend" && npm run dev"

timeout /t 3 /nobreak >nul

start "Frontend Dev Server" cmd /k "cd /d "%ROOT%agri\agrimate" && npm run dev"

echo All services started!
echo.
echo TF Model  -^> http://127.0.0.1:5050
echo Backend   -^> http://localhost:5001
echo Frontend  -^> http://localhost:5174
echo.
pause
