# cards.html 의 카드를 한 장씩 PNG로 뽑습니다 (1080x1350, 인스타 4:5).
# 사용법: powershell -File render.ps1   → out/card-01.png ~ card-08.png
$ErrorActionPreference = 'Continue'  # Edge가 무해한 경고를 stderr로 내보내므로 Stop 금지
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Google\Chrome\Application\chrome.exe' }
$out = Join-Path $here 'out'
New-Item -ItemType Directory -Force $out | Out-Null
$url = ([Uri](Join-Path $here 'cards.html')).AbsoluteUri
$count = 8
for ($i = 1; $i -le $count; $i++) {
  $png = Join-Path $out ('card-{0:D2}.png' -f $i)
  $profile = Join-Path $env:TEMP "tnb-cards-edge-$i"
  & $edge --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files `
    "--user-data-dir=$profile" --force-device-scale-factor=1 `
    --window-size=1080,1350 "--screenshot=$png" --virtual-time-budget=3000 `
    "$url`?card=$i" 2>$null | Out-Null
  Write-Output $png
}
