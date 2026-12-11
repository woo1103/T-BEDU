# cards.html 의 카드를 한 장씩 PNG로 뽑습니다 (1080x1350, 인스타 4:5).
# 사용법: powershell -File render.ps1   → out/en-01.png ~ en-08.png, out/math-01.png ~ math-07.png
# Edge가 가끔 멈추므로 한 장당 30초가 지나면 끊고 다음 장으로 넘어갑니다.
$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Google\Chrome\Application\chrome.exe' }
$out = Join-Path $here 'out'
New-Item -ItemType Directory -Force $out | Out-Null
$url = ([Uri](Join-Path $here 'cards.html')).AbsoluteUri
foreach ($subj in 'en', 'math') {
  $cnt = @{ en = 8; math = 7 }[$subj]
  for ($i = 1; $i -le $cnt; $i++) {
    $png = Join-Path $out ('{0}-{1:D2}.png' -f $subj, $i)
    $p = Start-Process $edge -PassThru -ArgumentList '--headless=new', '--disable-gpu', '--hide-scrollbars',
      '--allow-file-access-from-files', "--user-data-dir=$env:TEMP\tnb-cur-edge-$subj-$i",
      '--force-device-scale-factor=1', '--window-size=1080,1350', "--screenshot=$png",
      '--virtual-time-budget=3000', "$url`?subj=$subj&card=$i"
    if (-not $p.WaitForExit(30000)) { try { $p.Kill() } catch {} }
    Write-Output $png
  }
}
