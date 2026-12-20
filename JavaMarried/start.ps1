param([switch]$Preview,[switch]$Open,[switch]$CheckOnly,[int]$WaitForLauncher=0)
# Only affects this PowerShell process. No global PATH or IDEA settings are changed.
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
function Test-WeddingWorkspace([int]$Port) {
    # A newly copied front end can be served by an older, still-running JVM.
    # Check both the actual page and a read-only route from the integrated backend.
    $baseUrl = "http://127.0.0.1:$Port"
    try {
        $page = Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/main.html" -MaximumRedirection 0 -TimeoutSec 3
        $expected = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\JavaMarried_front\main.html'))
        if ($page.StatusCode -ne 200 -or $page.Content -cne $expected) { return $false }
        $routes = @{'market/offers'='GET';'guest/view'='POST';'ai/customer/quote'='GET';'ai/customer/plan'='POST';'ai/reply'='POST';'pages/menu'='GET';'community/badges'='GET';'community/feedback/reply'='POST'}
        foreach ($route in $routes.Keys) {
            $reply = Invoke-WebRequest -UseBasicParsing -Method Options -Uri "$baseUrl/JavaMarried/$route" -MaximumRedirection 0 -TimeoutSec 3
            $allowed = ($reply.Headers['Allow'] -join ',') -split ',\s*'
            if ($reply.StatusCode -ne 200 -or $allowed -notcontains $routes[$route]) { return $false }
        }
        return $true
    } catch { return $false }
}
if ($Preview) {
    $env:JAVAMARRIED_PORT = '18086'
    $env:JAVAMARRIED_DB_URL = 'jdbc:h2:file:~/.JavaMarried/wedding-preview-18086;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=0'
    $env:JAVAMARRIED_DB_USER = 'sa'
    $env:JAVAMARRIED_DB_PASSWORD = ''
    $env:JAVAMARRIED_DEMO = 'true'
    $env:JAVAMARRIED_PREVIEW = 'true'
    Write-Host 'Preview mode - separate local data in ~/.JavaMarried/wedding-preview-18086.mv.db'
}
$port = 8080
if ($env:JAVAMARRIED_PORT) { $port = [int]$env:JAVAMARRIED_PORT }
$address = "http://127.0.0.1:$port/login.html"
if ($WaitForLauncher) {
    $deadline = (Get-Date).AddMinutes(5)
    while ((Get-Date) -lt $deadline -and (Get-Process -Id $WaitForLauncher -ErrorAction SilentlyContinue)) {
        if (Test-WeddingWorkspace $port) {
            if ($Open) { Start-Process -FilePath $address }
            exit 0
        }
        Start-Sleep -Milliseconds 500
    }
    exit 1
}
$listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
if ($CheckOnly -or $listeners.Port -contains $port) {
    if (Test-WeddingWorkspace $port) {
        Write-Host "Integrated JavaMarried is ready: $address"
        if ($Open -and -not $CheckOnly) { Start-Process -FilePath $address }
        exit 0
    }
    Write-Host "No matching JavaMarried service at $address"
    Write-Host "If the port is occupied by an older version, stop that server before starting this copy."
    exit 1
}
if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath "$env:JAVA_HOME\bin\javac.exe")) {
    $jdk = Get-ChildItem -Path "$env:ProgramFiles\Java\jdk-*" -Directory -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | Select-Object -First 1
    if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
$mvn = (Get-Command mvn.cmd -ErrorAction SilentlyContinue).Source
if (-not $mvn) {
    $mvn = (Get-ChildItem -Path "$env:USERPROFILE\.m2\wrapper\dists" -Filter mvn.cmd -File -Recurse -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1).FullName
}
if (-not $mvn) { throw "Maven 3.9+ was not found. Import pom.xml in IDEA and run LocalServer.main instead." }
if ($Open) {
    # The foreground console remains the user's stop control. Only the readiness check is hidden.
    $arguments = @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',('"' + $PSCommandPath + '"'),'-WaitForLauncher',$PID,'-Open')
    Start-Process -FilePath (Get-Process -Id $PID).Path -WindowStyle Hidden -ArgumentList $arguments
}
Write-Host "Starting JavaMarried. After Tomcat starts, visit $address"
Write-Host "Press Ctrl+C in this window to stop the server."
# Use the Windows network route for this JVM. Keep explicit JVM overrides and restore the caller's options.
$previousMavenOpts = $env:MAVEN_OPTS
try {
    $options = "$previousMavenOpts $env:JAVA_TOOL_OPTIONS $env:JDK_JAVA_OPTIONS $env:_JAVA_OPTIONS"
    if ($options -notmatch '-Djava\.net\.useSystemProxies\b') {
        $env:MAVEN_OPTS = ("$previousMavenOpts -Djava.net.useSystemProxies=true").Trim()
    }
    & $mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java
    $result = $LASTEXITCODE
} finally {
    $env:MAVEN_OPTS = $previousMavenOpts
}
exit $result
