param(
  [string]$PageWebSocketUrl = "ws://127.0.0.1:9222/devtools/page/AFD0BBBBF81E44E4ED4FE36848575763"
)

$ErrorActionPreference = "Stop"

$uri = [Uri]$PageWebSocketUrl
$socket = [System.Net.WebSockets.ClientWebSocket]::new()
$socket.ConnectAsync($uri, [Threading.CancellationToken]::None).GetAwaiter().GetResult()

function Send-Cdp {
  param(
    [int]$Id,
    [string]$Method,
    [hashtable]$Params
  )

  $payload = @{ id = $Id; method = $Method; params = $Params } | ConvertTo-Json -Compress -Depth 20
  $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
  $segment = [ArraySegment[byte]]::new($bytes)
  $socket.SendAsync(
    $segment,
    [System.Net.WebSockets.WebSocketMessageType]::Text,
    $true,
    [Threading.CancellationToken]::None
  ).GetAwaiter().GetResult() | Out-Null
}

function Receive-ForId {
  param([int]$Id)

  while ($true) {
    $buffer = New-Object byte[] 131072
    $segment = [ArraySegment[byte]]::new($buffer)
    $result = $socket.ReceiveAsync($segment, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
    $json = [Text.Encoding]::UTF8.GetString($buffer, 0, $result.Count)
    if (-not $json) {
      continue
    }

    $message = $json | ConvertFrom-Json
    if ($message.id -eq $Id) {
      return $message
    }
  }
}

$clearExpr = @'
(() => {
  localStorage.removeItem("zvuchok-liked-track-ids");
  localStorage.removeItem("zvuchok-playlists");
  return {
    liked: localStorage.getItem("zvuchok-liked-track-ids"),
    playlists: localStorage.getItem("zvuchok-playlists")
  };
})()
'@

$clickExpr = @'
(async () => {
  const target = document.querySelector(".spotlight-actions .secondary");

  if (!target) {
    return {
      clicked: false,
      liked: localStorage.getItem("zvuchok-liked-track-ids"),
      buttons: [...document.querySelectorAll("button")].map((button) => button.textContent).slice(0, 30)
    };
  }

  target.click();
  await new Promise((resolve) => setTimeout(resolve, 800));

  return {
    clicked: true,
    text: target.textContent,
    liked: localStorage.getItem("zvuchok-liked-track-ids")
  };
})()
'@

$inspectExpr = @'
(async () => {
  const libraryButton = document.querySelectorAll(".nav-item")[2];

  libraryButton?.click();
  await new Promise((resolve) => setTimeout(resolve, 500));

  return {
    liked: localStorage.getItem("zvuchok-liked-track-ids"),
    libraryCount: document.querySelectorAll(".library-view .track-card").length,
    libraryTitles: [...document.querySelectorAll(".library-view .track-card strong")].map((node) => node.textContent),
    activeSection: document.querySelector(".library-view h3")?.textContent ?? null
  };
})()
'@

Send-Cdp -Id 1 -Method "Runtime.evaluate" -Params @{
  expression = $clearExpr
  returnByValue = $true
}
$clear = Receive-ForId -Id 1

$reloadExpr = @'
(() => ({
  liked: localStorage.getItem("zvuchok-liked-track-ids"),
  title: document.querySelector(".spotlight-copy h3")?.textContent ?? null
}))()
'@

Send-Cdp -Id 2 -Method "Page.reload" -Params @{}
$null = Receive-ForId -Id 2
Start-Sleep -Milliseconds 1500

Send-Cdp -Id 3 -Method "Runtime.evaluate" -Params @{
  expression = $reloadExpr
  returnByValue = $true
}
$afterClearReload = Receive-ForId -Id 3

Send-Cdp -Id 4 -Method "Runtime.evaluate" -Params @{
  expression = $clickExpr
  awaitPromise = $true
  returnByValue = $true
}
$click = Receive-ForId -Id 4

Send-Cdp -Id 5 -Method "Page.reload" -Params @{}
$null = Receive-ForId -Id 5
Start-Sleep -Milliseconds 1500

Send-Cdp -Id 6 -Method "Runtime.evaluate" -Params @{
  expression = $inspectExpr
  awaitPromise = $true
  returnByValue = $true
}
$afterReload = Receive-ForId -Id 6

$socket.Dispose()

[PSCustomObject]@{
  cleared = $clear.result.result.value
  afterClearReload = $afterClearReload.result.result.value
  afterClick = $click.result.result.value
  afterReload = $afterReload.result.result.value
} | ConvertTo-Json -Depth 20
