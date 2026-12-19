import '@fontsource/anton/400.css';
import { init as initStage } from './trikot/index.js';
import { load, loadSeasonReview } from './api.js';
import { buildAlbum } from './hinrunde/album.js';
import { buildGallery } from './hinrunde/gallery.js';
import { initIntro } from './hinrunde/intro.js';
import { initMusic } from './hinrunde/music.js';
import { initSteps } from './hinrunde/steps.js';

const BASE = import.meta.env.BASE_URL;
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[c]);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const longDate = date => new Date(`${date}T12:00`).toLocaleDateString('de-DE', {day:'numeric', month:'long'});

// Tordifferenz aus unserer Sicht; ohne gewertetes Ergebnis null.
function margin(match) {
  if (!match.result) return null;
  const [home, away] = match.result.split(':').map(Number);
  return match.home ? home - away : away - home;
}
// Beide Wappen im Stoff: Heim links, Gast rechts, passend zum Ergebnis.
function badgesOf(match) {
  const own = `${BASE}icons/icon-512.png`;
  return match.home ? [own, match.badge] : [match.badge, own];
}
const opponent = match => `${match.home ? 'gegen' : 'bei'} ${match.opponent}`;

// ── Spiele ───────────────────────────────────────────────────────
function goalText(match, goal) {
  if (!goal) return 'Anpfiff';
  const own = goal.team === (match.home ? 'home' : 'away');
  const who = goal.isOwnGoal ? 'Eigentor' : own ? goal.scorer : 'Gegentor';
  return goal.minute == null ? who : `${goal.minute}. Minute: ${who}`;
}

// Wer das Tor geschossen hat; bei Gegentoren und Eigentoren niemand.
const scorerOf = (match, goal) => goal && !goal.isOwnGoal && goal.team === (match.home ? 'home' : 'away') && goal.scorerId != null ? String(goal.scorerId) : '';

function gameStop(match, photos, index, all) {
  const outcome = match.cancelled ? 'abgesetzt' : match.abandoned ? 'abgebrochen'
    : margin(match) > 0 ? 'gewonnen' : margin(match) < 0 ? 'verloren' : 'unentschieden';
  const goals = match.goals || [];
  // Passt die Torfolge nicht zum Endstand, zählt nur das Ergebnis.
  const complete = goals.at(-1)?.snapshot === match.result;
  const scores = match.result ? (complete ? ['0:0', ...goals.map(goal => goal.snapshot)] : [match.result]) : null;
  // Scrollweg je Tor in Bildschirmhöhen; am Ende bleibt das Ergebnis noch stehen (FINAL_HOLD in trikot/index.js).
  const hold = scores ? .3 + scores.length * .16 : .2;
  const scorers = [...new Set(goals.map(goal => scorerOf(match, goal)))].filter(id => photos.get(id));
  return `<article class="caption game${scores?.length > 1 ? '' : ' is-final'}" data-stop data-turns="${index ? 2 : 1}" data-hold="${hold.toFixed(3)}" data-rest="${scores?.length > 1 ? '1 1.6' : 2}" data-pace=".23" data-span="${index === all.length - 1 ? 1 : .8}"
      data-digits="${match.result || '–:–'}" data-own="${match.result ? (match.home ? 'left' : 'right') : ''}"${scores?.length > 1 ? ` data-scores="${scores.join(' ')}"` : ''}>
    <div><h3>${escape(opponent(match))}</h3>
      <p class="game-meta">${longDate(match.date)}${match.result ? `<span class="visually-hidden">, ${match.result}</span>` : ''}<span class="game-outcome">, ${outcome}</span></p></div>
    ${scorers.map(id => `<img class="scorer" data-scorer="${escape(id)}" data-src="${escape(photos.get(id).small)}" data-original="${escape(photos.get(id).original)}" alt="" width="640" height="640">`).join('')}
    <div class="game-side"><p class="game-goal" aria-hidden="true">${scores?.length > 1 ? 'Anpfiff' : ''}</p>
      ${match.tickerId ? `<a href="${BASE}match-tracker.html?ticker=${encodeURIComponent(match.tickerId)}" target="_blank" rel="noopener">Zum Ticker<span class="visually-hidden"> ${escape(opponent(match))} (öffnet in neuem Tab)</span></a>` : ''}</div>
  </article>`;
}

