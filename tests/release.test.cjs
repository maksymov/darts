const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const G = require('../app/static/game.js');

async function run() {
  let count = 0;
  const check = async (name, fn) => { await fn(); count++; };
  const html = fs.readFileSync('index.html', 'utf8');
  const appHtml = fs.readFileSync('app/index.html', 'utf8');
  const startup = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];

  await check('Score-icon logic loads before the interface from both entry points', () => {
    for (const entry of [html,appHtml]) {
      const scoreIconsScript = entry.indexOf('static/score-icons.js');
      const appScript = entry.indexOf('static/script.js');
      assert.ok(scoreIconsScript >= 0 && scoreIconsScript < appScript);
    }
    assert.match(fs.readFileSync('sw.js', 'utf8'), /'\/app\/static\/score-icons\.js'/);
    assert.match(fs.readFileSync('app/sw.js', 'utf8'), /'\.\/static\/score-icons\.js'/);
  });

  await check('Emoji choices use a picker instead of freeform inputs or a dropdown', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    assert.match(appScript, /data-action="score-icons-pick"/);
    assert.match(appScript, /score-icon-picker-grid/);
    assert.doesNotMatch(appScript, /data-score-icon-preset|data-score-icon-emoji/);
  });

  await check('Phone remote control button uses a monochrome SVG icon', () => {
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    for (const entry of [html,appHtml]) {
      const remoteButton = entry.match(/<button class="icon-button" data-action="remote-connect"[^>]*>[\s\S]*?<\/button>/)?.[0];
      assert.ok(remoteButton);
      assert.match(remoteButton, /aria-label="Подключить телефон"/);
      assert.match(remoteButton, /<svg viewBox="0 0 24 24"[^>]*stroke="currentColor"/);
      assert.doesNotMatch(remoteButton, /📱/);
    }
    assert.match(appScript, /const remoteButton = '<button[^;]+<svg viewBox="0 0 24 24"[^>]*stroke="currentColor"/);
    assert.doesNotMatch(appScript, /нажмите 📱/);
    assert.match(appStyle, /\.header-actions \.icon-button\{display:grid;place-items:center\}/);
    assert.match(appStyle, /\.header-actions \.icon-button svg\{width:22px;height:22px\}/);
    assert.match(appStyle, /\.icon-button\[data-action=remote-connect\]\{display:grid;place-items:center\}/);
    assert.match(appStyle, /\.icon-button\[data-action=remote-connect\] svg\{width:22px;height:22px\}/);
  });

  await check('Full help covers both game modes, settings and controls', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const help = appScript.slice(appScript.indexOf('function helpHTML()'), appScript.indexOf('function pushHelpHistory()'));
    assert.match(help, /class="help-page"/);
    assert.doesNotMatch(help, /openModal\(/);
    for (const topic of ['Начало партии','<h3>X01</h3>','По секторам','Карточки, статистика','Настройки и комментатор','Управление','Сохранение и обновления','data-action="numpad-help"']) {
      assert.ok(help.includes(topic), `Missing help topic: ${topic}`);
    }
  });

  await check('Mode cards open remembered per-mode setup dialogs', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const home = appScript.slice(appScript.indexOf('function homeHTML()'), appScript.indexOf('function gameHTML()'));
    const setup = appScript.slice(appScript.indexOf('function modeSetupHTML('), appScript.indexOf('function settingsHTML()'));
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    const remoteScript = fs.readFileSync('remote/remote.js', 'utf8');
    const remoteStyle = fs.readFileSync('remote/remote.css', 'utf8');
    const remoteMain = fs.readFileSync('remote/main.py', 'utf8');
    const appWorker = fs.readFileSync('app/sw.js', 'utf8');
    const releaseWorker = fs.readFileSync('sw.js', 'utf8');
    assert.match(home, /title:'X01'/);
    assert.match(home, /class="knockout-mode-icon"/);
    assert.match(remoteScript, /class="knockout-mode-icon"/);
    assert.match(home, /src="\.\/static\/img\/knockout-pins\.png\?v=2"/);
    assert.match(remoteScript, /src="\/assets\/knockout-pins\.png\?v=2"/);
    assert.match(remoteMain, /"knockout-pins\.png"/);
    assert.match(appWorker, /\.\/static\/img\/knockout-pins\.png\?v=2/);
    assert.match(releaseWorker, /\/app\/static\/img\/knockout-pins\.png\?v=2/);
    assert.ok(fs.existsSync('app/static/img/knockout-pins.png'));
    assert.ok(fs.existsSync('remote/knockout-pins.png'));
    assert.match(appStyle, /\.mode-symbol \.knockout-mode-icon/);
    assert.match(remoteStyle, /\.mode-symbol \.knockout-mode-icon/);
    assert.match(home, /src="\.\/static\/img\/sector-stack\.png\?v=1"/);
    assert.match(remoteScript, /src="\/assets\/sector-stack\.png\?v=1"/);
    assert.match(remoteMain, /"sector-stack\.png"/);
    assert.match(appWorker, /\.\/static\/img\/sector-stack\.png\?v=1/);
    assert.match(releaseWorker, /\/app\/static\/img\/sector-stack\.png\?v=1/);
    assert.ok(fs.existsSync('app/static/img/sector-stack.png'));
    assert.ok(fs.existsSync('remote/sector-stack.png'));
    assert.match(home, /src="\.\/static\/img\/x01-logo\.png\?v=3"/);
    assert.match(remoteScript, /src="\/assets\/x01-logo\.png\?v=3"/);
    assert.match(remoteMain, /"x01-logo\.png"/);
    assert.match(appWorker, /\.\/static\/img\/x01-logo\.png\?v=3/);
    assert.match(releaseWorker, /\/app\/static\/img\/x01-logo\.png\?v=3/);
    assert.ok(fs.existsSync('app/static/img/x01-logo.png'));
    assert.ok(fs.existsSync('remote/x01-logo.png'));
    assert.match(appStyle, /\.mode-symbol \.sector-mode-icon,\.mode-symbol \.knockout-mode-icon\{[^}]*height:48px/);
    assert.match(appStyle, /\.mode-symbol \.x01-mode-icon\{[^}]*width:72px;height:36px/);
    assert.match(remoteStyle, /\.mode-symbol \.sector-mode-icon, \.mode-symbol \.knockout-mode-icon \{[^}]*height:\s*44px/);
    assert.match(remoteStyle, /\.mode-symbol \.x01-mode-icon \{[^}]*width:\s*64px; height:\s*32px/);
    assert.doesNotMatch(home, /Быстрая партия|Классика|Начать игру/);
    assert.doesNotMatch(home, /setup-preferences|data-action="mode-total"|data-action="mode-lives"|data-action="mode-throws"/);
    assert.match(setup, /data-action="mode-total"/);
    assert.match(setup, /data-action="mode-lives"/);
    assert.match(setup, /data-action="mode-throws"/);
    assert.match(setup, /data-action="mode-start"/);
    assert.match(setup, /data-action="mode-custom-total"/);
    assert.match(appScript, /modalType==='x01-start-total'/);
    assert.match(appScript, /Стартовый счёт: от 1 до 9999/);
    assert.match(appScript, /survivalThrowsPerTurn = .*: 3/);
    assert.match(appScript, /darts\.x01-start-total\.v1/);
    assert.match(appScript, /darts\.survival-start-lives\.v1/);
    assert.match(appScript, /if\(action==='mode'\)\{if\(value==='sectors'\)\{startMode\('sectors',501\);return;\}openModeSetup\(value\);return;\}/);
    assert.match(remoteScript, /b\.dataset\.action === 'open-mode-setup' && b\.dataset\.value === 'sectors'\) \{ send\('remote-start-mode','sectors:501'\);return; \}/);
    assert.match(appStyle, /\.mode-setup-backdrop\{align-items:flex-start;overflow:visible/);
    assert.match(appStyle, /\.tv \.mode-setup-dialog\{max-height:none;overflow:visible\}/);
    assert.match(remoteScript, /function modeSetupHTML\(/);
    assert.match(remoteScript, /data-action="open-mode-setup"/);
    assert.match(remoteScript, /Стартовый счёт \(1–9999\)/);
    assert.match(remoteScript, /inputForm\.type==='x01-total'\?'custom-total'/);
    assert.match(remoteScript, /button\('remote-start-mode','Начать игру'/);
    assert.doesNotMatch(remoteScript, /class="setup-options"/);
    assert.match(remoteStyle, /\.mode-setup-backdrop \{[^}]*overflow: visible/);
  });

  await check('Starting a new game replaces the previous match without a confirmation dialog', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const remoteScript = fs.readFileSync('remote/remote.js', 'utf8');
    const startMode = appScript.slice(appScript.indexOf('function startMode('), appScript.indexOf('function goHome('));
    assert.match(startMode, /startGame\(mode,startTotal\);/);
    assert.doesNotMatch(startMode, /confirmAction|confirm-start/);
    assert.doesNotMatch(appScript, /confirm-start|confirmStart/);
    assert.doesNotMatch(remoteScript, /confirm-start|confirmStart/);
  });

  await check('Survival sectors are assigned in-game with duplicate values marked immediately', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const remoteScript = fs.readFileSync('remote/remote.js', 'utf8');
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    const home = appScript.slice(appScript.indexOf('function homeHTML()'), appScript.indexOf('function gameHTML()'));
    const game = appScript.slice(appScript.indexOf('function gameHTML()'), appScript.indexOf('function plural('));
    assert.doesNotMatch(home, /draft-sector|Сектор можно изменить/);
    assert.match(game, /data-action="assign-survival-sectors"/);
    assert.match(appScript, /function survivalSectorSetupHTML\(\)/);
    assert.match(appScript, /counts\.get\(value\)>1/);
    assert.match(appScript, /field\.classList\.toggle\('invalid-sector',isInvalid\)/);
    assert.match(appScript, /data-action="save-survival-sectors"/);
    assert.match(appStyle, /\.survival-sector-row input\.invalid-sector/);
    assert.doesNotMatch(remoteScript, /open-sector|set-sector/);
  });

  await check('Survival dartboard colors active players and dims other sectors', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const boardFunction = appScript.match(/function dartboardSVG\(target,playerSectors,opponents\)\s*\{[\s\S]*?\n  \}/);
    assert.ok(boardFunction, 'Missing the survival dartboard renderer');
    assert.match(appScript, /rows\.filter\(player=>player\.remaining>0\)\.map\(player=>player\.sector\)/);
    const renderBoard = vm.runInNewContext(`(${boardFunction[0]})`, {esc: value => String(value)});
    const colorsBySector = svg => new Map([...svg.matchAll(/<path d="[^"]+" fill="([^"]+)" stroke="#212529" stroke-width="1\.2"\/><path d="[^"]+" fill="([^"]+)"\/><path d="[^"]+" fill="([^"]+)"\/><text[^>]* fill="([^"]+)" font-size="[^"]+">(\d+)<\/text>/g)]
      .map(([, main, double, triple, label, sector]) => [Number(sector), {main,double,triple,label}]));
    const regular = colorsBySector(renderBoard(11));
    const survivalSvg=renderBoard(11,[11,4]),survival=colorsBySector(survivalSvg);
    assert.equal(regular.get(11).main, '#ffc107');
    assert.equal(survival.get(11).main, '#ffc107');
    assert.equal(regular.get(4).double, '#dc3545');
    assert.equal(survival.get(4).main, '#f8f9fa');
    assert.equal(survival.get(4).double, '#dc3545');
    assert.equal(survival.get(4).label, '#f8f9fa');
    assert.equal(regular.get(8).double, '#198754');
    assert.equal(survival.get(8).main, '#343a40');
    assert.equal(survival.get(8).double, '#495057');
    assert.equal(survival.get(8).label, '#868e96');
    assert.deepEqual([...survivalSvg.matchAll(/<circle cx="150" cy="150" r="(?:16|7)" fill="([^"]+)"/g)].map(([, fill]) => fill), ['#495057','#6c757d']);
  });

  await check('Survival dartboard shows each opponent’s current lives, including zero, but not the active player', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const board = appScript.match(/function survivalBoardHTML\(rows\) \{[\s\S]*?\n  \}/);
    const dartboard = appScript.match(/function dartboardSVG\(target,playerSectors,opponents\)\s*\{[\s\S]*?\n  \}/);
    assert.ok(board && dartboard);
    const context = {game:{activeId:'p1'}, G:{finished:()=>false}, esc:String};
    context.dartboardSVG = vm.runInNewContext(`(${dartboard[0]})`, context);
    const render = vm.runInNewContext(`(${board[0]})`, context);
    const players = [
      {id:'p1',sector:1,name:'Первый',avatar:'1',remaining:10},
      {id:'p2',sector:4,name:'Второй',avatar:'2',remaining:9},
      {id:'p3',sector:20,name:'Третий',avatar:'3',remaining:0},
      {id:'p4',sector:3,name:'Четвёртый',avatar:'4',remaining:12345}
    ];
    const values = output => [...output.matchAll(/class="survival-board-lives"[^>]*>(\d+)<\/text>/g)].map(([,value])=>Number(value));
    const initial = render(players);
    assert.deepEqual(values(initial), [0,9,12345]);
    assert.match(initial, /textLength="22" lengthAdjust="spacingAndGlyphs">12345/);
    assert.match(initial, /сектор 4 — 9/);
    players[1].remaining = 7;
    context.game.activeId = 'p2';
    const next = render(players);
    assert.deepEqual(values(next), [0,10,12345]);
    assert.doesNotMatch(next, /сектор 4 — 7/);
    assert.deepEqual(values(context.dartboardSVG(4)), []);
  });

  await check('Survival renders its keypad and submit button in the mobile score controls', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const controller = appScript.match(/function survivalControllerHTML\(active, standings\) \{[\s\S]*?\n  \}/);
    assert.ok(controller);
    const render = vm.runInNewContext(`(${controller[0]})`, {
      game:{turns:[],throwsPerTurn:3}, buffer:'', hitMultiplier:1,
      esc:String, survivalRecentHTML:()=>'', keypadHTML:()=>'<div class="keypad"></div>'
    });
    const output = render({id:'p0',name:'Игрок',sector:7,remaining:10,pointsOut:0},[{sector:7,remaining:10}]);
    assert.match(output, /class="controller survival-controller"[\s\S]*class="score-controls"[\s\S]*class="keypad"[\s\S]*id="submit-score"/);
  });

  await check('Survival board scales player labels without overlapping adjacent sectors', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const board = appScript.match(/function survivalBoardHTML\(rows\) \{[\s\S]*?\n  \}/);
    assert.ok(board);
    const render = vm.runInNewContext(`(${board[0]})`, {
      game:{activeId:'p1'}, G:{finished:()=>false}, esc:String, dartboardSVG:()=>'<svg></svg>'
    });
    const players = sectors => sectors.map(sector=>({id:'p'+sector,sector,name:'Игрок '+sector,avatar:'🎯',remaining:10,eliminated:0,pointsOut:0}));
    const small=render(players([5,12])), full=render(players(Array.from({length:20},(_,i)=>i+1)));
    assert.match(small,/survival-board expanded/);
    assert.doesNotMatch(full,/survival-board expanded/);
    assert.equal((full.match(/class="survival-player /g)||[]).length,20);
    for (const html of [small,full]) {
      for (const side of html.matchAll(/<div class="survival-board-side">([\s\S]*?)<\/div>/g)) {
        const boxes=[...side[1].matchAll(/--player-top:([\d.]+)%;--player-height:([\d.]+)%/g)].map(([,top,height])=>({top:Number(top),height:Number(height)}));
        for(let i=1;i<boxes.length;i++) assert.ok(boxes[i].top+1e-8>=boxes[i-1].top+boxes[i-1].height);
      }
    }
  });

  await check('Survival accepts bull hits from the board and phone remote', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const remoteScript = fs.readFileSync('remote/remote.js', 'utf8');
    assert.match(appScript, /sector===25\|\|sector===50/);
    assert.match(appScript, /Сектор попадания от 1 до 20, 25 или 50/);
    assert.match(remoteScript, /Сектор попадания \(1–20, 25 или 50\)/);
    assert.match(remoteScript, /editing\.mode==='survival'\?50:180/);
    assert.match(remoteScript, /state\.buffer === '25'/);
    assert.match(remoteScript, /state\.buffer === '50'/);
  });

  await check('Every survival start reshuffles players and assigns fresh unique sectors', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const createGame = appScript.match(/function createGame\(mode,total,players,throwsPerTurn,rules\) \{[\s\S]*?\n  \}/);
    assert.ok(createGame, 'Missing the game creation helper');
    let call = 0;
    const creationInputs = [];
    const context = {
      G: {
        create(mode,total,players,options) {
          creationInputs.push(Array.from(players,p=>({name:p.name,sector:p.sector})));
          return G.create(mode,total,players,options);
        }
      },
      Math: {
        floor: Math.floor,
        random() {
          call++;
          if (call === 1) return 0;
          if (call === 2 || call === 4) return 0.99;
          if (call === 3) return 0.5;
          return 0.99;
        }
      }
    };
    const makeGame = vm.runInNewContext(`(${createGame[0]})`, context);
    const players = [{name:'Аня',sector:4},{name:'Борис',sector:8},{name:'Вера',sector:12}];
    const first = makeGame('survival',10,players,3);
    const second = makeGame('survival',10,players,3);
    assert.deepEqual(Array.from(first.players,p=>p.name),['Вера','Борис','Аня']);
    assert.deepEqual(Array.from(second.players,p=>p.name),['Аня','Вера','Борис']);
    assert.deepEqual(creationInputs[0],[{name:'Вера',sector:undefined},{name:'Борис',sector:undefined},{name:'Аня',sector:undefined}]);
    assert.deepEqual(creationInputs[1],[{name:'Аня',sector:undefined},{name:'Вера',sector:undefined},{name:'Борис',sector:undefined}]);
    for (const game of [first,second]) {
      const sectors = Array.from(game.players,p=>p.sector);
      assert.equal(new Set(sectors).size,sectors.length);
      assert.ok(sectors.every(sector=>Number.isInteger(sector)&&sector>=1&&sector<=20));
    }
  });

  await check('Numpad multiply and plus keys cycle the survival multiplier', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const helper = appScript.match(/function isSurvivalMultiplierKey\(event\)\s*\{[\s\S]*?\n  \}/);
    assert.ok(helper, 'Missing the survival multiplier key matcher');
    const matchesKey = vm.runInNewContext(`(${helper[0]})`);
    for (const event of [
      {code:'NumpadMultiply'}, {code:'NumpadAdd'}, {key:'*',code:'Digit8',shiftKey:true}, {key:'+',code:'Equal',shiftKey:true},
      {key:'Multiply'}, {key:'Add'}, {keyCode:106}, {keyCode:107}
    ]) assert.equal(matchesKey(event), true);
    for (const event of [{code:'NumpadEnter'}, {key:'='}, {key:'5'}]) assert.equal(matchesKey(event), false);
    assert.match(appScript, /isSurvivalMultiplierKey\(event\)[\s\S]*?cycleSurvivalMultiplier\(\)/);
    assert.match(appScript, /function cycleSurvivalMultiplier\(\)[\s\S]*?render\(focusKey\)/);
    assert.match(appScript, /input\.id==='score-input'&&game&&game\.mode==='survival'\)\{cycleSurvivalMultiplier\(\);return;\}/);
  });

  await check('Keyboard multiplier cycling focuses the submit button', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const token = appScript.match(/function token\(el\)\s*\{[\s\S]*?\n  \}/);
    const cycle = appScript.match(/function cycleSurvivalMultiplier\(\)\s*\{[\s\S]*?\n  \}/);
    assert.ok(token && cycle, 'Missing the focus token or multiplier helper');
    let restoredFocus;
    const context = {
      game: {mode:'survival'},
      hitMultiplier: 1,
      document: {getElementById: () => ({id:'submit-score'})},
      render: focus => { restoredFocus = focus; }
    };
    vm.runInNewContext(`${token[0]};${cycle[0]};cycleSurvivalMultiplier()`, context);
    assert.equal(context.hitMultiplier, 2);
    assert.equal(restoredFocus, 'submit-score');
  });

  await check('Legacy users get a two-page, viewport-bounded welcome dialog', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    assert.match(appScript, /darts\.release-welcome\.v2/);
    assert.match(appScript, /Телефон — пульт, телевизор — табло/);
    assert.match(appScript, /Новый режим — «Выбивание»/);
    assert.match(appScript, /welcome-next/);
    assert.match(appStyle, /\.release-welcome-dialog\{[^}]*max-height:calc\(100dvh - 24px\);overflow:hidden/);
  });

  await check('Settings and their subpages use document scrolling instead of modal scroll areas', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const settings = appScript.slice(appScript.indexOf('function settingsHTML()'), appScript.indexOf('function loadScoreIconRanges()'));
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    assert.match(settings, /class="settings-page"/);
    assert.match(settings, /function scoreIconRangesHTML/);
    assert.match(settings, /function scoreIconPickerHTML/);
    assert.doesNotMatch(settings, /openModal\(/);
    assert.match(appScript, /view === 'settings' \? settingsHTML\(\)/);
    for (const match of appStyle.matchAll(/\.settings-page[^{}]*\{([^}]*)\}/g)) {
      assert.doesNotMatch(match[1], /\b(?:max-height|overflow)\s*:/);
    }
  });

  await check('Landscape phones keep checkout text, avatars and stats in compact cards', () => {
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    const start = appStyle.lastIndexOf('@media(max-width:900px) and (orientation:landscape){');
    const end = appStyle.indexOf('\n}', start);
    const rules = appStyle.slice(start, end);
    assert.match(rules, /\.tv\.game-active \.game-sidebar \.checkout-board\{display:none\}/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-top \.avatar\{display:inline-grid/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-score-icon,\s*\.tv\.tv-results \.players-grid\.mobile-player-grid \.player-score-icon\{font-size:\.5em\}/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-bottom,\s*\.tv\.tv-results \.players-grid\.mobile-player-grid \.player-bottom\{\s*display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  });

  await check('Score emoji animation starts at the latest chart icon', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const animation = appScript.slice(appScript.indexOf('function flyScoreEmojis('), appScript.indexOf('function react('));
    assert.match(animation, /player-score-column:last-child \.player-score-icon/);
    assert.match(animation, /const rect=icon\.getBoundingClientRect\(\)/);
    assert.doesNotMatch(animation, /querySelector\('\.avatar'\)/);
  });

  await check('Survival elimination launches dizzy emojis from the eliminated card', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const record = appScript.slice(appScript.indexOf('function record('), appScript.indexOf('function cycleSurvivalMultiplier('));
    const animation = appScript.slice(appScript.indexOf('function flyEliminationEmojis('), appScript.indexOf('function react('));
    assert.match(record, /newlyEliminated/);
    assert.match(record, /flyEliminationEmojis\(newlyEliminated\)/);
    assert.match(animation, /card\.querySelector\('\.survival-lives'\)/);
    assert.match(animation, /launchEmojiBurst\(icon,'😵'\)/);
    assert.match(animation, /playerIds/);
  });

  await check('Both entry points honour the saved previous version', () => {
    const appStartup = fs.readFileSync('app/index.html', 'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
    for (const [script, legacyUrl] of [[startup, 'legacy/'], [appStartup, '../legacy/']]) {
      for (const [preference, expected] of [['legacy', legacyUrl], ['current', null], [null, null]]) {
        let destination = null;
        vm.runInNewContext(script, {
          localStorage: {getItem: () => preference},
          location: {replace: value => { destination = value; }},
          console
        });
        assert.equal(destination, expected);
      }
    }
  });

  const legacyScript = fs.readFileSync('static/script.js', 'utf8');
  const switchFunction = legacyScript.slice(0, legacyScript.indexOf('$(document).ready'));
  await check('Returning to the new version saves the preference before navigation', () => {
    const calls = [];
    const context = {
      localStorage: {setItem: (key, value) => calls.push([key, value])},
      window: {location: {assign: value => calls.push(value)}},
      console, alert: message => { throw new Error(message); }
    };
    vm.runInNewContext(switchFunction, context);
    context.useNewVersion({preventDefault: () => calls.push('prevented'), currentTarget: {href: 'https://example.test/'}});
    assert.deepEqual(calls, ['prevented', ['darts.version', 'current'], 'https://example.test/']);
  });
  await check('A failed preference write does not navigate away', () => {
    let navigated = false, message = '';
    const context = {
      localStorage: {setItem: () => { throw new Error('storage unavailable'); }},
      window: {location: {assign: () => { navigated = true; }}},
      console: {error: () => {}}, alert: value => { message = value; }
    };
    vm.runInNewContext(switchFunction, context);
    context.useNewVersion({preventDefault: () => {}, currentTarget: {href: '/'}});
    assert.equal(navigated, false);
    assert.match(message, /Не удалось сохранить выбор версии/);
  });

  const worker = fs.readFileSync('sw.js', 'utf8');
  function workerFixture(initialKeys) {
    const listeners = {}, calls = {added: [], deleted: [], matches: [], skipped: 0, claimed: 0};
    const cache = {
      addAll: async requests => { calls.added = requests.map(request => request.url); },
      match: async path => { calls.matches.push(path); return 'cached'; }
    };
    const self = {
      location: {origin: 'https://example.test'},
      addEventListener: (type, listener) => { listeners[type] = listener; },
      skipWaiting: async () => { calls.skipped++; },
      clients: {claim: async () => { calls.claimed++; }}
    };
    const caches = {
      keys: async () => initialKeys,
      open: async () => cache,
      delete: async key => { calls.deleted.push(key); }
    };
    const Request = function (url) { this.url = url; };
    vm.runInNewContext(worker, {self, caches, Request, URL, fetch: async () => 'network'});
    return {listeners, calls};
  }
  const dispatch = async (listener, extras = {}) => {
    let promise;
    listener({...extras, waitUntil: value => { promise = value; }, respondWith: value => { promise = value; }});
    return promise;
  };
  await check('The main worker caches the current app and removes obsolete beta caches', async () => {
    const {listeners, calls} = workerFixture(['darts-cache-old', 'darts-beta-cache-old', 'other']);
    await dispatch(listeners.install);
    assert.equal(calls.skipped, 1);
    assert.ok(calls.added.includes('/'));
    assert.ok(calls.added.includes('/legacy/'));
    assert.ok(calls.added.includes('/app/static/script.js'));
    assert.ok(calls.added.includes('/app/static/score-icons.js'));
    await dispatch(listeners.activate);
    assert.deepEqual(calls.deleted, ['darts-cache-old', 'darts-beta-cache-old']);
    assert.equal(calls.claimed, 1);
  });
  await check('Ordinary updates wait for confirmation', async () => {
    const {listeners, calls} = workerFixture(['darts-release-cache-old']);
    await dispatch(listeners.install);
    assert.equal(calls.skipped, 0);
    await dispatch(listeners.activate);
    assert.deepEqual(calls.deleted, ['darts-release-cache-old']);
  });
  await check('Both entry points use their own cached page, including index.html aliases', async () => {
    const {listeners, calls} = workerFixture([]);
    for (const path of ['/index.html', '/legacy/index.html']) {
      const request = {method: 'GET', mode: 'navigate', url: 'https://example.test' + path};
      assert.equal(await dispatch(listeners.fetch, {request}), 'cached');
    }
    assert.deepEqual(calls.matches, ['/', '/legacy/']);
  });
  return `${count} release checks passed`;
}

run().then(result => console.log(result)).catch(error => { console.error(error); process.exitCode = 1; });
