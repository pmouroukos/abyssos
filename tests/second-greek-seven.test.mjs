import test from 'node:test';
import assert from 'node:assert/strict';
import { SECOND_GREEK_SEVEN, SECOND_GREEK_EDITION } from '../src/content/second-greek-seven.mjs';
import { FIRST_GREEK_SEVEN } from '../src/content/first-greek-seven.mjs';
import { DAILY_EDITIONS, PENDING_EDITIONS } from '../src/content/schedule.mjs';
import { calendar, createCalendar, editorialPreview } from '../src/content/catalog.mjs';
import { matchAnswer, normalize } from '../public/rules.mjs';

test('second edition is dated but blocked; November 30 is unchanged and remains the only live edition', () => {
  assert.deepEqual(DAILY_EDITIONS, [{date:'2026-11-30', prompts:FIRST_GREEK_SEVEN}]);
  assert.deepEqual([...calendar.keys()], ['2026-11-30']);
  assert.equal(PENDING_EDITIONS[0], SECOND_GREEK_EDITION);
  assert.equal(SECOND_GREEK_EDITION.date, '2026-12-02');
  assert.equal(SECOND_GREEK_EDITION.timeZone, 'Europe/Athens');
  assert.equal(SECOND_GREEK_EDITION.status, 'needs-review');
  assert.throws(() => createCalendar([SECOND_GREEK_EDITION]), /blocker cannot be published/);
});

test('scoped banks have independent expected counts, unique aliases, and explicit empty research blockers', () => {
  const {prompts} = editorialPreview('2026-12-02', SECOND_GREEK_SEVEN);
  assert.deepEqual(SECOND_GREEK_SEVEN.map(p=>p.expectedAnswers), [14,6,13,4,5,0,0]);
  assert.deepEqual(prompts.map(p=>p.answers.length), [14,6,13,4,5,0,0]);
  const ids = new Set(FIRST_GREEK_SEVEN.flatMap(p=>[p.id,...p.answers.map(a=>a.id)]));
  const rejected = ['μπουγάτσα','Κυνόδοντας','Σίφνος','Καραϊσκάκης','biology','τροπολογία','Αθήνα'];
  prompts.forEach((p,i) => {
    assert.match(SECOND_GREEK_SEVEN[i].originalText, /^Ονόμασε /);
    for (const id of [p.id, ...p.answers.map(a=>a.id)]) {assert.ok(!ids.has(id));ids.add(id);}
    for (const a of p.answers) for (const word of [a.answer,...a.aliases]) {
      assert.equal(matchAnswer(word, p.answers)?.id, a.id, word);
    }
    assert.equal(matchAnswer(rejected[i],p.answers),null,rejected[i]);
    assert.equal(!!p.editorialBlock,i>=5);
  });
  for (const mutate of [p=>p[0].answers.pop(),p=>p[5].answers.push(p[0].answers[0]),p=>p[5].editorialBlock='']) {
    const broken=structuredClone(SECOND_GREEK_SEVEN);mutate(broken);
    assert.throws(()=>editorialPreview('2026-12-02',broken));
  }
});

test('island bank is exactly the alpha-free subset of the 30-name ELSTAT table after game normalization', () => {
  // Independent transcription of table 2, printed p.11 (2024 Q2), including excluded names.
  const table = 'Κρήτη,Εύβοια,Ρόδος,Κέρκυρα,Λέσβος,Χίος,Ζάκυνθος,Σαλαμίνα,Κως,Κεφαλληνία,Σάμος,Λευκάδα,Σύρος,Νάξος,Κάλυμνος,Λήμνος,Θήρα,Πάρος,Θάσος,Αίγινα,Μύκονος,Τήνος,Ικαρία,Άνδρος,Λέρος,Κάρπαθος,Σκιάθος,Μήλος,Σκόπελος,Σπέτσες'.split(',');
  const answers=SECOND_GREEK_SEVEN[2].answers;
  assert.equal(table.length,30);
  assert.deepEqual(answers.map(a=>a.locales.el.name),table.filter(name=>!normalize(name).includes('α')));
  for(const a of answers) for(const name of [a.locales.el.name,...a.locales.el.aliases]) {
    assert.ok(!normalize(name).includes('α'));
    assert.ok(!normalize(name.toUpperCase().normalize('NFD')).includes('α'));
  }
  assert.ok(normalize('Άνδρος').includes('α'));
  assert.ok(normalize('Σάμος').includes('α'));
});
