// Tiny persistent store: one JSON file, written atomically (temp file + rename),
// debounced. Enough for a single-process server; swap for SQL/Postgres when scaling out.
import fs from 'node:fs';
import path from 'node:path';

export class Store {
  constructor(file) {
    this.file = file;
    this.data = { users: {}, sessions: {}, matches: [], seq: 1 };
    if (file && fs.existsSync(file)) {
      try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); }
      catch (e) { console.error('[db] could not read', file, e.message); }
    }
    this.timer = null;
  }
  save() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 250);
  }
  flush() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
  close() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.flush(); }
}
