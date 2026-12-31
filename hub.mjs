// 읽어 온 목록과 결과물을 저장하고 화면(피드·작업, 칸을 누르면 상세)을 보여 준다. 스스로 실행하는 작업은 없다.
// 화면은 127.0.0.1에서만 열린다. 밖에서 볼 때는 Tailscale 주소와 로그인 이름(owner)을 적은 사람에게만 열린다.
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, timingSafeEqual } from 'node:crypto';
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { media, pack } from './chats/media.mjs';
import { state } from './state.mjs';
import { AIS, ASSETS, GIVE_UP, RESUME, groups, helper, knock, labels, lobby, page, sheets, short, talk } from './page.mjs';
export const clock = () => Math.floor(Date.now() / 1000);
const str = (v, n) => (v == null ? null : String(v).slice(0, n));
const int = v => (Number.isFinite(v) ? Math.floor(v) : null);
const SHOT = /^m[0-9a-f]{20}$/,
  DOOR = /^(https:\/\/claude\.ai\/code\/session_\w+|codex:\/\/threads\/[\w-]+)$/; // AI 대화의 결과물 번호, 그 앱의 대화를 여는 주소
// AI가 만든 페이지는 출처 없는 틀에 가둔다: 스크립트는 돌아도 허브에도 바깥에도 닿지 못한다. TELL은 누른 자리의 글을 화면에 알린다
const CAGE =
    "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'",
  TELL = Buffer.from(
    "<script>{const f=e=>{const s=(String(getSelection())||e.target.innerText||e.target.alt||'').replace(/\\s+/g,' ').trim().slice(0,80);s&&parent.postMessage({hint:s},'*')};for(const t of['click','pointerup'])addEventListener(t,f,true);document.addEventListener('selectionchange',f)}</script>",
  ); // click만 들으면 아이폰에서는 누를 수 없는 글(표의 칸, 제목)을 눌러도 오지 않는다
