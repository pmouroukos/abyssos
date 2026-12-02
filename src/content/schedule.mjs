import { FIRST_GREEK_SEVEN } from './first-greek-seven.mjs';
import { SECOND_GREEK_EDITION } from './second-greek-seven.mjs';

// Requested Athens dates awaiting editorial approval; never served as daily games.
export const PENDING_EDITIONS = [SECOND_GREEK_EDITION];

// Add one reviewed { date, prompts } edition per Athens calendar date.
export const DAILY_EDITIONS = [
    {
    date: '2026-11-30',
    prompts: FIRST_GREEK_SEVEN,
    }
];
