// Snapshot the live world database (consistent, even while the server runs) into
// data/backups/ and keep the newest 14. Run daily from cron and before every deploy.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
const db = process.argv[2] || path.join(import.meta.dirname, '..', 'data', 'world.db');
const dir = path.join(path.dirname(db), 'backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const out = path.join(dir, `world-${stamp}.db`);
if (fs.existsSync(out)) fs.unlinkSync(out);
const src = new DatabaseSync(db);
src.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
src.close();
const all = fs.readdirSync(dir).filter((f) => /^world-.*\.db$/.test(f)).sort();
for (const f of all.slice(0, Math.max(0, all.length - 14))) fs.unlinkSync(path.join(dir, f));
console.log(`backup: ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, keeping ${Math.min(all.length, 14)})`);
