import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RAN } from '../chats/rooms.mjs';
import { WHERE } from '../chats/apps.mjs';
import { judge, once, point } from '../chats/reply.mjs';
const REPLY = fileURLToPath(new URL('../chats/reply.mjs', import.meta.url));
const chat = (n = 2, more) => ({ turns: [{ n: 1 }, { n, running: false, ...more }] }),
  list = [
    { what: 'ls', cmd: 'ls', ok: true },
    { what: '웹에서 찾기: 날씨', rule: 'WebSearch', ok: true },
    { what: 'Edit /etc/x', ok: false },
  ];

test('허락: 마지막 답이 바란 그 일만. 명령은 여기서 돌리고, 웹은 그 규칙 하나만 이번에', () => {
  assert.deepEqual(judge('ok:2.0', chat(), list), { cmd: 'ls' });
  assert.deepEqual(judge('ok:2.1', chat(), list), { text: '이번 한 번만 허락합니다. 웹에서 찾기: 날씨', allow: ['WebSearch'] });
});
test('지난 허락, 도는 중인 대화, 없는 번호, 허락할 수 없는 일, 이상한 글은 실행하지 않는다', () => {
  for (const [p, c] of [
    ['ok:1.0', chat()],
    ['ok:2.0', chat(3)],
    ['ok:2.0', chat(2, { running: true })],
    ['ok:2.7', chat()],
    ['ok:2.0', undefined],
    ['ok:2', chat()],
    ['x', chat()],
  ])
    assert.equal(judge(p, c, list).bad, '이미 지난 허락 요청입니다', p);
  assert.equal(judge('ok:2.2', chat(), list).bad, '여기서 허락할 수 없는 일입니다');
});
test('거절은 하지 말라는 말만 보낸다', () => {
  const r = judge('no:2.0', chat(), list);
  assert.match(r.text, /^허락하지 않습니다\. 이것은 하지 마세요: ls\n/);
  assert.equal(r.cmd, undefined);
  assert.equal(r.allow, undefined);
  assert.match(judge('no:2.2', chat(), list).text, /Edit/);
});
test('명령은 그 폴더에서 그대로 한 번, 결과와 종료 번호를 함께', async () => {
  const d = mkdtempSync(`${tmpdir()}/once-`),
    env = { PATH: process.env.PATH };
  writeFileSync(`${d}/n`, '');
  const r = await once(`echo x >> n; cat n | wc -l; echo "a  'b' $HOME" >&2; exit 3`, d, env);
  assert.ok(r.startsWith(`${RAN}\n\n$ echo x >> n;`));
  assert.match(r, /\n\n종료 3\n1\na {2}'b'\n\n이 결과를 보고/);
  assert.equal(readFileSync(`${d}/n`, 'utf8'), 'x\n');
  assert.match(await once('sleep 9', d, env, 1), /종료 124/);
  assert.match(await once('true', d, env), /\(출력 없음\)/);
  assert.match(await once('yes | head -c 20000', d, env), /\(앞부분 생략\)/);
  const t = Date.now();
  await once('sleep 5 & echo 띄움', d, env);
  assert.ok(Date.now() - t < 3000, '뒤에 남은 프로그램을 기다리지 않는다');
  rmSync(d, { recursive: true });
});

