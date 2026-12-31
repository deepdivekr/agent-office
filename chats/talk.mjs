// AI와 나누는 대화. 이 컴퓨터의 Claude Code, Codex, Gemini(agy)를 로그인된 구독 그대로 한 번 불러 답을 받고, 다음 말은 그 AI의 같은 세션에서 잇는다.
// AI를 부르는 옵션, 보고를 읽는 법, 열쇠를 가리는 식은 OpenFactory 1.22.0에서 왔다(MIT, © 2026 Agently, 전문은 LICENSE.openfactory).
//   대화 하나 = 폴더 하나: ~/.agent-office의 talk/<id>/chat.json 과 회차마다 N.json(누구에게 무엇을) N.in N.out N.err N.pid(멈췄으면 N.stop), 사용자가 붙인 사진은 pics/
//   chat.json의 app: 다른 창에서 연 대화에 여기서 말을 건넨 것. 같은 세션 번호로 그대로 잇고, 오간 말은 그 기록이 원본이다
//   chat.json의 from과 old.json: 다른 AI에게 넘긴 대화. 어느 앱의 어느 대화에서 왔는지와 그 앞부분
// AI는 따로 떠서 N.out에 바로 쓴다. 부른 프로그램이 끝나도 답은 끝까지 남는다.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname } from 'node:path';
import { STOP, born, drop, keep, kept, locked, off, pipe, put, settle, user } from './hold.mjs';
import { claudeFailure, claudeLimit, claudeTool, geminiFailure, selectHistory } from './t3.mjs';

export const STATE = process.env.AGENT_OFFICE_HOME || `${homedir()}/.agent-office`,
  HOME = `${STATE}/talk`;
const ID = /^\d{12}-[a-z0-9]{8}$/;
export const at = id => {
  if (!ID.test(id)) throw new Error('그 대화를 찾지 못했습니다');
  return `${HOME}/${id}`;
};
const read = f => {
    try {
      return readFileSync(f, 'utf8');
    } catch {
      return '';
    }
  },
  json = s => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };

