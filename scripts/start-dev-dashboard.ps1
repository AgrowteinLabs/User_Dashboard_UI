param([string]$Profile = 'bavos')
$plugin = Join-Path $env:LOCALAPPDATA 'AgrowTrack/SessionManager/bin'
if (Test-Path (Join-Path $plugin 'session-manager-plugin.exe')) {
    $env:Path = "$plugin;$env:Path"
}
if (-not (Get-Command session-manager-plugin -ErrorAction SilentlyContinue)) {
    throw 'Install the AWS Session Manager plugin before opening the dashboard tunnel.'
}

aws ssm start-session --profile $Profile --region us-east-1 --target i-001e2f0f9a012c208 --document-name AWS-StartPortForwardingSession --parameters 'portNumber=[5173],localPortNumber=[5173]'
exit $LASTEXITCODE
