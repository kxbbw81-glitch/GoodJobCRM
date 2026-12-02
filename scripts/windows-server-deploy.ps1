param(
  [Parameter(Mandatory = $true)]
  [string]$SourceDir,
  [string]$ServerRoot = "D:\GoodJobServer",
  [int]$BackendPort = 4188
)

$ErrorActionPreference = "Stop"

function Write-Log {
  param([string]$Message)
  $ts = Get-Date -Format "HH:mm:ss"
  Write-Host "[$ts] [GoodJob Auto-Deploy] $Message"
}

$appDir = Join-Path $ServerRoot "app"
$manageScript = Join-Path $ServerRoot "manage.ps1"
$crmEnv = Join-Path $ServerRoot "crm.env"
$waEnv = Join-Path $ServerRoot "whatsapp.env"

if (-not (Test-Path $crmEnv) -or -not (Test-Path $waEnv)) {
  throw "Safety check failed: $crmEnv or $waEnv not found. Aborting to prevent deploying to wrong host."
}
if (-not (Test-Path $SourceDir)) {
  throw "SourceDir does not exist: $SourceDir"
}

# 1. Pre-build inside SourceDir while production services stay online
Write-Log "Step 1/5: Installing dependencies and building inside staging directory (production still online)..."
Push-Location $SourceDir
try {
  $env:PUPPETEER_SKIP_DOWNLOAD = "true"

  npm install
  if ($LASTEXITCODE -ne 0) { throw "Root npm install failed with exit code $LASTEXITCODE" }

  npm --prefix whatsapp-plugin install --workspaces=false
  if ($LASTEXITCODE -ne 0) { throw "whatsapp-plugin npm install failed with exit code $LASTEXITCODE" }

  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

# 2. Backup MySQL before touching production app directory
if (Test-Path $manageScript) {
  Write-Log "Step 2/5: Running pre-deploy MySQL backup via manage.ps1..."
  & powershell -NoProfile -ExecutionPolicy Bypass -File $manageScript -Action backup
  if ($LASTEXITCODE -ne 0) { throw "Pre-deploy MySQL backup failed; aborting deploy." }
} else {
  Write-Log "Step 2/5: manage.ps1 not found, skipping built-in backup."
}

# 3. Stop only application services (keep GoodJobMySQL and GoodJobFrpc running)
Write-Log "Step 3/5: Stopping GoodJobCRM and GoodJobWhatsApp (keeping GoodJobMySQL & GoodJobFrpc online)..."
Stop-Service -Name "GoodJobCRM" -Force -ErrorAction SilentlyContinue
Stop-Service -Name "GoodJobWhatsApp" -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$backupAppDir = Join-Path $ServerRoot "app.prev.$ts"
$swapped = $false

try {
  # 4. Snapshot previous app directory and deploy new build
  Write-Log "Step 4/5: Swapping $appDir (previous version saved to $backupAppDir)..."
  if (Test-Path $appDir) {
    Move-Item -Path $appDir -Destination $backupAppDir
  }
  New-Item -ItemType Directory -Force -Path $appDir | Out-Null

  # Copy built workspace into D:\GoodJobServer\app while excluding VCS and runtime data folders
  & robocopy $SourceDir $appDir /MIR /NFL /NDL /NJH /NJS /NP /R:2 /W:2 /XD ".git" ".github" "uploads" "backups" "whatsapp-plugin\.data" /XF ".env" ".env.*"
  if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed with exit code $LASTEXITCODE"
  }
  $global:LASTEXITCODE = 0

  # Preserve whatsapp-plugin/.data if it existed in the previous app folder
  $oldWaData = Join-Path $backupAppDir "whatsapp-plugin\.data"
  if (Test-Path $oldWaData) {
    Write-Log "Preserving whatsapp-plugin\.data from previous release..."
    $newWaData = Join-Path $appDir "whatsapp-plugin\.data"
    New-Item -ItemType Directory -Force -Path $newWaData | Out-Null
    & robocopy $oldWaData $newWaData /E /NFL /NDL /NJH /NJS /NP /R:2 /W:2
    $global:LASTEXITCODE = 0
  }
  $swapped = $true

  # 5. Start services and run health check
  Write-Log "Step 5/5: Starting GoodJobWhatsApp and GoodJobCRM..."
  Start-Service -Name "GoodJobWhatsApp"
  Start-Service -Name "GoodJobCRM"

  $healthUrl = "http://127.0.0.1:$BackendPort/api/health"
  Write-Log "Waiting for health check: $healthUrl"
  $healthy = $false
  for ($i = 1; $i -le 20; $i++) {
    try {
      $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 3
      if ($resp.StatusCode -eq 200) {
        $healthy = $true
        break
      }
    } catch {
      Start-Sleep -Seconds 2
    }
  }

  if (-not $healthy) {
    throw "Health check failed on $healthUrl after 40 seconds."
  }

  Write-Log "Health check passed! Cleaning up older rollback snapshots (keeping latest 2)..."
  Get-ChildItem -Path $ServerRoot -Directory -Filter "app.prev.*" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -Skip 2 |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

  Write-Log "Deploy succeeded with zero data loss!"
} catch {
  Write-Host "[GoodJob Auto-Deploy ERROR] $($_.Exception.Message)" -ForegroundColor Red
  if ($swapped -and (Test-Path $backupAppDir)) {
    Write-Log "Rolling back to previous release: $backupAppDir"
    Stop-Service -Name "GoodJobCRM" -Force -ErrorAction SilentlyContinue
    Stop-Service -Name "GoodJobWhatsApp" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $failedDir = Join-Path $ServerRoot "app.failed.$ts"
    if (Test-Path $appDir) {
      Move-Item -Path $appDir -Destination $failedDir -Force
    }
    Move-Item -Path $backupAppDir -Destination $appDir -Force
    Start-Service -Name "GoodJobWhatsApp" -ErrorAction SilentlyContinue
    Start-Service -Name "GoodJobCRM" -ErrorAction SilentlyContinue
    Write-Log "Rollback completed. Previous release is back online."
  }
  throw
}
