$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (!(Test-Path "backend\.venv\Scripts\python.exe")) {
    Write-Host "[1/3] Creating Python virtual environment..." -ForegroundColor Cyan
    python -m venv backend\.venv
    & backend\.venv\Scripts\python.exe -m pip install --upgrade pip
    & backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
}

if (!(Test-Path "node_modules")) {
    Write-Host "[2/3] Installing Node dependencies..." -ForegroundColor Cyan
    pnpm install
}

Write-Host "[3/3] Starting Vite + Electron + local FastAPI backend..." -ForegroundColor Green
pnpm dev
