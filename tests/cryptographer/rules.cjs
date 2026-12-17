const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const results = [];
async function moduleAt(name){const source=fs.readFileSync(path.join(root,'cryptographer',name),'utf8');return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));}
function check(name,fn){try{fn();results.push({name,pass:true});console.log('PASS '+name);}catch(e){results.push({name,pass:false,error:e.stack});console.error('FAIL '+name+' '+e.message);}}
(async()=>{
const data=await moduleAt('data.js');const game=await moduleAt('game.js');
const csv=fs.readFileSync(path.join(root,'cryptographer/quotes.csv'),'utf8');
const quotes=data.parseCSV(csv);
const baseline=data.parseCSV(require('node:child_process').execFileSync('git',['show','f24dfce:cryptographer/quotes.csv'],{cwd:root,encoding:'utf8'}));
check('baseline migration keeps 710 unique phrases with stable unique IDs',()=>{assert.equal(baseline.length,710);assert.equal(new Set(baseline.map(q=>q.id)).size,710);assert(baseline.some(q=>q.text.includes('ё')));});
check('migration preserves original wording and first retained attribution',()=>{
 const original=require('node:child_process').execFileSync('git',['show','9fbe121:cryptographer/index.html'],{cwd:root,encoding:'utf8'});
 const normalize=text=>text.toLowerCase().replaceAll('ё','е').replace(/[^а-я0-9]/g,'');const expected=new Map();
 for(const match of original.matchAll(/\{\s*text:\s*"([^"]*)",\s*author:\s*"([^"]*)"\s*\}/g))if(!expected.has(normalize(match[1])))expected.set(normalize(match[1]),{text:match[1],author:match[2]});
 assert.equal(expected.size,baseline.length);for(const q of baseline)assert.deepEqual({text:q.text,author:q.author},expected.get(normalize(q.text)));
});
check('curated release retains selected IDs, revises 43 texts and adds 20 per category',()=>{
 const report=fs.readFileSync(path.join(root,'docs/quotes-audit/index.html'),'utf8');
 const audit=JSON.parse(report.split('<script type="application/json" id="data">')[1].split('</script>')[0]);
 assert.equal(audit.length,baseline.length);
 const selected=audit.filter(q=>q.decision!=='reserve');
 const byId=new Map(quotes.map(q=>[q.id,q]));
 assert.equal(byId.size,535);
 assert.equal(csv.trim().split(/\r?\n/).length,536,'no hidden duplicate CSV records');
 assert.equal(selected.length,375);
 assert.equal(selected.filter(q=>q.decision==='edit').length,43);
 for(const prior of selected){
   const current=byId.get(prior.id);
   assert(current,'lost #'+prior.n);
   if(prior.decision==='edit')assert.notEqual(current.text,prior.text,'unedited #'+prior.n);
 }
 const ids=new Set(baseline.map(q=>q.id));
 const added=quotes.filter(q=>!ids.has(q.id));
 assert.equal(added.length,160);
 assert(added.every(q=>q.id.startsWith('new-')));
 const categories=['Советские кинокомедии','Советские мультфильмы','Русская классика','Поэзия','Советские песни','Пословицы и поговорки','Исторические высказывания','Юмор и сатира'];
 for(const name of categories)assert.equal(added.filter(q=>q.category===name).length,20,name);
 assert(quotes.every(q=>q.category.trim() && !['Кино','Эстрада','Детская классика'].includes(q.author)));
 assert(quotes.some(q=>q.text.includes('ё')));
 const credit=n=>byId.get(audit[n-1].id).author;
 assert.match(credit(252),/Кеннеди/);assert.match(credit(267),/Пушкин/);
 assert.match(credit(337),/Надсон/);assert.match(credit(446),/Бриллиантовая рука/);
});
check('CSV BOM, comma, escaped quote, multiline and CRLF',()=>{
 const rows=data.parseCSV('\ufeffid,text,author,category\r\n1,"Мир, \"\"дружба\"\"!","Имя, фамилия",Тест\r\n2,"Первая строка\nВторая строка",Автор,\r\n');
 assert.equal(rows[0].text,'Мир, "дружба"!');assert.equal(rows[0].author,'Имя, фамилия');assert.equal(rows[1].text,'Первая строка\nВторая строка');
});
check('CSV normalization deduplicates punctuation, case and yo',()=>{const rows=data.parseCSV('id,text,author,category\na,Всё хорошо!,Автор,\nb,ВСЕ ХОРОШО,Автор,\n');assert.equal(rows.length,1);assert.equal(rows[0].id,'a');});
check('CSV invalid data is rejected explicitly',()=>{for(const csv of ['', 'id,text,author,category\n', 'text,author\nМир,Автор', 'id,text,author,category\na,"Мир,Автор,', 'id,text,author,category\na,"Мир"лишнее,Автор,', 'id,text,author,category\na,12345,Автор,', 'id,text,author,category\na,Мир,Автор,\na,Труд,Автор,'])assert.throws(()=>data.parseCSV(csv),'invalid CSV '+csv);});
check('all current phrases across 3 levels remain playable and internally consistent',()=>{
 for(const q of quotes)for(const level of ['easy','medium','hard']){
  const s=game.createGame(q,level,()=>0.37);const letters=s.tokens.filter(t=>t.type==='letter');assert(letters.some(t=>!t.revealed),q.id+' '+level);assert(letters.find(t=>t.id===s.selectedId&&!t.revealed));assert.equal(s.lives,3);assert.equal(s.hintsLeft,{easy:5,medium:3,hard:2}[level]);assert.equal(new Set(letters.map(t=>t.id)).size,letters.length);
  const mapping=new Map(),reverse=new Map();for(const t of letters){assert(Number.isInteger(t.num)&&t.num>0);if(mapping.has(t.char))assert.equal(mapping.get(t.char),t.num);if(reverse.has(t.num))assert.equal(reverse.get(t.num),t.char);mapping.set(t.char,t.num);reverse.set(t.num,t.char);}
 }
});
check('easy reveals the highest-frequency letters, hard withholds the most frequent',()=>{
 const q={id:'frequency',text:'ААААААААА БББББББ ВВВВВ ГГГГ ДДД ЕЕ Ж З И К Л',author:'Тест',category:''};
 for(const r of [0,0.2,0.6,0.99]){
  const easy=game.createGame(q,'easy',()=>r);const freq=new Map();for(const t of easy.tokens.filter(t=>t.type==='letter'))freq.set(t.char,(freq.get(t.char)||0)+1);const revealed=new Set(easy.tokens.filter(t=>t.revealed).map(t=>t.char));for(const a of revealed)for(const [b,count]of freq)if(!revealed.has(b))assert(freq.get(a)>=count,'easy must prefer frequent letters');
  const hard=game.createGame(q,'hard',()=>r);assert(!hard.tokens.some(t=>t.char==='А'&&t.revealed));
 }
});
check('correct guess opens only selected occurrence, missing keys do nothing',()=>{
 let s=game.createGame({id:'repeat',text:'ААА БББ ВВВ',author:'Тест'},'hard',()=>0.5);const target=s.tokens.find(t=>t.type==='letter'&&!t.revealed);s=game.selectCell(s,target.id);const before=s.tokens.filter(t=>t.revealed).length;const original=JSON.stringify(s);assert.deepEqual(game.guessLetter(s,'Щ'),s);const next=game.guessLetter(s,target.char);assert.equal(next.tokens.filter(t=>t.revealed).length,before+1);assert.equal(JSON.stringify(s),original,'rules must not mutate input snapshot');assert.equal(next.lives,3);
});
check('three wrong answers lose and terminal inputs cannot change state',()=>{
 let s=game.createGame({id:'loss',text:'ААА БББ',author:'Тест'},'hard',()=>0.5);const target=s.tokens.find(t=>t.id===s.selectedId);const wrong=target.char==='А'?'Б':'А';for(let i=0;i<3;i++)s=game.guessLetter(s,wrong);assert.equal(s.lives,0);assert(s.done);assert.equal(s.result,'loss');assert.deepEqual(game.guessLetter(s,target.char),s);assert.deepEqual(game.revealHint(s),s);
});
check('selected hint opens one cell, respects limit and can win',()=>{
 let s=game.createGame({id:'hint',text:'АБ',author:'Тест'},'easy',()=>0.3);const target=s.tokens.find(t=>t.type==='letter'&&!t.revealed);s=game.selectCell(s,target.id);const next=game.revealHint(s);assert(next.tokens.find(t=>t.id===target.id).revealed);assert.equal(next.hintsLeft,4);assert(next.done);assert.equal(next.result,'win');assert.deepEqual(game.revealHint({...s,hintsLeft:0}),{...s,hintsLeft:0});
});
check('restore roundtrip preserves saved puzzle independently of current CSV',()=>{const s=game.createGame(quotes[0],'medium',()=>0.4);assert.deepEqual(game.restoreGame(game.serializeGame(s)),s);});
check('malformed but valid JSON saves fail safely at validation',()=>{
 const good=game.createGame(quotes[0],'medium',()=>0.4);const invalid=[null,{}, {...good,tokens:[{type:'letter'}]}, {...good,lives:-1},{...good,hintsLeft:99},{...good,selectedId:99999},{...good,done:true,result:null},{...good,tokens:good.tokens.map(t=>t.type==='letter'?{...t,num:0}:t)}];for(const value of invalid)assert.throws(()=>game.restoreGame(JSON.stringify(value)),'reject malformed save');
});
fs.mkdirSync(path.join(root,'_work/quotes-refresh'),{recursive:true});fs.writeFileSync(path.join(root,'_work/quotes-refresh/rules-results.json'),JSON.stringify({at:new Date().toISOString(),results},null,2));console.log(results.filter(r=>r.pass).length+'/'+results.length+' passed');process.exitCode=results.some(r=>!r.pass)?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});
