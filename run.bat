@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\venv\Scripts\python.exe" (
  echo ERROR: Backend environment is missing. Run setup.bat first.
  pause
  exit /b 1
)
if not exist "frontend\node_modules" (
  echo ERROR: Frontend dependencies are missing. Run setup.bat first.
  pause
  exit /b 1
)
start "LifelineFinder API" /D "%~dp0" cmd /k "backend\venv\Scripts\python -m uvicorn backend.main:app --reload --port 8000"
start "LifelineFinder Web" /D "%~dp0" cmd /k "npm run dev --prefix frontend"
timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"
exit /b 0
