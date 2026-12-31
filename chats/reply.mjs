// 화면의 "채팅"에서 보낸 말과 허락을 AI에게 넘기고 답을 기다린다.
// 표준입력: desk.mjs가 준 JSON { text, chat, who, dir, press }. 화면이 고른 이름일 뿐이라 여기서 진짜 대화·폴더·명령을 다시 찾는다.
//   chat   대화 id. 새 대화는 화면이 붙인 표(n숫자), 다른 창의 대화는 그 번호(c-… x-…)이고 같은 세션에서 그대로 잇는다      who  답할 AI      dir  새 대화가 일할 폴더의 이름
//   from   넘겨받을, 다른 창의 대화 번호. 이때 chat은 새 대화의 표다(who는 같은 AI여도 된다)      pics  붙인 사진 [{ id, data }]
//   marks  결과물에 표시한 곳 [{ id, x, y, t }]. 어느 파일인지는 media.json에서 찾는다
//   picks  AI가 고르라고 한 것에 사용자가 고른 것 ["빨강", …] (press는 pick:<회차>.<번호>)      over  앞의 말에 아직 답하는 중에 한 말이다
//   press  ok:<회차>.<번호> 허락 · no:<회차>.<번호> 거절 · stop 멈춤. 무엇을 실행하는지는 화면에서 받지 않고 이 컴퓨터의 기록에서 읽는다
// 답하는 동안 무엇을 하는지는 표준오류에 \x01로 시작하는 줄로 알리고(OFFICE_TELL), SIGTERM을 받으면 AI까지 멈춘다. 둘 다 desk.mjs가 쓴다
// AI가 명령을 묻지 않고 실행하게 하지 않는다. 허락은 누른 그것 하나, 그 한 번뿐이다.
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { WHERE, pick, place, whole } from './apps.mjs';
import { settle, store } from './hold.mjs';
import { ELSE, FRESH, NO, RAN, WHO, YES, blocked, json, later, label, memo, need, report, said, trouble } from './rooms.mjs';
import { away, invite, recall, relay, tend } from './relay.mjs';
import { QUIZ, STATE, at, chatOf, chats, doing, env, find, halt, hide, lingers, newChat, photo, removeChat, send, undo } from './talk.mjs';

