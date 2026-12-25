@echo off
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    python server.py
  ) else (
    echo 找不到 Python 3。請先安裝 Python 3，並在安裝時勾選 Add Python to PATH。
    pause
  )
)
if %errorlevel% neq 0 pause
