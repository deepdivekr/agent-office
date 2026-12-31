// 붙들기: 가짜 Claude(줄로 말을 받고 묻고 기다리는 것까지 흉내낸다)를 살려 두고 화면에서 보낸 말과 누른 버튼을 그대로 흘려 본다
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOME = mkdtempSync(`${tmpdir()}/hold-`),
  STATE = `${HOME}/state`,
  REPLY = fileURLToPath(new URL('../chats/reply.mjs', import.meta.url)),
  ENV = {
    PATH: `${process.execPath.replace(/\/node$/, '')}:/usr/bin:/bin`,
    HOME,
    AGENT_OFFICE_HOME: STATE,
    CODEX_HOME: `${HOME}/codex`,
  };
mkdirSync(`${HOME}/.local/bin`, { recursive: true });
mkdirSync(STATE, { recursive: true });
writeFileSync(
  `${HOME}/.local/bin/claude`,
  `#!/usr/bin/env node
const fs = require('fs'), log = s => fs.appendFileSync('${HOME}/log', s + '\\n');
log('start ' + process.argv.slice(2).join(' '));
const at = process.argv.findIndex(a => a === '--session-id' || a === '--resume'), sid = process.argv[at + 1];
const out = o => fs.writeSync(1, JSON.stringify({ ...o, session_id: sid, timestamp: new Date().toISOString() }) + '\\n');
const say = s => out({ type: 'assistant', message: { content: [{ type: 'text', text: s }] } }), end = (o = {}) => out({ type: 'result', subtype: 'success', is_error: false, ...o });
const ask = (id, tool_name, input) => out({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, input } });
let n = 0, busy = '', rest = '', web = 0;
const on = d => {
  if (d.type === 'user') {
    const t = d.message.content.at(-1).text;
    log('user ' + t);
    if (busy) { say('바꿨습니다: ' + t); busy = ''; return end(); }
    out({ type: 'system', subtype: 'init' });
    n++;
    if (/명령/.test(t)) return ask('r' + n, 'Bash', { command: 'touch ' + '${HOME}/' + 'made' + n });
    if (/몰래/.test(t)) return ask('r' + n, 'Write', { file_path: '/etc/x' });
    if (/웹/.test(t)) return ask('w' + ++web, 'WebSearch', { query: '날씨' });
    if (/골라/.test(t)) return ask('q' + n, 'AskUserQuestion', { questions: [{ question: '무슨 색?', header: '색', options: [{ label: '빨강', description: '따뜻함' }, { label: '파랑' }] }, ...(/둘/.test(t) ? [{ question: '크기?', header: '크기', multiSelect: true, options: [{ label: '큼' }, { label: '작음' }] }] : [])] });
    if (/오래/.test(t)) { busy = t; return say('시작합니다'); }
    if (/뒤에서/.test(t)) {
      out({ type: 'system', subtype: 'background_tasks_changed', tasks: [{}] }); say('뒤에서 돌립니다'); end();
      return setTimeout(() => { out({ type: 'system', subtype: 'background_tasks_changed', tasks: [] }); out({ type: 'system', subtype: 'init' }); say('뒤의 일이 끝났습니다'); end(); }, 3000);
    }
    say(n + '번째: ' + t); end();
  }
  if (d.type === 'control_response') {
    const r = d.response.response, id = d.response.request_id;
    log('answer ' + id + ' ' + r.behavior);
    if (id[0] === 'w' && r.behavior === 'allow' && web < 3) return ask('w' + ++web, 'WebSearch', { query: '날씨 ' + web });
    say(r.behavior === 'deny' ? '안 했습니다: ' + r.message : r.updatedInput.answers ? '골랐습니다 ' + JSON.stringify(r.updatedInput.answers) : '했습니다 ' + (r.updatedInput.command ?? '')); end();
  }
  if (d.type === 'control_request' && d.request.subtype === 'interrupt') { log('interrupt'); busy = ''; out({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_tools' }); }
};
process.stdin.on('data', b => { rest += b; const l = rest.split('\\n'); rest = l.pop(); l.filter(Boolean).forEach(x => on(JSON.parse(x))); });
`,
  { mode: 0o755 },
);
Object.assign(process.env, ENV);
const { chats, chatOf, HOME: TALK } = await import('../chats/talk.mjs'),
  { drop, kept, locked } = await import('../chats/hold.mjs'),
  { plan, sweep } = await import('../chats/sweep.mjs'),
  { blocked, quiz } = await import('../chats/rooms.mjs');

