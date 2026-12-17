# Rebuild the static offline copy without re-importing games or needing the network.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$catalog = Get-Content -LiteralPath (Join-Path $root 'index.html') -Raw -Encoding utf8
# Only rewrite local, relative URLs. Absolute paths, fragments and credits stay intact.
$catalog = $catalog -replace '((?:href|src)=")papergames/', '$1'
$catalog = $catalog -replace '((?:href|src)=")(?=(?:library|cryptographer|arcomage-hd|rsvp|jellybattle|sumplete)/)', '$1../'
Set-Content -LiteralPath (Join-Path $root 'papergames/index.html') -Value $catalog -Encoding utf8 -NoNewline

# Give each game and its rules the same return target, including after an import.
foreach ($match in [regex]::Matches($catalog, '<a class="card papergames-card" href="([a-z]+)\.html"')) {
  $slug = $match.Groups[1].Value
  foreach ($page in @("$slug.html", "$slug-rules.html")) {
    $file = Join-Path $root "papergames/$page"
    $html = Get-Content -LiteralPath $file -Raw -Encoding utf8
    $target, $label = if ($page -eq "$slug.html") { "$slug-rules.html", 'Правила' } else { "$slug.html", 'К игре' }
    $nav = @"
<nav class="site-nav">
    <a href="index.html#$slug" class="site-nav-link" tabindex="0">← В Игротеку</a>
    <a href="$target" class="site-nav-link" tabindex="0">$label</a>
  </nav>
"@
    $html = $html -replace '(?s)<nav class="site-nav">.*?</nav>', $nav
    # The static nav already includes the full rules or a return to the game.
    $html = $html -replace '(?m)^<script src="rules-link\.js"></script>\r?\n', ''
    $html = $html.Replace('href="index.html"', "href=`"index.html#$slug`"")
    Set-Content -LiteralPath $file -Value $html -NoNewline -Encoding utf8
  }
}
