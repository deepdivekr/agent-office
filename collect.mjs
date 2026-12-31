// 이 컴퓨터의 스케줄러를 읽어 작업 목록을 만든다. 읽기만 한다(켜고 끄기는 act.mjs).
// cfg: { place(컴퓨터 이름), state(저장 폴더), rules, hide, can, offset(화면이 도는 컴퓨터의 시간대, 분) }. 규칙 하나 = { source, key, name, … }이고 source와 key가 모두 같은 작업에만 걸린다.
// 작업 한 줄: { key, source, name, place, kind, cadence, enabled, run, ok, last_ok, next, note, grace, does, last, last_at, project, part, by, todo, acts, running, began, took, bubbles, gauge, runs }  시각은 전부 unix 초. began: 지금 회차를 시작한 때, took: 지난 회차에 걸린 초. running: 지금 이 순간 돌고 있는 회차가 있다(상시 서비스는 해당 없음).
// ok: true 정상 · false 실패/안 옴 · null 판단할 근거 없음. 종료 코드 0은 근거로 쓰지 않는다(조용한 실패가 전부 0으로 끝났다).
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

const sec = ms => Math.floor(ms / 1000);
const run = (cmd, args, timeout = 30000) =>
  execFileSync(cmd, args, { encoding: 'utf8', timeout, maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'pipe'] });
const two = n => String(n).padStart(2, '0');

// ── cron 식 ─────────────────────────────────────────────
const RANGE = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];
const NAMES = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};
export function cronSets(expr) {
  return expr
    .trim()
    .replace(/[a-z]{3}/gi, x => NAMES[x.toLowerCase()] ?? x)
    .split(/\s+/)
    .map((f, i) => {
      const out = new Set();
      for (const part of f.split(',')) {
        const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
        if (!m) throw new Error('cron: ' + expr);
        const lo = m[1] === '*' ? RANGE[i][0] : +m[1];
        const hi = m[2] ? +m[2] : m[1] === '*' || m[3] ? RANGE[i][1] : lo;
        for (let v = lo; v <= hi; v += +(m[3] || 1)) out.add(i === 4 ? v % 7 : v);
      }
      return out;
    });
}
export function cronNext(expr, now) {
  const [mi, h, d, mo, w] = cronSets(expr),
    f = expr.trim().split(/\s+/);
  for (let t = (Math.floor(now / 60) + 1) * 60, i = 0; i < 60 * 24 * 366; i++, t += 60) {
    const x = new Date(t * 1000);
    if (!mi.has(x.getMinutes()) || !h.has(x.getHours()) || !mo.has(x.getMonth() + 1)) continue;
    const dom = d.has(x.getDate()),
      dow = w.has(x.getDay());
    if (f[2] !== '*' && f[4] !== '*' ? dom || dow : dom && dow) return t;
  }
  return null;
}
const WEEK = [...'일월화수목금토'],
  dayText = w => {
    try {
      const s = [...cronSets('0 0 * * ' + w)[4]].sort();
      return s.join() === '1,2,3,4,5' ? '평일' : s.join() === '0,6' ? '주말' : `매주 ${s.map(x => WEEK[x]).join('·')}`;
    } catch {
      return null;
    }
  };
export function cronText(expr, shift = 0) {
  // shift: 화면이 도는 컴퓨터가 몇 시간 앞서 있는지. 멀리 있는 서버의 시각을 내 시각으로 적는다
  let [m, h, ...rest] = expr.trim().split(/\s+/);
  if (Number.isInteger(shift) && shift && /^[\d,]+$/.test(h) && rest.join(' ') === '* * *')
    h = h
      .split(',')
      .map(x => (+x + shift + 24) % 24)
      .sort((a, b) => a - b)
      .join();
  const day = rest[0] === '*' && rest[1] === '*' && rest[2] !== '*' && /^\d+$/.test(m) && /^\d+$/.test(h) && dayText(rest[2]);
  if (day) return `${day} ${two(h)}:${two(m)}${shift ? ' (그 컴퓨터 시각)' : ''}`;
  if (rest.join(' ') !== '* * *') return expr;
  if (h === '*' && m === '*') return '1분마다';
  if (h === '*' && m.startsWith('*/')) return `${m.slice(2)}분마다`;
  if (!/^\d+$/.test(m)) return expr;
  if (h === '*') return `매시 ${m}분`;
  if (/^\d+-\d+$/.test(h)) return `매시 ${m}분 (${h.replace('-', '–')}시)`;
  if (/^[\d,]+$/.test(h)) {
    const t = h.split(',');
    return t.length > 3 ? `하루 ${t.length}번 (${t[0]}–${t.at(-1)}시)` : '매일 ' + t.map(x => `${two(x)}:${two(m)}`).join(' · ');
  }
  return expr;
}

