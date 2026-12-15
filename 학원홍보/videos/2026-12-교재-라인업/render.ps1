# 교재 라인업 홍보 영상(세로 1080x1920, 30초) 렌더
# node_modules 는 영어문제 출제/passage-video/node_modules 로 연결(정션)되어 있다. 없으면:
#   New-Item -ItemType Junction -Path node_modules -Target "..\..\..\영어문제 출제\passage-video\node_modules"
Set-Location $PSScriptRoot
if (-not (Test-Path public\bgm.wav)) { node make-bgm.mjs }
npx remotion render src/index.ts Lineup "out/T&BEDU-고등부-교재-라인업.mp4" --codec=h264 --crf=18