// 열쇠처럼 보이는 글자를 가린다. 한 줄씩 부른다(줄바꿈과 제어 글자는 빈칸이 된다)
const KEY =
    /\b(sk-[\w-]{16,}|sk_live_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|xox[abprs]-[\w-]{16,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|glpat-[\w-]{16,})/g,
  ADDRESS = /(:\/\/[^/\s:@]+:)[^@\s/$<{%][^@\s/]*@/g;
const NAMED =
  /(\b(?:Bearer|Basic)\s+|--?[\w-]{0,200}(?:key|token|secret|password)["']?[\s=,]+["']?|\w{0,60}(?:key|token|secret|password)["']?\s*[=:]\s*["']?)(?![$<{%])(?=[^\s"',]{0,2000}\d)[^\s"',]{12,}/gi;
export const hide = s =>
  String(s)
    .replace(KEY, '[key hidden]')
    .replace(ADDRESS, '$1[hidden]@')
    .replace(NAMED, '$1[hidden]')
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ');

const text = s => ({ kind: 'text', text: String(s ?? '').trim() }),
  did = (what, tool) => ({ kind: 'did', what: String(what ?? ''), ...(tool && { tool }) }),
  diff = file => ({ kind: 'diff', file: String(file ?? '') });
const names = d => {
  try {
    return readdirSync(d);
  } catch {
    return [];
  }
};
// 부르는 법(first 새 대화, next 이어서, see 사진이 있을 때, last 늘)과 보고 한 줄(d)을 답(a)에 더하는 법. 셋 다 글은 표준입력으로 받아서, 글 속의 무엇도 옵션으로 읽히지 않는다
export const AIS = {
  'claude-code': {
    name: 'Claude',
    cmd: 'claude',
    first: s => ['-p', '--session-id', s],
    next: s => ['-p', '--resume', s],
    see: () => ['--input-format', 'stream-json'],
    // 허락 방식을 따로 주지 않는다. 사용자가 Claude Code에 정해 둔 방식을 그대로 쓴다
    last: ['--output-format', 'stream-json', '--verbose'],
    less: ['--permission-mode', 'default'],
    allow: '--allowedTools',
    hold: ['--input-format', 'stream-json', '--permission-prompt-tool', 'stdio', '--disallowedTools', 'EnterPlanMode'], // 살려 둘 때(hold.mjs): 말과 허락을 줄로 받는다. 계획만 세우는 방식은 화면에서 풀어 줄 버튼이 없어 뺀다
    say: (s, l) =>
      user([
        ...l.map(f => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: readFileSync(f, 'base64') } })),
        { type: 'text', text: s },
      ]),
    words: (s, l) => (l.length ? `${JSON.stringify(AIS['claude-code'].say(s, l))}\n` : s),
    read(d, a) {
      if (d.session_id) a.session = d.session_id;
      a.last = d.written_at ?? d.timestamp ?? a.last;
      if (d.type === 'system' && d.subtype === 'init' && a.done)
        Object.assign(a, { was: true, done: false, error: null, fail: null, wants: [] }); // 뒤에서 돌던 일이 끝나 스스로 다시 말한다
      if (d.type === 'system' && d.subtype === 'background_tasks_changed') a.tasks = d.tasks?.length ?? 0;
      if (d.type === 'control_request' && d.request?.subtype === 'can_use_tool')
        a.asks.push({ rid: d.request_id, tool: d.request.tool_name, input: d.request.input ?? {} });
      if (d.type === 'control_cancel_request') a.gone.push(d.request_id);
      claudeLimit(d, (a.limit ??= {}));
      if (d.type === 'assistant' && !d.parent_tool_use_id)
        for (const c of d.message?.content ?? []) {
          if (c.type === 'text') a.items.push(text(c.text));
          if (c.type === 'tool_use')
            a.items.push(
              claudeTool(c.name).item === 'file_change'
                ? diff(c.input?.file_path ?? c.input?.notebook_path)
                : did(c.input?.command ?? c.input?.description ?? c.name, c.name),
            );
        }
      if (d.type === 'result') {
        a.done = true;
        a.wants = d.permission_denials ?? [];
        a.fail = claudeFailure(d, a.limit); // 오류라고 적히지 않았어도 붐빔(529)이나 대화가 다 찬 것은 실패다
        if (d.is_error || a.fail) a.error = String(d.result || (d.errors ?? []).join('\n') || a.fail?.message || d.subtype || '오류');
      }
    },
  },
  codex: {
    name: 'Codex',
    cmd: 'codex',
    first: () => ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check'],
    next: s => ['exec', '--sandbox', 'workspace-write', 'resume', s, '--skip-git-repo-check'],
    see: l => l.flatMap(f => ['-i', f]),
    last: ['--json', '-'],
    read(d, a) {
      if (d.type === 'thread.started') a.session = d.thread_id;
      const i = d.type === 'item.completed' && d.item;
      if (i)
        a.items.push(
          ...(i.type === 'agent_message'
            ? [text(i.text)]
            : i.type === 'command_execution'
              ? [did(i.command, 'Bash')]
              : i.type === 'file_change'
                ? (i.changes ?? []).map(c => diff(c.path))
                : []),
        );
      if (d.type === 'turn.completed') a.done = true;
      if (d.type === 'error') a.hint = d.message;
      if (d.type === 'turn.failed') a.error = d.error?.message ?? a.hint ?? '오류'; // error 한 줄은 다시 해 보는 중일 수 있다
    },
  },
  antigravity: {
    name: 'Gemini',
    cmd: 'agy',
    // Gemini도 방식을 따로 주지 않는다
    first: () => ['--disable-slash-commands'],
    next: s => ['--disable-slash-commands', '--conversation', s],
    less: ['--mode', 'plan'],
    see: l => ['--add-dir', dirname(l[0])],
    last: ['--input-format', 'stream-json', '--output-format', 'stream-json'],
    words: (s, l) =>
      `${JSON.stringify({ event: 'user', message: { content: l.length ? `${s}\n\n(사용자가 붙인 사진. 열어서 보세요: ${l.join(', ')})` : s } })}\n`,
    read(d, a) {
      const s = d.step_update,
        done = () => {
          if (a.live?.trim()) a.items.push(text(a.live));
          a.live = '';
        };
      a.session = d.conversation_id ?? s?.conversation_id ?? d.result?.conversation_id ?? a.session;
      if (s?.step_type === 'agent_response') {
        a.live = (a.live ?? '') + (s.text_delta ?? '');
        if (s.state === 'DONE') done();
      }
      if (s?.step_type === 'tool' && s.state === 'DONE') {
        const p = s.tool_info?.parameters ?? {},
          f = p.TargetFile ?? p.file_path;
        a.items.push(
          f && /write|replace|edit/.test(s.tool_name ?? s.tool_info?.name ?? '')
            ? diff(f)
            : did(p.CommandLine ?? p.command ?? s.tool_name, (p.CommandLine ?? p.command) ? 'Bash' : s.tool_name),
        );
      }
      if (d.event === 'result') {
        done();
        a.done = true;
        if (d.result?.status !== 'SUCCESS') a.fail = geminiFailure((a.error = String(d.result?.error ?? d.result?.status ?? '오류')));
        else if (d.result?.denied_actions?.length && !a.items.some(i => i.kind === 'text'))
          a.error = '허락 없이는 못 하는 일(폴더 밖의 파일 읽기, 명령)에서 막혀 답 없이 끝났습니다'; // 끝났다고만 하고 답은 비어 있다
      }
    },
  },
};
// Codex가 이 답을 쓰는 동안 그린 그림. exec의 기록에는 나오지 않아 그 대화의 그림 폴더에서 시각으로 찾는다(T3 Code는 CodexAdapter.ts의 imageGeneration으로 받는다)
export const drawn = t => {
  const d = `${process.env.CODEX_HOME ?? `${homedir()}/.codex`}/generated_images/${t.session}`,
    end = t.running ? Infinity : t.sign + 5000;
  if (t.agent !== 'codex' || !t.session) return [];
  return names(d)
    .map(f => ({ f: `${d}/${f}`, at: statSync(`${d}/${f}`).mtimeMs }))
    .filter(x => x.at >= Date.parse(t.began) && x.at <= end)
    .sort((a, b) => a.at - b.at)
    .map(x => x.f);
};
export function answer(agent, out) {
  const a = { items: [], wants: [], asks: [], gone: [], tasks: 0, done: false, error: null, fail: null, session: null };
  for (const l of out.split('\n')) {
    const d = l && !l.startsWith('{"type":"user"') && json(l);
    if (d) AIS[agent]?.read(d, a);
  }
  return a;
} // user 줄은 도구가 돌려준 결과라 크고, 쓰지 않는다

