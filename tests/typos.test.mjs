import test from 'node:test';
import assert from 'node:assert/strict';
import { matchAnswer } from '../public/rules.mjs';

const tomato = { id: 'tomato', answer: 'Ντομάτα', aliases: ['Τομάτα', 'Ντομάτες'], tier: 'plankton' };

test('one full-word edit accepts deletions, insertions, substitutions and adjacent swaps', () => {
  for (const word of ['ντοματ', 'ντομαατ', 'ντομματα', 'ντοματαα', 'ντομχτα', 'ντμοατα', 'ντοματε']) {
    const match = matchAnswer(word, [tomato]);
    assert.equal(match?.id, 'tomato', word);
    assert.equal(match.typo, true);
    assert.equal(match.correction, false);
  }
  for (const word of ['ντομ', 'ντομτ', 'ντο μα', 'καρέκλα', 'ντμτα', 'ντομάτα και αγγούρι']) {
    assert.equal(matchAnswer(word, [tomato]), null, word);
  }
});

test('exact canonical and alias matches take precedence over fuzzy candidates', () => {
  const close = { id: 'other', answer: 'Ντομάτο', aliases: ['Τομάτο'], tier: 'rare' };
  assert.equal(matchAnswer('ΝΤΟΜΆΤΑ', [close, tomato]).id, 'tomato');
  const alias = matchAnswer('ΤΟΜΑΤΑ', [close, tomato]);
  assert.equal(alias.id, 'tomato');
  assert.equal(alias.correction, true);
  assert.equal(alias.typo, undefined);
});

test('ambiguous edits are grouped by answer ID, independently of order and alias count', () => {
  const first = { id:'white', answer:'Άσπρος', aliases:['Άσπρου'], tier:'rare' };
  const second = { id:'whites', answer:'Άσπρες', aliases:[], tier:'schooler' };
  assert.deepEqual(matchAnswer('ασπρασ', [first,second]), {ambiguous:true});
  assert.deepEqual(matchAnswer('ασπρασ', [second,first]), {ambiguous:true});
  assert.equal(matchAnswer('ασπρασ', [first]).id, 'white');
  assert.equal(matchAnswer('ασπρασ', [first, {...second,id:first.id}]).id, 'white');
});

test('short names and aliases remain exact-only and partial phrases do not match', () => {
  const answers = [{id:'feta',answer:'Φέτα',aliases:['φέτες'],tier:'plankton'}];
  assert.equal(matchAnswer('ΦΕΤΑ',answers).id,'feta');
  for (const word of ['φεττα','φεταα','φετε','φτας']) assert.equal(matchAnswer(word,answers),null);
  assert.equal(matchAnswer('Μακεδονία', [{id:'region',answer:'Κεντρική Μακεδονία',aliases:[],tier:'rare'}]),null);
});
