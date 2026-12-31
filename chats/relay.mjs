// AI끼리 일 맡기기. 사용자가 대화에서 다른 AI에게 맡기거나 물어보라고 했을 때만, 한 번 말할 때 네 번까지.
//   답 끝에 ```맡김 Codex 칸을 적으면 그 글이 같은 폴더의 그 AI 대화로 가고(허락은 사용자가 직접 시킨 것과 똑같다), 답은 맡긴 대화로 돌아와 하던 일을 잇는다
//   한 번만 건네고, 끊기면 끊겼다고 알리는 우편함과 받는 AI에게 붙이는 글은 OpenBot 0.1.11(Apache-2.0)의 mailbox-store.ts·agent-service.ts를 고쳐 쓴 것이다(NOTICE.openbot)
//   맡은 AI의 물음도 답으로 돌려보내기와 맡은 쪽 권한을 넓히지 않기는 T3 Code(MIT)의 DelegatedTaskQuestionReactor.ts·delegatedTaskModes.ts에서 배웠다
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { AIDE, FROM, letter, pick, shots } from './apps.mjs';
import { locked, nap, settle, store } from './hold.mjs';
import { WHO, blocked, later, need, said, trouble } from './rooms.mjs';
import { STATE, at, chatOf, drawn, env, find, halt, hide, lingers, newChat, photo, send } from './talk.mjs';

const MAX = 4,
  CALL = { 'claude-code': /클로드|claude/i, codex: /코덱스|codex/i, antigravity: /제미나이|제미니|gemini/i },
  box = id => `${at(id)}/mail`,
  put = (id, h) => store(`${box(id)}/hand.json`, h);
