import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import test, { after } from 'node:test';
const T = mkdtempSync(`${tmpdir()}/talk-`);
Object.assign(process.env, { AGENT_OFFICE_HOME: `${T}/state`, CODEX_HOME: `${T}/codex-home` });
after(() => rmSync(T, { recursive: true, force: true }));
const { answer, asks, chatOf, chats, doing, drawn, env, halt, hide, lingers, newChat, photo, removeChat, send, told } =
  await import('../chats/talk.mjs');
const { born } = await import('../chats/hold.mjs');
const fake = (name, body) => {
    writeFileSync(`${T}/${name}`, `#!/bin/bash\n${body}\n`);
    chmodSync(`${T}/${name}`, 0o755);
  },
  E = { ...env({ PATH: '/usr/bin:/bin' }), PATH: `${T}:/usr/bin:/bin` },
  read = f => readFileSync(f, 'utf8'),
  wait = ms => new Promise(r => setTimeout(r, ms));
const end = async id => {
  for (let i = 0; i < 300; i++) {
    const t = chatOf(id).turns.at(-1);
    if (!t.running) return t;
    await wait(50);
  }
  throw new Error('안 끝남');
};
const until = async f => {
  for (let i = 0; i < 300 && !f(); i++) await wait(50);
  assert.ok(f());
};
// 받은 옵션과 글을 그대로 되돌려 말하는 가짜 AI
fake(
  'claude',
  `w=$(cat | tr '\\n' '~' | sed 's/"/ /g'); s=S1; echo '{"type":"user","message":{"content":"큰 결과"}}'; echo "{\\"type\\":\\"assistant\\",\\"session_id\\":\\"$s\\",\\"message\\":{\\"content\\":[{\\"type\\":\\"tool_use\\",\\"name\\":\\"Edit\\",\\"input\\":{\\"file_path\\":\\"/x/a.js\\"}},{\\"type\\":\\"text\\",\\"text\\":\\"[$(echo "$*" | tr -d '"')] $w\\"}]}}"; echo '{"type":"result","is_error":false,"permission_denials":[{"tool_name":"Bash","tool_input":{"command":"ls"}}]}'`,
);
fake(
  'codex',
  `w=$(cat | tr '\\n' '~' | sed 's/"/ /g'); echo '{"type":"thread.started","thread_id":"C1"}'; echo '{"type":"item.completed","item":{"type":"file_change","changes":[{"path":"/x/b.js"}]}}'; echo "{\\"type\\":\\"item.completed\\",\\"item\\":{\\"type\\":\\"agent_message\\",\\"text\\":\\"[$*] $w\\"}}"; echo '{"type":"turn.completed"}'`,
);
const say = t => t.items.find(i => i.kind === 'text').text;

