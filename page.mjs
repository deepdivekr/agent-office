// 화면: 피드(크기가 다른 위젯판), 작업(분류끼리 모인 벤토, 넘치는 칸은 폴더). 칸을 누르면 그 칸이 상세(dialog)가 된다. 피드의 상세는 결과물의 기록, 작업의 상세는 제어판이다. 채팅은 켠 사람에게만 나온다.
// 주소 하나 = 화면 하나다(?o=칸 &post=결과 &more=1 &ask=되묻기, /jobs?f=1은 폴더). 스크립트가 없어도 모든 링크와 버튼이 동작하고, app.js는 바뀐 자리만 갈아 끼운다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { missing } from './state.mjs';
import { lap, plan } from './assets/bento.js';
const file = n => readFileSync(new URL('./assets/' + n, import.meta.url)),
  TYPE = {
    css: 'text/css; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    svg: 'image/svg+xml',
    woff2: 'font/woff2',
  };
// 작업의 분류. 이 차례로 화면에 모여 앉는다: 회사 일, 투자, 소식, 콘텐츠, 공부, 살림, 내 서비스, 서버·도구, 기타. 같은 분류는 카드 배경색이 같다
export const CATS = ['work', 'invest', 'news', 'content', 'study', 'home', 'service', 'server', 'etc'],
  BACK = [250, 300, 200, 28, 352, 75, 145].map(h => `oklch(.37 .075 ${h})`).concat('oklch(.4 .012 265)', 'oklch(.33 .02 75)'),
  HUES = ['#58b4ff', '#8794ff', '#ff7d66', '#ffc48a', '#55d6a4', '#cf92ff'];
export const ASSETS = Object.fromEntries(
  ['app.css', 'app.js', 'icons.svg', 'pretendard.woff2', 'nunito.woff2'].map(n => [
    '/' + n,
    [
      n === 'app.js' ? Buffer.concat([Buffer.from(String(file('bento.js')).replaceAll('export ', '')), file(n)]) : file(n),
      TYPE[n.split('.')[1]],
    ],
  ]),
);
const V = createHash('sha1')
  .update(ASSETS['/app.css'][0])
  .update(ASSETS['/app.js'][0])
  .update(ASSETS['/icons.svg'][0])
  .digest('hex')
  .slice(0, 8);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DAY = 86400,
  off = t => -60 * new Date(t * 1000).getTimezoneOffset(),
  kd = t => Math.floor((t + off(t)) / DAY),
  D = t => new Date((t + off(t)) * 1000),
  two = n => String(n).padStart(2, '0'); // 화면이 도는 컴퓨터의 시각
const time = t => `${two(D(t).getUTCHours())}:${two(D(t).getUTCMinutes())}`;
const dayName = (t, now) =>
  ['오늘', '어제'][kd(now) - kd(t)] ??
  (D(t).getUTCMonth() === D(now).getUTCMonth() ? `${D(t).getUTCDate()}일` : `${D(t).getUTCMonth() + 1}/${D(t).getUTCDate()}`);
const when = (t, now) => {
  const d = kd(t) - kd(now);
  return (d === 0 ? '' : d === -1 ? '어제 ' : d === 1 ? '내일 ' : `${D(t).getUTCMonth() + 1}월 ${D(t).getUTCDate()}일 `) + time(t);
};
const span = s => (s < 90 ? `${Math.max(1, Math.round(s))}초` : s < 5400 ? `${Math.round(s / 60)}분` : `${Math.round(s / 360) / 10}시간`);
const url = (path, o) => {
  const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v || v === 0)).toString();
  return esc(path + (s ? '?' + s : ''));
};
const ic = (n, cls = '') => `<svg class="ic${cls}" aria-hidden="true"><use href="/icons.svg?v=${V}#${n}"/></svg>`;
// ── 결과물을 읽기 좋게 ──
const inline = s =>
  esc(s)
    .replace(/https?:\S+|\d+(?:,\d{3})+[\d.]*|\b\w&#38;\w\b/g, m => (m.startsWith('http') ? m : `<span class="keep">${m}</span>`))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/!?\[([^\]\n]+)\]\((?:&#60;)?(?:(?:file:|~?\/|\.\.?\/|[A-Za-z]:[\\/])[^)\n]*|[^)\s:]+\.\w{1,8}(?:[:#][\w-]+)*)\)/g, '$1') // 이 컴퓨터의 파일 [이름](자리)은 이름만
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s<>()]+)\)|https?:\/\/[^\s<>()\p{Script=Hangul}\p{Script=Han}、。，．「」『』（）【】“”‘’…]*[^\s<>()\p{Script=Hangul}\p{Script=Han}、。，．「」『』（）【】“”‘’….,;:!?'"*]/gu,
      (u, label, to) => `<a href="${to ?? u}" rel="noreferrer" target="_blank">${label ?? (u.length > 60 ? u.slice(0, 57) + '…' : u)}</a>`,
    ); // [글](주소)와 맨 주소
