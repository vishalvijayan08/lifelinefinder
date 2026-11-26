@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo ERROR: Python 3.10+ was not found. Install Python and enable Add to PATH.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 18+ was not found. Install Node.js and reopen this terminal.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Install Node.js with npm and reopen this terminal.
  pause
  exit /b 1
)
if not exist "backend\venv\Scripts\python.exe" (
  echo Creating Python virtual environment...
  python -m venv backend\venv
  if errorlevel 1 goto failed
)
call backend\venv\Scripts\activate.bat
python -m pip install --upgrade pip
if errorlevel 1 goto failed
python -m pip install -r backend\requirements.txt
if errorlevel 1 goto failed
echo Installing frontend dependencies...
call npm install --prefix frontend
if errorlevel 1 goto failed
echo.
echo Setup complete. Run run.bat to start LifelineFinder.
pause
exit /b 0
:failed
echo.
echo Setup failed. Review the error above and try again.
pause
exit /b 1
