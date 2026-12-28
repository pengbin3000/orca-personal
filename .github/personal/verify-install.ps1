$ErrorActionPreference = 'Stop'
$official = Join-Path $env:LOCALAPPDATA 'Programs\orca'
$personal = Join-Path $env:LOCALAPPDATA 'Programs\OrcaPersonal'
$key = 'HKCU:\Software\529fe4a1-ca9b-527f-afa1-623eef33afd2'
$officialKey = 'HKCU:\Software\2b325ec9-0ed1-575f-ad70-e08307aee879'
$setup = (Resolve-Path "dist/installer/Orca-Personal-$env:VERSION-x64.exe").Path
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or (Test-Path $official) -or (Test-Path $personal) -or (Test-Path $key) -or (Test-Path $officialKey)) {
  throw 'Requires a fresh hosted Windows runner'
}

function Invoke-OrcaSetup([string]$Path, [string]$Options, [int]$Expected = 0) {
  $proc = Start-Process -FilePath $Path -ArgumentList $Options -WindowStyle Hidden -PassThru -Wait
  if ($proc.ExitCode -ne $Expected) { throw "Unexpected exit code $($proc.ExitCode), expected $Expected for $Options" }
}

function Get-OfficialState {
  $location = (Get-ItemProperty $officialKey).InstallLocation
  if ($location -ne $official) { throw "Official registration changed to $location" }
  $hashes = foreach ($file in 'Orca.exe','Uninstall Orca.exe','resources\app.asar') {
    (Get-FileHash -LiteralPath (Join-Path $official $file)).Hash
  }
  if (Test-Path "$official\Orca Personal.exe") { throw 'Personal wrote inside the official directory' }
  return $hashes -join ':'
}

function Assert-PersonalInstall {
  if ((Get-ItemProperty $key).InstallLocation -ne $personal) { throw 'Personal registered an unexpected directory' }
  if (!(Test-Path "$personal\Uninstall Orca Personal.exe")) { throw 'Missing Personal uninstaller' }
  if ((Get-Item "$personal\Orca Personal.exe").VersionInfo.ProductVersion -ne $env:VERSION) { throw 'Wrong personal version' }
  $channel = Get-Content "$personal\resources\personal-channel.json" -Raw | ConvertFrom-Json
  $feed = Get-Content "$personal\resources\app-update.yml" -Raw | ConvertFrom-Json
  if ($channel.repository -ne $env:GITHUB_REPOSITORY -or $channel.publicKey -cne $env:PERSONAL_PUBLIC_KEY) { throw 'Wrong Personal channel or key' }
  if ($feed.url -ne "https://github.com/$env:GITHUB_REPOSITORY/releases/latest/download" -or $feed.channel -ne 'stable' -or $feed.updaterCacheDirName -ne 'orca-personal-updater') { throw 'Wrong Personal update feed' }
  if ((Get-OfficialState) -ne $before) { throw 'Official files changed' }
}

Invoke-OrcaSetup "$env:RUNNER_TEMP\upstream.exe" '/S'
$before = Get-OfficialState
Invoke-OrcaSetup $setup "/S /D=$official" 73
Invoke-OrcaSetup $setup '/S'
Assert-PersonalInstall
Write-Output 'Default installation isolated. Explicit official destination rejected.'
$cliVersion = & "$personal\resources\bin\orca.exe" --version
if ($LASTEXITCODE -ne 0 -or $cliVersion -ne $env:VERSION -or (Test-Path "$personal\Orca.exe")) { throw 'Personal CLI launch failed or required an alias' }

Set-ItemProperty -LiteralPath $key -Name InstallLocation -Value $official
try {
  Invoke-OrcaSetup $setup '/S --updated' 73
  Invoke-OrcaSetup $setup "/S --updated /D=$personal" 73
} finally {
  Set-ItemProperty -LiteralPath $key -Name InstallLocation -Value $personal
}
Assert-PersonalInstall
Write-Output 'Rejected stale registration, including when an update supplies /D.'

Invoke-OrcaSetup $setup '/S --updated'
Assert-PersonalInstall
Invoke-OrcaSetup $setup "/S --updated /D=$personal"
Assert-PersonalInstall
Write-Output 'Both updater invocations left official binaries and registration intact.'

Invoke-OrcaSetup "$personal\Uninstall Orca Personal.exe" '/S'
if ((Test-Path $key) -or (Test-Path "$personal\Orca Personal.exe")) { throw 'Uninstall did not complete' }
Invoke-OrcaSetup $setup '/S'
Assert-PersonalInstall
Write-Output 'Uninstall and clean reinstall passed.'
