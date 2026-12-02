<nav class="nav">
  <div class="nav-bar">
    <div class="nav-inner">
      <a class="nav-brand" href="index.html">
        <div class="nav-crest"><img src="/ssvlogo_white.png" alt="SSV Berghausen"></div>
      </a>
      <div class="nav-links">
        <div class="nav-menu" id="navMenu">
          <a class="nav-link" href="#spielplan">Spielplan</a>
          <a class="nav-link" href="#kader">Kader</a>
          <a class="nav-link" href="#aktuelles">Aktuelles</a>
        </div>
        <a class="nav-link highlight" id="navTickerLink" href="#ticker">Live-Ticker →</a>
        <button class="nav-theme" onclick="toggleTheme()" title="Farbschema wechseln">◐</button>
        <button class="nav-toggle" id="navToggle" type="button" aria-controls="navMenu" aria-expanded="false" aria-label="Menü öffnen">
          <span></span><span></span><span></span>
        </button>
      </div>
    </div>
  </div>
</nav>
<!-- Kompakter Spielstand des letzten Tickers: ohne Hintergrund, direkt unter der Navi, scrollt mit -->
<div class="nav-score" id="navScore" hidden>
  <iframe class="nav-score-frame" id="navScoreFrame" title="Aktueller Spielstand"></iframe>
</div>
