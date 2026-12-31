// AI와 나눈 대화(talk.mjs)와 다른 창에서 나눈 대화(apps.mjs)를 화면의 "채팅" 목록 하나로 바꾼다. 읽기만 한다. 보내는 것은 reply.mjs.
//   node rooms.mjs < 설정      desk.mjs가 부른다. 표준입력은 { folders, groups }, 표준출력은 작업 하나의 JSON
// 화면에 실은 그림·영상·페이지가 어느 파일인지는 ~/.agent-office/media.json에, 폴더 이름이 어느 폴더인지는 folders.json에만 적는다. 화면에는 번호와 이름만 간다.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIDE, LETTER, WHERE, apps, here, parted, room, shots, turn } from './apps.mjs';
import { store } from './hold.mjs';
import { folders, plan, sorter } from './kinds.mjs';
import { quota } from './quota.mjs';
import { away, plain } from './relay.mjs';
import { HOME, QUIZ, STATE, asks, chats, doing, drawn, hide } from './talk.mjs';

export const FRESH = `${STATE}/ask`; // 폴더를 고르지 않은 대화가 일할 빈 폴더
export const WHO = { 'claude-code': 'Claude', codex: 'Codex', antigravity: 'Gemini', 'grok-build': 'Grok', opencode: 'OpenCode' };
export const DAY = 86400,
  RAN =
    '허락합니다. 아래 명령을 이 대화의 작업 폴더에서 적힌 그대로 한 번 실행했고, 다시 실행할 필요는 없습니다. 파일도 같은 폴더의 것입니다.',
  YES = '이번 한 번만 허락합니다.',
  NO = '허락하지 않습니다. 이것은 하지 마세요:',
  ELSE = '\n\n하지 않고 할 수 있는 다른 방법이 있으면 알려 주세요.';
const sec = t => Math.floor((typeof t === 'number' ? t : Date.parse(t)) / 1000),
  one = s => s.replace(/\s+/g, ' ').trim();
export const json = f => {
    try {
      return JSON.parse(readFileSync(`${STATE}/${f}`, 'utf8'));
    } catch {
      return {};
    }
  },
  memo = () => json('made.json'); // made: 화면이 붙인 새 대화의 표 → 진짜 대화 id
export const said = t =>
  t.items
    .filter(i => i.kind === 'text')
    .map(i => i.text)
    .at(-1)
    ?.trim() ?? '';
export const ended = t => Math.max(sec(t.began), t.sign ? sec(t.sign) : 0);
export const label = (c, t = c.turns.at(-1), hide = s => s) => `${WHO[t.agent] ?? t.agent} · ${one(hide(c.title)).slice(0, 60)}`;
export const spoke = c => c.turns.findLast(t => !t.error) ?? c.turns.at(-1); // 마지막에 답한 AI. 로그인이 안 된 AI가 한 번 실패했다고 다음 말까지 그리로 가지 않게
export const trouble = t =>
  !t.error
    ? ''
    : t.stopped
      ? '멈췄습니다'
      : /active writer/i.test(t.error)
        ? '지금 다른 Codex 창에 열려 있는 대화라 여기서는 보내지 못했습니다. 그 창에서 이어 말하거나, 넘기기로 새 대화에서 이어 주세요'
        : t.fail && !t.fail.quoted
          ? t.fail.message
          : /(sign|logg?)(ed)?[ -]?in\b/i.test(t.error)
            ? `${WHO[t.agent] ?? t.agent}에 로그인되어 있지 않습니다. 이 컴퓨터의 터미널에서 로그인한 뒤 다시 보내 주세요`
            : `${WHO[t.agent] ?? t.agent}의 답을 받지 못했습니다: ${t.error}`;