export function open(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS host(id TEXT PRIMARY KEY, seen INTEGER);
    CREATE TABLE IF NOT EXISTS job(id TEXT PRIMARY KEY, host TEXT, source TEXT, name TEXT, place TEXT, kind TEXT, cadence TEXT, enabled INTEGER,
      run INTEGER, ok INTEGER, last_ok INTEGER, next INTEGER, note TEXT, grace INTEGER, every INTEGER, seen INTEGER, alerted INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS post(id TEXT PRIMARY KEY, job TEXT, name TEXT, at INTEGER, title TEXT, text TEXT, md INTEGER);
    CREATE INDEX IF NOT EXISTS post_at ON post(at);
    CREATE TABLE IF NOT EXISTS run(job TEXT, at INTEGER, ok INTEGER, took INTEGER, n INTEGER, text TEXT, PRIMARY KEY(job, at)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS label(id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE IF NOT EXISTS pic(id TEXT PRIMARY KEY, at INTEGER, data BLOB);
    CREATE TABLE IF NOT EXISTS shot(id TEXT PRIMARY KEY, at INTEGER, note TEXT, data BLOB);
    CREATE TABLE IF NOT EXISTS seen(chat TEXT PRIMARY KEY, at INTEGER); INSERT OR IGNORE INTO seen VALUES('*', unixepoch());
    CREATE TABLE IF NOT EXISTS command(id INTEGER PRIMARY KEY, job TEXT, verb TEXT, at INTEGER, done INTEGER, result TEXT);`);
  const has = new Set(
    db
      .prepare('PRAGMA table_info(job)')
      .all()
      .map(c => c.name),
  );
  for (const [c, t] of [
    ['can', "TEXT NOT NULL DEFAULT ''"],
    ['warn', "TEXT NOT NULL DEFAULT ''"],
    ['does', "TEXT NOT NULL DEFAULT ''"],
    ['last', 'TEXT'],
    ['last_at', 'INTEGER'],
    ['project', "TEXT NOT NULL DEFAULT ''"],
    ['part', "TEXT NOT NULL DEFAULT ''"],
    ['by', "TEXT NOT NULL DEFAULT ''"],
    ['todo', "TEXT NOT NULL DEFAULT ''"],
    ['acts', "TEXT NOT NULL DEFAULT ''"],
    ['running', 'INTEGER NOT NULL DEFAULT 0'],
    ['more', "TEXT NOT NULL DEFAULT ''"],
  ])
    if (!has.has(c)) db.exec(`ALTER TABLE job ADD COLUMN ${c} ${t}`);
  const ch = new Set(
    db
      .prepare('PRAGMA table_info(command)')
      .all()
      .map(c => c.name),
  );
  for (const [c, t] of [
    ['args', 'TEXT'],
    ['out', 'TEXT'],
    ['began', 'INTEGER'],
    ['go', 'INTEGER'],
    ['doing', 'TEXT'],
    ['halt', 'INTEGER'],
  ])
    if (!ch.has(c)) db.exec(`ALTER TABLE command ADD COLUMN ${c} ${t}`); // doing: 지금 하는 일, halt: 사용자가 멈추라고 함
  if (
    !db
      .prepare('PRAGMA table_info(post)')
      .all()
      .some(c => c.name === 'line')
  )
    db.exec('ALTER TABLE post ADD COLUMN line TEXT; ALTER TABLE post ADD COLUMN pics TEXT'); // line: 상세의 한 줄, pics: 영상 표지
  if (
    !db
      .prepare('PRAGMA table_info(host)')
      .all()
      .some(c => c.name === 'ask')
  )
    db.exec("ALTER TABLE host ADD COLUMN ask TEXT NOT NULL DEFAULT ''"); // 요청을 처리할 AI의 이름. 비어 있으면 입력창이 없다
  return db;
}
const UPSERT = `INSERT INTO job(id,host,source,name,place,kind,cadence,enabled,run,ok,last_ok,next,note,grace,every,seen,can,warn,does,last,last_at,project,part,by,todo,acts,running,more) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(id) DO UPDATE SET source=excluded.source,name=excluded.name,place=excluded.place,kind=excluded.kind,cadence=excluded.cadence,enabled=excluded.enabled,run=excluded.run,ok=excluded.ok,
  last_ok=COALESCE(excluded.last_ok,job.last_ok),next=excluded.next,note=excluded.note,grace=excluded.grace,every=COALESCE(excluded.every,job.every),seen=excluded.seen,can=excluded.can,warn=excluded.warn,does=excluded.does,last=excluded.last,last_at=excluded.last_at,project=excluded.project,part=excluded.part,by=excluded.by,todo=excluded.todo,acts=excluded.acts,running=excluded.running,more=excluded.more`;
const shotsOf = l =>
  (l ?? [])
    .filter(p => SHOT.test(p.id))
    .slice(0, 12)
    .map(p => ({ id: p.id, v: p.v ? 1 : 0, ...(p.w && { w: 1 }), name: str(p.name, 80) ?? '' }));
// 그림 재료: 지금 회차를 시작한 때, 지난 회차에 걸린 초, 방울, 계기(값·기준·경보)
const more = j =>
  JSON.stringify({
    began: int(j.began),
    took: int(j.took),
    bubbles: Array.isArray(j.bubbles) ? j.bubbles.slice(0, 5).map(([w, n]) => [str(w, 30), str(n, 12) ?? '']) : null,
    gauge: j.gauge?.items
      ? {
          at: int(j.gauge.at),
          stale: int(j.gauge.stale) || 900,
          time: str(j.gauge.time, 8) ?? '',
          rest: !!j.gauge.rest,
          note: str(j.gauge.note, 60) ?? '',
          alarm: (j.gauge.alarm ?? []).slice(0, 3).map(a => [str(a[0], 8), str(a[1], 60) ?? '']),
          items: j.gauge.items
            .filter(i => Number.isFinite(i.v))
            .slice(0, 4)
            .map(i => ({
              name: str(i.name, 12) ?? '',
              v: i.v,
              limit: Number.isFinite(i.limit) ? i.limit : null,
              unit: str(i.unit, 6) ?? '',
              crit: str(i.crit, 6) ?? '',
            })),
        }
      : null,
    dirs: Array.isArray(j.dirs) ? j.dirs.slice(0, 60).map(d => str(d, 40)) : undefined,
    kinds: Array.isArray(j.kinds)
      ? j.kinds.slice(0, 20).map(([k, l]) => [str(k, 24) ?? '', (l ?? []).slice(0, 60).map(s => str(s, 40) ?? '')])
      : undefined,
    quota:
      j.quota &&
      Object.fromEntries(
        Object.entries(j.quota)
          .slice(0, 5)
          .map(([k, l]) => [
            str(k, 20),
            (l ?? []).slice(0, 3).map(([n, left, at]) => [str(n, 8) ?? '', Math.max(0, Math.min(100, int(left) || 0)), int(at) || 0]),
          ]),
      ), // AI마다 남은 한도 [이름, 남은 %, 다시 차는 때]
    rooms: Array.isArray(j.rooms)
      ? j.rooms.slice(0, 90).map(c => ({
          id: str(c.id, 80),
          kind: str(c.kind, 24) ?? '',
          sub: str(c.sub, 40) ?? '',
          app: str(c.app, 20) ?? '',
          link: DOOR.test(c.link ?? '') ? c.link : '',
          ask: str(c.ask, 300) ?? '',
          key: str(c.key, 80),
          from: str(c.from, 20) ?? '',
          held: !!c.held,
          mine: !!c.mine,
          ...(c.under && { under: str(c.under, 80) }), // 이 일을 맡긴 대화
          ...(int(c.reset) && { reset: int(c.reset) }),
          title: str(c.title, 80) ?? '',
          dir: str(c.dir, 40) ?? '',
          who: str(c.who, 20) ?? '',
          at: int(c.at),
          state: str(c.state, 8) ?? '',
          ...(c.hear && { hear: true }),
          ...(c.quiz && {
            quiz: {
              id: str(c.quiz.id, 12),
              list: (c.quiz.list ?? []).slice(0, 4).map(q => ({
                head: str(q.head, 40) ?? '',
                q: str(q.q, 600) ?? '',
                multi: !!q.multi,
                opts: (q.opts ?? []).slice(0, 6).map(o => ({ name: str(o.name, 120) ?? '', say: str(o.say, 300) ?? '' })),
              })),
            },
          }),
          want: (c.want ?? []).slice(0, 4).map(w => ({ id: str(w.id, 12), what: str(w.what, 1500) ?? '', ok: !!w.ok, web: !!w.web })),
          turns: (c.turns ?? []).slice(-12).map(t => ({
            who: str(t.who, 20) ?? '',
            at: int(t.at),
            q: str(t.q, 4000) ?? '',
            a: str(t.a, 8000) ?? '',
            err: str(t.err, 300) ?? '',
            files: (t.files ?? []).slice(0, 8).map(f => str(f, 60)),
            pics: shotsOf(t.pics),
            ...(t.steps?.length && { steps: t.steps.slice(-30).map(([k, x]) => [str(k, 4) ?? '', str(x, 400) ?? '']) }),
            qp: shotsOf(t.qp),
            on: !!t.on,
            note: !!t.note || undefined, // 사용자가 한 말이 아니다. 말풍선에 넣지 않는다
            doing: str(t.doing, 300) ?? '',
            took: int(t.took) || 0,
            cmds: int(t.cmds) || 0,
          })),
        }))
      : undefined,
  });
function addPost(db, job, name, p, now) {
  const id = str(p.id, 200) ?? createHash('sha256').update(`${p.title}\n${p.text}`).digest('hex').slice(0, 16);
  const pics = (p.pics ?? [])
    .slice(0, 12)
    .map(x => ({ id: str(x.id, 60), note: str(x.note, 12) ?? '', url: /^https:\/\//.test(x.url ?? '') ? str(x.url, 300) : '' }));
  db.prepare(
    'INSERT INTO post(id,job,name,at,title,text,md,line,pics) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET at=CASE WHEN excluded.text<>post.text THEN excluded.at ELSE post.at END,title=excluded.title,text=excluded.text,line=excluded.line,pics=excluded.pics WHERE excluded.text<>post.text OR excluded.line IS NOT post.line OR excluded.pics IS NOT post.pics',
  ).run(
    `${job}:${id}`,
    job,
    name,
    Math.min(int(p.at) ?? now, now),
    str(p.title, 200),
    str(p.text, 60000) ?? '',
    p.md ? 1 : 0,
    str(p.line, 200),
    pics.length ? JSON.stringify(pics) : null,
  );
}
// n이 0인 줄은 하루를 한 줄로 쓴 것이라 날마다 하나씩 고쳐 쓴다.
// 지난 회차. 보고기는 최근 몇 시간을 통째로 다시 보내므로 그 구간을 바꿔 끼운다(뒤늦게 나온 결과 줄, 아직 차는 중인 한 시간 묶음).
function addRuns(db, id, runs, now, swap) {
  const from = Math.min(...(runs ?? []).filter(r => r.n !== 0).map(r => int(r.at) || Infinity));
  if (swap && from < Infinity) db.prepare('DELETE FROM run WHERE job=? AND at>=? AND n IS NOT 0').run(id, from - (from % 3600));
  const q = db.prepare(
    'INSERT INTO run VALUES(?,?,?,?,?,?) ON CONFLICT(job,at) DO UPDATE SET ok=excluded.ok,took=excluded.took,n=excluded.n,text=excluded.text',
  );
  for (const r of runs ?? [])
    if (int(r.at) && r.at <= now + 60) q.run(id, int(r.at), r.ok == null ? null : +!!r.ok, int(r.took), int(r.n), str(r.text, 200) ?? '');
}
export function report(db, host, b, now) {
  // host: 컴퓨터 id. 작업 id는 `컴퓨터:출처의 열쇠`
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO host(id,seen,ask) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen,ask=excluded.ask').run(
      host,
      now,
      str(b.ask, 20) ?? '',
    );
    const names = new Map();
    for (const j of b.jobs) {
      const last = int(j.last_ok) ?? (j.ok ? (j.kind === 'service' ? now : int(j.run)) : null);
      names.set(j.key, str(j.name, 120));
      db.prepare(UPSERT).run(
        `${host}:${j.key}`,
        host,
        str(j.source, 20),
        str(j.name, 120),
        str(j.place, 20),
        str(j.kind, 20),
        str(j.cadence, 120),
        j.enabled ? 1 : 0,
        int(j.run),
        j.ok === null ? null : +!!j.ok,
        last,
        int(j.next),
        str(j.note, 200) ?? '',
        int(j.grace),
        null,
        now,
        (j.can ?? []).join(),
        str(j.warn, 200) ?? '',
        str(j.does, 300) ?? '',
        str(j.last, 200),
        int(j.last_at),
        str(j.project, 40) ?? '',
        str(j.part, 40) ?? '',
        str(j.by, 60) ?? '',
        str(j.todo, 200) ?? '',
        j.acts?.length ? JSON.stringify(j.acts) : '',
        j.running ? 1 : 0,
        more(j),
      );
      addRuns(db, `${host}:${j.key}`, j.runs, now, true);
    }
    db.prepare('DELETE FROM run WHERE at<?').run(now - 30 * 86400);
    // 이번에 읽은 출처에서 사라진 작업만 지운다. 읽기에 실패한 출처는 건드리지 않는다.
    for (const s of b.read) db.prepare('DELETE FROM job WHERE host=? AND source=? AND seen<?').run(host, s, now);
    for (const p of b.posts ?? []) addPost(db, `${host}:${p.job}`, names.get(p.job) ?? str(p.job, 120), p, now);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
// 스케줄러에 안 보이는 작업(AI 앱의 예약 작업 등)이 MCP의 post로 직접 보내는 결과(text)나 생존 신호(text 없음). every(시간)를 주면 안 왔을 때 확인 필요가 된다.
export function direct(db, host, b, now) {
  const name = str(b.job, 120)?.trim();
  if (!name) throw new Error('job 이름이 필요합니다');
  const id = `${host}:post:${name}`,
    h = Number(b.every);
  db.prepare(UPSERT).run(
    id,
    host,
    'post',
    name,
    str(b.place, 20) ?? '직접 보고',
    'schedule',
    h ? `${h}시간마다` : '',
    1,
    now,
    1,
    now,
    null,
    '',
    null,
    h ? Math.round(h * 3600) : null,
    now,
    'delete',
    '',
    '',
    null,
    null,
    '',
    '',
    '',
    '',
    '',
    0,
    '',
  );
  addRuns(db, id, [{ at: now, ok: 1 }], now);
  if (b.text || b.title) addPost(db, id, name, { ...b, at: now, id: b.id ?? `${now}-${str(b.title ?? b.text, 40)}` }, now);
}
export function rows(db, now) {
  const seen = new Map(
    db
      .prepare('SELECT * FROM host')
      .all()
      .map(h => [h.id, h.seen]),
  );
  const cmd = new Map(
    db
      .prepare(
        "SELECT * FROM command WHERE (done IS NULL OR done>?) AND verb IN ('start','stop','delete') AND result IS NOT '취소' ORDER BY id",
      )
      .all(now - 86400)
      .map(c => [c.job, c]),
  );
  const why = db.prepare('SELECT ok,text FROM run WHERE job=? ORDER BY at DESC LIMIT 1'),
    reason = r => (r?.ok === 0 && !/^(…|오류가)/.test(r.text) ? r.text : ''); // 마지막 회차가 못 한 까닭
  const names = labels(db);
  return db
    .prepare('SELECT * FROM job ORDER BY name')
    .all()
    .map(j => ({
      ...j,
      born: j.name,
      name: names.get('bot:' + j.id) ?? j.name,
      why: reason(why.get(j.id)),
      ...(j.more ? JSON.parse(j.more) : { began: null, took: null, bubbles: null, gauge: null }),
      acts: j.acts ? JSON.parse(j.acts) : [],
      project: j.project || j.name.split(' ')[0],
      state: state(j, seen.get(j.host) ?? 0, now),
      running: +(j.running === 1 && now - Math.min(seen.get(j.host) ?? 0, j.seen) < 600),
      away: now - (seen.get(j.host) ?? 0) > 1200,
      blind: j.source !== 'post' && now - (seen.get(j.host) ?? 0) <= 1200 && now - j.seen > 1200,
      cmd: cmd.get(j.id),
    }));
}
// 이름 바꾸기. 원래 이름은 그대로 두고 덧씌울 이름만 적는다. 비우거나 원래대로 적으면 지운다. 봇이 하나뿐인 칸은 봇의 이름도 같이 바뀐다
export function rename(db, tiles, id, name, now) {
  const list = groups(rows(db, now), tiles, now, labels(db)),
    g = list.find(x => 'tile:' + x.id === id),
    at = list.find(x => x.jobs.some(j => 'bot:' + j.id === id)),
    j = at?.jobs.find(j => 'bot:' + j.id === id);
  if (!g && !j && id !== 'folder') throw new Error('없는 작업입니다');
  const say = String(name ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    born = g ? g.born : j ? short({ ...j, name: j.born }, at.born) : '폴더';
  if (say.length > 24) throw new Error('이름은 24자까지입니다');
  for (const k of [id, ...(g?.solo ? ['bot:' + g.solo.id] : [])])
    say && say !== born
      ? db.prepare('INSERT OR REPLACE INTO label VALUES(?,?)').run(k, say)
      : db.prepare('DELETE FROM label WHERE id=?').run(k);
}
// 아직 가져가지 않은 앞의 명령을 거둔다. 지우지 않고 남긴다: 번호가 다시 쓰이면, 이미 가져간 보고기의 늦은 답이 새 명령에 붙는다
const cancel = (db, id, now) =>
  db.prepare("UPDATE command SET done=?,result='취소' WHERE job=? AND done IS NULL AND result IS NULL AND verb<>'ask'").run(now, id);
// 버튼 하나 = 명령 한 줄. 그 작업이 있는 컴퓨터의 보고기가 가져가서 실행한다. 같은 작업에 다시 누르면 앞의 것은 취소된다.
export const allowed = (j, verb) => j.can.split(',').includes(verb) && (verb === 'delete' || (verb === 'start') === !j.enabled);
export function command(db, id, verb, now, undo) {
  // 방금 누른 스위치는 앞의 명령이 아직 적용되지 않았어도 반대로 돌려놓을 수 있다(undo: "되돌리기" 버튼은 10분까지)
  const j = db.prepare('SELECT * FROM job WHERE id=?').get(id),
    back =
      ['start', 'stop'].includes(verb) &&
      db
        .prepare('SELECT 1 FROM command WHERE job=? AND verb=? AND (done IS NULL OR at>?)')
        .get(id, verb === 'start' ? 'stop' : 'start', now - (undo ? 600 : 150));
  if (!j || !(allowed(j, verb) || (back && j.can.split(',').includes(verb)))) throw new Error('할 수 없는 동작입니다');
  if (j.source === 'post') return void db.prepare('DELETE FROM job WHERE id=?').run(id); // 직접 보고는 목록에서 잊는 것뿐
  cancel(db, id, now);
  return { host: j.host, id: Number(db.prepare('INSERT INTO command(job,verb,at) VALUES(?,?,?)').run(id, verb, now).lastInsertRowid) };
}
// 봇의 후속 동작(보고서 제출). 사용자가 밀면 먼저 같은 값으로 미리 보기(try:)를 시키고, 봇이 읽힌 값까지 맞다고 하면 허브가 제출(act:)을 한 번만 내준다.
// 제출 명령은 보고기에 한 번만 나간다(result='보냄'): 결과를 못 받았다고 다시 돌리지 않는다. 도는 중이거나 같은 값으로 이미 냈으면 또 받지 않는다.
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export function action(db, id, a, get, now) {
  const j = db.prepare('SELECT * FROM job WHERE id=?').get(id),
    act = j?.enabled && j.acts ? JSON.parse(j.acts).find(x => x.id === a) : null;
  if (!act) throw new Error('할 수 없는 동작입니다');
  const args = Object.fromEntries(act.fields.map(f => [f.name, get(f.name) ?? '']));
  for (const f of act.fields) if (!WHEN.test(args[f.name])) throw new Error(`${f.label}: 날짜와 시각을 넣어 주세요`);
  const json = JSON.stringify(args),
    pair = ['try:' + a, 'act:' + a];
  if (db.prepare('SELECT 1 FROM command WHERE job=? AND verb IN (?,?) AND done IS NULL AND at>?').get(id, ...pair, now - 900))
    throw new Error('앞에 낸 것이 아직 진행 중입니다');
  if (
    db
      .prepare("SELECT 1 FROM command WHERE job=? AND verb=? AND args=? AND (result='ok' OR done IS NULL) AND at>?")
      .get(id, pair[1], json, now - 86400)
  )
    throw new Error('같은 값으로 이미 냈습니다');
  if (
    db
      .prepare("SELECT 1 FROM command WHERE job=? AND verb=? AND args=? AND out LIKE '%이미 제출됐%' AND at>?")
      .get(id, pair[1], json, now - 86400)
  )
    throw new Error('같은 값이 이미 들어갔을 수 있습니다. 그 사이트에서 확인해 주세요');
  cancel(db, id, now);
  return {
    host: j.host,
    id: Number(db.prepare('INSERT INTO command(job,verb,at,args,go) VALUES(?,?,?,?,1)').run(id, pair[0], now, json).lastInsertRowid),
  };
}
// 채팅에서 보낸 말. 글은 여기 두고, 창구(chats/desk.mjs)가 번호로 한 번만 가져간다.
export function ask(db, tile, text, now, room) {
  // tile: 채팅 칸(groups). room: 화면에서 고른 것 { chat, who, dir, press }
  const to = tile && helper(db, tile.jobs),
    pics = (room.pics ?? []).filter(id => SHOT.test(id) && db.prepare('SELECT 1 FROM shot WHERE id=?').get(id)).slice(0, 6),
    marks = to && room.marks?.length ? pinned(roomsOf(db, to.host), room) : [],
    more = /^(again|after)$/.test(room.press ?? ''), // 끊긴 답을 잇는다. after: 한도가 풀리는 때(AI가 알려 준 것)에
    late = room.press === 'after' ? roomsOf(db, to?.host).find(r => r.id === room.chat || r.key === room.chat)?.reset : undefined,
    say = more
      ? RESUME
      : room.press
        ? room.press.startsWith('pick:')
          ? room.picks?.filter(Boolean).join(' / ') || ''
          : room.press.startsWith('ok:')
            ? '허락'
            : '거절'
        : [
            String(text ?? '').trim() || (pics.length ? '사진을 봐 주세요' : marks.length ? '표시한 곳을 봐 주세요' : ''),
            marks.length ? `표시한 곳\n${marks.map(m => m.say).join('\n')}` : '',
          ]
            .filter(Boolean)
            .join('\n\n');
  if (!to) throw new Error('이 작업의 요청을 받을 AI가 없습니다');
  const max = 20000; // 대화에는 긴 글을 붙여 넣는다
  if (!say || say.length > max) throw new Error(`요청은 1자에서 ${max.toLocaleString('ko')}자까지입니다`);
  if (
    !/^[\w-]{1,80}$/.test(room.chat ?? '') ||
    (more && !AIS[room.who]) ||
    !(room.press ? /^((ok|no|pick):\d+\.\d+|(go|drop):\d+|stop|again|after)$/.test(room.press) : AIS[room.who])
  )
    throw new Error('대화나 AI를 알 수 없습니다');
  if (room.from && !(/^n\d+$/.test(room.chat) && roomsOf(db, to.host).some(r => r.id === room.from && r.app)))
    throw new Error('넘길 대화를 찾지 못했습니다'); // 다른 창의 대화를 넘길 때: 새 대화의 표와 그 대화의 번호가 함께 와야 한다
  if (/^(go|drop|stop)/.test(room.press ?? '')) return steer(db, tile, to, room, now);
  if (room.press && talk(db, tile.id, 20).some(c => c.chat === room.chat && !c.done && now - c.at < GIVE_UP)) return to; // 두 번 눌러도 한 번만 간다
  const args = JSON.stringify({
    ...room,
    press: more ? '' : room.press,
    after: late > now ? late + 60 : undefined,
    pics: pics.length ? pics : undefined,
    marks: marks.length ? marks.map(({ id, x, y, t }) => ({ id, x, y, t })) : undefined,
    tile: tile.id,
    text: say,
  });
  // 연결이 끊겨 다시 누른 같은 말. 앞의 것이 아직 안 끝났으면 한 번만 시킨다
  if (
    !db
      .prepare("SELECT 1 FROM command WHERE job=? AND verb='ask' AND args=? AND (done IS NULL OR at>?) AND at>?")
      .get(to.job, args, now - 5, now - GIVE_UP)
  )
    db.prepare("INSERT INTO command(job,verb,at,args) VALUES(?,'ask',?,?)").run(to.job, now, args);
  return to;
}
// 결과물에 표시한 곳. "번호|가로|세로|초|누른 글"로 오고, 그 대화의 답에 나온 결과물만 받는다. 자리를 찍은 것이 먼저(화면의 번호), 전체를 가리킨 것은 뒤에 한 번만
function pinned(rooms, { chat, marks }) {
  const pool = (rooms.find(r => r.id === chat || r.key === chat)?.turns ?? []).flatMap(t => t.pics ?? []),
    part = s => (s !== '' && +s >= 0 && +s <= 1 ? Math.round(+s * 1000) / 1000 : undefined),
    all = marks.flatMap(s => {
      const [id, x, y, t, ...h] = String(s).split('|'),
        p = pool.find(p => p.id === id),
        at = part(x ?? '') != null && part(y ?? '') != null;
      return p
        ? [
            {
              id,
              name: p.name,
              x: at ? part(x) : undefined,
              y: at ? part(y) : undefined,
              t: p.v && t && +t >= 0 ? Math.round(+t * 10) / 10 : undefined,
              hint: (p.w && str(h.join('|').replace(/\s+/g, ' ').trim(), 80)) || undefined,
            },
          ]
        : [];
    }),
    fine = m => m.x != null || m.t != null || !!m.hint;
  return [...all.filter(fine), ...all.filter((m, i) => !fine(m) && !all.some((o, j) => o.id === m.id && (fine(o) || j < i)))]
    .slice(0, 12)
    .map((m, i) => ({
      ...m,
      say: `${String.fromCodePoint(0x2460 + i)} ${m.name}${m.t != null ? ` ${Math.floor(m.t / 60)}:${String(Math.floor(m.t % 60)).padStart(2, '0')}` : ''}${m.x != null ? ` 왼쪽에서 ${Math.round(m.x * 100)}%, 위에서 ${Math.round(m.y * 100)}%` : ''}${m.hint ? ` "${m.hint}"` : ''}`,
    }));
}
// 일하는 중인 대화를 다루는 버튼. stop: 하던 일을 멈춘다(뒤에 줄 선 말은 붙잡아 둔다. 저절로 나가지 않는다), go·drop: 줄 선 말을 보내거나 지운다
function steer(db, tile, to, { chat, press }, now) {
  const [verb, id] = press.split(':'),
    is = same(
      tile.jobs.flatMap(j => j.rooms ?? []),
      chat,
    ),
    l = db
      .prepare("SELECT * FROM command WHERE job=? AND verb='ask' AND done IS NULL")
      .all(to.job)
      .filter(c => is(JSON.parse(c.args).chat)),
    c = l.find(c => c.id === Number(id)),
    on = l.filter(c => c.began);
  if (verb === 'go' && c?.result === '붙잡음') db.prepare('UPDATE command SET result=NULL,at=? WHERE id=?').run(now, c.id);
  if (verb === 'drop' && c && !c.began) db.prepare("UPDATE command SET done=?,result='취소' WHERE id=?").run(now, c.id);
  if (verb === 'stop') {
    for (const c of on) db.prepare('UPDATE command SET halt=1 WHERE id=?').run(c.id);
    for (const c of l) if (!c.began && !c.result) db.prepare("UPDATE command SET result='붙잡음' WHERE id=?").run(c.id);
    if (!on.length)
      db.prepare("INSERT INTO command(job,verb,at,args) VALUES(?,'ask',?,?)").run(
        to.job,
        now,
        JSON.stringify({
          chat,
          press,
          tile: tile.id,
          text: '멈춤',
        }),
      );
  } // 23분을 넘겨 창구의 손을 떠난 일은 멈추라는 명령을 따로 보낸다
  return to;
}
const same = (rooms, chat) => {
  const r = rooms.find(c => c.id === chat || c.key === chat);
  return x => x === chat || (!!r && (x === r.id || x === r.key));
}; // 새 대화는 화면이 붙인 표, 다른 창에서 이어받은 대화는 그 번호로도 불린다
const roomsOf = (db, host) =>
  db
    .prepare("SELECT more FROM job WHERE host=? AND source='chats'")
    .all(host)
    .flatMap(j => JSON.parse(j.more || '{}').rooms ?? []);
const open4 = new Map(); // 컴퓨터마다 채팅을 마지막으로 본 때
const watch = (to, now) => to && open4.set(to.host, now);
export const eyes = (host, now) => now - (open4.get(host) ?? 0) < 60; // 지금 채팅을 보고 있는지
export function handOver(db, who, id, now) {
  const c = db
    .prepare("SELECT * FROM command WHERE id=? AND verb='ask' AND result='보냄' AND substr(job,1,?)=?")
    .get(id, who.length + 1, who + ':');
  if (!c) return {};
  db.prepare("UPDATE command SET result='처리 중' WHERE id=?").run(id);
  const { tile, text, chat, who: ai, dir, press, picks, from, pics = [], marks } = JSON.parse(c.args);
  return {
    text,
    chat,
    who: ai,
    dir,
    press,
    picks,
    over: chat ? talk(db, tile, 20).some(b => b.chat === chat && b.id !== id && b.began && !b.done && now - b.began < GIVE_UP) : undefined,
    from,
    marks,
    pics: pics
      .map(id => ({ id, data: Buffer.from(db.prepare('SELECT data FROM shot WHERE id=?').get(id)?.data ?? '').toString('base64') }))
      .filter(p => p.data),
  };
}
export function queued(db, host, now) {
  // 지금 내줄 명령. 요청은 한 작업(AI 대화는 대화 하나)에 하나씩, 앞의 것이 끝난 뒤에 나간다. 다른 창에서 아직 도는 대화에 한 말도 끝날 때까지 기다린다(held: 기다리는 것이 있음)
  const all = db
      .prepare('SELECT * FROM command WHERE done IS NULL AND result IS NULL AND substr(job,1,?)=? ORDER BY id')
      .all(host.length + 1, host + ':'),
    rooms = all.some(c => c.verb === 'ask') ? roomsOf(db, host) : [],
    find = chat => rooms.find(r => r.id === chat || r.key === chat);
  const line = c => {
      const { tile, chat = '' } = JSON.parse(c.args);
      return `${tile}/${find(chat)?.id ?? chat}`;
    },
    busy = new Set(
      db
        .prepare("SELECT args FROM command WHERE verb='ask' AND done IS NULL AND began>?")
        .all(now - GIVE_UP)
        .map(line),
    );
  const on = new Set(busy);
  let held = false;
  const l = all.filter(c => {
    if (c.verb !== 'ask') return !(c.verb.startsWith('try:') && now - c.at > 900); // 화면이 이미 '결과를 받지 못했어요'라고 한 제출은 뒤늦게 내지 않는다
    const { chat, press, who, from, after } = JSON.parse(c.args),
      p = line(c);
    if (after > now) return false; // 한도가 풀릴 때까지. 그사이 사용자가 다른 말을 하면 그것이 먼저 간다
    if (press === 'stop') return true;
    if (busy.has(p)) return on.has(p) && who === 'claude-code' && !press && !from; // 붙든 Claude는 답하는 중에도 듣는다. 듣지 못할 때는 reply.mjs가 끝나기를 기다렸다 건넨다(over)
    busy.add(p);
    if (chat && find(chat)?.state === 'run' && !find(chat).hear) {
      held = true;
      return false;
    }
    return true;
  });
  return Object.assign(l, { held });
}
export function waiting(db, host, now, l = queued(db, host, now).filter(c => c.verb !== 'ask')) {
  // 채팅에서 보낸 말(ask)은 창구가 따로 받아 간다
  for (const c of l)
    if (c.verb.startsWith('act:') || c.verb === 'ask') db.prepare("UPDATE command SET result='보냄',began=? WHERE id=?").run(now, c.id);
  return l.map(c => ({
    id: c.id,
    verb: c.verb,
    key: c.job.slice(host.length + 1),
    args: c.args && c.verb !== 'ask' ? JSON.parse(c.args) : undefined,
  }));
}
const HTML = 'text/html; charset=utf-8',
  digest = s => createHash('sha256').update(s).digest();
function serve(handle) {
  return createServer(async (req, res) => {
    const send = (code, body, type = 'application/json; charset=utf-8', more = {}) =>
      res
        .writeHead(code, {
          'content-type': type,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'same-origin',
          'content-security-policy':
            "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; media-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          ...more,
        })
        .end(body);
    const read = async (max = 4e6, raw) => {
      const c = [];
      let n = 0;
      for await (const x of req) {
        if ((n += x.length) > max) throw new Error('너무 큼');
        c.push(x);
      }
      const b = Buffer.concat(c);
      return raw ? b : b.toString('utf8');
    };
    try {
      if ((await handle(req, new URL(req.url, 'http://x'), send, read)) === false) send(404, '{"error":"not found"}');
    } catch (e) {
      console.error(e.message);
      if (!res.headersSent) send(400, JSON.stringify({ error: e.message }));
    }
  });
}
// 명령 하나의 결과. 미리 보기가 됐으면 이어서 제출을 내준다
export function finish(db, who, b, t) {
  const put = db
    .prepare("UPDATE command SET done=?,result=?,out=? WHERE id=? AND substr(job,1,?)=? AND result IS NOT '취소'")
    .run(t, str(b.result, 200), str(b.out, 6000), b.id, who.length + 1, who + ':');
  if (b.result !== 'ok') {
    const x = db.prepare("SELECT * FROM command WHERE id=? AND verb='ask' AND substr(job,1,?)=?").get(b.id, who.length + 1, who + ':'),
      chat = x && JSON.parse(x.args).chat,
      is = chat && same(roomsOf(db, who), chat);
    if (chat)
      for (const c of db.prepare("SELECT * FROM command WHERE job=? AND verb='ask' AND done IS NULL AND result IS NULL").all(x.job))
        if (is(JSON.parse(c.args).chat)) db.prepare("UPDATE command SET result='붙잡음' WHERE id=?").run(c.id);
  } // 앞의 일이 멈추거나 실패하면 뒤에 줄 선 말은 사용자가 볼 때까지 붙잡아 둔다
  const c = db
      .prepare("SELECT * FROM command WHERE id=? AND substr(job,1,?)=? AND verb LIKE '%:%' AND result='ok'")
      .get(b.id, who.length + 1, who + ':'),
    j = c && rows(db, t).find(x => x.id === c.job);
  if (put.changes && c?.go && c.verb.startsWith('try:') && j) {
    db.prepare('UPDATE command SET go=0 WHERE id=?').run(c.id);
    db.prepare('INSERT INTO command(job,verb,at,args) VALUES(?,?,?,?)').run(c.job, 'act:' + c.verb.slice(4), t, c.args);
  } // 봇이 값을 맞게 읽었다. 이어서 제출한다
  if (j && c.verb.startsWith('act:'))
    addPost(
      db,
      j.id,
      j.name,
      {
        id: `act-${c.id}`,
        at: t,
        title: `${j.acts.find(a => 'act:' + a.id === c.verb)?.label ?? '동작'} 완료`,
        line: j.acts.find(a => 'act:' + a.id === c.verb)?.done,
        text: c.out ?? '',
      },
      t,
    ); // 제출한 것도 결과물이다
}
const read4 = (db, inn, chat, now) => {
  const c = inn?.rooms.find(c => c.id === chat || c.key === chat);
  if (c) db.prepare('INSERT OR REPLACE INTO seen VALUES(?,?)').run(c.id, now);
}; // 본 때를 여기 하나만 두어 폰에서 본 것은 PC에서도 본 것이 된다
const PATHS = ['/', '/jobs', '/chat'],
  screen = p => (PATHS.includes(p) ? p : '/'),
  IMAGE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' },
  VIDEO = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
// load: 지금의 칸 목록(이름·분류·그림)을 읽는 함수. kick(컴퓨터 id): 누른 버튼을 바로 적용하러 간다. kick('chat'): 채팅에서 말을 보냈다
// chats: 채팅을 켰는지. key: 그때의 열쇠. 대화에서는 AI가 이 컴퓨터의 파일을 고치고 명령을 돌리므로, 주소만 안다고 열리지 않게 열쇠가 든 주소로 한 번 들어온 브라우저에만 보여 준다
export function pages(db, load, { kick = () => {}, owner = '', port = 4711, key = () => '', chats = () => !!key() } = {}, now = clock) {
  const here = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  return serve(async (req, url, send, read) => {
    const H = req.headers,
      far = Object.keys(H).some(k => /^(x-forwarded-|forwarded$|tailscale-|via$)/.test(k)); // 거쳐 온 요청은 사용자의 Tailscale 로그인이 붙어 있어야 한다
    if (far ? !owner || H['tailscale-user-login'] !== owner || H['tailscale-funnel-request'] : !here.has(H.host))
      return send(403, '{"error":"이 주소로는 열 수 없습니다"}'); // Host를 보는 까닭: 다른 사이트가 자기 이름을 127.0.0.1로 돌려 읽어 가지 못하게
    const tiles = load(),
      q = url.searchParams,
      t = now(),
      path = url.pathname,
      lock = key(),
      on = chats(),
      had = (H.cookie ?? '')
        .split('; ')
        .find(c => c.startsWith(`office-${port}=`))
        ?.split('=')[1],
      fits = s => timingSafeEqual(digest(s ?? ''), digest(lock));
    if (lock && !far && !ASSETS[path]) {
      if (req.method === 'GET' && q.has('key') && fits(q.get('key')))
        return send(303, '', HTML, {
          location: screen(path),
          'set-cookie': `office-${port}=${lock}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`,
        });
      if (!fits(had)) return send(403, knock(), HTML);
    }
    if (req.method === 'GET') {
      if (PATHS.includes(path) && (q.get('o') || path === '/chat')) {
        const l = groups(rows(db, t), tiles, t),
          den = l.find(lobby),
          g = l.find(g => g.id === q.get('o')) ?? (path === '/chat' && den);
        if (g) watch(helper(db, g.jobs), t);
        if (g === den && q.get('c')) read4(db, lobby(g), q.get('c'), t);
        if (g && g === den && path !== '/chat') return send(303, '', HTML, { location: `/chat${q.get('c') ? '?' + q : ''}` });
      } // 대화는 채팅 화면에서만 연다
      if (PATHS.includes(path))
        return send(
          200,
          page(
            db,
            rows(db, t),
            tiles,
            t,
            path,
            q,
            (q.get('did') ?? '')
              .split(',')
              .slice(0, 40)
              .map(id =>
                db.prepare("SELECT * FROM command WHERE id=? AND at>? AND verb IN ('start','stop','delete')").get(Number(id) || 0, t - 900),
              )
              .filter(Boolean),
            (/(?:^|; )grid=(1?\d)x(1?\d)x(\d(?:\.\d+)?)x([01])(?:;|$)/.exec(H.cookie ?? '') ?? []).slice(1).map(Number),
          ),
          HTML,
        );
      if (path === '/sheets') return send(200, sheets(db, groups(rows(db, t), tiles, t, labels(db)), t, screen(q.get('at'))), HTML);
      if (ASSETS[path]) return send(200, ...ASSETS[path], { 'cache-control': 'private, max-age=31536000, immutable' }); // 모양과 스크립트는 주소에 내용 표시(?v=)가 붙어 바뀌면 새로 받는다
      if (path.startsWith('/clip/')) {
        // 아이폰은 영상을 조각으로 나눠 달라고 한다(Range). 한 번에 2MB까지만 준다
        const id = path.slice(6),
          f = on && SHOT.test(id) && media(id),
          type = f?.v && VIDEO[extname(f.path).toLowerCase()];
        if (!type) return false;
        const size = statSync(f.path).size,
          m = /^bytes=(\d*)-(\d*)$/.exec(H.range ?? '');
        const from = m ? (m[1] ? +m[1] : Math.max(0, size - +m[2])) : 0,
          to = m ? Math.min(size - 1, m[1] && m[2] ? +m[2] : size - 1, from + 2e6 - 1) : size - 1,
          more = { 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=604800, immutable' };
        if (from >= size) return send(416, '', type, { 'content-range': `bytes */${size}` });
        const b = Buffer.alloc(to - from + 1),
          fd = openSync(f.path, 'r');
        readSync(fd, b, 0, b.length, from);
        closeSync(fd);
        return m ? send(206, b, type, { ...more, 'content-range': `bytes ${from}-${to}/${size}` }) : send(200, b, type, more);
      }
      if (path.startsWith('/page/')) {
        // 틀 안에 실을 때만 내준다. 탭에서 바로 열면 페이지가 제 내용을 들고 다른 주소로 옮겨 갈 수 있다(틀 안에서는 frame-src가 막는다)
        const f = on && H['sec-fetch-dest'] === 'iframe' && SHOT.test(path.slice(6)) && media(path.slice(6));
        return f?.w ? send(200, Buffer.concat([Buffer.from(pack(f.path)), TELL]), HTML, { 'content-security-policy': CAGE }) : false;
      }
      if (!path.startsWith('/pic/')) return false;
      const id = path.slice(5),
        keep = { 'cache-control': 'private, max-age=2592000, immutable' };
      if (!SHOT.test(id)) {
        const d = db.prepare('SELECT data FROM pic WHERE id=?').get(id)?.data;
        return d?.length ? send(200, d, 'image/jpeg', keep) : false;
      }
      const d = db.prepare('SELECT data FROM shot WHERE id=?').get(id)?.data,
        f = !d && on && media(id),
        type = f && IMAGE[extname(f.path).toLowerCase()]; // 붙인 사진은 여기 있고, AI가 만든 그림은 그 파일을 그대로 읽는다
      return d ? send(200, d, 'image/jpeg', keep) : type ? send(200, readFileSync(f.path), type, keep) : false;
    }
    if (req.method !== 'POST' || !['/do', '/act', '/ask', '/name', '/hide', '/photo'].includes(path)) return false;
    if (H.origin !== (far ? `https://${H['x-forwarded-host'] ?? H.host}` : `http://${H.host}`)) return send(403, '{"error":"origin"}'); // 다른 사이트가 대신 누르지 못하게. tailscale serve는 Host를 localhost로 바꾸고 원래 주소를 X-Forwarded-Host에 넣는다
    if (path === '/photo') {
      if (!on) return false;
      const d = await read(2e6, true),
        id = 'm' + createHash('sha1').update(d).digest('hex').slice(0, 20);
      if (d.length > 1.5e6 || d[0] !== 0xff || d[1] !== 0xd8) throw new Error('사진은 1.5MB 아래의 JPEG만 받습니다');
      db.prepare('INSERT OR REPLACE INTO shot VALUES(?,?,?,?)').run(id, t, '', d);
      db.prepare('DELETE FROM shot WHERE at<?').run(t - 8 * 86400);
      return send(200, JSON.stringify({ id }));
    } // 채팅에 붙이는 사진. 화면이 줄여서 올린다
    const f = new URLSearchParams(await read()),
      from = URL.canParse(H.referer) ? new URL(H.referer) : new URL('http://x/'),
      at = new URLSearchParams(); // 누른 화면으로 돌아간다. 주소의 경로와 값만 쓴다
    for (const k of ['o', 'c', 'post', 'more', 'f']) if (from.searchParams.get(k)) at.set(k, from.searchParams.get(k));
    const back = () => send(303, '', HTML, { location: `${screen(from.pathname)}?${at}` });
    if (path === '/act') {
      if (f.get('mode') === 'go') {
        kick(action(db, f.get('job'), f.get('a'), k => f.get(k), t).host);
      } // 밀었거나, 되묻는 화면에서 눌렀다
      else for (const [k, v] of f) if (k !== 'job' && k !== 'mode') at.set(k === 'a' ? 'ask' : k, v); // 자판으로 눌렀으면 낼 값을 보여 주고 되묻는다
      return back();
    }
    if (path === '/name') {
      rename(db, tiles, f.get('id'), f.get('name'), t);
      return back();
    }
    if (path === '/hide') {
      const id = f.get('id');
      if (!groups(rows(db, t), tiles, t).some(g => g.id === id)) throw new Error('없는 작업입니다');
      f.get('on')
        ? db.prepare('INSERT OR REPLACE INTO label VALUES(?,1)').run('hide:' + id)
        : db.prepare('DELETE FROM label WHERE id=?').run('hide:' + id);
      at.delete('o');
      return back();
    } // 피드에서만 숨긴다. 숨기면 상세를 닫는다
    if (path === '/ask') {
      if (!on) return false;
      const to = ask(
        db,
        groups(rows(db, t), tiles, t, labels(db)).find(g => g.id === f.get('tile')),
        f.get('text'),
        t,
        {
          chat: f.get('chat') ?? '',
          who: f.get('who') ?? '',
          dir: str(f.get('dir'), 40) ?? '',
          press: f.get('press') ?? '',
          picks: /^pick:/.test(f.get('press') ?? '')
            ? [0, 1, 2, 3].map(i =>
                [...f.getAll('pick' + i), f.get('own' + i) ?? '']
                  .map(x => String(x).trim())
                  .filter(Boolean)
                  .join(', ')
                  .slice(0, 2000),
              )
            : undefined,
          from: f.get('from') || undefined,
          pics: f.getAll('pics'),
          marks: f.getAll('marks').filter(Boolean),
        },
      );
      watch(to, t);
      kick('chat');
      if (f.get('from')) at.set('c', f.get('chat')); // 넘긴 뒤에는 새 대화를 본다
      if (at.get('c') && !at.get('o')) at.set('o', f.get('tile'));
      return back();
    }
    let did;
    db.exec('BEGIN');
    try {
      did = f
        .getAll('job')
        .map(id => command(db, id, f.get('verb'), t, f.get('undo')))
        .filter(Boolean);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } // 여럿을 한꺼번에 누르면 다 되거나 하나도 안 된다
    for (const h of new Set(did.map(c => c.host))) kick(h); // 바로 적용하러 간다. 기다리지 않고 돌려보내고, 적용될 때까지는 화면이 스스로 새로 받는다
    if (did.length) at.set('did', did.map(c => c.id).join());
    return back();
  });
}
