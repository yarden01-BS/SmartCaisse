<#
.SYNOPSIS
Tout SmartCaisse en une seule commande (Windows / PowerShell).

.EXAMPLE
.\dev.ps1          # démarre PostgreSQL, backend, frontend et agent
.\dev.ps1 -Stop    # arrête les processus démarrés par ce script
.\dev.ps1 -Restart # arrête puis redémarre tout
#>

param(
    [ValidateSet('Start', 'Stop', 'Restart')]
    [string]$Action = 'Start'
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$pidFile = Join-Path $root '.dev-pids'

function Test-ListeningPort([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Ensure-AgentKey {
    $envPath = Join-Path $root '.env'
    if (-not (Test-Path $envPath)) {
        Copy-Item (Join-Path $root '.env.example') $envPath
        Write-Host '[setup] .env créé depuis .env.example' -ForegroundColor Yellow
    }

    $content = Get-Content $envPath -Raw
    if ($content -match '(?m)^AGENT_API_KEY=(.*)$') {
        $value = $Matches[1].Trim().Trim("'", '"')
        if (-not $value) {
            $content = $content -replace "(?m)^AGENT_API_KEY=.*$", "AGENT_API_KEY='dev-local-agent-key'"
            Set-Content -Path $envPath -Value $content -NoNewline
            Write-Host '[setup] AGENT_API_KEY vide : clé de développement générée' -ForegroundColor Yellow
        }
    } else {
        Add-Content -Path $envPath -Value "AGENT_API_KEY='dev-local-agent-key'"
        Write-Host '[setup] AGENT_API_KEY ajouté au .env' -ForegroundColor Yellow
    }
}

function Stop-DevServices {
    if (-not (Test-Path $pidFile)) {
        Write-Host '[stop] Aucun processus enregistré par dev.ps1.' -ForegroundColor Yellow
        return
    }
    foreach ($procId in (Get-Content $pidFile)) {
        if ($procId -match '^\d+$') {
            & taskkill /PID $procId /T /F 2>$null | Out-Null
        }
    }
    Remove-Item $pidFile -Force
    Write-Host '[stop] Backend, frontend et agent arrêtés.' -ForegroundColor Green
}

function Start-DevServices {
    $previous = $PSScriptRoot
    Ensure-AgentKey

    $uv = (Get-Command uv -ErrorAction Stop).Source
    $pnpm = (Get-Command pnpm.cmd -ErrorAction Stop).Source
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $docker) {
        throw 'Docker est introuvable : installez Docker Desktop puis relancez .\dev.ps1'
    }

    # --- 1. Base de données -------------------------------------------------
    $compose = Join-Path $root 'backend\compose.yml'
    Write-Host '[db] Démarrage de PostgreSQL...' -ForegroundColor Cyan
    & $docker.Source compose -f $compose up -d
    if ($LASTEXITCODE -ne 0) { throw 'Impossible de démarrer PostgreSQL (docker compose up -d).' }

           Write-Host '[db] Attente du healthcheck...' -ForegroundColor Cyan
    $deadline = (Get-Date).AddSeconds(60)
    do {
        $ErrorActionPreference = 'Continue'
        & $docker.Source compose -f $compose exec -T db pg_isready -U postgres 2>$null | Out-Null
        $ErrorActionPreference = 'Stop'
        $ready = $LASTEXITCODE -eq 0
        if (-not $ready -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
    } until ($ready -or (Get-Date) -ge $deadline)
    if (-not $ready) { throw 'PostgreSQL ne répond pas après 60s (docker compose ps).' }

    # --- 2. Backend ---------------------------------------------------------
    Write-Host '[backend] uv sync + migrations...' -ForegroundColor Cyan
    Push-Location (Join-Path $root 'backend')
    try {
        & $uv sync
        if ($LASTEXITCODE -ne 0) { throw 'uv sync (backend) a échoué.' }

        & $uv run alembic upgrade head
        if ($LASTEXITCODE -ne 0) { throw 'alembic upgrade head a échoué.' }

        $env:PYTHONPATH = (Get-Location).Path
        $checkSeed = @'
import asyncio

from sqlalchemy import select

from src.db.database import SessionLocal
from src.db.models import Account


async def main() -> None:
    async with SessionLocal() as session:
        row = (await session.execute(select(Account.id).limit(1))).first()
        print("SEEDED" if row else "EMPTY")


asyncio.run(main())
'@
        $seedState = $checkSeed | & $uv run python - | Select-Object -Last 1
        $env:PYTHONPATH = $null

        if ($seedState -ne 'SEEDED') {
            Write-Host '[backend] Base neuve : données de démonstration...' -ForegroundColor Cyan
            & $uv run python -m src.seed
            if ($LASTEXITCODE -ne 0) { throw 'Le seed a échoué.' }
        }
    } finally {
        Pop-Location
    }

    # --- 3. Frontend --------------------------------------------------------
    $frontend = Join-Path $root 'frontend'
    if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
        Write-Host '[frontend] pnpm install...' -ForegroundColor Cyan
        Push-Location $frontend
        try {
            & $pnpm install
            if ($LASTEXITCODE -ne 0) { throw 'pnpm install a échoué.' }
        } finally {
            Pop-Location
        }
    }

    # --- 4. Agent biométrique ----------------------------------------------
    Write-Host '[agent] uv sync...' -ForegroundColor Cyan
    Push-Location (Join-Path $root 'server')
    try {
        & $uv sync
        if ($LASTEXITCODE -ne 0) { throw 'uv sync (server) a échoué.' }
    } finally {
        Pop-Location
    }

    # --- 5. Lancement -------------------------------------------------------
    if (Test-Path $pidFile) { Remove-Item $pidFile -Force }
    $launched = @()

    if (Test-ListeningPort 8000) {
        Write-Host '[backend] Port 8000 déjà occupé : lancement ignoré.' -ForegroundColor Yellow
    } else {
        $proc = Start-Process -FilePath $uv -ArgumentList @(
            'run', 'uvicorn', 'src.main:app', '--host', '127.0.0.1', '--port', '8000'
        ) -WorkingDirectory (Join-Path $root 'backend') -PassThru
        $launched += $proc.Id
        Write-Host "[backend] démarré (PID $($proc.Id))" -ForegroundColor Green
    }

    if (Test-ListeningPort 5173) {
        Write-Host '[frontend] Port 5173 déjà occupé : lancement ignoré.' -ForegroundColor Yellow
    } else {
        $proc = Start-Process -FilePath $pnpm -ArgumentList @('dev') `
            -WorkingDirectory $frontend -PassThru
        $launched += $proc.Id
        Write-Host "[frontend] démarré (PID $($proc.Id))" -ForegroundColor Green
    }

    $proc = Start-Process -FilePath $uv -ArgumentList @('run', 'python', 'src/ws_agent.py') `
        -WorkingDirectory (Join-Path $root 'server') -PassThru
    $launched += $proc.Id
    Write-Host "[agent] démarré (PID $($proc.Id))" -ForegroundColor Green

    $launched | Set-Content -Path $pidFile

    Write-Host ''
    Write-Host 'SmartCaisse est prêt :' -ForegroundColor White
    Write-Host '  API     : http://localhost:8000/docs' -ForegroundColor White
    Write-Host '  UI      : http://localhost:5173' -ForegroundColor White
    Write-Host '  Agent   : ws://localhost:8000/agent/ws (mode défini dans .env)' -ForegroundColor White
    Write-Host '  Arrêt   : .\dev.ps1 -Stop' -ForegroundColor White
}

switch ($Action) {
    'Stop'    { Stop-DevServices }
    'Restart' { Stop-DevServices; Start-DevServices }
    default   { Start-DevServices }
}
