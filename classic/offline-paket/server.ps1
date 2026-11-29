# PathOfGardening offline: kleiner Webserver fuer diesen Ordner (nur auf diesem PC erreichbar).
# Wird von "Start (Windows).bat" gestartet. Fenster schliessen = Server aus.
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot 'spiel'
$port = 8080
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript'; '.css'='text/css'; '.json'='application/json'; '.webmanifest'='application/manifest+json';
  '.yaml'='text/yaml; charset=utf-8'; '.wasm'='application/wasm'; '.png'='image/png'; '.jpg'='image/jpeg'; '.webp'='image/webp'; '.svg'='image/svg+xml';
  '.wav'='audio/wav'; '.mp3'='audio/mpeg'; '.ogg'='audio/ogg'; '.glb'='model/gltf-binary'; '.gltf'='model/gltf+json'; '.bin'='application/octet-stream'; '.ktx2'='image/ktx2' }
while ($true) {
  $l = New-Object System.Net.HttpListener; $l.Prefixes.Add("http://localhost:$port/")
  try { $l.Start(); break } catch { $port++; if ($port -gt 8100) { throw } }
}
$url = "http://localhost:$port/"
Write-Host "PathOfGardening laeuft auf $url  (Fenster offen lassen, schliessen = beenden)"
Start-Process $url
while ($l.IsListening) {
  $c = $l.GetContext()
  try {
    $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
    if ($p -eq '' -or $p.EndsWith('/')) { $p += 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $root $p))
    if (-not $f.StartsWith([IO.Path]::GetFullPath($root)) -or -not (Test-Path -LiteralPath $f -PathType Leaf)) { $c.Response.StatusCode = 404 }
    else {
      $ext = [IO.Path]::GetExtension($f).ToLower()
      $c.Response.ContentType = $(if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' })
      $b = [IO.File]::ReadAllBytes($f); $c.Response.ContentLength64 = $b.Length; $c.Response.OutputStream.Write($b, 0, $b.Length)
    }
  } catch { } finally { $c.Response.Close() }
}
