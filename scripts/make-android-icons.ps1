# Zet het Veldman-logo als startschermpictogram in het Android-project.
#
# Waarom: `tauri android init` maakt standaardpictogrammen van Tauri (blauw-geel) aan in src-tauri/gen/android.
# Dit script vervangt ze door het logo uit img/logo.png.
#   - Adaptief pictogram (Android 8+): voorgrond = logo op 66% (veilige zone, anders knipt het ronde masker de rand weg)
#     met een donkere achtergrond in de kleur van de logo-ring.
#   - Gewone pictogrammen (oudere Android): de pictogrammen die `npx tauri icon img/logo.png` in src-tauri/icons/android zette.
#
# Gebruik (vanuit de projectmap, na `npx tauri icon img\logo.png` als het logo veranderd is):
#   powershell -ExecutionPolicy Bypass -File scripts\make-android-icons.ps1
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$src  = Join-Path $root 'src-tauri\icons\android'
$res  = Join-Path $root 'src-tauri\gen\android\app\src\main\res'
$bg   = '#241E1D'
$logo = [System.Drawing.Image]::FromFile((Join-Path $root 'img\logo.png'))

# Voorgrondafbeeldingen: 108 dp breed per dichtheid.
$sizes = [ordered]@{ mdpi = 108; hdpi = 162; xhdpi = 216; xxhdpi = 324; xxxhdpi = 432 }
foreach ($d in $sizes.Keys) {
  $s = $sizes[$d]
  $bmp = New-Object System.Drawing.Bitmap($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $inner = [int][Math]::Round($s * 0.66); $off = [int][Math]::Round(($s - $inner) / 2)
  $g.DrawImage($logo, [System.Drawing.Rectangle]::new($off, $off, $inner, $inner))
  foreach ($dir in @($src, $res)) {
    $folder = Join-Path $dir "mipmap-$d"
    New-Item -ItemType Directory -Force $folder | Out-Null
    $bmp.Save((Join-Path $folder 'ic_launcher_foreground.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  }
  $g.Dispose(); $bmp.Dispose()
  # Gewone (niet-adaptieve) pictogrammen overnemen uit icons/android
  foreach ($n in 'ic_launcher.png', 'ic_launcher_round.png') {
    Copy-Item (Join-Path $src "mipmap-$d\$n") (Join-Path $res "mipmap-$d\$n") -Force
  }
}
$logo.Dispose()

# Adaptief pictogram en achtergrondkleur
New-Item -ItemType Directory -Force (Join-Path $res 'mipmap-anydpi-v26'), (Join-Path $res 'values') | Out-Null
Copy-Item (Join-Path $src 'mipmap-anydpi-v26\ic_launcher.xml') (Join-Path $res 'mipmap-anydpi-v26\ic_launcher.xml') -Force
$xml = "<?xml version=`"1.0`" encoding=`"utf-8`"?>`n<resources>`n  <color name=`"ic_launcher_background`">$bg</color>`n</resources>`n"
foreach ($f in @((Join-Path $src 'values\ic_launcher_background.xml'), (Join-Path $res 'values\ic_launcher_background.xml'))) {
  New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null
  [System.IO.File]::WriteAllText($f, $xml, (New-Object System.Text.UTF8Encoding $false))
}

# Standaardpictogrammen van het Android-sjabloon verwijderen (anders blijven ze ongebruikt in de apk)
foreach ($t in 'drawable\ic_launcher_background.xml', 'drawable-v24\ic_launcher_foreground.xml') {
  $p = Join-Path $res $t; if (Test-Path $p) { Remove-Item $p -Force }
}
Write-Host "Klaar: Android-pictogrammen bijgewerkt in $res"
