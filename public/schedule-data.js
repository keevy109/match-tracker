(function(root) {
  function score(result) {
    if (!result || !Number.isInteger(result.home) || !Number.isInteger(result.away)) return null;
    return `${result.home}:${result.away}`;
  }

  function normalize(schedule, matches, today) {
    const matchRecords = matches || {};
    const items = Object.entries(schedule || {})
      .filter(([, item]) => item && item.archived !== true)
      .map(([key, item]) => {
        const id = item.id ?? key;
        const match = matchRecords[String(id)];
        const cancelled = item.cancelled === true;
        const finished = !cancelled && match?.matchFinished === true;
        const abandoned = finished && match?.abandoned === true;
        const result = finished && !abandoned
          ? score({home: match.homeScore, away: match.awayScore})
          : null;

        return {
          ...item,
          id,
          home: typeof item.home === 'boolean' ? item.home : item.isHome !== false,
          result,
          tickerId: finished ? String(id) : null,
          abandoned,
          cancelled,
          status: cancelled ? 'cancelled' : abandoned ? 'abandoned' : result ? 'past' : 'future',
        };
      });

    const next = items
      .filter(item => item.status === 'future' && (!item.date || item.date >= today))
      .sort((a, b) => `${a.date || ''}T${a.time || ''}`.localeCompare(`${b.date || ''}T${b.time || ''}`))[0];
    if (next) next.status = 'next';
    return items;
  }

  // Newest tracked fixture; a match still in progress beats every finished one.
  function latestTicker(schedule, matches) {
    const records = matches || {};
    const candidates = Object.entries(schedule || {})
      .filter(([key, item]) => item && item.archived !== true && item.cancelled !== true && records[String(item.id ?? key)])
      .map(([key, item]) => {
        const id = String(item.id ?? key);
        return {
          id,
          opponent: item.opponent || '',
          home: typeof item.home === 'boolean' ? item.home : item.isHome !== false,
          date: item.date || '',
          time: item.time || '',
          live: records[id].matchFinished !== true,
        };
      });
    const live = candidates.filter(item => item.live);
    const pool = live.length ? live : candidates;
    return pool.sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`) || b.id.localeCompare(a.id))[0] || null;
  }

  function visibleMatches(matches, schedule) {
    const archivedIds = new Set();
    const scheduledIds = new Set();
    Object.entries(schedule || {}).forEach(([key, item]) => {
      if (item && item.archived !== true) {
        scheduledIds.add(String(key));
        if (item.id != null) scheduledIds.add(String(item.id));
      }
      // Abgesetzte Spiele bleiben im Spielplan, ihre Spieldaten zählen aber nirgends.
      if (item?.archived === true || item?.cancelled === true) {
        archivedIds.add(String(key));
        if (item.id != null) archivedIds.add(String(item.id));
      }
    });
    const visible = Object.fromEntries(
      Object.entries(matches || {}).filter(([id]) => scheduledIds.has(String(id)) && !archivedIds.has(String(id))),
    );
    return visible;
  }

  function mergeAdminSchedule(current, items) {
    const existing = current || {};
    const wanted = new Set((items || []).map(item => String(item.id)));
    const updates = {};

    Object.entries(existing).forEach(([key, item]) => {
      if (item && item.archived !== true && !wanted.has(String(item.id ?? key))) {
        updates[key] = {...item, archived:true};
      }
    });

    (items || []).forEach(item => {
      const key = String(item.id);
      const oldKey = Object.keys(existing).find(candidate =>
        String(existing[candidate]?.id ?? candidate) === key);
      const old = oldKey ? existing[oldKey] : {};
      const merged = {
        ...old,
        id:item.id,
        opponent:item.opponent,
        date:item.date || null,
        time:item.time || null,
        isHome:item.home !== false,
        venue:item.venue || null,
        type:Object.prototype.hasOwnProperty.call(item, 'type') ? (item.type || null) : (old.type || null),
        cancelled:item.cancelled === true,
        archived:false,
      };
      delete merged.home;
      delete merged.status;
      // Results and events belong exclusively to matches/{id}.
      delete merged.result;
      // Appearances belong exclusively to matchParticipants/{id}.
      delete merged.participantIds;
      updates[key] = merged;
    });
    return updates;
  }

  function reporterSchedule(source, matches, previous = []) {
    return Object.entries(source || {}).filter(([, item]) => item && !item.archived).map(([key, item]) => {
      const id = item.id ?? key;
      const local = previous.find(old => String(old.id) === String(id)) || {};
      const match = matches?.[id];
      const merged = {...local, ...item, id, isHome:typeof item.home === 'boolean' ? item.home : item.isHome !== false};
      merged.cancelled = item.cancelled === true;
      if (merged.cancelled) {
        merged.result = null;
        merged.abandoned = false;
      } else if (match?.matchFinished) {
        merged.abandoned = match.abandoned === true;
        merged.result = {home:match.homeScore || 0, away:match.awayScore || 0,
          ourScore:match.isHomeTeam === false ? match.awayScore : match.homeScore,
          theirScore:match.isHomeTeam === false ? match.homeScore : match.awayScore,
          events:Object.values(match.events || {})};
      }
      return merged;
    });
  }

  function sortReporter(schedule, today, activeId) {
    const group = item => String(item.id) === String(activeId) && !item.result && !item.abandoned && !item.cancelled ? 0
      : item.result || item.abandoned || item.cancelled || (item.date && item.date < today) ? 2 : 1;
    return (schedule || []).filter(item => item && !item.archived).slice().sort((a, b) => {
      const difference = group(a) - group(b);
      if (difference) return difference;
      const aDate = `${a.date || '9999-12-31'}T${a.time || '23:59'}`;
      const bDate = `${b.date || '9999-12-31'}T${b.time || '23:59'}`;
      return aDate.localeCompare(bDate) || String(a.id).localeCompare(String(b.id));
    });

  }

  function isCancelled(schedule, id) {
    return Object.entries(schedule || {}).some(([key, item]) =>
      item && item.cancelled === true && String(item.id ?? key) === String(id));
  }

  root.MatchTrackerSchedule = {isCancelled, normalize, latestTicker, visibleMatches, mergeAdminSchedule, reporterSchedule, sortReporter};
})(globalThis);