function showGames(matches, squad) {
  const container = $('[data-games]');
  const photos = new Map(squad.map(player => [String(player.id), photoSources(player.photo)]));
  container.innerHTML = matches.map((match, index) => gameStop(match, photos, index, matches)).join('');
  [...container.children].forEach((element, i) => {
    const match = matches[i], portraits = element.querySelectorAll('.scorer');
    element.badges = badgesOf(match);
    element.addEventListener('goal', event => {
      const goal = match.goals[event.detail - 1], scorer = scorerOf(match, goal);
      element.querySelector('.game-goal').textContent = goalText(match, goal);
      portraits.forEach(image => image.classList.toggle('is-on', image.dataset.scorer === scorer));
    });
  });
  useOriginals(container);
}

// ── Kader ────────────────────────────────────────────────────────
// Für die Porträts aus dem Projekt gibt es kleine Kopien (…-klein.webp); fehlt eine, kommt das Original.
function photoSources(photo) {
  if (!photo) return null;
  if (/^(data|https?):/.test(photo)) return {small:photo, original:photo};
  const small = BASE + photo.replace(/\.png$/, '-klein.webp');
  // Kleine Kopie des gleichnamigen Bildes aus kader/side-portraits.
  return {small, original:BASE + photo, side:small.replace('-klein.webp', '-seite-klein.webp')};
}

function useOriginals(container) {
  container.querySelectorAll('img[data-original]').forEach(image => image.addEventListener('error', () => {
    if (image.src !== new URL(image.dataset.original, location).href) image.src = image.dataset.original;
  }));
}

function coachStop(coach) {
  const photo = photoSources(coach.photo);
  return `<article class="caption player" data-stop data-pose="player" data-turns="2" data-hold=".1" data-rest="1.4" data-span=".5" data-kit="coach"
      data-print-name="${escape(coach.name)}" data-print-number="">
    ${photo ? `<img data-src="${escape(photo.small)}" data-original="${escape(photo.original)}" alt="" width="640" height="640">` : ''}
    <div><h3>${escape(coach.name)}</h3><p class="player-facts">${escape(coach.role || 'Trainer')}</p></div>
  </article>`;
}

function playerStop(player) {
  const photo = photoSources(player.photo);
  // Neue Kinder ohne Einsatz werden mit ihren Trainings genannt statt mit „0 Spiele“.
  const facts = [player.games ? plural(player.games, 'Spiel', 'Spiele') : plural(player.trainingAttended, 'Training', 'Trainings'), player.goals && plural(player.goals, 'Tor', 'Tore')].filter(Boolean);
  return `<article class="caption player" data-stop data-pose="player" data-turns="2" data-hold=".1" data-rest="1.4" data-span=".5"
      data-print-name="${escape(player.name)}" data-print-number="${escape(player.num)}"${player.position === 'TW' ? ' data-kit="keeper"' : ''}>
    ${photo ? `<img data-src="${escape(photo.small)}" data-original="${escape(photo.original)}" alt="" width="640" height="640">` : ''}
    <div><h3><span class="visually-hidden">Nummer ${escape(player.num)}: </span>${escape(player.name)}</h3>
      <p class="player-facts">${facts.join(', ')}</p></div>
  </article>`;
}

const byNumber = squad => squad.slice().sort((a, b) => Number(a.num) - Number(b.num));
function showAlbum(squad, coaches) {
  const section = $('.album-stop');
  buildAlbum(section, {players:byNumber(squad), coaches, photoOf:photoSources, base:BASE, escape});
  useOriginals(section);
}

function showTeam(squad, coaches) {
  const container = $('[data-team]');
  const players = byNumber(squad);
  container.innerHTML = [...players.map(playerStop), ...coaches.map(coachStop)].join('');
  // Das Seitenprofil liegt rechts weich im Stoff.
  players.forEach((player, i) => {
    const side = photoSources(player.photo)?.side;
    if (side) container.children[i].badges = [null, side];
  });
  // Vom letzten Spiel (Vorderseite) zum ersten Kind (Rückseite).
  if (container.firstElementChild) container.firstElementChild.dataset.turns = 1;
  if (container.lastElementChild) container.lastElementChild.dataset.span = 1;
  useOriginals(container);
}

