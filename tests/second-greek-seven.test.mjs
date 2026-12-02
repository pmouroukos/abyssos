import test from 'node:test';
import assert from 'node:assert/strict';
import { SECOND_GREEK_SEVEN, SECOND_GREEK_EDITION } from '../src/content/second-greek-seven.mjs';
import { FIRST_GREEK_SEVEN } from '../src/content/first-greek-seven.mjs';
import { PILOT } from '../src/content/pilot.mjs';
import { DAILY_EDITIONS, PENDING_EDITIONS } from '../src/content/schedule.mjs';
import { calendar, createCalendar, editorialPreview, validateEditorialPrompts } from '../src/content/catalog.mjs';
import { matchAnswer, normalize } from '../public/rules.mjs';

test('candidate has no reserved date; even a complete bank needs explicit approval before publication', () => {
  assert.deepEqual(DAILY_EDITIONS, [{date:'2026-11-30', prompts:FIRST_GREEK_SEVEN}]);
  assert.deepEqual([...calendar.keys()], ['2026-11-30']);
  assert.equal(PENDING_EDITIONS[0], SECOND_GREEK_EDITION);
  assert.ok(!Object.hasOwn(SECOND_GREEK_EDITION, 'date'));
  assert.equal(SECOND_GREEK_EDITION.status, 'needs-review');
  assert.throws(() => createCalendar([SECOND_GREEK_EDITION]), /Unapproved/);
  assert.throws(() => createCalendar([{...SECOND_GREEK_EDITION,date:'2030-01-01'}]), /Unapproved/);
  assert.throws(() => createCalendar([{date:'2030-01-01',status:'typo',prompts:SECOND_GREEK_SEVEN}]), /Unapproved/);
  // Synthetic approved fixture only: never added to DAILY_EDITIONS.
  assert.equal(createCalendar([{date:'2030-01-01',status:'approved',prompts:SECOND_GREEK_SEVEN}]).size,1);
});

test('all seven revised banks score exact names and aliases without collisions or editorial skips', () => {
  const {prompts} = editorialPreview('2030-01-01', SECOND_GREEK_SEVEN);
  assert.deepEqual(SECOND_GREEK_SEVEN.map(p=>p.expectedAnswers), [5,6,10,9,5,6,13]);
  assert.equal(prompts.reduce((sum,p)=>sum+p.answers.length,0),54);
  const ids = new Set([...FIRST_GREEK_SEVEN,...PILOT].flatMap(p=>[p.id,...p.answers.map(a=>a.id)]));
  const rejected = ['καυτερό','Κυνόδοντας','Άνδρος','Αθηνά','sphere','Μάρτιος','Βόλος'];
  prompts.forEach((p,i) => {
    assert.match(SECOND_GREEK_SEVEN[i].originalText, /^Ονόμασε /);
    assert.match(p.text,/^(Ονόμασε|Γράψε) /);
    assert.ok(!p.editorialBlock);
    for (const id of [p.id, ...p.answers.map(a=>a.id)]) {assert.ok(!ids.has(id));ids.add(id);}
    for (const a of p.answers) for (const word of [a.answer,...a.aliases]) {
      assert.equal(matchAnswer(word, p.answers)?.id, a.id, word);
    }
    assert.equal(matchAnswer(rejected[i],p.answers),null,rejected[i]);
  });
  const broken=structuredClone(SECOND_GREEK_SEVEN);broken[0].answers.pop();
  assert.throws(()=>validateEditorialPrompts(broken));
  const blocked=structuredClone(SECOND_GREEK_SEVEN);
  blocked[0].answers=[];blocked[0].expectedAnswers=0;blocked[0].editorialBlock='Εκκρεμεί έλεγχος';
  assert.doesNotThrow(()=>validateEditorialPrompts(blocked));
  assert.throws(()=>createCalendar([{date:'2030-01-01',status:'approved',prompts:blocked}]),/blocker/);
});

test('islands cover the alpha-free main islands of all 19 Cyclades municipalities, including Sifnos and Ios', () => {
  // Independent transcription of the main islands corresponding to article 1's 19 municipalities.
  const islands='Σύρος,Άνδρος,Νάξος,Θήρα,Τήνος,Κίμωλος,Φολέγανδρος,Ανάφη,Σίκινος,Αντίπαρος,Μύκονος,Κέα,Σέριφος,Κύθνος,Σίφνος,Αμοργός,Ίος,Μήλος,Πάρος'.split(',');
  assert.equal(islands.length,19);
  const answers=SECOND_GREEK_SEVEN[2].answers;
  assert.deepEqual(answers.map(a=>a.locales.el.name).sort(),islands.filter(n=>!normalize(n).includes('α')).sort());
  for(const a of answers) for(const name of [a.locales.el.name,...a.locales.el.aliases]) assert.ok(!normalize(name.toUpperCase().normalize('NFD')).includes('α'));
  const prompt=editorialPreview('2030-01-01',SECOND_GREEK_SEVEN).prompts[2];
  for(const word of ['Σίφνος','Σίφνο','Ίος','ΙΟ']) assert.ok(matchAnswer(word,prompt.answers),word);
  for(const word of ['Κουφονήσι','Κρήτη','Σάμος']) assert.equal(matchAnswer(word,prompt.answers),null,word);
});

test('the Greek word game is the exact rios subset of the twelve months; cases keep the same ID', () => {
  const months='Ιανουάριος,Φεβρουάριος,Μάρτιος,Απρίλιος,Μάιος,Ιούνιος,Ιούλιος,Αύγουστος,Σεπτέμβριος,Οκτώβριος,Νοέμβριος,Δεκέμβριος'.split(',');
  const prompt=editorialPreview('2030-01-01',SECOND_GREEK_SEVEN).prompts[5];
  assert.deepEqual(prompt.answers.map(a=>a.answer),months.filter(n=>normalize(n).endsWith('ριοσ')));
  assert.equal(matchAnswer('Ιανουαρίου',prompt.answers).id,matchAnswer('Ιανουάριος',prompt.answers).id);
  for(const word of ['Μάρτιος','Απρίλιος','Γενάρης','Φλεβάρης','1']) assert.equal(matchAnswer(word,prompt.answers),null,word);
});

test('the English round no longer claims to grade all Greek-derived words', () => {
  const prompt=editorialPreview('2030-01-01',SECOND_GREEK_SEVEN).prompts[4];
  assert.match(prompt.text,/πλατωνικά στερεά/);
  assert.equal(matchAnswer('hexahedron',prompt.answers).id,matchAnswer('cube',prompt.answers).id);
  for(const word of ['democracy','biology','photo']) assert.equal(matchAnswer(word,prompt.answers),null);
  assert.ok(!prompt.sources.some(s=>s.includes('britishcouncil')));
});
