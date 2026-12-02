import { loadSeasonStats } from './api.js';
export async function init() {
  try {
    const totals = await loadSeasonStats();
    document.querySelectorAll('[data-match-stat]').forEach(el => {
      const value = totals[el.dataset.matchStat];
      el.textContent = value;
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
