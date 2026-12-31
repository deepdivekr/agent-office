// Agent Office의 디자인 규칙 가운데 기계가 볼 수 있는 것. AI가 칸을 저장할 때마다 여기를 지난다. 까닭은 guide.md에 있다.
import { readFileSync } from 'node:fs';
import { CATS } from './page.mjs';
const UI = /^(caret-|minus$|plus$|x-circle$|check-circle$|circle-notch$|pencil-simple$|paper-plane-right$|siren$)/; // 화면의 버튼이 쓰는 그림
export const ICONS = [...readFileSync(new URL('./assets/icons.svg', import.meta.url), 'utf8').matchAll(/id="([\w-]+)"/g)]
  .map(m => m[1])
  .filter(n => !UI.test(n));
export const COLORS = [
  '#58b4ff',
  '#ff7d66',
  '#55d6a4',
  '#cf92ff',
  '#ffc48a',
  '#8794ff',
  '#4fd3e2',
  '#ff9fb0',
  '#b7d65c',
  '#f2a6e0',
  '#ffa05c',
  '#79c7ff',
  '#8fd0c4',
  '#ffd08a',
  '#ffb1a1',
  '#a8b0c0',
];
const TOOL = /^(codex|claude|chatgpt|gemini|cron|crontab|systemd|docker|launchd|chrome|python|node|bash|n8n)( |$)/i,
  WHEN = /매일|매시|매주|평일|\d+(분|시간)마다|\d{1,2}:\d{2}|every (day|hour|\d)/i,
  HANDLE = /(^|\s)@[\w.]{2,}/,
  FILE = /[/\\_]|\.(sh|py|m?js|ts|rb|service|timer|plist|exe)\b/i;
export const SECRET =
  /(^|[/\\])\.(ssh|gnupg|aws|kube|docker)([/\\]|$)|(^|[/\\])\.env|credential|secret|passw|token|cookie|id_(rsa|ed25519)|\.(pem|key|p12|kdbx)$/i;
const re = s => {
  try {
    return new RegExp(s);
  } catch {
    return null;
  }
};
// MCP로 넣을 수 있는 항목은 이것뿐이다. 명령을 돌리는 규칙(state·gauge·daily·actions)과 DB 조회(sqlite)는 config.json을 사용자가 직접 고칠 때만 쓸 수 있다
export const CARD_KEYS = ['id', 'name', 'what', 'cat', 'icon', 'h', 'small', 'kind', 'heads', 'num'],
  NUM_KEYS = ['last', 'sum', 'unit', 'sub'],
  RULE_KEYS = ['log', 'file', 'ok', 'bad', 'say', 'why'],
  JOB_KEYS = ['name', 'does', ...RULE_KEYS, 'idle', 'grace', 'warn', 'part', 'by', 'feed'],
  FEED_KEYS = ['files', 'match', 'daily', 'unit', 'user', 'rows', 'id', 'at', 'title', 'text'];
export const only = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] != null).map(k => [k, o[k]]));
export const extra = (o, keys, at) =>
  Object.keys(o ?? {})
    .filter(k => !keys.includes(k))
    .map(k => `${at}: "${k}"는 여기로 넣을 수 없는 항목이다`);
const text = (o, keys, no) => {
    for (const k of keys) if (o[k] != null && typeof o[k] !== 'string') no.push(`${k}는 글이어야 한다`);
  },
  flag = (o, keys, no) => {
    for (const k of keys) if (o[k] != null && typeof o[k] !== 'boolean') no.push(`${k}는 true나 false`);
  };