test('표시한 곳: 파일의 자리를 번호대로 붙이고, 그림은 네모를 그린 사본을, 영상은 그 장면을 정해진 장수까지 붙인다', () => {
  const d = mkdtempSync(`${tmpdir()}/point-`);
  mkdirSync(`${d}/bin`);
  writeFileSync(`${d}/bin/ffmpeg`, `#!/bin/bash\necho "$*" >> ${d}/args\n[[ "$*" == *bad.png* ]] && exit 1\n: > "\${@: -1}"\n`, {
    mode: 0o755,
  });
  const map = {
      a: { path: '/p/a.png', v: 0 },
      b: { path: '/p/b.mp4', v: 1 },
      w: { path: '/p/표.html', v: 0, w: 1 },
      x: { path: '/p/bad.png', v: 0 },
    },
    marks = [
      { id: 'a', x: 0.3, y: 0.6 },
      { id: 'b', t: 72.3 },
      { id: 'w' },
      { id: '없음', x: 0.1, y: 0.1 },
      { id: 'x', x: 0.5, y: 0.5 },
      { id: 'a' },
      { id: 'a', x: 0.1, y: 0.2 },
      { id: 'a', x: 0.9, y: 0.9 },
    ],
    e = { PATH: `${d}/bin:/usr/bin:/bin` },
    r = point(marks, map, d, 3, e);
  assert.equal(
    r.tail,
    `${WHERE}① /p/a.png (붙인 그림 1: 빨간 네모 자리)\n② /p/b.mp4 (붙인 그림 2: 그 장면)\n③ /p/표.html\n⑤ /p/bad.png\n⑥ /p/a.png\n⑦ /p/a.png (붙인 그림 3: 빨간 네모 자리)\n⑧ /p/a.png`,
  ); // 모르는 번호는 빼고, 그리지 못했거나 자리가 없거나 장수를 넘긴 것은 파일의 자리만
  assert.deepEqual(r.files, [`${d}/0.jpg`, `${d}/1.jpg`, `${d}/6.jpg`]);
  const ran = readFileSync(`${d}/args`, 'utf8').trim().split('\n');
  assert.equal(ran.length, 4); // 페이지와 자리 없는 표시, 장수를 넘긴 것은 그리지 않는다
  assert.match(ran[0], /-i \/p\/a\.png .*drawbox=x=iw\*0\.3-iw\/30:y=ih\*0\.6-iw\/30/);
  assert.match(ran[1], /-ss 72\.3 -i \/p\/b\.mp4 /);
  assert.ok(!ran[1].includes('drawbox'));
  assert.deepEqual(point([{ id: '없음' }], map, d), { tail: '', files: [] });
  rmSync(d, { recursive: true });
});
test('다른 창의 대화에 말하기: 닫힌 대화는 같은 세션으로, 열려 있는 것과 다른 AI는 거절, 넘기기는 새 대화로', () => {
  const home = mkdtempSync('/var/tmp/reply-'),
    state = `${home}/state`,
    work = `${home}/work`,
    book = `${home}/.claude/projects/${work.replace(/[^a-zA-Z0-9]/g, '-')}`,
    iso = ago => new Date(Date.now() - ago * 1000).toISOString();
  const put = (f, s, mode) => {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, s, { mode });
  };
  const line = o => JSON.stringify(o) + '\n',
    record = id =>
      put(
        `${book}/${id}.jsonl`,
        line({ type: 'user', timestamp: iso(90), cwd: work, entrypoint: 'claude-desktop', message: { content: '지붕 색을 정해 줘' } }) +
          line({ type: 'assistant', timestamp: iso(80), message: { content: [{ type: 'text', text: '파랑으로 했습니다' }] } }),
      );
  mkdirSync(work, { recursive: true });
  for (const id of ['A1', 'A2']) record(id);
  put(
    `${home}/.claude/sessions/${process.pid}.json`,
    JSON.stringify({ sessionId: 'A2', status: 'idle', entrypoint: 'claude-desktop', bridgeSessionId: 'session_x' }),
  );
  put(`${state}/quota.json`, '{"at":9e9}'); // 남은 한도를 물으러 가짜 AI를 부르지 않게
  put(`${state}/hold.off`, ''); // 가짜 AI는 글을 다 받고 끝난다. 붙드는 길은 hold.test.mjs에서 본다
  const ai = (body, name) => put(`${home}/.local/bin/${name}`, `#!/bin/bash\n${body}\n`, 0o755);
  ai(
    `echo "$*" >> ${home}/args; cat >> ${home}/words; echo '{"type":"assistant","session_id":"A1","message":{"content":[{"type":"text","text":"네"}]}}'; echo '{"type":"result","is_error":false}'`,
    'claude',
  );
  ai(
    `cat > ${home}/given; echo '{"type":"thread.started","thread_id":"C1"}'; echo '{"type":"item.completed","item":{"type":"agent_message","text":"받았습니다"}}'; echo '{"type":"turn.completed"}'`,
    'codex',
  );
  const env = { PATH: '/usr/bin:/bin', HOME: home, AGENT_OFFICE_HOME: state, CODEX_HOME: `${home}/codex` };
  const go = q => {
    const r = spawnSync(process.execPath, ['--no-warnings', REPLY], {
      input: JSON.stringify(q),
      encoding: 'utf8',
      timeout: 30000,
      env,
    });
    return [r.status, (r.stdout + r.stderr).trim()];
  };
  assert.deepEqual(go({ chat: 'c-A1', who: 'claude-code', text: '빨강으로 바꿔 줘' }), [0, 'Claude · 지붕 색을 정해 줘: 네']);
  assert.match(readFileSync(`${home}/args`, 'utf8'), /^-p --resume A1 --output-format stream-json --verbose\n$/);
  assert.equal(readFileSync(`${home}/words`, 'utf8'), '빨강으로 바꿔 줘'); // 지난 이야기를 다시 보내지 않는다
  assert.match(go({ chat: 'c-A2', who: 'claude-code', text: '응' }).join(), /^1,지금 다른 창에 열려 있는 대화입니다/);
  assert.match(go({ chat: 'c-A1', who: 'codex', text: '응' }).join(), /^1,.*넘기기로/);
  assert.match(go({ chat: 'c-없음', who: 'codex', text: '응' }).join(), /^1,그 대화를 찾지 못했습니다/);
  assert.equal(readFileSync(`${home}/args`, 'utf8').split('\n').length, 2);
  assert.deepEqual(go({ chat: 'n1798420000', from: 'c-A2', who: 'codex', text: '네가 이어서 해' })[0], 0);
  assert.match(
    readFileSync(`${home}/given`, 'utf8'),
    /지붕 색을 정해 줘[\s\S]*파랑으로 했습니다[\s\S]*사용자가 지금 하는 말:\n\n네가 이어서 해$/,
  );
  // 폴더를 고른 새 대화: 화면이 준 이름을 이 컴퓨터가 적어 둔 폴더로 바꾼다. 모르는 이름은 거절
  mkdirSync(`${work}/.git`);
  const seen = JSON.parse(
    spawnSync(process.execPath, ['--no-warnings', REPLY.replace('reply.mjs', 'rooms.mjs')], {
      input: JSON.stringify({ folders: [], groups: [{ name: '집', folders: ['work'] }] }),
      encoding: 'utf8',
      env,
    }).stdout,
  );
  assert.deepEqual([seen.dirs, seen.kinds[0]], [['work'], ['집', ['work']]]);
  assert.deepEqual(
    seen.rooms.filter(r => r.dir === 'work').map(r => [r.kind, r.sub]),
    seen.rooms.map(() => ['집', 'work']),
  );
  assert.ok(!JSON.stringify(seen).includes(home), '이 컴퓨터의 경로는 화면으로 가지 않는다');
  ai(`pwd > ${home}/at; cat > /dev/null; echo '{"type":"thread.started","thread_id":"C2"}'; echo '{"type":"turn.completed"}'`, 'codex');
  assert.equal(go({ chat: 'n1798420001', dir: 'work', who: 'codex', text: '여기서 해' })[0], 0);
  assert.equal(readFileSync(`${home}/at`, 'utf8').trim(), work);
  assert.equal(go({ chat: 'n1798420002', who: 'codex', text: '폴더 없이' })[0], 0);
  assert.equal(readFileSync(`${home}/at`, 'utf8').trim(), `${state}/ask`);
  assert.match(go({ chat: 'n1798420003', dir: '../..', who: 'codex', text: '응' }).join(), /^1,그 폴더를 찾지 못했습니다/);
  // 세션을 못 열어도 앱의 대화를 갈라내지 않는다. 오류를 그대로 보인다
  ai(`cat > /dev/null; echo "$*" >> ${home}/args; echo 'No conversation found with session ID: A1' >&2; exit 1`, 'claude');
  assert.equal(go({ chat: 'c-A1', who: 'claude-code', text: '응' })[0], 1);
  assert.equal(readFileSync(`${home}/args`, 'utf8').split('\n').length, 3);
  rmSync(home, { recursive: true });
});
