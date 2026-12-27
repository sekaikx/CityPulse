$ErrorActionPreference = 'Stop'
$target = Join-Path (Split-Path $PSScriptRoot -Parent) '.env.local'
$secret = Read-Host 'Enter the NVIDIA API key for this Windows account' -AsSecureString
if ($secret.Length -eq 0) { throw 'No key entered.' }
$other = @()
if (Test-Path -LiteralPath $target) {
    $other = @(Get-Content -LiteralPath $target | Where-Object { $_ -notmatch '^\s*(WORLDSIGNAL_WINDOWS_KEY|CITYPULSE_WINDOWS_KEY|NVIDIA_API_KEY)\s*=' })
}
$protectedKey = ConvertFrom-SecureString -SecureString $secret
[IO.File]::WriteAllLines($target, [string[]]($other + ("WORLDSIGNAL_WINDOWS_KEY=" + $protectedKey)), [Text.UTF8Encoding]::new($false))
Write-Output 'Key saved for your Windows account. Restart WorldSignal to load it.'
