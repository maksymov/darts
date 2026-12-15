const assert = require('node:assert/strict');
const G = require('../app/static/game.js');
const E = require('../app/static/match-extras.js');
function run() {
  let count=0;
  function check(name,fn){fn();count++;}
  const players=[{name:'Аня'},{name:'Борис'}];
  check('Winning with eight points gets congratulations, not a low-score joke',()=>{
    const g=G.create('x01',8,players);G.record(g,8);const comment=E.commentFor(g);assert.equal(E.eventFor(g),'win');assert.equal(comment.player,'Аня');assert.match(comment.text,/Аня/);assert.doesNotMatch(comment.text,/\{player\}/);
  });
  check('An overshoot and explicit bust are classified before big-score or miss reactions',()=>{
    const g=G.create('x01',40,players);G.record(g,180);assert.equal(E.eventFor(g),'bust');G.record(g,0,'bust');assert.equal(E.eventFor(g),'bust');
  });
  check('Only legal visits contribute to the best score; ties keep all player names',()=>{
    const g=G.create('x01',100,players);G.record(g,140);G.record(g,60);G.record(g,60);G.record(g,40);
    const s=E.summarize(g);assert.equal(s.best,60);assert.deepEqual(s.bestPlayers,['Аня','Борис']);assert.equal(s.winner.name,'Борис');assert.equal(s.rows[1].remaining,40);assert.equal(s.rows[1].busts,1);
  });
  check('Awards are grounded in winner statistics and recalculate after corrections',()=>{
    const g=G.create('x01',40,[players[0]]);G.record(g,60);G.record(g,60);G.record(g,40);
    assert.equal(E.summarize(g).award.title,'Упрямство — тоже стратегия');
    G.edit(g,0,0);G.edit(g,1,0);assert.equal(E.summarize(g).award.title,'Долгая пристрелка');
    G.undo(g);assert.equal(E.summarize(g),null);
  });
  check('An unfinished game cannot produce a winner card',()=>{
    assert.equal(E.summarize(G.create('x01',501,players)),null);
  });
  check('Skipped visits are not misses and finished results stay provisional until filled',()=>{
    const g=G.create('x01',100,players);G.skipPlayer(g);
    assert.equal(E.eventFor(g),null);assert.equal(E.analyze(g)[0].misses,0);
    G.record(g,100);assert.equal(E.summarize(g).provisional,true);
    G.edit(g,0,0,'score');assert.equal(E.summarize(g).provisional,false);
    assert.equal(E.analyze(g)[0].misses,1);
    const sectors=G.create('sectors',501,players);G.skipPlayer(sectors);G.edit(sectors,0,3,'visit');
    assert.equal(E.analyze(sectors)[0].hits,3);
  });
  check('Draw commentary and card include everyone finishing on zero',()=>{
    const g=G.create('x01',8,[...players,{name:'Вера'}]);G.record(g,8);g.finishingRound=true;G.record(g,8);G.record(g,0);
    const s=E.summarize(g);assert.deepEqual(s.winners.map(p=>p.name),['Аня','Борис']);
    assert.equal(s.award.title,'На равных');assert.equal(E.eventFor(g),'draw');
    assert.match(E.commentFor(g).text,/Аня, Борис/);
    G.edit(g,1,0);assert.equal(E.summarize(g).winners.length,1);assert.equal(E.eventFor(g),'win');
  });
  check('Match results include tied places and sort later finishers below them',()=>{
    const g=G.create('x01',8,[...players,{name:'Вера'}]);G.record(g,8);
    g.finishingRound=true;G.record(g,0);G.record(g,8);G.record(g,8);
    const summary=E.summarize(g);
    assert.deepEqual(summary.rows.map(p=>p.id),['p0','p2','p1']);
    assert.deepEqual(summary.rows.map(p=>summary.positions[p.id]),[1,1,3]);
    assert.deepEqual(summary.winners.map(p=>p.id),['p0','p2']);
  });
  check('A new leader is detected after a full opening round',()=>{
    const g=G.create('x01',501,players);G.record(g,60);G.record(g,90);G.record(g,60);assert.equal(E.eventFor(g),'lead');
  });
  check('Routine sector hits stay quiet; milestones and finishing the bull get reactions',()=>{
    const g=G.create('sectors',501,[players[0]]);G.record(g,0,'hit');assert.equal(E.eventFor(g),null);
    for(let i=1;i<5;i++)G.record(g,0,'hit');assert.equal(E.eventFor(g),'sector');
    for(let i=5;i<20;i++)G.record(g,0,'hit');assert.equal(E.eventFor(g),'bull');
    G.record(g,0,'hit');G.record(g,0,'hit');assert.equal(E.eventFor(g),'win');
    const s=E.summarize(g);assert.equal(s.winner.progress,22);assert.equal(s.award.title,'Коллекционер секторов');
  });
  check('The commentator reacts to poor X01 turns and passed sector turns only',()=>{
    const g=G.create('x01',501,players);G.record(g,0);assert.equal(E.eventFor(g),'miss');
    G.record(g,60);assert.equal(E.eventFor(g),null);
    G.record(g,20);assert.equal(E.eventFor(g),'low');
    const sectors=G.create('sectors',501,[players[0]]);G.record(sectors,0,'miss');assert.equal(E.eventFor(sectors),'miss');
  });
  check('Survival cards summarize the winner and damage without mutating the match',()=>{
    const g=G.create('survival',3,players);g.players[0].sector=1;g.players[1].sector=2;
    G.record(g,2,'hit',3);
    const before=JSON.stringify(g),summary=E.summarize(g);
    assert.equal(E.eventFor(g),'win');assert.equal(summary.winner.name,'Аня');
    assert.equal(summary.winner.remaining,3);assert.equal(summary.winner.pointsOut,3);
    assert.equal(summary.winner.eliminated,1);assert.equal(summary.best,3);
    assert.deepEqual(summary.bestPlayers,['Аня']);assert.deepEqual(summary.rows.map(p=>summary.positions[p.id]),[1,2]);
    assert.equal(summary.award.title,'Последний в игре');assert.equal(JSON.stringify(g),before);
  });
  check('No consecutive identical quote for the same event',()=>{
    const g=G.create('x01',501,players);G.record(g,0);const first=E.commentFor(g);assert.notEqual(E.commentFor(g,first.text).text,first.text);
  });
  check('Summary does not mutate the game, handles long names and includes every player',()=>{
    const names=Array.from({length:8},(_,i)=>({name:'Игрок '+i+' с длинным именем'}));const g=G.create('x01',40,names);G.record(g,40);
    const before=JSON.stringify(g);const s=E.summarize(g);assert.equal(s.rows.length,8);assert.equal(JSON.stringify(g),before);
  });
  return `${count} commentary and card checks passed`;
}
module.exports=run;
if(require.main===module)console.log(run());