// ── 증거: 결과 파일이나 로그의 성공 줄 ──────────────────────
const STAMP = /^\W*(?:[a-z]+ )?(?:(\d{4})-)?(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z)?\]?\s*/; // Z로 끝나면 UTC
function stamp(line, now) {
  const m = STAMP.exec(line);
  if (!m) return null;
  const y = m[1] ? +m[1] : new Date(now * 1000).getFullYear();
  const d = [m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)],
    at = yy => sec(m[7] ? Date.UTC(yy, ...d) : new Date(yy, ...d).getTime());
  return !m[1] && at(y) > now + 86400 ? at(y - 1) : at(y);
}
export function readTail(path, bytes = 2e6) {
  if (!existsSync(path)) return ''; // 아직 한 번도 안 돈 작업. 여기서 멈추면 같은 스케줄러의 다른 작업까지 못 읽는다
  const size = statSync(path).size,
    n = Math.min(size, bytes),
    b = Buffer.alloc(n);
  readSync(openSync(path, 'r'), b, 0, n, size - n);
  return b.toString('utf8');
}
// 로그에서 마지막 성공 시각과 마지막 줄. 시각이 없는 줄은 바로 앞의 시각을 물려받는다.
export function logProof(text, okRe, now) {
  const ok = okRe && new RegExp(okRe);
  let at = null,
    cur = null,
    last = '';
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    cur = stamp(line, now) ?? cur;
    if (ok?.test(line)) at = cur;
    last = line.replace(STAMP, '').trim();
  }
  return { at, last: last.slice(0, 120) };
}
export const lined = (text, now) => {
  let cur = null;
  return text
    .split('\n')
    .filter(l => l.trim())
    .map(l => ({ at: (cur = stamp(l, now) ?? cur), text: l }));
};
function times(pattern) {
  // 파일 이름에만 * 를 쓴다
  const re = new RegExp('^' + basename(pattern).replace(/[.+]/g, '\\$&').replace(/\*/g, '.*') + '$');
  return readdirSync(dirname(pattern))
    .filter(f => re.test(f))
    .map(f => sec(statSync(join(dirname(pattern), f)).mtimeMs))
    .sort((a, b) => a - b);
}
const newest = pattern => times(pattern).at(-1) ?? null;
function proof(rule, now) {
  const p = rule.log ? logProof(readTail(rule.log), rule.ok, now) : { at: null, last: '' };
  if (rule.file) p.at = newest(rule.file);
  if (rule.sqlite) p.at = sec(Date.parse(query(rule.sqlite, rule.query)[0]?.at ?? '')) || null;
  return { at: p.at, note: rule.note ?? (rule.log ? p.last : '') };
}
// 남이 쓰고 있는 DB는 임시 폴더에 복사해서 읽는다(WAL DB는 읽기만 해도 그 폴더에 파일을 만들려고 한다).
export function query(path, sql) {
  const d = mkdtempSync(join(tmpdir(), 'agent-office-'));
  try {
    for (const x of ['', '-wal']) if (existsSync(path + x)) copyFileSync(path + x, join(d, 'c.db' + x));
    const db = new DatabaseSync(join(d, 'c.db'));
    try {
      return db.prepare(sql).all();
    } finally {
      db.close();
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
// 성공 뒤에 실제로 돈 회차가 miss 번 이상이고, 그중 첫 회차에서 grace 초가 지났으면 "안 온 것". PC가 꺼져 안 돈 회차는 fires에 없다.
export function overdue(fires, at, now, { miss = 1, grace = 2700 } = {}) {
  const f = fires.filter(t => t > (at ?? 0) + 59 && now - t > grace); // 로그 시각에는 초가 없을 수 있어 같은 분의 실행은 그 성공으로 본다
  return f.length >= miss;
}

// ── 스케줄러별 읽기 ─────────────────────────────────────────
const bare = cmd => cmd.replace(/\s*[\d&]?>.*$/, ''),
  ruleOf = (cfg, source, key) => (cfg.rules ?? []).find(r => r.source === source && r.key === key);
export const OFF = '#agent-office-off# '; // 화면에서 끈 줄 앞에 붙는 표시. 떼면 원래 줄과 똑같다.
const EVERY = {
  hourly: '0 * * * *',
  daily: '0 0 * * *',
  midnight: '0 0 * * *',
  weekly: '0 0 * * 0',
  monthly: '0 0 1 * *',
  yearly: '0 0 1 1 *',
  annually: '0 0 1 1 *',
};
export function cronEntries(text) {
  // key = 결과를 적는 곳(> 뒤)을 뺀 명령. 같은 명령이 두 줄이면 일정까지 붙여 가른다
  const l = text.split('\n').flatMap(raw => {
    const off = raw.startsWith(OFF),
      line = off ? raw.slice(OFF.length) : raw,
      at = /^\s*@(\w+)\s+(.+?)\s*$/.exec(line),
      m = at ? EVERY[at[1]] && [line, EVERY[at[1]], at[2]] : /^\s*((?:[\d*]\S*\s+)(?:\S+\s+){3}\S+)\s+(.+?)\s*$/.exec(line);
    if (!m) return [];
    return [{ raw, off, expr: m[1], cmd: m[2], key: bare(m[2]) }];
  });
  return l.map(e => (l.filter(x => x.key === e.key).length > 1 ? { ...e, key: `${e.key} @ ${e.expr}` } : e));
}
const since = (now, days) => new Date((now - days * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
// 기록이 하나도 없으면 journalctl은 1로 끝난다. 읽을 수 없는 컴퓨터(맥, 권한 없음)에서는 null: 돌았는지 모르는 것이지 안 돈 것이 아니다
function fired(now, days) {
  // cron이 실제로 돌린 것 [[명령, 시각], …]
  let t;
  try {
    t = run('journalctl', [
      '-t',
      'CRON',
      '-t',
      'CROND',
      '-t',
      'crond',
      '--since',
      since(now, days),
      '-o',
      'json',
      '--output-fields=MESSAGE',
    ]);
  } catch (e) {
    if (e.code === 'ENOENT' || String(e.stderr ?? '').trim()) return null;
    t = '';
  }
  const l = firedIn(t);
  return l.length ? l : null;
}
const firedIn = t =>
  t.split('\n').flatMap(l => {
    if (!l) return [];
    const j = JSON.parse(l),
      m = /^\(\S+\) CMD \((.*)\)$/s.exec(String(j.MESSAGE));
    return m ? [[m[1], sec(j.__REALTIME_TIMESTAMP / 1000)]] : [];
  });
// ── 지난 회차(상세의 실행 기록) ──
// 회차 하나 { at, ok(1 됨 · 0 안 됨 · null 모름), took, text, n }. 스케줄러가 남긴 회차(cycles)에 그 사이에 나온 결과 줄을 붙인다. 회차를 모르는 결과 줄은 저 혼자 한 회차다.
// say의 글 앞에 붙는 표시: '…글' = 아무 일 없던 회차(화면이 하루치를 접어 횟수만 보인다. 다른 결과가 있으면 뺀다), '+글' = 하루치 숫자를 더해 한 줄. idle: 결과 줄이 없는 봇이 무사히 돈 회차의 글. skip: 오류도 결과도 없이 끝난 회차의 글.
// 13번 넘게 돈 시간은 한 줄(n번)로 묶고, 못 한 회차만 따로 한 줄로 센다. 지금 시간은 앞 시간을 따른다(정각마다 풀렸다 묶였다 하지 않게). from은 정각이라 묶음이 잘리지 않는다.
export function woven(cycles, lines, rule, from, now) {
  const say = (rule?.say ?? []).map(([re, to]) => [new RegExp(re), to]),
    good = rule?.ok && new RegExp(rule.ok),
    bad = rule?.bad && new RegExp(rule.bad),
    why = (rule?.why ?? []).map(([re, to]) => [new RegExp(re), to]); // why: 못 한 까닭이 로그에 있는 봇
  const all = cycles.map(c => ({ ...c, t: [] })).sort((a, b) => a.at - b.at),
    C = all.slice(),
    loose = new Map();
  let i = -1;
  for (const l of lines) {
    if (!l.at) continue;
    while (C[i + 1] && C[i + 1].at - 59 <= l.at) i++; // 로그 시각에는 초가 없을 수 있다
    const hit = say.map(([re, to]) => {
        const m = re.exec(l.text);
        return m && to.replace(/\$(\d)/g, (_, k) => m[k] ?? '');
      }),
      ok = l.good || good?.test(l.text),
      skip = why.find(([re]) => re.test(l.text)),
      no = skip || bad?.test(l.text);
    if (!ok && !no && !hit.some(Boolean)) continue;
    let c = C[i]?.at - 59 <= l.at && !(C[i].end && l.at > C[i].end + 59) ? C[i] : loose.get(l.at);
    if (!c) {
      if (!hit.some(Boolean)) continue;
      loose.set(l.at, (c = { at: l.at, ok: 1, t: [] }));
      all.push(c);
    }
    hit.forEach((h, k) => {
      if (h) c.t[k] = h;
    });
    c.good ||= ok;
    c.no ||= !!no;
    c.last = l.at;
    if (skip) c.text = skip[1];
  }
  const rows = all
    .filter(c => c.at >= from && c.at <= now)
    .sort((a, b) => a.at - b.at)
    .flatMap(c => {
      const said = c.t.filter(Boolean),
        real = said.filter(x => x[0] !== '…'),
        sum = real.some(x => x[0] === '+'),
        got = real.length ? (sum ? '+' : '') + real.map(x => x.replace(/^\+/, '')).join(', ') : (said[0] ?? ''),
        text = got || c.text || '',
        fresh = now - c.at <= (rule?.grace ?? 2700),
        took = c.took ?? (c.last > c.at ? c.last - c.at : null);
      const ok = c.no ? 0 : (c.ok ?? (c.good || text ? 1 : good ? 0 : bad ? 1 : null));
      return !c.no && !c.good && !text && c.ok == null && (good || say.length) && fresh
        ? []
        : [
            {
              at: c.at,
              ok,
              took: took < 7200 ? took : null,
              text: text || (ok === 0 ? (!c.no && rule?.skip ? '…' + rule.skip : '…끝까지 못 함') : rule?.idle ? '…' + rule.idle : ''),
            },
          ]; // 아직 도는 중이거나 결과를 기다리는 회차는 다음에
    });
  const per = new Map();
  for (const r of rows) {
    const h = r.at - (r.at % 3600);
    per.set(h, [...(per.get(h) ?? []), r]);
  }
  const busy = h => per.get(h)?.length > 13;
  return [...per].flatMap(([at, l]) => {
    if (!busy(at) && !(now - at < 3600 && busy(at - 3600))) return l;
    const no = l.filter(r => r.ok === 0).length,
      did = l.filter(r => r.ok !== 0);
    return [
      did.length && { at, n: did.length, ok: did.some(r => r.ok) ? 1 : null, took: null, text: did.findLast(r => r.text)?.text ?? '' },
      no && { at: at + 1, n: no, ok: 0, took: null, text: '…오류가 나서 못 함' },
    ].filter(Boolean);
  });
}
const SPAN = 14;
function since0(cfg, now) {
  // 어디부터 읽을까: 처음엔 14일, 그 뒤로는 마지막으로 보낸 때의 세 시간 전. 허브가 같은 회차를 고쳐 쓴다
  let sent = 0;
  try {
    sent = JSON.parse(readFileSync(join(cfg.state, 'runs.json'), 'utf8')).at;
  } catch {
    /* 처음 */
  }
  const from = Math.max(now - SPAN * 86400, cfg.fresh ? 0 : sent - 3 * 3600);
  return from - (from % 3600);
}
const safe = (name, f, or = []) => {
  try {
    return f();
  } catch (e) {
    console.error(`지난 회차 ${name}: ${String(e.message).split('\n')[0].slice(0, 200)}`);
    return or;
  }
}; // 못 읽어도 목록은 보낸다
const logged = (rule, from, now) =>
  [
    ...(rule?.log ? lined(readTail(rule.log, now - from > 86400 ? 2e7 : 3e5), now) : []),
    ...(rule?.file ? times(rule.file).map(at => ({ at, text: '', good: true })) : []),
  ].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
const BEGIN = '7d4958e842da4a758f6c1cdc7b36dcc5',
  STARTED = '39f53479d3a045ac8e11786248231fbf',
  END = '7ad2d189f7e94e70a38c781354912448',
  FAIL = 'd9b373ed55a64feb8242e02dbe79a49c'; // systemd 기록의 번호: 시작하는 중 · 시작함 · 끝남 · 실패
const ENDED = { timeout: '시간이 넘어 멈춤', signal: '강제로 꺼짐', 'core-dump': '강제로 꺼짐', 'oom-kill': '메모리가 모자라 꺼짐' };
function invoked(S, units, from) {
  // 유닛 → 회차들 [{ at, up, end, bad }]
  const f = S.length ? 'USER_' : '',
    by = {},
    seen = new Map();
  if (units.length)
    for (const l of run(
      'journalctl',
      [
        ...S,
        '--since',
        new Date(from * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
        ...[BEGIN, STARTED, END, FAIL].map(x => 'MESSAGE_ID=' + x),
        ...units.map(u => `${f}UNIT=${u}`),
        '-o',
        'json',
        '--output-fields=MESSAGE_ID,UNIT,USER_UNIT,INVOCATION_ID,USER_INVOCATION_ID,UNIT_RESULT',
      ],
      60000,
    ).split('\n')) {
      if (!l) continue;
      const j = JSON.parse(l),
        u = j[f + 'UNIT'],
        id = u + j[f + 'INVOCATION_ID'],
        at = sec(j.__REALTIME_TIMESTAMP / 1000);
      let c = seen.get(id);
      if (!c) {
        seen.set(id, (c = { at }));
        (by[u] ??= []).push(c);
      }
      if (j.MESSAGE_ID === STARTED) c.up = at;
      else if (j.MESSAGE_ID !== BEGIN) c.end = at;
      if (j.MESSAGE_ID === FAIL) c.bad = ENDED[j.UNIT_RESULT] ?? '오류가 나서 끝까지 못 함';
    }
  return by;
}
// 계기: 그 봇의 코드가 내놓는 글에서 값과 기준을 읽는다(읽기 전용 명령). items의 re는 1번 괄호 = 값, 2번 = 기준(없으면 limit), count는 그 정규식이 나온 횟수. time의 1번 = 값의 시각. {day}는 오늘이나 어제 날짜(UTC)
// alarm = [flash|siren|note, 정규식, 문장]: 판정은 봇의 글에서만 읽는다. rest = [정규식, 문장]: 세지 않는 때(멈춤·끊김)라 값을 흐리게 하고, 넷째 칸이 true인 경보(쌓인 횟수처럼 멈춰도 남는 것)만 낸다. stale = 이 초보다 오래된 값은 화면이 끊긴 것으로 본다
export function gauge(c, now, ask = a => run(a[0], a.slice(1), 20000)) {
  let t = '';
  try {
    t = ask(c.run);
  } catch (e) {
    console.error('계기:', String(e.message).split('\n')[0].slice(0, 200));
  }
  const day = s => new Date((now - s) * 1000).toISOString().slice(0, 10),
    re = (s, f = 'm') => new RegExp(s.replaceAll('{day}', `(?:${day(0)}|${day(86400)})`), f),
    hit = s => re(s).exec(t),
    rest = (c.rest ?? []).find(r => hit(r[0]));
  const items = c.items.flatMap(i => {
    const m = i.re && hit(i.re),
      v = i.count ? [...t.matchAll(re(i.count, 'g'))].length : +(m?.[1] ?? NaN);
    return t && Number.isFinite(v) ? [{ name: i.name, v, limit: +(m?.[2] ?? i.limit ?? NaN), unit: i.unit ?? '', crit: i.crit ?? '' }] : [];
  });
  return {
    at: now,
    time: hit(c.time ?? '$^')?.[1] ?? '',
    items,
    rest: !!rest || !items.length,
    note: !items.length ? '값을 읽지 못함' : (rest?.[1] ?? ''),
    alarm: (c.alarm ?? []).filter(a => (!rest || a[3]) && hit(a[1])).map(a => [a[0], a[2]]),
    stale: c.stale ?? 900,
  };
}
// 하루를 한 줄로: 그 봇의 코드가 'YYYY-MM-DD 문장'으로 답하는 읽기 전용 명령. n이 0인 회차로 보낸다
export const daily = (cmd, ask = a => run(a[0], a.slice(1), 20000)) =>
  ask(cmd)
    .split('\n')
    .flatMap(l => {
      const m = /^(\d{4}-\d{2}-\d{2}) (.+)$/.exec(l.trim());
      return m ? [{ at: sec(Date.parse(m[1] + 'T00:00:00')), ok: 1, n: 0, took: null, text: clean(m[2]) }] : [];
    });
// 방울: 기록에서 지난 24시간에 나온 말. line의 1번 = 말, 2번 = 지금 수, 3번 = 평소 수. 말마다 마지막 것만, 많이 늘어난 차례로. 평소가 1이 안 되면 비율은 뜻이 없어 말만 보낸다
export function bubbles(b, text, now) {
  const R = new RegExp(b.line),
    last = new Map();
  for (const l of lined(text, now)) {
    const m = l.at && now - l.at < 86400 && R.exec(l.text);
    if (m) last.set(m[1].trim(), [+m[2], +m[3]]);
  }
  return [...last]
    .filter(([, [a, b]]) => a > b)
    .sort(([, x], [, y]) => y[0] - y[1] - x[0] + x[1])
    .slice(0, 5)
    .map(([w, [a, b]]) => (b >= 1 ? [w, `+${Math.round((a / b - 1) * 100)}%`] : [w]));
}
export const elapsed = t => {
  const [s, m = 0, h = 0, d = 0] = t.split(/[-:]/).reverse().map(Number);
  return s + m * 60 + h * 3600 + d * 86400;
}; // ps의 etime: [[일-]시:]분:초
function cron(cfg, now) {
  let table = '';
  try {
    table = run('crontab', ['-l']);
  } catch (e) {
    if (!/no crontab/i.test(e.stderr ?? '')) throw e;
  } // 아직 아무것도 없는 것은 실패가 아니다
  const lines = cronEntries(table),
    alive = safe('ps', () =>
      run('ps', ['-eo', 'pid=,etime=,args='])
        .split('\n')
        .filter(l => +l.trim().split(' ')[0] !== process.pid && !/ ps -eo /.test(l)),
    ); // 못 읽으면 "지금 도는 중"만 모른다
  const fires = new Map(),
    log = fired(now, Math.max(3, (now - since0(cfg, now)) / 86400));
  const start = since0(cfg, now);
  for (const [cmd, t] of log ?? []) (fires.get(cmd) ?? fires.set(cmd, []).get(cmd)).push(t);
  return lines.map(({ off, expr, cmd, key }) => {
    const f = fires.get(cmd) ?? [],
      rule = ruleOf(cfg, 'cron', key);
    const live =
      !off &&
      !/^(\*\s+){4}\*$/.test(expr.trim()) &&
      alive.filter(l => l.includes(bare(cmd).replace(/^timeout \d+ /, ''))).map(l => elapsed(l.trim().split(/\s+/)[1]));
    const job = {
      key,
      name: rule?.name ?? /([^\s\/'"]+)\.(?:sh|py|[cm]?js|ts|rb|pl|php)\b/.exec(bare(cmd))?.[1] ?? basename(bare(cmd).split(/\s/)[0]),
      cmd,
      kind: 'schedule',
      cadence: cronText(expr, shift(cfg)),
      enabled: !off,
      running: !!live?.length,
      began: live?.length ? now - Math.max(...live) : null,
      run: f.at(-1) ?? null,
      next: off ? null : safe(key, () => cronNext(expr, now), null),
      ok: null,
      last_ok: null,
      note: '',
    };
    if (!off)
      job.runs = safe(job.name, () =>
        woven(
          f.map(at => ({ at })),
          logged(rule, start, now),
          rule,
          start,
          now,
        ),
      );
    if (!rule || off) return job;
    if (rule.bad) {
      // 성공 줄이 없는 작업: 최근 한 시간 안에 오류 줄이 있으면 실패
      const b = logProof(readTail(rule.log, 3e5), rule.bad, now);
      const bad = b.at && now - b.at < 3600;
      return { ...job, ok: f.length ? !bad : null, last_ok: bad ? null : job.run, note: bad ? rule.note : '' };
    }
    if (!rule.ok && !rule.file && !rule.sqlite) return job; // 확인할 규칙이 없으면 안 온 것이 아니라 모르는 것이다
    if (!log) {
      const p = proof(rule, now),
        old = p.at && now - p.at > (rule.grace ?? 2700) + gap(expr, now);
      return {
        ...job,
        run: p.at,
        last_ok: p.at,
        ok: p.at && !old ? true : null,
        note: old ? '이 컴퓨터는 cron이 돈 기록을 남기지 않아 늦은 것인지 알 수 없음' : '',
      };
    }
    const p = proof(rule, now),
      late = overdue(f, p.at, now, rule),
      from = f.findLast(t => t <= (p.at ?? 0) + 59),
      took = from && p.at - from; // 돌기 시작해서 성공 줄이 찍히기까지
    return {
      ...job,
      took: took > 0 && took < 7200 ? took : null,
      ok: p.at || late ? !late : null,
      last_ok: p.at,
      note: late ? p.note : '',
    };
  });
}
const shift = cfg => ((cfg.offset ?? -new Date().getTimezoneOffset()) + new Date().getTimezoneOffset()) / 60;
const gap = (expr, now) => {
  const a = cronNext(expr, now);
  return (cronNext(expr, a) ?? a) - a;
}; // 한 회차와 다음 회차 사이
// 결과 증거(ok 정규식·결과 파일)가 있는 작업은 마지막으로 돈 뒤에 그 증거가 새로 나왔을 때만 된 것으로 본다
export function proved(job, rule, now, lines) {
  if (!job.enabled || job.ok === false || job.running || !(rule?.ok || rule?.file || rule?.sqlite)) return job;
  const p =
      rule.ok && !rule.log && lines
        ? {
            at: lines.findLast(l => new RegExp(rule.ok).test(l.text))?.at ?? null,
            note: rule.note ?? lines.at(-1)?.text.slice(0, 120) ?? '',
          }
        : proof(rule, now),
    late = job.run && now - job.run > (rule.grace ?? 2700) && (p.at ?? 0) < job.run - 59;
  return { ...job, ok: late ? false : p.at ? true : null, last_ok: p.at, note: late ? p.note || '돌았는데 결과가 안 나옴' : '' };
}

export const journal = (S, svc, pick = ['-n', '60']) =>
  run('journalctl', [...S, '-u', svc, ...pick, '-o', 'json', '--output-fields=MESSAGE'])
    .split('\n')
    .filter(Boolean)
    .map(l => JSON.parse(l))
    .filter(j => typeof j.MESSAGE === 'string')
    .map(j => ({ id: j.__REALTIME_TIMESTAMP, at: sec(j.__REALTIME_TIMESTAMP / 1000), text: j.MESSAGE }));
const DAYS = { 'Mon..Fri': '평일' };
export function calendarText(cal, shift = 0) {
  // systemd OnCalendar → 사람 말
  const step = /^\*-\*-\* \*:\d+\/(\d+)(?::\d+)?(?: \S+)?$/.exec(cal);
  if (step) return `${+step[1]}분마다`;
  const half = /^\*-\*-\* \*:(\d+(?:,\d+)+)(?::\d+)?(?: \S+)?$/.exec(cal);
  if (half) return `매시 ${half[1].split(',').map(Number).join('·')}분`;
  const each = /^\*-\*-\* \d+\/(\d+):\d+(?::\d+)?(?: \S+)?$/.exec(cal);
  if (each) return `${each[1]}시간마다`;
  const many = /^\*-\*-\* (\d+(?:,\d+)+):\d+(?::\d+)?(?: (\S+))?$/.exec(cal); // 하루 여러 번: 00,06,12,18:20
  if (many) {
    const h = many[1]
      .split(',')
      .map(x => (!many[2] ? (+x + shift + 24) % 24 : +x))
      .sort((a, b) => a - b);
    return `하루 ${h.length}번 (${h[0]}–${h.at(-1)}시)`;
  }
  const m = /^(?:(\S+) )?\*-\*-\* (\*|\d+):(\d+)(?::\d+)?(?: (\S+))?$/.exec(cal);
  if (!m || !Number.isInteger(shift) || (m[1] && !DAYS[m[1]])) return null;
  if (m[2] === '*') return `매시 ${+m[3]}분`;
  const h = !m[4] ? (+m[2] + shift + 24) % 24 : +m[2];
  return `${DAYS[m[1]] ?? '매일'} ${two(h)}:${m[3]}`;
}
const every = s =>
  s < 5400 && s !== 3600
    ? `${Math.round(s / 60)}분마다`
    : s < 129600
      ? `${Math.round(s / 3600)}시간마다`
      : `${Math.round(s / 86400)}일마다`;

function systemd(cfg, now, user) {
  const S = user ? ['--user'] : [],
    source = user ? 'systemd-user' : 'systemd',
    dir = user ? join(homedir(), '.config/systemd/user') : '/etc/systemd/system';
  const ctl = (...a) => run('systemctl', [...S, ...a]);
  const all = JSON.parse(ctl('list-unit-files', '--type=service,timer,socket', '-o', 'json')),
    sock = new Map(all.filter(u => u.unit_file.endsWith('.socket')).map(u => [u.unit_file.replace('.socket', '.service'), u.state]));
  const files = all
    .filter(u => !u.unit_file.endsWith('.socket'))
    .map(u => (sock.has(u.unit_file) ? { ...u, state: sock.get(u.unit_file), wake: u.unit_file.replace('.service', '.socket') } : u))
    .filter(u => {
      // 소켓이 깨우는 서비스(wake)는 소켓의 켜짐 상태를 따른다
      const p = join(dir, u.unit_file);
      return (
        existsSync(p) && lstatSync(p).isFile() && !u.unit_file.includes('@.') && !(cfg.hide ?? []).some(h => u.unit_file.startsWith(h))
      );
    });
  const names = new Set(files.map(u => u.unit_file)),
    timers = new Map(JSON.parse(ctl('list-timers', '--all', '-o', 'json')).map(t => [t.unit, t]));
  const units = files.filter(
    u =>
      /^(enabled|disabled)$/.test(u.state) && !(u.unit_file.endsWith('.service') && names.has(u.unit_file.replace('.service', '.timer'))),
  );
  const want = units.flatMap(u =>
    u.unit_file.endsWith('.timer') ? [u.unit_file, u.unit_file.replace('.timer', '.service')] : [u.unit_file, ...(u.wake ? [u.wake] : [])],
  );
  const props = new Map();
  if (want.length)
    for (const block of ctl(
      'show',
      ...want,
      '--timestamp=unix',
      '-p',
      'Id,Description,ExecStart,Type,ActiveState,Result,ExecMainStatus,ActiveEnterTimestamp,ExecMainStartTimestamp,ExecMainExitTimestamp,TimersCalendar',
    ).split('\n\n')) {
      const o = Object.fromEntries(
        block
          .trim()
          .split('\n')
          .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
      );
      props.set(o.Id, o);
    }
  const from = since0(cfg, now),
    live = units.filter(u => u.state === 'enabled').map(u => u.unit_file.replace('.timer', '.service')),
    past = safe('systemd', () => invoked(S, live, from - 86400));
  const cycles = (id, rule) => {
    // 타이머는 돈 회차, 상시 봇은 결과를 낸 회차와 켜지고 멈춘 때
    const svc = id.replace('.timer', '.service'),
      l = past[svc] ?? [],
      timer = id !== svc,
      lines = rule?.log ? logged(rule, from, now) : rule?.say ? journal(S, svc, ['--since', since(from - 3600, 0)]) : [];
    if (timer)
      return woven(
        l.flatMap(c => {
          const end = c.end ?? (c.up > c.at || props.get(svc)?.Type === 'oneshot' ? c.up : null);
          return end ? [{ at: c.at, end, took: end - c.at, ok: c.bad ? 0 : 1, text: c.bad ?? '' }] : [];
        }),
        lines,
        rule,
        from,
        now,
      );
    return [
      ...woven([], lines, rule, from, now),
      ...l
        .flatMap(c => [
          c.up && { at: c.up, ok: 1, text: '켜짐' },
          c.bad && { at: c.end + 1, ok: 0, text: c.bad === '오류가 나서 끝까지 못 함' ? '오류가 나서 꺼짐' : c.bad },
        ])
        .filter(r => r && r.at >= from)
        .slice(-30),
    ];
  };
  return units.map(({ unit_file: id, state, wake }) => {
    const rule = ruleOf(cfg, source, id),
      p = props.get(id) ?? {},
      on = state === 'enabled',
      main = props.get(id.replace('.timer', '.service')) ?? p;
    const job = {
      key: id,
      about: main.Description,
      cmd: /argv\[\]=(.*?) ; /.exec(main.ExecStart ?? '')?.[1],
      name: rule?.name ?? id.replace(/\.(service|timer)$/, ''),
      enabled: on,
      run: null,
      next: null,
      ok: null,
      last_ok: null,
      note: '',
      runs: on ? safe(id, () => cycles(id, rule)) : [],
    };
    if (id.endsWith('.timer')) {
      const t = timers.get(id) ?? {},
        s = props.get(id.replace('.timer', '.service')) ?? {},
        cal = /OnCalendar=([^;]+?) ;/.exec(p.TimersCalendar ?? '')?.[1];
      const last = t.last ? sec(t.last / 1000) : null,
        next = t.next ? sec(t.next / 1000) : null;
      const failed = s.Result && s.Result !== 'success',
        live = on && (s.ActiveState === 'activating' || (s.ActiveState === 'active' && s.Type !== 'oneshot')),
        from = +(s.ExecMainStartTimestamp ?? '').slice(1),
        to = +(s.ExecMainExitTimestamp ?? '').slice(1);
      const done = {
        ...job,
        kind: 'schedule',
        running: live,
        began: live && from ? from : null,
        took: from && to > from ? to - from : null,
        cadence: (cal && calendarText(cal, shift(cfg))) ?? (last && next ? every(next - last) : cal ? '정해진 시각' : ''),
        run: last,
        next,
        ok: p.ActiveState !== 'active' || failed ? false : last ? true : null,
        last_ok: null,
        note:
          p.ActiveState !== 'active'
            ? '일정이 멈춰 있음'
            : failed
              ? `실행 실패 (${s.Result}${s.ExecMainStatus !== '0' ? ' ' + s.ExecMainStatus : ''})`
              : '',
      };
      return proved(
        done,
        rule,
        now,
        rule?.ok && !rule.log ? safe(id, () => journal(S, id.replace('.timer', '.service'), ['-n', '400'])) : null,
      );
    }
    const up = p.ActiveState === 'active' || (p.Type === 'oneshot' && p.Result === 'success') || props.get(wake)?.ActiveState === 'active'; // 부를 때 깨는 서비스는 소켓이 듣고 있으면 켜진 것
    const at = +(p.ActiveEnterTimestamp ?? '').slice(1) || null;
    const base = {
      ...job,
      kind: 'service',
      cadence: wake ? '부를 때' : '상시',
      run: at,
      ok: up,
      note: up ? '' : `멈춤 (${p.ActiveState})`,
      grace: 600,
      ...(wake ? { can: [] } : {}),
    }; // 서비스만 꺼도 소켓이 다시 깨우므로 스위치를 주지 않는다
    if (!up || !rule?.sqlite) return base;
    const q = proof(rule, now),
      late = !q.at || now - q.at > rule.max; // 켜져 있어도 결과가 안 나오면 안 온 것
    return { ...base, ok: !late, last_ok: q.at, note: late ? '켜져 있는데 결과가 없음' : '' };
  });
}

function docker(cfg) {
  return run('docker', ['ps', '-a', '--format', '{{.Names}}\t{{.State}}\t{{.Status}}\t{{.Image}}'])
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(l => {
      const [key, state, status, image] = l.split('\t'),
        bad = state === 'restarting' || /unhealthy/.test(status);
      return {
        key,
        name: ruleOf(cfg, 'docker', key)?.name ?? key,
        cmd: image,
        kind: 'service',
        cadence: '상시',
        enabled: state !== 'exited' && state !== 'created',
        run: null,
        next: null,
        ok: !bad,
        last_ok: null,
        note: bad ? status : '',
        grace: 600,
      };
    });
}

// Windows·Codex, 그리고 feeds에서 hourly인 큰 DB는 한 시간에 한 번만 새로 읽고 그 사이는 저장본을 쓴다(노트북 부하, 큰 DB를 매분 복사하지 않기).
function hourly(cfg, name, now, read) {
  const f = join(cfg.state, name + '.json');
  if (existsSync(f) && now - sec(statSync(f).mtimeMs) < 3300) return JSON.parse(readFileSync(f, 'utf8'));
  const v = read();
  mkdirSync(cfg.state, { recursive: true });
  writeFileSync(f, JSON.stringify(v));
  return v;
}
export const POWERSHELL = process.platform === 'win32' ? 'powershell.exe' : '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe'; // WSL에서는 윈도우 쪽 것을 부른다
const PS = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $r=@(Get-ScheduledTask -TaskPath '\\' | ForEach-Object { $i=$_ | Get-ScheduledTaskInfo; [pscustomobject]@{ name=$_.TaskName; state=[string]$_.State; cmd=[string](($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join '; '); result=[long]$i.LastTaskResult
 last=$(if($i.LastRunTime){([DateTimeOffset]$i.LastRunTime).ToUnixTimeSeconds()}else{0}); next=$(if($i.NextRunTime){([DateTimeOffset]$i.NextRunTime).ToUnixTimeSeconds()}else{0})
 trig=@($_.Triggers | ForEach-Object { [pscustomobject]@{ t=$_.CimClass.CimClassName; at=[string]$_.StartBoundary; every=[string]$_.Repetition.Interval; days=[int]$_.DaysOfWeek } }) } }); ConvertTo-Json -InputObject $r -Compress -Depth 4`;
export function windowsJobs(tasks, cfg) {
  return tasks
    .filter(t => !(cfg.hide ?? []).some(h => t.name.includes(h)))
    .flatMap(t => {
      const tr = t.trig.filter(x => !/Logon|Boot/.test(x.t));
      if (!tr.length) return []; // 로그인할 때 뜨는 도우미는 반복 작업이 아니다
      const iso = /PT(?:(\d+)H)?(?:(\d+)M)?/.exec(tr[0].every || ''),
        gap = iso ? +(iso[1] || 0) * 3600 + +(iso[2] || 0) * 60 : 0;
      const times = tr.map(x => x.at.slice(11, 16)).join(' · '),
        days = tr[0].days === 62 ? '평일' : tr[0].days && tr[0].days !== 127 ? '매주' : '매일';
      const running = t.result === 267009,
        never = t.result === 267011 || !t.last,
        ok = never ? null : t.result === 0 || running;
      return [
        proved(
          {
            key: t.name,
            name: ruleOf(cfg, 'windows', t.name)?.name ?? t.name,
            cmd: t.cmd,
            kind: 'schedule',
            cadence: gap ? every(gap) : `${days} ${times}`,
            enabled: t.state !== 'Disabled',
            running: running && t.state !== 'Disabled',
            run: t.last || null,
            next: t.next || null,
            ok,
            last_ok: null,
            note:
              ok === false ? (t.result === 3221225786 ? '도중에 강제 종료됨' : `실행 실패 (0x${t.result.toString(16).toUpperCase()})`) : '',
          },
          ruleOf(cfg, 'windows', t.name),
          Math.floor(Date.now() / 1000),
        ),
      ];
    });
}
// Codex 자동 작업이 회차마다 한 보고: 대화 기록 파일에 있는 <heartbeat>의 <message>. 새것부터.
export function codexSaid(text) {
  return text
    .split('\n')
    .reverse()
    .filter(l => l.includes('<heartbeat>') && l.includes('final_answer'))
    .flatMap(l => {
      try {
        const j = JSON.parse(l),
          m = j.payload.role === 'assistant' && /<message>([\s\S]*?)<\/message>/.exec(j.payload.content.map(c => c.text ?? '').join('\n'));
        return m ? [{ id: j.timestamp, at: sec(Date.parse(j.timestamp)), text: m[1].trim(), md: true }] : [];
      } catch {
        return []; /* 잘린 첫 줄 */
      }
    });
}
// 자동 작업의 켜짐은 앱이 이 파일에서 읽는다(DB의 status는 앱이 나중에 따라 맞춘다). 앱 26.1212의 코드로 확인함
// WSL에서는 윈도우 앱의 폴더도 본다. 자동 작업 DB가 있는 곳이 앱의 폴더다
let home;
const codexHome = () =>
  (home ??=
    [
      process.env.CODEX_HOME,
      join(homedir(), '.codex'),
      ...(existsSync('/mnt/c/Users') ? readdirSync('/mnt/c/Users').map(u => `/mnt/c/Users/${u}/.codex`) : []),
    ].find(d => {
      try {
        return d && existsSync(join(d, 'sqlite/codex.db'));
      } catch {
        return false;
      }
    }) ?? '');
export const codexFile = id => join(codexHome(), 'automations', id, 'automation.toml');
function codexRows() {
  const dir = join(codexHome(), 'sessions'),
    files = existsSync(dir) ? readdirSync(dir, { recursive: true }) : [];
  return query(
    join(codexHome(), 'sqlite/codex.db'),
    'select id,name,status,rrule,last_run_at,next_run_at,updated_at,substr(prompt,1,400) prompt,target_thread_id thread from automations',
  ).map(a => {
    const t = readTail(codexFile(a.id));
    a.status = /^status = "(\w+)"\r?$/m.exec(t)?.[1] ?? a.status;
    a.updated_at = +(/^updated_at = (\d+)\r?$/m.exec(t)?.[1] ?? a.updated_at);
    const f = a.status === 'ACTIVE' && a.thread && files.find(x => x.endsWith(a.thread + '.jsonl'));
    const l = f ? codexSaid(readTail(join(dir, f), 2e7)) : [];
    return {
      ...a,
      post: l[0] ?? null,
      past: l.slice(0, 40).map(p => ({
        at: p.at,
        text: p.text
          .split('\n')
          .find(x => x.trim())
          .replace(/^[#\s]+/, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .slice(0, 400),
      })),
    };
  });
}
export function codexJobs(rows, now) {
  // 앱이 적어 둔 일정. 앱은 화면이 도는 컴퓨터와 같은 시각을 쓴다고 본다
  return rows.map(a => {
    const g = k => new RegExp(k + '=([^;]+)').exec(a.rrule)?.[1],
      h = g('BYHOUR'),
      last = a.last_run_at ? sec(a.last_run_at) : null,
      next = a.next_run_at ? sec(a.next_run_at) : null;
    const on = a.status === 'ACTIVE',
      late = on && next && now - Math.max(next, sec(a.updated_at ?? 0)) > 3 * 3600; // 방금 다시 켠 것은 늦은 것이 아니다
    return {
      key: a.id,
      name: a.name,
      project: a.name,
      by: 'Codex',
      post: a.post ?? undefined,
      past: a.past,
      about: (a.prompt ?? '').split(/(?<=\.)\s/)[0].slice(0, 160),
      kind: 'schedule',
      cadence: h ? cronText(`${g('BYMINUTE') ?? 0} ${h} * * *`) : every(+(g('INTERVAL') ?? 1) * 3600),
      enabled: on,
      run: last,
      next,
      ok: late ? false : last ? true : null,
      last_ok: last,
      note: late ? '예정 시각이 지났는데 안 돎' : '',
    };
  });
}
// 맥의 launchd: 내 계정의 LaunchAgents만 읽는다. 일정은 plist에, 켜짐과 마지막 종료 코드는 launchctl list에 있다
export function launchdJobs(plists, list, cfg, now, at = () => null) {
  const live = new Map(
    list
      .split('\n')
      .slice(1)
      .map(l => l.split('\t'))
      .filter(x => x.length === 3)
      .map(([pid, code, label]) => [label, { pid: +pid || 0, code: +code }]),
  );
  return plists
    .filter(p => p.Label && !(cfg.hide ?? []).some(h => p.Label.startsWith(h)))
    .flatMap(p => {
      const cals = [p.StartCalendarInterval ?? []].flat(),
        timed = cals.length || p.StartInterval;
      if (!timed && !p.KeepAlive && !p.RunAtLoad) return [];
      const s = live.get(p.Label),
        log = p.StandardOutPath,
        rule = ruleOf(cfg, 'launchd', p.Label),
        last = log && log !== '/dev/null' ? at(log) : null,
        exprs = cals.map(c => ['Minute', 'Hour', 'Day', 'Month', 'Weekday'].map(k => c[k] ?? '*').join(' '));
      const base = {
        key: p.Label,
        name: rule?.name ?? p.Label.split('.').at(-1),
        cmd: (p.ProgramArguments ?? [p.Program]).join(' '),
        log,
        enabled: !!s,
        run: last,
        last_ok: null,
        next: null,
        ok: null,
        note: s?.code ? `마지막에 오류로 끝남 (${s.code})` : '',
      };
      if (!timed)
        return [
          {
            ...base,
            kind: 'service',
            cadence: '상시',
            ok: s ? s.pid > 0 || (!p.KeepAlive && !s.code) : null,
            note: s && p.KeepAlive && !s.pid ? '멈춤' : base.note,
          },
        ];
      return [
        proved(
          {
            ...base,
            kind: 'schedule',
            running: !!s?.pid,
            cadence: exprs.length ? exprs.map(e => cronText(e, shift(cfg))).join(' · ') : every(p.StartInterval),
            next: s && exprs.length ? Math.min(...exprs.map(e => cronNext(e, now))) : null,
            ok: s?.code ? false : null,
          },
          rule && { ...rule, log: rule.log ?? log },
          now,
        ),
      ];
    });
}
function launchd(cfg, now) {
  const dir = join(homedir(), 'Library/LaunchAgents'),
    l = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.plist')) : [];
  return launchdJobs(
    l.flatMap(f => safe(f, () => [JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', join(dir, f)]))])),
    run('launchctl', ['list']),
    cfg,
    now,
    newest,
  );
}
// 이 컴퓨터에 무엇이 있는지. 설정 파일을 쓰지 않고 있는 것을 전부 읽는다
export function detect() {
  const has = c => (process.env.PATH ?? '').split(delimiter).some(d => existsSync(join(d, c))),
    mac = process.platform === 'darwin',
    win = process.platform === 'win32';
  return [
    !win && has('crontab') && 'cron',
    existsSync('/run/systemd/system') && 'systemd',
    existsSync('/run/systemd/system') && existsSync(join(process.env.XDG_RUNTIME_DIR ?? '', 'systemd')) && 'systemd-user',
    mac && 'launchd',
    (win ? has('docker.exe') : has('docker') && (mac || existsSync('/var/run/docker.sock'))) && 'docker',
    (win || existsSync(POWERSHELL)) && 'windows',
    codexHome() && 'codex',
  ].filter(Boolean);
}
const SOURCES = {
  cron,
  'systemd-user': (c, n) => systemd(c, n, true),
  systemd: (c, n) => systemd(c, n, false),
  docker,
  windows: (c, n) =>
    windowsJobs(
      hourly(c, 'windows', n, () => JSON.parse(run(POWERSHELL, ['-NoProfile', '-Command', PS], 60000))),
      c,
    ),
  launchd: (c, n) => launchd(c, n),
  codex: (c, n) =>
    codexJobs(
      hourly(c, 'codex', n, () => codexRows()),
      n,
    ),
};
// 봇의 속사정. 규칙의 state는 그 봇의 코드가 JSON 한 줄({ due, … })로 답하는 읽기 전용 명령이다.
// due가 참이면 todo 틀에 값을 채워 "할 일"로 올리고, bad가 있으면 켜져 있어도 확인 필요로 본다(켜짐으로만 보이는 죽은 서비스). actions는 이름·칸·기본값만 허브로 보낸다(무엇을 돌릴지는 이 파일 밖으로 나가지 않는다).
export function domain(r, on, ask = a => run(a[0], a.slice(1), 20000)) {
  if (!r?.state && !r?.actions) return {};
  let st = {};
  if (r.state && on)
    try {
      st = JSON.parse(ask(r.state).trim().split('\n').at(-1));
    } catch (e) {
      console.error(`상태 ${r.name}: ${String(e.message).split('\n')[0].slice(0, 200)}`);
      st = { bad: '봇의 상태를 읽지 못함' };
    } // 못 읽은 것을 "할 일 없음"으로 보이지 않게
  return {
    ...(st.bad ? { ok: false, note: clean(st.bad) } : {}),
    todo: st.due && r.todo ? fill(r.todo, st) : '',
    acts: (r.actions ?? []).map(a => ({
      id: a.id,
      label: a.label,
      note: a.note ?? '',
      done: a.done ?? '',
      fields: a.fields.map(f => ({ name: f.name, label: f.label, times: f.times ?? [], value: fill(f.value, st) })),
    })),
  };
}
// 마지막으로 돈 때밖에 모르는 출처(Windows·Codex): 결과 줄이 회차다. 한 시간이 지나도 결과 줄이 없으면 그 회차를 그대로 남긴다.
const alone = (j, l, from, now) =>
  j.run >= from && now - j.run > 3600 && !l.some(r => Math.abs(r.at - j.run) < 3600)
    ? [...l, { at: j.run, ok: j.ok === null ? null : +j.ok, text: j.ok === false ? j.note : '' }]
    : l;
// 읽기에 실패한 출처는 failed에 담는다. 허브는 그 출처의 줄을 지우지 않는다.
const attempt = (r, what, f) => {
  try {
    return f();
  } catch (e) {
    console.error(`${what} ${r.name}: ${String(e.message).split('\n')[0].slice(0, 200)}`);
    return null;
  }
};
export function collect(cfg, now = sec(Date.now())) {
  if (process.getuid) process.env.XDG_RUNTIME_DIR ??= `/run/user/${process.getuid()}`; // cron이나 ssh에는 없어서 systemctl --user가 빈 목록을 낸다
  const jobs = [],
    read = [],
    failed = [];
  for (const source of cfg.sources ?? detect()) {
    try {
      const can = cfg.can?.[source] ?? [],
        rule = k => ruleOf(cfg, source, k);
      const from = since0(cfg, now);
      jobs.push(
        ...SOURCES[source](cfg, now).map(({ past, ...j }) => {
          const r = rule(j.key),
            cut = p => ({ ...p, text: without(r?.drop, p.text) }),
            say = p => ({ ...cut(p), line: oneLine(r?.line, cut(p)) });
          return {
            ...j,
            name: r?.name ?? without(r?.drop, j.name),
            post: j.post && say(j.post),
            runs:
              j.runs?.concat(j.enabled && r?.daily ? (attempt(r, '하루 한 줄', () => daily(r.daily)) ?? []) : []) ??
              (j.enabled
                ? safe(j.name, () =>
                    alone(
                      j,
                      past
                        ? past.map(p => ({ at: p.at, text: oneLine(r?.line, cut(p)), ok: 1 })).filter(p => p.at >= from)
                        : woven([], logged(r, from, now), r, from, now),
                      from,
                      now,
                    ),
                  )
                : []),
            source,
            place: cfg.place ?? '',
            can: j.can ?? r?.can ?? can,
            warn: r?.warn ?? '',
            does: r?.does ?? j.does ?? '',
            project: r?.project ?? j.project ?? '',
            part: r?.part ?? '',
            by: j.by ?? r?.by ?? '',
            ...domain(r, j.enabled),
            gauge: j.enabled && r?.gauge ? gauge(r.gauge, now) : null,
            bubbles: j.enabled && r?.bubbles ? attempt(r, '방울', () => bubbles(r.bubbles, readTail(r.log, 5e5), now)) : null,
          };
        }),
      );
      read.push(source);
    } catch (e) {
      failed.push(`${source}: ${String(e.message).split('\n')[0].slice(0, 200)}`);
    }
  }
  return { jobs, read, failed };
}

// ── 결과물 → 피드 글 ────────────────────────────────────────
// 글에는 규칙이 고른 것만 싣는다: 파일 전체(files), JSON 항목을 틀에 채운 것(rows), 기록에서 match에 맞은 줄의 괄호 안(unit), DB 조회(sqlite).
const clean = v =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
export const without = (re, s) => (re ? s.replace(new RegExp(re, 'g'), '') : s); // without: 규칙의 drop. 화면에 남의 닉네임을 적지 않는다
export const fill = (t, o) => (t ?? '').replace(/\{(\w+)\}/g, (_, k) => (Array.isArray(o[k]) ? o[k].map(clean).join('\n') : clean(o[k])));
// 상세에 보일 한 줄. 규칙의 line = [[정규식, 틀], …]: 처음 맞는 것을 쓴다. 틀의 $1은 괄호, {all}은 맞은 것 전부, {n}은 개수. 맞는 것이 없으면 첫 문장을 '~함'체로 줄인다
export const plain = t =>
  t
    .replace(/했습니다(?=[.\s]|$)/g, '함')
    .replace(/습니다(?=[.\s]|$)/g, '음')
    .replace(/([가-힣])니다(?=[.\s]|$)/g, (m, c) =>
      (c.charCodeAt(0) - 0xac00) % 28 === 17 ? String.fromCharCode(c.charCodeAt(0) - 1) : m,
    );
export function oneLine(rules, p) {
  for (const [re, to] of rules ?? []) {
    const l = [...[p.title, p.text].filter(Boolean).join('\n').matchAll(new RegExp(re, 'gm'))];
    if (l.length)
      return clean(
        plain(
          to
            .replace(
              '{all}',
              l
                .slice(0, 3)
                .map(m => (m[1] ?? '').trim())
                .join(', '),
            )
            .replace('{n}', l.length)
            .replace(/\$(\d)/g, (_, k) => l[0][k] ?? ''),
        ),
      );
  }
  const first =
    (p.title ? '' : (p.text ?? ''))
      .split('\n')
      .find(l => l.trim())
      ?.replace(/^[#\s]+|[*`]/g, '') ?? '';
  return clean(plain(p.title || (/^.{8,}?[.!?](?=\s|$)/.exec(first)?.[0] ?? first))).replace(/\.$/, '');
}
export function covers(c, text, has = existsSync) {
  // 결과에 나온 영상의 표지. each의 이름 붙은 괄호: id, url, m(분), s(초). 표지 파일이 있는 것만
  return [...text.matchAll(new RegExp(c.each, 'gm'))]
    .map(m => m.groups)
    .filter(g => has(join(c.dir, g.id + '.jpg')))
    .map(g => ({
      id: g.id,
      url: g.url,
      note: (m => (m < 60 ? `${m}:${two(+g.s)}` : `${Math.floor(m / 60)}:${two(m % 60)}:${two(+g.s)}`))(+(g.m ?? 0)),
    }));
}
const unix = v => (typeof v === 'number' ? Math.floor(v > 1e11 ? v / 1000 : v) : sec(Date.parse(v)));
export function rowPosts(f, text) {
  // 파일은 객체 하나, 배열, 한 줄에 하나 가운데 하나. list: 항목 안의 배열을 목록 줄로 편다(only: 그 값이 참인 것만)
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    v = text.split('\n').flatMap(l => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
  } // 끝만 읽어 잘린 첫 줄은 버린다
  return [v]
    .flat()
    .slice(-5)
    .flatMap(r => {
      const lines = (f.list ?? []).flatMap(([k, t]) => (r[k] ?? []).filter(x => !f.only || x[f.only]).map(x => '- ' + fill(t, x)));
      return f.list && !lines.length
        ? []
        : [
            {
              job: f.job,
              id: fill(f.id, r),
              at: unix(r[f.at ?? 'at']),
              title: fill(f.title, { ...r, n: lines.length }),
              text: [fill(f.text, r), ...lines].filter(Boolean).join('\n'),
              md: !!f.list,
            },
          ];
    });
}
export function posts(cfg, now = sec(Date.now()), jobs = []) {
  const out = jobs.filter(j => j.post).map(j => ({ job: j.key, ...j.post }));
  for (const f of cfg.feeds ?? []) {
    try {
      if (f.files) {
        const re = new RegExp(f.match),
          dir = readdirSync(f.files)
            .filter(x => re.test(x))
            .sort()
            .slice(-3);
        for (const x of dir) {
          const p = join(f.files, x),
            at = sec(statSync(p).mtimeMs); // daily: 날마다 다시 쓰는 파일은 하루에 글 하나(그날의 마지막 모습)
          if (now - at > 120)
            out.push({
              job: f.job,
              id: f.daily ? `${x}:${new Date(at * 1000).toLocaleDateString('sv')}` : x,
              at,
              text: readFileSync(p, 'utf8'),
              md: x.endsWith('.md'),
            }); // 쓰는 중인 파일은 다음 번에
        }
      } else if (f.rows) out.push(...rowPosts(f, readTail(f.rows)));
      else if (f.unit) {
        const R = new RegExp(f.match);
        for (const l of journal(f.user ? ['--user'] : [], f.unit, ['-g', f.match, '-n', '5'])) {
          const m = R.exec(l.text);
          if (m) out.push({ job: f.job, id: l.id, at: l.at, text: m[1].replace(/ \| /g, '\n') });
        }
      } else
        for (const r of f.hourly ? hourly(cfg, 'feed-' + f.job, now, () => query(f.sqlite, f.query)) : query(f.sqlite, f.query))
          out.push({ job: f.job, id: String(r.id), at: sec(Date.parse(r.at)), text: r.text });
    } catch (e) {
      console.error(`feed ${f.job}: ${e.message}`);
    }
  }
  return out.map(p => {
    const f = (cfg.feeds ?? []).find(f => f.job === p.job);
    return f ? { ...p, line: p.line ?? oneLine(f.line, p), pics: f.pics ? covers(f.pics, p.text) : undefined } : p;
  });
}
