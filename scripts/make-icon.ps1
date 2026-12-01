# Regenerates build/icon.png and build/icon.ico from a source image.
# Usage: powershell -File scripts/make-icon.ps1 [-Source <image>]
param(
  [string]$Source = (Join-Path $PSScriptRoot '..\build\icon-source.jpg')
)

Add-Type -AssemblyName System.Drawing

$srcPath = (Resolve-Path $Source).Path
$buildDir = Join-Path $PSScriptRoot '..\build'

New-Item -ItemType Directory -Force -Path $buildDir | Out-Null

$src = [System.Drawing.Image]::FromFile($srcPath)

# Save 512x512 PNG
$bmp512 = New-Object System.Drawing.Bitmap(512, 512)
$g = [System.Drawing.Graphics]::FromImage($bmp512)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($src, 0, 0, 512, 512)
$g.Dispose()
$pngPath = Join-Path $buildDir 'icon.png'
$bmp512.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp512.Dispose()

# Save 256x256 PNG bytes for ICO
$bmp256 = New-Object System.Drawing.Bitmap(256, 256)
$g2 = [System.Drawing.Graphics]::FromImage($bmp256)
$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g2.DrawImage($src, 0, 0, 256, 256)
$g2.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp256.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $ms.ToArray()
$ms.Dispose()
$bmp256.Dispose()
$src.Dispose()

# Write ICO file (1 image: 256x256 PNG embedded)
$icoPath = Join-Path $buildDir 'icon.ico'
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)

# ICO header
$bw.Write([uint16]0)   # reserved
$bw.Write([uint16]1)   # type: icon
$bw.Write([uint16]1)   # count: 1 image

# Directory entry
$bw.Write([byte]0)     # width  (0 = 256)
$bw.Write([byte]0)     # height (0 = 256)
$bw.Write([byte]0)     # color count
$bw.Write([byte]0)     # reserved
$bw.Write([uint16]1)   # planes
$bw.Write([uint16]32)  # bit count
$bw.Write([uint32]$pngBytes.Length)
$bw.Write([uint32]22)  # offset to image data (6 header + 16 dir entry)

# PNG image data
$bw.Write($pngBytes)
$bw.Flush()
$bw.Dispose()
$fs.Dispose()

Write-Host "Done! icon.png and icon.ico saved to $buildDir"
