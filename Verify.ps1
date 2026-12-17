$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing
$exe = (Resolve-Path portable/RMMediaStudio.exe).Path
$icon = [System.Drawing.Icon]::ExtractAssociatedIcon($exe)
if (!$icon) { throw 'Missing icon' }
$icon.Dispose()
$app = Start-Process $exe -WorkingDirectory (Split-Path $exe) -PassThru
function Find-Element([string]$name) {
    for ($i=0; $i -lt 55; $i++) {
      if ($app.HasExited) { throw 'Application closed unexpectedly' }
      $roots = [Windows.Automation.AutomationElement]::RootElement.FindAll(
        [Windows.Automation.TreeScope]::Children,
        [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,[int]$app.Id))
      foreach ($root in $roots) {
        $items = $root.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
        foreach ($item in $items) {
          if ($item.Current.Name -like $name) { return $item }
        }
      }
      Start-Sleep -Milliseconds 500
    }
    throw "Control missing $name"
}
try {
  $about = Find-Element '*O aplik*'
  $about.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
  $tab = Find-Element 'Zostava FFmpeg'
  $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
  $btn = Find-Element 'Zobrazi*'
  $btn.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
  $ff = $null
  for ($i=0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    $ff = Get-ChildItem "$env:TEMP\RMStudio-*\ffmpeg.exe" -ErrorAction SilentlyContinue | Where-Object { (Get-FileHash $_.FullName).Hash -eq '9223fc9290384ea1c472d5b394ba86572cf776dbded60576b7f2c0036c7b382e' } | Select-Object -First 1
    if ($ff) { break }
  }
  if (!$ff) { throw 'Embedded FFmpeg not found' }
  $engine = $ff.FullName
  & $engine -version
  if ($LASTEXITCODE) {throw 'FFmpeg version'}
  function Convert-Sample([string]$options,[string]$file) {
    $parts = $options.Split(' ')
    & $engine -v error -y @parts $file
    if ($LASTEXITCODE -or !(Test-Path $file) -or !(Get-Item $file).Length) { throw "Failed $file" }
    Write-Host "OK $file"
  }
  Convert-Sample '-filter_complex testsrc2=size=128x96:rate=5:duration=1[v];sine=frequency=440:duration=1[a] -map [v] -map [a] -c:v libx264 -c:a aac' 'input.mp4'
  foreach ($ext in 'mov','mp4','mkv') {
    Convert-Sample '-i input.mp4 -c:v libx264 -crf 22 -vf pad=ceil(iw/2)*2:ceil(ih/2)*2 -pix_fmt yuv420p -c:a aac -b:a 128k' "output.$ext"
  }
  Convert-Sample '-i input.mp4 -c:v mpeg4 -q:v 3 -c:a libmp3lame' 'output.avi'
  Convert-Sample '-i input.mp4 -c:v libvpx-vp9 -crf 32 -b:v 0 -c:a libopus' 'output.webm'
  Convert-Sample '-i input.mp4 -vf fps=10,scale=400:-1:flags=lanczos -loop 0' 'output.gif'
  $audio = @{mp3='libmp3lame';ogg='libvorbis';aac='aac';wav='pcm_s16le';flac='flac'}
  foreach ($ext in $audio.Keys) { Convert-Sample "-i input.mp4 -map 0:a:0 -c:a $($audio[$ext])" "output.$ext" }
  foreach ($ext in 'jpg','png','bmp','webp') { Convert-Sample '-i input.mp4 -frames:v 1' "output.$ext" }
  Convert-Sample '-i output.webp -frames:v 1' 'converted.png'
  Convert-Sample '-i output.png -frames:v 1 -c:v libwebp -quality 85' 'converted.webp'
} finally {
  if (!$app.HasExited) { $app.Kill() }
}