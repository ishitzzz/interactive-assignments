import { readFileSync } from 'node:fs';
import { db } from './db.js';

export const SHOWCASE_ID = 'stackhi';

export function ensureShowcase() {
  const f = new URL('../data/showcase.json', import.meta.url).pathname;
  const { id, lesson } = JSON.parse(readFileSync(f, 'utf8'));
  const json = JSON.stringify(lesson);
  const cur = db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id);
  if (!cur) {
    db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,title,lesson,created_at,progress) VALUES(?,?,?,?,?,?,'ready',?,?,?,'Ready')")
      .run(id, '', lesson.topic || lesson.title, lesson.level || '', lesson.board || '', lesson.language || 'English', lesson.title, json, Date.now());
    return 'inserted';
  }
  if (cur.lesson !== json) { db.prepare('UPDATE assignments SET lesson=?, title=? WHERE id=?').run(json, lesson.title, id); return 'updated'; }
  return 'unchanged';
}
