// 읽어 온 목록과 결과물을 저장하고 화면(피드·작업, 칸을 누르면 상세)을 보여 준다. 스스로 실행하는 작업은 없다.
// 화면은 127.0.0.1에서만 열린다. 밖에서 볼 때는 Tailscale 주소와 로그인 이름(owner)을 적은 사람에게만 열린다.
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { state } from './state.mjs';
import { ASSETS, groups, labels, page, sheets, short } from './page.mjs';
export const clock = () => Math.floor(Date.now() / 1000);
const str = (v, n) => (v == null ? null : String(v).slice(0, n));
const int = v => (Number.isFinite(v) ? Math.floor(v) : null);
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
  for (const c of ['args', 'out', 'began', 'go'])
    if (!ch.has(c)) db.exec(`ALTER TABLE command ADD COLUMN ${c} ${c === 'began' || c === 'go' ? 'INTEGER' : 'TEXT'}`);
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
      running: +(j.running === 1 && now - (seen.get(j.host) ?? 0) < 600),
      away: now - (seen.get(j.host) ?? 0) > 1200,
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
  // undo: 방금 누른 것을 되돌린다. 앞의 명령이 아직 적용되지 않았어도 반대로 돌려놓게 한다
  const j = db.prepare('SELECT * FROM job WHERE id=?').get(id),
    back =
      undo &&
      ['start', 'stop'].includes(verb) &&
      db.prepare('SELECT 1 FROM command WHERE job=? AND verb=? AND at>?').get(id, verb === 'start' ? 'stop' : 'start', now - 600);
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
  cancel(db, id, now);
  return {
    host: j.host,
    id: Number(db.prepare('INSERT INTO command(job,verb,at,args,go) VALUES(?,?,?,?,1)').run(id, pair[0], now, json).lastInsertRowid),
  };
}
const queued = (
  db,
  host, // 지금 내줄 명령
) =>
  db
    .prepare('SELECT * FROM command WHERE done IS NULL AND result IS NULL ORDER BY id')
    .all()
    .filter(c => c.job.startsWith(host + ':'));
export function waiting(db, host, now) {
  const l = queued(db, host);
  for (const c of l) if (c.verb.startsWith('act:')) db.prepare("UPDATE command SET result='보냄',began=? WHERE id=?").run(now, c.id);
  return l.map(c => ({ id: c.id, verb: c.verb, key: c.job.slice(host.length + 1), args: c.args ? JSON.parse(c.args) : undefined }));
}
const HTML = 'text/html; charset=utf-8';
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
            "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          ...more,
        })
        .end(body);
    const read = async () => {
      const c = [];
      let n = 0;
      for await (const x of req) {
        if ((n += x.length) > 4e6) throw new Error('너무 큼');
        c.push(x);
      }
      return Buffer.concat(c).toString('utf8');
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
  db.prepare('UPDATE command SET done=?,result=?,out=? WHERE id=? AND substr(job,1,?)=?').run(
    t,
    str(b.result, 200),
    str(b.out, 6000),
    b.id,
    who.length + 1,
    who + ':',
  );
  const c = db
      .prepare("SELECT * FROM command WHERE id=? AND substr(job,1,?)=? AND verb LIKE '%:%' AND result='ok'")
      .get(b.id, who.length + 1, who + ':'),
    j = c && rows(db, t).find(x => x.id === c.job);
  if (c?.go && c.verb.startsWith('try:') && j) {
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
// load: 지금의 칸 목록(이름·분류·그림)을 읽는 함수. kick(컴퓨터 id): 누른 버튼을 바로 적용하러 간다
export function pages(db, load, { kick = () => {}, owner = '', port = 4711 } = {}, now = clock) {
  const here = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  return serve(async (req, url, send, read) => {
    const H = req.headers,
      far = Object.keys(H).some(k => /^(x-forwarded-|forwarded$|tailscale-|via$)/.test(k)); // 거쳐 온 요청은 사용자의 Tailscale 로그인이 붙어 있어야 한다
    if (far ? !owner || H['tailscale-user-login'] !== owner || H['tailscale-funnel-request'] : !here.has(H.host))
      return send(403, '{"error":"이 주소로는 열 수 없습니다"}'); // Host를 보는 까닭: 다른 사이트가 자기 이름을 127.0.0.1로 돌려 읽어 가지 못하게
    const tiles = load();
    const q = url.searchParams,
      t = now(),
      path = url.pathname;
    if (req.method === 'GET') {
      if (path === '/' || path === '/jobs')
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
            (/(?:^|; )grid=(1?\d)x(1?\d)x(\d(?:\.\d+)?)x([01])(?:;|$)/.exec(req.headers.cookie ?? '') ?? []).slice(1).map(Number),
          ),
          HTML,
        );
      if (path === '/sheets')
        return send(200, sheets(db, groups(rows(db, t), tiles, t, labels(db)), t, q.get('at') === '/jobs' ? '/jobs' : '/'), HTML);
      if (ASSETS[path]) return send(200, ...ASSETS[path], { 'cache-control': 'private, max-age=31536000, immutable' }); // 모양과 스크립트는 주소에 내용 표시(?v=)가 붙어 바뀌면 새로 받는다
      const pic = path.startsWith('/pic/') && db.prepare('SELECT data FROM pic WHERE id=?').get(path.slice(5));
      return pic ? send(200, pic.data, 'image/jpeg', { 'cache-control': 'private, max-age=2592000, immutable' }) : false;
    }
    if (req.method !== 'POST' || !['/do', '/act', '/name', '/hide'].includes(path)) return false;
    if (H.origin !== (far ? `https://${H['x-forwarded-host'] ?? H.host}` : `http://${H.host}`)) return send(403, '{"error":"origin"}'); // 다른 사이트가 대신 누르지 못하게. tailscale serve는 Host를 localhost로 바꾸고 원래 주소를 X-Forwarded-Host에 넣는다
    const f = new URLSearchParams(await read()),
      from = URL.canParse(req.headers.referer) ? new URL(req.headers.referer) : new URL('http://x/'),
      at = new URLSearchParams(); // 누른 화면으로 돌아간다. 주소의 경로와 값만 쓴다
    for (const k of ['o', 'post', 'more', 'f']) if (from.searchParams.get(k)) at.set(k, from.searchParams.get(k));
    const back = () => send(303, '', HTML, { location: `${from.pathname === '/jobs' ? '/jobs' : '/'}?${at}` });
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
    const did = f
      .getAll('job')
      .map(id => command(db, id, f.get('verb'), t, f.get('undo')))
      .filter(Boolean);
    for (const h of new Set(did.map(c => c.host))) kick(h); // 바로 적용하러 간다. 기다리지 않고 돌려보내고, 적용될 때까지는 화면이 스스로 새로 받는다
    if (did.length) at.set('did', did.map(c => c.id).join());
    return back();
  });
}