// ── Zahlen ───────────────────────────────────────────────────────
function showNumbers({totals, matches, trainings, trainingAverage}) {
  // Bei gleicher Differenz zählt das Spiel mit mehr Toren.
  const goals = match => match.result.split(':').reduce((sum, value) => sum + Number(value), 0);
  const ranked = matches.filter(match => match.result).sort((a, b) => Math.abs(margin(b)) - Math.abs(margin(a)) || goals(b) - goals(a));
  const bestWin = ranked.find(match => margin(match) > 0), worstLoss = ranked.find(match => margin(match) < 0);
  const cancelled = matches.filter(match => match.cancelled).length;
  const average = (value, unit) => `Im Schnitt ${(value / Math.max(1, totals.played)).toLocaleString('de-DE', {maximumFractionDigits:1})} ${unit} pro Spiel`;
  const when = match => match ? `${opponent(match)} am ${longDate(match.date)}` : '';
  const values = {
    // Anders als auf der Teamseite zählt das abgesetzte Spiel hier mit.
    games:totals.played + cancelled, record:`${totals.wins}:${totals.losses}`, scored:totals.scored, conceded:totals.conceded,
    bestWin:bestWin?.result, worstLoss:worstLoss?.result, trainings,
  };
  document.querySelectorAll('[data-value]').forEach(stop => {
    const value = values[stop.dataset.value] ?? '–';
    stop.dataset.digits = value;
    const text = stop.querySelector('[data-number-text]');
    if (text) text.textContent = value;
  });
  Object.entries({bestWin, worstLoss}).forEach(([key, match]) => { if (match) $(`[data-value="${key}"]`).badges = badgesOf(match); });
  const missed = [totals.abandoned && `${plural(totals.abandoned, 'Spiel', 'Spiele')} abgebrochen`, cancelled && `${plural(cancelled, 'Spiel', 'Spiele')} abgesetzt`];
  const texts = {
    games:missed.filter(Boolean).join(', '), wins:totals.wins, losses:totals.losses,
    scored:average(totals.scored, 'Tore'), conceded:average(totals.conceded, 'Gegentore'),
    bestWin:when(bestWin), worstLoss:when(worstLoss), trainings:`Im Schnitt waren ${trainingAverage} Spieler beim Training`,
  };
  Object.entries(texts).forEach(([key, text]) => { $(`[data-text="${key}"]`).textContent = text; });
}

const notice = text => `<div class="caption" data-stop><p class="notice">${text}</p></div>`;
const review = Promise.all([loadSeasonReview(document.body.dataset.until), load('trainer').catch(() => [])]).then(([data, coaches]) => {
  const matches = data.matches.filter(match => match.result || match.abandoned || match.cancelled);
  showNumbers({...data, matches});
  showGames(matches, data.squad);
  showTeam(data.squad, coaches);
  showAlbum(data.squad, coaches);
}).catch(error => {
  // Die Zahlen stehen schon im HTML; nur Spiele und Kader fehlen dann.
  console.warn('Rückblick: Daten nicht geladen.', error);
  $('[data-games]').innerHTML = notice('Die Spiele konnten nicht geladen werden. Bitte lade die Seite neu.');
  $('.album-stop').remove();
  $('.bar a[href="#album"]').remove();
  $('[data-team]').innerHTML = notice('Der Kader konnte nicht geladen werden. Bitte lade die Seite neu.');
});

// Hebt im Menü den Abschnitt hervor, in dem man gerade ist. Die Schlussseite gehört zu keinem.
function markCurrent(stage) {
  const links = [...document.querySelectorAll('.bar nav a')], targets = links.map(link => document.getElementById(link.hash.slice(1)));
  const last = [...document.querySelectorAll('[data-stop]')].at(-1);
  const update = () => {
    const stop = stage.current();
    const active = stop === last ? -1 : targets.findLastIndex(target => target === stop || target.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING);
    links.forEach((link, i) => { if (i === active) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
  };
  addEventListener('scroll', update, {passive:true});
  addEventListener('resize', update);
  update();
}

buildGallery($('.gallery'));
const started = initIntro($('.intro'), initMusic($('.sound'), `${BASE}uploads/hinrunde/musik.m4a`));
initStage($('[data-trikot-stage]'), $('[data-track]'), started).then(async stage => {
  await review;
  stage.refresh();
  const jump = () => { const target = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (target) stage.jumpTo(target); };
  document.querySelectorAll('.bar a[href^="#"]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    history.replaceState(null, '', link.hash);
    if (link.hash === '#top') stage.replay(); else jump();
  }));
  jump();
  markCurrent(stage);
  initSteps($('.steps'), stage);
});