export function judge(press, chat, blocked) {
  // 눌린 허락이 지금도 그 허락인지. 답이 하나라도 더 오갔으면 지난 것이다
  const [, yes, n, i] = /^(ok|no):(\d+)\.(\d+)$/.exec(press) ?? [],
    t = chat?.turns.at(-1),
    x = t && (!t.running || t.pending?.length) && t.n === +n ? blocked.find((x, k) => (x.i ?? k) === +i) : undefined;
  if (!x) return { bad: '이미 지난 허락 요청입니다' };
  if (x.wait) return yes === 'no' ? { rid: x.rid } : x.ok ? { rid: x.rid, ok: true } : { bad: '여기서 허락할 수 없는 일입니다' }; // 살아서 기다리는 Claude에게는 그 자리에서 답한다
  return yes === 'no'
    ? { text: `${NO} ${x.what}${ELSE}` }
    : !x.ok
      ? { bad: '여기서 허락할 수 없는 일입니다' }
      : x.cmd
        ? { cmd: x.cmd }
        : { text: `${YES} ${x.what}`, allow: [x.rule] };
}
// 고를 거리가 있는 물음에 답한다(T3 Code의 claudeSdkUserInputAnswers): 물음 글 → 고른 것
export function pickup(x, picks) {
  const list = x.input.questions ?? [],
    got = list.map((_, i) =>
      String(picks[i] ?? '')
        .trim()
        .slice(0, 2000),
    );
  return got.some(Boolean)
    ? { ...x.input, answers: Object.fromEntries(list.map((q, i) => [q.question, got[i] || '(고르지 않음)'])) }
    : null;
}
let kill = null; // 멈추라고 하면 부를 것: 지금 도는 답이나 명령을 끝낸다
export async function once(cmd, cwd, env, limit = 600) {
  // 허락한 명령을 그대로 한 번. 뒤에 남는 프로그램을 띄워도 기다리다 멈추지 않게 결과는 파일로 받는다
  const d = mkdtempSync(`${tmpdir()}/office-`),
    fd = openSync(`${d}/out`, 'w'),
    p = spawn('bash', ['-c', cmd], { cwd, env, stdio: ['ignore', fd, fd], detached: true }),
    end = s => {
      try {
        process.kill(-p.pid, s);
      } catch {
        /* 그사이 끝났다 */
      }
    };
  closeSync(fd);
  kill = () => end('SIGTERM');
  let late = false;
  const clock = setTimeout(() => {
    late = true;
    end('SIGTERM');
    setTimeout(end, 5000, 'SIGKILL').unref();
  }, limit * 1000);
  const code = await new Promise(ok => {
    p.on('error', () => ok(127));
    p.on('exit', c => ok(late ? 124 : (c ?? 143)));
  });
  clearTimeout(clock);
  kill = null;
  const out = readFileSync(`${d}/out`, 'utf8').trim();
  rmSync(d, { recursive: true });
  return `${RAN}\n\n$ ${cmd}\n\n종료 ${code}${code === 124 ? ` (${limit / 60}분이 넘어 멈춤)` : ''}\n${out.length > 8000 ? `(앞부분 생략)\n${out.slice(-8000)}` : out || '(출력 없음)'}\n\n이 결과를 보고 이어서 해 주세요.`;
}
const LOST = /no conversation found|missing source|lineage|no rollout|session .*not found|prompt is too long/i; // 전에 쓰던 세션을 열 수 없다는 말. 이때는 오간 말을 글로 건네고 새로 시작한다
// 결과물에 표시한 곳: 파일의 자리를 붙이고, AI가 보게 그림은 빨간 네모를 그린 사본을, 영상은 그 장면을 붙인다(room장까지, ffmpeg가 있을 때만. 없으면 자리를 글로만 알린다)
export function point(marks, map, dir, room = 6, e = env()) {
  const lines = [],
    files = [];
  marks.forEach((m, i) => {
    const f = map[m.id],
      out = `${dir}/${i}.jpg`;
    if (!f) return;
    const ok =
      !f.w &&
      (f.v ? m.t != null : m.x != null) &&
      files.length < room &&
      spawnSync(
        'ffmpeg',
        [
          ...['-v', 'error', '-y', ...(f.v ? ['-ss', String(m.t)] : []), '-i', f.path, '-frames:v', '1', '-vf'],
          `scale='min(1600,iw)':-2${f.v ? '' : `,drawbox=x=iw*${m.x}-iw/30:y=ih*${m.y}-iw/30:w=iw/15:h=iw/15:color=red:t=iw/200`}`,
          ...['-q:v', '4', out],
        ],
        { timeout: 60000, env: e },
      ).status === 0;
    if (ok) files.push(out);
    lines.push(
      `${String.fromCodePoint(0x2460 + i)} ${f.path}${ok ? ` (붙인 그림 ${files.length}: ${f.v ? '그 장면' : '빨간 네모 자리'})` : ''}`,
    );
  });
  return { tail: lines.length ? WHERE + lines.join('\n') : '', files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const until = Date.now() + 23 * 60000,
    wait = ms => new Promise(r => setTimeout(r, ms)),
    stop = why => {
      console.error(hide(why).replace(/\s+/g, ' '));
      process.exit(1);
    }; // desk.mjs는 25분에서 멈춘다. AI는 따로 떠 있어 그 뒤에도 계속한다
  const keep = f => {
      const m = memo();
      f(m);
      store(`${STATE}/made.json`, m);
    },
    q = JSON.parse(readFileSync(0, 'utf8')),
    all = chats();
  const tell = (was => s => {
    if (process.env.OFFICE_TELL && s !== was) process.stderr.write(`\x01${JSON.stringify((was = s))}\n`);
  })('');
  process.on('SIGTERM', async () => {
    try {
      await kill?.();
    } finally {
      stop('멈췄습니다');
    }
  });
  // 앞의 말에 답하는 중에 한 말: 그 대화가 만들어지기를 기다리고, 듣지 못하는 AI면 답이 끝나기를 기다린다
  if (q.over && !q.press) {
    const mine = () => chats().find(c => c.id === (memo().made?.[q.chat] ?? q.chat) || c.app === q.chat);
    for (let c; !((c = mine()) && (!c.running || c.hold)) && Date.now() < until; ) await wait(1000);
    all.splice(0, all.length, ...chats());
  }
  const appOf = id => (/^[cx]-[\w-]+$/.test(id ?? '') ? pick(STATE, id) : undefined);
  const app = appOf(q.chat),
    chat = all.find(c => (app ? c.app === app.id : c.id === (memo().made?.[q.chat] ?? q.chat)));
  let id = chat?.id,
    p = { text: q.text },
    who = q.who;
  if (!chat && !app && !/^n\d{6,12}$/.test(q.chat ?? '')) stop('그 대화를 찾지 못했습니다');
  if (q.press === 'stop') {
    const out = chat && (await recall(id)); // 맡겨 둔 일도 함께 멈춘다
    if (!chat?.running && !out) stop(app?.run ? '다른 창에서 시킨 일은 그 창에서 멈춰 주세요' : '이미 끝난 일입니다');
    if (chat.running) await halt(id, chat.turns.at(-1).n);
    console.log('멈췄습니다');
    process.exit(0);
  }
  // 붙든 Claude는 하던 중에도 듣는다(허락·고르기·끼어드는 말). 다른 AI는 끝나기를 기다린다
  if (chat?.running && !(chat.hold && chat.turns.at(-1).held && (!q.press || chat.turns.at(-1).pending.length)))
    stop('앞의 일을 아직 하는 중입니다. 끝난 뒤에 다시 보내 주세요');
  const mine = chat?.turns.at(-1);
  // 여기서 멈춘 Codex의 말은 그 기록에 끝났다는 줄이 없어 한동안 도는 것으로 보인다
  if (app?.run && !(mine && ((lingers(id, mine.n) && (app.ours || app.who === 'codex')) || (mine.stopped && !later(app.turns, mine)))))
    stop('다른 창에서 아직 일하는 중입니다. 끝난 뒤에 다시 보내 주세요');
  if (app?.held) stop('지금 다른 창에 열려 있는 대화입니다. 그 창에서 이어 말하거나, 그 창을 닫고 다시 보내 주세요'); // 떠 있는 창은 여기서 한 말을 모른 채 다음 말을 이어, 기억이 두 갈래가 된다
  const asked = mine?.pending?.find(x => x.tool === QUIZ);
  if (asked && (/^pick:/.test(q.press ?? '') || (!q.press && !q.pics?.length && !q.marks?.length && asked.input.questions?.length === 1))) {
    // 고르기에 답한다. 물음이 하나면 그냥 적어 보낸 말도 그 답이다
    if (q.press && q.press !== `pick:${mine.n}.${asked.i}`) stop('이미 지난 물음입니다');
    const input = pickup(asked, q.press ? (q.picks ?? []) : [q.text]);
    if (!input) stop('고른 것이 없습니다');
    if (!settle(at(id), mine.n, asked, { ok: true, input })) stop('Claude가 그사이 내려갔습니다. 다시 말해 주세요');
    p.n = mine.n;
    who = mine.agent;
  } else if (/^pick:/.test(q.press ?? '')) stop('이미 지난 물음입니다');
  else if (q.press) {
    const last = chat?.turns.at(-1);
    who = last?.agent;
    const past = app && last && !last.running && later(app.turns, last); // 그 뒤에 다른 창에서 또 말했다
    p = judge(q.press, chat, last && !past ? blocked(last, report(chat), hide) : []);
    if (p.bad) stop(p.bad);
    if (p.rid) {
      const x = last.pending.find(x => x.rid === p.rid);
      if (
        !settle(at(id), last.n, x, {
          ok: p.ok,
          say: '사용자가 허락하지 않았습니다. 이것은 하지 말고, 하지 않고 할 수 있는 다른 방법이 있으면 알려 주세요.',
        })
      )
        stop('Claude가 그사이 내려갔습니다. 다시 말해 주세요');
      p.n = last.n;
    }
    if (p.cmd) {
      const mark = `${id}:${q.press}`;
      if (memo().ran?.includes(mark)) stop('이미 한 번 실행한 명령입니다');
      keep(m => {
        m.ran = [...(m.ran ?? []), mark].slice(-200);
      });
      tell('허락한 명령 실행 중');
      p.text = await once(p.cmd, chat.folder, env());
    }
  }
  const made = !chat;
  mkdirSync(FRESH, { recursive: true });
  if (app) {
    if (who !== app.who) stop(`${app.app}와 하던 대화입니다. 다른 AI에게는 넘기기로 보내 주세요`);
    const old = place(app);
    if (old.gone || !old.dir) stop('이 대화가 일하던 폴더가 없어졌습니다. 넘기기로 새 대화에서 이어 주세요');
    id ??= newChat(old.dir, app.title || app.turns[0].q, { app: app.id });
  } else if (!find(who)) stop(`${WHO[who] ?? '그 AI'} 프로그램을 찾지 못했습니다`);
  else if (made) {
    const old = appOf(q.from),
      dir = old ? place(old).dir || FRESH : q.dir ? json('folders.json')[q.dir] : FRESH;
    if (q.from && !old) stop('넘길 대화를 찾지 못했습니다');
    if (!dir || !existsSync(dir)) stop('그 폴더를 찾지 못했습니다');
    if (old) tell('지난 이야기를 가져오는 중');
    id = newChat(dir, old?.title || p.text, old && { from: { id: old.id, app: old.app, agent: old.who }, old: whole(old) });
    keep(m => {
      const has = new Set(all.map(c => c.id));
      m.made = { ...Object.fromEntries(Object.entries(m.made ?? {}).filter(([, v]) => has.has(v))), [q.chat]: id };
    });
  }
  for (let i = 0; chat && !chat.hold && lingers(id, chat.turns.at(-1)?.n) && i < 20; i++) await wait(1000); // 답을 다 쓴 AI가 끝나기를 잠깐 기다린다
  const files = (q.pics ?? [])
    .filter(x => /^m[0-9a-f]{20}$/.test(x.id))
    .slice(0, 6)
    .map(x => photo(id, x.id, Buffer.from(x.data, 'base64')));
  if (q.marks?.length && !q.press) {
    const d = mkdtempSync(`${tmpdir()}/office-`);
    tell('표시한 곳을 그리는 중');
    const drawn = point(q.marks.slice(0, 12), json('media.json'), d, 6 - files.length);
    p.text += drawn.tail;
    files.unshift(
      ...drawn.files.map(f => photo(id, 'm' + createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 20), readFileSync(f))),
    );
    rmSync(d, { recursive: true });
  }
  if (!q.press) p.text += invite(id, q.text, who);
  // 다른 창에서 그 뒤에 또 말했으면 살려 둔 Claude는 그것을 모른다. 내리고 새로 연다
  const cold = !!(app && mine && !mine.running && later(app.turns, mine));
  const go = fresh => {
    try {
      const n = p.n ?? send(id, who, p.text, p.allow, undefined, { files, fresh, cold, hold: true });
      kill = () => halt(id, n);
    } catch (e) {
      if (made) removeChat(id);
      stop(`보내지 못했습니다: ${e.message}`);
    }
  };
  let c, t;
  const done = async () => {
    do {
      await wait(300);
      c = chatOf(id);
      t = c.turns.at(-1);
      const seen = new Set(t.pending?.map(x => x.rid)); // tend가 본 것만 기다린다. 그사이 온 물음은 다음 바퀴에 tend부터 거친다
      tend(id, t);
      if (t.running) tell(doing(t));
      if (
        chatOf(id)
          .turns.at(-1)
          .pending?.some(x => seen.has(x.rid) && (x.tool === QUIZ || need({ tool_name: x.tool, tool_input: x.input }, hide).ok))
      )
        return (t.wait = true);
    } while (!t.done && !t.error && Date.now() < until);
  };
  go();
  await done();
  // 우리 대화의 세션을 못 열면 오간 말을 글로 건네고 새로 시작한다. 다른 창의 대화는 갈라지므로 그렇게 하지 않고 오류를 보인다
  if (t.error && !t.stopped && !app && !t.items.some(i => i.kind !== 'text') && LOST.test(`${t.error} ${said(t)}`)) {
    undo(id, t.n);
    go(true);
    await done();
  }
  // 다른 AI에게 맡겼으면 그 답이 돌아와 이 AI가 끝낼 때까지 본다. 여기서 먼저 끝나도 sweep.mjs가 이어 준다
  kill = async () => (await recall(id)) || halt(id, chatOf(id).turns.at(-1).n);
  for (let r; !t.wait && t.done && !t.error && Date.now() < until && (r = relay(id)); )
    if (r === 'back') await done();
    else {
      const x = away(id).find(x => x.t?.running);
      if (x) tell(`${WHO[x.to]}가 하는 중\n${doing(x.t)}`);
      await wait(1000);
    }
  if (t.wait) console.log(t.pending.some(x => x.tool === QUIZ) ? '고르기를 기다립니다' : '허락을 기다립니다');
  else if (!t.done && !t.error) console.log('아직 하는 중입니다. 끝나면 이 대화에 답이 올라옵니다.');
  else {
    if (t.error) stop(trouble(t));
    console.log(hide(`${label(c)}: ${said(t)}`.replace(/\s+/g, ' ')).slice(0, 300));
  }
}