export function checkCard(c, others = []) {
  // [고쳐야 저장되는 것, 알아 둘 것]
  const no = [],
    hint = [],
    len = s => [...String(s ?? '')].length;
  text(c, ['id', 'name', 'what', 'cat', 'icon', 'h', 'kind', 'heads'], no);
  flag(c, ['small'], no);
  if (c.num != null) {
    if (typeof c.num !== 'object' || Array.isArray(c.num)) no.push('num은 { last 또는 sum, unit, sub }');
    else text(c.num, NUM_KEYS, no);
  }
  if (c.jobs != null && !Array.isArray(c.jobs)) no.push('jobs는 목록이어야 한다');
  if (no.length) return [no, hint];
  if (!/^[\w가-힣-]{1,40}$/.test(c.id ?? '')) no.push('id는 글자·숫자·-로 40자까지');
  if (!c.name || len(c.name) > 14) no.push('name은 사용자가 부르는 이름으로 14자까지');
  else if (FILE.test(c.name)) no.push(`name "${c.name}"은 파일 이름이다. 무엇을 하는 일인지로 짓는다`);
  else if (TOOL.test(c.name)) no.push(`name "${c.name}"은 돌리는 도구다. 무엇에 관한 일인지로 짓는다`);
  if (!c.what || len(c.what) > 20) no.push('what은 하는 일 한마디, 20자까지(17자 안쪽이 좋다)');
  else if (WHEN.test(c.what)) no.push('what에 일정을 적지 않는다. 일정은 화면이 따로 보여 준다');
  if (HANDLE.test(`${c.name} ${c.what}`)) no.push('다른 사람의 계정 이름을 적지 않는다');
  if (!CATS.includes(c.cat)) no.push(`cat은 ${CATS.join(', ')} 가운데 하나`);
  if (!ICONS.includes(c.icon)) no.push(`icon "${c.icon}"은 없다. 쓸 수 있는 것: ${ICONS.join(', ')}`);
  const same = others.find(o => o.icon === c.icon);
  if (same) hint.push(`아이콘 ${c.icon}은 "${same.name}"도 쓴다. 칸마다 다르게 고른다`);
  if (c.h && !/^#[\da-f]{6}$/i.test(c.h)) no.push('h는 #rrggbb');
  if (c.kind && !['news', 'number', 'paper'].includes(c.kind)) no.push('kind는 news, number, paper 가운데 하나(없어도 된다)');
  if (c.kind === 'news' && !re(c.heads || '(')) no.push('kind가 news면 heads(제목과 한 줄을 읽는 정규식)가 필요하다');
  if (c.kind === 'number' && !(c.num && (re(c.num.last ?? '(') || re(c.num.sum ?? '('))))
    no.push('kind가 number면 num.last나 num.sum(숫자를 읽는 정규식)이 필요하다');
  if (!c.jobs?.length) no.push('jobs가 비어 있다. 칸을 없애려면 remove에 id를 적는다');
  return [no, hint];
}
export function checkJob(j) {
  const no = [],
    hint = [],
    f = j.feed;
  text(j, ['name', 'does', 'log', 'file', 'ok', 'bad', 'idle', 'warn', 'part', 'by'], no);
  if (j.grace != null && !(Number.isInteger(j.grace) && j.grace >= 0 && j.grace <= 864000)) no.push('grace는 0 이상의 정수(초)');
  for (const k of ['say', 'why'])
    if (j[k] != null && !(Array.isArray(j[k]) && j[k].every(p => Array.isArray(p) && p.every(x => typeof x === 'string'))))
      no.push(`${k}는 [정규식, 글] 쌍의 목록`);
  if (f != null) {
    const mode = typeof f === 'object' && !Array.isArray(f) ? ['files', 'unit', 'rows'].filter(k => f[k] != null) : [];
    if (mode.length !== 1) no.push('feed는 files, unit, rows 가운데 하나만 적는다');
    else {
      text(f, ['files', 'unit', 'rows', 'match', 'id', 'at', 'title', 'text'], no);
      flag(f, ['daily', 'user'], no);
      if (mode[0] !== 'rows' && !(typeof f.match === 'string' && re(f.match))) no.push('feed의 match(정규식)가 필요하다');
      if (f.unit && typeof f.match === 'string' && !/\((?!\?)/.test(f.match))
        no.push('feed.unit의 match에는 올릴 글을 감싼 괄호가 있어야 한다');
    }
  }
  if (no.length) return [no, hint];
  if (!j.name) no.push('name이 없다');
  else if (FILE.test(j.name)) no.push(`name "${j.name}"은 파일 이름이다`);
  else if ([...j.name].length > 24) no.push('name은 24자까지');
  if (HANDLE.test(`${j.name} ${j.does ?? ''}`)) no.push('다른 사람의 계정 이름을 적지 않는다');
  for (const k of ['ok', 'bad']) if (j[k] != null && (!re(j[k]) || re(j[k]).test(''))) no.push(`${k}가 정규식이 아니거나 빈 줄에도 걸린다`);
  for (const k of ['say', 'why'])
    for (const p of j[k] ?? []) {
      if (!Array.isArray(p) || p.length !== 2 || !re(p[0]) || re(p[0]).test(''))
        no.push(`${k}는 [정규식, 글] 쌍의 목록이고, 정규식은 빈 줄에 걸리지 않아야 한다`);
      else if (/(니다|어요|아요|해요)[.!]?$/.test(p[1])) hint.push(`${k} "${p[1]}": "~함"으로 짧게 끝낸다`);
    }
  for (const p of [j.log, j.file, j.feed?.files, j.feed?.rows])
    if (p && (!/^(\/|~\/|[A-Za-z]:\\)/.test(p) || SECRET.test(p))) no.push(`${p}: 전체 경로로 적고, 비밀이 든 파일은 쓰지 않는다`);
  return [no, hint];
}
// AI에게 보내는 명령과 로그에서 비밀로 보이는 것을 지운다
export const mask = s =>
  String(s ?? '')
    .replace(/\b\d{6,12}:[\w-]{30,}/g, '***')
    .replace(
      /((?:[\w-]*(?:key|token|secret|passw(?:or)?d|pwd|cookie|authorization)[\w-]*)["']?\s*[=:\s]\s*["']?(?:bearer\s+)?)[^\s"'&]{4,}/gi,
      '$1***',
    )
    .replace(/(:\/\/[^/\s:@]+:)[^@\s]+@/g, '$1***@')
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, '***');
