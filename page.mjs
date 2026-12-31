// 화면: 피드(크기가 다른 위젯판)와 작업(분류끼리 모인 벤토, 넘치는 칸은 폴더). 칸을 누르면 그 칸이 상세(dialog)가 된다. 피드의 상세는 결과물의 기록, 작업의 상세는 제어판이다.
// 주소 하나 = 화면 하나다(?o=칸 &post=결과 &more=1 &ask=되묻기, /jobs?f=1은 폴더). 스크립트가 없어도 모든 링크와 버튼이 동작하고, app.js는 바뀐 자리만 갈아 끼운다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { missing } from './state.mjs';
import { plan } from './assets/bento.js';
const file = n => readFileSync(new URL('./assets/' + n, import.meta.url)),
  TYPE = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2' };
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
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s<>()]+)\)|https?:\/\/[^\s<>()]+/g,
      (u, label, to) => `<a href="${to ?? u}" rel="noreferrer" target="_blank">${label ?? (u.length > 60 ? u.slice(0, 57) + '…' : u)}</a>`,
    ); // [글](주소)와 맨 주소
export function markdown(text) {
  // 보고서에 실제로 나오는 것만: 제목, 표, 목록, 문단
  const out = [];
  let table = [],
    list = [];
  const flush = () => {
    if (table.length) {
      const [h, , ...r] = table;
      out.push(
        `<div class="t"><table><tr>${h.map(c => `<th>${inline(c)}</th>`).join('')}</tr>${r.map(x => `<tr>${x.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table></div>`,
      );
    }
    if (list.length) out.push(`<ul>${list.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`);
    table = [];
    list = [];
  };
  for (const l of text.split('\n')) {
    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (list.length) flush();
      table.push(
        l
          .trim()
          .slice(1, -1)
          .split('|')
          .map(c => c.trim()),
      );
      continue;
    }
    const li = /^\s*(?:[-*]|\d+\.) (.*)$/.exec(l),
      h = /^(#{1,4}) (.*)$/.exec(l);
    if (li) {
      if (table.length) flush();
      list.push(li[1]);
      continue;
    }
    flush();
    if (h) out.push(`<h3>${inline(h[2])}</h3>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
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
export const GIVE_UP = 2400; // 이만큼 지나도 답이 없으면 못 받은 것으로 본다(ask.mjs는 25분에서 멈춘다)
export const talk = (db, tile, n) =>
  db
    .prepare("SELECT * FROM command WHERE verb='ask' AND json_extract(args,'$.tile')=? ORDER BY id DESC LIMIT ?")
    .all(tile, n)
    .reverse()
    .map(c => ({ ...c, text: JSON.parse(c.args).text }));
export function helper(db, list) {
  // 시킬 일을 받을 AI가 있는 컴퓨터(host.ask). 지금은 아무도 적지 않아서 입력 칸이 나오지 않는다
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
const waits = (c, now) => !c.done && now - (c.began ?? c.at) < (c.began ? GIVE_UP : 7 * DAY); // 아직 답을 기다리는 요청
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
  a.gauge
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
const cover = (g, path) =>
  `<a class="open" href="${url(path, { o: g.id })}" data-open="${esc(g.id)}" aria-label="${esc(g.name)} 자세히"></a>`;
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
      `<div class="dots">${l.map(g => `<a class="b" ${attrs(g)} href="${url('/', { o: g.id })}" data-open="${esc(g.id)}">${app(g)}<span>${esc(g.name)}</span></a>`).join('')}</div></article>`,
    narrow = shown.filter(x => x.a.w === 1 && !x.a.al && !x.a.words),
    odd = narrow.length % 2 ? narrow.at(-1) : null;
  return {
    rows: p.rows,
    html: [
      ...looks.map(
        (g, i) =>
          `<article class="w wide look" ${attrs(g, p.at[i])}>${cover(g, '/')}${app(g)}<p>${esc(g.look.title)}<span>${esc(g.look.sub)}</span></p><a class="go" href="${url('/', { o: g.id })}" data-open="${esc(g.id)}">${g.look.act ? '제출' : '보기'}</a></article>`,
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
                : a.heads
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
    return `<article class="cell" data-k="${esc(g.id)}" data-at="${at}" data-c="${c}"${gone(at >= cap)}${at < cap ? area(seen.findIndex(x => x.g === g)) : ''}><div class="w${g.off ? ' off' : ''}" style="--h:${g.h};--k:${BACK[CATS.indexOf(g.cat)]}"><a class="open" href="${url('/jobs', { o: g.id })}" data-open="${esc(g.id)}" aria-label="${esc(g.name)} 제어판${hot(g) ? ', 확인할 것 있음' : ''}"></a><div class="c"><div class="top">${app(g, hot(g) ? ' data-hot' : '')}${to ? say(g, to, ' class="say"') : ''}${sw(g, '/jobs')}</div><div class="x"><div>${inner(g, to)}</div></div><div class="t"><strong>${esc(g.name)}</strong><p>${esc(g.what ?? g.jobs.find(j => j.does)?.does)}</p></div></div></div></article>`;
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
          `<a class="b${g.off ? ' off' : ''}" ${attrs(g)} data-at="${at}"${gone(at < cap)} href="${url('/jobs', { o: g.id })}" data-open="${esc(g.id)}">${app(g)}<span>${esc(g.name).replace(/([a-z])(?=[A-Z])/g, '$1<wbr>')}</span></a>`,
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
  const msg = bad ? `못 냈어요. ${c.result}` : lost ? '결과를 받지 못했어요. 제출됐는지 확인한 뒤 다시 내 주세요' : '';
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
export function sheet(db, g, q, now, path) {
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
const dialog = (g, s, open) =>
  `<dialog ${open ? 'id="sheet" ' : ''}data-o="${esc(g?.id)}" class="${s.cls}" style="--h:${s.h}" aria-labelledby="sheet-name"${open ? ' open' : ''}>${s.html}`;
export const sheets = (db, list, now, path) =>
  list.map(g => `${dialog(g, sheet(db, g, new URLSearchParams(), now, path))}</dialog>`).join(''); // 누르면 바로 열리게 미리 받아 두는 상세들
export function page(db, jobs, tiles, now, path, q, undo, grid = []) {
  // undo: 방금 누른 명령들. grid: 작업 화면의 [칸, 줄]
  const names = labels(db),
    folder = names.get('folder') ?? '폴더',
    list = groups(jobs, tiles, now, names),
    g = list.find(x => x.id === q.get('o')),
    t = today(db, list, now),
    k = +(path === '/jobs'),
    b = board(db, list, now, grid, folder),
    fit = grid[0] ? ` data-fit style="--c:${grid[0]};--n:${grid[1]}"` : '',
    s = g && sheet(db, g, q, now, path);
  const cmds = undo.map(c => ({ ...c, j: jobs.find(j => j.id === c.job) })),
    left = cmds.filter(c => !c.done || c.j?.wait),
    no = cmds.find(c => c.done && c.result !== 'ok'),
    c0 = cmds[0],
    home = c0 && list.find(x => x.jobs.some(j => j.id === c0.job)),
    what = home && (cmds.length > 1 || (home.of && home.solo)) ? home.name : (c0?.j?.name ?? '');
  const toast = !c0
    ? ''
    : `<div class="toast" role="status" data-k="${cmds.map(c => c.id).join()}${left.length ? '' : '!'}"${left.length ? ' data-wait' : ''}>${esc(no ? `${what} 바꾸지 못했어요. ${no.result}` : `${what} ${left.length ? { start: '켜는 중', stop: '끄는 중', delete: '지우는 중' }[c0.verb] : { start: '켰어요', stop: '껐어요', delete: '지웠어요' }[c0.verb]}`)}${c0.verb !== 'delete' && !no ? `<form method="post" action="/do">${cmds.map(c => hidden({ job: c.job })).join('')}${hidden({ verb: c0.verb === 'stop' ? 'start' : 'stop', undo: 1 })}<button>되돌리기</button></form>` : ''}</div>`;
  const asked = g && helper(db, g.jobs) && talk(db, g.id, 5).some(c => waits(c, now)),
    busy = s?.html.includes('data-busy');
  const poll = left.length ? 2 : busy || asked ? 3 : 0;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0a0a0b">${poll ? `<noscript><meta http-equiv="refresh" content="${poll}"></noscript>` : ''}<title>${esc(g ? g.name : k ? '작업' : '피드')} · Agent Office</title><link rel="preload" href="/pretendard.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/app.css?v=${V}"><script type="module" src="/app.js?v=${V}"></script></head><body data-v="${V}" data-now="${now}" data-poll="${poll}" data-path="${path}">
<main><header><h1>Agent Office</h1>${pill(db, list, now)}<div id="zoom" role="group" aria-label="한 화면에 보이는 작업 수" hidden><button data-z="1" aria-label="작게, 더 많이 보기">${ic('minus')}</button><input type="range" min="0" step="1" aria-label="카드 크기"><button data-z="-1" aria-label="크게, 적게 보기">${ic('plus')}</button><output></output></div><div class="seg" role="tablist" aria-label="화면" data-at="${k}"><a href="/" id="t0" aria-selected="${!k}" role="tab">피드</a><a href="/jobs" id="t1" aria-selected="${!!k}" role="tab">작업</a></div></header>
<section id="today" class="board" style="--rows:${t.rows}" aria-label="피드"${k ? ' hidden' : ''}>${t.html}</section>
<section id="jobs" class="ctl" aria-label="작업" data-kinds="${b.kinds}" data-on="${b.on}"${fit}${k ? '' : ' hidden'}>${b.html}</section></main>
<dialog id="folder" aria-labelledby="folder-name"${k && !g && q.get('f') ? ' open' : ''}><div class="apps"><h2 id="folder-name" tabindex="-1" autofocus>${rename('folder', folder, '폴더')}</h2><a class="shut" href="/jobs" aria-label="닫기">${ic('x-circle')}</a>${b.inside}</div></dialog>
${g ? `${dialog(g, s, true)}${toast}</dialog>` : `<dialog id="sheet" aria-labelledby="sheet-name"></dialog>${toast}`}</body></html>`;
}