test('새 대화, 이어서, 다른 AI에게 넘기기, 다시 돌아오기', async () => {
  const id = newChat(T, '지붕 고치기\n둘째 줄');
  assert.equal(chatOf(id).title, '지붕 고치기');
  send(id, 'claude-code', '하나', [], E);
  let t = await end(id);
  assert.match(say(t), /^\[-p --session-id [0-9a-f-]{36} --output-format stream-json --verbose\] 하나$/);
  assert.equal(t.session, 'S1');
  assert.deepEqual([t.done, t.error, t.wants.length, t.items[0]], [true, null, 1, { kind: 'diff', file: '/x/a.js' }]);
  send(id, 'claude-code', '둘', ['WebSearch'], E);
  t = await end(id);
  assert.match(say(t), /^\[-p --resume S1 --output-format stream-json --verbose --allowedTools WebSearch\] 둘$/);
  send(id, 'claude-code', '셋', [], E);
  t = await end(id);
  assert.ok(!say(t).includes('WebSearch'), '한 번 허락한 것은 다음 말로 이어지지 않는다');
  send(id, 'codex', '넷', [], E);
  t = await end(id);
  assert.match(say(t), /^\[exec --sandbox workspace-write --skip-git-repo-check --json -\] 아래는 이 대화에서/);
  for (const x of ['하나', '셋', '고친 파일 /x/a.js', '사용자가 지금 하는 말:~~넷']) assert.ok(say(t).includes(x), x);
  assert.deepEqual(t.items[0], { kind: 'diff', file: '/x/b.js' });
  send(id, 'codex', '다섯', [], E);
  t = await end(id);
  assert.match(say(t), /^\[exec --sandbox workspace-write resume C1 --skip-git-repo-check --json -\] 다섯$/);
  send(id, 'claude-code', '여섯', [], E);
  t = await end(id);
  assert.match(say(t), /--resume S1/);
  assert.ok(
    say(t).includes('참고 자료입니다.~~--- 사용자 ---~넷~') && say(t).includes('--- 사용자 ---~다섯~'),
    '제가 아는 앞부분은 다시 듣지 않는다',
  );
  assert.deepEqual(
    chatOf(id).turns.map(x => x.n),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(chats().length, 1);
  removeChat(id);
  assert.equal(chats().length, 0);
});
test('도는 중에는 또 보내지 못하고, 죽으면 까닭과 함께 끊긴 것이 된다', async () => {
  fake(
    'codex',
    `cat > /dev/null; echo '{"type":"thread.started","thread_id":"C2"}'; echo '{"type":"error","message":"다시 해 보는 중"}'; sleep 2; echo '사용 한도를 넘음' >&2; exit 1`,
  );
  const id = newChat(T, 'x');
  send(id, 'codex', '해 줘', [], E);
  await wait(300);
  assert.equal(chatOf(id).running, true);
  assert.ok(lingers(id, 1));
  assert.throws(() => send(id, 'codex', '또', [], E), /아직 쓰는 중/);
  const t = await end(id);
  assert.deepEqual([t.done, t.error, t.session], [false, '다시 해 보는 중', null]);
  assert.ok(!lingers(id, 1));
  fake('claude', `cat > /dev/null; echo 'Not logged in' >&2; exit 1`);
  send(id, 'claude-code', '네가 해', [], E);
  assert.equal((await end(id)).error, 'Not logged in');
  assert.throws(() => send(id, 'antigravity', 'x', [], E), /Gemini 프로그램을 찾지 못했습니다/);
  assert.throws(() => send(id, 'claude-code', ' ', [], E), /비어/);
  assert.equal(chatOf(id).turns.length, 2, '못 보낸 말은 남지 않는다');
  assert.throws(() => chatOf('../../x'), /찾지 못했/);
});
test('Gemini의 보고: 조각난 글을 잇고, 글은 사건 한 줄로 건넨다', async () => {
  const l = [
    { event: 'init', conversation_id: 'G1' },
    { step_update: { step_type: 'tool', state: 'DONE', tool_name: 'write_to_file', tool_info: { parameters: { TargetFile: '/x/c.js' } } } },
    { step_update: { step_type: 'agent_response', text_delta: '됐' } },
    { step_update: { step_type: 'agent_response', text_delta: '습니다.', state: 'DONE' } },
    { event: 'result', result: { status: 'SUCCESS' } },
  ]
    .map(x => JSON.stringify(x))
    .join('\n');
  const a = answer('antigravity', l);
  assert.deepEqual(
    [a.items, a.session, a.done, a.error],
    [
      [
        { kind: 'diff', file: '/x/c.js' },
        { kind: 'text', text: '됐습니다.' },
      ],
      'G1',
      true,
      null,
    ],
  );
  assert.equal(answer('antigravity', '{"event":"result","result":{"status":"FAILED","error":"한도"}}').error, '한도');
  fake('agy', `head -1 > ${T}/got; echo '{"event":"result","conversation_id":"G2","result":{"status":"SUCCESS"}}'`);
  const id = newChat(T, 'g');
  send(id, 'antigravity', '줄\n바꿈', [], E);
  assert.equal((await end(id)).session, 'G2');
  assert.deepEqual(JSON.parse(readFileSync(`${T}/got`, 'utf8')), { event: 'user', message: { content: '줄\n바꿈' } });
});
test('하위 AI의 말은 답이 아니고, 잘못된 줄은 건너뛴다', () => {
  const a = answer(
    'claude-code',
    '깨진 줄\n{"type":"assistant","parent_tool_use_id":"p","message":{"content":[{"type":"text","text":"하위"}]}}\n{"type":"result","is_error":true,"result":"한도"}',
  );
  assert.deepEqual([a.items, a.done, a.error], [[], true, '한도']);
  assert.deepEqual(answer('없는 AI', '{"type":"result"}').items, []);
});
test('구독으로만: API 열쇠와 Claude 안이라는 표시를 넘기지 않는다', () => {
  const e = env({
    PATH: '/bin:./x:/p/node_modules/.bin',
    ANTHROPIC_API_KEY: 'a',
    OPENAI_API_KEY: 'b',
    CLAUDECODE: '1',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
    HOME: '/h',
    CLAUDE_CONFIG_DIR: '/c',
  });
  assert.deepEqual(Object.keys(e).sort(), ['CLAUDE_CONFIG_DIR', 'HOME', 'PATH']);
  const p = e.PATH.split(':');
  assert.ok(p.includes('/bin') && p.some(d => d.endsWith('/.npm-global/bin')) && p.every(d => d[0] === '/' && !d.includes('node_modules')));
});
test('열쇠처럼 보이는 글자를 가린다. 넘길 때도', () => {
  const k = 'sk-' + 'a1b2'.repeat(6);
  for (const s of [
    k,
    `Bearer ${'x9'.repeat(10)}`,
    `API_KEY=${'z8'.repeat(9)}`,
    `--token ${'q7'.repeat(9)}`,
    'https://me:pa55word@host.example/x',
    'ghp_' + 'A1'.repeat(16),
  ])
    assert.match(hide(s), /hidden\]/, s);
  for (const s of ['고쳐 줘', 'token 은 어디에 있나요', 'https://a.example/x?y=1', '--key $TOKEN']) assert.equal(hide(s), s);
  assert.equal(hide('a\nb\u001b[2K'), 'a b [2K');
  assert.ok(
    !told([
      {
        agent: 'codex',
        text: k,
        items: [
          { kind: 'text', text: k },
          { kind: 'did', what: `curl ${k}` },
        ],
      },
    ]).includes(k),
  );
});
test('넘길 말이 길면 새것부터 담되, 맨 처음 시킨 말은 남긴다', () => {
  const l = Array.from({ length: 30 }, (_, i) => ({ agent: 'codex', text: `말${i}.`, items: [{ kind: 'text', text: 'ㄱ'.repeat(5000) }] })),
    s = told(l);
  assert.ok(s.length < 62000);
  assert.ok(s.includes('말29.') && s.includes('말0.') && !/말1\.[^]*ㄱ{5000}[^]*말2\./.test(s) && /가지 생략/.test(s));
  const t = told(l.slice(0, 2), '여기까지의 요약');
  assert.ok(t.indexOf('말0.') < t.indexOf('앞부분 요약 ---\n여기까지의 요약') && t.indexOf('요약') < t.indexOf('말1.'));
  assert.ok(!told(l.slice(0, 2)).includes('생략'));
});
test('넘길 자리가 모자라면 오간 말이 먼저고, 한 일은 마지막 것과 고친 파일만 남는다', () => {
  const did = Array.from({ length: 400 }, (_, i) => ({ kind: 'did', what: `명령${i}.` + 'x'.repeat(290) })),
    s = told([
      { agent: 'claude-code', text: '첫 지시', items: [{ kind: 'text', text: '첫 답' }] },
      { agent: 'claude-code', text: '둘째 지시', items: [{ kind: 'diff', file: 'a.txt' }, ...did, { kind: 'text', text: '둘째 답' }] },
      { agent: 'claude-code', text: '셋째 지시', items: [{ kind: 'text', text: '셋째 답' }] },
    ]);
  assert.ok(s.length < 62000);
  const at = ['첫 지시', '첫 답', '둘째 지시', '고친 파일 a.txt', '명령399.', '둘째 답', '셋째 지시', '셋째 답'].map(x => s.indexOf(x));
  assert.ok(
    at.every((x, i) => x > (at[i - 1] ?? 0)),
    String(at),
  );
  assert.ok(!s.includes('명령0.') && /\(\d+가지 생략\)/.test(s));
});
const echo = (name, session) =>
  name === 'claude'
    ? `w=$(cat | tr '\\n' '~' | sed 's/"/ /g'); echo "{\\"type\\":\\"assistant\\",\\"session_id\\":\\"${session}\\",\\"message\\":{\\"content\\":[{\\"type\\":\\"text\\",\\"text\\":\\"[$(echo "$*" | tr -d '"')] $w\\"}]}}"; echo '{"type":"result","is_error":false}'`
    : `w=$(cat | tr '\\n' '~' | sed 's/"/ /g'); a=$(echo "$*" | sed 's/"/ /g; s/\\\\/|/g'); echo '{"type":"thread.started","thread_id":"${session}"}'; echo "{\\"type\\":\\"item.completed\\",\\"item\\":{\\"type\\":\\"agent_message\\",\\"text\\":\\"[$a] $w\\"}}"; echo '{"type":"turn.completed"}'`;
