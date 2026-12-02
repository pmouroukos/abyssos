import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { createWorker } from '../src/worker.mjs';
import { PILOT } from '../src/content/pilot.mjs';
import { SECOND_GREEK_SEVEN } from '../src/content/second-greek-seven.mjs';
import { createCalendar, greekEdition } from '../src/content/catalog.mjs';
const pilot = greekEdition('2026-11-29', 'practice');

// Synthetic editions exist only in these tests, never in the shipped calendar.
function fixture(date) {
  const prompts = structuredClone(PILOT);
  for (const prompt of prompts) {
    prompt.id = date + '-' + prompt.id;
    prompt.locales.el.text = date + ' ' + prompt.locales.el.text;
    for (const a of prompt.answers) a.id = date + '-' + a.id;
  }
  return {date, prompts};
}
import { documents } from '../src/docs.mjs';
import { athensDate, resetAt, normalize, matchAnswer, TIERS } from '../public/rules.mjs';
import { homePage } from '../src/html.mjs';

function database(beforeMigration){
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0002_pause.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0003_answer_id.sql',import.meta.url),'utf8'));
  beforeMigration?.(db);
  db.exec(readFileSync(new URL('../migrations/0004_puzzle_modes.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0005_local_preview.sql',import.meta.url),'utf8'));
  const prepare=sql=>({
    bind(...args){
      const s=db.prepare(sql);
      return {
        async first(){return s.get(...args)||null},
        async all(){return {results:s.all(...args)}},
        async run(){const r=s.run(...args);return {success:true,meta:{changes:Number(r.changes)}}},
      };
    },
    async first(){return db.prepare(sql).get()||null},
  });
  return{prepare,async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}},close:()=>db.close()};
}
function service(db=database(), editions=[fixture(athensDate())]){const app=createWorker(createCalendar(editions));const env={DB:db,BUCKET:{put:async()=>{},get:async()=>null},LOCAL_DEVELOPMENT:'true',REFERENCE_SYNC:'false',ASSETS:{fetch:async()=>new Response('not found',{status:404})}};let cookie='';return{env,async call(path,data,extra={}){const r=await app.fetch(new Request('http://localhost:3051'+path,{...(data===undefined?{}:{method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json','Cookie':cookie,...extra}}),...(data===undefined?{headers:{Cookie:cookie,...extra}}:{})}),env,{});if(r.headers.get('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];return{status:r.status,body:await r.json()}},cookie:()=>cookie};}

test('Athens dates advance at local midnight on both DST transition weekends', () => {
  for (const [day, end, hours] of [
    ['2026-03-28','2026-03-28T22:00:00Z',24], ['2026-03-29','2026-03-29T21:00:00Z',23],
    ['2026-10-24','2026-10-24T21:00:00Z',24], ['2026-10-25','2026-10-25T22:00:00Z',25],
    ['2026-12-31','2026-12-31T22:00:00Z',24],
  ]) {
    const reset = resetAt(day);
    const yesterday = new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
    assert.equal(reset, Date.parse(end));
    assert.equal((reset-resetAt(yesterday))/3600000, hours);
    assert.equal(athensDate(reset-1), day);
    assert.notEqual(athensDate(reset), day);
  }
});

test('the complete pilot has distinct answer IDs and unambiguous normalized aliases', () => {
  assert.deepEqual(PILOT.map(p=>p.answers.length), [30,23,24,23,12,20,11]);
  const ids = new Set();
  for (const p of pilot.prompts) {
    assert.ok(p.rule && p.sources.length);
    for (const answer of p.answers) {
      assert.ok(!ids.has(answer.id) && TIERS[answer.tier]);
      ids.add(answer.id);
      for (const word of [answer.answer,...answer.aliases]) {
        assert.equal(matchAnswer(word,p.answers)?.id, answer.id, word);
      }
    }
  }
});

test('all 24 modern Greek names and symbols follow the alpha rule', () => {
  const names = 'άλφα βήτα γάμμα δέλτα έψιλον ζήτα ήτα θήτα γιώτα κάππα λάμδα μι νι ξι όμικρον πι ρο σίγμα ταυ ύψιλον φι χι ψι ωμέγα'.split(' ');
  const symbols = [...'αβγδεζηθικλμνξοπρστυφχψω'];
  const answers = pilot.prompts[6].answers;
  names.forEach((name,i) => {
    const expected = !normalize(name).includes('α');
    for (const word of [name, name.normalize('NFD'), symbols[i], symbols[i].toUpperCase()]) {
      assert.equal(!!matchAnswer(word,answers), expected, word);
    }
  });
  for (const bad of ['ς','ομέγα','σίγμ','μιλ','αε','εα','P','X','O','pi','π1','π🙂','π ή ξ','']) {
    assert.equal(matchAnswer(bad,answers), null, bad);
  }
});

test('accepts specified variants and rejects near-misses and out-of-scope facts', () => {
  for (const [round,good,bad] of [
    [0,'ΤΖΙΑ','Κέρος'],[0,'Κάτω Κουφονήσι','Ρήνεια'],[0,'Παλαιά Καμένη','Νέα Καμένη'],
    [1,'Ξίγαλο Σητείας','Κρασοτύρι Κω'],[1,'Κρητική γραβιέρα','γραβιέρα'],
    [2,'ΟΝΕΙΡΟ ΜΟΥ','Supergirl'],[2,'Σ’ αγαπώ','Ferto'],[2,'What They Say','Κλαυδία'],
    [3,'ΧΑΡΙΣΤΕΑΣ','Ότο Ρεχάγκελ'],[4,'Διαμαντιδησ','Σχορτσανίτης'],
    [5,'Ιερά Μονή Βατοπεδίου','Σκήτη Αγίας Άννας'],
  ]) {
    assert.ok(matchAnswer(good,pilot.prompts[round].answers),good);
    assert.equal(matchAnswer(bad,pilot.prompts[round].answers),null,bad);
  }
});
test('seven rounds are scored on server; retries cannot duplicate points; other browsers cannot read the run',async()=>{
  const s=service();let{body:game}=await s.call('/api/start',{});const id=game.runId;
  const correction=await s.call('/api/answer',{runId:id,round:0,answer:'Τζια'});assert.equal(correction.body.correction,'Κέα');
  const rejected=await s.call('/api/answer',{runId:id,round:0,answer:'zzzzzzzzzz'});assert.equal(rejected.body.rejected,true);
  for(let i=0;i<7;i++){
    const answer=pilot.prompts[i].answers.find(a=>a.tier==='krillion').answer;
    const result=await s.call('/api/answer',{runId:id,round:i,answer,confirm:true,score:99999});assert.equal(result.status,200);assert.ok(result.body.result.answerId);assert.equal(result.body.result.score,TIERS.krillion.score);game=result.body.state;
    const duplicate=await s.call('/api/answer',{runId:id,round:i,answer});assert.equal(duplicate.body.alreadyScored,true);assert.equal(duplicate.body.state.results.length,i+1);
    if(i<6){const n=await s.call('/api/next',{runId:id});assert.equal(n.body.round,i+1);}
  }
  assert.equal(game.score,700);assert.equal(game.completed,true);
  const same=await s.call('/api/start',{});assert.equal(same.body.runId,id);
  const review=await s.call('/api/review?run='+id);assert.equal(review.status,200);assert.equal(review.body.betterThan,null);assert.equal(review.body.population,0);
  const other=service(s.env.DB);const missing=await other.call('/api/state?run='+id);assert.equal(missing.status,404);
  const csrf=await s.call('/api/start',{}, {Origin:'https://evil.example'});assert.equal(csrf.status,403);
  s.env.DB.close();
});
test('review stays locked, pause is server-side and practice is separate',async()=>{
  const s=service();const{body:g}=await s.call('/api/start',{});
  assert.equal((await s.call('/api/review?run='+g.runId)).status,403);
  const paused=await s.call('/api/pause',{runId:g.runId,paused:true});assert.ok(paused.body.pausedAt);
  const resumed=await s.call('/api/pause',{runId:g.runId,paused:false});assert.equal(resumed.body.pausedAt,null);assert.ok(resumed.body.roundStart>=g.roundStart);
  const practice=await s.call('/api/start',{practice:true});assert.notEqual(practice.body.runId,g.runId);assert.equal(practice.body.mode,'practice');
  s.env.DB.close();
});
test('expired server windows cannot score late answers or be revived by pausing',async()=>{
  const s=service();const{body:g}=await s.call('/api/start',{});
  s.env.LOCAL_DEVELOPMENT='false';
  await s.env.DB.prepare('UPDATE runs SET round_start=? WHERE id=?').bind(Date.now()-30000,g.runId).run();
  const paused=await s.call('/api/pause',{runId:g.runId,paused:true});assert.equal(paused.body.pausedAt,null);
  const late=await s.call('/api/answer',{runId:g.runId,round:0,answer:'Μύκονος',confirm:true,timeout:true});
  assert.equal(late.body.result.score,0);assert.equal(late.body.state.round,1);s.env.DB.close();
});
test('the pilot homepage and edition expose only Greek gameplay and no answer sheet', async () => {
  const html=homePage();
  assert.ok(html.includes('<html lang="el">') && html.includes('Abyssos'));
  assert.ok(!html.includes('?lang=en') && !html.includes('krillion.io/api'));
  const s=service();
  const first=(await s.call('/api/today')).body;
  const second=(await s.call('/api/start',{})).body;
  assert.deepEqual(first.prompts,second.prompts);
  assert.equal(first.available,true);
  assert.notDeepEqual(first.prompts.map(p=>p.text),pilot.prompts.map(p=>p.text));
  assert.ok(first.prompts.every(p=>p.rule && !p.answers));
  assert.equal((await s.call('/api/admin/sync',{})).status,404);
  s.env.DB.close();
});
test('public docs GET and HEAD are readable UTF-8 and not SPA HTML',async()=>{
  const s=service();for(const path of Object.keys(documents()))for(const method of ['GET','HEAD']){const r=await worker.fetch(new Request('http://localhost:3051'+path,{method}),s.env,{});assert.equal(r.status,200);assert.match(r.headers.get('Content-Type'),/text\/plain; charset=utf-8/);const body=await r.text();if(method==='HEAD')assert.equal(body,'');else{assert.ok(body.startsWith('# Abyssos'));assert.ok(!body.includes('<!doctype html>'));}}s.env.DB.close();
});

test('two players share the edition and an unfinished dive keeps its date at midnight', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-25T21:59:59Z') });
  const editions = ['2026-10-25','2026-10-26'].map(fixture);
  const s = service(database(), editions);
  const peer = service(s.env.DB, editions);
  const game = (await s.call('/api/start', {})).body;
  const second = (await peer.call('/api/start', {})).body;
  assert.notEqual(game.runId, second.runId);
  assert.deepEqual(game.prompts, second.prompts);
  assert.equal(game.date, '2026-10-25');
  t.mock.timers.tick(1000);
  const nextDay = (await s.call('/api/start', {})).body;
  assert.equal(nextDay.date, '2026-10-26');
  assert.equal(nextDay.dayNumber, game.dayNumber + 1);
  assert.notEqual(nextDay.runId, game.runId);
  assert.notDeepEqual(nextDay.prompts, game.prompts);
  const earlier = (await s.call('/api/state?run=' + game.runId)).body;
  assert.equal(earlier.date, game.date);
  assert.deepEqual(earlier.prompts, game.prompts);
  s.env.DB.close();
});

test('editorial checks reject broken editions before publication', () => {
  const date = '2026-12-01';
  for (const [change, error] of [
    [e => { e.date = '2026-02-30'; }, /Athens date/],
    [e => e.prompts.pop(), /7 prompts/],
    [e => { e.prompts[0].id = e.prompts[1].id; }, /duplicate ID/],
    [e => { e.prompts[0].answers[1].id = e.prompts[0].answers[0].id; }, /duplicate ID/],
    [e => { e.prompts[0].locales.el.text = PILOT[0].locales.el.text; }, /repeated question/],
    [e => e.prompts[0].answers.pop(), /reviewed answers/],
    [e => { e.prompts[0].answers = []; }, /reviewed answers/],
    [e => { e.prompts[0].sources = []; }, /source URLs/],
    [e => { e.prompts[0].sources = ['file:///test']; }, /source URLs/],
    [e => { e.prompts[0].locales.el.rule = ' '; }, /rule/],
    [e => { e.prompts[0].answers[0].tier = 'constructor'; }, /tier/],
    [e => { e.prompts[0].answers[0].locales.el.aliases = ['ΜΥΚΟΝΟΣ']; }, /ambiguous spelling/],
  ]) {
    const edition = fixture(date);
    change(edition);
    assert.throws(() => createCalendar([edition]), error);
  }
  assert.throws(() => createCalendar([fixture(date), fixture(date)]), /duplicate Athens date/);
});

test('an empty date stays empty after practice and a legacy pilot can resume', async () => {
  const date = athensDate(), player = crypto.randomUUID(), id = crypto.randomUUID();
  const snapshot = greekEdition(date, 'practice');
  snapshot.prompts[0].text = 'Αρχειοθετημένη εκφώνηση';
  const db = database(old => {
    old.prepare('INSERT INTO puzzles(date,day_number,source,content) VALUES(?,?,?,?)')
      .run(date,1,snapshot.source,JSON.stringify(snapshot));
    old.prepare("INSERT INTO runs(id,player,date,mode,round_start,created_at) VALUES(?,?,?,'daily',?,?)")
      .run(id,player,date,Date.now(),Date.now());
  });
  const s = service(db, []);
  const existing = (await s.call('/api/state?run='+id, undefined, {Cookie:'abyssos_player='+player})).body;
  assert.equal(existing.mode,'practice');
  assert.equal(existing.prompts[0].text,snapshot.prompts[0].text);
  const practice = (await s.call('/api/start',{practice:true})).body;
  assert.equal(practice.mode,'practice');
  assert.equal(practice.prompts[0].text,snapshot.prompts[0].text);
  const unavailable = await s.call('/api/today');
  assert.deepEqual(unavailable.body,{available:false,date,resetsAt:resetAt(date)});
  assert.equal((await s.call('/api/start',{})).status,404);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE mode='daily'").first()).n,0);

  const scheduled = service(db);
  const daily = (await scheduled.call('/api/start',{}, {Cookie:'abyssos_player='+player})).body;
  assert.equal(daily.mode,'daily');
  assert.notEqual(daily.prompts[0].text, practice.prompts[0].text);
  const changed = fixture(date);
  changed.prompts[0].locales.el.text = 'Αλλαγμένη εκφώνηση';
  assert.deepEqual((await service(db,[changed]).call('/api/today')).body.prompts, daily.prompts);
  db.close();
});

test('robots and sitemap follow the Abyssos site origin', async () => {
  const env = {SITE_URL:'https://abyssos.example/'};
  for (const path of ['/robots.txt','/sitemap.xml']) {
    const request = new Request('https://preview.example'+path);
    const configured = await (await worker.fetch(request,env)).text();
    assert.match(configured,/https:\/\/abyssos\.example\//);
    assert.doesNotMatch(configured,/localhost|openkrillion|preview\.example/);
    const fallback = await (await worker.fetch(request,{})).text();
    assert.match(fallback,/https:\/\/preview\.example\//);
  }
});

test('local previews preserve the pilot, daily attempts and complete answer sheets', async () => {
  const { FIRST_GREEK_SEVEN } = await import('../src/content/first-greek-seven.mjs');
  const s = service();
  const daily = (await s.call('/api/start', {})).body;
  const preview = (await s.call('/api/start', {preview:true})).body;
  assert.equal(preview.mode, 'practice');
  assert.equal(preview.preview, true);
  assert.equal(preview.prompts[0].id, FIRST_GREEK_SEVEN[0].id);
  assert.ok(preview.prompts.every(p => !p.answers && !p.sources));
  assert.equal((await s.call('/api/review?run='+preview.runId)).status,403);
  const practice = (await s.call('/api/start', {practice:true})).body;
  assert.equal(practice.prompts[0].id, PILOT[0].id);
  assert.equal((await s.call('/api/start', {})).body.runId,daily.runId);
  for (const [round,prompt] of FIRST_GREEK_SEVEN.entries()) {
    const result = await s.call('/api/answer', {
      runId:preview.runId,round,answer:prompt.answers[0].locales.el.name,confirm:true,
    });
    assert.equal(result.body.result.score,10);
    if(round<6) await s.call('/api/next',{runId:preview.runId});
  }
  const resumed = (await s.call('/api/state?run='+preview.runId)).body;
  assert.equal(resumed.completed,true);
  assert.equal(resumed.score,70);
  const review = (await s.call('/api/review?run='+preview.runId)).body;
  assert.equal(review.population,0);
  assert.equal(review.betterThan,null);
  for (const [i,prompt] of review.prompts.entries()) {
    assert.equal(prompt.answers.length,FIRST_GREEK_SEVEN[i].expectedAnswers);
    assert.deepEqual(prompt.sources,FIRST_GREEK_SEVEN[i].sources);
  }
  assert.notEqual((await s.call('/api/start',{preview:true})).body.runId,preview.runId);
  assert.equal((await s.env.DB.prepare("SELECT COUNT(*) AS n FROM runs WHERE mode='daily'").first()).n,1);
  for (const local of ['false', undefined]) {
    s.env.LOCAL_DEVELOPMENT=local;
    assert.equal((await s.call('/api/start',{preview:true})).status,404);
    assert.equal((await s.call('/api/state?run='+preview.runId)).status,404);
    assert.equal((await s.call('/api/answer',{runId:preview.runId})).status,404);
    assert.equal((await s.call('/api/review?run='+preview.runId)).status,403);
    assert.ok(!homePage(s.env).includes('data-action="preview"'));
    assert.equal((await s.call('/api/start',{practice:true})).body.prompts[0].id,PILOT[0].id);
  }
  s.env.DB.close();
});

test('revised second preview completes seven scored rounds without touching daily or first preview', async () => {
  const s=service();
  const daily=(await s.call('/api/start',{})).body;
  const first=(await s.call('/api/start',{preview:true})).body;
  const second=(await s.call('/api/start',{preview:'second'})).body;
  assert.equal(second.mode,'practice');
  assert.match(second.previewLabel,/Δεύτερη.*χωρίς ημερομηνία.*υπό έλεγχο/);
  assert.equal(second.prompts.length,7);
  assert.ok(second.prompts.every(p=>!p.answers&&!p.sources));
  assert.equal((await s.call('/api/review?run='+second.runId)).status,403);
  assert.equal((await s.call('/api/start',{preview:'unknown'})).status,404);
  for(const [round,p] of SECOND_GREEK_SEVEN.entries()) {
    if(p.editorialBlock) {
      const bad=await s.call('/api/answer',{runId:second.runId,round,answer:round===5?'τροπολογία':'Αθήνα',skipEditorial:true});
      assert.equal(bad.status,409);
      assert.equal((await s.call('/api/state?run='+second.runId)).body.round,round);
    }
    const request={runId:second.runId,round,...(p.editorialBlock?{skipEditorial:true}:{answer:p.answers[0].locales.el.name})};
    const response=await s.call('/api/answer',request);
    assert.equal(response.status,200);
    assert.equal(response.body.result.score,p.editorialBlock?0:10);
    assert.equal(!!response.body.result.unscored,!!p.editorialBlock);
    if(p.editorialBlock) {
      assert.equal(response.body.result.answerId,null);
      assert.equal(response.body.result.rawAnswer,null);
    }
    assert.equal((await s.call('/api/answer',request)).body.alreadyScored,true);
    if(round<6)await s.call('/api/next',{runId:second.runId});
  }
  const resumed=(await s.call('/api/state?run='+second.runId)).body;
  assert.equal(resumed.completed,true);
  assert.equal(resumed.score,70);
  assert.equal(resumed.results.filter(r=>r.unscored).length,0);
  const review=(await s.call('/api/review?run='+second.runId)).body;
  assert.equal(review.population,0);assert.equal(review.betterThan,null);
  review.prompts.forEach((p,i)=>{
    assert.equal(p.answers.length,SECOND_GREEK_SEVEN[i].expectedAnswers);
    assert.deepEqual(p.sources,SECOND_GREEK_SEVEN[i].sources);
  });
  assert.equal((await s.call('/api/start',{})).body.runId,daily.runId);
  assert.deepEqual((await s.call('/api/state?run='+first.runId)).body.prompts,first.prompts);
  assert.equal((await s.call('/api/start',{practice:true})).body.prompts[0].id,PILOT[0].id);
  assert.equal((await s.env.DB.prepare("SELECT COUNT(*) AS n FROM runs WHERE mode='daily'").first()).n,1);
  assert.equal((await s.env.DB.prepare("SELECT COUNT(*) AS n FROM puzzles WHERE source LIKE '%Δεύτερη%'").first()).n,0);
  for(const local of ['false',undefined]){
    s.env.LOCAL_DEVELOPMENT=local;
    assert.equal((await s.call('/api/start',{preview:'second'})).status,404);
    assert.equal((await s.call('/api/state?run='+second.runId)).status,404);
    assert.equal((await s.call('/api/answer',{runId:second.runId,round:6,skipEditorial:true})).status,404);
    assert.equal((await s.call('/api/review?run='+second.runId)).status,403);
    assert.ok(!homePage(s.env).includes('data-action="preview-second"'));
  }
  s.env.DB.close();
});

test('a saved editorial blocker still requires an explicit unscored continuation', async () => {
  const s=service();
  const run=(await s.call('/api/start',{preview:'second'})).body;
  const saved=await s.env.DB.prepare('SELECT local_preview FROM runs WHERE id=?').bind(run.runId).first();
  const snapshot=JSON.parse(saved.local_preview);
  snapshot.prompts[0].answers=[];
  snapshot.prompts[0].editorialBlock='Εκκρεμεί έλεγχος — χωρίς βαθμολόγηση.';
  await s.env.DB.prepare('UPDATE runs SET local_preview=? WHERE id=?').bind(JSON.stringify(snapshot),run.runId).run();
  const resumed=(await s.call('/api/state?run='+run.runId)).body;
  assert.ok(resumed.prompts[0].editorialBlock);
  assert.equal((await s.call('/api/answer',{runId:run.runId,round:0,answer:'γλυκό',skipEditorial:true})).status,409);
  assert.equal((await s.call('/api/answer',{runId:run.runId,round:0})).status,409);
  const result=(await s.call('/api/answer',{runId:run.runId,round:0,skipEditorial:true})).body.result;
  assert.equal(result.unscored,true);assert.equal(result.score,0);assert.equal(result.rawAnswer,null);
  assert.equal((await s.call('/api/state?run='+run.runId)).body.results[0].unscored,true);
  s.env.DB.close();
});

test('the formerly requested date has no public edition', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-02T10:00:00Z')});
  const env={DB:database(),LOCAL_DEVELOPMENT:'false'};
  const response=await worker.fetch(new Request('http://localhost/api/today'),env);
  assert.deepEqual(await response.json(),{available:false,date:'2026-12-02',resetsAt:resetAt('2026-12-02')});
  const start=await worker.fetch(new Request('http://localhost/api/start',{method:'POST',body:'{}'}),env);
  assert.equal(start.status,404);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM runs').first()).n,0);
  env.DB.close();
});

test('typos score on first submission near the deadline and preserve raw input on reload', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-01T10:00:00Z')});
  const edition = fixture(athensDate());
  edition.prompts[0].answers = [{
    id:'tomato', tier:'plankton', locales:{el:{name:'Ντομάτα',aliases:['Τομάτα']}},
  }];
  edition.prompts[0].expectedAnswers=1;
  const s = service(database(),[edition]);
  s.env.LOCAL_DEVELOPMENT='false';
  const game=(await s.call('/api/start',{})).body;
  t.mock.timers.tick(3000+24999);
  const result=await s.call('/api/answer',{runId:game.runId,round:0,answer:'ντομαατ',confirm:false,previewCorrection:true});
  assert.equal(result.body.correction,undefined);
  assert.equal(result.body.result.answer,'Ντομάτα');
  assert.equal(result.body.result.rawAnswer,'ντομαατ');
  assert.equal(result.body.result.score,10);
  const restored=(await s.call('/api/state?run='+game.runId)).body;
  assert.equal(restored.results[0].rawAnswer,'ντομαατ');
  assert.equal(restored.results[0].answer,'Ντομάτα');
  const duplicate=await s.call('/api/answer',{runId:game.runId,round:0,answer:'ντοματ'});
  assert.equal(duplicate.body.state.score,10);
  s.env.DB.close();

  for (const [elapsed,timeout,score] of [[25001,false,0],[25001,true,10],[26501,true,0]]) {
    const late=service(database(),[edition]);
    late.env.LOCAL_DEVELOPMENT='false';
    const run=(await late.call('/api/start',{})).body;
    t.mock.timers.tick(3000+elapsed);
    const submission=await late.call('/api/answer',{runId:run.runId,round:0,answer:'ντοματ',timeout});
    assert.equal(submission.body.result.score,score);
    late.env.DB.close();
  }
});

test('ambiguous edits request clarification without advancing the round and expire for zero', async () => {
  const edition=fixture(athensDate());
  edition.prompts[0].answers=['Άσπρος','Άσπρες'].map((name,i)=>({
    id:'ambiguous-'+i,tier:'rare',locales:{el:{name,aliases:[]}},
  }));
  edition.prompts[0].expectedAnswers=2;
  const s=service(database(),[edition]);
  const game=(await s.call('/api/start',{})).body;
  const ambiguous=await s.call('/api/answer',{runId:game.runId,round:0,answer:'ασπρασ',confirm:true});
  assert.equal(ambiguous.body.ambiguous,true);
  assert.match(ambiguous.body.message,/πιο συγκεκριμένα/);
  const unchanged=(await s.call('/api/state?run='+game.runId)).body;
  assert.equal(unchanged.round,0);
  assert.equal(unchanged.score,0);
  assert.equal(unchanged.results.length,0);
  assert.equal(unchanged.roundStart,game.roundStart);
  await s.env.DB.prepare('UPDATE runs SET round_start=? WHERE id=?').bind(Date.now()-25001,game.runId).run();
  const expired=await s.call('/api/answer',{runId:game.runId,round:0,answer:'ασπρασ',timeout:true});
  assert.equal(expired.body.result.answer,null);
  assert.equal(expired.body.result.rawAnswer,'ασπρασ');
  assert.equal(expired.body.result.score,0);
  assert.equal(expired.body.state.round,1);
  s.env.DB.close();
});
