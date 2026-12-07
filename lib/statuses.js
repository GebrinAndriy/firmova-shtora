import { getItem, hgetall } from './store.js';

export const СТАТУСИ = 'lead-status:h';
const СТАТУСИ_СТАРІ = 'lead-status';
// Renamed statuses: leads saved under the old name show the new one (nothing is rewritten).
const ПЕРЕЙМЕНОВАНІ = { 'в роботі': 'відписано' };
export const статус = s => ПЕРЕЙМЕНОВАНІ[s] || s;

export async function усіСтатуси() {
  const [старі, нові] = await Promise.all([
    getItem(СТАТУСИ_СТАРІ).then(x => x || {}).catch(() => ({})),
    hgetall(СТАТУСИ).catch(() => ({}))
  ]);
  const всі = { ...старі, ...нові };
  for (const id of Object.keys(всі)) всі[id] = статус(всі[id]);
  return всі;
}
