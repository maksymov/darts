(function () {
  'use strict';
  const status = document.getElementById('status');
  const content = document.getElementById('content');
  const message = document.getElementById('message');
  const token = location.hash.slice(1);
  const idKey = 'darts.remote.' + token;
  let phoneId;
  try {
    phoneId = sessionStorage.getItem(idKey);
    if (!phoneId) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      phoneId = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(idKey, phoneId);
    }
  } catch (error) {
    status.textContent = 'Не удалось сохранить подключение в браузере.';
    console.error(error);
    return;
  }
  let socket, state = null, pending = false, stopped = false, retry, editing = null, pendingEdit = false, inputForm = null, pendingForm = null;
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function button(action, text, value, extra) {
    return `<button data-action="${action}"${value === undefined ? '' : ` data-value="${esc(value)}"`} ${extra || ''}>${esc(text)}</button>`;
  }
  function inputFormHTML(type) {
    if (!inputForm || inputForm.type !== type || inputForm.view !== state.view) return '';
    const fields = type === 'player'
      ? `<label for="new-player-name">Имя игрока</label><input id="new-player-name" maxlength="24" autocomplete="off" value="${esc(inputForm.name)}" required><span>Аватар</span><div class="avatar-options" role="group" aria-label="Выберите аватар">${state.avatars.map(avatar=>button('choose-avatar',avatar,avatar,`type="button" class="${avatar===inputForm.avatar?'selected':''}" aria-label="Аватар ${esc(avatar)}" aria-pressed="${avatar===inputForm.avatar}"`)).join('')}</div>`
      : `<label for="custom-total">Стартовый счёт от 1 до 9999</label><input id="custom-total" type="number" inputmode="numeric" min="1" max="9999" step="1" value="${esc(inputForm.total)}" required>`;
    return `<form id="input-form" class="input-form stack">${fields}<div class="edit-actions"><button type="button" data-action="cancel-input">Отмена</button><button type="submit" class="primary">${type==='player'?'Добавить':'Выбрать'}</button></div></form>`;
  }
  function historyHTML() {
    const history=state.history;
    if (!history) return '';
    const cell=(turn,label)=>turn?button('edit-turn',turn.label,turn.index,`aria-label="Изменить: ${esc(label)}, ${esc(turn.label)}"`):'—';
    const table=history.mode==='x01'
      ? `<table><thead><tr><th>Круг</th>${history.players.map(p=>`<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${history.rows.map(row=>`<tr><th>${row.round}</th>${row.cells.map((t,i)=>`<td>${cell(t,history.players[i].name)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : `<table><thead><tr><th>№</th><th>Игрок</th><th>Событие</th></tr></thead><tbody>${history.rows.map(t=>`<tr><th>${t.index+1}</th><td>${esc(t.player)}</td><td>${cell(t,t.player)}</td></tr>`).join('')}</tbody></table>`;
    const skipped=state.skipped.length?`<p class="skip-count">${state.skipped.map(p=>`${esc(p.name)}: ${p.count}`).join(' · ')} — пропущено подходов. Нажмите на пропуск, чтобы доиграть.</p>`:'';
    let form='';
    if (editing) {
      const stale=editing.revision!==state.revision;
      const options=editing.mode==='sectors'&&!['skip','visit'].includes(editing.kind);
      form=`<form id="edit-form" class="edit-form stack"><strong>Изменить результат: ${esc(editing.label)}</strong>${stale?'<p>Состояние на телевизоре изменилось. Отмените и выберите ход заново.</p>':''}${options?`<label for="edit-value">Событие</label><select id="edit-value"><option value="hit" ${editing.value==='hit'?'selected':''}>Попадание</option><option value="miss" ${editing.value==='miss'?'selected':''}>Передача хода</option></select>`:`<label for="edit-value">${editing.mode==='sectors'?'Дополнительно закрыто целей за пропущенный подход (0 — ни одной)':'Очки за ход (0–180)'}</label><input id="edit-value" type="number" inputmode="numeric" min="0" max="${editing.mode==='sectors'?22:180}" step="1" value="${esc(editing.value)}" required>`}<div class="edit-actions"><button type="button" data-action="cancel-edit">Отмена</button><button type="submit" class="primary" ${stale?'disabled':''}>Сохранить</button></div>${editing.mode==='x01'?`<button type="button" data-action="edit-bust" ${stale?'disabled':''}>Отметить перебор</button>`:''}</form>`;
    }
    return `<section class="panel stack history"><h2>История результатов</h2>${skipped}${form}${history.rows.length?`<div class="history-scroll">${table}</div>`:'<p>Ходов пока нет.</p>'}</section>`;
  }
  function render() {
    if (!state) { content.innerHTML = '<p>Ожидаем телевизор…</p>'; return; }
    if (state.confirmStart) {
      content.innerHTML = `<section class="panel stack"><h1>Начать новую партию?</h1><p>Незавершённая партия на телевизоре будет заменена.</p>${button('confirm-start','Да, начать',undefined,'class="primary"')}${button('close','Отмена')}</section>`;
    } else if (state.blocked) {
      content.innerHTML = '<p>На телевизоре открыто окно. Закройте его, чтобы продолжить.</p>';
    } else if (state.view === 'home') {
      const d = state.draft;
      const supportsSetup = Array.isArray(state.avatars);
      const modes = [['sectors',501,'◎','По секторам'],['x01',301,'301','Быстрая партия'],['x01',501,'501','Классика']];
      content.innerHTML = `<div class="stack setup"><h1>Новая игра</h1><h2><span class="step-number">01</span> Во что играем?</h2><div class="modes">${modes.map(([mode,total,symbol,label])=>{const selected=d.mode===mode&&(mode==='sectors'||d.total===total);return `<button class="mode-card ${selected?'selected':''}" data-action="mode" data-value="${mode}:${total}" aria-pressed="${selected}"><span class="mode-symbol">${symbol}</span><strong>${label}</strong></button>`;}).join('')}</div>
        ${supportsSetup?button('open-total',`Свой стартовый счёт${d.mode==='x01'&&![301,501].includes(d.total)?': '+d.total:''}`)+inputFormHTML('total'):'<p>Для добавления игроков и своего счёта обновите приложение на телевизоре.</p>'}
        <h2><span class="step-number">02</span> Кто у мишени?</h2><section class="panel stack"><div class="roster-heading">В игре · ${d.players.length}</div><div class="list">${d.players.map((p,i)=>`<div class="row"><span class="player-name"><span class="avatar" aria-hidden="true">${esc(p.avatar)}</span><span>${esc(p.name)}</span></span>${button('remove-draft','×',i,`aria-label="Убрать ${esc(p.name)} из игры" ${d.players.length===1?'disabled':''}`)}</div>`).join('')}</div>
        ${state.available.length?`<h3>Добавить с телевизора</h3><div class="list">${state.available.map(p=>`<div class="row"><span class="player-name"><span class="avatar" aria-hidden="true">${esc(p.avatar)}</span><span>${esc(p.name)}</span></span>${button('select-saved','＋',p.id,`aria-label="Добавить ${esc(p.name)}"`)}</div>`).join('')}</div>`:''}
        ${supportsSetup?button('open-player','＋ Новый игрок')+inputFormHTML('player'):''}
        ${button('start','Начать игру ↗',undefined,'class="primary"')}${state.hasGame?button('resume','Продолжить текущую партию'):''}</section></div>`;
    } else if (state.view === 'game') {
      const visitActions = `<div class="visit-actions">${button('skip','. Пропуск',undefined,'class="quiet-button"')}${button('undo','Отменить ход',undefined,`class="quiet-button" ${state.canUndo?'':'disabled'}`)}</div>`;
      if (state.finished) {
        content.innerHTML = `<section class="panel stack"><h1>Партия завершена</h1><p>${esc(state.finished)}${(state.skipped||[]).length?' Результат предварительный до заполнения пропусков.':''}</p>${state.canContinue?button('continue-round','Доиграть до конца',undefined,'class="primary"'):''}${state.canUndo?button('undo','Отменить ход'):''}${button('home','К выбору игры')}</section>`;
      } else if (state.mode === 'x01') {
        content.innerHTML = `<div class="panel stack controller"><div class="hint"><span>Ход · ${esc(state.active)}</span><span>Остаток · ${esc(state.remaining)}</span><strong>${esc(state.hint)}</strong><small>${esc(state.finishMode)}</small></div><div class="controller-heading"><strong>Ход: ${esc(state.active)}</strong><span>3 дротика</span></div><div class="score"><span>Очки<br>за ход</span><strong>${esc(state.buffer || '—')}</strong></div><div class="keypad">${['1','2','3','4','5','6','7','8','9','plus','0','delete'].map(v=>button('digit',v==='plus'?'+':v==='delete'?'⌫':v,v,v==='delete'?'aria-label="Удалить последнюю цифру"':'')).join('')}</div>${button('submit','Записать ход →',undefined,'class="primary"')}${visitActions}${button('home','← К выбору игры',undefined,'class="quiet-button"')}</div>`;
      } else {
        content.innerHTML = `<div class="panel stack controller"><div class="controller-heading"><strong>Ход: ${esc(state.active)}</strong><span>По секторам</span></div><div class="hint"><span>Ваша цель</span><strong>Цель: ${esc(state.target)}</strong></div>${button('hit','✓ Попал!',undefined,'class="primary"')}${button('sector-miss','Передать ход →')}${visitActions}${button('home','← К выбору игры',undefined,'class="quiet-button"')}</div>`;
      }
      if (!state.finished && Array.isArray(state.avatars)) content.innerHTML += `<section class="panel stack player-entry">${button('open-player','＋ Добавить игрока')}${inputFormHTML('player')}</section>`;
      content.innerHTML += historyHTML();
    } else content.innerHTML = '<p>Вернитесь к игре или выбору партии на телевизоре.</p>';
    if (pending || !socket || socket.readyState !== WebSocket.OPEN) {
      content.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
    }
  }
  function connect() {
    if (stopped) return;
    status.textContent = 'Подключаемся…';
    socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    socket.onopen = () => socket.send(JSON.stringify({type:'join',role:'phone',token,phoneId}));
    socket.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === 'expired' || data.type === 'occupied') {
        stopped = true;
        status.textContent = data.type === 'occupied' ? 'Уже подключён другой телефон.' : 'Подключение истекло. Отсканируйте новый QR-код.';
        socket.close(); state = null; render(); return;
      }
      if (data.type === 'joined' || data.type === 'peer') {
        const connected = data.type === 'joined' ? data.peer : data.connected;
        status.textContent = connected ? 'Телевизор подключён' : 'Ждём телевизор…';
        if (connected) socket.send(JSON.stringify({type:'sync'}));
        else { state = null; pending = false; render(); }
      }
      if (data.type === 'state' || data.type === 'result') {
        if (data.type === 'result') {
          pending = false; message.textContent = data.error || '';
          if (pendingEdit && !data.error) editing = null;
          if (pendingForm && (!data.error || (pendingForm.type === 'player' && data.state.view === pendingForm.view &&
              (pendingForm.view === 'home' ? data.state.draft.players.length : data.state.history.players.length) > pendingForm.count))) inputForm = null;
          pendingEdit = false; pendingForm = null;
        }
        if (data.type === 'state' && state && data.state.revision === state.revision) { state = data.state; return; }
        state = data.state;
        if (inputForm && inputForm.view !== state.view) inputForm = null;
        render();
      }
    };
    socket.onclose = () => {
      if (pending) message.textContent = 'Связь прервалась во время действия. После переподключения проверьте состояние игры и список игроков.';
      pending = false; pendingForm = null; state = null; render();
      if (!stopped) { status.textContent = 'Связь потеряна. Переподключаемся…'; retry = setTimeout(connect, 2000); }
    };
    socket.onerror = () => { status.textContent = 'Ошибка связи с сервером.'; };
  }
  function send(action,value,index) {
    pending = true; pendingEdit = action === 'edit-score'; message.textContent = '';
    socket.send(JSON.stringify({type:'command',action,value,index,revision:state.revision}));
    render();
  }
  content.addEventListener('click', event => {
    const b = event.target.closest('button[data-action]');
    if (!b || b.disabled || pending || !state || socket.readyState !== WebSocket.OPEN) return;
    if (b.dataset.action === 'edit-turn') {
      const index=Number(b.dataset.value),history=state.history;
      const turn=history.mode==='x01'?history.rows.flatMap(row=>row.cells).find(t=>t&&t.index===index):history.rows.find(t=>t.index===index);
      if (!turn) return;
      editing={index,revision:state.revision,kind:turn.kind,mode:history.mode,label:turn.label,value:turn.kind==='skip'?'':history.mode==='sectors'&&!['skip','visit'].includes(turn.kind)?turn.kind:String(turn.score)};
      render();return;
    }
    if (b.dataset.action === 'cancel-edit') { editing=null;render();return; }
    if (b.dataset.action === 'edit-bust') { if(editing&&editing.revision===state.revision)send('edit-score','bust',editing.index);return; }
    if (b.dataset.action === 'open-player') {
      inputForm={type:'player',view:state.view,name:'',avatar:state.avatars[0]};render();document.getElementById('new-player-name').focus();return;
    }
    if (b.dataset.action === 'open-total') {
      inputForm={type:'total',view:state.view,total:String(state.draft.total)};render();document.getElementById('custom-total').focus();return;
    }
    if (b.dataset.action === 'cancel-input') { inputForm=null;render();return; }
    if (b.dataset.action === 'choose-avatar') { inputForm.avatar=b.dataset.value;render();return; }
    if (b.dataset.action === 'home' && state.buffer && !confirm('Несохранённый ввод будет очищен. Вернуться к выбору игры?')) return;
    send(b.dataset.action,b.dataset.value);
  });
  content.addEventListener('input',event=>{
    if(editing&&event.target.id==='edit-value')editing.value=event.target.value;
    if(inputForm&&event.target.id==='new-player-name')inputForm.name=event.target.value;
    if(inputForm&&event.target.id==='custom-total')inputForm.total=event.target.value;
  });
  content.addEventListener('change',event=>{if(editing&&event.target.id==='edit-value')editing.value=event.target.value;});
  content.addEventListener('submit',event=>{
    if(event.target.id==='edit-form') {
      event.preventDefault();
      if(!editing||pending||editing.revision!==state.revision)return;
      send('edit-score',editing.value,editing.index);
    } else if(event.target.id==='input-form') {
      event.preventDefault();
      if(!inputForm||pending||!state||socket.readyState!==WebSocket.OPEN)return;
      pendingForm={type:inputForm.type,view:state.view,count:state.view==='home'?state.draft.players.length:state.history.players.length};
      if(inputForm.type==='player') send('add-player',{name:inputForm.name,avatar:inputForm.avatar});
      else send('custom-total',inputForm.total);
    }
  });
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
    stopped = true; status.textContent = 'Нет ссылки подключения. Отсканируйте QR-код на телевизоре.';
  } else connect();
  window.addEventListener('pagehide', () => { clearTimeout(retry); if (socket) socket.close(); });
})();
