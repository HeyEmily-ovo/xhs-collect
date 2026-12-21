param(
    [switch]$DirOnly
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$PyInstaller = Join-Path $Root "backend\.venv\Scripts\pyinstaller.exe"
if (!(Test-Path $PyInstaller)) {
    throw "PyInstaller not found at $PyInstaller. Run scripts\dev.ps1 or install backend\requirements.txt first."
}

Write-Host "[1/3] Building Python FastAPI sidecar with PyInstaller..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "backend")
& $PyInstaller --clean --noconfirm xhs_collect.spec
if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed" }
Pop-Location

Write-Host "[2/3] Building Vite React frontend & Electron TypeScript..." -ForegroundColor Cyan
pnpm run build:app
if ($LASTEXITCODE -ne 0) { throw "Frontend/Electron build failed" }

Write-Host "[3/3] Packaging Windows installer with electron-builder..." -ForegroundColor Cyan
if ($DirOnly) {
    pnpm run build:win:dir
} else {
    pnpm run build:win
}
if ($LASTEXITCODE -ne 0) { throw "electron-builder failed" }

Write-Host "Build completed! Check the release/ directory." -ForegroundColor Green