// 허락이 없어 못 한 일(지금은 Claude만 알려 준다). ok가 참인 것만 화면에서 허락할 수 있다: 명령은 화면에 보이는 그대로가 전부일 때만
const ODD = /(?![\n\t ])[\p{Cc}\p{Cf}\p{Z}\p{DI}]/u; // 보이지 않거나 글의 차례를 뒤집는 글자, 빈칸처럼 보이는 다른 글자
export function need({ tool_name: tool, tool_input: i = {} }, hide) {
  if (tool === 'Bash') {
    const cmd = String(i.command ?? '').trim();
    return cmd && cmd.length <= 1500 && !ODD.test(cmd) && hide(cmd) === cmd
      ? { what: cmd, cmd, ok: true }
      : { what: hide(cmd).slice(0, 1500), ok: false };
  }
  if (tool === 'WebSearch') return { what: `웹에서 찾기: ${hide(String(i.query ?? ''))}`, rule: 'WebSearch', ok: true };
  const host = tool === 'WebFetch' && URL.canParse(i.url) ? new URL(i.url).hostname : '';
  if (/^[a-z0-9.-]+$/.test(host)) return { what: `웹페이지 읽기: ${host}`, rule: `WebFetch(domain:${host})`, ok: true };
  return { what: hide(`${tool} ${i.file_path ?? ''}`).trim(), ok: false };
}
// 붙든 Claude가 물은 것(asks)은 기다리는 중이거나 우선 안 된다고 한 것이 남는다. i: 그 차례에서 몇 번째 물음인지. 뒤에 다른 것이 끝나도 바뀌지 않는다
export const blocked = (t, out, hide) =>
  t?.held
    ? [...(t.pending ?? []), ...(t.wants ?? [])]
        .filter(x => x.tool !== QUIZ)
        .sort((a, b) => a.i - b.i)
        .map(x => ({ ...need({ tool_name: x.tool, tool_input: x.input }, hide), i: x.i, rid: x.rid, wait: x.state === 'wait' }))
    : denied(out, hide).map((x, i) => ({ ...x, i }));
// 고를 거리가 있는 물음. 기다리는 동안만
export const quiz = (t, hide) => {
  const x = t?.pending?.find(x => x.tool === QUIZ),
    say = (s, n) => hide(String(s ?? '')).slice(0, n);
  return (
    x && {
      id: `${t.n}.${x.i}`,
      list: (x.input.questions ?? []).slice(0, 4).map(q => ({
        head: say(q.header, 40),
        q: say(q.question, 600),
        multi: !!q.multiSelect,
        opts: (q.options ?? []).slice(0, 6).map(o => ({ name: say(o.label, 120), say: say(o.description, 300) })),
      })),
    }
  );
};
export function denied(out, hide) {
  const line = out.split('\n').findLast(l => l.includes('"permission_denials"'));
  if (!line) return [];
  const all = (JSON.parse(line).permission_denials ?? []).map(x => need(x, hide));
  return all.filter((x, i) => all.findIndex(y => y.what === x.what) === i);
}
const asked = q => {
  q = q.split(WHERE)[0].split(AIDE)[0];
  for (const [head, word, tail] of [
    [RAN, '허락', '\n\n종료 '],
    [YES, '허락', ELSE],
    [NO, '거절', ELSE],
  ])
    if (q.startsWith(head)) return `${word}: ${q.slice(head.length).split(tail)[0].trim().replace(/^\$ /, '')}`;
  return q;
}; // 허락하고 돌린 결과 전체는 AI에게만 가고, 화면에는 무엇을 허락하고 거절했는지만 남는다
// 여기서 한 말(t)이 다른 창의 기록(turns) 어디에 있는지. 적힌 시각은 몇십 초씩 어긋날 수 있어 글로 찾고, 그 뒤에 온 것인지는 차례로 본다
const NOTE = /\n?\(그림 \d+장을 붙임\)$/,
  bare = q => one(asked(q).replace(NOTE, '')).slice(0, 60);
