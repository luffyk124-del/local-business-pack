$env:Path=[Environment]::GetEnvironmentVariable("Path","User")+";"+[Environment]::GetEnvironmentVariable("Path","Machine")
Set-Location (Join-Path $env:USERPROFILE Projects\websites\local-business-pack)
$p=Get-Content FIX-PROMPT.txt -Raw -Encoding UTF8
claude -p $p --permission-mode acceptEdits *> fix-run.log
"EXIT:$LASTEXITCODE" | Out-File -Append fix-run.log
