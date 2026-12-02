import { normalize, ROUNDS, TIERS } from '../../public/rules.mjs';
import { PILOT } from './pilot.mjs';
import { DAILY_EDITIONS } from './schedule.mjs';

const hasText = value => typeof value === 'string' && value.trim().length > 0;

function registerId(id, ids, context) {
  if (!hasText(id) || id.trim() !== id || ids.has(id)) {
    throw new Error(`${context}: missing or duplicate ID "${id}"`);
  }
  ids.add(id);
}

function validatePrompts(label, prompts, ids, questions, allowBlocked = false) {
  if (!Array.isArray(prompts) || prompts.length !== ROUNDS) throw new Error(`${label}: expected 7 prompts`);
  for (const prompt of prompts) {
    registerId(prompt.id, ids, label);
    const context = `${label} / ${prompt.id}`;
    if (prompt.editorialBlock !== undefined && (!allowBlocked || !hasText(prompt.editorialBlock))) {
      throw new Error(`${context}: editorial blocker cannot be published`);
    }
    const el = prompt.locales?.el;
    if (!hasText(el?.text) || !hasText(el.rule)) throw new Error(`${context}: missing Greek question or rule`);
    const question = normalize(el.text);
    if (questions.has(question)) throw new Error(`${context}: repeated question`);
    questions.add(question);
    if (!Array.isArray(prompt.sources) || !prompt.sources.length || !prompt.sources.every(
      url => typeof url === 'string' && URL.canParse(url) && ['https:', 'http:'].includes(new URL(url).protocol)
    )) throw new Error(`${context}: expected source URLs`);
    if (!Array.isArray(prompt.answers) || (!prompt.answers.length && !prompt.editorialBlock) || prompt.answers.length !== prompt.expectedAnswers
      || (prompt.editorialBlock && prompt.answers.length)) {
      throw new Error(`${context}: expected ${prompt.expectedAnswers} reviewed answers`);
    }
    const spellings = new Map();
    for (const answer of prompt.answers) {
      registerId(answer.id, ids, context);
      const name = answer.locales?.el?.name, aliases = answer.locales?.el?.aliases;
      if (!Object.hasOwn(TIERS, answer.tier) || !hasText(name) || !Array.isArray(aliases)) {
        throw new Error(`${context} / ${answer.id}: invalid tier, name or aliases`);
      }
      for (const word of [name, ...aliases]) {
        const key = normalize(word);
        if (!hasText(word) || !key.trim() || word.length > 256 || (spellings.has(key) && spellings.get(key) !== answer.id)) {
          throw new Error(`${context} / ${answer.id}: invalid or ambiguous spelling "${word}"`);
        }
        spellings.set(key, answer.id);
      }
    }
  }
}

export function createCalendar(editions) {
  const days = new Map(), ids = new Set(), questions = new Set();
  validatePrompts('pilot', PILOT, ids, questions);
  for (const { date, prompts, status } of editions) {
    if (status !== undefined && status !== 'approved') throw new Error('Unapproved edition cannot be published');
    const parsed = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10) !== date || days.has(date)) {
      throw new Error(`Invalid or duplicate Athens date: ${date}`);
    }
    validatePrompts(date, prompts, ids, questions);
    days.set(date, prompts);
  }
  return days;
}

export const calendar = createCalendar(DAILY_EDITIONS);

// Build-time validation does not assign a publication or session date.
export function validateEditorialPrompts(prompts) {
  validatePrompts('local preview', prompts, new Set(), new Set(), true);
}

// Only the LOCAL_DEVELOPMENT-gated start handler may serve this result.
// Daily validation remains strict: a blocked round can never enter createCalendar.
export function editorialPreview(date, prompts) {
  validateEditorialPrompts(prompts);
  return greekEdition(date, 'daily', new Map([[date, prompts]]));
}

export function greekEdition(date, mode, days = calendar) {
  const practice = mode === 'practice';
  const prompts = practice ? PILOT : days.get(date);
  if (!prompts) return null;
  return {
    date, dayNumber: 1 + Math.round((Date.parse(date) - Date.UTC(2026, 10, 29)) / 86400000),
    source: practice ? 'Abyssos · Πιλοτική επτάδα' : 'Abyssos · Ημερήσια επτάδα',
    prompts: prompts.map(({ id, locales, sources, answers, editorialBlock }) => ({
      id, ...locales.el, sources,
      ...(editorialBlock ? { editorialBlock } : {}),
      answers: answers.map(({ id, tier, locales }) => ({ id, tier, answer: locales.el.name, aliases: locales.el.aliases })),
    })),
  };
}