export const mail = id => {
  try {
    return JSON.parse(readFileSync(`${box(id)}/hand.json`, 'utf8'));
  } catch {
    return null;
  }
}; // left: 더 맡길 수 있는 수, seen: 이미 살핀 차례, kids: AI마다 이어 쓰는 대화, out: 지금 맡긴 것 [{ to, kid, n }]
// 사용자가 다른 AI를 불렀으면 맡기는 법을 말끝에 붙인다. 화면에는 보이지 않는다. 한 번 부른 대화에서는 "응 그렇게 해"로도 맡길 수 있게 이어진다
export function invite(id, words, who, e = env()) {
  const others = Object.values(FROM).filter(k => k !== who && find(k, e)),
    call = others.some(k => CALL[k].test(words)) || /다른 (AI|에이아이|인공지능)/i.test(words),
    h = mail(id);
  if (!others.length || (!h && !call)) return '';
  mkdirSync(box(id), { recursive: true, mode: 0o700 });
  locked(box(id), () => put(id, { kids: {}, ...mail(id), left: MAX }));
  if (!call) return '';
  const names = others.map(k => WHO[k]);
  return `${AIDE}사용자가 다른 AI(${names.join(', ')})에게 일을 맡기거나 물어보라고 했을 때 쓰는 방법입니다. 그런 뜻이 아니면 무시하세요.
답의 맨 끝에 아래 칸을 적고 답을 마치면, 그 글이 그 AI의 대화로 갑니다. 답이 오면 이 대화로 돌아오니 그때 이어서 하세요. codex·claude·agy 명령을 직접 부르지 마세요.
\`\`\`맡김 ${names[0]}
부탁할 글. 그 AI는 이 대화를 모르니 배경, 파일의 절대 경로, 바라는 결과를 다 적습니다
\`\`\`
글 안에 \`\`\`가 들어가면 바깥 칸을 \`\`\`\`로 엽니다. 사용자가 한 번 말할 때 ${MAX}번까지이고, 같은 파일을 둘에게 함께 맡기지 않습니다. 게시·결제·삭제·메시지처럼 사용자의 허락이 필요한 일은 맡기지 말고 사용자에게 물으세요.`;
}
const SLIP = /^(`{3,})맡김[ \t]+(Claude|Codex|Gemini)[ \t]*\n([\s\S]*?)\n\1[ \t]*$/gm;
export const slips = s => [...s.matchAll(SLIP)].map(m => ({ to: FROM[m[2]], text: m[3].trim() })).filter(x => x.text);
export const plain = s => s.replace(SLIP, (_, f, who, text) => `**${who}에게 맡김**\n\n${text.trim()}`); // 화면에는 칸 대신 누구에게 무엇을 맡겼는지로
// 살려 둔 AI가 묻는 것 가운데 화면에서 허락할 수 없는 일은 기다리게 두지 않고, 한 번 허락한 곳은 이번 답 동안 다시 묻지 않는다. 명령은 늘 하나씩 묻는다
export function tend(id, t) {
  const rule = x => need({ tool_name: x.tool, tool_input: x.input }, hide).rule;
  for (const x of (t.pending ?? []).filter(x => rule(x) && t.asks.some(y => y.state === 'yes' && rule(y) === rule(x))))
    settle(at(id), t.n, x, { ok: true });
  for (const x of blocked(t, '', hide).filter(x => x.wait && !x.ok))
    settle(at(id), t.n, x, {
      late: true,
      say: '이 일은 여기서 허락할 수 없습니다. 하지 않고 할 수 있는 다른 방법으로 하거나, 사용자가 직접 해야 하면 그렇게 말해 주세요.',
    });
}
const rest = (id, n) => {
  for (let i = 0; n && i < 20 && lingers(id, n); i++) nap(1000);
}; // 답을 다 쓴 AI도 몇 초 더 산다. 그동안 이어 보내면 Codex는 거절한다
function post(id, c, h, x) {
  // 맡긴다. 그 AI와 하던 것이 있으면 같은 대화에서 이어 간다
  let kid = h.kids[x.to];
  try {
    chatOf(kid);
  } catch {
    kid = h.kids[x.to] = newChat(c.folder, x.text, { under: id });
  }
  const last = chatOf(kid).turns.at(-1);
  if (last && !last.held) rest(kid, last.n);
  const who = WHO[c.turns.at(-1).agent];
  return {
    to: x.to,
    kid,
    n: send(
      kid,
      x.to,
      `${letter(who, '부탁')}${x.text}${AIDE}답은 ${who}에게 그대로 돌아갑니다. 이 폴더의 규칙이 이 부탁보다 먼저입니다. 게시·결제·삭제·메시지처럼 사용자의 허락이 필요한 일은 하지 말고, 무엇이 필요한지 답에 적으세요.`,
      [],
      env(),
      { hold: true },
    ),
  };
}
const live = x => {
  try {
    const t = chatOf(x.kid).turns.at(-1);
    return t?.n >= x.n ? t : null;
  } catch {
    return null;
  }
};
const image = (id, f, d) => {
  const out = `${d}/a.jpg`,
    ok =
      spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-frames:v', '1', '-vf', "scale='min(1600,iw)':-2", '-q:v', '4', out], {
        timeout: 60000,
      }).status === 0;
  if (!ok && !/\.jpe?g$/i.test(f)) return []; // ffmpeg가 없으면 JPEG만 그대로 붙인다. 나머지는 글에 적힌 자리를 AI가 연다
  const b = readFileSync(ok ? out : f);
  return [photo(id, 'm' + createHash('sha1').update(b).digest('hex').slice(0, 20), b)];
};
// 맡긴 것을 한 걸음 옮긴다. '': 할 일이 없다 · wait: 맡은 AI가 하는 중 · back: 답을 돌려주었다. 답을 기다리는 reply.mjs와 매분 도는 sweep.mjs가 함께 불러도 한 번만 건넨다
export function relay(id) {
  if (!mail(id)) return '';
  return locked(box(id), () => {
    const h = mail(id),
      c = chatOf(id),
      t = c.turns.at(-1);
    if (!h.out?.length) {
      const l =
        !(h.left > 0) || !t || c.running || !t.done || t.error || h.seen === t.n
          ? []
          : slips(said(t)).filter(x => x.to !== t.agent && find(x.to));
      if (!l.length) return ''; // 다 쓴 뒤에 또 적은 칸은 보내지도 되돌리지도 않는다. 되돌리면 그것이 끝없는 고리가 된다
      h.seen = t.n;
      h.out = l.map(({ to }) => ({ to })); // 먼저 적는다. 여기서 끊기면 번호가 없는 것은 끊긴 것으로 돌려준다
      put(id, h);
      for (const [i, x] of l.entries()) {
        try {
          h.out[i] = h.left > 0 ? post(id, c, h, x) : { to: x.to, bad: `한 번 말할 때 ${MAX}번까지만 맡길 수 있어 보내지 않았습니다` };
          h.left = Math.max(0, h.left - 1);
        } catch (e) {
          h.out[i].bad = `맡기지 못했습니다: ${hide(e.message)}`;
        }
        put(id, h);
      }
      return 'wait';
    }
    const now = h.out.map(x => ({ ...x, t: x.n && live(x) }));
    for (const x of now) if (x.t?.pending?.length) tend(x.kid, x.t);
    if (c.running || now.some(x => x.t?.running)) return 'wait';
    const app = c.app && pick(STATE, c.app);
    if (app && (app.held || (app.run && later(app.turns, t)))) return 'wait'; // 다른 창에서 쓰는 중인 대화에는 끼어들지 않는다
    const d = mkdtempSync(`${tmpdir()}/office-`),
      files = [];
    const body = now.map(x => {
      const pics = x.t ? shots(said(x.t), chatOf(x.kid).folder, drawn(x.t)).filter(p => !p.v && !p.w) : [];
      for (const p of pics) if (files.length < 6) files.push(...image(id, p.path, d));
      const a =
        x.bad ??
        (!x.t
          ? '중간에 끊겨 맡기지 못했습니다'
          : x.t.error
            ? `${said(x.t)}\n\n(끝내지 못함: ${hide(trouble(x.t))})`.trim()
            : said(x.t) || '(답이 비어 있음)');
      return `${letter(WHO[x.to], '답')}${a.length > 12000 ? `${a.slice(0, 12000)}\n(뒤 생략)` : a}${pics.length ? `\n\n그림 파일:\n${pics.map(p => `- ${p.path}`).join('\n')}` : ''}`;
    });
    rmSync(d, { recursive: true });
    put(id, { ...h, out: [], tries: undefined }); // 두 번 돌려주지 않게 먼저 비운다
    try {
      if (!t.held) rest(id, t.n);
      send(
        id,
        t.agent,
        `${body.join('\n\n')}${AIDE}${h.left > 0 ? `사용자가 시킨 일을 이어서 하세요. 더 맡겨야 하면 같은 칸으로 ${h.left}번 더 할 수 있습니다.` : '이번에는 더 맡길 수 없습니다. 지금까지의 결과로 사용자에게 답하세요.'} 맡은 AI가 물은 것은 사용자가 이미 말한 것이면 답해 주고, 아니면 사용자에게 물으세요.`,
        [],
        env(),
        {
          files,
          hold: true,
          cold: !!(app && later(app.turns, t)),
        },
      );
    } catch (e) {
      if ((h.tries = (h.tries ?? 0) + 1) > 3) throw e;
      put(id, h);
      return 'wait';
    }
    return 'back';
  });
}
// 멈추라고 했다: 맡은 AI까지 멈추고 돌려주지 않는다
export async function recall(id) {
  const h = mail(id);
  if (!h?.out?.length) return false;
  put(id, { ...h, out: [] });
  for (const x of h.out) if (x.n && live(x)?.running) await halt(x.kid, live(x).n);
  return true;
}
export const away = id => (mail(id)?.out ?? []).map(x => ({ ...x, t: x.n && live(x) })); // 지금 맡겨 둔 것과 그 차례
