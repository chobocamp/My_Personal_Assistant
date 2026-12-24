$ErrorActionPreference = "Continue"
$companionDir = $PSScriptRoot
$projectDir = Split-Path -Parent $companionDir
$listener = Get-NetTCPConnection -State Listen -LocalPort 8888 -ErrorAction SilentlyContinue

if (-not $listener) {
  Start-Process -FilePath $env:ComSpec -ArgumentList @("/c", "netlify dev --port 8888") -WorkingDirectory $projectDir -WindowStyle Hidden
  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort 8888 -ErrorAction SilentlyContinue
    if ($listener) { break }
    Start-Sleep -Seconds 1
  }
}

Start-Process -FilePath $env:ComSpec -ArgumentList @("/c", "npm start") -WorkingDirectory $companionDir -WindowStyle Hidden
