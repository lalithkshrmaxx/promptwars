@echo off
start "ISRO-NDMA Backend" cmd /k "cd /d "%~dp0" && python -m uvicorn backend.main:app --reload --port 8000"
start "ISRO-NDMA Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"
