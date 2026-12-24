# Maakt de afbeeldingen voor het Windows-installatieprogramma (NSIS) uit img/logo.png.
#   src-tauri/installer/sidebar.bmp  164 x 314  (welkom- en eindpagina)
#   src-tauri/installer/header.bmp   150 x 57   (kop van de overige pagina's)
# NSIS wil 24-bits BMP-bestanden zonder transparantie.
# Gebruik (vanuit de projectmap):  powershell -ExecutionPolicy Bypass -File scripts\make-installer-images.ps1
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$out  = Join-Path $root 'src-tauri\installer'
New-Item -ItemType Directory -Force $out | Out-Null
$logo = [System.Drawing.Image]::FromFile((Join-Path $root 'img\logo.png'))

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'HighQuality'; $g.TextRenderingHint = 'ClearTypeGridFit'
  return @($bmp, $g)
}
function Draw-Centered($g, [string]$text, $font, $brush, [float]$w, [float]$y) {
  $size = $g.MeasureString($text, $font)
  $g.DrawString($text, $font, $brush, [float](($w - $size.Width) / 2), $y)
}

# --- Zijbalk 164 x 314 -------------------------------------------------------
$bmp, $g = New-Canvas 164 314
$top    = [System.Drawing.ColorTranslator]::FromHtml('#241E1D')   # donkere ring van het logo
$bottom = [System.Drawing.ColorTranslator]::FromHtml('#3B2A22')
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Rectangle 0,0,164,314), $top, $bottom, 90)
$g.FillRectangle($grad, 0, 0, 164, 314)
$g.DrawImage($logo, [System.Drawing.Rectangle]::new(12, 38, 140, 140))
$gold  = [System.Drawing.ColorTranslator]::FromHtml('#E8A23A')
$white = [System.Drawing.Brushes]::White
$grey  = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#B9AEA6'))
$fTitle = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$fSub   = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$fSmall = New-Object System.Drawing.Font('Segoe UI', 9,  [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
Draw-Centered $g 'KASSA' $fTitle $white 164 198
$pen = New-Object System.Drawing.Pen($gold, 2); $g.DrawLine($pen, 62, 226, 102, 226)
Draw-Centered $g 'Poeliersbedrijf Veldman' $fSub $grey 164 236
Draw-Centered $g 'Developed by Shivan Angnoe' $fSmall $grey 164 292
$bmp.Save((Join-Path $out 'sidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$g.Dispose(); $bmp.Dispose()

# --- Kop 150 x 57 (witte achtergrond, logo rechts) ----------------------------
$bmp, $g = New-Canvas 150 57
$g.Clear([System.Drawing.Color]::White)
$g.DrawImage($logo, [System.Drawing.Rectangle]::new(92, 3, 51, 51))
$bmp.Save((Join-Path $out 'header.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$g.Dispose(); $bmp.Dispose(); $logo.Dispose()

Write-Host "Klaar: $out"
