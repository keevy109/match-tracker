import { loadSeasonStats } from './api.js';

// Bezugsgröße je Zahl: Ausgänge an gespielten Spielen, Tore an allen Toren,
// gespielt/abgesetzt an der Summe aus beiden (künftige Spiele zählen nicht).
function shareOf(stat, totals) {
  const scheduled = [totals.played + totals.cancelled, 'aller gespielten und abgesetzten Spiele'];
  const goals = [totals.scored + totals.conceded, 'aller Tore'];
  const played = [totals.played, 'der gespielten Spiele'];
  const [base, text] = {played:scheduled, cancelled:scheduled, scored:goals, conceded:goals}[stat] || played;
  return base ? {base, percent:Math.round(totals[stat] / base * 100), text} : null;
}

export async function init() {
  try {
    const totals = await loadSeasonStats();
    document.querySelectorAll('[data-match-stat]').forEach(el => {
      const value = totals[el.dataset.matchStat];
      el.textContent = value;
      const share = shareOf(el.dataset.matchStat, totals);
      if (share) {
        const shareEl = document.createElement('span');
        shareEl.className = 'hero-stat-share';
        shareEl.textContent = `/${share.base} (${share.percent} %)`;
        shareEl.title = `${share.percent} % ${share.text}`;
        el.append(shareEl);
      }
      // Beschriftung folgt der Zahl: „1 Spiel verloren“, „2 Spiele verloren“.
      const label = el.parentElement.querySelector('.hero-stat-label');
      if (label?.dataset.one) label.textContent = value === 1 ? label.dataset.one : label.dataset.many;
    });
  } catch (error) {
    document.querySelectorAll('[data-match-stat]').forEach(el => {
      el.textContent = '–';
      el.title = 'Spielstatistik konnte nicht geladen werden.';
    });
  }
}