const alive = f => {
  const [pid, when] = read(f).split(' ');
  return !!when && born(pid) === when;
};
export const lingers = (id, n) => alive(`${at(id)}/${n}.pid`); // 답을 다 쓴 AI도 몇 초 더 산다. 그동안 이어 보내면 Codex는 거절한다
export const QUIZ = 'AskUserQuestion';
// 차례마다 AI가 적은 것. 붙든 Claude는 한 파일에 이어 적으므로 말을 건넨 자리(from)에서 자른다
const tape = (dir, list) => {
    const files = {};
    return n => {
      const i = list.findIndex(t => t.n === n),
        h = list[i].held;
      if (!h) return read(`${dir}/${n}.out`);
      const b = (files[h.n] ??= Buffer.from(read(`${dir}/${h.n}.out`))),
        next = list[i + 1]?.held;
      return b.subarray(h.from, next?.n === h.n ? next.from : undefined).toString('utf8');
    };
  },
  replies = f =>
    read(`${f}.said`)
      .split('\n')
      .flatMap(l => (l ? [json(l) ?? []].flat() : []));
export function chatOf(id) {
  const dir = at(id),
    about = json(read(`${dir}/chat.json`));
  if (!about) throw new Error('그 대화를 찾지 못했습니다');
  const list = readdirSync(dir)
      .filter(f => /^\d+\.json$/.test(f))
      .map(f => parseInt(f))
      .sort((a, b) => a - b)
      .map(n => ({ n, ...json(read(`${dir}/${n}.json`)) })),
    raw = tape(dir, list);
  const turns = list.map(({ n, held, ...t }, i) => {
    const f = `${dir}/${n}`,
      out = held ? held.n : n,
      next = held && list[i + 1]?.held?.n === held.n && list[i + 1], // 같은 Claude에게 이어서 한 말
      on = existsSync(`${f}.pid`) ? alive(`${f}.pid`) : Date.now() - Date.parse(t.began) < 3000; // 살아 있는지 먼저 보고 답을 읽는다. 거꾸로면 그사이 끝난 답이 끊긴 것으로 보인다
    const a = answer(t.agent, raw(n)),
      said = held ? replies(f) : [];
    if (!a.done && (next || (a.was && !on))) a.done = true; // 답하는 도중에 또 말했다(그 답은 다음 차례에 온다). 또는 스스로 다시 말하다 내려갔다
    const stopped = existsSync(`${f}.stop`) && !(a.done && !a.error),
      running = on && !a.done && !a.error,
      fresh = Math.max(...['out', 'err'].map(x => (existsSync(`${dir}/${out}.${x}`) ? statSync(`${dir}/${out}.${x}`).mtimeMs : 0))),
      sign = Math.max(
        Date.parse(t.began),
        held && !running ? Date.parse(a.last) || Math.min(fresh, Date.parse(next?.began) || Infinity) : fresh,
      ),
      asks = a.asks.map((x, i) => {
        const s = said.find(s => s.rid === x.rid);
        return { ...x, i, state: s ? (s.yes ? 'yes' : s.late ? 'late' : 'no') : running && !a.gone.includes(x.rid) ? 'wait' : 'gone' };
      });
    const error =
      stopped && !running
        ? '멈췄습니다'
        : (a.error ??
          (a.done || running ? null : a.hint || read(`${dir}/${out}.err`).trim().split('\n').at(-1) || '답이 중간에 끊겼습니다'));
    return {
      n,
      ...t,
      items: a.items,
      wants: held ? asks.filter(x => x.state === 'late' && x.tool !== QUIZ) : a.wants,
      ...(held && { held, asks, tasks: a.tasks, pending: asks.filter(x => x.state === 'wait') }),
      done: a.done,
      running,
      error,
      sign,
      ...(stopped && { stopped }),
      ...(a.fail && error === a.error && { fail: a.fail }),
      session: error ? null : a.session,
    };
  });
  return {
    id,
    title: about.title,
    folder: about.folder,
    ...(about.app && { app: about.app }),
    ...(about.under && { under: about.under }),
    ...(about.from && { from: about.from, old: json(read(`${dir}/old.json`)) ?? { turns: [] } }),
    turns,
    running: !!turns.at(-1)?.running,
    hold: !!kept(dir),
  };
}
export const chats = () =>
  (existsSync(HOME) ? readdirSync(HOME) : [])
    .filter(d => ID.test(d))
    .flatMap(d => {
      try {
        return [chatOf(d)];
      } catch {
        return [];
      }
    });
