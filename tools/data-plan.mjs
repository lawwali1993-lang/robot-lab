// Decide which months contain days that must be (re)fetched. Prints a JSON array of "YYYY-MM".
// A day is final once it has been fetched after it ended ("verified"); unverified or missing days are refetched.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { decodeBars } from '../www/js/data/binfmt.js';
import { DAY, tradingDays, monthRange } from './duka.mjs';
const sym = process.argv[2] || 'XAUUSD', from = process.argv[3] || '2025-01';
const file = `data/${sym}_M1.btxd`;
const verF = `data/${sym}_M1.days.json`;
const verified = fs.existsSync(verF) ? JSON.parse(fs.readFileSync(verF, 'utf8')).verified || {} : {};
const have = new Map();
if (fs.existsSync(file)) {
  const b = decodeBars(zlib.gunzipSync(fs.readFileSync(file))).bars;
  for (let i = 0; i < b.length; i++) { const d = Math.floor(b.t[i] / DAY); have.set(d, (have.get(d) || 0) + 1); }
}
const now = new Date();
const months = [];
for (let y = +from.slice(0, 4), m = +from.slice(5, 7); y < now.getUTCFullYear() || (y === now.getUTCFullYear() && m <= now.getUTCMonth() + 1); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
const out = [];
const today = Math.floor(Date.now() / DAY) * DAY;
let missingTotal = 0;
for (const ym of months) {
  const [a, b] = monthRange(ym);
  const days = tradingDays(a, Math.min(b, today + DAY));
  const need = days.filter((d) => verified[new Date(d).toISOString().slice(0, 10)] === undefined);
  missingTotal += need.length;
  if (need.length) out.push(ym);
}
console.error(`months ${months.length}, unverified days ${missingTotal}, months to fetch: ${out.join(' ')}`);
process.stdout.write(JSON.stringify(out));