export const where = (turns, t) => turns.findLastIndex(y => y.at > sec(t.began) - 180 && bare(y.q) === bare(t.text));
export const later = (turns, t) => {
  const i = where(turns, t);
  return !t.running && (i < 0 ? turns.at(-1)?.at > ended(t) + 5 : i < turns.length - 1);
}; // 여기서 말한 뒤에 다른 창에서 또 말했다

// wants: 그 대화의 마지막 답이 물음으로 끝났는지. hide: 열쇠처럼 보이는 글자를 가린다. blocked: 그 대화의 마지막 답이 허락을 기다리는 일. sort: 일한 폴더 → 묶음. made: 새 대화의 표. others: 다른 창의 대화
export function row(
  chats,
  wants,
  hide,
  now,
  {
    blocked = () => [],
    sort = () => ({ kind: '', sub: '', dir: '' }),
    dirs = [],
    kinds = [],
    made = {},
    others = [],
    seen = new Map(),
  } = {},
) {
  const lines = (s, n) =>
      s
        .split('\n')
        .map(l => hide(l))
        .join('\n')
        .slice(0, n),
    live = chats
      .filter(c => c.turns.length && now - ended(c.turns.at(-1)) < 30 * DAY)
      .sort((a, b) => ended(b.turns.at(-1)) - ended(a.turns.at(-1)));
  const mood = c => {
    const t = c.turns.at(-1),
      r = c.app && others.find(r => r.id === c.app);
    if (c.app && (!r || later(r.turns, t))) return '';
    if (away(c.id).length) return 'run'; // 다른 AI에게 맡기고 답을 기다린다
    return t.pending?.length
      ? t.pending.some(x => x.tool === QUIZ)
        ? 'quiz'
        : 'want'
      : t.running
        ? 'run'
        : t.stopped
          ? ''
          : c.under && !t.wants?.length
            ? '' // 물음과 오류는 맡긴 대화로 돌아간다
            : t.error
              ? 'cut'
              : !t.alone && t.wants?.length
                ? 'want'
                : wants(c)
                  ? 'ask'
                  : '';
  };
  const fresh = t => now - ended(t) < 5 * DAY; // 그림은 닷새 안의 것만 싣는다
  const view = (c, t) => ({
    who: t.agent,
    at: sec(t.began),
    q: lines(asked(t.text), LETTER.test(t.text) ? 30000 : 4000),
    a: t.running && !t.pending?.length ? '' : lines(plain(said(t)), 8000),
    err: hide(trouble(t)),
    pics:
      t.running || !fresh(t)
        ? []
        : shots(said(t), c.folder, drawn(t)).map(p => {
            seen.set(p.id, { path: p.path, v: p.v, w: p.w, at: ended(t) });
            return { id: p.id, v: p.v, w: p.w, name: hide(p.name) };
          }),
    files: [...new Set(t.items.filter(i => i.kind === 'diff').map(i => hide(basename(i.file))))].slice(0, 8),
    on: t.running,
    doing: t.running ? doing(t) : '',
    took: t.running ? 0 : Math.max(0, ended(t) - sec(t.began)),
    cmds: t.items.filter(i => i.kind === 'did').length,
    steps: t.running || c.turns.at(-3)?.n > t.n ? undefined : steps(t),
    qp: (fresh(t) ? (t.pics ?? []) : []).map(id => {
      seen.set(id, { path: `${HOME}/${c.id}/pics/${id}.jpg`, v: 0, at: ended(t) });
      return { id, v: 0, name: '붙인 사진' };
    }),
  });
  // 그 답까지 한 일을 차례대로(T3 Code의 접힌 "Worked for"). 마지막 세 차례, 서른 가지까지. 명령은 넉 줄까지
  function steps(t) {
    const end = t.items.findLastIndex(i => i.kind === 'text');
    return t.items
      .filter((i, k) => k !== end && (i.kind !== 'text' || i.text))
      .slice(-30)
      .map(i =>
        i.kind === 'diff'
          ? ['고침', hide(basename(i.file))]
          : i.kind === 'text'
            ? ['', lines(i.text, 240)]
            : [/^(Bash|PowerShell)$/.test(i.tool) || !i.tool ? '명령' : '도구', lines(i.what, 400).split('\n').slice(0, 4).join('\n')],
      );
  }
  const waits = (c, state) =>
    state === 'want'
      ? blocked(c).map((w, i) => ({
          id: `${c.turns.at(-1).n}.${w.i ?? i}`,
          what: w.what,
          ok: w.ok,
          web: !!w.rule,
        }))
      : [];
  // 다른 창의 대화에 여기서 한 말을 겹친다. 오간 말은 그 기록이 원본이고, 여기서 보태는 것은 지금 하는 일·허락·오류·붙인 사진뿐이다
  const mirror = r => {
    const c = live.find(c => c.app === r.id),
      t = c?.turns.at(-1);
    r = { ...r, turns: r.turns.map(x => ({ ...x, q: asked(x.q) })) };
    if (!t || later(r.turns, t)) return r;
    const x = view(c, t),
      state = mood(c),
      i = where(r.turns, t),
      rec = r.turns[i];
    const y = { ...x, a: x.a || (x.on ? '' : (rec?.a ?? '')), pics: x.pics.length ? x.pics : (rec?.pics ?? []) };
    for (const p of c.turns.slice(0, -1)) {
      const y = p.pics && r.turns[where(r.turns, p)];
      if (y) Object.assign(y, { q: y.q.replace(NOTE, ''), qp: view(c, p).qp });
    } // 앞서 여기서 붙인 사진
    return {
      ...r,
      mine: true,
      at: x.on ? x.at : Math.max(r.at, ended(t)),
      state,
      ask: state === 'ask' ? r.ask : '',
      want: waits(c, state),
      reset: state === 'cut' ? sec(c.turns.at(-1).fail?.resetAt) || undefined : undefined,
      hear: (c.hold && c.turns.at(-1).agent === 'claude-code') || undefined,
      quiz: state === 'quiz' ? quiz(c.turns.at(-1), hide) : undefined,
      turns: rec ? r.turns.with(i, y) : [...r.turns, y].slice(-12),
    };
  };
  const rooms = [];
  let left = 250000;
  for (const c of live.filter(c => !c.app).slice(0, 20)) {
    // 최근 대화부터 담고, 넘치면 오래된 대화는 마지막 한 번만 싣는다
    const turns = [],
      state = mood(c),
      late = c.turns.at(-1);
    for (const t of c.turns.slice(-12).reverse()) {
      if (turns.length && left < 0) break;
      const x = view(c, t);
      left -= x.q.length + x.a.length;
      turns.unshift(x);
    }
    const old = (c.old?.turns ?? []).slice(-8).slice(0, Math.max(0, 12 - turns.length));
    rooms.push({
      id: c.id,
      under: c.under, // 다른 대화가 맡긴 대화. 목록에는 맡긴 쪽만 나온다
      key: Object.keys(made).find(k => made[k] === c.id),
      from: c.from?.app,
      title: one(hide(c.title)).slice(0, 80),
      ...sort(c.folder),
      who: spoke(c).agent,
      at: late.running ? sec(late.began) : ended(late),
      state,
      turns: [...old.map(t => turn({ ...t, q: asked(t.q) }, c.from.agent, c.folder, hide, now, seen)), ...turns],
      want: waits(c, state),
      reset: state === 'cut' ? sec(c.turns.at(-1).fail?.resetAt) || undefined : undefined,
      hear: (c.hold && c.turns.at(-1).agent === 'claude-code') || undefined,
      quiz: state === 'quiz' ? quiz(c.turns.at(-1), hide) : undefined,
    });
  }
  const day = live.filter(c => now - ended(c.turns.at(-1)) < DAY),
    busy = live.filter(c => c.turns.at(-1).running); // 하루 넘게 놓아둔 대화는 그만둔 것으로 본다
  const stuck = [
      ...day.filter(c => ['want', 'quiz', 'ask', 'cut'].includes(mood(c))),
      ...busy.filter(c => mood(c) === 'run' && now - ended(c.turns.at(-1)) > 1800),
    ].sort((a, b) => ended(a.turns.at(-1)) - ended(b.turns.at(-1)))[0],
    since = stuck && ended(stuck.turns.at(-1));
  const why =
    stuck &&
    {
      run: `조용함 · ${Math.round((now - since) / 60)}분째`,
      want: '허락을 기다림',
      quiz: '고르기를 기다림',
      ask: '답을 기다림',
      cut: '끊김',
    }[mood(stuck)];
  const past = live
    .flatMap(c => c.turns.map(t => ({ c, t, at: sec(t.began) })))
    .filter(x => now - x.at < 14 * DAY)
    .sort((a, b) => a.at - b.at);
  return {
    source: 'chats',
    key: 'chats',
    name: 'AI 대화',
    project: 'AI 대화',
    kind: 'schedule',
    cadence: '부를 때',
    enabled: true,
    can: [],
    does: 'Claude, Codex, Gemini와 나누는 대화입니다. 다른 창에서 나눈 것도 함께 나옵니다.',
    run: past.at(-1)?.at ?? null,
    next: null,
    running: busy.length > 0,
    ok: !stuck,
    last_ok: stuck ? since : now,
    grace: 1800,
    note: stuck ? `${why} · ${label(stuck, undefined, hide)}` : '',
    rooms: [...rooms, ...others.map(mirror)].map(r => ({
      ...r,
      turns: [
        ...r.turns.flatMap(parted),
        ...away(live.find(c => c.id === r.id || c.app === r.id)?.id).map(x => ({
          who: x.to,
          at: x.t ? sec(x.t.began) : now,
          q: `${WHO[x.to]}가 맡은 일`,
          note: true,
          a: '',
          err: '',
          files: [],
          pics: [],
          on: true,
          doing: x.t ? doing(x.t) : '',
        })),
      ],
    })),
    kinds,
    dirs: dirs.map(d => d.name),
    runs: past
      .filter(x => !x.t.running)
      .map(x => ({
        at: x.at,
        ok: x.t.error && !x.t.stopped ? 0 : 1,
        took: Math.max(0, ended(x.t) - x.at) || undefined,
        text: `${label(x.c, x.t, hide)}${x.t.stopped ? ' · 멈춤' : x.t.error ? ' · 끊김' : ''}`,
      })),
  };
}
export const report = (c, n) => {
  try {
    return readFileSync(`${HOME}/${c.id}/${n ?? c.turns.at(-1).n}.out`, 'utf8');
  } catch {
    return '';
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { folders: extra = [], groups = [] } = JSON.parse(readFileSync(0, 'utf8') || '{}'),
    now = sec(Date.now()),
    seen = new Map(),
    mine = chats(),
    all = apps(STATE, now),
    dirs = folders([...all.map(c => here(c.cwd ?? '')), ...mine.map(c => c.folder), ...extra]).slice(0, 60),
    sort = sorter(dirs, groups);
  const out = row(mine, asks, hide, now, {
    blocked: c => blocked(c.turns.at(-1), report(c), hide),
    sort,
    dirs,
    kinds: plan(groups),
    made: memo().made,
    others: all.map((c, i) => room(c, hide, now, sort, seen, i < 24 ? undefined : 2)), // 오래된 것은 마지막 두 차례만
    seen,
  });
  store(`${STATE}/media.json`, Object.fromEntries(seen));
  store(`${STATE}/folders.json`, Object.fromEntries(dirs.map(d => [d.name, d.dir])));
  console.log(JSON.stringify({ ...out, quota: quota() }));
}