const wait = ms => new Promise(r => setTimeout(r, ms)),
  log = () => (existsSync(`${HOME}/log`) ? readFileSync(`${HOME}/log`, 'utf8') : ''),
  starts = () =>
    log()
      .split('\n')
      .filter(l => l.startsWith('start')).length,
  go = q =>
    new Promise(ok => {
      const p = spawn(process.execPath, ['--no-warnings', REPLY], { env: ENV, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      for (const s of [p.stdout, p.stderr]) s.on('data', b => (out += b));
      p.on('exit', c => ok([c, out.trim()]));
      p.stdin.end(JSON.stringify({ who: 'claude-code', ...q }));
    }),
  mine = key => JSON.parse(readFileSync(`${STATE}/made.json`, 'utf8')).made[key],
  dir = id => `${TALK}/${id}`,
  until = async f => {
    for (let i = 0; i < 100 && !f(); i++) await wait(100);
    assert.ok(f());
  };
let key = 1798420000;
const open = async text => {
  const chat = `n${++key}`,
    r = await go({ chat, text });
  return { chat, r, id: mine(chat) };
};
after(async () => {
  for (const c of chats()) drop(dir(c.id));
  rmSync(HOME, { recursive: true });
});

test('이어 말하면 살아 있는 Claude가 바로 받고, 죽었거나 내렸으면 같은 세션을 다시 연다', async () => {
  const { chat, r, id } = await open('안녕');
  assert.deepEqual(r, [0, 'Claude · 안녕: 1번째: 안녕']);
  const { pid } = kept(dir(id));
  assert.deepEqual(await go({ chat, text: '또' }), [0, 'Claude · 안녕: 2번째: 또']);
  assert.equal(kept(dir(id)).pid, pid);
  assert.equal(starts(), 1);
  assert.deepEqual(
    chatOf(id).turns.map(t => t.items.map(i => i.text).join()),
    ['1번째: 안녕', '2번째: 또'],
  ); // 한 파일에 이어 적혀도 차례가 섞이지 않는다
  process.kill(-pid, 'SIGKILL');
  await until(() => !kept(dir(id)));
  assert.deepEqual(await go({ chat, text: '셋' }), [0, 'Claude · 안녕: 1번째: 셋']);
  assert.match(log(), new RegExp(`start -p --resume ${chatOf(id).turns[0].session} .*--permission-prompt-tool stdio`));
  assert.equal(chatOf(id).turns.length, 3);
  drop(dir(id));
  assert.equal(chatOf(id).turns[2].error, null);
});
test('명령은 묻고 기다린다. 허락하면 그것만 그 자리에서, 거절하면 하지 않는다. 지난 버튼은 듣지 않는다', async () => {
  const { chat, r, id } = await open('명령 하나');
  assert.deepEqual(r, [0, '허락을 기다립니다']);
  const w = blocked(chatOf(id).turns[0], '', String);
  assert.deepEqual([w.length, w[0].ok, w[0].wait, w[0].what], [1, true, true, `touch ${HOME}/made1`]);
  assert.match((await go({ chat, press: 'ok:1.5' })).join(), /이미 지난 허락/);
  assert.deepEqual(await go({ chat, press: 'ok:1.0' }), [0, `Claude · 명령 하나: 했습니다 touch ${HOME}/made1`]);
  assert.match((await go({ chat, press: 'ok:1.0' })).join(), /이미 지난 허락/);
  await go({ chat, text: '명령 둘' });
  assert.match((await go({ chat, press: 'no:2.0' })).join(), /안 했습니다: 사용자가 허락하지 않았습니다/);
  // 허락 대신 다른 말을 하면 그 일은 하지 않는 것으로 하고 말을 따른다
  await go({ chat, text: '명령 셋' });
  const said = await go({ chat, text: '그만두고 이것부터', over: true });
  assert.equal(said[0], 0);
  assert.match(log(), /answer r3 deny\nuser 그만두고 이것부터/);
  assert.deepEqual(
    chatOf(id).turns.map(t => t.asks.map(a => a.state).join()),
    ['yes', 'no', 'no', ''],
  );
  assert.equal(starts(), 3);
});
test('화면에서 허락할 수 없는 일은 기다리지 않고, 웹은 한 번 허락하면 이번 답 동안만 이어진다', async () => {
  const a = await open('몰래');
  assert.match(a.r.join(), /^0,.*안 했습니다: 이 일은 여기서 허락할 수 없습니다/);
  assert.deepEqual(
    blocked(chatOf(a.id).turns[0], '', String).map(x => [x.ok, x.wait]),
    [[false, false]],
  );
  const b = await open('웹');
  assert.equal(b.r[1], '허락을 기다립니다');
  assert.match((await go({ chat: b.chat, press: 'ok:1.0' })).join(), /했습니다/);
  assert.deepEqual(
    chatOf(b.id).turns[0].asks.map(x => x.state),
    ['yes', 'yes', 'yes'],
  );
  assert.equal((await go({ chat: b.chat, text: '웹 또' }))[1], '허락을 기다립니다');
});
test('고르기: 버튼으로 고르거나 그냥 적는다', async () => {
  const { chat, r, id } = await open('둘 골라');
  assert.equal(r[1], '고르기를 기다립니다');
  const z = quiz(chatOf(id).turns[0], String);
  assert.deepEqual([z.id, z.list.length, z.list[0].opts[0], z.list[1].multi], ['1.0', 2, { name: '빨강', say: '따뜻함' }, true]);
  assert.match((await go({ chat, press: 'pick:1.0', picks: ['', ''] })).join(), /^1,고른 것이 없습니다/);
  assert.match(
    (await go({ chat, press: 'pick:1.0', picks: ['빨강', '큼, 작음'] })).join(),
    /골랐습니다 \{"무슨 색\?":"빨강","크기\?":"큼, 작음"\}/,
  );
  assert.match((await go({ chat, press: 'pick:1.0', picks: ['빨강'] })).join(), /^1,이미 지난 물음/);
  await go({ chat, text: '하나 골라' });
  assert.match((await go({ chat, text: '초록' })).join(), /골랐습니다 \{"무슨 색\?":"초록"\}/);
});
test('일하는 도중에 한 말은 하던 일에 들어가고, 멈추면 Claude는 남는다', async () => {
  const chat = `n${++key}`,
    first = go({ chat, text: '오래 걸리는 일' });
  await until(() => log().includes('user 오래 걸리는 일'));
  const [code, out] = await go({ chat, text: '방향을 바꿔', over: true }),
    id = mine(chat);
  assert.deepEqual([code, out.endsWith('바꿨습니다: 방향을 바꿔')], [0, true]);
  assert.equal((await first)[0], 0);
  assert.deepEqual(
    chatOf(id).turns.map(t => [t.done, t.error]),
    [
      [true, null],
      [true, null],
    ],
  );
  const { pid } = kept(dir(id)),
    long = go({ chat, text: '오래 또' });
  await until(() => log().includes('user 오래 또'));
  await until(() => chatOf(id).running);
  assert.deepEqual(await go({ chat, press: 'stop' }), [0, '멈췄습니다']);
  assert.match((await long).join(), /^1,.*멈/);
  assert.equal(kept(dir(id)).pid, pid);
  assert.match((await go({ chat, text: '다음' })).join(), /번째: 다음/);
});
test('뒤에서 돌던 일이 끝나 스스로 한 말도 그 답에 이어 붙는다', async () => {
  const { r, id } = await open('뒤에서 해');
  assert.match(r[1], /뒤에서 돌립니다/);
  assert.equal(chatOf(id).turns[0].tasks, 1);
  await until(() => chatOf(id).turns[0].items.length === 2);
  assert.deepEqual([chatOf(id).turns[0].tasks, chatOf(id).turns[0].done], [0, true]);
});
test('청소: 쉬면 2분, 기다리면 10분, 뒤에서 일이 돌면 30분, 앱이 열면 바로', async () => {
  const c = (t, sec) => [{ turns: [{ sign: 0, ...t }] }, sec * 1000];
  assert.deepEqual(
    [
      plan(...c({}, 119)),
      plan(...c({}, 121)),
      plan(...c({ tasks: 1 }, 1700)),
      plan(...c({ tasks: 1 }, 1801)),
      plan(...c({ running: true }, 9999)),
      plan(...c({ running: true, pending: [{}] }, 599)),
      plan(...c({ running: true, pending: [{}] }, 601)),
      plan(...c({}, 1), true),
      plan(...c({ running: true }, 1), true),
    ],
    ['', 'drop', '', 'drop', '', '', 'late', 'drop', ''],
  );
  for (const x of chats()) drop(dir(x.id));
  const a = await open('쉬는 대화'),
    b = await open('명령 기다림');
  assert.deepEqual(sweep(), []);
  assert.deepEqual(sweep(Date.now() + 130e3), [`drop ${a.id}`]);
  assert.equal(kept(dir(a.id)), null);
  assert.deepEqual(sweep(Date.now() + 610e3), [`late ${b.id}`]);
  await until(() => chatOf(b.id).turns[0].done);
  // 버튼은 남아 있고, 뒤늦게 눌러도 보이는 그 명령을 한 번 실행하고 결과를 건넨다
  const w = blocked(chatOf(b.id).turns[0], '', String);
  assert.deepEqual([w.length, w[0].ok, w[0].wait], [1, true, false]);
  assert.deepEqual(sweep(Date.now() + 130e3), [`drop ${b.id}`]);
  assert.equal((await go({ chat: b.chat, press: 'ok:1.0' }))[0], 0);
  assert.ok(existsSync(`${HOME}/made1`));
  assert.match((await go({ chat: b.chat, press: 'ok:1.0' })).join(), /이미/);
});
test('자물쇠: 한 번에 하나만, 끝나면 풀린다', () => {
  const d = `${HOME}/lock`;
  mkdirSync(d);
  assert.equal(
    locked(d, () => existsSync(`${d}/hold.lock`)),
    true,
  );
  assert.throws(() => locked(d, () => assert.fail('x')));
  assert.ok(!existsSync(`${d}/hold.lock`));
});
test('hold.off 파일이 있으면 붙들지 않는다', async () => {
  appendFileSync(`${STATE}/hold.off`, '');
  const chat = `n${++key}`,
    p = go({ chat, text: '안녕' }); // 가짜 Claude는 줄로 된 말만 알아들어 답하지 않는다. 띄운 옵션만 본다
  await p;
  assert.ok(!existsSync(`${dir(mine(chat))}/hold.json`));
  assert.ok(
    !log()
      .split('\n')
      .findLast(l => l.startsWith('start'))
      .includes('--permission-prompt-tool'),
  );
});