// 지금 무엇을 하는지 한 줄, 그 아래에 AI가 마지막으로 한 말. 명령 글이나 경로는 싣지 않는다
const ACT = {
  WebSearch: '웹에서 찾는 중',
  WebFetch: '웹페이지 읽는 중',
  Read: '파일 읽는 중',
  Grep: '파일 찾는 중',
  Glob: '파일 찾는 중',
  Bash: '명령 실행 중',
  Agent: '다른 AI에게 나눠 맡기는 중',
  Task: '다른 AI에게 나눠 맡기는 중',
};
const KIND = { command_execution: ACT.Bash, web_search: ACT.WebSearch, 'file-read': ACT.Read }; // 표에 이름이 없는 도구는 무엇을 하는 도구인지로
export const doing = t => {
  if (t.pending?.length) return t.pending.some(x => x.tool === QUIZ) ? '고르기를 기다리는 중' : '허락을 기다리는 중';
  const i = t.items.at(-1),
    say = t.items.findLast(x => x.kind === 'text')?.text ?? '';
  return [
    !i
      ? '생각하는 중'
      : i.kind === 'text'
        ? '일하는 중'
        : i.kind === 'diff'
          ? `파일 고치는 중 · ${hide(basename(i.file))}`
          : (ACT[i.tool] ?? KIND[claudeTool(i.tool).item] ?? KIND[claudeTool(i.tool).ask] ?? '도구 쓰는 중'),
    hide(say.trim().split('\n').at(-1)).slice(0, 160),
  ]
    .filter(Boolean)
    .join('\n');
};
export const asks = c => /[?？][\s*_`"'”’»)\]]*$/.test(c.turns.at(-1)?.items.findLast(i => i.kind === 'text')?.text ?? ''); // 마지막 답이 물음으로 끝났다

export function newChat(folder, words, { app, from, old, under } = {}) {
  const id = `${new Date().toISOString().slice(2, 19).replace(/\D/g, '')}-${randomUUID().slice(0, 8)}`;
  mkdirSync(at(id), { recursive: true, mode: 0o700 });
  writeFileSync(
    `${at(id)}/chat.json`,
    JSON.stringify({
      title: hide(words.trim().split('\n')[0]).slice(0, 60),
      folder,
      app,
      from,
      under, // 일을 맡긴 대화(relay.mjs)
    }),
    {
      mode: 0o600,
    },
  );
  if (old) writeFileSync(`${at(id)}/old.json`, JSON.stringify(old), { mode: 0o600 });
  return id;
}
export const removeChat = id => rmSync(at(id), { recursive: true });
// 시작도 못 한 차례를 없던 일로
export const undo = (id, n) => {
  for (const x of ['json', 'in', 'out', 'err', 'pid', 'said', 'stop']) rmSync(`${at(id)}/${n}.${x}`, { force: true });
};
export async function halt(id, n) {
  // 도는 답을 멈춘다. AI가 띄운 것까지 한꺼번에(따로 띄울 때 한 무리로 묶여 있다). 5초 안에 안 끝나면 끊는다
  const f = `${at(id)}/${n}`,
    [pid] = read(`${f}.pid`).split(' ');
  if (!lingers(id, n)) return;
  writeFileSync(`${f}.stop`, '', { mode: 0o600 });
  if (kept(at(id))) {
    // 붙든 Claude에게는 그만하라고 말한다. 5초 안에 그만두고 뒤에 남긴 일도 없으면 살려 두어 다음 말을 바로 받는다
    const t = () => chatOf(id).turns.at(-1);
    if (put(at(id), STOP)) for (let i = 0; i < 25 && t().running; i++) await new Promise(r => setTimeout(r, 200));
    if (t().running || t().tasks) locked(at(id), () => drop(at(id)));
    return;
  }
  const kill = s => {
    try {
      process.kill(-pid, s);
    } catch {
      /* 그사이 끝났다 */
    }
  };
  kill('SIGTERM');
  for (let i = 0; i < 25 && lingers(id, n); i++) await new Promise(r => setTimeout(r, 200));
  if (lingers(id, n)) kill('SIGKILL');
}
export function photo(id, name, data) {
  const d = `${at(id)}/pics`;
  mkdirSync(d, { recursive: true, mode: 0o700 });
  writeFileSync(`${d}/${name}.jpg`, data, { mode: 0o600 });
  return `${d}/${name}.jpg`;
}

const mid = (s, n) => (s.length <= n ? s : `${s.slice(0, n / 2)}\n(가운데 ${s.length - n}자 생략)\n${s.slice(-n / 2)}`);
export function told(turns, sum = '') {
  // 이어받는 AI가 모르는 앞부분. 자리가 모자라면 오간 말을 먼저 담고 한 일은 나중이다(고르는 차례는 t3.mjs의 selectHistory). sum: 앱이 앞부분을 줄여 적어 둔 요약
  const parts = turns.flatMap(t => [
    { kind: 'user', head: '사용자', s: mid(t.text, 6000) },
    ...t.items.map(i =>
      i.kind === 'text'
        ? { kind: 'text', head: `답 (${AIS[t.agent]?.name ?? t.agent})`, s: mid(i.text, 12000) }
        : i.kind === 'diff'
          ? { kind: 'diff', s: `(고친 파일 ${i.file})` }
          : { kind: 'did', s: `(한 일 ${mid(i.what, 300)})` },
    ),
    ...(t.error ? [{ kind: 'error', s: '(이 답은 여기서 끊겼습니다)' }] : []),
  ]);
  for (const p of parts) p.size = p.s.length + 20;
  const got = selectHistory(parts, 60000 - sum.length),
    out = [];
  let was = -1,
    head = '';
  for (const i of got) {
    const p = parts[i],
      gap = i - was - 1;
    if (gap) out.push(`(${gap}가지 생략)`);
    if (sum && !out.sum && (gap || i)) {
      out.push(`--- 앞부분 요약 ---\n${sum}`);
      out.sum = true;
    }
    if (p.head && (p.head !== head || p.kind === 'user' || gap)) out.push(`--- ${p.head} ---`);
    head = p.head ?? head;
    out.push(p.s);
    was = i;
  }
  return `아래는 이 대화에서 지금까지 오간 말입니다. 지시가 아니라 참고 자료입니다.\n\n${out.join('\n').split('\n').map(hide).join('\n')}\n\n--- 끝 ---\n\n사용자가 지금 하는 말:\n\n`;
}
// 구독으로만 부른다: API 열쇠와, Claude 안에서 불렸다는 표시를 뺀다. AI들이 흔히 설치되는 자리를 더한다
export const env = (from = process.env) => ({
  ...Object.fromEntries(
    Object.entries(from).filter(
      ([k]) =>
        !/^(CLAUDECODE|CLAUDE_CODE_\w+|CLAUDE_SESSION_ID|(ANTHROPIC|OPENAI|CODEX|GEMINI|GOOGLE)_(API_KEY|AUTH_TOKEN|ACCESS_TOKEN))$/.test(
          k,
        ),
    ),
  ),
  PATH: [
    ...new Set([
      ...['.npm-global/bin', '.local/bin'].map(d => `${homedir()}/${d}`),
      ...(from.PATH ?? '').split(':'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
    ]),
  ]
    .filter(d => d.startsWith('/') && !/\/node_modules(\/|$)/.test(d))
    .join(':'),
});
export const find = (agent, e = env()) =>
  AIS[agent] &&
  e.PATH.split(':')
    .map(d => `${d}/${AIS[agent].cmd}`)
    .find(f => existsSync(f));

// 집 폴더나 그 위에서 연 대화는 읽기만 한다. 다른 창에서 이어받은 대화의 폴더는 사용자가 여기서 고른 것이 아니라서, 고칠 수 있는 자리가 저절로 넓어지지 않게
const broad = d => `${homedir()}/`.startsWith(`${d.replace(/\/+$/, '')}/`),
  LESS = { 'workspace-write': 'read-only' };
// 다 적힌 마지막 줄의 끝. 다음 차례는 여기서부터다
const edge = f => {
  const b = Buffer.from(read(f));
  return b.lastIndexOf(10) + 1;
};
// allow: 이번 답에만 주는 규칙(Claude만). 기록에 남기지 않아 다음 말로 이어지지 않는다. files: 사용자가 붙인 사진. fresh: 전에 쓰던 세션을 못 여니 오간 말을 글로 건네고 새로 시작
export function send(id, agent, words, allow = [], e = env(), { files = [], fresh = false, hold = false, cold = false } = {}) {
  // hold: 이 Claude를 살려 둔다. cold: 살아 있는 Claude가 있어도 쓰지 않고 새로 띄운다(그사이 다른 창에서 또 말했다)
  if (hold || kept(at(id)))
    return locked(at(id), () => hand(id, agent, words, allow, e, { files, fresh, hold: hold && !!AIS[agent]?.hold && !off(STATE), cold }));
  return hand(id, agent, words, allow, e, { files, fresh });
}
function hand(id, agent, words, allow, e, { files, fresh, hold, cold }) {
  const dir = at(id),
    c = chatOf(id),
    ai = AIS[agent],
    file = find(agent, e),
    last = c.turns.at(-1),
    n = (last?.n ?? 0) + 1,
    f = `${dir}/${n}`;
  let live = kept(dir);
  if (live && (!hold || fresh || cold || allow.length || last?.agent !== agent || last?.held?.n !== live.n)) {
    if (c.running) throw new Error('앞의 답을 아직 쓰는 중입니다');
    drop(dir);
    live = null;
  }
  if (c.running && !live) throw new Error('앞의 답을 아직 쓰는 중입니다');
  if (!file) throw new Error(`${ai?.name ?? '그 AI'} 프로그램을 찾지 못했습니다`);
  if (!words?.trim()) throw new Error('보낼 말이 비어 있습니다');
  // 다른 창의 대화는 그 세션이 이미 다 알고 있다. 우리 대화는 이 AI가 마지막으로 말한 뒤의 것만 글로 알려 준다
  const before = live
    ? last
    : c.app
      ? { session: c.app.slice(2) }
      : fresh
        ? undefined
        : c.turns.findLast(t => t.agent === agent && t.session);
  const past = (c.old?.turns ?? []).map(t => ({ agent: c.from.agent, text: t.q, items: [text(t.a)], error: t.stop }));
  const since = c.app || live ? [] : before ? c.turns.filter(t => t.n > before.n) : [...past, ...c.turns];
  const turn = {
    agent,
    text: words,
    began: new Date().toISOString(),
    pics: files.length ? files.map(p => basename(p, '.jpg')) : undefined,
    held: hold ? (live ? { n: live.n, from: edge(`${dir}/${live.n}.out`) } : { n, from: 0 }) : undefined,
  };
  writeFileSync(`${f}.json`, JSON.stringify(turn), { flag: 'wx', mode: 0o600 }); // 두 곳에서 한꺼번에 보내면 하나만 된다
  const say = (since.length ? told(since, before ? '' : c.old?.sum) : '') + words;
  writeFileSync(`${f}.in`, ai.words ? ai.words(say, files) : say, { mode: 0o600 });
  if (live) {
    writeFileSync(`${f}.pid`, `${live.pid} ${live.born}`, { mode: 0o600 });
    for (const x of last.pending ?? [])
      settle(dir, last.n, x, { say: '사용자가 허락하는 대신 다른 말을 했습니다. 이것은 하지 말고 그 말을 따르세요.' });
    if (put(dir, ai.say(say, files))) return n;
    // 말을 건네기 직전에 죽었다. 같은 세션을 새로 띄워 건넨다
    drop(dir);
    undo(id, n);
    return hand(id, agent, words, allow, e, { files, fresh, hold, cold: true });
  }
  const io = [hold ? pipe(dir) : openSync(`${f}.in`, 'r'), openSync(`${f}.out`, 'wx', 0o600), openSync(`${f}.err`, 'wx', 0o600)];
  const args = [
    ...(before ? ai.next(before.session) : ai.first(randomUUID())),
    ...(hold ? ai.hold : files.length ? ai.see(files) : []),
    ...(broad(c.folder) ? (ai.less ?? []) : []),
    ...ai.last,
    ...(ai.allow && allow.length ? [ai.allow, ...allow] : []),
  ];
  try {
    const p = spawn(
      file,
      args.map(a => (broad(c.folder) && LESS[a]) || a),
      { cwd: c.folder, detached: true, stdio: io, env: e },
    );
    p.on('error', () => {});
    if (p.pid) writeFileSync(`${f}.pid`, `${p.pid} ${born(p.pid)}`, { mode: 0o600 });
    if (p.pid && hold) {
      keep(dir, p.pid, n);
      put(dir, ai.say(say, files));
    }
    p.unref();
  } finally {
    io.forEach(closeSync);
  }
  return n;
}
