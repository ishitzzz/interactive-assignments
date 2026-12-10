import sqlite3, json, time

def opt(t, c=False, mis='', rt='', rb=''):
    return {'text': t, 'correct': c, 'misconception': mis, 'remedial': {'title': rt, 'body': rb}}

lesson = {
    'title': 'Two topics, one skipped',
    'summary': 'By the end you will be able to do both.',
    'language': 'English',
    'concepts': [
        {'id': 'c1', 'name': 'Topic A', 'reteach': {'title': 'A again', 'body': 'A explained again.'}},
        {'id': 'c2', 'name': 'Topic B', 'reteach': {'title': 'B again', 'body': 'B explained again.'}},
    ],
    'blocks': [
        {'type': 'text', 'concept': 'c1', 'heading': 'Topic A', 'body': 'Text for A.'},
        {'type': 'question', 'id': 'q1', 'concept': 'c1', 'difficulty': 2, 'stem': 'Which one is A?',
         'options': [opt('A', True), opt('B', False, 'confused', 'A is A', 'It is A.')],
         'explanation': 'A is A.', 'hint': 'Think A.', 'hint_after_seconds': 20},
        {'type': 'text', 'concept': 'c2', 'heading': 'Topic B', 'body': 'Text for B.'},
        {'type': 'question', 'id': 'q2', 'concept': 'c2', 'difficulty': 2, 'stem': 'Which one is B?',
         'options': [opt('B', True), opt('A', False, 'confused', 'B is B', 'It is B.')],
         'explanation': 'B is B.', 'hint': 'Think B.', 'hint_after_seconds': 20},
    ],
}
db = sqlite3.connect('/tmp/g290.sqlite')
db.execute('create table if not exists assignments (id TEXT PRIMARY KEY, teacher_key TEXT, topic TEXT, level TEXT, board TEXT, language TEXT, status TEXT, error TEXT, lesson TEXT, created_at INTEGER, progress TEXT, owner_id TEXT, title TEXT, archived INTEGER DEFAULT 0)')
db.execute('insert or replace into assignments values (?,?,?,?,?,?,?,?,?,?,?,?,?,0)',
           ('twotopic', 'tk1', 'Two topics', 'Class 8', 'CBSE', 'English', 'ready', None,
            json.dumps(lesson), int(time.time() * 1000), '{}', 'local', 'Two topics, one skipped'))
db.commit()
print('seeded twotopic')