test('앱의 대화: 같은 세션 번호로 한 말만 건넨다. 지난 이야기를 다시 보내거나 갈라내지 않는다', async () => {
  fake('claude', echo('claude', 'A1'));
  let id = newChat(T, '의자', { app: 'c-A1' });
  for (const words of ['이어서', '또']) {
    send(id, 'claude-code', words, [], E);
    assert.match(say(await end(id)), new RegExp(`^\\[-p --resume A1 --output-format [^\\]]*\\] ${words}$`));
  }
  assert.equal(chatOf(id).app, 'c-A1');
  removeChat(id);
  fake('codex', echo('codex', 'X1'));
  id = newChat(T, '장면', { app: 'x-X1' });
  const f = photo(id, 'm' + 'a'.repeat(20), Buffer.from([255, 216, 1]));
  send(id, 'codex', '이어서', [], E, { files: [f] });
  assert.match(say(await end(id)), /^\[exec --sandbox workspace-write resume X1 --skip-git-repo-check -i \S+\.jpg --json -\] 이어서$/);
  removeChat(id);
});
test('다른 AI에게 넘기기: 앞부분을 글로 건네고, 그다음부터는 그 AI의 세션으로', async () => {
  fake('codex', echo('codex', 'C9'));
  const old = {
    turns: [
      { at: 1, end: 2, q: '의자 그리자', a: '좋아요' },
      { at: 3, end: 5, q: '비 오는 밤', a: '네', stop: true },
    ],
    sum: '줄인 요약',
  };
  const id = newChat(T, '의자', { from: { id: 'c-A1', app: 'Claude', agent: 'claude-code' }, old });
  send(id, 'codex', '네가 해', [], E);
  let t = say(await end(id));
  assert.match(t, /^\[exec --sandbox workspace-write --skip/);
  for (const x of ['의자 그리자', '줄인 요약', '비 오는 밤', '끊겼습니다', '네가 해']) assert.ok(t.includes(x), x);
  send(id, 'codex', '이어서', [], E);
  assert.match(say(await end(id)), /resume C9 .*\] 이어서$/);
  send(id, 'codex', '다시', [], E, { fresh: true });
  t = say(await end(id));
  assert.match(t, /^\[exec --sandbox workspace-write --skip/);
  assert.ok(t.includes('의자 그리자') && t.includes('이어서'));
  removeChat(id);
});
test('집 폴더 전체에서 연 대화는 읽기만 한다', async () => {
  for (const [d, ok] of [
    [homedir(), 0],
    ['/', 0],
    [T, 1],
  ]) {
    const id = newChat(d, 'x');
    send(id, 'codex', 'x', [], E);
    assert.equal(say(await end(id)).includes('--sandbox workspace-write'), !!ok, d);
    send(id, 'claude-code', 'x', [], E);
    assert.equal(say(await end(id)).includes('--permission-mode default'), !ok, d); // 그 밖의 폴더에서는 방식을 주지 않는다(로컬 설정 그대로)
    removeChat(id);
  }
});
test('사진: AI마다 받는 법대로 건넨다', async () => {
  const id = newChat(T, '사진'),
    f = photo(id, 'm' + 'a'.repeat(20), Buffer.from([255, 216, 1]));
  assert.ok(existsSync(f));
  fake('claude', `cat > ${T}/got; echo "{\\"type\\":\\"result\\",\\"result\\":\\"$(echo "$*" | tr -d '"')\\"}"`);
  send(id, 'claude-code', '뭐가 보여', [], E, { files: [f] });
  let t = await end(id);
  assert.deepEqual(t.pics, ['m' + 'a'.repeat(20)]);
  const m = JSON.parse(readFileSync(`${T}/got`, 'utf8'));
  assert.deepEqual(
    m.message.content.map(c => c.type),
    ['image', 'text'],
  );
  assert.equal(m.message.content[0].source.data, '/9gB');
  send(id, 'codex', '너는', [], E, { files: [f] });
  assert.ok(say(await end(id)).includes(`-i ${f} --json -]`));
  fake('agy', `echo "$*" > ${T}/args; head -1 > ${T}/got; echo '{"event":"result","conversation_id":"G3","result":{"status":"SUCCESS"}}'`);
  send(id, 'antigravity', '너는', [], E, { files: [f] });
  await end(id);
  assert.ok(readFileSync(`${T}/args`, 'utf8').includes(`--add-dir ${f.replace(/\/[^/]+$/, '')} `));
  assert.ok(readFileSync(`${T}/got`, 'utf8').includes(f));
  removeChat(id);
});
test('멈춤: AI와 그 AI가 띄운 것까지 끝나고, 멈춘 차례로 남는다', async () => {
  fake(
    'codex',
    `cat > /dev/null; echo '{"type":"thread.started","thread_id":"C3"}'; echo '{"type":"item.completed","item":{"type":"agent_message","text":"sk-${'a1'.repeat(12)} 찾아볼게요"}}'; echo '{"type":"item.completed","item":{"type":"command_execution","command":"ls /secret"}}'; sleep 60 & echo $! > ${T}/kid; wait`,
  );
  const id = newChat(T, 'x');
  send(id, 'codex', '오래', [], E);
  await until(() => existsSync(`${T}/kid`) && read(`${T}/kid`).trim());
  const r = chatOf(id).turns[0];
  assert.equal(doing(r), '명령 실행 중\n[key hidden] 찾아볼게요');
  assert.equal(doing({ items: [] }), '생각하는 중');
  await halt(id, 1);
  const t = chatOf(id).turns[0];
  assert.deepEqual([t.stopped, t.error, t.running, t.session], [true, '멈췄습니다', false, null]);
  await until(() => !born(read(`${T}/kid`).trim())); // 띄운 것도 끝난다
  await halt(id, 1);
  removeChat(id);
});
test('Codex가 그 답을 쓰는 동안 그린 그림만 붙인다', () => {
  const d = `${T}/codex-home/generated_images/S9`,
    at = Date.parse('2026-12-31T05:00:00Z');
  mkdirSync(d, { recursive: true });
  for (const [f, s] of [
    ['앞.png', -60],
    ['둘.png', 90],
    ['하나.png', 30],
    ['뒤.png', 900],
  ]) {
    writeFileSync(`${d}/${f}`, '');
    utimesSync(`${d}/${f}`, at / 1000 + s, at / 1000 + s);
  }
  const t = { agent: 'codex', session: 'S9', began: new Date(at).toISOString(), sign: at + 120000 };
  assert.deepEqual(drawn(t), [`${d}/하나.png`, `${d}/둘.png`]);
  assert.deepEqual([drawn({ ...t, agent: 'claude-code' }), drawn({ ...t, session: null }), drawn({ ...t, session: '없음' })], [[], [], []]);
});
test('마지막 답이 물음이면 나를 기다리는 대화', () => {
  const c = s => ({
    turns: [
      {
        items: [
          { kind: 'text', text: s },
          { kind: 'did', what: 'x' },
        ],
      },
    ],
  });
  assert.ok(asks(c('올릴까요?')));
  assert.ok(asks(c('**올릴까요?**\n')));
  assert.ok(!asks(c('왜? 이렇게 했습니다.')));
  assert.ok(!asks({ turns: [] }));
});
