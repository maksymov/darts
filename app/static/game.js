/* Pure game state: shared by the interface and the Node regression checks. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DartsGame = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SECTORS = Array.from({ length: 20 }, (_, i) => i + 1).concat([25, 50]);
  const SURVIVAL_SECTORS = Array.from({ length: 20 }, (_, i) => i + 1);
  const AVATARS = ['🎯', '⚡', '🦊', '🐻', '🚀', '🫎', '🐼', '🔥'];
  const CHECKOUT_TARGETS = [
    ...Array.from({ length: 20 }, (_, i) => 20 - i).map(n => ({ score:n * 3, label:'T' + n, type:'triple', sector:n, rank:20 - n })),
    ...Array.from({ length: 20 }, (_, i) => 20 - i).map(n => ({ score:n * 2, label:'D' + n, type:'double', sector:n, rank:40 - n })),
    ...Array.from({ length: 20 }, (_, i) => 20 - i).map(n => ({ score:n, label:'S' + n, type:'single', sector:n, rank:60 - n })),
    { score:50, label:'BULL', type:'bull', sector:50, rank:80 },
    { score:25, label:'25', type:'outer-bull', sector:25, rank:81 }
  ];
  const DOUBLE_FINISH_RANK = new Map([18,16,20,10,8,12,14,6,4,2,19,17,15,13,11,9,7,5,3,1]
    .map((n, i) => ['D' + n, i]).concat([['BULL', 20]]));
  function checkoutRoute(remaining, darts = 3, mode = 'double') {
    if (!Number.isInteger(remaining) || remaining < 1 || !Number.isInteger(darts) || darts < 1 || darts > 3) return null;
    if (mode !== 'any' && mode !== 'double') return null;
    let best = null;
    const compare = (a, b) => {
      const last = a.length - 1;
      if (mode === 'double') {
        const aFinish = DOUBLE_FINISH_RANK.get(a[last].label) ?? 100;
        const bFinish = DOUBLE_FINISH_RANK.get(b[last].label) ?? 100;
        if (aFinish !== bFinish) return aFinish - bFinish;
      }
      if (a[0].rank !== b[0].rank) return a[0].rank - b[0].rank;
      for (let i = 1; i < last; i++) if (a[i].rank !== b[i].rank) return a[i].rank - b[i].rank;
      return 0;
    };
    for (let length = 1; length <= darts; length++) {
      function search(score, slots, route) {
        if (slots === 1) {
          for (const target of CHECKOUT_TARGETS) {
            if (target.score !== score || (mode === 'double' && target.type !== 'double' && target.type !== 'bull')) continue;
            const candidate = route.concat(target);
            if (!best || compare(candidate, best) < 0) best = candidate;
          }
          return;
        }
        for (const target of CHECKOUT_TARGETS) {
          const next = score - target.score;
          if (next > 0) search(next, slots - 1, route.concat(target));
        }
      }
      best = null;
      search(remaining, length, []);
      if (best) return best;
    }
    return null;
  }
  function create(mode, total, names, options) {
    const sectors = SURVIVAL_SECTORS.slice();
    for (let i = sectors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [sectors[i], sectors[j]] = [sectors[j], sectors[i]];
    }
    const assigned = new Set();
    return {
      version: 2, mode, total: Number(total), ...(mode === 'survival' ? { throwsPerTurn: Number.isInteger(options?.throwsPerTurn) && options.throwsPerTurn >= 1 && options.throwsPerTurn <= 3 ? options.throwsPerTurn : 3, survivalRules: { eliminationLife: options?.survivalRules?.eliminationLife === true, ownSectorLife: options?.survivalRules?.ownSectorLife === true } } : {}),
      players: names.map((p, i) => {
        let sector = p.sector;
        if (mode === 'survival' && (!Number.isInteger(sector) || sector < 1 || sector > 20 || assigned.has(sector))) {
          sector = sectors.find(candidate => !assigned.has(candidate)) || sectors[i % sectors.length];
        }
        if (mode === 'survival') assigned.add(sector);
        return { id: 'p' + i, name: p.name || 'Игрок ' + (i + 1), avatar: AVATARS.includes(p.avatar) ? p.avatar : AVATARS[i % AVATARS.length], start: 0, ...(mode === 'survival' ? { sector } : {}) };
      }),
      activeId: 'p0', turns: [], winnerId: null, finishTurnIndex: null, finishOrder: [], finishQueue: [], finishingRound: false, createdAt: Date.now()
    };
  }
  function applySurvivalHit(rows, thrower, score, multiplier, turnIndex, rules) {
    const targets = score === 25 || score === 50
      ? rows.filter(row => row.id !== thrower.id && row.remaining > 0)
      : [rows.find(row => row.sector === score && row.remaining > 0)];
    const damagePerTarget = score === 25 ? 1 : score === 50 ? 2 : multiplier || 1;
    let hit = false;
    for (const target of targets) {
      if (!target) continue;
      hit = true;
      if (target.id === thrower.id && rules?.ownSectorLife) {
        target.remaining += damagePerTarget;
        target.last = `+${damagePerTarget}`;
        continue;
      }
      const damage = Math.min(target.remaining, damagePerTarget);
      target.remaining -= damage;
      target.last = `−${damage}`;
      if (target.id !== thrower.id) {
        thrower.pointsOut += damage;
        if (target.remaining === 0) {
          thrower.eliminated++;
          if (rules?.eliminationLife) thrower.remaining++;
        }
      }
      if (target.remaining === 0) target.eliminatedAt = turnIndex;
    }
    if (!hit) thrower.last = 'Промах';
  }
  function survivalRows(game) {
    const rows = game.players.map(p => ({ ...p, remaining: game.total, pointsOut: 0, eliminated: 0, visits: 0, last: null, eliminatedAt: null }));
    for (let i = 0; i < game.turns.length; i++) {
      const turn = game.turns[i], thrower = rows.find(row => row.id === turn.playerId);
      if (!thrower) continue;
      thrower.visits++;
      if (turn.kind === 'skip') { thrower.last = 'Пропуск'; continue; }
      applySurvivalHit(rows, thrower, turn.score, turn.multiplier || 1, i, game.survivalRules);
    }
    return rows;
  }
  function standings(game) {
    if (game.mode === 'survival') return survivalRows(game);
    const rows = game.players.map(p => ({ ...p, remaining: game.total, progress: p.start || 0, visits: 0, last: null, best: null }));
    for (const turn of game.turns) {
      const p = rows.find(row => row.id === turn.playerId);
      if (!p) continue;
      if (game.mode === 'x01' || turn.kind !== 'hit') p.visits++;
      if (turn.kind === 'skip') { p.last = 'Пропуск'; continue; }
      if (game.mode === 'sectors') {
        if (turn.kind === 'hit') p.progress = Math.min(SECTORS.length, p.progress + 1);
        if (turn.kind === 'visit') p.progress = Math.min(SECTORS.length, p.progress + turn.score);
        p.last = turn.kind === 'hit' ? 'Попадание' : turn.kind === 'visit' ? `Закрыто: ${turn.score}` : 'Ход передан';
      } else {
        const bust = turn.kind === 'bust' || turn.score > p.remaining;
        if (!bust) {
          p.remaining -= turn.score;
          p.best = p.best === null ? turn.score : Math.max(p.best, turn.score);
        }
        p.last = bust ? 'Перебор' : turn.score;
      }
    }
    return rows;
  }
  function findWinner(game) {
    if (game.mode === 'survival') {
      const rows = game.players.map(p => ({ id: p.id, sector: p.sector, remaining: game.total, visits: 0, pointsOut: 0, eliminated: 0 }));
      for (let i = 0; i < game.turns.length; i++) {
        const turn = game.turns[i], thrower = rows.find(row => row.id === turn.playerId);
        if (!thrower) continue;
        thrower.visits++;
        if (turn.kind !== 'skip') applySurvivalHit(rows, thrower, turn.score, turn.multiplier || 1, i, game.survivalRules);
        const survivors = rows.filter(row => row.remaining > 0);
        if (survivors.length === 1) return { id: survivors[0].id, turnIndex: i, visits: thrower.visits };
      }
      return null;
    }
    const rows = game.players.map(p => ({ id:p.id, remaining:game.total, progress:p.start || 0, visits:0 }));
    for (let i = 0; i < game.turns.length; i++) {
      const turn = game.turns[i], row = rows.find(p => p.id === turn.playerId);
      if (!row) continue;
      if (game.mode === 'sectors') {
        if (turn.kind === 'hit' || turn.kind === 'visit') {
          row.progress = Math.min(SECTORS.length, row.progress + (turn.kind === 'hit' ? 1 : turn.score));
          if (row.progress >= SECTORS.length) return { id:row.id, turnIndex:i, visits:row.visits };
        }
        if (turn.kind !== 'hit') row.visits++;
      } else {
        row.visits++;
        if (turn.kind !== 'bust' && turn.kind !== 'skip' && turn.score <= row.remaining) row.remaining -= turn.score;
        if (row.remaining === 0) return { id:row.id, turnIndex:i, visits:row.visits };
      }
    }
    return null;
  }
  function winner(game) {
    if (game.winnerId) return game.players.find(p => p.id === game.winnerId);
    const found = findWinner(game);
    return found && game.players.find(p => p.id === found.id);
  }
  function finishRounds(game) {
    const rows = new Map(game.players.map(p => [p.id, { remaining:game.total, progress:p.start || 0, visits:0, round:null }]));
    for (const turn of game.turns) {
      const row = rows.get(turn.playerId);
      if (!row || row.round !== null) continue;
      if (game.mode === 'sectors') {
        if (turn.kind === 'hit' || turn.kind === 'visit') {
          row.progress = Math.min(SECTORS.length, row.progress + (turn.kind === 'hit' ? 1 : turn.score));
          if (row.progress >= SECTORS.length) row.round = row.visits + 1;
        }
        if (turn.kind !== 'hit') row.visits++;
      } else {
        row.visits++;
        if (turn.kind !== 'bust' && turn.kind !== 'skip' && turn.score <= row.remaining) row.remaining -= turn.score;
        if (row.remaining === 0) row.round = row.visits;
      }
    }
    return Object.fromEntries([...rows].filter(([, row]) => row.round !== null).map(([id, row]) => [id, row.round]));
  }
  function finishPositions(game) {
    if (game.mode === 'survival') {
      const rows = standings(game);
      const ordered = rows.slice().sort((a, b) => {
        if (a.remaining !== b.remaining) return b.remaining - a.remaining;
        return (b.eliminatedAt ?? -1) - (a.eliminatedAt ?? -1);
      });
      return Object.fromEntries(ordered.map((row, index) => [row.id, index + 1]));
    }
    const rounds = finishRounds(game);
    const completed = game.players.filter(p => rounds[p.id] !== undefined).sort((a, b) => rounds[a.id] - rounds[b.id]);
    const positions = {};
    let place = 0, previousRound = null;
    completed.forEach((p, index) => {
      if (rounds[p.id] !== previousRound) place = index + 1;
      positions[p.id] = place;
      previousRound = rounds[p.id];
    });
    return positions;
  }
  function winners(game) {
    const first = winner(game);
    if (!first) return [];
    if (game.mode === 'survival') return [first];
    const rounds = finishRounds(game), firstRound = rounds[first.id];
    if (firstRound === undefined) return [first];
    return game.players.filter(p => rounds[p.id] === firstRound);
  }
  function pendingFinish(game) {
    return Array.isArray(game.finishQueue) ? game.finishQueue.slice() : [];
  }
  function finished(game) {
    return !!winner(game) && pendingFinish(game).length === 0;
  }
  function clearFinish(game) {
    game.winnerId = null;
    game.finishTurnIndex = null;
    game.finishOrder = [];
    game.finishQueue = [];
    game.finishingRound = false;
  }
  function isFinishedPlayer(game, row) {
    return game.mode === 'x01' ? row.remaining === 0 : row.progress >= SECTORS.length;
  }
  function finishOrderAfter(game, winnerId) {
    const index = game.players.findIndex(p => p.id === winnerId);
    return Array.from({ length:Math.max(0, game.players.length - 1) }, (_, step) => game.players[(index + step + 1) % game.players.length].id);
  }
  function prepareFinish(game, found) {
    game.winnerId = found.id;
    game.finishTurnIndex = found.turnIndex;
    game.finishOrder = finishOrderAfter(game, found.id);
    const rows = standings(game);
    game.finishQueue = game.finishOrder.filter(id => !isFinishedPlayer(game, rows.find(row => row.id === id)));
  }
  function survivalNextPlayer(game) {
    const last = game.turns[game.turns.length - 1];
    if (!last) return game.players[0]?.id || game.activeId;
    const rows = standings(game), lastPlayer = game.players.find(p => p.id === last.playerId);
    const lastRow = rows.find(row => row.id === last.playerId);
    let throwCount = 0;
    for (let i = game.turns.length - 1; i >= 0 && game.turns[i].playerId === last.playerId; i--) {
      if (game.turns[i].kind !== 'skip') throwCount++;
    }
    if (last.kind !== 'skip' && lastRow?.remaining > 0 && throwCount < (game.throwsPerTurn || 1)) return last.playerId;
    const index = game.players.indexOf(lastPlayer);
    const next = Array.from({length:game.players.length},(_,step)=>game.players[(index+step+1)%game.players.length])
      .find(player=>rows.some(row=>row.id===player.id&&row.remaining>0));
    return next?.id || last.playerId;
  }
  function reconcileFinish(game) {
    const found = findWinner(game);
    const previousWinner = game.winnerId, previousFinishIndex = game.finishTurnIndex;
    const previousQueue = pendingFinish(game);
    const wasFinishing = game.finishingRound;
    clearFinish(game);
    if (game.mode === 'survival') {
      if (found) {
        game.winnerId = found.id;
        game.finishTurnIndex = found.turnIndex;
        return;
      }
      if (game.turns.length) game.activeId = survivalNextPlayer(game);
      return;
    }
    if (!found) return;
    prepareFinish(game, found);
    const continuing = wasFinishing && previousWinner === found.id && previousFinishIndex === found.turnIndex;
    if (continuing) {
      const eligible = game.finishQueue;
      const previous = [...new Set(previousQueue)].filter(id => eligible.includes(id));
      game.finishQueue = previous.concat(eligible.filter(id => !previous.includes(id)));
    }
    game.finishingRound = continuing && game.finishQueue.length > 0;
    if (game.finishingRound) {
      game.activeId = game.finishQueue[0];
    }
  }
  function skipPlayer(game) {
    const win = winner(game);
    if (win) {
      if (!game.finishingRound || !game.finishQueue.length) throw new Error('Сначала начните доигрывать игру.');
      if (game.activeId !== game.finishQueue[0]) throw new Error('Сейчас ходит другой игрок.');
    }
    return record(game, 0, 'skip');
  }
  function record(game, score, kind, multiplier) {
    const currentWinner = winner(game);
    const finishQueue = pendingFinish(game);
    const finishingRound = !!currentWinner && finishQueue.length > 0 && game.finishingRound;
    const hitMultiplier = multiplier === undefined ? 1 : multiplier;
    if (currentWinner && !finishingRound) throw new Error('Партия уже завершена.');
    if (finishingRound && game.activeId !== finishQueue[0]) throw new Error('Сейчас ходит другой игрок.');
    if (!game.players.some(p => p.id === game.activeId)) throw new Error('Выберите игрока.');
    if (game.mode === 'x01' && (!Number.isInteger(score) || score < 0 || score > 180)) throw new Error('Введите целое число от 0 до 180.');
    if (game.mode === 'survival' && game.players.length < 2) throw new Error('Для игры на выбывание нужны хотя бы два игрока.');
    if (game.mode === 'survival' && (kind === 'skip' ? score !== 0 : kind !== 'hit' || !Number.isInteger(score) || !(score >= 1 && score <= 20 || score === 25 || score === 50) || ![1, 2, 3].includes(hitMultiplier))) throw new Error('Введите сектор от 1 до 20, 25 или 50 и множитель от 1 до 3.');
    if (game.mode === 'survival' && standings(game).find(row => row.id === game.activeId).remaining === 0) throw new Error('Выбывший игрок больше не ходит.');
    const playerId = game.activeId;
    game.turns.push({ playerId, score: score || 0, kind: kind || 'score', ...(game.mode === 'survival' && kind !== 'skip' ? { multiplier: score === 25 || score === 50 ? 1 : hitMultiplier } : {}) });
    const index = game.players.findIndex(p => p.id === playerId);
    if (game.mode === 'survival') {
      const alive = standings(game).filter(row => row.remaining > 0);
      const nextPlayer = survivalNextPlayer(game);
      if (alive.some(row => row.id === nextPlayer)) game.activeId = nextPlayer;
      const found = findWinner(game);
      if (found) { game.winnerId = found.id; game.finishTurnIndex = found.turnIndex; }
      return game;
    }
    if (game.mode !== 'sectors' || kind !== 'hit') game.activeId = game.players[(index + 1) % game.players.length].id;
    if (finishingRound) {
      const row = standings(game).find(p => p.id === playerId);
      const finished = isFinishedPlayer(game, row);
      if (!(game.mode === 'sectors' && kind === 'hit' && !finished)) {
        game.finishQueue.shift();
        if (!finished) game.finishQueue.push(playerId);
      }
      if (game.finishQueue.length) game.activeId = game.finishQueue[0];
      return game;
    }
    const found = findWinner(game);
    if (found) prepareFinish(game, found);
    return game;
  }
  function undo(game) {
    const index = game.turns.length - 1;
    const turn = game.turns.pop();
    if (turn) {
      game.activeId = turn.playerId;
      if (index === game.finishTurnIndex) clearFinish(game);
      else if (game.winnerId && index > game.finishTurnIndex && game.finishOrder.includes(turn.playerId)) {
        game.finishQueue = [turn.playerId, ...game.finishQueue.filter(id => id !== turn.playerId)];
      }
    }
    return game;
  }
  function edit(game, index, score, kind) {
    if (!game.turns[index]) throw new Error('Ход не найден.');
    if (game.mode === 'survival') {
      if (!['skip', 'hit'].includes(kind) || kind === 'skip' && score !== 0 || kind === 'hit' && (!Number.isInteger(score) || !(score >= 1 && score <= 20 || score === 25 || score === 50))) throw new Error('Введите сектор от 1 до 20, 25 или 50.');
      game.turns[index] = { ...game.turns[index], score, kind, ...(kind === 'hit' && (score === 25 || score === 50) ? { multiplier: 1 } : {}) };
      reconcileFinish(game);
      return game;
    }
    if (!Number.isInteger(score) || score < 0 || score > 180) throw new Error('Введите целое число от 0 до 180.');
    if (kind === 'visit') {
      if (game.mode !== 'sectors' || !['skip','visit'].includes(game.turns[index].kind)) throw new Error('Это не пропущенный подход.');
      const before = { ...game, turns:game.turns.slice(0,index) };
      const progress = standings(before).find(row => row.id === game.turns[index].playerId).progress;
      if (score > SECTORS.length - progress) throw new Error('Нельзя закрыть больше оставшихся целей.');
    }
    game.turns[index] = { ...game.turns[index], score, kind: kind || 'score' };
    reconcileFinish(game);
    return game;
  }
  function migrate(storage) {
    try {
      const mode = storage.getItem('curr_game');
      const players = JSON.parse(storage.getItem('players') || 'null');
      if (!['501', 'sectors'].includes(mode) || !Array.isArray(players) || !players.length) return null;
      const total = Number(storage.getItem('total_score')) || 501;
      const game = create(mode === '501' ? 'x01' : 'sectors', total, players);
      if (mode === 'sectors') {
        game.players.forEach((p, i) => { p.start = Math.max(0, SECTORS.indexOf(players[i].score)); });
      } else {
        const circles = JSON.parse(storage.getItem('circles') || '[]');
        if (!Array.isArray(circles)) return null;
        let lastRow = circles.length - 1;
        while (lastRow >= 0 && (!Array.isArray(circles[lastRow]) || circles[lastRow].every(v => !Number(v)))) lastRow--;
        for (let r = 0; r <= lastRow; r++) {
          if (!Array.isArray(circles[r])) continue;
          let lastPlayer = game.players.length - 1;
          if (r === lastRow && lastRow === circles.length - 1) {
            while (lastPlayer >= 0 && !Number(circles[r][lastPlayer])) lastPlayer--;
          }
          for (let p = 0; p <= lastPlayer; p++) {
            const score = Number(circles[r][p]) || 0;
            game.turns.push({ playerId: game.players[p].id, score: Math.max(0, score), kind: 'score' });
            game.activeId = game.players[(p + 1) % game.players.length].id;
          }
        }
      }
      return game;
    } catch (_) { return null; }
  }
  function valid(game) {
    return game && game.version === 2 && ['x01', 'sectors', 'survival'].includes(game.mode) && Number.isInteger(game.total) && game.total > 0 &&
      Array.isArray(game.players) && game.players.length > 0 && game.players.every(p => p && typeof p.id === 'string' && typeof p.name === 'string') &&
      (game.mode !== 'survival' || game.players.every(p => Number.isInteger(p.sector) && p.sector >= 1 && p.sector <= 20)) &&
      (game.mode !== 'survival' || game.throwsPerTurn === undefined || Number.isInteger(game.throwsPerTurn) && game.throwsPerTurn >= 1 && game.throwsPerTurn <= 3) &&
      (game.mode !== 'survival' || game.survivalRules === undefined || game.survivalRules && typeof game.survivalRules === 'object' && typeof game.survivalRules.eliminationLife === 'boolean' && typeof game.survivalRules.ownSectorLife === 'boolean') &&
      game.players.some(p => p.id === game.activeId) && Array.isArray(game.turns) && game.turns.every(t => t && Number.isFinite(t.score) && t.score >= 0 && game.players.some(p => p.id === t.playerId) &&
        (game.mode !== 'survival' || t.kind === 'skip' && t.score === 0 || t.kind === 'hit' && Number.isInteger(t.score) && (t.score >= 1 && t.score <= 20 || t.score === 25 || t.score === 50) && [1, 2, 3].includes(t.multiplier)) &&
        (t.kind !== 'skip' || t.score === 0) && (t.kind !== 'visit' || game.mode === 'sectors' && Number.isInteger(t.score) && t.score <= SECTORS.length));
  }
  return { SECTORS, AVATARS, checkoutRoute, create, standings, winner, winners, finishPositions, pendingFinish, finished, skipPlayer, record, undo, edit, reconcileFinish, migrate, valid };
});
