/* Darts UI. The optional phone remote requires a network connection. */
(function () {
  'use strict';
  const G = window.DartsGame;
  const E = window.DartsExtras;
  const S = window.DartsScoreIcons;
  const $ = id => document.getElementById(id);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const storage = {
    getItem(key) { try { return localStorage.getItem(key); } catch (_) { return null; } },
    setItem(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
  };
  const welcomeKey = 'darts.release-welcome.v2';
  const scoreIconsEnabledKey = 'darts.score-icons.enabled.v1';
  const scoreIconRangesKey = 'darts.score-icons.ranges.v1';
  const x01StartTotalKey = 'darts.x01-start-total.v1';
  const survivalLivesKey = 'darts.survival-start-lives.v1';
  const survivalThrowsKey = 'darts.survival-throws-per-turn.v1';
  const survivalRuleKeys = {eliminationLife:'darts.survival-elimination-life.v1',ownSectorLife:'darts.survival-own-sector-life.v1'};
  const checkoutColors = ['#ffc107','#0dcaf0','#20c997'];
  let showWelcome = false, welcomeStorageError = false;
  try {
    if (localStorage.getItem(welcomeKey) === null) {
      showWelcome = ['players','curr_game','circles','theme','darts.v2','darts.players.v1','darts.effects','darts.commentator','darts.release-welcome.v1']
        .some(key => localStorage.getItem(key) !== null);
      if (!showWelcome) localStorage.setItem(welcomeKey, 'seen');
    }
  } catch (error) {
    console.error('Не удалось сохранить состояние приветствия.', error);
    welcomeStorageError = true;
  }
  let game = null, gameDeleted = false, gameWasMigrated = false;
  try {
    const raw = storage.getItem('darts.v2');
    // Keep an explicit deletion marker so legacy data is not re-imported.
    gameDeleted = raw === 'null';
    const saved = JSON.parse(raw);
    if (G.valid(saved)) { game = saved; G.reconcileFinish(game); }
  } catch (_) {}
  if (!game && !gameDeleted) { game = G.migrate(storage); gameWasMigrated = !!game; }
  const savedPlayersKey = 'darts.players.v1';
  const legacyPlayersImportKey = 'darts.players.legacy-import.v1';
  let savedPlayers = [], savedPlayersAvailable = true, playerIdSequence = 0, playerStorageError = false, legacyPlayersError = false;
  const isDefaultName = name => /^Игрок \d+$/i.test(name.trim());
  function newSavedPlayer(p) {
    let id;
    do { id = 's' + Date.now().toString(36) + '-' + playerIdSequence++; } while (savedPlayers.some(player => player.id === id));
    const saved = {id, name:p.name, avatar:G.AVATARS.includes(p.avatar)?p.avatar:G.AVATARS[0]};
    savedPlayers.unshift(saved);
    return saved;
  }
  function savePlayers() {
    if (!savedPlayersAvailable || !storage.setItem(savedPlayersKey, JSON.stringify(savedPlayers))) {
      toast('Не удалось сохранить список игроков. Проверьте память браузера.');
      return false;
    }
    return true;
  }
  try {
    const raw = localStorage.getItem(savedPlayersKey);
    if (raw === null) {
      if (game) {
        const names = new Set();
        game.players.forEach(p => {
          const name = p.name.trim();
          if (name && !isDefaultName(name) && !names.has(name)) {
            p.profileId = newSavedPlayer(p).id;
            names.add(name);
          }
        });
        if (!storage.setItem(savedPlayersKey, JSON.stringify(savedPlayers))) playerStorageError = true;
      }
    } else {
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved) || !saved.every(p => p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim() && typeof p.avatar === 'string') || new Set(saved.map(p => p.id)).size !== saved.length) throw new Error('Invalid saved players');
      savedPlayers = saved;
    }
  } catch (_) {
    savedPlayersAvailable = false;
    playerStorageError = true;
  }
  if (savedPlayersAvailable) {
    try {
      if (localStorage.getItem(legacyPlayersImportKey) === null) {
        const raw = localStorage.getItem('players');
        if (raw !== null) {
          const legacyPlayers = JSON.parse(raw);
          if (!Array.isArray(legacyPlayers) || !legacyPlayers.every(p => p && typeof p.name === 'string')) throw new Error('Invalid legacy players');
          const names = new Set(savedPlayers.map(p => p.name.trim()));
          const original = savedPlayers.slice();
          legacyPlayers.forEach(p => {
            const name = p.name.trim();
            if (!name || isDefaultName(name) || names.has(name)) return;
            newSavedPlayer({name, avatar:p.avatar});
            names.add(name);
          });
          if (savedPlayers.length !== original.length) {
            try { localStorage.setItem(savedPlayersKey, JSON.stringify(savedPlayers)); }
            catch (error) { savedPlayers = original; throw error; }
          }
          localStorage.setItem(legacyPlayersImportKey, 'done');
        }
      }
      if (gameWasMigrated) {
        const available = savedPlayers.slice();
        game.players.forEach(p => {
          if (p.profileId) {
            const index = available.findIndex(saved => saved.id === p.profileId);
            if (index >= 0) available.splice(index, 1);
            return;
          }
          if (isDefaultName(p.name)) return;
          const index = available.findIndex(saved => saved.name.trim() === p.name.trim());
          if (index >= 0) p.profileId = available.splice(index, 1)[0].id;
        });
      }
    } catch (error) {
      console.error('Не удалось перенести игроков из предыдущей версии.', error);
      legacyPlayersError = true;
    }
  }
  let view = 'home', buffer = '', hitMultiplier = 1, historyExpanded = false, gameHistoryEntry = false, leavingGameHistory = false;
  const storedSurvivalThrows = Number(storage.getItem(survivalThrowsKey));
  let survivalThrowsPerTurn = Number.isInteger(storedSurvivalThrows) && storedSurvivalThrows >= 1 && storedSurvivalThrows <= 3 ? storedSurvivalThrows : 3;
  let survivalRules = {eliminationLife:storage.getItem(survivalRuleKeys.eliminationLife)==='true',ownSectorLife:storage.getItem(survivalRuleKeys.ownSectorLife)==='true'};
  const storedX01Total = Number(storage.getItem(x01StartTotalKey));
  const storedSurvivalLives = Number(storage.getItem(survivalLivesKey));
  const initialX01Total = Number.isInteger(storedX01Total)&&storedX01Total>=1&&storedX01Total<=9999 ? storedX01Total : game?.mode==='x01'&&Number.isInteger(game.total)&&game.total>=1&&game.total<=9999?game.total:501;
  const initialSurvivalLives = Number.isInteger(storedSurvivalLives)&&storedSurvivalLives>=1&&storedSurvivalLives<=9999 ? storedSurvivalLives : game?.mode==='survival'&&Number.isInteger(game.total)&&game.total>=1&&game.total<=9999 ? game.total : 10;
  let helpReturnView = 'home', helpReturnScroll = {x:0,y:0,main:0}, helpHistoryEntry = false, leavingHelpHistory = false;
  let settingsReturnView = 'home', settingsReturnScroll = {x:0,y:0,main:0}, settingsHistoryEntry = false, leavingSettingsHistory = false;
  let settingsPage = 'main', settingsDraftRanges = [], settingsPickerIndex = -1, settingsRangesScroll = 0, settingsHistoryDepth = 0, settingsHistoryPage = 'main', settingsPendingFocus = '';
  let theme = storage.getItem('theme') || 'dark';
  let checkoutMode = storage.getItem('darts.checkout') === 'any' ? 'any' : 'double';
  let effects = storage.getItem('darts.effects') !== 'false';
  let commentator = storage.getItem('darts.commentator') === null ? effects : storage.getItem('darts.commentator') !== 'false';
  let scoreIconsEnabled = storage.getItem(scoreIconsEnabledKey) !== 'false';
  let scoreIconRanges = loadScoreIconRanges();
  let comment = idleComment('', game ? game.players.find(p=>p.id===game.activeId).name : ''), cardRequest = 0, cardExport = null;
  function draftFromGame() {
    return game.players.map(p => {
      const saved=savedPlayers.find(player=>player.id===p.profileId);
      return {name:saved?saved.name:p.name,avatar:saved?saved.avatar:G.AVATARS.includes(p.avatar)?p.avatar:G.AVATARS[0],profileId:p.profileId};
    });
  }
  let draft = { mode: game?.mode || 'x01', total: initialX01Total, lives: initialSurvivalLives, players: game ? draftFromGame() : [{name:'Игрок 1',avatar:'🎯'},{name:'Игрок 2',avatar:'⚡'}] };
  let modalType = '', modalData = {}, returnFocus = '', toastTimer, commentatorToastTimer, commentatorToastCleanupTimer;
  const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
  const motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  const remoteServer = storage.getItem('darts.remote.server') || 'https://darts-517517.ey.r.appspot.com';
  let remoteSocket = null, remoteToken = '', remoteTimer, remotePublishTimer, remoteRevision = 0;
  let remoteLastState = '', remoteError = '', remoteStopped = true, remotePeer = false, remoteQr = '';

  function remoteState() {
    const result = {
      view, blocked: !$('modal').hidden && modalType !== 'remote', hasGame: !!game,
      avatars: G.AVATARS,
      survivalThrowsPerTurn, survivalRules, draft: {mode:draft.mode,total:draft.total,lives:draft.lives,players:draft.players.map(p=>({name:p.name,avatar:p.avatar}))},
      available: savedPlayers.filter(p=>!draft.players.some(player=>player.profileId===p.id)).map(p=>({id:p.id,name:p.name,avatar:p.avatar})),
      buffer
    };
    if (view === 'game' && game) {
      const active = G.standings(game).find(p=>p.id===game.activeId), win = G.winner(game);
      result.mode = game.mode;
      result.active = active ? active.name : '';
      result.throwsPerTurn = game.mode==='survival'?(game.throwsPerTurn||1):3;
      const recentTurns=game.turns.slice().reverse();
      const samePlayerThrows=recentTurns.findIndex(turn=>turn.playerId!==game.activeId);
      result.throwNumber=game.mode==='survival'?Math.min((samePlayerThrows<0?recentTurns.length:samePlayerThrows)+1,game.throwsPerTurn||1):0;
      result.canUndo = !!game.turns.length;
      result.canContinue = !!win && !game.finishingRound && G.pendingFinish(game).length > 0;
      result.history = historyData();
      result.skipped = game.players.map(p=>({name:p.name,count:game.turns.filter(t=>t.playerId===p.id&&t.kind==='skip').length})).filter(p=>p.count);
      result.finished = win && (!game.finishingRound || G.finished(game)) ? (game.mode==='survival'?win.name+' победил!':G.finished(game)?'Все игроки завершили партию.':win.name+' завершил партию.') : '';
      if (active && game.mode === 'x01') {
        const throws = buffer.split('+').filter(Boolean).map(Number);
        const remaining = active.remaining - throws.reduce((total,score)=>total+score,0);
        const darts = Math.max(0,3-throws.length);
        const route = remaining > 0 && darts ? G.checkoutRoute(remaining,darts,checkoutMode) : null;
        result.remaining = remaining < 0 ? active.remaining : remaining;
        result.hint = remaining === 0 ? 'Счёт закрыт' : remaining < 0 ? 'Перебор · остаток без изменений' :
          !darts ? 'Передайте ход' : route ? route.map(checkoutTargetText).join(' → ') : `Нет маршрута за ${darts} ${plural(darts,'дротик','дротика','дротиков')}`;
        result.finishMode = checkoutMode === 'double' ? 'Финиш удвоением' : 'Финиш любым попаданием';
      } else if (active && game.mode === 'survival') {
        result.target = active.sector;
        result.remaining = active.remaining;
        result.multiplier = hitMultiplier;
        result.pointsOut = active.pointsOut;
        result.ownSectorLife = !!game.survivalRules?.ownSectorLife;
      } else if (active) result.target = G.SECTORS[active.progress] || '✓';
    }
    const serialized = JSON.stringify({result,game,draft});
    if (serialized !== remoteLastState) { remoteLastState = serialized; remoteRevision++; }
    result.revision = remoteRevision;
    return result;
  }
  function remoteSend(value) {
    if (remoteSocket && remoteSocket.readyState === WebSocket.OPEN) remoteSocket.send(JSON.stringify(value));
  }
  function publishRemote() {
    if (!remoteStopped && remotePeer) remoteSend({type:'state',state:remoteState()});
  }
  function scheduleRemote() {
    if (remoteStopped) return;
    clearTimeout(remotePublishTimer);
    remotePublishTimer = setTimeout(publishRemote,0);
  }
  function remoteStatus(text) {
    const el = $('remote-status');
    if (el) el.textContent = text;
  }
  function openRemote() {
    if (remoteSocket && !remoteStopped) {
      openModal('Телефон-пульт',`<p id="remote-status">${remotePeer?'Телефон подключён.':'Ожидаем телефон или переподключение…'}</p>${remoteQr?`<img class="remote-qr" src="data:image/svg+xml;base64,${remoteQr}" alt="QR-код подключения телефона">`:''}<div class="dialog-actions"><button data-action="close">Закрыть</button><button data-action="remote-disconnect">Отключить телефон</button></div>`,'remote');
      return;
    }
    remoteStopped = false; remoteToken = ''; remoteQr = ''; remotePeer = false;
    openModal('Телефон-пульт','<p id="remote-status">Подключаемся к серверу…</p><div class="dialog-actions"><button data-action="remote-disconnect">Отмена</button></div>','remote');
    connectRemote();
  }
  function connectRemote() {
    if (remoteStopped) return;
    let url;
    try { url = new URL('/ws',remoteServer); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; }
    catch (error) { console.error('Неверный адрес сервера пульта.',error);remoteStatus('Неверный адрес сервера пульта.');return; }
    const socket = new WebSocket(url.href);
    remoteSocket = socket;
    socket.onopen = () => remoteSend(remoteToken ? {type:'join',role:'tv',token:remoteToken} : {type:'create',role:'tv'});
    socket.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === 'created') {
        remoteToken = data.token; remoteQr = data.qr;
        if (modalType === 'remote') {
          $('dialog-content').innerHTML = `<p id="remote-status">Отсканируйте QR-код телефоном. Ссылка даёт доступ к управлению телевизором.</p><img class="remote-qr" src="data:image/svg+xml;base64,${remoteQr}" alt="QR-код подключения телефона"><div class="dialog-actions"><button data-action="close">Закрыть</button><button data-action="remote-disconnect">Отключить телефон</button></div>`;
        }
      } else if (data.type === 'expired') {
        remoteStopped = true; remoteToken = ''; remotePeer = false;
        remoteStatus('Подключение истекло. Закройте окно и создайте новый QR-код.');
        toast('Подключение телефона истекло. Создайте новый QR-код.');
        socket.close();
      } else if (data.type === 'error') {
        remoteStopped = true; remoteStatus(data.message);toast(data.message);socket.close();
      } else if (data.type === 'joined' || data.type === 'peer') {
        remotePeer = data.type === 'joined' ? data.peer : data.connected;
        if (remotePeer) {
          if (modalType === 'remote') closeModal();
          toast('Телефон подключён.');publishRemote();
        } else remoteStatus('Ожидаем телефон…');
      } else if (data.type === 'sync') publishRemote();
      else if (data.type === 'command') remoteCommand(data);
    };
    socket.onclose = () => {
      if (socket !== remoteSocket || remoteStopped) return;
      if (remotePeer) toast('Связь с телефоном потеряна. Переподключаемся…');
      remotePeer = false; remoteStatus('Связь потеряна. Переподключаемся…');
      remoteTimer = setTimeout(connectRemote,2000);
    };
    socket.onerror = () => remoteStatus('Не удалось связаться с сервером. Повторяем попытку…');
  }
  function remoteCommand(data) {
    const current = remoteState();
    remoteError = '';
    if (data.revision !== current.revision) remoteError = 'Состояние изменилось на телевизоре. Повторите действие.';
    else if (current.blocked) remoteError = 'Сначала закройте окно на телевизоре.';
    else {
      const action = data.action, value = data.value;
      let dataset = null, handled = false;
      if (view === 'home') {
        if ((action === 'mode'||action==='remote-start-mode') && typeof value === 'string') {
          const [mode,total]=value.split(':');
          const validMode=mode==='x01'&&['301','501'].includes(total)||mode==='sectors'&&total==='501'||mode==='survival'&&total===String(draft.lives);
          if(validMode)dataset={action:'remote-start-mode',value:mode,total};
        } else if (action === 'x01-total') {
          handled=true;
          if(!['301','501'].includes(value))remoteError='Выберите 301 или 501.';
          else if(!storage.setItem(x01StartTotalKey,value))remoteError='Не удалось сохранить стартовый счёт.';
          else{draft.total=Number(value);render();}
        } else if (action === 'custom-total') {
          handled=true;
          if(typeof value!=='string'||!/^\d{1,4}$/.test(value)||Number(value)<1||Number(value)>9999)remoteError='Стартовый счёт: от 1 до 9999.';
          else{draft.total=Number(value);render();}
        } else if (action === 'custom-lives') {
          handled = true;
          if (typeof value !== 'string' || !/^\d{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 9999) remoteError = 'Стартовый счёт: от 1 до 9999.';
          else if(!storage.setItem(survivalLivesKey,value))remoteError='Не удалось сохранить количество жизней.';
          else { draft.lives = Number(value); render(); }
        } else if (action === 'survival-throws') {
          handled=true;
          if(typeof value!=='string'||!/^[1-3]$/.test(value))remoteError='Выберите от 1 до 3 бросков.';
          else if(!storage.setItem(survivalThrowsKey,value))remoteError='Не удалось сохранить настройку бросков.';
          else{survivalThrowsPerTurn=Number(value);render();}
        } else if (action === 'survival-rule') {
          handled=true;
          if (!Object.prototype.hasOwnProperty.call(survivalRuleKeys,value)) remoteError='Неизвестное правило.';
          else if (!storage.setItem(survivalRuleKeys[value],String(!survivalRules[value]))) remoteError='Не удалось сохранить правило.';
          else { survivalRules={...survivalRules,[value]:!survivalRules[value]};render(); }
        } else if (action === 'add-player') {
          handled = true;
          addRemotePlayer(value, false);
        } else if (action === 'select-saved' && typeof value === 'string' && current.available.some(p=>p.id===value)) dataset = {action,player:value};
        else if (action === 'remove-draft' && /^\d+$/.test(value) && Number(value)<draft.players.length && draft.players.length>1) dataset = {action,player:value};
        else if (action === 'start' || (action === 'resume' && game)) dataset = {action};
      } else if (view === 'game' && game) {
        if (action === 'home') dataset = {action};
        else if (action === 'add-player' && !current.finished) { handled = true; addRemotePlayer(value, true); }
        else if (action === 'undo' && game.turns.length) dataset = {action};
        else if (action === 'continue-round' && current.canContinue) dataset = {action};
        else if (action === 'edit-score') {
          const index = data.index, turn = Number.isInteger(index) && index >= 0 ? game.turns[index] : null;
          const score = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
          if (!Number.isInteger(index) || !turn) remoteError = 'Ход не найден.';
          else {
            try {
              const kind = game.mode === 'x01' ? (value === 'bust' ? 'bust' : 'score') : game.mode==='survival' ? 'hit' : ['skip','visit'].includes(turn.kind) ? 'visit' : value === 'hit' || value === 'miss' ? value : '';
              const result = game.mode==='survival' ? score : ['hit','miss','bust'].includes(kind) ? 0 : score;
              if (!kind) throw new Error('Выберите результат хода.');
              G.edit(game,index,result,kind);
              const saved=persist();render();
              if (saved) { toast('Результат изменён.');remoteError=''; }
            } catch (error) { remoteError = error.message; }
          }
        }
        else if (!current.finished && action === 'skip') {
          if (buffer) remoteError = 'Сначала запишите или очистите введённые очки.';
          else dataset = {action};
        }
        else if (!current.finished && (game.mode === 'x01'||game.mode==='survival') && action === 'digit' && /^[0-9]$|^(plus|delete|clear)$/.test(value)) dataset = {action,value};
        else if (!current.finished && game.mode === 'survival' && action === 'multiply') dataset = {action};
        else if (!current.finished && (game.mode === 'x01'||game.mode==='survival') && action === 'submit') dataset = {action};
        else if (!current.finished && game.mode === 'sectors' && ['hit','sector-miss'].includes(action)) dataset = {action};
      }
      if (dataset) {
        const turnsBefore=game&&game.turns.length;
        handleAction({dataset});
        if (action==='skip' && game.turns.length>turnsBefore && (remoteError.startsWith('Пропуск сохранён в истории.')||remoteError.startsWith('Переход сохранён в истории.'))) remoteError='';
      }
      else if (!remoteError && !handled && action !== 'edit-score') remoteError = 'Это действие сейчас недоступно.';
    }
    remoteSend({type:'result',state:remoteState(),error:remoteError});
  }
  function persist() {
    if (game && !storage.setItem('darts.v2', JSON.stringify(game))) {
      toast('Память браузера недоступна. Не закрывайте вкладку до конца партии.');
      return false;
    }
    return true;
  }
  function applyTheme() {
    document.documentElement.dataset.theme = theme === 'auto' ? (themeMedia.matches ? 'dark' : 'light') : theme;
    document.documentElement.classList.add('tv');
    document.documentElement.classList.toggle('game-active', view === 'game' && !!game && !G.finished(game));
    document.documentElement.classList.toggle('tv-results', view === 'game' && !!game && G.finished(game));
    document.documentElement.classList.toggle('score-entry-active', view === 'game' && !!$('score-input'));
    document.documentElement.classList.toggle('sector-game', view === 'game' && !!game && game.mode === 'sectors');
    document.documentElement.classList.toggle('survival-game', view === 'game' && !!game && game.mode === 'survival');
    document.documentElement.classList.toggle('nine-players-game', view === 'game' && !!game && game.players.length === 9);
    document.documentElement.classList.toggle('compact-players-game', view === 'game' && !!game && (game.players.length === 2 || game.players.length === 3));
    document.querySelector('meta[name="theme-color"]').content = document.documentElement.dataset.theme === 'dark' ? '#212529' : '#f8f9fa';
  }
  if (themeMedia.addEventListener) themeMedia.addEventListener('change', applyTheme);
  function token(el) { return el && (el.id || [el.dataset.action,el.dataset.player,el.dataset.value,el.dataset.index].join('|')); }
  function controls(root) { return Array.from((root || document).querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),[tabindex="0"]')).filter(el => el.getClientRects().length && !el.closest('[hidden]')); }
  function focusTo(key, scroll) {
    const root = $('modal').hidden ? document : $('modal');
    const target = controls(root).find(el => token(el) === key) || controls(root)[0];
    if (target) {
      target.focus({preventScroll:true});
      if (scroll !== false) target.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  function toast(message) {
    remoteError = message;
    $('toast').textContent = message; $('toast').classList.add('visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').classList.remove('visible'); $('toast').textContent=''; }, 4200);
  }
  function announce(message) { $('announcement').textContent = message; }
  function modeName(g) { return g.mode === 'survival' ? 'Выбивание · ' + g.total + ' жизней' : g.mode === 'sectors' ? 'По секторам' : String(g.total) + ' · X01'; }
  function render(focus, scrollFocus) {
    const event=game?E.eventFor(game):null;
    if(view!=='game'||!commentator||!poorCommentEvents.has(event)||comment.event!==event)hideCommentatorToast();
    $('main').innerHTML = view === 'home' ? homeHTML() : view === 'help' ? helpHTML() : view === 'settings' ? settingsHTML() : gameHTML();
    if (view === 'game') {
      const remoteButton = '<button class="icon-button" data-action="remote-connect" aria-label="Подключить телефон" title="Подключить телефон"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10 5h4M11 18.5h2"/></svg></button>';
      document.querySelector('.tv-game-tools').insertAdjacentHTML('beforeend',remoteButton);
      document.querySelector('.match-tools').insertAdjacentHTML('beforeend',remoteButton);
    }
    applyTheme();
    fitPlayers();
    if (focus) focusTo(focus, scrollFocus);
    requestAnimationFrame(fitPlayers);
    scheduleRemote();
  }
  function fitPlayers() {
    if (game?.mode === 'survival') return;
    const grid = document.querySelector('.players-grid');
    if (!grid || !game || !grid.children.length) return;
    const main = $('main'), history = document.querySelector('.history');
    const savedMainScroll = main.scrollTop, savedWindowScroll = window.scrollY;
    function restoreScroll() {
      main.scrollTop = savedMainScroll;
      if (window.scrollY !== savedWindowScroll) window.scrollTo(window.scrollX, savedWindowScroll);
    }
    grid.style.removeProperty('--player-columns');
    grid.style.removeProperty('--player-scale');
    grid.style.removeProperty('--player-height');
    grid.style.removeProperty('--player-rows');
    grid.style.removeProperty('--player-row-height');
    grid.style.removeProperty('--grid-scale');
    const count = grid.children.length;
    grid.classList.remove('stable-player-grid', 'scaled-player-grid');
    for (const card of grid.children) {
      card.style.removeProperty('width');
      card.style.removeProperty('height');
    }
    const compact = count === 2 || count === 3;
    const mobilePortrait = matchMedia('(max-width: 600px) and (orientation: portrait)').matches;
    const mobileLandscape = matchMedia('(max-width: 900px) and (orientation: landscape)').matches;
    const mobilePlayerGrid = mobilePortrait || mobileLandscape;
    if (count > 4 && !G.finished(game) && !mobilePlayerGrid &&
        document.documentElement.classList.contains('tv')) {
      grid.classList.remove('many-players', 'nine-players');
    }
    grid.classList.remove('adaptive-players', 'fill-players');
    grid.classList.toggle('mobile-player-grid', mobilePlayerGrid);
    grid.classList.toggle('single-player-grid', count === 1);
    if (!compact && (count > 1 || game.mode === 'sectors') && !mobilePlayerGrid) grid.classList.add('fill-players');
    const scrollOffset = window.scrollY + main.scrollTop;
    const controls = document.querySelector('.score-controls') || (game.mode !== 'x01' ? document.querySelector('.game-sidebar') : null);
    const controlsRect = controls?.getBoundingClientRect();
    const controlsBottom = controlsRect && getComputedStyle(controls).position === 'fixed'
      ? controlsRect.top + scrollOffset
      : Infinity;
    const available = Math.min(window.innerHeight, main.getBoundingClientRect().bottom + window.scrollY, controlsBottom) - 8;
    const height = Math.max(0, available - grid.getBoundingClientRect().top - scrollOffset);
    if (mobilePlayerGrid) {
      grid.classList.remove('fill-players');
      grid.classList.add('adaptive-players');
      grid.style.setProperty('--player-columns', count === 1 ? '1' : '2');
      grid.style.setProperty('--player-scale', count === 1 ? '30px' : '22px');
      restoreScroll();
      return;
    }
    if (document.documentElement.classList.contains('game-active')) {
      const gameAvailable = Math.min(window.innerHeight, main.getBoundingClientRect().bottom + window.scrollY) - 8;
      const gameHeight = Math.max(0, gameAvailable - grid.getBoundingClientRect().top - scrollOffset);
      if (count > 4) {
        grid.classList.remove('many-players', 'nine-players');
        grid.classList.add('stable-player-grid');
        grid.style.setProperty('--player-columns', String(Math.ceil(Math.sqrt(count))));
      }
      grid.classList.remove('fill-players');
      if (gameHeight <= 0) {
        restoreScroll();
        return;
      }
      const naturalHeight = grid.getBoundingClientRect().height;
      if (naturalHeight > gameHeight) {
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        const rows = Math.ceil(count / columns);
        const rowGap = parseFloat(getComputedStyle(grid).rowGap) || 0;
        const naturalCardHeight = (naturalHeight - rowGap * (rows - 1)) / rows;
        const availableCardHeight = (gameHeight - rowGap * (rows - 1)) / rows;
        const scale = Math.max(.1, availableCardHeight / naturalCardHeight);
        grid.classList.add('scaled-player-grid');
        grid.style.setProperty('--grid-scale', String(scale));
        grid.style.setProperty('--player-rows', String(rows));
        grid.style.setProperty('--player-height', `${gameHeight}px`);
        for (const card of grid.children) {
          card.style.width = `${100 / scale}%`;
          card.style.height = `${100 / scale}%`;
        }
      } else if (count > 1 && !compact) {
        grid.classList.add('fill-players');
        grid.style.setProperty('--player-height', `${gameHeight}px`);
      }
      restoreScroll();
      return;
    }
    if (count === 1 && game.mode === 'x01') {
      restoreScroll();
      return;
    }
    if (count <= 4 && grid.getBoundingClientRect().bottom + scrollOffset <= available &&
        (!compact || historyExpanded || history.getBoundingClientRect().bottom + scrollOffset <= available)) {
      if (!compact) grid.style.setProperty('--player-height', `${height}px`);
      restoreScroll();
      return;
    }
    grid.classList.add('adaptive-players');
    const desired = count === 9 ? 3 : Math.ceil(Math.sqrt(count * 1.6));
    const maxColumns = Math.min(count, 15, Math.max(1, Math.floor(grid.clientWidth / 60)));
    const center = Math.min(desired, maxColumns);
    const columnsToTry = Array.from(new Set([center, center - 1, center + 1, center - 2, center + 2, maxColumns, maxColumns - 1]))
      .filter(columns => columns >= 1 && columns <= maxColumns);
    const scales = count === 9
      ? [3, 2.8, 2.6, 2.4, 2.2, 2, 1.8, 1.6, 1.4, 1.2, 1, .9, .8, .7, .6, .5, .4, .3]
      : [1, .9, .8, .7, .6, .5, .4, .3];
    let best = null, preferred = null;
    for (const columns of columnsToTry) {
      grid.style.setProperty('--player-columns', columns);
      const measurements = [];
      function measure(index) {
        if (measurements[index]) return measurements[index];
        const scale = scales[index];
        grid.style.setProperty('--player-scale', `${16 * scale}px`);
        const gridRect = grid.getBoundingClientRect();
        const bottom = gridRect.bottom + window.scrollY + main.scrollTop;
        const cardsFit = bottom <= available;
        const historyFits = cardsFit && (historyExpanded || history.getBoundingClientRect().bottom + window.scrollY + main.scrollTop <= available);
        const score = (compact && historyFits ? 10000 : cardsFit ? 5000 : 0) + scale * 1000 -
          Math.max(0, bottom - available) * 20 -
          Math.abs(columns - desired) * 35 - (count % columns ? 10 : 0);
        return measurements[index] = {columns, scale, score, cardsFit, historyFits};
      }
      function largestFit(property) {
        if (!measure(scales.length - 1)[property]) return null;
        let low = 0, high = scales.length - 1;
        while (low < high) {
          const middle = Math.floor((low + high) / 2);
          if (measure(middle)[property]) high = middle;
          else low = middle + 1;
        }
        return measure(low);
      }
      const candidate = (compact && largestFit('historyFits')) || largestFit('cardsFit') || measure(scales.length - 1);
      if (!best || candidate.score > best.score) best = candidate;
      if (count === 9 && columns === 3) preferred = candidate;
    }
    if (preferred && preferred.cardsFit) best = preferred;
    grid.style.setProperty('--player-columns', best.columns);
    grid.style.setProperty('--player-scale', `${16 * best.scale}px`);
    if (!compact && best.cardsFit) grid.style.setProperty('--player-height', `${height}px`);
    restoreScroll();
  }
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitPlayers, 100);
  });
  function homeHTML() {
    const resume = game ? `<div class="resume-banner"><span class="avatar" aria-hidden="true">${G.winner(game) ? '🏆' : '↗'}</span><div><strong>${G.winner(game) ? 'Последняя партия' : 'Ваша партия ждёт'}</strong><p>${esc(modeName(game))} · ${game.players.length} ${plural(game.players.length,'игрок','игрока','игроков')} · ${game.turns.length} ${game.mode==='sectors'?plural(game.turns.length,'событие','события','событий'):plural(game.turns.length,'ход','хода','ходов')}</p></div><button id="resume" class="primary" data-action="resume">${G.winner(game) ? 'Посмотреть итог' : 'Продолжить игру'} →</button>${!G.finished(game)?'<button class="icon-button resume-delete" data-action="delete-game" aria-label="Удалить незавершённую партию" title="Удалить партию">×</button>':''}</div>` : '';
    const knockoutIcon = '<img class="knockout-mode-icon" src="./static/img/knockout-pins.png?v=2" alt="" aria-hidden="true">';
    const sectorIcon = '<img class="sector-mode-icon" src="./static/img/sector-stack.png?v=1" alt="" aria-hidden="true">';
    const x01Icon = '<img class="x01-mode-icon" src="./static/img/x01-logo.png?v=3" alt="" aria-hidden="true">';
    const modes = [
      {mode:'survival',total:'lives',title:'Выбивание',sub:`Последний игрок · ${draft.lives} жизней`,symbol:knockoutIcon},
      {mode:'sectors',total:501,title:'По секторам',sub:'Путь от 1 до яблочка',symbol:sectorIcon},
      {mode:'x01',total:draft.total,title:'X01',sub:`До ${draft.total} очков`,symbol:x01Icon}
    ];
    const available = savedPlayers.filter(p => !draft.players.some(player => player.profileId === p.id));
    const savedSection = savedPlayers.length ? `<div class="saved-players"><div class="saved-players-heading"><strong>Добавить из сохранённых</strong><button class="text-button" data-action="saved-players">Все игроки · ${savedPlayers.length}</button></div>${available.length ? `<div class="saved-player-list">${available.slice(0,4).map(p=>`<button class="saved-player" data-action="select-saved" data-player="${esc(p.id)}" aria-label="Добавить ${esc(p.name)}"><span aria-hidden="true">${esc(p.avatar)}</span><span>${esc(p.name)}</span><span aria-hidden="true">＋</span></button>`).join('')}</div>` : '<p>Все сохранённые игроки уже в игре.</p>'}</div>` : '';
    const modeDescription = 'Составьте команду, затем нажмите карточку режима, чтобы выбрать параметры и начать игру.';
    return `${resume}<div class="setup-grid"><section><div class="step-label"><span class="step-number">01</span> Во что играем?</div><div class="mode-grid">${modes.map((m,i) => `<button id="mode-${i}" class="mode-card" data-action="mode" data-value="${m.mode}" data-total="${m.total}" aria-label="Настроить и начать: ${m.title}" aria-pressed="false"><span class="mode-symbol">${m.symbol}</span><span><strong>${m.title}</strong><small>${m.sub}</small></span></button>`).join('')}</div><p class="mode-description">${modeDescription}</p></section><section><div class="step-label"><span class="step-number">02</span> Кто у мишени?</div><div class="party-panel"><div class="roster-heading">В игре · ${draft.players.length}</div><div class="roster">${draft.players.map((p,i)=>`<div class="roster-row"><button class="roster-player" data-action="edit-draft" data-player="${i}" aria-label="Изменить имя и аватар: ${esc(p.name)}"><span class="avatar" aria-hidden="true">${esc(p.avatar)}</span><span class="name">${esc(p.name)}</span><span class="pencil" aria-hidden="true">✎</span></button><button class="icon-button" data-action="remove-draft" data-player="${i}" aria-label="Убрать ${esc(p.name)} из игры" ${draft.players.length===1?'disabled':''}>×</button></div>`).join('')}</div>${savedSection}<button class="add-player" data-action="add-draft">＋ Новый игрок</button><p class="setup-note">Игроки и партия сохраняются в этом браузере. Нажмите карточку режима, чтобы настроить и начать.</p></div></section></div>`;
  }
  function gameHTML() {
    const rows = G.standings(game), win = G.winner(game);
    const winners = G.winners(game), draw = winners.length > 1;
    const winnerNames = winners.map(p=>p.name).join(', ');
    const complete = G.finished(game), finishingRound = !!win && !complete && game.finishingRound;
    const pendingFinish = G.pendingFinish(game);
    const finishPlaces = complete ? G.finishPositions(game) : {};
    const active = rows.find(p=>p.id===game.activeId);
    const best = game.mode==='x01' ? Math.min(...rows.map(p=>p.remaining)) : game.mode==='survival' ? Math.max(...rows.map(p=>p.pointsOut)) : Math.max(...rows.map(p=>p.progress));
    const leaders = rows.filter(p=>(game.mode==='x01'?p.remaining:game.mode==='survival'?p.pointsOut:p.progress)===best);
    const round = active ? (game.mode==='survival'?Math.floor(active.visits/(game.throwsPerTurn||1)):active.visits)+1 : 1;
    const gridClass = rows.length === 9 ? 'nine-players' : rows.length === 3 ? 'three-players' : '';
    const scoresByPlayer = new Map(game.players.map(player => [player.id, []]));
    if (game.mode === 'x01') {
      const remainingByPlayer = new Map(game.players.map(player => [player.id, game.total]));
      for (const turn of game.turns) {
        const remaining = remainingByPlayer.get(turn.playerId);
        const scores = scoresByPlayer.get(turn.playerId);
        if (remaining === undefined || !scores) continue;
        const bust = turn.kind === 'bust' || turn.score > remaining;
        scores.push(turn.kind === 'skip' ? null : bust ? 0 : turn.score);
        if (!bust) remainingByPlayer.set(turn.playerId, remaining - turn.score);
      }
    }
    const circleIcon = score => scoreIconsEnabled ? S.iconFor(score, scoreIconRanges) : '';
    const cardRows = complete ? rows.slice().sort((a,b)=>(finishPlaces[a.id]||Infinity)-(finishPlaces[b.id]||Infinity)) : rows;
    const cards = game.mode==='survival' ? survivalBoardHTML(rows) : cardRows.map(p => {
      const place = finishPlaces[p.id];
      const isActive = !complete && (!win || finishingRound) && p.id === game.activeId, leader = complete ? place === 1 : leaders.length === 1 && leaders[0].id === p.id && rows.length > 1;
      const remaining = game.mode === 'x01' || game.mode === 'survival' ? p.remaining : (G.SECTORS[p.progress] || '✓');
      const gap = game.mode === 'x01' ? p.remaining - best : game.mode === 'survival' ? 0 : best - p.progress;
      const statusLabel = complete && place ? `${place}-е место` : game.mode === 'survival' ? p.remaining === 0 ? 'Выбыл' : isActive ? 'Ваш ход' : 'В игре' : gap ? (game.mode === 'x01' ? '+' : '') + gap + ' отстал' : leader ? 'Лидер' : 'На равных';
      const scores = scoresByPlayer.get(p.id) || [];
      const recordedScores = scores.filter(score=>score!==null);
      const average = recordedScores.length ? (recordedScores.reduce((total, score) => total + score, 0) / recordedScores.length).toLocaleString('ru-RU', {maximumFractionDigits:1}) : '—';
      const chart = scores.length
        ? `<div class="player-score-chart" role="img" aria-label="Очки за круг: ${scores.map(score=>score===null?'пропуск':score).join(', ')}">${scores.map((score,index)=>score===null?`<span class="player-score-column" aria-hidden="true" title="Круг ${index+1}: пропуск">·</span>`:`<span class="player-score-column" aria-hidden="true" title="Круг ${index+1}: ${score}" style="--bar-height:${Math.min(60,Math.max(2,score/180*60))}%"><span class="player-score-bar"></span><span class="player-score-icon">${circleIcon(score)}</span></span>`).join('')}</div>`
        : '';
      const skipped = game.turns.filter(t=>t.playerId===p.id&&t.kind==='skip').length;
      const bottom = game.mode==='x01'
        ? `<div class="player-bottom"><span>Посл.: <strong>${p.last===null?'—':esc(p.last)}</strong></span><span>Макс.: <strong>${p.best===null?'—':p.best}</strong></span><span title="Среднее количество очков за круг">Сред: <strong>${average}</strong></span></div>`
        : game.mode==='survival'
          ? `<div class="player-bottom survival-stats"><span>Сектор <strong>${p.sector}</strong></span><span>Снято очков <strong>${p.pointsOut}</strong></span><span>Выбито игроков <strong>${p.eliminated}</strong></span></div>`
          : '';
      return `<article class="player-card ${isActive?'active':''} ${p.remaining===0&&game.mode==='survival'?'eliminated':''}" data-player-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${game.mode==='x01'?'осталось '+remaining:game.mode==='survival'?'осталось '+remaining+' жизней, сектор '+p.sector:'цель '+remaining}${isActive?', сейчас ходит':''}${skipped?', пропущено подходов: '+skipped:''}"><div class="player-top"><span class="avatar" aria-hidden="true">${p.avatar}</span><div class="player-title"><h2 class="${leader?'leader-name':''}"><button class="player-name-menu" data-action="player-menu" data-player="${p.id}" aria-label="Настройки игрока ${esc(p.name)}" aria-haspopup="dialog">${esc(p.name)} ${leader?'<span aria-label="лидер">♛</span>':''}</button></h2></div></div><div class="turn-label ${gap?'has-gap':''}">${statusLabel}${skipped?' · Пропущено: '+skipped:''}</div>${game.mode==='survival'?'<div class="turn-label survival-life-label">Жизней осталось</div>':''}<div class="remaining">${remaining}</div>${game.mode==='x01'?chart:''}${game.mode==='sectors'?`<div class="progress-bar" aria-label="Пройдено ${p.progress} из 22"><span style="width:${p.progress/22*100}%"></span></div>`:''}${bottom}</article>`;
    }).join('');
    const controller = game.mode === 'survival' && win
      ? `<aside class="controller"><div class="eyebrow">ПОСЛЕДНИЙ В ИГРЕ</div><h2>Партия завершена.</h2><p class="mode-description">Побеждает игрок, сохранивший последнюю жизнь.</p>${survivalRecentHTML()}</aside>`
      : win && !finishingRound
      ? '<aside class="controller"><div class="eyebrow">ПОБЕДИТЕЛЬ ОПРЕДЕЛЁН</div><h2>Отличная партия.</h2><p class="mode-description">Остальные игроки могут продолжить до финиша.</p><button class="submit-score" data-action="home">Выбрать игру →</button></aside>'
      : game.mode === 'x01' ? controllerHTML(active) : game.mode === 'survival' ? survivalControllerHTML(active, rows) : sectorControllerHTML(active);
    const hasSkips=game.turns.some(t=>t.kind==='skip');
    const winBanner = !win ? '' : `<div class="win-banner"><div><h2>${draw?`🤝 Ничья: ${esc(winnerNames)}`:`🏆 ${esc(win.name)} — победа!`}</h2><p>${game.mode==='survival'?'Последний игрок с жизнями побеждает.':complete?'Все игроки завершили партию. Места определены по кругам.':finishingRound?`Доигрываем до конца: ходит ${esc(active.name)}.`:'Остальные игроки могут продолжить до финиша.'}${hasSkips?' Результат предварительный: заполните пропуски в истории.':''}</p></div><div class="win-controls">${complete?`<button id="match-card-open" class="primary" data-action="match-card">Карточка матча ↗</button><button id="rematch" data-action="rematch">Ещё партию</button><button data-action="undo">Отменить ход</button>`:finishingRound?'':`<button class="primary" data-action="continue-round">Доиграть до конца · ${pendingFinish.length}</button>`}</div></div>`;
    return `<div class="tv-game-toolbar"><h1>${esc(modeName(game))}</h1><div class="tv-game-tools"><button data-action="home" aria-label="Назад"><span aria-hidden="true">←</span><span class="tv-game-tool-label"> Назад</span></button><button data-action="restart" aria-label="Заново" title="Начать заново"><span aria-hidden="true">⟳</span><span class="tv-game-tool-label"> Заново</span></button><button data-action="shuffle-players" aria-label="Перемешать игроков" ${game.turns.length||win||rows.length<2?'disabled':''} title="${game.turns.length||win?'Перемешивание доступно только до первого хода':'Перемешать игроков'}"><svg class="toolbar-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4 9 9"/></svg><span class="tv-game-tool-label"> Перемешать</span></button>${game.mode==='survival'&&!game.turns.length?'<button data-action="assign-survival-sectors" aria-label="Назначить сектора игрокам" title="Назначить сектора"><span aria-hidden="true">◎</span><span class="tv-game-tool-label"> Сектора</span></button>':''}<button class="primary" data-action="add-match-player" aria-label="Добавить игрока"><span aria-hidden="true">＋</span><span class="tv-game-tool-label"> Игрок</span></button></div></div><div class="match-top"><div><div class="eyebrow"><span class="live-dot"></span> ${complete?'ПАРТИЯ ЗАВЕРШЕНА':'ИГРА ИДЁТ'}</div><div class="match-meta"><h1>${esc(modeName(game))}</h1><span class="pill">${complete?'Финиш':'Круг '+round}</span></div></div><div class="match-tools"><button class="quiet-button" data-action="home">← <span class="new-game-label">Новая игра</span><span class="mobile-menu-label">Меню</span></button><button class="icon-button" data-action="match-menu" aria-label="Меню партии">⋯</button></div></div>${winBanner}<div class="game-layout ${rows.length>4?'many-players-layout':''}"><div class="scoreboard"><div class="players-grid ${rows.length>4?'many-players':''} ${gridClass}">${cards}</div></div><div class="game-sidebar">${controller}</div><section class="history ${rows.length>4?'many-players-history':''}"><div class="section-head"><h2>История партии</h2><span>Нажмите на ход, чтобы исправить</span></div>${historyHTML()}</section></div>`;
  }
  function plural(n,a,b,c) { return n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c; }
  function keypadHTML(inDialog, mode) { const utilityKey=inDialog?'clear':mode==='survival'?'multiply':'plus';return `<div class="keypad" aria-label="Цифровая панель">${['1','2','3','4','5','6','7','8','9',utilityKey,'0','delete'].map(v=>`<button ${v==='5'?'id="'+(inDialog?'dialog-five':'key-five')+'"':''} data-action="${v==='multiply'?'multiply':'digit'}" data-value="${v}" ${['clear','delete','multiply'].includes(v)?'class="small-key"':''} aria-label="${v==='clear'?'Очистить ввод':v==='plus'?'Добавить знак плюс':v==='multiply'?'Умножить: ×'+(hitMultiplier===3?1:hitMultiplier+1):v==='delete'?'Удалить последнюю цифру':v}">${v==='clear'?'Сброс':v==='plus'?'+':v==='multiply'?'× Умножить':v==='delete'?'⌫':v}</button>`).join('')}</div>`; }
  function controllerHTML(active) {
    return `<aside class="controller"><div class="score-controls"><div id="checkout-helper" class="checkout-helper" aria-live="polite">${checkoutHelperContents(active)}</div><div class="controller-heading"><strong>Ход: ${esc(active.name)}</strong><span>3 дротика</span></div><label class="score-display"><span>Очки<br>за ход</span><input id="score-input" type="text" inputmode="none" pattern="[0-9+]*" maxlength="11" autocomplete="off" aria-label="Очки за ход, например 12+8+24" placeholder="—" value="${buffer}" readonly></label>${keypadHTML()}<button id="submit-score" class="primary submit-score" data-action="submit">Записать ход →</button><div class="visit-actions"><button class="undo-button skip-key" data-action="skip" aria-label="Пропустить ход">. <span>Пропуск</span></button><button class="undo-button" data-action="undo" ${!game.turns.length?'disabled':''}>Отменить ход</button></div></div><div class="controller-foot">Цифры на клавиатуре тоже работают · Enter ↵</div></aside>`;
  }
  function survivalControllerHTML(active, standings) {
    let thrown = 0;
    for (let i=game.turns.length-1;i>=0&&game.turns[i].playerId===active.id;i--) if (game.turns[i].kind!=='skip') thrown++;
    const limit=game.throwsPerTurn||1;
    return `<aside class="controller survival-controller"><div class="score-controls"><div class="controller-heading"><strong>Ход: ${esc(active.name)}</strong><span>Бросок ${Math.min(thrown+1,limit)} из ${limit} · снято: ${active.pointsOut}</span></div><p class="sector-target">Ваш сектор <strong>${active.sector}</strong> · жизней <strong>${active.remaining}</strong></p><label class="score-display"><span>Сектор<br>попадания</span><input id="score-input" type="text" inputmode="none" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="Сектор попадания от 1 до 20, 25 или 50" placeholder="—" value="${buffer}" readonly><span class="hit-multiplier">×${hitMultiplier}</span></label>${keypadHTML(false,'survival')}<button id="submit-score" class="primary submit-score" data-action="submit">Записать попадание →</button><div class="visit-actions"><button class="undo-button skip-key" data-action="skip" aria-label="Передать ход">. <span>Переход</span></button><button class="undo-button" data-action="undo" ${!game.turns.length?'disabled':''}>Отменить ход</button></div></div>${survivalRecentHTML()}</aside>`;
  }
  function survivalBoardHTML(rows) {
    const active=rows.find(player=>player.id===game.activeId);
    const playerSectors=rows.filter(player=>player.remaining>0).map(player=>player.sector);
    const opponents=rows.filter(player=>player.id!==game.activeId);
    const left=[20,5,12,9,14,11,8,16,7,19],right=[1,18,4,13,6,10,15,2,17,3];
    const maxSide=Math.max(left.filter(sector=>rows.some(p=>p.sector===sector)).length,right.filter(sector=>rows.some(p=>p.sector===sector)).length);
    const size=Math.min(.27,1/Math.max(1,maxSide));
    const scale=maxSide<=2?1.6:maxSide<=4?1.35:maxSide<=6?1.15:1;
    const side=sectors=>{
      const players=sectors.map((sector,index)=>({player:rows.find(p=>p.sector===sector),index})).filter(item=>item.player);
      const centers=players.map(({index})=>Math.max(size/2,Math.min(1-size/2,(index+.5)/10)));
      for(let i=1;i<centers.length;i++)centers[i]=Math.max(centers[i],centers[i-1]+size);
      if(centers.length&&centers[centers.length-1]>1-size/2){
        centers[centers.length-1]=1-size/2;
        for(let i=centers.length-2;i>=0;i--)centers[i]=Math.min(centers[i],centers[i+1]-size);
      }
      return `<div class="survival-board-side">${players.map(({player:p},index)=>`<button class="survival-player ${p.id===game.activeId&&!G.finished(game)?'active':''} ${p.remaining===0?'eliminated':''}" style="--player-top:${(centers[index]-size/2)*100}%;--player-height:${size*100}%" data-action="player-menu" data-player="${esc(p.id)}" data-player-id="${esc(p.id)}" aria-label="${esc(p.name)}, сектор ${p.sector}, жизней ${p.remaining}, выбито игроков ${p.eliminated}, снято жизней ${p.pointsOut}. Настройки игрока"><span class="survival-sector">${p.sector}</span><span class="survival-avatar" aria-hidden="true">${esc(p.avatar)}</span><span class="survival-player-info"><strong title="${esc(p.name)}">${esc(p.name)}</strong><small>Выбил ${p.eliminated} · снял ${p.pointsOut}</small></span><span class="survival-lives" title="Осталось жизней"><span aria-hidden="true">♥ </span>${p.remaining}</span></button>`).join('')}</div>`;
    };
    return `<section class="survival-board ${maxSide<=4?'expanded':''}" style="--survival-name-size:clamp(12px,${1.15*scale}vw,${16*scale}px);--survival-lives-size:clamp(18px,${2.05*scale}vw,${29*scale}px);--survival-avatar-size:clamp(15px,${1.5*scale}vw,${22*scale}px)" aria-label="Игроки и их сектора">${side(left)}<div class="survival-board-dartboard">${dartboardSVG(active?.sector,playerSectors,opponents)}</div>${side(right)}</section>`;
  }
  function survivalRecentHTML() {
    const start=Math.max(0,game.turns.length-5);
    const items=game.turns.slice(start).map((turn,offset)=>{
      const index=start+offset,player=game.players.find(p=>p.id===turn.playerId);
      if(turn.kind==='skip')return `<li><strong>${esc(player.name)}</strong><span>Переход</span></li>`;
      const before=G.standings({...game,turns:game.turns.slice(0,index)}).find(p=>p.id===turn.playerId);
      const after=G.standings({...game,turns:game.turns.slice(0,index+1)}).find(p=>p.id===turn.playerId);
      const damage=after.pointsOut-before.pointsOut,life=after.remaining-before.remaining;
      const effect=[`снято ${damage}`,life?`жизни ${life>0?'+':'−'}${Math.abs(life)}`:''].filter(Boolean).join(' · ');
      return `<li><strong>${esc(player.name)}</strong><span>${turn.score} ×${turn.multiplier||1} · ${effect}</span></li>`;
    }).reverse();
    return `<section class="survival-recent" aria-label="Последние броски"><strong>Последние броски</strong>${items.length?`<ol>${items.join('')}</ol>`:'<p>Пока нет бросков</p>'}</section>`;
  }
  function checkoutTargetText(target) {
    if (target.type === 'triple') return `Т${target.sector}`;
    if (target.type === 'double') return `Д${target.sector}`;
    return target.type === 'single' ? String(target.sector) : target.label;
  }
  function checkoutHelperContents(active) {
    const current = G.standings(game).find(player => player.id === active.id);
    const throws = buffer.split('+').filter(Boolean).map(Number);
    const remaining = current.remaining - throws.reduce((total, score) => total + score, 0);
    const darts = Math.max(0, 3 - throws.length);
    const route = remaining > 0 && darts ? G.checkoutRoute(remaining, darts, checkoutMode) : null;
    const shownRemaining = remaining < 0 ? current.remaining : remaining;
    const message = remaining === 0 ? 'Счёт закрыт'
      : remaining < 0 ? 'Перебор · остаток без изменений'
      : !darts ? 'Передайте ход'
      : route ? route.map(checkoutTargetText).join(' → ')
      : `Нет маршрута за ${darts} ${plural(darts,'дротик','дротика','дротиков')}`;
    const board = checkoutBoardSVG(route);
    const routeText = route ? route.map((target,index)=>`<span style="color:${checkoutColors[index%checkoutColors.length]}">${checkoutTargetText(target)}</span>`).join(' → ') : message;
    return `<div class="checkout-board">${board}</div><div class="checkout-copy"><span class="checkout-turn">Ход · ${esc(active.name)}</span><span class="checkout-remaining">Остаток · ${Math.max(shownRemaining,0)}</span><strong>${routeText}</strong><small>${checkoutMode==='double'?'Финиш удвоением':'Финиш любым попаданием'}</small></div>`;
  }
  function updateCheckoutHelper() {
    const helper = $('checkout-helper'), active = game && game.players.find(player => player.id === game.activeId);
    if (helper && active) helper.innerHTML = checkoutHelperContents(active);
  }
  function checkoutBoardSVG(route) {
    const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
    const point=(r,a)=>[150+r*Math.cos(a*Math.PI/180),150+r*Math.sin(a*Math.PI/180)];
    const ring=(inner,outer,a,b)=>{const A=point(outer,a),B=point(outer,b),C=point(inner,b),D=point(inner,a);return `M${A} A${outer},${outer} 0 0 1 ${B} L${C} A${inner},${inner} 0 0 0 ${D} Z`;};
    const hits=(type,sector)=>route?route.map((target,index)=>({target,index})).filter(({target})=>
      target.type===type&&(type==='bull'||type==='outer-bull'||target.sector===sector)): [];
    const getColor=(type,sector)=>{const hit=hits(type,sector)[0];return hit?checkoutColors[hit.index%checkoutColors.length]:null;};
    const labels=route?route.map(checkoutTargetText).join(', '):'маршрут недоступен за оставшиеся дротики';
    const segments=order.map((n,i)=>{
      const a=-99+i*18,b=a+18,pos=point(145,a+9),alternate=i%2;
      const outer=getColor('single',n),inner=getColor('single',n),triple=getColor('triple',n),double=getColor('double',n);
      return `<path d="${ring(119,136,a,b)}" fill="${outer|| (alternate?'#343a40':'#495057')}" stroke="#212529" stroke-width="1"/><path d="${ring(108,119,a,b)}" fill="${double|| (alternate?'#495057':'#343a40')}" stroke="#212529" stroke-width="1"/><path d="${ring(75,108,a,b)}" fill="${inner|| (alternate?'#343a40':'#495057')}" stroke="#212529" stroke-width="1"/><path d="${ring(66,75,a,b)}" fill="${triple|| (alternate?'#495057':'#343a40')}" stroke="#212529" stroke-width="1"/><path d="${ring(16,66,a,b)}" fill="${inner|| (alternate?'#343a40':'#495057')}" stroke="#212529" stroke-width="1"/><text x="${pos[0]}" y="${pos[1]+4}" text-anchor="middle" fill="${outer||double||triple?'#fff':'#adb5bd'}" font-size="12" font-weight="700">${n}</text>`;
    }).join('');
    const bull25=getColor('outer-bull',25),bull50=getColor('bull',50);
    return `<svg viewBox="0 0 300 300" role="img" aria-label="Мишень. Маршрут: ${esc(labels)}"><circle cx="150" cy="150" r="137" fill="#212529" stroke="#495057"/>${segments}<circle cx="150" cy="150" r="16" fill="${bull25||'#495057'}" stroke="#212529"/><circle cx="150" cy="150" r="7" fill="${bull50||'#343a40'}" stroke="#212529"/></svg>`;
  }
  function sectorControllerHTML(active) {
    return `<aside class="controller sector-controller"><div class="controller-heading"><strong>Ход: ${esc(active.name)}</strong><span>По секторам</span></div><div class="dartboard">${dartboardSVG(G.SECTORS[active.progress])}</div><div class="sector-side"><p class="sector-target">Ваша цель <strong>${G.SECTORS[active.progress]===50?'Яблочко · 50':G.SECTORS[active.progress]===25?'Внешний центр · 25':'Сектор '+G.SECTORS[active.progress]}</strong></p><div class="sector-buttons"><button id="sector-hit" class="primary" data-action="hit">✓ Попал! Следующий сектор</button><button data-action="sector-miss">Передать ход →</button><button class="skip-key" data-action="skip" aria-label="Пропустить ход">. <span>Пропуск</span></button></div><button class="undo-button" data-action="undo" ${!game.turns.length?'disabled':''}>↶ Отменить ход</button></div></aside>`;
  }
  function dartboardSVG(target,playerSectors,opponents) {
    const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
    const point=(r,a)=>[150+r*Math.cos(a*Math.PI/180),150+r*Math.sin(a*Math.PI/180)];
    const ring=(inner,outer,a,b)=>{const A=point(outer,a),B=point(outer,b),C=point(inner,b),D=point(inner,a);return `M${A} A${outer},${outer} 0 0 1 ${B} L${C} A${inner},${inner} 0 0 0 ${D} Z`;};
    const survivalBoard=Array.isArray(playerSectors);
    const segments=order.map((n,i)=>{
      const a=-99+i*18,b=a+18,selected=n===target,playerSector=survivalBoard&&playerSectors.includes(n),desaturated=survivalBoard&&!playerSector,pos=point(134,a+9);
      const fill=selected?'#ffc107':playerSector?'#f8f9fa':desaturated?(i%2?'#495057':'#343a40'):i%2?'#e9ecef':'#343a40';
      const bandFill=selected?'#ffc107':desaturated?(i%2?'#6c757d':'#495057'):i%2?'#dc3545':'#198754';
      const labelFill=selected?'#ffc107':desaturated?'#868e96':'#f8f9fa';
      const opponent=opponents?.find(player=>player.sector===n);
      const lifePos=point(92,a+9),rotation=(a+99)%360,angle=rotation>90&&rotation<=270?rotation-180:rotation;
      const lives=opponent?`<text class="survival-board-lives" x="${lifePos[0]}" y="${lifePos[1]}" transform="rotate(${angle} ${lifePos[0]} ${lifePos[1]})" text-anchor="middle" dominant-baseline="central" fill="${opponent.remaining>0?'#212529':'#f8f9fa'}" font-size="12" font-weight="800" ${String(opponent.remaining).length>3?'textLength="22" lengthAdjust="spacingAndGlyphs"':''}>${opponent.remaining}</text>`:'';
      return `<path d="${ring(16,119,a,b)}" fill="${fill}" stroke="#212529" stroke-width="1.2"/><path d="${ring(109,119,a,b)}" fill="${bandFill}"/><path d="${ring(66,75,a,b)}" fill="${bandFill}"/><text x="${pos[0]}" y="${pos[1]+5}" text-anchor="middle" fill="${labelFill}" font-size="${selected?'19':'13'}">${n}</text>${lives}`;
    }).join('');
    const label=survivalBoard?`Мишень, ваш сектор ${target}, сектора игроков в игре ${playerSectors.join(', ')}${opponents?.length?'. Жизни соперников: '+opponents.map(player=>`сектор ${player.sector} — ${player.remaining}`).join(', '):''}`:`Мишень, подсвечена цель ${target}`;
    const outerBull=target===25?'#ffc107':survivalBoard?'#495057':'#198754';
    const innerBull=target===50?'#ffc107':survivalBoard?'#6c757d':'#dc3545';
    return `<svg viewBox="0 0 300 300" role="img" aria-label="${esc(label)}"><circle cx="150" cy="150" r="148" fill="#212529" stroke="#495057"/>${segments}<circle cx="150" cy="150" r="16" fill="${outerBull}" stroke="#212529"/><circle cx="150" cy="150" r="7" fill="${innerBull}" stroke="#212529"/></svg>`;
  }
  function historyData() {
    const players = game.players.map(p=>({id:p.id,name:p.name}));
    if (game.mode === 'survival') return {mode:'survival',players,rows:game.turns.map((t,index)=>({
      index,player:players.find(p=>p.id===t.playerId).name,kind:t.kind,score:t.score,multiplier:t.multiplier||1,
      label:t.kind==='skip'?'Переход':t.score===25?'25 · −1 всем':t.score===50?'50 · −2 всем':`${t.score} ×${t.multiplier||1}`
    })).reverse()};
    if (game.mode === 'sectors') return {mode:'sectors',players,rows:game.turns.map((t,index)=>({
      index,player:players.find(p=>p.id===t.playerId).name,kind:t.kind,score:t.score,
      label:t.kind==='skip'?'Пропуск':t.kind==='visit'?`Добросано: ${t.score}`:t.kind==='hit'?'✓ Попал':'Ход передан'
    })).reverse()};
    const visits={},remaining={};players.forEach(p=>{visits[p.id]=[];remaining[p.id]=game.total;});
    game.turns.forEach((t,index)=>{
      const bust=t.kind==='bust'||t.score>remaining[t.playerId];
      if (!bust && t.kind!=='skip') remaining[t.playerId]-=t.score;
      visits[t.playerId].push({index,kind:t.kind,score:t.score,label:t.kind==='skip'?'Пропуск':bust?'Перебор':String(t.score),bust});
    });
    const count=Math.max(0,...players.map(p=>visits[p.id].length)),rows=[];
    for(let r=count-1;r>=0;r--) rows.push({round:r+1,cells:players.map(p=>visits[p.id][r]||null)});
    return {mode:'x01',players,rows};
  }
  function historyHTML() {
    const history=historyData(),count=history.rows.length;
    if (!count) return '<div class="empty-history">Здесь появятся ваши ходы.<br>Первый бросок — за вами.</div>';
    const limit=game.mode==='x01'?5:6,rows=historyExpanded?history.rows:history.rows.slice(0,limit);
    let html;
    if (game.mode!=='x01') {
      html=`<div class="history-scroll"><table><thead><tr><th>№</th><th>Игрок</th><th>Событие</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${t.index+1}</td><td>${esc(t.player)}</td><td><button data-action="edit-turn" data-index="${t.index}" aria-label="Исправить событие ${t.index+1}">${esc(t.label)}</button></td></tr>`).join('')}</tbody></table></div>`;
    } else {
      html=`<div class="history-scroll"><table style="min-width:${Math.max(300,history.players.length*115+65)}px"><thead><tr><th>Круг</th>${history.players.map(p=>`<th scope="col" title="${esc(p.name)}">${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><td>${row.round}</td>${row.cells.map((t,i)=>t?`<td><button data-action="edit-turn" data-index="${t.index}" class="${t.bust?'bust':''}" aria-label="Исправить: ${esc(history.players[i].name)}, круг ${row.round}, ${esc(t.label)}">${esc(t.label)}</button></td>`:'<td>—</td>').join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return html+(count>limit?`<button class="history-more" data-action="history">${historyExpanded?'Свернуть историю':(game.mode!=='x01'?'Все события · ':'Все круги · ')+count}</button>`:'');
  }
  function openModal(title,html,type,data) {
    if(modalType==='card')releaseCard();
    document.querySelector('.dialog').classList.toggle('match-card-dialog',type==='card');
    document.querySelector('.dialog').classList.toggle('name-dialog',type==='name');
    document.querySelector('.dialog').classList.toggle('help-dialog',type==='help');
    document.querySelector('.dialog').classList.toggle('settings-dialog',type==='settings');
    document.querySelector('.dialog').classList.toggle('score-icons-dialog',type==='score-icons');
    document.querySelector('.dialog').classList.toggle('score-icon-picker-dialog',type==='score-icon-picker');
    document.querySelector('.dialog').classList.toggle('version-dialog',type==='version-confirm'||type==='release-welcome');
    document.querySelector('.dialog').classList.toggle('release-welcome-dialog',type==='release-welcome');
    document.querySelector('.dialog').classList.toggle('mode-setup-dialog',type==='mode-setup');
    document.querySelector('.dialog').classList.toggle('survival-sectors-dialog',type==='survival-sectors');
    $('modal').classList.toggle('release-welcome-backdrop',type==='release-welcome');
    $('modal').classList.toggle('mode-setup-backdrop',type==='mode-setup');
    $('modal').classList.toggle('survival-sectors-backdrop',type==='survival-sectors');
    if($('modal').hidden)returnFocus=token(document.activeElement);
    modalType=type||'';modalData=data||{};
    $('dialog-title').textContent=title;$('dialog-content').innerHTML=html;$('modal').hidden=false;
    $('main').setAttribute('aria-hidden','true');
    document.querySelectorAll('body > header,body > main,body > footer').forEach(el=>el.inert=true);
    document.body.style.overflow='hidden';
    const first=controls($('dialog-content'))[0];if(first)first.focus();else focusTo('close|||');
    scheduleRemote();
  }
  let releaseWelcomePage = 0;
  function renderReleaseWelcomePage(page) {
    releaseWelcomePage=page;
    const pages=[
      {title:'Телефон — пульт, телевизор — табло',text:'Откройте игру на телевизоре, нажмите кнопку «Подключить телефон» и отсканируйте QR-код. Вводите результаты с телефона, а счёт и игроки останутся на большом экране.'},
      {title:'Новый режим — «Выбивание»',text:'Игрокам случайно назначаются сектора. По очереди бросайте до трёх дротиков (число можно изменить): попадание по своему сектору отнимает жизни. Последний оставшийся игрок побеждает.'}
    ];
    const current=pages[page];
    $('dialog-title').textContent=current.title;
    $('dialog-content').innerHTML=`<div class="release-welcome-page"><p>${current.text}</p><div class="welcome-page-count">${page+1} / ${pages.length}</div><div class="dialog-actions">${page?'<button data-action="welcome-previous">Назад</button>':''}<button class="primary" data-action="${page?'close':'welcome-next'}">${page?'Готово':'Далее'}</button></div></div>`;
  }
  function showReleaseWelcome() {
    openModal('Телефон — пульт, телевизор — табло','<div class="release-welcome-page"></div>','release-welcome');
    renderReleaseWelcomePage(0);
  }
  function closeModal() {
    if(modalType==='release-welcome' && !storage.setItem(welcomeKey,'seen')) welcomeStorageError=true;
    if(modalType==='card')releaseCard();
    document.querySelector('.dialog').classList.remove('match-card-dialog','name-dialog','native-name-input','help-dialog','settings-dialog','score-icons-dialog','score-icon-picker-dialog','version-dialog','release-welcome-dialog','mode-setup-dialog','survival-sectors-dialog');
    $('modal').classList.remove('release-welcome-backdrop','mode-setup-backdrop','survival-sectors-backdrop');
    $('modal').hidden=true;modalType='';modalData={};$('main').removeAttribute('aria-hidden');
    document.querySelectorAll('[inert]').forEach(el=>el.inert=false);document.body.style.overflow='';focusTo(returnFocus);
    if(welcomeStorageError){toast('Не удалось сохранить настройки в памяти браузера.');welcomeStorageError=false;}
    scheduleRemote();
  }
  function confirmAction(title,text,action) { openModal(title,`<p>${esc(text)}</p><div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="${action}">Да, продолжить</button></div>`,'confirm'); }
  function nameDialog(index,source,pendingPlayer) {
    const p=pendingPlayer||(source==='draft'?draft.players[index]:source==='saved'?savedPlayers.find(p=>p.id===index):game.players.find(p=>p.id===index));
    const nativeKeyboard=matchMedia('(max-width: 900px) and (pointer: coarse)').matches;
    openModal('Имя и аватар',`<label class="field-label" for="player-name">Как вас записать?</label><input id="player-name" maxlength="24" ${nativeKeyboard?'inputmode="text"':'inputmode="none" readonly'} value="${esc(p.name)}"><div class="avatar-picker" aria-label="Выберите аватар">${G.AVATARS.map(a=>`<button data-action="avatar" data-value="${a}" class="${a===p.avatar?'selected':''}" aria-label="Аватар ${a}" aria-pressed="${a===p.avatar}">${a}</button>`).join('')}</div><div id="letter-board">${lettersHTML('ru',!p.name.length)}</div><div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="save-name">Сохранить</button></div>`,'name',{index,source,player:pendingPlayer,avatar:p.avatar,lang:'ru'});
    document.querySelector('.dialog').classList.toggle('native-name-input',nativeKeyboard);
  }
  function lettersHTML(lang,uppercase=true) { return `<div class="name-keyboard" lang="${lang}" aria-label="Буквы имени">${(lang==='ru'?'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ':'ABCDEFGHIJKLMNOPQRSTUVWXYZ').split('').map(c=>{const letter=uppercase?c:c.toLowerCase();return `<button data-action="letter" data-value="${letter}">${letter}</button>`;}).join('')}<button class="wide" data-action="letter" data-value="space">Пробел</button><button class="wide" data-action="letter" data-value="delete">⌫</button><button class="wide" data-action="letter" data-value="clear">Очистить</button><button class="wide" data-action="alphabet" aria-label="${lang==='ru'?'Переключить на английскую раскладку':'Переключить на русскую раскладку'}">🌐</button></div>`; }
  function setNameKeyboardCase(uppercase) {
    document.querySelectorAll('#letter-board .name-keyboard button[data-action="letter"]:not(.wide)').forEach(button=>{
      const letter=button.textContent.toUpperCase(),value=uppercase?letter:letter.toLowerCase();
      button.textContent=value;button.dataset.value=value;
    });
  }
  function numberDialog(title,value,type,data) {
    const label=['custom','custom-lives','x01-start-total'].includes(type)?'Значение от 1 до 9999':type==='survival-throws'?'От 1 до 3 бросков за ход':type==='sector-visit'?'Сколько дополнительных целей закрыто за пропущенный подход?':type==='survival-edit'?'Сектор попадания от 1 до 20, 25 или 50':'Очки за ход: от 0 до 180';
    const shortInput=['survival-throws','sector-visit','survival-edit'].includes(type);
    openModal(title,`<label class="field-label" for="dialog-number">${label}</label><label class="score-display"><input id="dialog-number" aria-label="${type==='survival-throws'?'Бросков за ход':type==='survival-edit'?'Исправленный сектор':type==='x01-start-total'?'Стартовый счёт':'Стартовое значение'}" inputmode="none" maxlength="${['custom','custom-lives','x01-start-total'].includes(type)?4:shortInput?2:3}" value="${value}" readonly></label>${keypadHTML(true)}<div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="save-number">Сохранить</button></div>${type==='edit'?'<button class="undo-button" data-action="edit-bust">Отметить как перебор</button>':''}`,type,data);
  }
  function survivalSectorSetupHTML() {
    const rows=game.players.map(player=>`<label class="survival-sector-row"><span><span class="avatar" aria-hidden="true">${esc(player.avatar)}</span><strong>${esc(player.name)}</strong></span><input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" data-survival-sector="${esc(player.id)}" value="${player.sector}" aria-label="Сектор игрока ${esc(player.name)}"></label>`).join('');
    return `<p>Назначьте каждому игроку уникальный сектор от 1 до 20.</p><div class="survival-sector-list">${rows}</div><p id="survival-sector-error" class="survival-sector-error" aria-live="polite"></p><div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="save-survival-sectors">Сохранить</button></div>`;
  }
  function updateSurvivalSectorValidation() {
    const fields=Array.from(document.querySelectorAll('[data-survival-sector]'));
    const values=fields.map(field=>/^\d{1,2}$/.test(field.value)&&Number(field.value)>=1&&Number(field.value)<=20?Number(field.value):null);
    const counts=new Map();
    values.forEach(value=>{if(value!==null)counts.set(value,(counts.get(value)||0)+1);});
    let duplicate=false,invalid=false;
    fields.forEach((field,index)=>{
      const value=values[index],isDuplicate=value!==null&&counts.get(value)>1,isInvalid=value===null||isDuplicate;
      field.classList.toggle('invalid-sector',isInvalid);
      field.setAttribute('aria-invalid',String(isInvalid));
      duplicate ||= isDuplicate;
      invalid ||= isInvalid;
    });
    const message=document.getElementById('survival-sector-error');
    if(message)message.textContent=duplicate?'Одинаковые сектора нельзя.':invalid?'Введите сектор от 1 до 20.':'';
    const save=document.querySelector('[data-action="save-survival-sectors"]');
    if(save)save.disabled=invalid;
    return !invalid;
  }
  function modeSetupHTML(mode) {
    const options=mode==='x01'
      ? `<section class="mode-setup-option"><strong>Стартовый счёт</strong><div class="mode-setup-choices">${[301,501].map(total=>`<button data-action="mode-total" data-value="${total}" class="${draft.total===total?'selected':''}" aria-pressed="${draft.total===total}">${total}</button>`).join('')}<button data-action="mode-custom-total" class="${![301,501].includes(draft.total)?'selected':''}" aria-pressed="${![301,501].includes(draft.total)}">${![301,501].includes(draft.total)?`Свой · ${draft.total}`:'Свой счёт'}</button></div></section>`
      : mode==='survival'
      ? `<section class="mode-setup-option"><strong>Жизни на игрока</strong><button data-action="mode-lives">Изменить · ${draft.lives}</button></section><section class="mode-setup-option"><strong>Бросков за ход</strong><div class="mode-setup-choices">${[1,2,3].map(throws=>`<button data-action="mode-throws" data-value="${throws}" class="${survivalThrowsPerTurn===throws?'selected':''}" aria-pressed="${survivalThrowsPerTurn===throws}">${throws}</button>`).join('')}</div></section><section class="mode-setup-option survival-rule-options"><strong>Дополнительные правила</strong>${[['eliminationLife','+1 жизнь за выбитого игрока'],['ownSectorLife','Свой сектор: +1, +2 или +3 жизни']].map(([rule,label])=>`<button data-action="mode-rule" data-value="${rule}" class="${survivalRules[rule]?'selected':''}" aria-pressed="${survivalRules[rule]}">${survivalRules[rule]?'✓':'○'} ${label}</button>`).join('')}</section>`
      : '';
    const note=mode==='sectors'?'Дополнительных параметров нет.':'Настройки запомнятся для следующих партий.';
    return `<div class="mode-setup-options">${options}</div><p class="mode-setup-note">${note}</p><div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="mode-start">Начать игру</button></div>`;
  }
  function openModeSetup(mode) {
    if(!['x01','sectors','survival'].includes(mode))return;
    const title=mode==='x01'?'X01':mode==='survival'?'Выбивание':'По секторам';
    openModal(title,modeSetupHTML(mode),'mode-setup',{mode});
  }
  function settingsHTML() {
    if (settingsPage === 'ranges') {
      return `<article class="settings-page" aria-labelledby="settings-title">
        <div class="settings-page-heading"><div><div class="eyebrow">НАСТРОЙКИ</div><h1 id="settings-title">Значки диаграммы</h1></div><button class="quiet-button" data-action="score-icons-back">← Настройки</button></div>
        <div class="settings-page-content">${scoreIconRangesHTML(settingsDraftRanges)}</div>
      </article>`;
    }
    if (settingsPage === 'picker') {
      const range = settingsDraftRanges[settingsPickerIndex];
      if (!range) throw new Error('Не выбран диапазон значков.');
      return `<article class="settings-page" aria-labelledby="settings-title">
        <div class="settings-page-heading"><div><div class="eyebrow">ЗНАЧКИ ДИАГРАММЫ</div><h1 id="settings-title">Выберите эмодзи</h1></div><button class="quiet-button" data-action="score-icons-picker-back">← К диапазонам</button></div>
        <div class="settings-page-content">${scoreIconPickerHTML(settingsDraftRanges,settingsPickerIndex)}</div>
      </article>`;
    }
    return `<article class="settings-page" aria-labelledby="settings-title">
      <div class="settings-page-heading"><div><div class="eyebrow">НАСТРОЙКИ</div><h1 id="settings-title">Ваше табло</h1></div><button class="quiet-button" data-action="settings-back">← Назад</button></div>
      <div class="settings-page-content">
        <div class="settings-group"><span class="field-label">Цветовая схема</span><div class="settings-choices">${[['dark','Тёмная'],['light','Светлая'],['auto','Системная']].map(([v,t])=>`<button data-action="theme" data-value="${v}" class="${theme===v?'selected':''}" aria-pressed="${theme===v}">${t}</button>`).join('')}</div></div>
        <div class="settings-group"><span class="field-label">Маршрут закрытия на мишени</span><div class="settings-choices checkout-choices">${[['double','Удвоением'],['any','Любым попаданием']].map(([v,t])=>`<button data-action="checkout-mode" data-value="${v}" class="${checkoutMode===v?'selected':''}" aria-pressed="${checkoutMode===v}">${t}</button>`).join('')}</div></div>
        <p class="settings-note">Настройка меняет подсказку маршрута. Точный ноль засчитывается как обычно.</p>
        <div class="menu-stack"><button data-action="effects" aria-pressed="${effects}">Анимации и конфетти: ${effects?'вкл.':'выкл.'}</button><button data-action="commentator" aria-pressed="${commentator}">Ишак-комментатор: ${commentator?'вкл.':'выкл.'}</button><button data-action="score-icons-toggle" aria-pressed="${scoreIconsEnabled}">Значки диаграммы: ${scoreIconsEnabled?'вкл.':'выкл.'}</button><button data-action="score-icons-config">Настроить диапазоны и эмодзи →</button><button data-action="legacy-version">Перейти на предыдущую версию →</button></div>
      </div>
    </article>`;
  }
  function scoreIconRangesHTML(ranges) {
    const rows = ranges.map((range,index) => {
      const selectedEmoji = !range.emoji ? '__none' : S.EMOJI_PRESETS.includes(range.emoji) ? range.emoji : '🤡';
      const icon = selectedEmoji==='__none' ? '＋' : selectedEmoji;
      return `<div class="score-icon-range"><label>От<input type="number" min="0" max="180" step="1" aria-label="Начало диапазона ${index+1}" value="${esc(range.min)}" data-score-icon-min></label><label>До<input type="number" min="0" max="180" step="1" aria-label="Конец диапазона ${index+1}" value="${esc(range.max)}" data-score-icon-max></label><span class="score-icon-emoji-label">Эмодзи</span><button class="score-icon-pick" data-action="score-icons-pick" data-index="${index}" data-value="${esc(selectedEmoji)}" aria-label="Выбрать эмодзи для диапазона ${index+1}">${esc(icon)}</button><button data-action="score-icons-remove" data-index="${index}" aria-label="Удалить диапазон ${index+1}">×</button></div>`;
    }).join('');
    return `<p>Границы — целые числа от 0 до 180 без пересечений. Нажмите на значок, чтобы выбрать эмодзи.</p><div class="score-icon-range-list">${rows||'<p class="settings-note">Диапазонов пока нет. Добавьте нужные или сохраните пустой список, чтобы убрать все значки.</p>'}</div><div class="score-icon-range-toolbar"><button data-action="score-icons-add" ${ranges.length>=181?'disabled':''}>＋ Добавить диапазон</button><button data-action="score-icons-reset">Восстановить исходные</button><span>Сброс применится после сохранения.</span></div><div class="dialog-actions"><button data-action="score-icons-back">Отмена</button><button class="primary" data-action="score-icons-save">Сохранить</button></div>`;
  }
  function scoreIconPickerHTML(ranges,index) {
    const emoji = ranges[index].emoji;
    const selected = !emoji ? '__none' : S.EMOJI_PRESETS.includes(emoji) ? emoji : '🤡';
    const choices = [{value:'__none',label:'Без эмодзи',icon:'∅'},...S.EMOJI_PRESETS.map(value=>({value,label:`Эмодзи ${value}`,icon:value}))];
    const buttons = choices.map(choice => `<button data-action="score-icons-choice" data-index="${index}" data-value="${esc(choice.value)}" aria-label="${esc(choice.label)}" aria-pressed="${selected===choice.value}">${esc(choice.icon)}</button>`).join('');
    return `<div class="score-icon-picker-grid">${buttons}</div><div class="dialog-actions"><button data-action="score-icons-picker-back">Назад</button></div>`;
  }
  function scoreIconPickFocus(ranges,index) {
    const range=ranges[index];
    if(!range)return 'score-icons-add|||';
    const selected=!range.emoji?'__none':S.EMOJI_PRESETS.includes(range.emoji)?range.emoji:'🤡';
    return `score-icons-pick||${selected}|${index}`;
  }
  function loadScoreIconRanges() {
    const raw = storage.getItem(scoreIconRangesKey);
    if (raw === null) return S.defaults();
    try { return S.normalize(JSON.parse(raw)); }
    catch (error) {
      console.error('Не удалось загрузить диапазоны значков.', error);
      return S.defaults();
    }
  }
  function scoreIconRangesFromPage() {
    return Array.from(document.querySelectorAll('.score-icon-range')).map(row => {
      const readNumber = selector => {
        const value = row.querySelector(selector).value.trim();
        return value === '' ? NaN : Number(value);
      };
      const selected = row.querySelector('[data-action="score-icons-pick"]').dataset.value;
      return {
        min:readNumber('[data-score-icon-min]'),
        max:readNumber('[data-score-icon-max]'),
        emoji:selected==='__none'?'':selected
      };
    });
  }
  function helpHTML() {
    return `<article class="help-page" aria-labelledby="help-title">
      <div class="help-page-heading">
        <div><div class="eyebrow">СПРАВКА</div><h1 id="help-title">Правила и управление</h1></div>
        <button class="quiet-button" data-action="help-back">← Назад</button>
      </div>
      <div class="help-content">
        <section class="help-section">
          <h3>Начало партии</h3>
          <ol>
            <li>До начала партии выберите игроков и при необходимости измените их сектора. Нажмите карточку <strong>«Выбивание»</strong>, <strong>«По секторам»</strong> или <strong>X01</strong>, чтобы открыть параметры режима и затем начать игру. Значения X01 и «Выбивания» запоминаются.</li>
            <li>Нажмите на имя игрока, чтобы изменить имя и аватар; кнопка <strong>Новый игрок</strong> добавляет участника. Для «Выбивания» каждому игроку можно назначить сектор 1–20 до старта.</li>
            <li>Если сохранена незавершённая партия, продолжите её или подтвердите начало новой. Очередь можно перемешать до первого записанного хода.</li>
          </ol>
        </section>
        <section class="help-section">
          <h3>Игра «Выбивание»</h3>
          <p>Каждому игроку случайно назначается сектор от 1 до 20 и даётся 10 жизней. Сектора и число жизней можно изменить до старта. По умолчанию игрок бросает три дротика подряд; перед игрой можно выбрать от одного до трёх. После каждого попадания введите сектор: если он принадлежит игроку, тот теряет жизнь. Кнопка <strong>× Умножить</strong> или клавиши <strong>×</strong> и <strong>+</strong> на физическом нампаде переключают ×1, ×2 и ×3. После выбранного числа бросков ход переходит дальше; последний оставшийся игрок побеждает.</p>
        </section>
        <section class="help-section">
          <h3>X01</h3>
          <p>В диалоге параметров выберите общий стартовый счёт 301 или 501. Побеждает тот, кто первым уменьшит остаток ровно до нуля. За ход игрок бросает до трёх дротиков. Введите сумму за подход одним числом или разделите результаты знаком <strong>+</strong>, например <strong>20+17+5</strong>, затем нажмите <strong>Записать ход</strong>. Допустимая сумма — целое число от 0 до 180; ноль означает, что очки не набраны.</p>
          <p>Если сумма больше остатка, это перебор: остаток не меняется, а очередь переходит дальше. Удвоение или любой сектор в настройках меняют только подсказку на мишени — приложение не проверяет фактическое попадание. Подсказка строит маршрут из остатка и числа оставшихся дротиков.</p>
        </section>
        <section class="help-section">
          <h3>Игра «По секторам»</h3>
          <p>Цели идут по порядку: сектора <strong>1–20</strong>, внешний центр <strong>25</strong> и яблочко <strong>50</strong> — всего 22 цели. Приложение не считывает попадание с мишени: если попали в показанную цель, нажмите <strong>Попал!</strong>; цель сменится, а ход останется у вас. Когда подход окончен, нажмите <strong>Передать ход</strong>.</p>
          <p>Первый игрок, закрывший все цели, выигрывает. После первого финиша можно дать остальным доиграть до конца.</p>
        </section>
        <section class="help-section">
          <h3>Карточки, статистика и диаграмма</h3>
          <ul>
            <li>Большое число — остаток в X01 или следующая цель в игре по секторам. Под ним показано, кто лидирует и насколько остальные отстают.</li>
            <li>В «Выбивании» на карточке показаны жизни, назначенный сектор, снятые очки и выбитые игроки.</li>
            <li>В X01 столбики показывают очки за каждый ход; внизу — последний результат, лучший результат за ход и среднее за записанные ходы (перебор учитывается как ноль). Перебор не уменьшает остаток.</li>
            <li>Эмодзи над столбиком выбирается по очкам за этот ход. По умолчанию: 💩 — 0–9, 👨‍🦽 — 10–17, 🫎 — 18–25, 💪 — 60–68 и 70–99, 🫦 — 69, 😎 — 100–139, 👑 — 140–180. Для 26–59 значок не задан.</li>
            <li>В настройках можно выключить значки, изменить диапазоны от 0 до 180 и выбрать эмодзи из списка. Анимации разлетаются от аватара; их можно выключить отдельно.</li>
          </ul>
        </section>
        <section class="help-section">
          <h3>Очередь, история и исправление ошибок</h3>
          <ul>
            <li>Кнопка <strong>Отменить ход</strong> убирает последний записанный ход и возвращает очередь.</li>
            <li>Нажмите на результат в истории, чтобы исправить старый ход. Приложение пересчитает остатки, прогресс и победителя.</li>
            <li>В игре по секторам попадание продвигает цель, а передача хода записывается в историю. Оба события можно исправить.</li>
            <li>Через меню <strong>⋯</strong> можно добавить игрока или начать партию заново. В меню имени игрока доступны переименование, перестановка и удаление из партии.</li>
          </ul>
        </section>
        <section class="help-section">
          <h3>Финиш и карточка матча</h3>
          <p>После победы первого игрока нажмите <strong>Доиграть до конца</strong>, если остальные тоже хотят завершить партию. Игроки, закончившие в одном круге, делят место. Когда все финишировали, откройте <strong>Карточку матча</strong>, чтобы сохранить результат в PNG или отправить его, если устройство поддерживает отправку файлов.</p>
        </section>
        <section class="help-section">
          <h3>Настройки и комментатор</h3>
          <p>В меню ⚙ доступны тёмная, светлая и системная темы; режим подсказки закрытия X01; анимации и конфетти; ишак-комментатор; значки диаграммы и настройка их диапазонов. Комментатор шутит о переборе, промахе или небольшом наборе очков, обращается к игрокам по имени и не влияет на счёт. Эти настройки сохраняются в браузере.</p>
        </section>
        <section class="help-section">
          <h3>Управление</h3>
          <div class="help-rows">
            <div class="help-row"><strong>Мышь / касание</strong><span>Нажимайте кнопки и поля</span></div>
            <div class="help-row"><strong>Стрелки / Tab</strong><span>Перемещение по элементам, если браузер передаёт клавиши</span></div>
            <div class="help-row"><strong>OK / Enter</strong><span>Нажать выбранное; в секторах Enter отмечает попадание</span></div>
            <div class="help-row"><strong>Цифры 0–9</strong><span>Ввод очков в X01</span></div>
            <div class="help-row"><strong>Backspace</strong><span>Удалить последнюю цифру</span></div>
            <div class="help-row"><strong>Escape / Назад</strong><span>Закрыть окно; затем очистить ввод; затем выйти из партии</span></div>
            <div class="help-row"><strong>Точка на нампаде</strong><span>Передать ход; в X01 — без записи результата</span></div>
          </div>
          <p>На телевизорах стрелки могут двигать указатель или переключать фокус — это зависит от браузера. Кнопка <strong>Схема нампада</strong> показывает раскладку клавиш.</p>
        </section>
        <section class="help-section">
          <h3>Сохранение и обновления</h3>
          <p>Партия и список игроков хранятся только в этом браузере и не синхронизируются между устройствами. При появлении новой версии нажмите <strong>Перезагрузить</strong>; записанные ходы сохранятся, а незаписанный ввод может потребовать подтверждения перед перезагрузкой.</p>
        </section>
      </div>
      <div class="help-footer">
        <div class="help-actions"><button data-action="numpad-help">Схема нампада →</button><button class="primary" data-action="help-back">Вернуться</button></div>
        <nav class="help-links" aria-label="Ссылки проекта"><a href="https://github.com/maksymov/darts" target="_blank" rel="noopener">GitHub ↗</a><a href="https://vk.com/maksymov.vlad" target="_blank" rel="noopener" aria-label="Автор ВКонтакте">ВК ↗</a><a href="https://t.me/MaKcuMoB" target="_blank" rel="noopener">Telegram ↗</a></nav>
      </div>
    </article>`;
  }
  function pushHelpHistory() {
    try {
      window.history.pushState({dartsHelp:true},'');
      helpHistoryEntry=true;
    } catch(error) {
      console.warn('Не удалось добавить справку в историю браузера.',error);
      helpHistoryEntry=false;
    }
  }
  function openHelp() {
    if(view==='help'){window.scrollTo(0,0);return;}
    helpReturnView=view;
    helpReturnScroll={x:window.scrollX,y:window.scrollY,main:$('main').scrollTop};
    pushHelpHistory();
    view='help';render();
    requestAnimationFrame(()=>window.scrollTo(0,0));
  }
  function closeHelp(fromHistory=false) {
    if(view!=='help')return;
    if(!fromHistory&&helpHistoryEntry){leavingHelpHistory=true;window.history.back();return;}
    helpHistoryEntry=false;leavingHelpHistory=false;view=helpReturnView;
    render();
    requestAnimationFrame(()=>{
      $('main').scrollTop=helpReturnScroll.main;
      window.scrollTo(helpReturnScroll.x,helpReturnScroll.y);
      document.querySelector('[data-action="help"]')?.focus({preventScroll:true});
    });
  }
  function pushSettingsHistory(page=settingsPage,depth=settingsHistoryDepth+1) {
    try {
      window.history.pushState({dartsSettings:true,settingsPage:page,settingsDepth:depth},'');
      settingsHistoryEntry=true;
      settingsHistoryDepth=depth;
      settingsHistoryPage=page;
      return true;
    } catch(error) {
      console.warn('Не удалось добавить настройки в историю браузера.',error);
      return false;
    }
  }
  function backSettingsPage(focus) {
    if(settingsHistoryEntry&&settingsHistoryPage===settingsPage&&settingsHistoryDepth>1){settingsPendingFocus=focus||'';window.history.back();return;}
    settingsPage=settingsPage==='picker'?'ranges':'main';
    if(settingsPage==='main'){settingsDraftRanges=[];settingsPickerIndex=-1;}
    render(focus,false);
    settingsPendingFocus='';
    requestAnimationFrame(()=>window.scrollTo(0,settingsPage==='ranges'?settingsRangesScroll:0));
  }
  function openSettings() {
    if(view==='settings')return;
    settingsReturnView=view;
    settingsReturnScroll={x:window.scrollX,y:window.scrollY,main:$('main').scrollTop};
    settingsPage='main';
    settingsDraftRanges=[];
    settingsPickerIndex=-1;
    settingsRangesScroll=0;
    settingsHistoryDepth=0;
    settingsHistoryPage='main';
    pushSettingsHistory('main',1);
    view='settings';render(`theme||${theme}|`,false);
    requestAnimationFrame(()=>window.scrollTo(0,0));
  }
  function closeSettings(fromHistory=false) {
    if(view!=='settings')return;
    if(!fromHistory&&settingsHistoryEntry){leavingSettingsHistory=true;window.history.go(-settingsHistoryDepth);return;}
    settingsHistoryEntry=false;settingsHistoryDepth=0;settingsHistoryPage='main';settingsPendingFocus='';leavingSettingsHistory=false;view=settingsReturnView;
    render();
    requestAnimationFrame(()=>{
      $('main').scrollTop=settingsReturnScroll.main;
      window.scrollTo(settingsReturnScroll.x,settingsReturnScroll.y);
      document.querySelector('[data-action="settings"]')?.focus({preventScroll:true});
    });
  }
  function numpadHelp() {
    const keys=[
      [245,5,32,32,'Num'],[281,5,32,32,'/'],[317,5,32,32,'×'],[353,5,32,32,'−'],
      [245,43,32,32,'7'],[281,43,32,32,'8'],[317,43,32,32,'9'],[353,43,32,70,'+'],
      [245,81,32,32,'4'],[281,81,32,32,'5'],[317,81,32,32,'6'],
      [245,119,32,32,'1'],[281,119,32,32,'2'],[317,119,32,32,'3'],[353,119,32,70,'Enter'],
      [245,157,68,32,'0'],[317,157,32,32,'.']
    ].map(([x,y,w,h,label])=>`<g class="numpad-key ${/^\d$/.test(label)?'numpad-digit':label==='Enter'?'numpad-enter':label==='.'?'numpad-decimal':''}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/><text x="${x+w/2}" y="${y+h/2}" dominant-baseline="central" text-anchor="middle">${label}</text></g>`).join('');
    const svg=(viewBox,details)=>`<svg viewBox="${viewBox}" role="img" aria-label="Схема физического нампада: цифры вводят результат, клавиши умножения и плюса переключают множитель в Выбивании, Enter записывает ход, точка пропускает ход.">${keys}${details}</svg>`;
    const annotations=`<g class="numpad-notes">
      <text x="4" y="46">Цифры 0–9</text><text x="4" y="67">X01: ввести очки</text>
      <path d="M170 58 H237 M230 52 L237 58 L230 64"/>
      <text x="4" y="143">Точка / запятая</text><text x="4" y="164">Пропустить ход</text><text x="4" y="185">X01: без введённых очков</text>
      <path d="M180 169 H207 V201 H333 V193 M327 198 L333 192 L339 198"/>
      <text x="420" y="46">× / + · Выбивание</text><text x="420" y="67">Переключить множитель</text>
      <path d="M415 58 H392 M398 52 L392 58 L398 64"/>
      <text x="420" y="117">Enter</text><text x="420" y="138">X01: записать ход</text><text x="420" y="159">Секторы: попадание</text>
      <path d="M415 150 H392 M398 144 L392 150 L398 156"/>
    </g>`;
    openModal('Физический нампад',`<p>Подключите USB- или Bluetooth-нампад.</p><div class="numpad-help-wide">${svg('0 0 640 207',annotations)}</div><div class="numpad-help-narrow">${svg('240 0 150 195','')}<div><p><strong>← Цифры 0–9</strong><br>X01: ввести очки</p><p><strong>← × / +</strong><br>Выбивание: множитель</p><p><strong>← Enter</strong><br>X01: записать ход<br>Секторы: попадание</p><p><strong>← Точка / запятая</strong><br>Пропустить ход; в X01 — без введённых очков</p></div></div><div class="help-actions"><button data-action="close">← Назад</button><button class="primary" data-action="close">Понятно</button></div>`,'help');
  }
  function savedPlayersDialog() {
    openModal('Сохранённые игроки',`<p>Имена хранятся только в этом браузере. Выберите игрока для партии или измените его данные.</p><div class="saved-manage-list">${savedPlayers.map(p=>{
      const selected=draft.players.some(player=>player.profileId===p.id);
      return `<div class="saved-manage-row"><button class="roster-player" data-action="select-saved" data-player="${esc(p.id)}" ${selected?'disabled':''} aria-label="${selected?'Уже в игре':'Добавить в игру'}: ${esc(p.name)}"><span class="avatar" aria-hidden="true">${esc(p.avatar)}</span><span class="name">${esc(p.name)}</span><span>${selected?'✓':'＋'}</span></button><button class="icon-button" data-action="edit-saved" data-player="${esc(p.id)}" aria-label="Изменить ${esc(p.name)}">✎</button><button class="icon-button" data-action="delete-saved" data-player="${esc(p.id)}" aria-label="Удалить ${esc(p.name)} из сохранённых">×</button></div>`;
    }).join('')}</div>`,'saved-players');
  }
  function rememberPlayer(p) {
    let saved=savedPlayers.find(player=>player.id===p.profileId);
    if (!saved && !isDefaultName(p.name)) {
      saved=newSavedPlayer(p);
      p.profileId=saved.id;
    } else if (saved) {
      saved.name=p.name;
      saved.avatar=p.avatar;
    }
    if (saved) {
      draft.players.filter(player=>player.profileId===saved.id).forEach(player=>{player.name=saved.name;player.avatar=saved.avatar;});
      savePlayers();
    }
  }
  function addRemotePlayer(value, inGame) {
    if (inGame && game.mode === 'survival' && game.players.length >= 20) {
      remoteError = 'В «Выбивании» может быть не больше 20 игроков.';
      return;
    }
    if (!inGame && draft.mode === 'survival' && draft.players.length >= 20) {
      remoteError = 'В «Выбивании» может быть не больше 20 игроков.';
      return;
    }
    if (!value || typeof value !== 'object' || typeof value.name !== 'string' ||
        !value.name.trim() || value.name.trim().length > 24 || !G.AVATARS.includes(value.avatar)) {
      remoteError = 'Введите имя до 24 символов и выберите аватар.';
      return;
    }
    const player = {name:value.name.trim(), avatar:value.avatar};
    if(inGame&&game.mode==='survival')player.sector=randomSurvivalSector(game.players);
    const previousPlayers = savedPlayers.slice();
    rememberPlayer(player);
    if (remoteError) { savedPlayers = previousPlayers; return; }
    if (inGame) {
      let id;
      do { id = 'p' + Date.now().toString(36) + '-' + playerIdSequence++; } while (game.players.some(p=>p.id===id));
      Object.assign(player, {id, start:0});
      game.players.push(player);
      if (!persist()) remoteError = 'Игрок добавлен в партию, но сохранить её не удалось. Не закрывайте вкладку.';
    } else draft.players.push(player);
    render();
  }
  function idleComment(text, player) {
    return {event:'idle',mood:'friendly',label:'У МИШЕНИ',player:player||'',text:text||(player?`${player}, мишень уже в курсе твоих планов. Я пока присматриваюсь.`:'Вы бросайте. Я посмотрю с умным видом.')};
  }
  const poorCommentEvents = new Set(['bust','miss','low']);
  function commentatorHTML() {
    const event=game?E.eventFor(game):null;
    if(!commentator||!poorCommentEvents.has(event)||comment.event!==event)return '';
    return `<aside class="donkey-commentator mood-${comment.mood}" aria-label="Ишак-комментатор"><div class="donkey-portrait" aria-hidden="true"><img src="static/img/ishak2.png" alt=""><span class="donkey-mood">${comment.mood==='proud'?'★':comment.mood==='amazed'?'!':comment.mood==='oops'?'?':'•'}</span></div><div class="donkey-copy"><div class="donkey-label">ИШАК ${esc(comment.label)}${comment.player?`<span> · ${esc(comment.player)}</span>`:''}</div><p>${esc(comment.text)}</p></div></aside>`;
  }
  function showCommentatorToast() {
    if(!commentator)return;
    const notice=$('commentator-toast'), html=commentatorHTML();
    if(!html)return;
    clearTimeout(commentatorToastTimer);clearTimeout(commentatorToastCleanupTimer);
    notice.innerHTML=html;notice.hidden=false;
    requestAnimationFrame(()=>notice.classList.add('visible'));
    commentatorToastTimer=setTimeout(hideCommentatorToast,4000);
  }
  function hideCommentatorToast() {
    clearTimeout(commentatorToastTimer);
    clearTimeout(commentatorToastCleanupTimer);
    const notice=$('commentator-toast');
    if(notice.hidden)return;
    notice.classList.remove('visible');
    commentatorToastCleanupTimer=setTimeout(()=>{notice.hidden=true;notice.replaceChildren();},350);
  }
  function updateComment() {
    if(!commentator){hideCommentatorToast();return;}
    const next=E.commentFor(game,comment.text);
    if(!next||!poorCommentEvents.has(next.event)){hideCommentatorToast();return;}
    comment=next;showCommentatorToast();
  }
  function releaseCard() {
    cardRequest++;
    if(cardExport)URL.revokeObjectURL(cardExport.url);
    cardExport=null;
  }
  async function openMatchCard() {
    const summary=E.summarize(game);
    if(!summary){toast('Карточка появится после завершения партии.');return;}
    const names=summary.winners.map(p=>p.name).join(', '), result=summary.winners.length>1?`Ничья: ${names}`:`${names} — победа!`;
    openModal('Карточка матча',`<div class="match-card-layout"><div class="card-preview"><div id="card-loading" role="status">Рисуем результаты…</div><img id="card-image" alt="Карточка матча: ${esc(result)}, ${esc(modeName(game))}" hidden></div><div class="card-details"><div class="eyebrow">ЭТО СТОИТ СОХРАНИТЬ</div><h3>${esc(result)}</h3><p>${esc(modeName(game))}. Результаты всей компании, лучший момент и награда от ишака — в одной картинке.</p><div class="card-award"><span>НАГРАДА ОТ ИШАКА</span><strong>${esc(summary.award.title)}</strong><p>${esc(summary.award.reason)}</p></div><div class="card-export-actions"><button id="download-card" class="primary" data-action="download-card" disabled>↓ Сохранить PNG</button><button id="share-card" data-action="share-card" disabled>Отправить…</button></div><p id="card-share-note" class="card-export-note">Картинка готовится на вашем устройстве.</p><div class="sr-only">Результаты на момент открытия карточки: ${summary.rows.map(p=>`${esc(p.name)} — ${summary.mode==='x01'?'остаток '+p.remaining:summary.mode==='survival'?p.remaining+' жизней, сектор '+p.sector+', снято '+p.pointsOut+' очков и выбито '+p.eliminated+' игроков':p.progress+' из 22 целей'}`).join('; ')}.</div></div></div>`,'card');
    const request=cardRequest;
    try {
      const result=await window.DartsMatchCard.render(summary);
      if(modalType!=='card'||request!==cardRequest)return;
      const url=URL.createObjectURL(result.blob);
      const filename='darts-'+(summary.mode==='x01'?summary.total:summary.mode==='survival'?'survival-'+summary.total:'sectors')+'-'+String(summary.createdAt||'match')+'.png';
      let file=null,canShare=false;
      try { file=new File([result.blob],filename,{type:'image/png'});canShare=!!(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})); } catch(_) {}
      cardExport={url,blob:result.blob,file,filename,canShare};
      $('card-image').src=url;$('card-image').hidden=false;$('card-loading').hidden=true;
      $('download-card').disabled=false;$('share-card').disabled=!canShare;
      $('card-share-note').textContent=canShare?'PNG · '+result.width+' × '+result.height+'. Выберите, куда отправить.':'PNG · '+result.width+' × '+result.height+'. На этом устройстве сохраните картинку и отправьте её из галереи или файлов.';
    } catch(_) {
      if(modalType==='card'&&request===cardRequest)$('card-loading').textContent='Не удалось создать картинку. Закройте карточку и попробуйте ещё раз.';
    }
  }
  function downloadCard() {
    if(!cardExport)return;
    // A separate URL survives closing the preview while the download starts.
    const url=URL.createObjectURL(cardExport.blob),link=document.createElement('a');
    link.href=url;link.download=cardExport.filename;link.rel='noopener';document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    $('card-share-note').textContent='PNG передан браузеру для сохранения. Проверьте загрузки устройства.';
  }
  async function shareCard() {
    if(!cardExport||!cardExport.canShare)return;
    const button=$('share-card');button.disabled=true;
    try {
      // The File is prepared before the click, preserving transient user activation.
      await navigator.share({files:[cardExport.file],title:'Дартс — карточка матча'});
    } catch(error) {
      if(error.name!=='AbortError'&&modalType==='card')$('card-share-note').textContent='Не получилось открыть отправку. Сохраните PNG и отправьте его из файлов.';
    } finally {if(modalType==='card'&&$('share-card')===button)button.disabled=false;}
  }

  function record(score,kind,multiplier) {
    try {
      const previousWinner=G.winner(game),p=game.players.find(p=>p.id===game.activeId);
      const busted=game.mode==='x01'&&(kind==='bust'||score>G.standings(game).find(row=>row.id===p.id).remaining);
      const survivalRowsBefore=game.mode==='survival'&&kind==='hit'?G.standings(game):[];
      const survivalTargetBefore=survivalRowsBefore.find(row=>row.sector===score&&row.remaining>0)||null;
      const survivalDamage=survivalTargetBefore?Math.min(survivalTargetBefore.remaining,multiplier||1):0;
      const survivalBullDamage=score===25?1:score===50?2:0;
      G.record(game,score,kind,multiplier);buffer='';hitMultiplier=1;persist();
      const newlyEliminated=survivalRowsBefore.length?G.standings(game)
        .filter(row=>row.remaining===0&&survivalRowsBefore.some(previous=>previous.id===row.id&&previous.remaining>0))
        .map(row=>row.id):[];
      const win=G.winner(game),complete=G.finished(game);if(!previousWinner)updateComment();render(complete?'match-card-open':win?(game.finishingRound?'key-five':'continue-round'):game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit',false);
      if(newlyEliminated.length)flyEliminationEmojis(newlyEliminated);
      const next=game.players.find(p=>p.id===game.activeId);
      const winners=G.winners(game), result=winners.length>1?`Ничья: ${winners.map(w=>w.name).join(', ')}.`:win?`${win.name} побеждает!`:'';
      const survivalTarget=survivalTargetBefore&&game.players.find(player=>player.id===survivalTargetBefore.id),nextName=next?next.name:'никто';
      const ownSectorBonus=survivalTarget?.id===p.id&&game.survivalRules?.ownSectorLife;
      announce(complete?`${result} Партия завершена.`:win?previousWinner?`${result} Осталось игроков: ${G.pendingFinish(game).length}.`:`${result} Остальным можно доиграть до конца.`:game.mode==='survival'?survivalBullDamage?`Попадание в ${score}: каждый соперник теряет до ${survivalBullDamage} ${plural(survivalBullDamage,'жизнь','жизни','жизней')}. Сейчас ходит ${nextName}.`:ownSectorBonus?`${p.name} получает ${multiplier||1} ${plural(multiplier||1,'жизнь','жизни','жизней')}. Сейчас ходит ${nextName}.`:survivalTarget?`${survivalTarget.name} теряет ${survivalDamage} ${plural(survivalDamage,'жизнь','жизни','жизней')}. Сейчас ходит ${nextName}.`:`В этот сектор никто не попал. Сейчас ходит ${nextName}.`:kind==='hit'?`Сектор закрыт. Следующая цель: ${G.SECTORS[G.standings(game).find(row=>row.id===p.id).progress]}.`:`Ход записан. Сейчас ходит ${nextName}.`);
      if(game.mode==='x01'&&scoreIconsEnabled){
        const emoji=S.iconFor(busted?0:score,scoreIconRanges);
        if(emoji)flyScoreEmojis(p.id);
      }
      if(win&&!previousWinner)celebrate();else if(!win&&!busted&&kind!=='miss')react(score);
      if(busted)toast(`${p.name}: перебор. Остаток не изменился.`);
    } catch(error) { toast(error.message); }
  }
  function cycleSurvivalMultiplier() {
    if(!game||game.mode!=='survival')return;
    const focusKey=token(document.getElementById('submit-score'));
    hitMultiplier=hitMultiplier===3?1:hitMultiplier+1;
    render(focusKey);
  }
  function isSurvivalMultiplierKey(event) {
    return event.code==='NumpadMultiply'||event.code==='NumpadAdd'||
      event.key==='*'||event.key==='+'||event.key==='Multiply'||event.key==='Add'||
      event.keyCode===106||event.keyCode===107;
  }
  function digit(value) {
    const input=$('modal').hidden?$('score-input'):$('dialog-number');if(!input)return;
    let next=input.value;if(value==='clear'){next='';if(input.id==='score-input')hitMultiplier=1;}else if(value==='delete')next=next.slice(0,-1);else if(value==='plus'){if(input.id==='score-input'&&game&&game.mode==='survival'){cycleSurvivalMultiplier();return;}if(input.id!=='score-input'||!/\d$/.test(next)||next.split('+').length>=3||next.length>=Number(input.maxLength))return;next+='+';}else if(next.length<Number(input.maxLength))next=(next==='0'?'':next)+value;
    input.value=next;if($('modal').hidden){buffer=next;updateCheckoutHelper();}
    scheduleRemote();
  }
  function skipPlayer() {
    if(buffer){toast('Сначала запишите или очистите введённые очки.');return;}
    try { G.skipPlayer(game); } catch(error) { toast(error.message);return; }
    const saved=persist();
    const name=game.players.find(p=>p.id===game.activeId).name;
    hitMultiplier=1;render(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit',false);
    announce('Очередь передана. Сейчас ходит '+name+'.');
    if(saved)toast((game.mode==='survival'?'Переход':'Пропуск')+' сохранён в истории. Сейчас ходит '+name+'.');
  }
  function editReadOnlyInput(field, key) {
    const start=field.selectionStart,end=field.selectionEnd;
    if(start===null||end===null)return;
    const previous=Array.from(field.value.slice(0,start)).pop()||'';
    const next=Array.from(field.value.slice(end))[0]||'';
    const from=key==='Backspace'&&start===end?start-previous.length:start;
    const to=key==='Delete'&&start===end?end+next.length:end;
    const text=key==='Backspace'||key==='Delete'?'':key;
    const candidate=field.value.slice(0,from)+text+field.value.slice(to);
    if(candidate.length<=field.maxLength&&(field.id!=='score-input'||(/^\d*(?:\+\d*)*$/.test(candidate)&&candidate.split('+').length<=3)))field.setRangeText(text,from,to,'end');
    if(field.id==='score-input'){buffer=field.value;updateCheckoutHelper();}
  }
  function createGame(mode,total,players,throwsPerTurn,rules) {
    let setupPlayers=players;
    if(mode==='survival'){
      setupPlayers=players.map(player=>({...player,sector:undefined}));
      for(let i=setupPlayers.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[setupPlayers[i],setupPlayers[j]]=[setupPlayers[j],setupPlayers[i]];}
    }
    const result=G.create(mode,total,setupPlayers,mode==='survival'?{throwsPerTurn,survivalRules:rules}:undefined);
    setupPlayers.forEach((p,i)=>{if(p.profileId)result.players[i].profileId=p.profileId;});
    return result;
  }
  function randomSurvivalSector(players) {
    const assigned = new Set(players.map(player=>player.sector).filter(Number.isInteger));
    const available = Array.from({length:20},(_,index)=>index+1).filter(sector=>!assigned.has(sector));
    const sectors = available.length ? available : Array.from({length:20},(_,index)=>index+1);
    return sectors[Math.floor(Math.random()*sectors.length)];
  }
  function enterGame(addHistory=true,scrollFocus) {
    if(addHistory && !gameHistoryEntry) {
      try { window.history.pushState({dartsGame:true},'');gameHistoryEntry=true; }
      catch(error) { console.warn('Не удалось добавить партию в историю браузера.',error); }
    }
    view='game';render(G.winner(game)?'match-card-open':game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit',scrollFocus);
  }
  function startGame(mode=draft.mode,total=mode==='survival'?draft.lives:draft.total) { if(mode==='survival'&&draft.players.length<2){toast('Для «Выбивания» нужны хотя бы два игрока.');return;}if(mode==='survival'&&draft.players.length>20){toast('В «Выбивании» может быть не больше 20 игроков — каждому нужен свой сектор.');return;}game=createGame(mode,total,draft.players,mode==='survival'?survivalThrowsPerTurn:undefined,survivalRules);comment=idleComment('',game.players[0].name);buffer='';hitMultiplier=1;historyExpanded=false;persist();enterGame(true,false);announce('Партия началась. Ходит '+game.players[0].name); }
  function startMode(mode,total) {
    if(mode==='x01'){
      total=Number(total);
      if(!Number.isInteger(total)||total<1||total>9999){toast('Стартовый счёт: от 1 до 9999.');return;}
      if(!storage.setItem(x01StartTotalKey,String(total))){toast('Не удалось сохранить стартовый счёт. Проверьте память браузера.');return;}
      draft.total=total;
    }else if(mode==='survival'){
      total=Number(total);
      if(!Number.isInteger(total)||total<1||total>9999){toast('Количество жизней: от 1 до 9999.');return;}
      if(!storage.setItem(survivalLivesKey,String(total))){toast('Не удалось сохранить количество жизней. Проверьте память браузера.');return;}
      draft.lives=total;
    }
    draft.mode=mode;
    const startTotal=mode==='survival'?draft.lives:mode==='x01'?total:501;
    startGame(mode,startTotal);
  }
  function goHome(fromHistory=false) {
    if(view==='game'&&game) {
      draft.players=draftFromGame();
      if(gameHistoryEntry&&!fromHistory){gameHistoryEntry=false;leavingGameHistory=true;window.history.back();}
      else gameHistoryEntry=false;
    }
    buffer='';view='home';render(game?'resume':'mode-2');
  }
  function celebrate() {
    if(!effects||motionMedia.matches)return;
    for(let i=0;i<40;i++){const el=document.createElement('i');el.className='confetti-piece';el.style.left=(Math.random()*100)+'%';el.style.background=['#198754','#ffc107','#dc3545'][i%3];el.style.animationDelay=(Math.random()*.4)+'s';$('confetti').append(el);setTimeout(()=>el.remove(),2700);}
  }
  function flyScoreEmojis(playerId) {
    if(!effects||motionMedia.matches)return;
    requestAnimationFrame(()=>{
      const card=Array.from(document.querySelectorAll('.player-card')).find(item=>item.dataset.playerId===playerId);
      const icon=card&&card.querySelector('.player-score-column:last-child .player-score-icon');
      if(!icon)return;
      const emoji=icon.textContent.trim();
      if(!emoji)return;
      launchEmojiBurst(icon,emoji);
    });
  }
  function flyEliminationEmojis(playerIds) {
    if(!effects||motionMedia.matches)return;
    requestAnimationFrame(()=>{
      for(const playerId of playerIds){
        const card=Array.from(document.querySelectorAll('.survival-player')).find(item=>item.dataset.playerId===playerId);
        const icon=card&&card.querySelector('.survival-lives');
        if(icon)launchEmojiBurst(icon,'😵');
      }
    });
  }
  function launchEmojiBurst(icon,emoji) {
    const rect=icon.getBoundingClientRect(),startX=rect.left+rect.width/2,startY=rect.top+rect.height/2;
    for(let i=0;i<5;i++){
      const angle=Math.random()*Math.PI*2,distance=100+Math.random()*150,duration=800+Math.random()*1700,particle=document.createElement('span');
      particle.className='score-flying-emoji';particle.textContent=emoji;particle.setAttribute('aria-hidden','true');
      particle.style.left=`${startX}px`;particle.style.top=`${startY}px`;
      particle.style.setProperty('--score-emoji-x',`${Math.cos(angle)*distance}px`);
      particle.style.setProperty('--score-emoji-y',`${Math.sin(angle)*distance}px`);
      particle.style.setProperty('--score-emoji-rotation',`${Math.random()*100-50}deg`);
      particle.style.animationDuration=`${duration}ms`;particle.style.animationDelay=`${i*100}ms`;
      document.body.append(particle);setTimeout(()=>particle.remove(),duration+i*100+100);
    }
  }
  function react(score) {
    if(game.mode==='x01'&&score>=100)celebrate();
  }
  function handleAction(button) {
    const action=button.dataset.action,value=button.dataset.value,player=button.dataset.player,index=Number(button.dataset.index);
    if(action==='remote-connect'){openRemote();return;}
    if(action==='remote-disconnect'){
      remoteSend({type:'disconnect'});remoteStopped=true;remoteToken='';remotePeer=false;remoteQr='';
      clearTimeout(remoteTimer);if(remoteSocket)remoteSocket.close();remoteSocket=null;
      closeModal();toast('Телефон отключён.');return;
    }
    if(action==='close'){const returnToMode=modalData.returnToMode;closeModal();if(returnToMode)openModeSetup(returnToMode);return;}
    if(action==='welcome-next'){renderReleaseWelcomePage(1);return;}
    if(action==='welcome-previous'){renderReleaseWelcomePage(0);return;}
    if(action==='home'){
      if(!$('modal').hidden)closeModal();
      if(view==='help'){helpReturnView='home';closeHelp();return;}
      if(view==='settings'){settingsReturnView='home';closeSettings();return;}
      goHome();return;
    }
    if(action==='settings'){openSettings();return;}
    if(action==='settings-back'){closeSettings();return;}
    if(action==='score-icons-toggle'){
      const enabled=!scoreIconsEnabled;
      if(!storage.setItem(scoreIconsEnabledKey,String(enabled))){toast('Не удалось сохранить настройку. Проверьте память браузера.');return;}
      scoreIconsEnabled=enabled;render(token(button));return;
    }
    if(action==='score-icons-config'){
      settingsDraftRanges=scoreIconRanges.map(range=>({...range}));
      if(settingsHistoryEntry)pushSettingsHistory('ranges');
      settingsPage='ranges';settingsRangesScroll=0;render(scoreIconPickFocus(settingsDraftRanges,0),false);requestAnimationFrame(()=>window.scrollTo(0,0));return;
    }
    if(action==='score-icons-back'){settingsDraftRanges=[];settingsPickerIndex=-1;settingsPendingFocus='score-icons-config|||';backSettingsPage(settingsPendingFocus);return;}
    if(action==='score-icons-pick'){
      const ranges=scoreIconRangesFromPage();
      if(index<0||index>=ranges.length)return;
      settingsDraftRanges=ranges;settingsPickerIndex=index;settingsRangesScroll=window.scrollY;
      if(settingsHistoryEntry)pushSettingsHistory('picker');
      settingsPage='picker';render();
      requestAnimationFrame(()=>window.scrollTo(0,0));
      const emoji=ranges[index].emoji,selected=!emoji?'__none':S.EMOJI_PRESETS.includes(emoji)?emoji:'🤡';
      focusTo(`score-icons-choice||${selected}|${index}`);return;
    }
    if(action==='score-icons-picker-back'){
      const ranges=settingsDraftRanges,pickerIndex=settingsPickerIndex;
      if(!ranges[pickerIndex])return;
      const emoji=ranges[pickerIndex].emoji,selected=!emoji?'__none':S.EMOJI_PRESETS.includes(emoji)?emoji:'🤡';
      settingsPendingFocus=`score-icons-pick||${selected}|${pickerIndex}`;backSettingsPage(settingsPendingFocus);return;
    }
    if(action==='score-icons-choice'){
      const ranges=settingsDraftRanges,pickerIndex=settingsPickerIndex;
      if(!ranges[pickerIndex])return;
      ranges[pickerIndex].emoji=value==='__none'?'':value;
      settingsPendingFocus=`score-icons-pick||${value}|${pickerIndex}`;backSettingsPage(settingsPendingFocus);return;
    }
    if(action==='score-icons-reset'){settingsDraftRanges=S.defaults();render(scoreIconPickFocus(settingsDraftRanges,0),false);toast('Исходные диапазоны восстановлены в форме. Нажмите «Сохранить», чтобы применить.');return;}
    if(action==='score-icons-add'){
      let ranges;
      try { ranges=S.normalize(scoreIconRangesFromPage()); }
      catch(error) { toast(error.message);return; }
      const gap=S.nextRange(ranges);
      if(!gap){toast('Диапазоны уже покрывают все очки от 0 до 180.');return;}
      settingsDraftRanges=[...ranges,{...gap,emoji:'🤡'}];render(scoreIconPickFocus(settingsDraftRanges,settingsDraftRanges.length-1),false);requestAnimationFrame(()=>window.scrollTo(0,document.documentElement.scrollHeight));return;
    }
    if(action==='score-icons-remove'){
      const ranges=scoreIconRangesFromPage();
      if(index<0||index>=ranges.length)return;
      ranges.splice(index,1);settingsDraftRanges=ranges;render(scoreIconPickFocus(ranges,Math.min(index,ranges.length-1)),false);return;
    }
    if(action==='score-icons-save'){
      let ranges;
      try { ranges=S.normalize(scoreIconRangesFromPage()); }
      catch(error) { toast(error.message);return; }
      if(!storage.setItem(scoreIconRangesKey,JSON.stringify(ranges))){toast('Не удалось сохранить диапазоны. Проверьте память браузера.');return;}
      scoreIconRanges=ranges;settingsDraftRanges=[];settingsPickerIndex=-1;settingsPendingFocus='score-icons-config|||';backSettingsPage(settingsPendingFocus);toast('Настройки значков сохранены.');return;
    }
    if(action==='legacy-version'){openModal('Предыдущая версия',`<p>Она будет открываться при следующих посещениях. Партии двух версий хранятся отдельно; несохранённый ввод будет потерян.</p><div class="dialog-actions"><button data-action="close">Отмена</button><button class="primary" data-action="confirm-legacy-version">Да, продолжить</button></div>`,'version-confirm');return;}
    if(action==='confirm-legacy-version'){
      if(!persist())return;
      if(!storage.setItem('darts.version','legacy')){toast('Не удалось сохранить выбор версии. Проверьте память браузера.');return;}
      location.assign('../legacy/');return;
    }
    if(action==='match-card'){openMatchCard();return;}
    if(action==='download-card'){downloadCard();return;}
    if(action==='share-card'){shareCard();return;}
    if(action==='commentator'){commentator=!commentator;storage.setItem('darts.commentator',String(commentator));if(!commentator)hideCommentatorToast();render(token(button));return;}
    if(action==='theme'){theme=value;storage.setItem('theme',theme);render(token(button));return;}
    if(action==='checkout-mode'){
      if(!['double','any'].includes(value))return;
      if(!storage.setItem('darts.checkout',value)){toast('Не удалось сохранить настройку. Проверьте память браузера.');return;}
      checkoutMode=value;render(token(button));return;
    }
    if(action==='effects'){effects=!effects;storage.setItem('darts.effects',String(effects));render(token(button));return;}
    if(action==='help'){openHelp();return;}
    if(action==='help-back'){closeHelp();return;}
    if(action==='numpad-help'){numpadHelp();return;}
    if(action==='about'){openModal('Дартс. Ваш домашний клуб.',`<p>Счёт для игр с друзьями, без регистрации. Текущая партия хранится только в этом браузере.</p><div class="menu-stack"><a href="https://github.com/maksymov/darts" target="_blank" rel="noopener">Код проекта на GitHub ↗</a><a href="https://vk.com/maksymov.vlad" target="_blank" rel="noopener">Автор ВКонтакте ↗</a><a href="https://t.me/MaKcuMoB" target="_blank" rel="noopener">Написать автору ↗</a><a href="https://yoomoney.ru/to/410011276146968" target="_blank" rel="noopener">Поддержать проект ↗</a></div>`,'about');return;}
    if(action==='mode'){if(value==='sectors'){startMode('sectors',501);return;}openModeSetup(value);return;}
    if(action==='assign-survival-sectors'){
      if(game.mode!=='survival'||game.turns.length)return;
      openModal('Назначить сектора',survivalSectorSetupHTML(),'survival-sectors');
      updateSurvivalSectorValidation();return;
    }
    if(action==='save-survival-sectors'){
      if(modalType!=='survival-sectors'||game.mode!=='survival'||game.turns.length)return;
      if(!updateSurvivalSectorValidation()){toast('Назначьте каждому игроку уникальный сектор от 1 до 20.');return;}
      const fields=Array.from(document.querySelectorAll('[data-survival-sector]'));
      if(fields.length!==game.players.length){toast('Не удалось прочитать сектора игроков.');return;}
      const sectors=new Map(fields.map(field=>[field.dataset.survivalSector,Number(field.value)]));
      const previous=game.players.map(player=>player.sector);
      game.players.forEach(player=>{player.sector=sectors.get(player.id);});
      if(!persist()){game.players.forEach((player,index)=>{player.sector=previous[index];});return;}
      closeModal();render('assign-survival-sectors|||');announce('Сектора назначены.');return;
    }
    if(action==='mode-total'){
      const total=Number(value);
      if(!['301','501'].includes(value)){toast('Выберите стартовый счёт 301 или 501.');return;}
      if(!storage.setItem(x01StartTotalKey,String(total))){toast('Не удалось сохранить стартовый счёт. Проверьте память браузера.');return;}
      draft.total=total;openModeSetup('x01');return;
    }
    if(action==='mode-custom-total'){numberDialog('Стартовый счёт',draft.total,'x01-start-total',{returnToMode:'x01'});return;}
    if(action==='mode-lives'){numberDialog('Стартовые жизни',draft.lives,'custom-lives',{returnToMode:'survival'});return;}
    if(action==='mode-throws'){
      const throws=Number(value);
      if(!Number.isInteger(throws)||throws<1||throws>3){toast('Выберите от 1 до 3 бросков за ход.');return;}
      if(!storage.setItem(survivalThrowsKey,String(throws))){toast('Не удалось сохранить настройку бросков. Проверьте память браузера.');return;}
      survivalThrowsPerTurn=throws;openModeSetup('survival');return;
    }
    if(action==='mode-rule'){
      if(!Object.prototype.hasOwnProperty.call(survivalRuleKeys,value))return;
      const enabled=!survivalRules[value];
      if(!storage.setItem(survivalRuleKeys[value],String(enabled))){toast('Не удалось сохранить правило. Проверьте память браузера.');return;}
      survivalRules={...survivalRules,[value]:enabled};openModeSetup('survival');focusTo('mode-rule||'+value+'|');return;
    }
    if(action==='mode-start'){
      const {mode}=modalData,total=mode==='survival'?draft.lives:mode==='x01'?draft.total:501;
      closeModal();startMode(mode,total);return;
    }
    if(action==='remote-start-mode'){startMode(value,value==='survival'?draft.lives:Number(button.dataset.total));return;}
    if(action==='x01-total'){
      if(!['301','501'].includes(value)){toast('Выберите стартовый счёт 301 или 501.');return;}
      if(!storage.setItem(x01StartTotalKey,value)){toast('Не удалось сохранить стартовый счёт. Проверьте память браузера.');return;}
      draft.total=Number(value);render(token(button));return;
    }
    if(action==='custom-lives'){numberDialog('Стартовые жизни',draft.lives,'custom-lives');return;}
    if(action==='survival-throws'){numberDialog('Бросков за ход в «Выбивании»',survivalThrowsPerTurn,'survival-throws');return;}
    if(action==='add-draft'){
      const index=draft.players.length;let number=1;
      while(draft.players.some(p=>p.name==='Игрок '+number))number++;
      nameDialog(index,'new-draft',{name:'Игрок '+number,avatar:G.AVATARS[(number-1)%G.AVATARS.length]});return;
    }
    if(action==='remove-draft'){if(draft.players.length>1)draft.players.splice(Number(player),1);render('mode-0');return;}
    if(action==='edit-draft'){nameDialog(Number(player),'draft');return;}
    if(action==='saved-players'){savedPlayersDialog();return;}
    if(action==='select-saved'){
      const saved=savedPlayers.find(p=>p.id===player);
      if(!saved||draft.players.some(p=>p.profileId===player))return;
      const index=draft.players.length;draft.players.push({name:saved.name,avatar:saved.avatar,profileId:saved.id});
      savedPlayers.splice(savedPlayers.indexOf(saved),1);savedPlayers.unshift(saved);savePlayers();
      if(!$('modal').hidden)closeModal();
      render('edit-draft|'+index+'||');announce(saved.name+' добавлен в игру.');return;
    }
    if(action==='edit-saved'){nameDialog(player,'saved');return;}
    if(action==='delete-saved'){
      const saved=savedPlayers.find(p=>p.id===player);
      if(!saved)return;
      confirmAction('Удалить игрока?',`${saved.name} исчезнет из сохранённых игроков. Состав текущей партии не изменится.`,'confirm-delete-saved');
      modalData={player};return;
    }
    if(action==='confirm-delete-saved'){
      const id=modalData.player;savedPlayers=savedPlayers.filter(p=>p.id!==id);
      draft.players.filter(p=>p.profileId===id).forEach(p=>{delete p.profileId;});
      const saved=savePlayers();closeModal();render('mode-0');if(saved)toast('Игрок удалён из сохранённых.');return;
    }
    if(action==='avatar'){modalData.avatar=value;document.querySelectorAll('.avatar-picker button').forEach(b=>{b.classList.toggle('selected',b.dataset.value===value);b.setAttribute('aria-pressed',String(b.dataset.value===value));});return;}
    if(action==='toggle-letters'){$('letter-board').hidden=!$('letter-board').hidden;return;}
    if(action==='alphabet'){modalData.lang=modalData.lang==='ru'?'en':'ru';$('letter-board').innerHTML=lettersHTML(modalData.lang,!$('player-name').value.length);focusTo('alphabet|||');return;}
    if(action==='letter'){const input=$('player-name');if(value==='delete')input.value=Array.from(input.value).slice(0,-1).join('');else if(value==='clear')input.value='';else if(input.value.length<24)input.value+=value==='space'?' ':value;setNameKeyboardCase(!input.value.length);return;}
    if(action==='save-name'){
      const name=$('player-name').value.trim();if(!name){toast('Введите имя или оставьте «Игрок».');return;}
      const source=modalData.source;
      const p=source==='new-draft'||source==='new-game'?modalData.player:source==='draft'?draft.players[modalData.index]:source==='saved'?savedPlayers.find(p=>p.id===modalData.index):game.players.find(p=>p.id===modalData.index);
      p.name=name.slice(0,24);p.avatar=modalData.avatar;
      if(source==='saved'){
        draft.players.filter(player=>player.profileId===p.id).forEach(player=>{player.name=p.name;player.avatar=p.avatar;});
        savePlayers();
      }else rememberPlayer(p);
      if(source==='new-draft')draft.players.push(p);
      else if(source==='new-game'){game.players.push(p);persist();}
      else if(source==='game')persist();
      closeModal();render(returnFocus);return;
    }
    if(action==='start'){startMode(draft.mode,draft.mode==='survival'?draft.lives:draft.total);return;}
    if(action==='delete-game'){
      openModal('Удалить партию?','<p>Партия и её результаты будут удалены. Сохранённые игроки останутся.</p><div class="dialog-actions"><button data-action="close">Отмена</button><button class="danger" data-action="confirm-delete-game">Удалить партию</button></div>','confirm');return;
    }
    if(action==='confirm-delete-game'){
      if(!storage.setItem('darts.v2','null')){toast('Не удалось удалить партию. Проверьте память браузера.');return;}
      game=null;buffer='';historyExpanded=false;closeModal();render('mode-2');toast('Партия удалена.');return;
    }
    if(action==='resume'){enterGame();return;}
    if(action==='digit'){digit(value);return;}
    if(action==='submit'){if(game.mode==='survival'){const sector=Number(buffer);if(!/^\d{1,2}$/.test(buffer)||!(sector>=1&&sector<=20||sector===25||sector===50)){toast('Введите сектор от 1 до 20, 25 или 50.');return;}record(sector,'hit',hitMultiplier);return;}if(buffer===''){toast('Введите очки или укажите 0, если не было попаданий.');return;}if(!/^\d+(?:\+\d+){0,2}$/.test(buffer)){toast('Введите сумму до трёх бросков, например 12+8+24.');return;}record(buffer.split('+').reduce((sum,score)=>sum+Number(score),0),'score');return;}
    if(action==='multiply'){cycleSurvivalMultiplier();return;}
    if(action==='hit'){record(0,'hit');return;}
    if(action==='sector-miss'){record(0,'miss');return;}
    if(action==='undo'){if(!game.turns.length)return;G.undo(game);comment=idleComment('Пересчёт принят. Никто ничего не видел.');buffer='';hitMultiplier=1;persist();render(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit');toast('Ход отменён. Очередь возвращена игроку.');return;}
    if(action==='continue-round'){const queue=G.pendingFinish(game);if(!queue.length)return;game.finishingRound=true;game.activeId=queue[0];buffer='';persist();render(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit');announce(`Доигрываем до конца. Сейчас ходит ${game.players.find(p=>p.id===game.activeId).name}.`);return;}
    if(action==='history'){historyExpanded=!historyExpanded;render(token(button));return;}
    if(action==='skip'){skipPlayer();return;}
    if(action==='edit-turn'){const t=game.turns[index];if(game.mode==='x01')numberDialog('Исправить ход',t.kind==='skip'?'':t.score,'edit',{index});else if(game.mode==='survival')numberDialog('Исправить сектор',t.kind==='skip'?'':t.score,'survival-edit',{index});else if(['skip','visit'].includes(t.kind))numberDialog('Доиграть пропущенный подход',t.kind==='skip'?'':t.score,'sector-visit',{index});else openModal('Исправить ход','<p>Что произошло в этот момент?</p><div class="dialog-actions"><button data-action="edit-sector" data-value="miss">Передача хода</button><button class="primary" data-action="edit-sector" data-value="hit">Попадание</button></div>','edit',{index});return;}
    if(action==='edit-sector'||action==='edit-bust'){G.edit(game,modalData.index,0,action==='edit-bust'?'bust':value);persist();closeModal();render(returnFocus);return;}
    if(action==='save-number'){
      const text=$('dialog-number').value,number=Number(text);
      if(!text||!/^\d+$/.test(text)||!Number.isInteger(number)){toast('Введите целое число.');return;}
      if(modalType==='x01-start-total'){
        if(number<1||number>9999){toast('Стартовый счёт: от 1 до 9999.');return;}
        if(!storage.setItem(x01StartTotalKey,String(number))){toast('Не удалось сохранить стартовый счёт. Проверьте память браузера.');return;}
        draft.total=number;
      }else if(modalType==='custom-lives'){
        if(number<1||number>9999){toast('Количество жизней: от 1 до 9999.');return;}
        if(!storage.setItem(survivalLivesKey,String(number))){toast('Не удалось сохранить количество жизней. Проверьте память браузера.');return;}
        draft.lives=number;
      }else if(modalType==='survival-throws'){
        if(number<1||number>3){toast('Количество бросков за ход: от 1 до 3.');return;}
        if(!storage.setItem(survivalThrowsKey,String(number))){toast('Не удалось сохранить настройку. Проверьте память браузера.');return;}
        survivalThrowsPerTurn=number;
      }else{
        try{G.edit(game,modalData.index,number,modalType==='sector-visit'?'visit':modalType==='survival-edit'?'hit':'score');persist();}
        catch(e){toast(e.message);return;}
      }
      const returnToMode=['custom-lives','x01-start-total'].includes(modalType)?modalData.returnToMode:null;
      closeModal();if(returnToMode)openModeSetup(returnToMode);else render(returnFocus);return;
    }
    if(action==='match-menu'){openModal('Меню партии',`<div class="menu-stack">${G.winner(game)?'<button data-action="match-card">Карточка матча ↗</button>':''}<button data-action="add-match-player">＋ Добавить игрока</button><button data-action="restart">↶ Начать эту партию заново</button><button data-action="home">← Выбрать другую игру</button></div>`,'match-menu');return;}
    if(action==='add-match-player'){if(game.mode==='survival'&&game.players.length>=20){toast('В «Выбивании» может быть не больше 20 игроков.');return;}const index=game.players.length,p={id:'p'+Date.now().toString(36),name:'Игрок '+(index+1),avatar:G.AVATARS[index%G.AVATARS.length],start:0};if(game.mode==='survival')p.sector=randomSurvivalSector(game.players);nameDialog(p.id,'new-game',p);return;}
    if(action==='shuffle-players'){if(game.turns.length||G.winner(game)){toast('Перемешивание доступно только до первого хода.');return;}if(game.players.length>1){const original=game.players.map(p=>p.id);do{for(let i=game.players.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[game.players[i],game.players[j]]=[game.players[j],game.players[i]];}}while(game.players.every((p,i)=>p.id===original[i]));game.activeId=game.players[0].id;comment=idleComment('',game.players[0].name);persist();render(token(button));announce('Первым ходит '+game.players[0].name);}return;}
    if(action==='player-menu'){const p=game.players.find(p=>p.id===player),cannotRemove=game.players.length===1||game.mode==='survival'&&game.players.length<=2&&!G.winner(game);openModal(p.name,`<div class="menu-stack"><button data-action="rename" data-player="${player}">✎ Имя и аватар</button><button data-action="move" data-player="${player}" data-value="-1" ${game.players[0].id===player?'disabled':''}>← Раньше в очереди</button><button data-action="move" data-player="${player}" data-value="1" ${game.players[game.players.length-1].id===player?'disabled':''}>Позже в очереди →</button><button class="danger" data-action="remove-player" data-player="${player}" ${cannotRemove?'disabled':''}>Убрать игрока из партии</button></div>`,'player-menu',{player});return;}
    if(action==='rename'){nameDialog(player,'game');return;}
    if(action==='move'){const from=game.players.findIndex(p=>p.id===player),to=from+Number(value);if(to>=0&&to<game.players.length){game.players.splice(to,0,game.players.splice(from,1)[0]);if(!game.turns.length&&!G.winner(game)){game.activeId=game.players[0].id;comment=idleComment('',game.players[0].name);}}persist();closeModal();render(returnFocus);return;}
    if(action==='remove-player'){const p=game.players.find(p=>p.id===player);confirmAction('Убрать игрока?',`Результаты ${p.name} будут удалены из этой партии.`,'confirm-remove');modalData={player};return;}
    if(action==='confirm-remove'){const id=modalData.player;if(game.players.length>1&&!(game.mode==='survival'&&game.players.length<=2&&!G.winner(game))){const next=game.players[(game.players.findIndex(p=>p.id===id)+1)%game.players.length].id;game.players=game.players.filter(p=>p.id!==id);game.turns=game.turns.filter(t=>t.playerId!==id);if(game.activeId===id)game.activeId=next;G.reconcileFinish(game);persist();}closeModal();render(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit');return;}
    if(action==='restart'){confirmAction('Начать заново?','Очки и история этой партии будут сброшены. Состав игроков сохранится.','confirm-restart');return;}
    if(action==='rematch'||action==='confirm-restart'){const old=game;game=createGame(old.mode,old.total,old.players,old.mode==='survival'?(old.throwsPerTurn||1):undefined,old.survivalRules);comment=idleComment('Реванш? Вот это я понимаю — характер.');buffer='';hitMultiplier=1;persist();if(!$('modal').hidden)closeModal();render(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit');return;}
  }
  document.addEventListener('click',event=>{const b=event.target.closest('button[data-action]');if(b&&!b.disabled)handleAction(b);});
  document.addEventListener('input',event=>{if(event.target.id==='score-input'){let value='';for(const char of event.target.value){if(/\d/.test(char)&&value.length<11)value+=char;else if(char==='+'&&/\d$/.test(value)&&value.split('+').length<3&&value.length<11)value+=char;}event.target.value=value;buffer=value;updateCheckoutHelper();}  if(event.target.id==='dialog-number')event.target.value=event.target.value.replace(/\D/g,'').slice(0,['custom','custom-lives','x01-start-total'].includes(modalType)?4:3);if(event.target.matches('[data-survival-sector]')){event.target.value=event.target.value.replace(/\D/g,'').slice(0,2);updateSurvivalSectorValidation();}});
  function moveFocus(direction) {
    const scope=$('modal').hidden?document:$('modal'),list=controls(scope);
    const current=document.activeElement;
    if(!list.includes(current)){focusTo(view==='game'?(game.mode==='x01'||game.mode==='survival'?'key-five':'sector-hit'):'mode-0');return;}
    const rect=current.getBoundingClientRect(),cx=(rect.left+rect.right)/2,cy=(rect.top+rect.bottom)/2;
    const horizontal=direction==='ArrowLeft'||direction==='ArrowRight';
    const sign=direction==='ArrowRight'||direction==='ArrowDown'?1:-1;
    let best=null,bestScore=Infinity;
    list.forEach(el=>{if(el===current)return;const r=el.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,forward=(horizontal?x-cx:y-cy)*sign,side=Math.abs(horizontal?y-cy:x-cx);if(forward<4)return;
      const overlap=horizontal?r.bottom>rect.top+3&&r.top<rect.bottom-3:r.right>rect.left+3&&r.left<rect.right-3;
      const score=forward+(overlap?side*.15:side*2.5+1000);if(score<bestScore){best=el;bestScore=score;}});
    if(best){best.focus({preventScroll:true});best.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
  function back() {if(!$('modal').hidden)closeModal();else if(view==='help')closeHelp();else if(view==='settings'){if(settingsPage==='main')closeSettings();else backSettingsPage();}else if(view==='game'){if(buffer){buffer='';if($('score-input'))$('score-input').value='';}else goHome();}}
  window.addEventListener('popstate',event=>{
    if(leavingGameHistory){leavingGameHistory=false;return;}
    if(leavingHelpHistory){leavingHelpHistory=false;closeHelp(true);return;}
    if(leavingSettingsHistory){leavingSettingsHistory=false;closeSettings(true);return;}
    if(view==='settings'){
      if(!$('modal').hidden){closeModal();pushSettingsHistory(settingsHistoryPage,settingsHistoryDepth);return;}
      if(event.state&&event.state.dartsSettings){
        settingsHistoryEntry=true;
        settingsHistoryDepth=event.state.settingsDepth||1;
        settingsHistoryPage=event.state.settingsPage||'main';
        settingsPage=settingsHistoryPage;
        if(settingsPage==='main'){settingsDraftRanges=[];settingsPickerIndex=-1;}
        const focus=settingsPendingFocus;settingsPendingFocus='';
        render(focus||undefined,false);
        requestAnimationFrame(()=>window.scrollTo(0,settingsPage==='ranges'?settingsRangesScroll:0));
      }else closeSettings(true);
      return;
    }
    if(view==='help'){
      if(!$('modal').hidden){closeModal();pushHelpHistory();}
      else closeHelp(true);
      return;
    }
    if(view==='game'&&gameHistoryEntry){
      gameHistoryEntry=false;
      if(!$('modal').hidden||buffer){
        try { window.history.pushState({dartsGame:true},'');gameHistoryEntry=true; }
        catch(error) { console.warn('Не удалось восстановить историю партии.',error); }
        back();
      }else goHome(true);
    }else if(view==='home'&&game&&event.state&&event.state.dartsGame){
      gameHistoryEntry=true;enterGame(false);
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    if(isSurvivalMultiplierKey(event)&&$('modal').hidden&&view==='game'&&game&&game.mode==='survival'&&!G.winner(game)){
      event.preventDefault();if(!event.repeat)cycleSurvivalMultiplier();return;
    }
    const map={4:'BrowserBack',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',13:'Enter',27:'Escape',166:'BrowserBack',10009:'BrowserBack',461:'BrowserBack'};
    const numberEntry=($('modal').hidden&&view==='game'&&game&&(game.mode==='x01'||game.mode==='survival')&&!!$('score-input'))||['custom','edit','sector-visit','survival-edit'].includes(modalType)||(modalType==='survival-sectors'&&event.target.matches('[data-survival-sector]'));
    const numpadCodes={45:'0',35:'1',40:'2',34:'3',37:'4',12:'5',39:'6',36:'7',38:'8',33:'9'};
    let numpadDigit=null;
    if(numberEntry){
      if(/^Numpad[0-9]$/.test(event.code))numpadDigit=event.code.slice(-1);
      else if(event.keyCode>=96&&event.keyCode<=105)numpadDigit=String(event.keyCode-96);
      else if(event.location===3)numpadDigit=numpadCodes[event.keyCode]||null;
    }
    const zero=event.key==='0'||event.code==='Numpad0'||event.keyCode===96||(event.keyCode===45&&event.location===3)||
      (event.keyCode===48&&(!event.key||event.key==='Unidentified'));
    const numpadEnter=event.code==='NumpadEnter'||(event.location===3&&(event.keyCode===13||event.keyCode===108));
    const decimal=event.code==='NumpadDecimal'||event.code==='NumpadComma'||
      (event.location===3&&(event.keyCode===110||event.keyCode===46))||
      event.key==='.'||event.key===','||event.key==='Decimal';
    const key=numpadEnter||event.key==='Enter'?'Enter':numpadDigit!==null?numpadDigit:zero?'0':map[event.keyCode]||event.key||'';
    const input=event.target.tagName==='INPUT';
    const editing=input&&!event.target.readOnly;
    if(key==='Tab'&&!$('modal').hidden){const list=controls($('modal')),i=list.indexOf(document.activeElement);if(event.shiftKey&&i<=0){event.preventDefault();list[list.length-1].focus();}else if(!event.shiftKey&&i===list.length-1){event.preventDefault();list[0].focus();}return;}
    if(key==='Escape'||key==='BrowserBack'||key==='GoBack'||key==='Back'){event.preventDefault();if(!event.repeat)back();return;}
    if(key==='Backspace'&&!input&&view==='game'&&$('modal').hidden&&!buffer){event.preventDefault();if(!event.repeat)back();return;}
    if((decimal||key==='Enter') && event.target.id!=='update-reload' && $('modal').hidden && view==='game' && game && game.mode==='sectors' && (!G.winner(game)||game.finishingRound&&!G.finished(game))){
      event.preventDefault();if(!event.repeat){if(decimal)skipPlayer();else record(0,'hit');}return;
    }
    if(decimal && event.target.id!=='update-reload' && $('modal').hidden && view==='game' && game && game.mode==='survival' && !G.winner(game)){
      event.preventDefault();if(!event.repeat)skipPlayer();return;
    }
    if(decimal && event.target.id!=='update-reload' && $('modal').hidden && view==='game' && game && game.mode==='x01' && (!G.winner(game)||game.finishingRound&&!G.finished(game))){
      event.preventDefault();if(!event.repeat)skipPlayer();return;
    }
    if((event.target.id==='player-name' && event.target.readOnly && (key==='Backspace'||key==='Delete'||Array.from(key).length===1)) ||
       (['score-input','dialog-number'].includes(event.target.id) && (key==='Backspace'||key==='Delete'||/^\d$/.test(key)||(event.target.id==='score-input'&&key==='+')))) {
      editReadOnlyInput(event.target,key);
      event.preventDefault();return;
    }
    if(key.indexOf('Arrow')===0){if(editing&&(key==='ArrowLeft'||key==='ArrowRight'))return;event.preventDefault();document.documentElement.classList.add('remote-navigation');moveFocus(key);return;}
    if(key==='Enter'){
      if(event.repeat){event.preventDefault();return;}
      if(numpadEnter&&numberEntry&&$('modal').hidden&&buffer&&event.target.id!=='update-reload'){
        event.preventDefault();handleAction($('submit-score'));return;
      }
      if(input){event.preventDefault();if(event.target.id==='player-name')handleAction(document.querySelector('[data-action="save-name"]'));else if(event.target.id==='dialog-number')handleAction(document.querySelector('[data-action="save-number"]'));else if(event.target.id==='score-input')handleAction($('submit-score'));return;}
      if(event.key!=='Enter'&&event.target.tagName==='BUTTON'){event.preventDefault();event.target.click();}return;
    }
    if(editing)return;
    if(/^\d$/.test(key)&&(($('modal').hidden&&view==='game'&&$('score-input'))||['custom','x01-start-total','edit','sector-visit'].includes(modalType))){event.preventDefault();digit(key);const target=$('modal').hidden?$('score-input'):$('dialog-number');if(target)target.focus();return;}
    if(key==='Backspace'&&(($('modal').hidden&&view==='game')||['custom','x01-start-total','edit','sector-visit'].includes(modalType))){event.preventDefault();digit('delete');}
  });
  document.addEventListener('pointerdown',()=>document.documentElement.classList.remove('remote-navigation'));
  document.addEventListener('keydown',scheduleRemote);
  document.addEventListener('input',scheduleRemote);
  window.addEventListener('popstate',scheduleRemote);
  // Preserve current state before the browser or the device goes into the background.
  document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
  applyTheme();render();if(game)persist();if(playerStorageError)toast('Не удалось загрузить или сохранить список игроков. Проверьте память браузера.');
  else if(legacyPlayersError)toast('Не удалось перенести игроков из предыдущей версии. Проверьте данные и память браузера.');
  if(showWelcome)showReleaseWelcome();
  else if(welcomeStorageError){toast('Не удалось сохранить настройки в памяти браузера.');welcomeStorageError=false;}
  if('serviceWorker' in navigator && (location.protocol==='https:'||['localhost','127.0.0.1','::1'].includes(location.hostname))) {
    let registration, reloading = false, controller = navigator.serviceWorker.controller;
    const controlsRegistration = () => registration && registration.active && navigator.serviceWorker.controller &&
      navigator.serviceWorker.controller.scriptURL === registration.active.scriptURL;
    const notice = $('update-notice');
    const showUpdate = () => { notice.hidden = false; };
    $('update-reload').addEventListener('click', () => {
      if ((view === 'home' || buffer || !$('modal').hidden) && !window.confirm('Незавершённый ввод будет потерян. Перезагрузить приложение?')) return;
      if (!persist()) return;
      if (registration && registration.waiting) {
        reloading = true;
        registration.waiting.postMessage({type:'skipWaiting'});
      } else location.reload();
    });
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if (reloading) location.reload();
      else if (controller && navigator.serviceWorker.controller && controller.scriptURL === navigator.serviceWorker.controller.scriptURL) showUpdate();
      controller = navigator.serviceWorker.controller;
    });
    if(location.pathname.startsWith('/app/')) {
      navigator.serviceWorker.register('../sw.js',{updateViaCache:'none'})
        .catch(error=>console.error('Не удалось подготовить предыдущую версию:',error));
    }
    navigator.serviceWorker.register(location.pathname.startsWith('/app/')?'./sw.js':'../sw.js',{updateViaCache:'none'})
      .then(reg => {
        registration = reg;
        const check = () => reg.update().catch(error=>console.error('Не удалось проверить обновление:',error));
        if (reg.waiting && controlsRegistration()) showUpdate();
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (worker) worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && controlsRegistration()) showUpdate();
          });
        });
        check();
        setInterval(check, 60000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      })
      .catch(error=>console.error('Не удалось обновить приложение:',error));
  }
})();
