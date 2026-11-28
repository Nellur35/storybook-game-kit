param(
    [Parameter(Mandatory)] [string] $SdkRoot,
    [Parameter(Mandatory)] [string] $JavaDirectory,
    [string] $SigningDirectory = (Join-Path $env:LOCALAPPDATA 'storybook-kit/signing'),
    [string[]] $Pack = @(),
    [string] $Book
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$artifactName = 'storybook-kit'
$android = Join-Path $root 'android'
$releases = Join-Path $root 'releases'
$buildTools = Join-Path $SdkRoot 'build-tools/35.0.1'
$androidJar = Join-Path $SdkRoot 'platforms/android-35/android.jar'
$java = Join-Path $JavaDirectory 'bin/java.exe'
$javac = Join-Path $JavaDirectory 'bin/javac.exe'
$keytool = Join-Path $JavaDirectory 'bin/keytool.exe'
$aapt2 = Join-Path $buildTools 'aapt2.exe'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$signer = Join-Path $buildTools 'lib/apksigner.jar'

function Invoke-Checked([string] $program, [string[]] $arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "$program exited with code $LASTEXITCODE" }
}

New-Item -ItemType Directory -Force -Path $releases, $SigningDirectory | Out-Null
$keystore = Join-Path $SigningDirectory 'storybook-kit.p12'
$password = Join-Path $SigningDirectory 'storybook-kit.pass'
if (!(Test-Path -LiteralPath $keystore)) {
    [IO.File]::WriteAllText($password, [Guid]::NewGuid().ToString('N'))
    Invoke-Checked $keytool @('-genkeypair', '-keystore', $keystore, '-storetype', 'PKCS12',
        '-storepass:file', $password, '-alias', 'storybook-kit', '-keyalg', 'RSA', '-keysize', '2048',
        '-validity', '10000', '-dname', 'CN=Storybook Game Kit')
}

$work = [IO.Directory]::CreateTempSubdirectory('storybook-kit-build-').FullName
try {
    $assets = Join-Path $work 'assets'
    $classes = Join-Path $work 'classes'
    $dex = Join-Path $work 'dex'
    $compiled = Join-Path $work 'compiled.zip'
    $unpacked = Join-Path $work 'unsigned.apk'
    $aligned = Join-Path $work 'aligned.apk'
    $apk = Join-Path $releases "$ArtifactName-android.apk"
    New-Item -ItemType Directory -Force -Path $assets, $classes, $dex | Out-Null

    $bundleArguments = @((Join-Path $root 'tools/bundle.py'), (Join-Path $assets "$artifactName.html"))
    foreach ($packFile in $Pack) { $bundleArguments += @('--pack', $packFile) }
    if ($Book) { $bundleArguments += @('--book', $Book) }
    Invoke-Checked 'python' $bundleArguments
    Invoke-Checked $aapt2 @('compile', '--dir', (Join-Path $android 'res'), '-o', $compiled)
    Invoke-Checked $aapt2 @('link', '-o', $unpacked, '-I', $androidJar,
        '--manifest', (Join-Path $android 'AndroidManifest.xml'), '-A', $assets, $compiled)
    Invoke-Checked $javac @('-encoding', 'UTF-8', '--release', '8',
        '-classpath', $androidJar, '-d', $classes, (Join-Path $android 'MainActivity.java'))
    $classFiles = @(Get-ChildItem -LiteralPath $classes -Recurse -Filter '*.class' -File |
        Select-Object -ExpandProperty FullName)
    Invoke-Checked $java (@('-cp', (Join-Path $buildTools 'lib/d8.jar'), 'com.android.tools.r8.D8',
        '--release', '--min-api', '24', '--lib', $androidJar, '--output', $dex) + $classFiles)
    $insertDex = "from sys import argv; from zipfile import ZipFile,ZIP_DEFLATED; ZipFile(argv[1],'a',compression=ZIP_DEFLATED).write(argv[2],'classes.dex')"
    Invoke-Checked 'python' @('-c', $insertDex, $unpacked, (Join-Path $dex 'classes.dex'))
    Invoke-Checked $zipalign @('-f', '4', $unpacked, $aligned)
    Invoke-Checked $java @('-jar', $signer, 'sign', '--ks', $keystore, '--ks-pass', "file:$password",
        '--ks-key-alias', 'storybook-kit', '--v4-signing-enabled', 'false', '--out', $apk, $aligned)
    Invoke-Checked $java @('-jar', $signer, 'verify', '--verbose', $apk)
    Invoke-Checked $zipalign @('-c', '4', $apk)
    Write-Output $apk
}
finally {
    $resolved = (Resolve-Path -LiteralPath $work).ProviderPath
    $tempPrefix = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    if ($resolved.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase) -and
        (Split-Path -Leaf $resolved).StartsWith('storybook-kit-build-')) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
