$env:Path=[Environment]::GetEnvironmentVariable("Path","User")+";"+[Environment]::GetEnvironmentVariable("Path","Machine")
Start-Transcript -Path (Join-Path $env:USERPROFILE Projects\websites\local-business-pack\cf-login.log) -Force
npx -y wrangler login
Stop-Transcript
