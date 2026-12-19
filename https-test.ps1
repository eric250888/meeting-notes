# Requires PowerShell 7. Creates a short-lived in-memory certificate only.
$ErrorActionPreference = 'Stop'
$key = [System.Security.Cryptography.RSA]::Create(2048)
try {
    $request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=127.0.0.1', $key, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
        [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $san = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddIpAddress([System.Net.IPAddress]::Loopback)
    $request.CertificateExtensions.Add($san.Build())
    $cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1), [DateTimeOffset]::UtcNow.AddMinutes(10))
    $env:TEST_MEETING_CERT = [Convert]::ToBase64String($cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx))
    $env:TEST_MEETING_PUBLIC = [Convert]::ToBase64String($cert.RawData)
    & (Join-Path $PSScriptRoot 'runtime\node.exe') (Join-Path $PSScriptRoot 'https-check.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'HTTPS test failed' }
} finally {
    if ($cert) { $cert.Dispose() }
    $key.Dispose()
    $env:TEST_MEETING_CERT = $null
    $env:TEST_MEETING_PUBLIC = $null
}