// 목록: { deep, n, s }. 들여 쓴 것은 앞 줄의 안에, 번호가 있으면 적힌 번호부터
function nest(l) {
  const tag = l[0].n == null ? 'ul' : 'ol',
    out = [];
  for (let i = 0; i < l.length; ) {
    let j = i + 1;
    while (j < l.length && l[j].deep > l[0].deep) j++;
    if (j === i + 1 && j < l.length && l[j].deep === l[0].deep && (l[j].n == null) !== (tag === 'ul'))
      return `${wrap(tag, l[0].n, [...out, `<li>${inline(l[i].s)}</li>`])}${nest(l.slice(j))}`; // 점 목록 뒤에 바로 번호 목록
    out.push(`<li>${inline(l[i].s)}${j > i + 1 ? nest(l.slice(i + 1, j)) : ''}</li>`);
    i = j;
  }
  return wrap(tag, l[0].n, out);
}
const wrap = (tag, n, l) => `<${tag}${n > 1 ? ` start="${n}"` : ''}>${l.join('')}</${tag}>`;
export function markdown(text) {
  // 보고서와 답에 실제로 나오는 것만: 제목, 표, 목록, ``` 사이의 글, 문단
  const out = [];
  let table = [],
    list = [],
    code = null;
  const flush = () => {
    if (table.length) {
      const [h, , ...r] = table;
      out.push(
        `<div class="t"><table><tr>${h.map(c => `<th>${inline(c)}</th>`).join('')}</tr>${r.map(x => `<tr>${x.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table></div>`,
      );
    }
    if (list.length) out.push(nest(list));
    table = [];
    list = [];
  };
  const box = () => {
    if (code) out.push(`<pre>${esc(code.join('\n'))}</pre>`);
    code = null;
  };
  for (const l of text.split('\n')) {
    if (/^\s*```/.test(l)) {
      flush();
      if (code) box();
      else code = [];
      continue;
    }
    if (code) {
      code.push(l);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (list.length) flush();
      table.push(
        l
          .trim()
          .slice(1, -1)
          .split(/(?<!\\)\|/)
          .map(c => c.trim().replaceAll('\\|', '|')),
      );
      continue;
    }
    const li = /^(\s*)(?:[-*]|(\d{1,4})\.) (.*)$/.exec(l),
      h = /^(#{1,4}) (.*)$/.exec(l);
    if (li) {
      if (table.length) flush();
      list.push({ deep: Math.max(li[1].replaceAll('\t', '  ').length, list[0]?.deep ?? 0), n: li[2] && +li[2], s: li[3] });
      continue;
    }
    flush();
    if (h) out.push(`<h3>${inline(h[2])}</h3>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  box();
  flush();
  return out.join('');
}
export function head(p) {
  // [제목, 본문]. 제목이 없으면 첫 줄이, 첫 줄이 여러 문장이면 첫 문장이 제목이다
  if (p.title) return [p.title, p.text];
  const i = p.text.indexOf('\n'),
    first = (i < 0 ? p.text : p.text.slice(0, i))
      .replace(/^#+ /, '')
      .replace(/^<(.*)>/, '$1')
      .trim(),
    rest = i < 0 ? '' : p.text.slice(i).trim();
  const m = /^(.{8,110}?[.!?])\s+(\S.*)$/.exec(first);
  return m ? [m[1].replace(/\.$/, ''), [m[2], rest].filter(Boolean).join('\n\n')] : first.length <= 120 ? [first, rest] : ['', p.text];
}
// 목록의 제목에서는 옆에 이미 있는 것(봇 이름, 날짜와 시각)을 뺀다. 상세의 본문은 제목 위에 날짜와 시각을 따로 적는다.
export function tidy(t, name) {
  const cut = s => s.replace(/^[\s|·—–:-]+|[\s|·—–:-]+$/g, ''),
    s = cut(
      t
        .replace(/\(?(?:갱신: ?)?\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?(?: ?KST)?\)?/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/ [—–|·-] \(/g, ' ('),
    ),
    rest = cut(s.startsWith(name) ? s.slice(name.length) : s);
  return rest.length >= 4 && !rest.startsWith('(') ? rest : s || t;
}
// 목록으로 온 결과(번호를 매긴 묶음, 줄마다 주소가 달린 목록)는 한 줄씩 이름·설명·바로 가기로 나눈다. 주소 목록의 틀은 "제목 · 출처와 수치 주소"(config의 feeds)
export function entries(p, text) {
  const l = text.split('\n').filter(x => x.trim()),
    li = l.map(x => /^\s*- (.+?)\s+(https?:\/\/\S+)\s*$/.exec(x));
  if (l.length > 1 && li.every(Boolean))
    return {
      intro: '',
      list: li.map(([, t, to]) => {
        const l = t.split(' · '),
          num = s => / \+?[\d,]+점?$/.test(s),
          src = l.length > 1 && num(l.at(-1)) && !num(l[0]) ? l.pop() : '',
          [a, b, ...r] = l;
        return src ? { h: l.join(' · '), sub: src, to, more: [] } : { h: b ?? a, sub: b ? [a, ...r].join(' · ') : '', to, more: [] };
      }),
    };
  const at = p.md ? -1 : text.search(/^\d+\. /m),
    b = at < 0 ? [] : text.slice(at).split(/\n+(?=\d+\. )/);
  return b.length < 2
    ? null
    : {
        intro: text.slice(0, at).trim(),
        list: b.map(x => {
          const [h, ...r] = x
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean),
            u = r.filter(s => /^https?:\/\/\S+$/.test(s));
          return {
            h: h.replace(/^\d+\. /, ''),
            sub: '',
            to: u.length === 1 ? u[0] : '',
            more: r.filter(s => u.length !== 1 || s !== u[0]),
          };
        }),
      };
}
const rowsHtml = e =>
  `${e.intro ? `<p class="pre">${inline(e.intro)}</p>` : ''}${e.list.map(x => `<div class="one"><strong>${x.to ? `<a href="${esc(x.to)}" target="_blank" rel="noreferrer">${esc(x.h)}</a>` : esc(x.h)}</strong>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${x.more.map(s => `<small>${inline(s)}</small>`).join('')}</div>`).join('')}`;
function prose(text) {
  // 평문 보고: "▌제목"과 "━━ 제목 ━━"은 소제목, "▼ 이름 값 (변화)"는 값 한 줄, 나머지는 문단
  const out = [];
  let buf = [];
  const flush = () => {
    const t = buf.join('\n').trim();
    if (t) out.push(...t.split(/\n{2,}/).map(x => `<p class="pre">${inline(x)}</p>`));
    buf = [];
  };
  for (const l of text.split('\n')) {
    const h = /^\s*(?:▌\s*(.+)|━+\s*(.+?)\s*━*)\s*$/.exec(l),
      v = /^\s*([▲▼·])\s+(.+?)\s+(\$?[\d][\d,.]*[^\s(]*(?: \([^)]*\))?)$/.exec(l);
    if (h) {
      flush();
      out.push(`<h3>${inline(h[1] ?? h[2])}</h3>`);
    } else if (v) {
      flush();
      out.push(
        `<div class="item"><span>${v[1] === '·' ? '' : `<small style="display:inline;margin-right:7px">${v[1]}</small>`}${esc(v[2])}</span><b>${esc(v[3])}</b></div>`,
      );
    } else buf.push(l);
  }
  flush();
  return out.join('');
}
const bodyHtml = (p, text) => {
  const e = entries(p, text);
  return e ? rowsHtml(e) : p.md ? markdown(text) : prose(text);
};
// 기록에서 제목 아래에 두 줄까지 보일 글: 주소, 소제목, 표, 꾸밈표를 뺀 본문의 처음
const gist = p =>
  head(p)[1]
    .split('\n')
    .filter(l => !/^\s*(#|\||[━▌]|\d+\. @|https?:)/.test(l))
    .join(' ')
    .replace(/https?:\/\/\S+|\*\*|`|(^|\s)[-⏎]\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 130);
const nameOf = p => {
  const [t] = head(p);
  return p.line || (t ? tidy(t, p.name) : p.name);
};
export const GIVE_UP = 2400; // 이만큼 지나도 답이 없으면 못 받은 것으로 본다(창구는 25분에서 멈춘다)
export const talk = (db, tile, n) =>
  db
    .prepare("SELECT * FROM command WHERE verb='ask' AND json_extract(args,'$.tile')=? ORDER BY id DESC LIMIT ?")
    .all(tile, n)
    .reverse()
    .map(c => {
      const { text, chat, press, who, dir, pics, after, from } = JSON.parse(c.args);
      return { ...c, text, chat, press, who, dir, pics, after, from };
    });
export function helper(db, list) {
  // 말을 받을 AI가 있는 컴퓨터. 채팅 칸은 그 대화가 있는 컴퓨터다. 다른 칸은 host.ask인데 아직 아무도 적지 않아서 입력 칸이 나오지 않는다
  const chats = list.find(j => j.rooms);
  if (chats)
    return { host: chats.host, by: 'AI', seen: db.prepare('SELECT seen FROM host WHERE id=?').get(chats.host)?.seen ?? 0, job: chats.id };
  const on = list.filter(j => j.state !== 'off'),
    l = on.length ? on : list,
    count = h => l.filter(j => j.host === h).length;
  const h = db
    .prepare("SELECT * FROM host WHERE ask<>''")
    .all()
    .filter(h => count(h.id))
    .sort((a, b) => count(b.id) - count(a.id))[0];
  return h && { host: h.id, by: h.ask, seen: h.seen, job: l.find(j => j.host === h.id).id };
}
const waits = (c, now) => !c.done && now - (c.began ?? c.at) < (c.began ? GIVE_UP : 7 * DAY),
  HELD = '붙잡음',
  going = (c, now) => c.result !== HELD && waits(c, now); // 아직 답을 기다리는 요청. HELD: 앞의 일이 멈춰서 사용자가 보내라고 할 때까지 붙잡아 둔 말
// ── 칸: 봇 여럿을 사용자가 부르는 이름 하나로 묶는다. 이름·분류·하는 일·그림은 tiles.json, 거기 없는 작업은 앞 낱말로 저절로 칸이 생긴다(기타) ──
export const labels = db =>
  new Map(
    db
      .prepare('SELECT * FROM label')
      .all()
      .map(x => [x.id, x.name]),
  ); // 사용자가 바꾼 이름과 피드에서 숨긴 칸. 열쇠는 `tile:칸 id` · `bot:작업 id` · folder · `hide:칸 id`이고, 연결은 모두 id로 하므로 이름은 보일 때만 쓴다
export const short = (j, p) => {
  if (j.name !== j.born) return j.name;
  const k = [p, j.project].find(x => j.name.startsWith(x + ' '));
  return k ? j.name.slice(k.length + 1) : j.name;
};
function pend(j, now) {
  // 누른 버튼이 아직 적용되지 않았으면 wait, 실패했으면 fail. up: 켜진 것으로 볼지
  const c = j.cmd,
    on = c?.verb === 'start';
  if (c && (!c.done || (c.result === 'ok' && now - c.done < 150 && c.verb !== 'delete' && j.enabled !== +on))) j.wait = c.verb;
  if (c?.done && c.result !== 'ok' && now - c.done < 3600) j.fail = c.result;
  j.up = j.wait ? on : !!j.enabled;
}
export function groups(jobs, tiles, now, names = new Map()) {
  const by = new Map(),
    find = k => tiles.find(t => t.of.includes(k));
  for (const j of jobs) {
    pend(j, now);
    const t = find(j.id) ??
      find(`${j.project}/${j.part}`) ??
      find(j.project) ?? {
        id: j.project,
        name: j.project,
        icon: 'cube',
        h: HUES[createHash('sha1').update(j.project).digest()[0] % HUES.length],
      };
    if (!by.has(t.id))
      by.set(t.id, {
        ...t,
        born: t.name,
        name: names.get('tile:' + t.id) ?? t.name,
        hid: names.has('hide:' + t.id),
        cat: CATS.includes(t.cat) ? t.cat : 'etc',
        jobs: [],
      });
    by.get(t.id).jobs.push(j);
  }
  const at = g => {
    const i = tiles.findIndex(t => t.id === g.id);
    return CATS.indexOf(g.cat) * 1000 + (i < 0 ? tiles.length : i);
  };
  return [...by.values()]
    .sort((a, b) => at(a) - at(b))
    .map(g => {
      const lead = g.jobs.filter(j => !g.aux?.includes(j.id)),
        off = !lead.some(j => j.up); // aux: 혼자서는 내놓는 것이 없는 도우미(버튼 수신, 로그인 브라우저). 칸의 켜짐과 스위치에서 뺀다
      const on = g.jobs.filter(j => j.up),
        owed = on.find(j => j.todo && j.acts.length),
        bad = on.find(j => j.state === 'check' && !j.wait),
        run = on.find(j => j.running),
        next = Math.min(...on.map(j => (j.next > now ? j.next : Infinity)));
      const [what, ...rest] = owed ? owed.todo.split(' · ') : [];
      return {
        ...g,
        on,
        lead,
        off,
        solo: g.jobs.length === 1 ? g.jobs[0] : null,
        run,
        wait: g.jobs.find(j => j.wait),
        fail: g.jobs.find(j => j.fail),
        look: owed
          ? { job: owed, act: owed.acts[0], title: what, sub: rest.join(' · ') }
          : bad
            ? {
                job: bad,
                title: (g.of && g.jobs.length === 1) || bad.born.endsWith(' ' + g.born) ? g.name : bad.name,
                sub: bad.why || missing(bad, now),
              }
            : null,
        next: off
          ? `꺼 둠${on.length ? `. ${on.map(j => short(j, g.born)).join(', ')}만 켜져 있음` : ''}`
          : run
            ? '도는 중'
            : on.every(j => j.away)
              ? 'PC가 쉬는 중'
              : next < Infinity
                ? `다음 ${when(next, now)}`
                : on.find(j => j.kind !== 'service')?.cadence || '늘 켜짐',
      };
    });
}
// ── 지난 회차: 회차마다 그때 한 일 한 줄 ──
// 봇이 보내는 글의 약속: '…글' = 아무 일 없던 회차(하루치를 접어 몇 번인지만), '+글' = 하루치 숫자를 더해 한 줄, n이 0 = 하루를 한 줄로 쓴 것.
const DID = { start: '켬', stop: '끔', delete: '지움' };
export function past(db, g, now, days = 14) {
  // 새 날부터 [{ at(그날), lines: [{ at, text, q, post, pics }] }]
  const ids = g.jobs.map(j => j.id),
    marks = ids.map(() => '?').join(),
    from = now - days * DAY,
    name = id =>
      short(
        g.jobs.find(j => j.id === id),
        g.born,
      );
  const posts = db
    .prepare(`SELECT id,job,name,at,title,line,pics,md,substr(text,1,700) text FROM post WHERE job IN (${marks}) AND at>? ORDER BY at`)
    .all(...ids, from)
    .map(p => ({
      at: p.at,
      job: p.job,
      text: nameOf(p),
      sub: p.pics ? '' : gist(p),
      post: head(p)[1].trim() || (p.line && p.text) ? p.id : '',
      pics: p.pics ? JSON.parse(p.pics) : null,
      old: !p.line,
    }));
  const runs = db.prepare(`SELECT * FROM run WHERE job IN (${marks}) AND at>? ORDER BY at`).all(...ids, from),
    dayOf = new Map(),
    after = new Map();
  for (let i = runs.length - 1; i >= 0; i--) {
    runs[i].end = after.get(runs[i].job) ?? Infinity;
    after.set(runs[i].job, runs[i].at);
  }
  const day = t => {
    const k = kd(t);
    if (!dayOf.has(k)) dayOf.set(k, { at: k * DAY - off(k * DAY), lines: [], fold: new Map() });
    return dayOf.get(k);
  };
  const fold = (d, key, l) => {
    const o = d.fold.get(key);
    if (!o) d.fold.set(key, l);
    else {
      o.n += l.n;
      o.at = Math.max(o.at, l.at);
      l.sum?.forEach((v, i) => {
        o.sum[i] += v;
      });
    }
  };
  for (const r of runs) {
    const ps = r.n === 0 ? [] : posts.filter(p => p.job === r.job && !p.run && p.at >= r.at - 90 && p.at < Math.min(r.end, r.at + 7200)),
      d = day(r.at),
      n = r.n || 1;
    if (ps.length) {
      for (const p of ps) {
        p.run = p.at;
        if (p.at - r.at > 1800) continue;
        p.at = r.at;
        if (p.old && /^[^…+]/.test(r.text)) p.text = r.text;
      }
      if (r.text?.[0] !== '+') continue;
    } // 결과물이 있는 회차는 결과물이 말한다. 하루치를 더하는 숫자(+)는 글이 붙어도 합계에 든다
    if (r.text === '켜짐') {
      d.up = [...(d.up ?? []), { at: r.at, text: g.solo ? '켜짐' : `${name(r.job)} 켜짐` }];
      continue;
    }
    if (!r.text || r.text[0] === '…') fold(d, r.text || '…돌았음', { at: r.at, text: r.text.slice(1) || '돌았음', q: true, n });
    else if (r.text[0] === '+')
      fold(d, r.text.replace(/\d+/g, '#'), {
        at: r.at,
        all: true,
        n,
        text: r.text.slice(1),
        sum: (r.text.match(/\d+/g) ?? []).map(v => v * n),
      });
    else if (r.n === 0) d.lines.push({ at: r.at, text: r.text, all: true });
    else fold(d, r.text, { at: r.at, text: r.text, n });
  }
  for (const p of posts) day(p.at).lines.push(p);
  for (const c of db
    .prepare(`SELECT * FROM command WHERE job IN (${marks}) AND done>? AND result='ok' AND verb IN ('start','stop')`)
    .all(...ids, from))
    day(c.done).lines.push({ at: c.done, did: true, text: g.solo ? `직접 ${DID[c.verb]}` : `${name(c.job)} 직접 ${DID[c.verb]}` });
  const out = [...dayOf.values()]
    .sort((a, b) => b.at - a.at)
    .map(d => {
      const folded = [...d.fold.values()].map(l => {
        if (!l.sum) return { ...l, text: l.n > 1 ? `${l.text} ${l.n.toLocaleString('ko-KR')}번` : l.text };
        let i = 0;
        return { ...l, text: l.text.replace(/\d+/g, () => l.sum[i++].toLocaleString('ko-KR')) };
      });
      const blank = l => l.q && l.text.startsWith('돌았음'),
        all = [...d.lines, ...folded],
        l = all.some(x => !blank(x)) ? all.filter(x => !blank(x)) : all;
      return {
        at: d.at,
        lines: (l.length ? l : (d.up ?? []).slice(-3)).sort(
          (a, b) => (a.q ?? 0) - (b.q ?? 0) || (a.all ?? 0) - (b.all ?? 0) || b.at - a.at || (b.run ?? 0) - (a.run ?? 0),
        ),
      };
    })
    .filter(d => d.lines.length);
  const since = Math.max(...g.on.filter(j => j.kind === 'service' && j.run).map(j => j.run)); // 켜 두기만 하는 봇은 결과 줄이 없다
  if (!g.off && g.on.every(j => j.kind === 'service') && since > 0 && out[0]?.at !== day(now).at && !g.look)
    out.unshift({
      at: day(now).at,
      lines: [{ all: true, text: kd(now) > kd(since) ? `${kd(now) - kd(since)}일째 켜져 있음` : '켜진 뒤로 계속 도는 중' }],
    });
  return out;
}
const lately = (l, a = l.flatMap(d => d.lines).filter(x => !x.did), b = a.filter(x => !x.q)) => (b.length ? b : a); // 켜고 끈 것은 봇이 한 일이 아니다
// ── 그림 ──
const app = (g, more = '') => `<i class="app"${more}>${ic(g.icon)}</i>`;
const hd = (g, t = '') => `<div class="hd">${app(g)}<span>${esc(g.name)}</span>${t && `<time>${t}</time>`}</div>`;
const roll = v =>
  `<span class="roll" role="img" aria-label="${v}">${[...String(v)].map(c => (/\d/.test(c) ? `<span class="d"><span style="--n:${c}">${[...'0123456789'].map(n => `<i>${n}</i>`).join('')}</span></span>` : c)).join('')}</span>`; // 숫자 한 자리 = 0부터 9까지 적힌 띠
function gauge(a) {
  // 계기: 값마다 기준과 함께. 기준의 5/6부터 가까움(nr), 기준부터 넘음(ov)이고 넘으면 글로도 적는다. 세지 않는 때(off)에는 흐리게 하고 판정하지 않는다. 횟수는 점으로 센다
  const f = v => (+v.toFixed(1)).toLocaleString('ko-KR');
  return `<div class="gs${a.off ? ' rest' : ''}">${a.items
    .map(i => {
      const L = i.limit > 0,
        s = a.off || !L ? '' : i.v >= i.limit ? ' ov' : i.v >= (i.limit * 5) / 6 ? ' nr' : '',
        dots = L && i.unit === '회' && i.limit <= 10;
      return `<div class="g${s}"><span>${esc(i.name)}</span><b>${f(i.v)}<small>${dots ? `/${i.limit}` : ''}${esc(i.unit)}</small></b>${dots ? `<i class="pip" aria-hidden="true">${Array.from({ length: i.limit }, (_, k) => `<u${k < i.v ? ' class="on"' : ''}></u>`).join('')}</i>` : L ? `<small><u style="--v:${Math.min(100, Math.round((i.v / i.limit) * 100))}%"></u><span>${esc(i.crit || '기준')} </span>${f(i.limit)}${s === ' ov' ? ' 넘음' : ''}</small>` : ''}</div>`;
    })
    .join('')}</div>`;
}
const mmss = p => (p.note ? `<span>${esc(p.note)}</span>` : ''),
  img = p => `<img src="/pic/${encodeURIComponent(p.id)}" alt="" width="180" height="280">`;
const strip = (g, pics, here) =>
  `<div class="strip">${pics.map((p, i) => (here ? `<a class="clip" href="${here}" data-open="${esc(g.id)}" aria-label="${esc(g.name)} ${i + 1}, ${esc(p.note)}">${img(p)}${mmss(p)}</a>` : `<a class="clip"${p.url ? ` href="${esc(p.url)}" target="_blank" rel="noreferrer"` : ''} aria-label="영상 ${i + 1}, ${esc(p.note)}. 원본 열기">${img(p)}${mmss(p)}</a>`)).join('')}</div>`;
const bubbles = (g, list) =>
  `<div class="fill bub">${list.map(([t, much], i) => `<span style="--i:${i}">${esc(t)}${i || !much ? '' : `<b>${esc(much)}</b>`}</span>`).join('')}</div>`; // 큰 원 = 가장 많이 뛴 말
const bars = l =>
  `<div class="bars">${l.map(([n, v]) => `<div class="${v > 0 ? 'up' : 'dn'}"><span>${esc(n)}</span><i role="img" aria-label="${v > 0 ? '상승' : '하락'}"></i><b>${Math.abs(v)}%</b></div>`).join('')}</div>`;
// 글을 쓰는 봇은 헤드라인을 보인다. 상세에는 전문이 나온다
const news = a =>
  `<ul class="heads">${a.heads
    .slice(0, 3)
    .map(([t]) => `<li>${esc(t)}</li>`)
    .join('')}</ul>`;
const number = n =>
  `<div class="end"><div class="big">${roll(n.v)}<small>${esc(n.unit)}</small></div><div class="sub">${esc(n.sub)}</div></div>`;
const draft = (p, when = '') => {
  const [t, raw] = head(p),
    text = raw.replace(/^.*\{".*\n?/gm, ''),
    at =
      text.length > 4000
        ? [/\n(?=#+ |▌|━|\d+\. )/g, /\n\n/g].map(re => [...text.slice(0, 3000).matchAll(re)].at(-1)?.index).find(i => i > 1200)
        : 0; // 글 전체. 4천 자가 넘으면 소제목(없으면 빈 줄)에서 끊어 나머지를 접고, 기계가 뱉은 줄은 뺀다
  return `<div class="draft">${when && `<small>${when}</small>`}${t ? `<b>${esc(tidy(t, p.name))}</b>` : ''}${bodyHtml(p, at ? text.slice(0, at) : text)}${at ? `<details data-k="${esc(p.id)}"><summary>이어서 보기 <small>${(text.length - at).toLocaleString('ko-KR')}자 더</small></summary>${bodyHtml(p, text.slice(at).trim())}</details>` : ''}</div>`;
};
const soon = (t, now) =>
  `${kd(t) === kd(now) ? '오늘' : kd(t) - kd(now) === 1 ? '내일' : `${D(t).getUTCMonth() + 1}월 ${D(t).getUTCDate()}일`} ${time(t)}`;
const since = (t, now, today) => (kd(t) === kd(now) ? today : kd(now) - kd(t) === 1 ? '어제' : `${kd(now) - kd(t)}일 전`); // 오늘 것이 아니면 그렇다고 적는다
// 칸에 넣을 그림의 재료. 이틀 넘게 새것이 없으면 그리지 않고 "조용히 도는 것"으로 보낸다
function art(db, g, now) {
  if (g.off || !g.kind) return null;
  const ids = g.on.map(j => j.id),
    last = () =>
      db
        .prepare(`SELECT * FROM post WHERE job IN (${ids.map(() => '?').join()}) AND at>? ORDER BY at DESC LIMIT 6`)
        .all(...ids, now - 3 * DAY);
  if (g.kind === 'gauge') {
    // 경보는 급한 것부터 하나만 칸 머리에 적는다. 15분 넘게 새 값이 없으면 경보를 내지 않고 그렇다고 적는다
    const j = g.on.find(j => j.gauge),
      c = j?.gauge;
    if (!c) return null;
    const old = now - c.at > (c.stale ?? 900),
      al = old ? [] : [...['siren', 'flash', 'note'].flatMap(k => c.alarm.filter(x => x[0] === k)), ...(c.note ? [['note', c.note]] : [])],
      [k, say] = old ? ['note', `${span(now - c.at)}째 새 값이 없음`] : (al[0] ?? ['note', '']);
    return {
      w: 1,
      al,
      gauge: { ...c, off: c.rest || old },
      time: say
        ? `<em${k === 'note' ? ' class="note"' : ''}>${k === 'siren' ? `<i class="siren">${ic('siren')}</i>` : ''}${esc(say)}</em>`
        : c.time || (j.run ? since(j.run, now, time(j.run)) : ''),
    };
  }
  if (g.kind === 'bubbles') {
    const l = g.on.find(j => j.bubbles?.length)?.bubbles;
    return l ? { w: 1, words: l.slice(0, 5) } : null;
  }
  if (g.kind === 'number') {
    const re = new RegExp(g.num.sum ?? g.num.last),
      days = past(db, g, now, g.num.sum ? 2 : 3),
      hit = (g.num.sum ? days.filter(d => kd(d.at) === kd(now)) : days)
        .flatMap(d => d.lines.map(l => ({ at: d.at, m: re.exec(l.text) })))
        .find(x => x.m),
      m = hit?.m;
    return hit
      ? {
          w: 1,
          time: since(hit.at, now, ''),
          num: { v: m.groups?.v ?? m[1], unit: g.num.unit, sub: g.num.sub.replace(/\{(\w+)\}/g, (_, k) => m.groups?.[k] ?? '') },
        }
      : null;
  }
  if (g.kind === 'rooms') {
    // AI 대화: 나를 기다리는 것과 방금 끝난 것 셋, 최근 결과물 셋
    const l = order2(
      (lobby(g)?.rooms ?? []).filter(c => now - c.at < DAY),
      now,
    ).slice(0, 3);
    return l.length
      ? {
          w: 2,
          time: since(Math.max(...l.map(c => c.at)), now, time(Math.max(...l.map(c => c.at)))),
          rooms: l,
          pics3: l.flatMap(c => newest(c, 2)).slice(0, 3),
        }
      : null;
  }
  const posts = last();
  if (!posts.length) return null;
  if (g.kind === 'clips') {
    const day = kd(posts[0].at),
      pics = posts
        .filter(p => kd(p.at) === day)
        .flatMap(p => (p.pics ? JSON.parse(p.pics) : []))
        .filter(p => db.prepare('SELECT 1 FROM pic WHERE id=?').get(p.id));
    return pics.length ? { w: 2, time: since(posts[0].at, now, time(posts[0].at)), pics } : null;
  }
  if (g.kind === 'news') {
    const heads = [...posts[0].text.matchAll(new RegExp(g.heads, 'gm'))].map(m => m.slice(1)),
      l = (g.bars ?? [])
        .map(([n, re]) => [
          n,
          +(new RegExp(`(?:^|\\s)${re}\\s+\\$?[\\d,.]+\\S*\\s*\\(([+\\-−][\\d.]+)%\\)`).exec(posts[0].text)?.[1].replace('−', '-') ?? 0),
        ])
        .filter(x => x[1])
        .slice(0, 4);
    return {
      w: 2,
      heads: heads.length ? heads : [[nameOf(posts[0])]],
      bars: l.length > 1 ? l : null,
      time: since(posts[0].at, now, time(posts[0].at)),
    };
  }
  return {
    w: 1,
    time: since(posts[0].at, now, ''),
    paper: (posts[0].title || nameOf(posts[0])).replace(new RegExp(g.strip ?? '$^'), ''),
    post: posts[0],
  };
}
const picture = (g, a, side) =>
  a.rooms
    ? `<div class="duo"><ul class="heads">${a.rooms.map(c => `<li>${MOOD[c.state] ? `<em${c.state === 'run' ? '' : ' class="y"'}>${MOOD[c.state]}</em> ` : ''}${esc(c.title)}</li>`).join('')}</ul>${a.pics3.length ? `<div class="trio">${a.pics3.map(still).join('')}</div>` : ''}</div>`
    : a.gauge
      ? gauge(a.gauge)
      : a.pics
        ? strip(g, side ? a.pics : a.pics.slice(0, 5), side ? '' : url('/', { o: g.id }))
        : a.words
          ? bubbles(g, a.words)
          : a.heads
            ? side
              ? a.bars
                ? bars(a.bars)
                : ''
              : `<div class="duo">${news(a)}${a.bars ? bars(a.bars) : ''}</div>`
            : a.num
              ? side
                ? ''
                : number(a.num)
              : side
                ? ''
                : `<div class="fill"><div class="paper">${esc(a.paper)}</div></div>`;
// ── 화면 ──
const attrs = (g, at = '') => `style="--h:${g.h}${at && ';' + at}" data-k="${esc(g.id)}"`;
const door = (g, path) => (lobby(g) ? '/chat' : url(path, { o: g.id })),
  cover = (g, path) => `<a class="open" href="${door(g, path)}" data-open="${esc(g.id)}" aria-label="${esc(g.name)} 자세히"></a>`;
const can = (j, v) => j.can.split(',').includes(v);
const hidden = o =>
  Object.entries(o)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`)
    .join('');
const knob = (label, on, name) =>
  `<button class="sw" role="switch" aria-checked="${on}" aria-label="${esc(label)} 켜고 끄기"${name ? ` data-sw="${esc(name)}"` : ''}></button>`;
const rename = (id, now, born) =>
  `<form class="f name" method="post" action="/name">${hidden({ id })}<label class="nm" data-v="${esc(now)}"><input name="name" value="${esc(now)}" placeholder="${esc(born)}" maxlength="24" autocomplete="off" enterkeyhint="done" aria-label="${esc(now)} 이름 바꾸기">${ic('pencil-simple')}</label></form>`; // 비우면 원래 이름으로 돌아간다
const one = (j, to) =>
  j.warn && j.up && can(j, 'stop')
    ? `<a class="sw" role="switch" aria-checked="true" aria-label="${esc(j.name)} 켜고 끄기" href="${to({ ask: 'stop', b: j.id })}"></a>`
    : can(j, j.up ? 'stop' : 'start')
      ? `<form class="f" method="post" action="/do">${hidden({ job: j.id, verb: j.up ? 'stop' : 'start' })}${knob(j.name, j.up)}</form>`
      : ''; // 봇 하나의 스위치. 끄면 곤란한 일이 있는 봇은 제어판에서 되묻는다
function sw(g, path) {
  // 칸 전체의 스위치. 봇이 하나이고 끄면 곤란한 일이 없을 때는 바로, 아니면 상세에서 되묻는다. 여기서 끌 수 없는 봇이 섞이면 그리지 않는다
  const l = g.lead.filter(j => j.up !== g.off);
  if (!l.every(j => can(j, g.off ? 'start' : 'stop'))) return '';
  if (g.lead.length === 1 && (g.off || !l[0].warn))
    return `<form class="f" method="post" action="/do">${hidden({ job: l[0].id, verb: g.off ? 'start' : 'stop' })}${knob(g.name, !g.off, g.id)}</form>`;
  return `<a class="sw" role="switch" aria-checked="${!g.off}" aria-label="${esc(g.name)} 켜고 끄기" href="${url(path, { o: g.id, ask: g.off ? 'start' : 'stop' })}"></a>`;
}
const state1 = g => (g.wait ? (g.wait.wait === 'start' ? '켜는 중' : g.wait.wait === 'stop' ? '끄는 중' : '지우는 중') : '');
function place(ws, quiet, hid) {
  // PC 피드: 카드는 모두 한 줄 높이다(세로는 화면의 20%까지). 네 칸짜리 줄에 너비를 차례로 채우고(앞줄의 빈자리부터), 줄이 남으면 그 줄에서 가장 넓은 카드가 채운다. 조용히 도는 것은 맨 끝에, 숨긴 것은 그 뒤 한 칸에 온다(자리가 없으면 그 줄의 가장 넓은 카드가 한 칸 내준다)
  const rows = [],
    sum = r => r.reduce((n, x) => n + x[1], 0),
    at = [];
  ws.forEach((w, i) => (rows.find(r => sum(r) + w < 5) ?? rows[rows.push([]) - 1]).push([i, w]));
  if (quiet) {
    const free = 4 - sum(rows.at(-1) ?? []);
    (rows.length && free >= Math.max(2, quiet / 3.5) ? rows.at(-1) : rows[rows.push([]) - 1]).push([
      ws.length,
      Math.max(2, Math.min(4, Math.ceil(quiet / 3.5))),
    ]);
  }
  if (hid) {
    let r = rows.at(-1),
      big = r?.reduce((a, b) => (b[1] > a[1] ? b : a));
    if (!r || (sum(r) > 3 && big[1] < 2)) r = rows[rows.push([]) - 1];
    else if (sum(r) > 3) big[1]--;
    r.push([ws.length + 1, 1]);
  }
  rows.forEach((r, y) => {
    r.reduce((a, b) => (b[1] > a[1] ? b : a))[1] += 4 - sum(r);
    let c = 1;
    for (const [i, w] of r) {
      at[i] = `--a:${y + 1}/${c}/auto/span ${w}`;
      c += w;
    }
  });
  return { rows: rows.length, at };
}
function today(db, list, now) {
  const on = list.filter(g => !g.off && !g.hid),
    hid = list.filter(g => g.hid),
    all = on.filter(g => g.look),
    looks = all.length > 4 ? all.slice(0, 3) : all,
    rest = all.length - looks.length,
    n = looks.length + !!rest;
  const shown = on
    .filter(g => !g.look || g.kind === 'gauge')
    .map(g => ({ g, a: art(db, g, now) }))
    .filter(x => x.a)
    .sort((a, b) => (b.a.al ? 1 + b.a.al.length : 0) - (a.a.al ? 1 + a.a.al.length : 0)); // 지켜보는 값이 앞에, 그중 경보가 난 것이 맨 앞에
  const quiet = () => on.filter(g => !all.includes(g) && !shown.some(x => x.g === g)),
    lay = () => place([...Array(n).fill(2), ...shown.map(x => x.a.w)], quiet().length, hid.length);
  let p = lay();
  while (p.rows > 4 && shown.length) {
    let i = shown.findLastIndex(x => x.g.extra);
    if (i < 0) i = shown.findLastIndex(x => x.a.w === 1 && !x.a.al);
    shown.splice(i < 0 ? shown.length - 1 : i, 1);
    p = lay();
  } // 네 줄을 넘으면 extra 칸, 좁은 칸, 맨 뒤 칸 차례로 조용한 쪽에 보낸다
  const q = quiet(),
    dots = l =>
      `<div class="dots">${l.map(g => `<a class="b" ${attrs(g)} href="${door(g, '/')}" data-open="${esc(g.id)}">${app(g)}<span>${esc(g.name)}</span></a>`).join('')}</div></article>`,
    narrow = shown.filter(x => x.a.w === 1 && !x.a.al && !x.a.words && !x.a.rooms),
    odd = narrow.length % 2 ? narrow.at(-1) : null;
  return {
    rows: p.rows,
    html: [
      ...looks.map(
        (g, i) =>
          `<article class="w wide look" ${attrs(g, p.at[i])}>${cover(g, '/')}${app(g)}<p>${esc(g.look.title)}<span>${esc(g.look.sub)}</span></p><a class="go" href="${door(g, '/')}" data-open="${esc(g.id)}">${g.look.act ? '제출' : '보기'}</a></article>`,
      ),
      rest
        ? `<article class="w wide look" style="${p.at[n - 1]}" data-k="-rest"><a class="open" href="/jobs" aria-label="작업 보기"></a><p>확인할 것 ${rest}개 더<span>작업에서 노란 점이 붙은 것</span></p><a class="go" href="/jobs">보기</a></article>`
        : '',
      ...shown.map((x, i) => {
        const { g, a } = x,
          cls = a.al
            ? ` wide gauge${a.al.some(k => k[0] === 'flash') ? ' flash' : ''}`
            : a.words
              ? ' wide bubw'
              : a.pics
                ? ' wide clips'
                : a.heads || a.rooms
                  ? ' wide news'
                  : x === odd
                    ? ' mw'
                    : '';
        return `<article class="w${cls}" ${attrs(g, p.at[n + i])}>${cover(g, '/')}${hd(g, a.time)}${picture(g, a)}</article>`;
      }),
      q.length
        ? `<article class="w wide quiet" style="${p.at[n + shown.length]}" data-k="-quiet"><div class="hd"><span>조용히 도는 것</span>${on.some(g => g.on.some(j => j.away)) ? '<time>PC는 쉬는 중</time>' : ''}</div>${dots(q)}`
        : '',
      hid.length
        ? `<article class="w wide quiet hid" style="${p.at.at(-1)}" data-k="-hid"><div class="hd"><span>숨긴 것</span></div>${dots(hid)}`
        : '',
    ].join(''),
  }; // 숨긴 카드를 모아 두는 곳 하나, 가장 아래에
}
// 작업: 카드의 글은 이름과 하는 일 둘뿐이다. 몇 칸으로 나눌지는 app.js가 정해 쿠키 grid로 알려 준다. 스크립트가 없으면 전부 늘어놓는다
function board(db, list, now, [c, r, shape, tight], folder) {
  // 화면에 남는 차례: 분류마다 대표 하나 → 봐야 할 것 → 켜진 것 → 단순 작업(small 1, 가장 먼저 들어갈 것은 2) → 꺼진 것. 방금 끈 것은 10분 동안 켜진 것의 자리에 둔다
  const out = g => g.off && !g.lead.some(j => j.cmd?.verb === 'stop' && now - j.cmd.at < 600);
  const kinds = [...new Set(list.map(g => g.cat))],
    main = kinds.map(k => list.filter(g => g.cat === k)).map(l => l.find(g => !out(g) && !g.small) ?? l.find(g => !out(g)) ?? l[0]),
    v = g => (main.includes(g) ? 0 : out(g) ? 5 : g.look && !g.off ? 1 : 2 + (g.small ?? 0));
  const by = [...list].sort((a, b) => v(a) - v(b)),
    all = by.map((g, at) => ({ g, at, c: kinds.indexOf(g.cat) })).sort((a, b) => a.c - b.c || a.at - b.at),
    n = list.length,
    { cap, spots } = c
      ? plan(
          all.map(x => [x.at, x.c]),
          c,
          r,
          shape,
          tight,
        )
      : { cap: n, spots: [] },
    hot = g => g.fail || (g.look && !g.off);
  const seen = all.filter(x => x.at < cap),
    area = i => (spots[i] ? ` style="grid-area:${spots[i]}"` : ''),
    gone = no => (no ? ' hidden' : '');
  // 큰 카드는 작은 제어판이다: 윗줄에 채팅, 아래로 방금 시킨 일 → 상태 칸 → 지난 14일 회차 그래프 → 봇마다 스위치. 카드가 작으면 뒤에서부터 숨는다(app.css의 .x)
  const k0 = kd(now) - 13,
    bunch = (rows, key = 'job') => {
      const m = new Map();
      for (const x of rows) (m.get(x[key]) ?? m.set(x[key], []).get(x[key])).push(x);
      return m;
    },
    bad = "ok=0 AND text NOT LIKE '…%'",
    real = "ifnull(n,1)>0 AND ifnull(text,'')<>'켜짐'",
    num = v => v.toLocaleString('ko-KR');
  const runs = bunch(
      db
        .prepare(
          `SELECT job, (at+${off(now)})/86400 d, sum(iif(${bad},0,ifnull(n,1))) a, sum(iif(${bad},ifnull(n,1),0)) b FROM run WHERE at>? AND ${real} GROUP BY job, d`,
        )
        .all((k0 - 1) * DAY),
    ),
    fails = bunch(db.prepare(`SELECT job, max(at) at, text FROM run WHERE at>? AND ${bad} AND ${real} GROUP BY job`).all((k0 - 1) * DAY)),
    posts = bunch(
      db.prepare(`SELECT job, (at+${off(now)})/86400 d, count(*) a, 0 b FROM post WHERE at>? GROUP BY job, d`).all((k0 - 1) * DAY),
    ),
    asks = new Map(
      db
        .prepare(
          "SELECT *, json_extract(args,'$.tile') tile, json_extract(args,'$.text') text FROM command WHERE verb='ask' AND at>? ORDER BY id",
        )
        .all(now - 7 * DAY)
        .map(x => [x.tile, x]),
    );
  const pulse = g => {
    const l = Array.from({ length: 14 }, () => [0, 0]);
    for (const j of g.jobs)
      for (const x of runs.get(j.id) ?? posts.get(j.id) ?? [])
        if (x.d >= k0 && x.d - k0 < 14) {
          l[x.d - k0][0] += x.a;
          l[x.d - k0][1] += x.b;
        }
    const tot = l.reduce((s, x) => s + x[0] + x[1], 0),
      no = l.reduce((s, x) => s + x[1], 0),
      top = Math.max(...l.map(x => x[0] + x[1])),
      f = g.jobs.flatMap(j => fails.get(j.id) ?? []).sort((a, b) => b.at - a.at)[0];
    return tot
      ? `<div class="days"><p><span>지난 14일</span><b>${num(tot)}번${no ? `<em>실패 ${num(no)}번</em>` : ''}</b></p><div role="img" aria-label="지난 14일 동안 날마다 돈 횟수. 오른쪽 끝이 오늘">${l.map(([a, b]) => `<i${a + b ? ` style="--v:${Math.max(0.2, Math.sqrt((a + b) / top)).toFixed(2)}${b ? `;--f:max(4px,${Math.round((b / (a + b)) * 100)}%)` : ''}"${b ? ' class="bad"' : ''}` : ''}></i>`).join('')}</div>${f ? `<small>마지막 실패 ${dayName(f.at, now)} ${time(f.at)} · ${esc(f.text)}</small>` : ''}</div>`
      : '';
  };
  const inner = (g, to, x = asks.get(g.id)) =>
    `${to && x && (waits(x, now) || now - x.at < DAY) ? `<p class="said"><span>${esc(x.text)}</span><small${x.done && x.result !== 'ok' ? ' class="y"' : ''}>${x.done ? (x.result === 'ok' ? '답이 왔어요' : '처리하지 못했어요') : !waits(x, now) ? '답을 받지 못했어요' : x.began ? `${esc(to.by)}가 하는 중, ${span(now - x.began)}째` : '곧 시작해요'}</small></p>` : ''}<dl>${facts(g, now).map(stat).join('')}</dl>${pulse(g)}${
      g.solo
        ? ''
        : `<ul>${order(g)
            .slice(0, 8)
            .map(
              j =>
                `<li class="bot${j.up ? '' : ' no'}"><span>${esc(short(j, g.born))}</span><small${j.up && j.state === 'check' ? ' class="y"' : ''}>${esc(!j.up ? '꺼짐' : j.state === 'check' ? '확인 필요' : (j.cadence ?? ''))}</small>${one(j, q => url('/jobs', { o: g.id, ...q }))}</li>`,
            )
            .join('')}</ul>`
    }`;
  const card = ({ g, at, c }) => {
    const to = helper(db, g.jobs);
    return `<article class="cell" data-k="${esc(g.id)}" data-at="${at}" data-c="${c}"${gone(at >= cap)}${at < cap ? area(seen.findIndex(x => x.g === g)) : ''}><div class="w${g.off ? ' off' : ''}" style="--h:${g.h};--k:${BACK[CATS.indexOf(g.cat)]}"><a class="open" href="${door(g, '/jobs')}" data-open="${esc(g.id)}" aria-label="${esc(g.name)} 제어판${hot(g) ? ', 확인할 것 있음' : ''}"></a><div class="c"><div class="top">${app(g, hot(g) ? ' data-hot' : '')}${to && !lobby(g) ? say(g, to, ' class="say"') : ''}${sw(g, '/jobs')}</div><div class="x"><div>${inner(g, to)}</div></div><div class="t"><strong>${esc(g.name)}</strong><p>${esc(g.what ?? g.jobs.find(j => j.does)?.does)}</p></div></div></div></article>`;
  };
  const hid = by.slice(cap).filter(hot).length,
    fold = `<article class="cell fold" data-k="-folder"${gone(cap === n)}${cap < n ? area(cap) : ''}><div class="w"><a class="open" href="/jobs?f=1" aria-label="${esc(folder)} 열기"></a><div class="c"><div class="minis">${by.map((g, i) => app(g, ` data-at="${i}" style="--h:${g.off ? '#5b5e68' : g.h}"${gone(i < cap)}`)).join('')}</div><strong><span>${esc(folder)}</span> <b>${n - cap}개</b></strong>${hid ? `<em>${hid}</em>` : ''}</div></div></article>`;
  return {
    kinds: kinds.length,
    on: list.filter(g => !out(g)).length,
    html: all.map(card).join('') + fold,
    inside: all
      .map(
        ({ g, at }) =>
          `<a class="b${g.off ? ' off' : ''}" ${attrs(g)} data-at="${at}"${gone(at < cap)} href="${door(g, '/jobs')}" data-open="${esc(g.id)}">${app(g)}<span>${esc(g.name).replace(/([a-z])(?=[A-Z])/g, '$1<wbr>')}</span></a>`,
      )
      .join(''),
  };
}
function pill(db, list, now) {
  // 지금 도는 것 하나. 시간은 app.js가 매초 다시 적는다
  const j = list.flatMap(g => g.on.filter(j => j.running && j.began).map(j => ({ g, j }))).sort((a, b) => b.j.began - a.j.began)[0];
  if (!j)
    return '<div class="isl" id="isl" data-gone><div class="s"></div><div class="l"></div><button class="tap" aria-expanded="false" tabindex="-1" aria-label="지금 도는 것 없음"></button></div>';
  const {
      g,
      j: { began, took, name },
    } = j,
    at = now - began,
    dial = d =>
      `<span class="dial" style="--d:${d}px"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9"/><circle cx="18" cy="18" r="15.9" style="stroke-dashoffset:${took ? 100 - Math.min(at / took, 1) * 100 : 75}"/></svg>${app(g)}</span>`,
    was = lately(past(db, { ...g, jobs: [j.j], on: [j.j], solo: j.j }, now, 7))[0]?.text,
    t = `<time>${Math.floor(at / 60)}:${two(at % 60)}</time>`,
    label = g.solo ? g.name : name;
  return `<div class="isl" id="isl" style="--h:${g.h}" data-id="${esc(j.j.id)}" data-began="${began}" data-took="${took ?? 0}"><div class="s">${dial(28)}<b>${esc(g.name)}</b>${t}</div><div class="l">${dial(48)}<div><strong>${esc(label)}</strong><div class="sub">${took ? `보통 ${span(took)} 걸려요` : '지금 돌고 있어요'}</div></div>${t}${was ? `<p><span>지난번 </span>${esc(was)}</p>` : ''}</div><button class="tap" aria-expanded="false" aria-label="지금 도는 것, ${esc(label)}"></button></div>`;
}
// ── 상세: 피드에서는 결과물의 기록, 작업에서는 제어판. 채팅창은 둘 다 있다 ──
function pastHtml(db, g, all, q, now, to, top) {
  // 결과물은 제목 아래 두 줄을 보이고, 누르면 그 자리에서 전문이 펴진다
  if (!all.length)
    return `<section class="day flat"><p>${g.off ? '꺼 둔 동안에는 기록이 없어요' : '아직 남긴 기록이 없어요'}</p></section>`;
  let n = 0;
  const days = q.get('more') ? all : all.filter((d, i) => (i < 4 && n < 14 ? ((n += d.lines.length), true) : false)),
    more = q.get('more') ? { more: 1 } : {},
    open = q.get('post');
  const full = l => {
    const p = l.post && l.post === open && db.prepare('SELECT * FROM post WHERE id=?').get(open);
    return p ? draft(p) : '';
  };
  const p = x => {
    const l = x.post && x.post === top ? { ...x, sub: '', post: '' } : x,
      body = `${esc(l.text)}${l.sub && l.post !== open ? `<small>${esc(l.sub)}</small>` : ''}${l.pics?.length ? `<span class="mini">${l.pics.slice(0, 5).map(img).join('')}</span>` : ''}${l.post ? ic('caret-right') : ''}`;
    return `<p${l.q ? ' class="q"' : ''}>${l.post ? `<a href="${to({ ...more, post: l.post === open ? '' : l.post })}" aria-expanded="${l.post === open}">${body}</a>` : body}</p>${full(l)}`;
  };
  const flat = days.every(d => d.lines.length === 1 && !d.lines[0].sub);
  return `<div>${flat ? `<section class="day flat">${days.map(d => `<time>${dayName(d.at, now)}</time>${p({ ...d.lines[0], q: false })}`).join('')}</section>` : days.map(d => `<section class="day"><h3>${dayName(d.at, now)}</h3>${d.lines.map(l => `${l.q || l.all ? '' : `<time>${time(l.at)}</time>`}${p(l)}`).join('')}</section>`).join('')}${days.length < all.length ? `<a class="old" href="${to({ more: 1 })}">지난 것 더 보기</a>` : ''}</div>`;
}
// 봇의 후속 동작(보고서 제출): 날짜와 시각을 고르고 밀면 보낸다. 보내기 전에 봇이 등록 창에 값을 넣어 보고, 요청과 다르면 멈춘다(hub의 go)
const whenText = v => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(v ?? '');
  return m ? `${+m[2]}월 ${+m[3]}일 (${'일월화수목금토'[new Date(Date.UTC(m[1], m[2] - 1, m[3])).getUTCDay()]}) ${m[4]}` : v;
};
function field(f, value, now) {
  const [d, t] = String(value).split('T'),
    at = Date.parse(d + 'T00:00:00Z') / 1000,
    last = kd(now) * DAY,
    from = at <= last && at >= last - 4 * DAY ? last - 4 * DAY : at - 2 * DAY,
    ok = Number.isFinite(at);
  return `<div class="field"><p class="lab when">${esc(f.label)}<input type="datetime-local" name="${esc(f.name)}" value="${esc(value)}" required aria-label="${esc(f.label)}"></p>${
    ok
      ? `<div class="chips" data-one="d">${Array.from({ length: 5 }, (_, i) => {
          const x = new Date((from + i * DAY) * 1000),
            v = x.toISOString().slice(0, 10);
          return `<button type="button" data-v="${v}" aria-pressed="${v === d}">${x.getUTCDate()}<small>${'일월화수목금토'[x.getUTCDay()]}</small></button>`;
        }).join('')}</div>`
      : ''
  }${f.times?.length ? `<div class="chips" data-one="t">${f.times.map(v => `<button type="button" data-v="${v}" aria-pressed="${v === t}">${v.endsWith(':00') ? `${+v.slice(0, 2)}시` : v}</button>`).join('')}</div>` : ''}</div>`;
}
const pressed = (db, j, a) =>
  db.prepare('SELECT * FROM command WHERE job=? AND verb IN (?,?) ORDER BY id DESC LIMIT 1').get(j.id, 'try:' + a.id, 'act:' + a.id);
const hot = (c, now) => c && now - (c.done ?? c.at) < (c.result === 'ok' ? 120 : 1800); // 방금 민 것은 할 일이 사라져도 결과를 보일 때까지 남긴다
function form(db, j, a, q, now, to) {
  const c = pressed(db, j, a),
    v = c && now - c.at < 1800 ? JSON.parse(c.args) : {},
    act = c?.verb.startsWith('act:'),
    fresh = c && now - (c.done ?? c.at) < 120;
  const busy = c && !c.done && now - c.at < 900,
    sent = act && c.result === 'ok' && fresh,
    lost = c && !c.done && !busy && now - c.at < 7200,
    bad = c?.done && c.result !== 'ok' && now - c.done < 1800;
  const label = sent
      ? '냈어요'
      : busy
        ? j.away
          ? 'PC가 켜지면 냅니다'
          : act
            ? '내는 중'
            : '확인하는 중'
        : `밀어서 ${a.label.split(' ').at(-1)}`,
    value = f => q.get(f.name) ?? v[f.name] ?? f.value;
  const msg = bad
    ? ['못 냈어요.', c.result, (c.out ?? '').split('\n').find(l => l.startsWith('※'))].filter(Boolean).join(' ')
    : lost
      ? '결과를 받지 못했어요. 제출됐는지 확인한 뒤 다시 내 주세요'
      : '';
  if (q.get('ask') === a.id)
    return `<form method="post" action="/act"><section class="day note"><p>${a.fields.map(f => `${esc(f.label)} ${esc(whenText(value(f)))}`).join('<br>')}</p>${a.note ? `<p class="q">${esc(a.note)}</p>` : ''}${hidden({ job: j.id, a: a.id, mode: 'go', ...Object.fromEntries(a.fields.map(f => [f.name, value(f)])) })}<div class="two"><a href="${to({})}">고치기</a><button class="main">${esc(a.label.split(' ').at(-1))}</button></div></section></form>`;
  return `<form class="act" method="post" action="/act">${hidden({ job: j.id, a: a.id })}${a.fields.map(f => field(f, value(f), now)).join('')}${msg ? `<p class="sub y">${esc(msg)}</p>` : ''}<div class="slide${busy || sent ? ' ok' : ''}" data-send${busy ? ' data-busy' : ''}${sent ? ' data-done' : ''}><span>${esc(label)}</span><button name="mode" value="ask" aria-label="${esc(a.label)}"${busy || sent ? ' disabled' : ''}>${busy ? ic('circle-notch', ' spin') : ic(sent ? 'check-circle' : 'caret-double-right')}</button></div></form>`;
}
function effect(verb, l) {
  // 누르면 실제로 무슨 일이 생기는지
  if (verb === 'delete')
    return l[0].source === 'post'
      ? '목록에서 지웁니다. 다시 보고하면 다시 나타납니다.'
      : '일정에서 지웁니다. 스크립트와 지금까지의 결과는 그대로 있고, 지운 설정은 백업해 둡니다.';
  const s = l.every(j => j.kind === 'service'),
    c = l.every(j => j.kind !== 'service'),
    n = l.length > 1 ? `봇 ${l.length}개를 ` : '';
  return `${n}${s ? '지금 바로 멈춥니다.' : c ? '다음 회차부터 돌지 않게 합니다.' : '멈춥니다. 켜 두는 봇은 지금 바로, 나머지는 다음 회차부터 돌지 않습니다.'}`;
}
function sure(g, verb, l, to) {
  const w = [...new Set(l.map(j => j.warn).filter(Boolean))];
  return `<form method="post" action="/do"><section class="day note"><p>${esc(effect(verb, l))}</p>${verb === 'delete' ? '' : w.map(x => `<p class="q">${esc(x)}</p>`).join('')}${l.some(j => j.away) ? '<p class="q">지금 PC가 꺼져 있어서, 켜지면 적용됩니다.</p>' : ''}${l.map(j => hidden({ job: j.id })).join('')}${hidden({ verb })}<div class="two"><a href="${to({})}">그대로 두기</a><button class="main">${verb === 'delete' ? '지우기' : '끄기'}</button></div></section></form>`;
}
function facts(g, now) {
  // 지금 상태 칸들 [이름, 값, 덧붙임]. 제어판과, 크게 키운 작업 카드가 같이 쓴다
  const plan = g.on.filter(j => j.kind !== 'service'),
    ran = Math.max(...plan.map(j => j.run ?? 0)),
    next = Math.min(...plan.map(j => (j.next > now ? j.next : Infinity))),
    up = Math.max(...g.on.map(j => j.run ?? 0)),
    j = g.solo,
    last = plan.find(x => x.run === ran);
  return [
    next < Infinity && ['다음', when(next, now)],
    ran > 0 && ['마지막', when(ran, now), last?.took ? `${span(last.took)} 걸림` : ''],
    !plan.length && up > 0 && ['켜진 지', kd(now) > kd(up) ? `${kd(now) - kd(up)}일` : span(now - up)],
    !j && ['켜진 봇', `${g.on.length}개`, `${g.jobs.length}개 중`],
    j && j.kind !== 'service' && j.cadence && ['주기', j.cadence],
    ['도는 곳', [...new Set((g.on.length ? g.on : g.jobs).map(x => x.place))].join(', ')],
  ].filter(Boolean);
}
const stat = ([k, v, s]) => `<div><dt>${k}</dt><dd>${esc(v)}${s ? `<small>${esc(s)}</small>` : ''}</dd></div>`,
  order = g => [...g.jobs].sort((a, b) => b.up - a.up || a.name.localeCompare(b.name, 'ko'));
function panel(g, to, now) {
  // 제어판: 전체 스위치, 지금 상태 네 칸, 봇마다 스위치
  const j = g.solo,
    bad = g.fail || (!g.off && g.look),
    list = order(g),
    far = g.jobs.find(x => (x.source === 'windows' || x.source === 'codex') && !can(x, 'stop'));
  return `<section class="power"><div><b>${state1(g) ? esc(state1(g)) : g.off ? '꺼져 있음' : g.run ? '지금 도는 중' : '켜져 있음'}</b>${bad ? `<span class="sub y">${esc(g.fail ? `바꾸지 못함: ${g.fail.fail}` : g.look.act ? `${g.look.title} ${g.look.sub}` : g.look.sub)}</span>` : g.on.length && g.on.every(j => j.away) ? '<span class="sub">PC가 쉬는 중</span>' : ''}</div>${sw(g, '/jobs')}</section>
<dl class="facts">${facts(g, now).map(stat).join('')}</dl>
${j ? '' : `<div id="bots">${list.map(j => `<div class="bot${j.up ? '' : ' no'}" data-k="${esc(j.id)}"><div><b>${rename('bot:' + j.id, short(j, g.born), short({ ...j, name: j.born }, g.born))}</b><div class="sub${j.fail || (j.up && j.state === 'check') ? ' y' : ''}">${esc(j.fail ? `바꾸지 못함: ${j.fail}` : j.wait ? state1({ wait: j }) : j.up && j.state === 'check' ? `${missing(j, now)}${j.note ? ` · ${j.note}` : ''}` : j.cadence)}</div>${rm(j, to)}</div>${one(j, to)}</div>`).join('')}</div>`}
${far ? `<p class="sub">켜고 끄는 것은 ${far.source === 'codex' ? 'Codex 앱' : 'Windows 작업 스케줄러'}에서 합니다.</p>` : ''}`;
}
const rm = (j, to) => (!j.up && !j.wait && can(j, 'delete') ? `<a class="rm" href="${to({ ask: 'delete', b: j.id })}">지우기</a>` : '');
function chat(db, g, now, all) {
  const to = helper(db, g.jobs);
  if (!to) return '';
  const l = talk(db, g.id, 20),
    show = all ? l : l.filter(x => waits(x, now) || now - x.at < DAY),
    away = now - to.seen > 1200;
  const answer = x =>
    x.done
      ? `${x.result === 'ok' ? '' : `<p class="sub y">처리하지 못했어요. ${esc(x.result)}</p>`}${markdown(x.out ?? '')}`
      : !waits(x, now)
        ? '답을 받지 못했어요. 다시 적어 주세요'
        : `<span class="sub">${x.began ? `${esc(to.by)}가 하는 중, ${span(now - x.began)}째` : away ? 'PC가 켜지면 시작해요' : l.some(y => y.id < x.id && waits(y, now)) ? '앞의 일이 끝나면 시작해요' : to.host === 'pc' ? '1분 안에 시작해요' : '보내는 중'}</span>`;
  return `<div class="ask" data-k="ask"><div class="talk">${show.map(x => `<p>${esc(x.text)}</p><div class="r">${answer(x)}</div>`).join('')}</div>${say(g, to)}</div>`;
}
const say = (g, to, cls = '') =>
  `<form${cls} method="post" action="/ask">${hidden({ tile: g.id })}<input name="text" maxlength="4000" required aria-label="${esc(g.name)}: ${esc(to.by)}에게 시킬 일" placeholder="${esc(to.by)}에게 시킬 일" autocomplete="off"><button aria-label="보내기">${ic('paper-plane-right')}</button></form>`;
// ── AI 대화의 결과물: 그림(/pic), 영상(/clip), 페이지(/page). 어느 파일인지는 chats/media.mjs가 안다 ──
const still = p => `<img src="/pic/${p.id}" alt="" loading="lazy">`;
// to: 결과물 하나를 크게 보며 표시하는 화면의 주소(답의 결과물에만). ro: 말할 수 없는 대화라 "코멘트"를 달지 않는다
const shots = (m, tag = 'div', to, ro) =>
  m?.length
    ? `<${tag} class="shots${m.length === 1 ? ' one' : ''}">${m
        .map(p => {
          const x = p.w
            ? to
              ? `<a class="pg" href="${to(p.id)}">${ic('newspaper')}<b>${esc(p.name)}</b></a>`
              : ''
            : p.v
              ? `<video controls playsinline preload="metadata" src="/clip/${p.id}" aria-label="${esc(p.name)}"></video>`
              : `<a href="/pic/${p.id}" target="_blank" aria-label="${esc(p.name)} 크게 보기">${still(p)}</a>`;
          return to && !ro && !p.w ? `<span class="it">${x}<a class="cm" href="${to(p.id)}">코멘트</a></span>` : x;
        })
        .join('')}</${tag}>`
    : '';
const newest = (c, n = 1) =>
  c.turns
    .toReversed()
    .flatMap(t => (t.pics ?? []).toReversed())
    .filter(p => !p.v && !p.w)
    .slice(0, n); // 그 대화에서 가장 나중에 나온 그림
const up = (c, now) => +(['want', 'quiz', 'ask'].includes(c.state) && now - c.at < DAY),
  order2 = (l, now) => l.sort((a, b) => up(b, now) - up(a, now) || b.at - a.at); // 나를 기다리는 대화가 위, 그다음은 최근 것부터
// ── 채팅: 묶은 목록 → 대화 하나 → 새 대화. 대화 하나에 AI 하나다. 다른 AI로 넘기기는 머리줄에만 둔다 ──
export const AIS = { 'claude-code': 'Claude', codex: 'Codex', antigravity: 'Gemini' };
const MOOD = { run: '하는 중', want: '허락을 기다림', quiz: '고르기를 기다림', ask: '답을 기다림', cut: '끊김' },
  WHO = AIS,
  named = (who, title) => `${WHO[who] ?? 'AI'}<i> · ${esc(title)}</i>`;
export const lobby = g => g.jobs.find(j => j.rooms);
// 남은 한도(chats/quota.mjs): 가장 적게 남은 것이 먼저 막힌다. LOW: 이만큼 남으면 그 AI와 이야기할 때 알린다
const LOW = 20,
  lefts = (g, who) => lobby(g)?.quota?.[who] ?? [],
  tight = l => l.toSorted((a, b) => a[1] - b[1])[0],
  refill = (at, now) => (!at ? '' : `${at - now < DAY ? time(at) : `${D(at).getUTCMonth() + 1}월 ${D(at).getUTCDate()}일`}에 다시 차요`);
// 끊긴 답을 잇는 말. 이미 된 일을 되풀이하지 않게 한다(글은 t3code의 RestartContinuation.ts를 우리말로, MIT)
export const RESUME =
  '하던 데서 이어서 해 주세요. 앞의 답이 도중에 끊겨서, 시작한 명령이 이미 끝났거나 아직 돌고 있을 수 있어요. 무언가를 바꾸는 일은 다시 하기 전에 이미 됐는지 먼저 확인하고, 알 수 없으면 되풀이하지 말고 알려 주세요.';
const tells = x => x.press !== 'stop' && x.result !== '취소';
const mine = (db, g, c, now) => {
  const l = c.turns.at(-1);
  return talk(db, g.id, 60).filter(
    x =>
      (x.chat === c.id || x.chat === c.key) &&
      tells(x) &&
      (waits(x, now) || (x.result !== 'ok' && now - x.at < DAY && !(l?.at >= (x.began ?? x.at)))),
  );
}; // 아직 답이 없거나, 대화에 닿지도 못한 말
const live = (from, doing, now, halt) => {
  const [what, last] = String(doing ?? '').split('\n');
  return `${last ? markdown(last) : ''}<span class="sub beat"><time data-from="${from}">${lap(now - from)}</time>째${halt ? ' · 멈추는 중' : what ? ` · ${esc(what)}` : ''}<i></i><i></i><i></i></span>`;
}; // 하는 일 한 줄. 시간은 app.js가 매초 다시 적는다
const unread = (db, c) =>
  (!c.app || c.mine) &&
  !c.state &&
  c.at > (db.prepare("SELECT at FROM seen WHERE chat=? UNION ALL SELECT at FROM seen WHERE chat='*' LIMIT 1").get(c.id)?.at ?? Infinity); // 답이 왔는데 아직 열어 보지 않은 대화. 다른 창에서 읽은 것은 알 수 없어 그 대화에는 적지 않는다
function lounge(db, g, now) {
  // 채팅 화면: 그간 연 대화를 프로젝트 폴더끼리 묶는다(chats/kinds.mjs). 묶음 안에서는 나를 기다리는 대화가 위, 그다음은 최근 것부터. 이레 넘게 멈춘 것은 접고 상태는 시간 자리에 적는다(생각은 t3code에서, github.com/pingdotgg/t3code MIT)
  const inn = g && lobby(g),
    link = c => url('/chat', { o: g.id, c }),
    sent = inn ? talk(db, g.id, 60) : [],
    l = (inn?.rooms ?? [])
      .filter(c => !c.under || ['want', 'quiz', 'cut'].includes(c.state))
      .map(c => ({
        ...c,
        kind: c.kind || '대화',
        hot: sent.some(x => (x.chat === c.id || x.chat === c.key) && going(x, now)),
        news: unread(db, c),
      })),
    known = (inn?.rooms ?? []).flatMap(c => [c.id, c.key]); // 다른 대화가 맡긴 대화(under)는 맡긴 쪽 하나로 보인다
  const born = new Map(
    sent
      .filter(x => x.chat && !known.includes(x.chat) && tells(x) && now - x.at < DAY && (waits(x, now) || x.result !== 'ok'))
      .map(x => [
        x.chat,
        { id: x.chat, title: x.text, who: x.who, dir: x.dir, kind: '방금 연 대화', at: x.at, turns: [], hot: going(x, now), state: 'cut' },
      ]),
  );
  const all = order2(
      [...born.values(), ...l].map(c => ({ ...c, state: c.hot ? 'run' : c.state })),
      now,
    ),
    order = new Map([['방금 연 대화', []], ...(inn?.kinds ?? [])]),
    split = (l, by, first) =>
      [...new Set([...first, ...l.map(c => c[by])])].map(k => [k, l.filter(c => c[by] === k)]).filter(x => x[1].length);
  const able = (inn && inn.dirs) || [],
    plus = n =>
      able.includes(n)
        ? `<a class="add" href="${url('/chat', { o: g.id, c: `n${now}${String(able.indexOf(n) + 10).slice(-2)}`, g: n })}" aria-label="${esc(n)}에서 새 대화">${ic('plus')}</a>`
        : ''; // 프로젝트에서 열면 그 폴더에서 일하는 새 대화다
  const line = c =>
      `<a href="${link(c.id)}" data-k="${esc(c.id)}"><b>${named(c.who, c.title)}</b>${MOOD[c.state] ? `<em${c.state === 'run' ? '' : ' class="y"'}>${MOOD[c.state]}</em>` : c.news ? '<em class="n">새 답</em>' : `<time>${since(c.at, now, time(c.at))}</time>`}${c.state === 'ask' && c.ask ? `<small>${esc(c.ask)}</small>` : ''}${newest(c).map(still).join('')}</a>`,
    count = l => `<span>${l.length}</span>`;
  const mark = n =>
      `<i aria-hidden="true">${esc(/^[A-Za-z]\S* [A-Za-z]/.test(n) ? n.replace(/^(.)\S* (.).*$/, '$1$2') : n.replace(/\s/g, '').slice(0, 2))}</i>`, // 프로젝트마다 늘 같은 자리의 같은 두 글자(t3code의 ProjectMonogram처럼)
    head = (n, l) => `<h3>${mark(n)}<b>${esc(n)}</b>${count(l)}${plus(n)}</h3>`;
  const kinds = split(all, 'kind', order.keys()).map(([k, l], i) => {
    const subs = split(l, 'sub', order.get(k) ?? []).map(([n, l]) => {
        const top = l.filter(c => now - c.at < 7 * DAY).slice(0, 5);
        return [n, l, top, l.filter(c => !top.includes(c))];
      }),
      now7 = subs.filter(x => x[2].length || !x[0]),
      rest = subs.filter(x => !now7.includes(x)); // 이레 넘게 쉰 작업은 한 칸에 모아 접는다
    return {
      k,
      l,
      i,
      wide: subs.length > 2,
      size: now7.reduce((n, x) => n + 2 + x[2].length + !!x[3].length, 1) + !!rest.length,
      html: `<section class="kind" style="--i:${i}" data-i="${i}" data-k="k:${esc(k)}"><h2>${esc(k)}${count(l)}</h2><div>${now7.map(([n, l, top, old]) => `<section class="day rooms" data-k="s:${esc(n)}">${n ? head(n, l) : ''}${top.map(line).join('')}${old.length ? `<details data-k="more"><summary>${top.length ? '지난 대화' : '이레 넘게 쉰 대화'} ${old.length}개</summary>${old.map(line).join('')}</details>` : ''}</section>`).join('')}${rest.length ? `<section class="day rooms idle" data-k="s:idle"><details data-k="more"><summary>이레 넘게 쉰 작업 ${rest.length}개<small>${rest.map(x => esc(x[0])).join(', ')}</small></summary>${rest.map(([n, l]) => head(n, l) + l.map(line).join('')).join('')}</details></section>` : ''}</div></section>`,
    };
  });
  const big = kinds.find(x => x.wide),
    rest = kinds.filter(x => x !== big),
    cols = Array.from({ length: Math.max(1, Math.min(rest.length, big ? 2 : 4)) }, () => []),
    low = c => c.reduce((n, x) => n + x.size, 0);
  for (const x of rest) cols.reduce((a, b) => (low(b) < low(a) ? b : a)).push(x); // PC: 작은 묶음이 많은 것은 두 단, 나머지는 짧은 단부터 채운다
  const quota = Object.keys(AIS).filter(k => inn?.quota?.[k]?.length);
  if (quota.length)
    cols.at(-1).push({
      html: `<section class="kind left" data-k="quota" style="--i:99"><h2>남은 한도</h2><div>${quota
        .map(k => {
          const low = tight(inn.quota[k]);
          return `<p><b>${AIS[k]}</b>${inn.quota[k].map(([n, v]) => `<span${v <= LOW ? ' class="low"' : ''}>${esc(n)} <var>${v}%</var><i style="--v:${v}%"></i></span>`).join('')}${low[1] <= LOW && low[2] ? `<small>${refill(low[2], now)}</small>` : ''}</p>`;
        })
        .join('')}</div></section>`,
    });
  const open = inn && helper(db, g.jobs) ? `<a class="new" href="${link('n' + now)}">${ic('plus')}새 대화</a>` : '',
    col = (c, cls) => `<div class="col${cls}">${c.map(x => x.html).join('')}</div>`;
  if (!all.length) return `${open}<p class="sub">아직 나눈 대화가 없어요</p>`;
  return `${open}${kinds.length > 1 ? `<div class="pick kinds" role="radiogroup" aria-label="묶음">${[['전체', ''], ...kinds.map(x => [x.k, x.i, x.l.some(c => up(c, now)) ? 'y' : x.l.some(c => c.news) ? 'n' : ''])].map(([n, i, y]) => `<label data-k="p:${esc(n)}"><input type="radio" name="kind" value="${i}"${i === '' ? ' checked' : ''}><span${y ? ` class="${y}"` : ''}>${esc(n)}</span></label>`).join('')}</div>` : ''}<div class="cols">${big ? col([big], ' pair') : ''}${cols.map(c => col(c, '')).join('')}</div>`;
}
const copyable = s => markdown(s).replaceAll('</pre>', '</pre><button type="button" class="cp">복사</button>'); // 프롬프트나 붙여 넣을 글은 한 번 눌러 가져간다
function room(db, g, c, k, now, link, to, path, pass, sub1, r) {
  // r: 크게 보며 표시할 결과물. 오간 말 대신 그것과 입력창만 보이고, 보내면 대화로 돌아간다
  // 대화 하나. 위에서부터 오간 말, 허락할 일, 입력창. pass: 넘겨받을 AI(pick이면 고르는 중). c.app: 다른 창에서 연 대화를 비추는 창문. 말하면 같은 세션에서 그대로 이어지고, held면 지금 그 창에 열려 있어 읽기만 한다
  const sent = mine(db, g, c, now),
    busy = sent.some(x => going(x, now)),
    at = sent.find(x => x.began && waits(x, now)),
    fresh = !c.turns.length && !sent.length,
    cur = [sent.findLast(x => waits(x, now))?.who, c.turns.length && c.who, sent.at(-1)?.who, c.who].find(w => AIS[w]) ?? 'claude-code',
    next = AIS[pass] && (c.app || pass !== cur) ? pass : '', // 다른 창의 대화는 같은 AI의 새 대화로도 넘긴다
    mix = new Set(c.turns.map(t => t.who)).size > 1,
    run = at || c.state === 'run' || (c.hear && c.turns.at(-1)?.on),
    ours = at || c.mine, // 도는 일을 여기서 시켰다. 다른 창에서 시킨 일은 여기서 멈출 수 없다
    box = fresh && lobby(g).dirs?.includes(sub1) ? sub1 : '', // 프로젝트에서 여는 새 대화
    shut = c.held && !next, // 다른 창에 열려 있는 대화에 여기서 말하면 그 창이 모르는 갈래가 생긴다
    see = id => link({ c: k, r: id }),
    res = r && c.turns.flatMap(t => t.pics ?? []).find(p => p.id === r),
    kind = res && (res.w ? '페이지' : res.v ? '영상' : '그림');
  const along = shut ? [] : lobby(g).rooms.filter(x => x.id !== c.id && x.dir && x.dir === c.dir && x.state === 'run'); // 한 폴더에서 둘이 같은 파일을 고치면 서로 덮는다
  const form = (cls, inner, more) =>
      `<form${cls} method="post" action="/ask">${hidden({ tile: g.id, chat: c.id, ...more })}${inner}</form>`,
    sub = (s, y) => `<span class="sub${y ? ' y' : ''}">${esc(s)}</span>`,
    q = (text, pics) => `<p>${esc(text)}${shots(pics, 'span')}</p>`,
    say = (press, name, more = '') => `<button name="press" value="${press}"${more}>${name}</button>`;
  const did = t =>
    [t.took >= 10 && `${lap(t.took)} 동안 작업`, t.cmds && `명령 ${t.cmds}번`, t.files.length && `고친 파일 ${t.files.join(', ')}`]
      .filter(Boolean)
      .join(' · ');
  const fin = t => !t.err && !t.on && !(c.state && t === c.turns.at(-1)), // 답이나 허락을 기다리거나 끊긴 것은 다 된 일이 아니다
    tick = t => (fin(t) ? ic('check-circle') : ''); // 색은 다 된 일에만 생긴다
  const worked = t =>
    !did(t)
      ? ''
      : t.steps?.length
        ? `<details class="did${fin(t) ? ' ok' : ''}" data-k="d:${t.at}"><summary>${tick(t)}${esc(did(t))}</summary>${t.steps.map(([k, x]) => (k ? `<div><i>${k}</i><code>${esc(x)}</code></div>` : `<p>${esc(x)}</p>`)).join('')}</details>`
        : `<span class="sub${fin(t) ? ' ok' : ''}">${tick(t)}${esc(did(t))}</span>`;
  const turns = c.turns
    .filter(t => !(t.on && at))
    .map(
      t =>
        `${t.note || (!t.q && !t.qp?.length) ? '' : q(t.q, t.qp)}<div class="r">${t.note ? `<small>${esc(t.q) || WHO[t.who]}</small>` : mix ? `<small>${WHO[t.who] ?? ''}</small>` : ''}${copyable(t.a)}${shots(t.pics, 'div', see, shut)}${worked(t)}${t.err ? sub(t.err, true) : t.on ? live(t.at, t.doing, now) : ''}</div>`,
    )
    .join('');
  const state = x => {
    // 보낸 말이 지금 어디 있는지. 아직 넘어가지 않은 말은 고치거나 지울 수 있다
    if (!waits(x, now)) return sub(x.done ? x.result : '답을 받지 못했어요. 다시 보내 주세요', true);
    if (x.began) return live(x.began, x.doing, now, x.halt);
    if (x.after > now) return `${sub(`${soon(x.after, now)}에 이어서 할게요`)}${form(' class="line"', say(`drop:${x.id}`, '취소'))}`;
    const held = x.result === HELD,
      back = !held && sent.some(y => y.id < x.id && going(y, now) && !(y.after > now)),
      off = now - to.seen > 1200,
      why = held
        ? '앞의 일이 멈춰서 보내지 않고 두었어요'
        : (back || run) && !(cur === 'claude-code' && !x.press && (!c.app || ours)) // Claude는 일하는 도중에 한 말도 듣는다
          ? c.app && !ours
            ? '다른 창에서 하는 일이 끝나면 보내요'
            : '앞의 일이 끝나면 보내요'
          : off
            ? 'PC가 켜지면 시작해요'
            : '';
    return why
      ? `${sub(why)}${x.press ? '' : form(' class="line"', `${held ? say(`go:${x.id}`, '보내기') : ''}${say(`drop:${x.id}`, '고치기', ` data-fix="${esc(x.text)}" data-pics="${esc((x.pics ?? []).join())}"`)}${say(`drop:${x.id}`, '지우기')}`)}`
      : `<span class="sub beat">곧 시작해요<i></i><i></i><i></i></span>`;
  };
  const asks = busy
    ? ''
    : c.want
        .map(
          w =>
            `<section class="want" data-k="${esc(w.id)}"><b>${w.ok ? '이것을 해도 될까요?' : '여기서 허락할 수 없는 일이에요'}</b><pre>${esc(w.what)}</pre>${w.ok ? sub(w.web ? '허락하면 이번 답을 쓰는 동안만 웹을 봐요' : '허락하면 이 컴퓨터에서 지금 한 번만 실행해요') : ''}${form('', `<div class="two">${say(`no:${esc(w.id)}`, '거절')}${w.ok ? say(`ok:${esc(w.id)}`, '허락', ' class="main"') : ''}</div>`)}</section>`,
        )
        .join('') +
      (c.quiz
        ? `<section class="want quiz" data-k="q:${esc(c.quiz.id)}">${form(
            '',
            `${c.quiz.list
              .map(
                (x, i) =>
                  `<fieldset><legend>${esc(x.q)}</legend>${x.opts.map(o => `<label><input type="${x.multi ? 'checkbox' : 'radio'}" name="pick${i}" value="${esc(o.name)}"><span><b>${esc(o.name)}</b>${o.say ? `<small>${esc(o.say)}</small>` : ''}</span></label>`).join('')}<input name="own${i}" maxlength="2000" placeholder="직접 적기" aria-label="${esc(x.head || x.q)} 직접 적기"></fieldset>`,
              )
              .join('')}<div class="two"><div class="two">${say(`pick:${esc(c.quiz.id)}`, '이대로 답하기', ' class="main"')}</div></div>`,
          )}</section>`
        : '') +
      (c.state === 'cut' && !shut && !next && !res && !sent.some(x => going(x, now))
        ? form(
            ' class="go2"',
            c.reset > now
              ? say('after', `한도가 풀리면 이어서 하기 · ${soon(c.reset, now)}`, ' class="main"')
              : say('again', '이어서 하기', ' class="main"'),
            { who: cur },
          )
        : '');
  const pick = (label, name, l, cur) =>
    `<div class="pick" role="radiogroup" aria-label="${label}">${l.map(([v, n]) => `<label><input type="radio" name="${name}" form="say" value="${v}"${v === cur ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
  const door =
      c.link &&
      `<a${c.app === 'Codex' ? ' class="pc"' : ' target="_blank" rel="noreferrer"'} href="${esc(c.link)}">${shut ? '그 창에서 이어 말하기' : '앱에서 열기'}</a>`,
    all = lobby(g).rooms,
    kids = all.filter(x => x.under === c.id), // 이 대화가 다른 AI에게 맡긴 일(chats/relay.mjs)
    boss = c.under && all.find(x => x.id === c.under),
    about = boss
      ? `<p class="hand"><span>${WHO[boss.who]}가 맡긴 대화예요</span><a href="${link({ c: boss.id })}">맡긴 대화로</a></p>`
      : !c.app
        ? ''
        : shut
          ? `<p class="hand held"><span>지금 다른 창에 열려 있는 대화예요. 그 창에서 이어 말하거나 닫고 오세요</span>${door}</p>`
          : `<p class="hand"><span>다른 창에서 나눈 대화예요. 여기서 말해도 같은 대화로 이어져요</span>${door}</p>`;
  const view =
    res &&
    `<div class="mk" data-r="${res.id}" data-n="${esc(res.name)}">${
      kind === '페이지'
        ? `<iframe sandbox="allow-scripts" src="/page/${res.id}" title="${esc(res.name)}"></iframe>${shut ? '' : '<button type="button">방금 누른 곳 표시</button>'}`
        : res.v
          ? `<video controls playsinline preload="metadata" src="/clip/${res.id}"></video>${shut ? '' : '<button type="button">이 장면 표시</button>'}`
          : `<img src="/pic/${res.id}" alt="${esc(res.name)}">${shut ? '' : '<small>그림을 누르면 그 자리가 표시돼요</small>'}`
    }</div>`;
  const few = [tight(lefts(g, next || cur))].find(x => x && x[1] <= LOW); // 막히기 전에 알린다
  const to2 = next && c.app ? { chat: 'n' + now, from: c.id } : { from: '' }; // 다른 창의 대화를 넘기면 새 대화가 되고, 그 대화는 그대로 남는다. 칸의 수가 늘 같아야 화면이 붙인 사진을 잃지 않고 바뀐다
  return {
    cls: 'room',
    h: g.h,
    html: `<div class="in"><div class="who"><a class="back" href="${link(res ? { c: k } : {})}" aria-label="${res ? '대화로' : '대화 목록'}">${ic('caret-right')}</a><div><h2 id="sheet-name" tabindex="-1" autofocus>${fresh ? esc(box ? `${box} 새 대화` : '새 대화') : named(cur, c.turns.length ? c.title : sent[0].text)}</h2><span class="sub">${esc(res ? [res.name] : [c.dir || sent[0]?.dir || (fresh || c.app || c.from ? '' : sent[0]?.from ? '지난 대화를 알고 시작' : '빈 폴더'), c.app ? '다른 창에서 연 대화' : c.from ? `${c.from}에서 넘어온 대화` : ''].filter(Boolean).join(' · '))}</span></div>${c.turns.length && !res ? `<a class="hb" href="${link({ c: k, to: next || pass === 'pick' ? '' : 'pick' })}">넘기기</a>` : ''}<a class="shut" href="${path}" aria-label="닫기">${ic('x-circle')}</a></div>
<div class="talk" data-k="${res ? `r:${res.id}` : `t:${esc(k)}`}">${
      res
        ? view
        : `${turns}${sent
            .map(
              x =>
                `${q(
                  x.text,
                  x.pics?.map(id => ({ id, name: '붙인 사진' })),
                )}<div class="r">${state(x)}</div>`,
            )
            .join('')}${asks}${c.app && c.ask ? `<section class="want"><b>${esc(c.ask)}</b></section>` : ''}${
            fresh
              ? `<div class="dir"><span>대화할 AI</span>${pick(
                  '대화할 AI',
                  'who',
                  Object.entries(AIS).map(([v, n]) => [
                    v,
                    `${n}${lefts(g, v).length ? `<small>${tight(lefts(g, v))[1]}% 남음</small>` : ''}`,
                  ]),
                  cur,
                )}</div><label class="dir"><span>일할 폴더</span><select name="dir" form="say"><option value="">빈 폴더</option>${(lobby(g).dirs ?? []).map(d => `<option${d === box ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>`
              : ''
          }`
    }</div>
<div class="ask" data-k="s:${esc(k)}"><div class="hands">${
      next
        ? `<p class="hand"><span>${AIS[next]}가 이어받아요. 지금까지 나눈 이야기를 알고 있어요</span><a href="${link({ c: k })}">취소</a></p>`
        : pass === 'pick'
          ? `<div class="hand"><span>누가 이어받을까요?</span>${Object.keys(AIS)
              .filter(v => c.app || v !== cur)
              .map(v =>
                v === cur
                  ? form('', `<button name="text" value="하던 일을 이어서 해 줘">${AIS[v]} 새 대화</button>`, {
                      chat: 'n' + now,
                      from: c.id,
                      who: v,
                    }) // 한 번 누르면 바로 시작한다
                  : `<a href="${link({ c: k, to: v })}">${AIS[v]}</a>`,
              )
              .join('')}</div>`
          : about
    }${kids.length && !next && pass !== 'pick' ? `<p class="hand"><span>${kids.map(x => AIS[x.who]).join(', ')}에게 맡긴 일</span>${kids.map(x => `<a href="${link({ c: x.id })}">${kids[1] ? AIS[x.who] : '한 일'} 보기</a>`).join('')}</p>` : ''}${along.length ? `<p class="hand held"><span>지금 이 폴더에서 다른 대화도 일하고 있어요. 같은 파일을 고치게 하지 마세요</span><a href="${link({ c: along[0].id })}">${AIS[along[0].who] ?? 'AI'} 보기</a></p>` : ''}${few && !shut && !fresh ? `<p class="hand held"><span>${AIS[next || cur]}의 ${esc(few[0])} 한도가 ${few[1]}% 남았어요${few[2] ? `. ${refill(few[2], now)}` : ''}</span></p>` : ''}</div>${shut ? '' : form(` id="say" data-d="${fresh ? 'new' : esc(k)}"${run && (!c.app || ours) ? ' data-on' : ''}`, `<div class="ph"></div><label class="pic"><input type="file" accept="image/*" multiple aria-label="사진 붙이기">${ic('image')}</label><textarea name="text" rows="1" maxlength="20000" aria-label="보낼 말" placeholder="${res ? `이 ${kind}에 남길 말` : fresh ? '메시지' : `${AIS[next || cur]}에게 메시지`}">${next === cur ? '하던 일을 이어서 해 줘' : ''}</textarea><button class="halt" name="press" value="stop" aria-label="멈추기">${ic('stop')}</button><button class="go" aria-label="보내기">${ic('paper-plane-right')}</button>`, fresh ? {} : { who: next || cur, ...to2, marks: res?.id || '' })}</div></div>`,
  };
}
export function sheet(db, g, q, now, path) {
  const inn = lobby(g),
    k = q.get('c'),
    hand = inn && helper(db, g.jobs),
    chosen =
      hand &&
      k &&
      (inn.rooms.find(c => c.id === k || c.key === k) ??
        (/^n\d{6,12}$/.test(k) && { id: k, title: '새 대화', who: inn.rooms.find(c => !c.app && AIS[c.who])?.who, turns: [], want: [] }));
  if (inn)
    return chosen
      ? room(db, g, chosen, k, now, o => url('/chat', o.c ? { o: g.id, ...o } : {}), hand, '/chat', q.get('to'), q.get('g'), q.get('r'))
      : null; // 대화가 아니면 채팅 화면이 목록이다
  const jobs = path === '/jobs',
    to = o => url(path, { o: g.id, ...o }),
    ask = q.get('ask'),
    b = g.jobs.find(j => j.id === q.get('b')),
    a = jobs ? null : art(db, g, now);
  const acts = g.on.flatMap(j => j.acts.map(x => ({ j, a: x }))),
    due = acts.filter(x => (!jobs && x.j === g.look?.job) || x.a.id === ask || hot(pressed(db, x.j, x.a), now)),
    facts = g.on.filter(j => j.todo && !j.acts.length),
    forms = due.map(x => form(db, x.j, x.a, q, now, to)).join(''),
    top = jobs
      ? null
      : (a?.post ??
        db
          .prepare(`SELECT * FROM post WHERE job IN (${g.jobs.map(() => '?').join()}) AND at>? ORDER BY at DESC LIMIT 6`)
          .all(...g.jobs.map(j => j.id), now - 14 * DAY)
          .find(p => head(p)[1].trim())); // 가장 최근 글은 누르지 않아도 전문이 보인다
  const body = jobs
    ? [
        ask === 'stop'
          ? sure(
              g,
              'stop',
              (b ? [b] : g.lead).filter(j => j.up && can(j, 'stop')),
              to,
            )
          : ask === 'delete' && b && !b.up && can(b, 'delete')
            ? sure(g, 'delete', [b], to)
            : '',
        forms,
        panel(g, to, now),
        `<div class="two">${due.length ? '' : acts.map(x => `<a href="${to({ ask: x.a.id })}">${esc(x.a.label)}</a>`).join('')}<a href="${url('/', { o: g.id })}">지난 결과물</a>${g.solo ? rm(g.solo, to).replace('class="rm" ', '') : ''}</div>`,
      ]
    : [
        forms,
        ...g.on
          .filter(j => j.state === 'check' && !j.wait)
          .map(
            j =>
              `<section class="day note"><p>${esc(g.solo ? '' : `${short(j, g.born)}, `)}${esc(missing(j, now))}</p>${j.why || j.note ? `<p class="q">${esc(j.why || j.note)}</p>` : ''}</section>`,
          ),
        ...(a?.al ?? []).map(x => `<section class="day note"><p${x[0] === 'note' ? ' class="q"' : ''}>${esc(x[1])}</p></section>`),
        a ? picture(g, a, true) : '',
        ...facts.map(j => `<section class="day note"><p>${esc(j.todo.replace(' · ', '. '))}</p></section>`),
        top ? draft(top, `${dayName(top.at, now)} ${time(top.at)}`) : '',
        pastHtml(db, g, past(db, g, now), q, now, to, top?.id),
      ];
  return {
    cls: g.off ? 'off' : '',
    h: g.off ? '#5b5e68' : g.h,
    html: `<div class="in${jobs ? ' ctrl' : ''}"><a class="grab" href="${path}" aria-label="닫기"></a><div class="who">${app(g)}<div><h2 id="sheet-name" tabindex="-1" autofocus>${jobs ? rename('tile:' + g.id, g.name, g.born) : esc(g.name)}</h2><span class="sub">${esc(g.what ?? g.jobs.find(j => j.does)?.does)}</span></div>${jobs ? '' : `<form class="f" method="post" action="/hide">${hidden({ id: g.id, on: g.hid ? '' : 1 })}<button class="hb" aria-label="${g.hid ? '피드에 다시 보이기' : '피드에서 숨기기'}">${g.hid ? '다시 보이기' : '숨기기'}</button></form>`}<a class="shut" href="${path}" aria-label="닫기">${ic('x-circle')}</a></div>${body.join('')}${chat(db, g, now, q.get('more'))}</div>`,
  };
}
// 대화를 누르면 받아 오기 전에 먼저 뜨는 빈 틀. 화면은 이것을 그대로 띄우고 누른 줄의 이름만 옮겨 적는다. 스스로 움직이지 않는다
const bones = g =>
  `<template id="sk"><dialog data-o="${esc(g.id)}" class="room sk" style="--h:${g.h}" aria-labelledby="sheet-name"><div class="in"><div class="who"><a class="back" href="/chat" aria-label="대화 목록">${ic('caret-right')}</a><div><h2 id="sheet-name" tabindex="-1" autofocus></h2><span class="sub">불러오는 중</span></div><a class="shut" href="/chat" aria-label="닫기">${ic('x-circle')}</a></div><div class="talk" data-k="sk" aria-hidden="true"><p></p><div class="r"><i></i><i></i><i></i></div><p></p><div class="r"><i></i><i></i></div></div><div class="ask" data-k="sk" aria-hidden="true"><i></i></div></div></dialog></template>`;
const dialog = (g, s, open) =>
  `<dialog ${open ? 'id="sheet" ' : ''}data-o="${esc(g?.id)}" class="${s.cls}" style="--h:${s.h}" aria-labelledby="sheet-name"${open ? ' open' : ''}>${s.html}`;
export const sheets = (db, list, now, path) =>
  list
    .filter(g => !lobby(g))
    .map(g => `${dialog(g, sheet(db, g, new URLSearchParams(), now, path))}</dialog>`)
    .join(''); // 누르면 바로 열리게 미리 받아 두는 상세들
export function page(db, jobs, tiles, now, path, q, undo, grid = []) {
  // undo: 방금 누른 명령들. grid: 작업 화면의 [칸, 줄]
  const names = labels(db),
    folder = names.get('folder') ?? '폴더',
    list = groups(jobs, tiles, now, names),
    at = list.find(x => x.id === q.get('o')),
    s = at && sheet(db, at, q, now, path),
    g = s && at,
    t = today(db, list, now),
    k = ['/', '/jobs', '/chat'].indexOf(path),
    b = board(
      db,
      list.filter(g => !lobby(g)),
      now,
      grid,
      folder,
    ), // 대화는 채팅 칸에 있다
    fit = grid[0] ? ` data-fit style="--c:${grid[0]};--n:${grid[1]}"` : '';
  const cmds = undo.map(c => ({ ...c, j: jobs.find(j => j.id === c.job) })),
    left = cmds.filter(c => !c.done || c.j?.wait),
    no = cmds.find(c => c.done && c.result !== 'ok'),
    c0 = cmds[0],
    home = c0 && list.find(x => x.jobs.some(j => j.id === c0.job)),
    what = home && (cmds.length > 1 || (home.of && home.solo)) ? home.name : (c0?.j?.name ?? '');
  const toast = !c0
    ? ''
    : `<div class="toast" role="status" data-k="${cmds.map(c => c.id).join()}${left.length ? '' : '!'}"${left.length ? ' data-wait' : ''}>${esc(no ? `${what} 바꾸지 못했어요. ${no.result}` : `${what} ${left.length ? { start: '켜는 중', stop: '끄는 중', delete: '지우는 중' }[c0.verb] : { start: '켰어요', stop: '껐어요', delete: '지웠어요' }[c0.verb]}`)}${c0.verb !== 'delete' && !no ? `<form method="post" action="/do">${cmds.map(c => hidden({ job: c.job })).join('')}${hidden({ verb: c0.verb === 'stop' ? 'start' : 'stop', undo: 1 })}<button>되돌리기</button></form>` : ''}</div>`;
  const den = list.find(lobby),
    seen = g || (k === 2 && den),
    asked = seen && helper(db, seen.jobs) && talk(db, seen.id, 5).some(c => going(c, now)),
    busy = s?.html.includes('data-busy');
  const poll = left.length ? 2 : busy || asked ? 3 : 0;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><meta name="theme-color" content="${k === 2 ? '#1e1e21' : '#0a0a0b'}">${poll ? `<noscript><meta http-equiv="refresh" content="${poll}"></noscript>` : ''}<title>${esc(k === 2 ? '채팅' : g ? g.name : k ? '작업' : '피드')} · Agent Office</title><meta name="apple-mobile-web-app-title" content="Agent Office"><link rel="preload" href="/pretendard.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/app.css?v=${V}"><script type="module" src="/app.js?v=${V}"></script></head><body data-v="${V}" data-now="${now}" data-poll="${poll}" data-path="${path}">
<main><header><h1>Agent Office</h1>${pill(db, list, now)}<div id="zoom" role="group" aria-label="한 화면에 보이는 작업 수" hidden><button data-z="1" aria-label="작게, 더 많이 보기">${ic('minus')}</button><input type="range" min="0" step="1" aria-label="카드 크기"><button data-z="-1" aria-label="크게, 적게 보기">${ic('plus')}</button><output></output></div><div class="seg" role="tablist" aria-label="화면" data-at="${k}"><a href="/" id="t0" aria-selected="${!k}" role="tab">피드</a><a href="/jobs" id="t1" aria-selected="${k === 1}" role="tab">작업</a>${den ? `<a href="/chat" id="t2" aria-selected="${k === 2}" role="tab">채팅${lobby(den).rooms.some(c => up(c, now) || unread(db, c)) ? '<i class="dot"></i>' : ''}</a>` : ''}</div></header>
<section id="today" class="board" style="--rows:${t.rows}" aria-label="피드"${k ? ' hidden' : ''}>${t.html}</section>
<section id="jobs" class="ctl" aria-label="작업" data-kinds="${b.kinds}" data-on="${b.on}"${fit}${k === 1 ? '' : ' hidden'}>${b.html}</section>
<section id="chats" aria-label="채팅" style="--h:${den?.h ?? '#889'}"${k === 2 ? '' : ' hidden'}>${lounge(db, den, now)}</section></main>
<dialog id="folder" aria-labelledby="folder-name"${k === 1 && !g && q.get('f') ? ' open' : ''}><div class="apps"><h2 id="folder-name" tabindex="-1" autofocus>${rename('folder', folder, '폴더')}</h2><a class="shut" href="/jobs" aria-label="닫기">${ic('x-circle')}</a>${b.inside}</div></dialog>
${g ? `${dialog(g, s, true)}${toast}</dialog>` : `<dialog id="sheet" aria-labelledby="sheet-name"></dialog>${toast}`}${den ? bones(den) : ''}</body></html>`;
}
// 채팅을 켠 뒤 열쇠 없이 들어온 브라우저에 보이는 한 장
export const knock = () =>
  `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent Office</title><link rel="stylesheet" href="/app.css?v=${V}"></head><body><main class="knock"><h1>Agent Office</h1><p>채팅이 켜져 있어서, AI가 준 주소로 한 번 들어와야 열려요.</p><p>쓰던 AI에게 "Agent Office 화면 열어 줘"라고 말하고, 받은 주소를 이 브라우저에서 여세요. 다음부터는 바로 열려요.</p></main></body></html>`;
