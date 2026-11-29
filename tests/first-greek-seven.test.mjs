import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_GREEK_SEVEN } from '../src/content/first-greek-seven.mjs';
import { createCalendar, greekEdition } from '../src/content/catalog.mjs';
import { matchAnswer } from '../public/rules.mjs';

test('review candidate scores only within its seven source-defined categories', () => {
  const date = '2099-01-01';
  const review = createCalendar([{ date, prompts: FIRST_GREEK_SEVEN }]);
  const { prompts } = greekEdition(date, 'daily', review);
  assert.deepEqual(prompts.map(p => p.answers.length), [7, 13, 12, 10, 11, 12, 8]);
  const rejected = ['κάπαρη', 'Μακεδονία', 'Πολίτης', 'Μεγάλη Πρέσπα', 'Ακρόπολη', 'Μινώταυρος', 'μελτέμι'];
  prompts.forEach((prompt, index) => {
    for (const answer of prompt.answers) {
      for (const spelling of [answer.answer, ...answer.aliases]) {
        assert.equal(matchAnswer(spelling, prompt.answers)?.id, answer.id);
      }
    }
    assert.equal(matchAnswer(rejected[index], prompt.answers), null);
  });
});
