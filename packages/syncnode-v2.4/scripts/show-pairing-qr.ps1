param([Parameter(Mandatory = $true)][string]$PngPath, [Parameter(Mandatory = $true)][string]$StatusPath)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($PngPath)
$form = New-Object System.Windows.Forms.Form
$form.Text = 'SyncNodeDevice'
$form.BackColor = [System.Drawing.Color]::White
$form.TopMost = $true
$form.WindowState = [System.Windows.Forms.FormWindowState]::Maximized
$script:pairingState = @{ valid = $true }
$script:pairingForm = $form
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.Add_Tick({
  if (-not (Test-Path -LiteralPath $StatusPath)) { return }
  $status = Get-Content -LiteralPath $StatusPath -Raw | ConvertFrom-Json
  if ($status.valid -eq $false -and $script:pairingState.valid) {
    $script:pairingState.valid = $false
    $timer.Stop()
    $script:pairingForm.Close()
  }
})
$timer.Start()
$form.Add_Paint({
  $g = $_.Graphics
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
  $g.Clear([System.Drawing.Color]::White)
  $titleFont = New-Object System.Drawing.Font('Segoe UI', 28, [System.Drawing.FontStyle]::Bold)
  $bodyFont = New-Object System.Drawing.Font('Segoe UI', 18)
  if (-not $script:pairingState.valid) {
    $g.DrawString('这张二维码已经使用，不能再次配对', $titleFont, [System.Drawing.Brushes]::Black, 48, 36)
    return
  }
  $g.DrawString('用主屏幕上的 SyncNodeDevice 扫描', $titleFont, [System.Drawing.Brushes]::Black, 48, 36)
  $g.DrawString('https://syncnode.tail99c1b6.ts.net:8443', $bodyFont, [System.Drawing.Brushes]::Black, 48, 96)
  $safeWidth = [Math]::Max(320, $form.ClientSize.Width - 280)
  $safeHeight = [Math]::Max(320, $form.ClientSize.Height - 280)
  $side = [Math]::Min($safeWidth, $safeHeight)
  $x = [Math]::Max(48, [Math]::Floor(($safeWidth - $side) / 2))
  $g.DrawImage($img, $x, 150, $side, $side)
})
[void]$form.ShowDialog()
