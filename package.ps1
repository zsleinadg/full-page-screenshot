$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $version = (Get-Content manifest.json -Raw | ConvertFrom-Json).version
    $files = 'manifest.json','background.js','popup.html','popup.js','page.js','capture.html','capture.js','pdf.js','icon16.png','icon48.png','icon128.png','LICENSE','PRIVACY.md'
    $zip = "full-page-screenshot-$version.zip"
    Compress-Archive -LiteralPath $files -DestinationPath $zip -Force
    Get-FileHash -LiteralPath $zip
} finally {
    Pop-Location
}
