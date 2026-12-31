import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { WHERE, claude, claudeTurns, codex, codexTurns, here, room, shots } from '../chats/apps.mjs';
const now = Math.floor(Date.now() / 1000),
  iso = ago => new Date((now - ago) * 1000).toISOString(),
  L = a => a.map(x => JSON.stringify(x)),
  hide = s => s.replace(/sk-\w+/g, '[가림]');
const me = (ago, text, more) => ({
    type: 'user',
    timestamp: iso(ago),
    cwd: '/x/a',
    entrypoint: 'claude-desktop',
    message: { role: 'user', content: text },
    ...more,
  }),
  ai = (ago, ...content) => ({ type: 'assistant', timestamp: iso(ago), cwd: '/x/a', message: { role: 'assistant', content } }),
  say = text => ({ type: 'text', text });

test('Windows에서 적은 경로를 WSL 경로로', () => {
  assert.equal(here('C:\\Users\\a\\b.png'), '/mnt/c/Users/a/b.png');
  assert.equal(here('\\\\wsl.localhost\\Ubuntu-24.04\\home\\x\\c.mp4'), '/home/x/c.mp4');
  assert.equal(here('/home/x'), '/home/x');
});
test('Claude 기록: 사용자가 한 말과 마지막 답만. 도구 결과, 알림, 요약, 안에서 띄운 claude -p는 뺀다', () => {
  const t = claudeTurns(
    L([
      me(90, '지붕 봐 줘'),
      ai(80, say('보는 중')),
      me(79, [{ type: 'tool_result', content: 'x' }]),
      ai(70, say('고쳤습니다'), { type: 'tool_use', name: 'SendUserFile', input: { files: ['a.png', '/y/b.mp4'] } }),
      me(60, '<task-notification>끝', { origin: { kind: 'task-notification' } }),
      me(59, 'This session is being continued from'),
      me(58, '기계가 물음', { entrypointInherited: true }),
      me(50, [say('이건?'), { type: 'image' }]),
      ai(40, { type: 'tool_use', name: 'mcp__ccd_turn__wrap_up', input: { ask: '올릴까요?' } }),
      me(30, '[Request interrupted by user]'),
    ]),
  );
  assert.deepEqual(
    t.map(x => [x.q, x.a, x.ask, !!x.stop]),
    [
      ['지붕 봐 줘', '고쳤습니다', '', false],
      ['이건?\n(그림 1장을 붙임)', '', '올릴까요?', true],
    ],
  );
  assert.deepEqual(t[0].sent, ['/x/a/a.png', '/y/b.mp4']);
});
test('Claude 기록: 답하는 도중에 한 말도 사용자의 말이다. 친 명령은 친 그대로, 앱이 적은 오류는 답을 덮지 않는다', () => {
  const mid = (n, prompt, more = {}) => ({
    type: 'attachment',
    timestamp: me(n, '').timestamp,
    attachment: { type: 'queued_command', commandMode: 'prompt', origin: { kind: 'human' }, prompt, ...more },
  });
  const t = claudeTurns(
    L([
      me(90, '지붕 봐 줘'),
      ai(80, say('보는 중')),
      mid(75, '문도 봐 줘'),
      mid(74, '<task-notification>', { origin: { kind: 'task-notification' }, commandMode: 'task-notification' }),
      mid(73, '다른 세션의 말', { origin: { kind: 'peer' }, isMeta: true }),
      ai(70, say('둘 다 고쳤습니다')),
      me(65, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args></command-args>'),
      me(64, '<local-command-stdout>바꿈</local-command-stdout>'),
      me(60, '<command-message>검토</command-message>\n<command-name>/검토</command-name>\n<command-args>지붕만</command-args>'),
      ai(55, say('검토했습니다')),
      { ...ai(50, say('API Error: 529')), isApiErrorMessage: true, message: { model: '<synthetic>', content: [say('API Error: 529')] } },
      mid(40, [say('창문'), { type: 'image' }]),
      ai(30, say('봤습니다')),
    ]),
  );
  assert.deepEqual(
    t.map(x => [x.q, x.a, x.fail ?? '', !!x.cut]),
    [
      ['지붕 봐 줘', '보는 중', '', true],
      ['문도 봐 줘', '둘 다 고쳤습니다', '', false],
      ['/검토 지붕만', '검토했습니다', 'API Error: 529', true],
      ['창문\n(그림 1장을 붙임)', '봤습니다', '', false],
    ],
  );
});
test('Codex 기록: 끝났는지와 멈췄는지까지', () => {
  const p = (ago, payload) => ({ timestamp: iso(ago), payload }),
    msg = (role, text) => ({ type: 'message', role, content: [{ type: 'input_text', text }] });
  const t = codexTurns(
    L([
      p(99, msg('user', '# AGENTS.md\n규칙')),
      p(90, msg('user', '# Files mentioned by the user:\na.png\n## My request for Codex:\n장면 고쳐')),
      p(80, msg('assistant', '고쳤습니다')),
      p(79, { type: 'task_complete' }),
      p(50, msg('user', '더')),
    ]),
  );
  assert.deepEqual(
    t.map(x => [x.q, x.a, x.on]),
    [
      ['장면 고쳐', '고쳤습니다', false],
      ['더', '', true],
    ],
  );
});
test('화면 모양: 결과물 번호, 묻는 말, 가린 열쇠. 파일 링크는 이름만, 임시 폴더 이름은 뺀다', () => {
  const d = mkdtempSync(join(tmpdir(), 'apps-')),
    seen = new Map();
  writeFileSync(join(d, 'a b.png'), 'x');
  writeFileSync(join(d, 'c.mp4'), 'x');
  const turn = o => ({
      at: now - 100,
      end: now - 60,
      q: '영상 줘',
      a: '[a b.png](<a b.png>) 와 `c.mp4`, [글](https://x.com/a) sk-abc\n\n**이대로 올릴까요?**',
      ask: '',
      sent: ['없음.png'],
      ...o,
    }),
    c = o => ({ id: 'c-1', app: 'Claude', who: 'claude-code', title: '', cwd: d, run: false, link: '', turns: [turn()], ...o });
  const r = room(c(), hide, now, undefined, seen);
  assert.equal(r.state, 'ask');
  assert.equal(r.ask, '이대로 올릴까요?');
  assert.equal(r.title, '영상 줘');
  assert.deepEqual(
    r.turns[0].pics.map(x => [x.name, x.v, /^m[0-9a-f]{20}$/.test(x.id)]),
    [
      ['a b.png', 0, true],
      ['c.mp4', 1, true],
    ],
  );
  assert.equal(seen.size, 2);
  assert.match(r.turns[0].a, /^a b\.png 와 `c\.mp4`, \[글\]\(https:\/\/x\.com\/a\) \[가림\]/);
  assert.ok(!JSON.stringify(r).includes(d)); // PC의 경로는 보내지 않는다
  assert.deepEqual([r.kind, r.sub, r.dir], ['', '', '']);
  assert.deepEqual(
    [
      room(c({ title: '/home/x/projects/a/의자 편집' }), hide, now).title,
      room(c({ title: '/', turns: Array(9).fill(turn()) }), hide, now, undefined, seen, 2).turns.length,
    ],
    ['의자 편집', 2],
  );
  assert.equal(room(c({ run: true }), hide, now).state, 'run');
  assert.equal(room(c({ turns: [turn({ end: now - 90000 })] }), hide, now).state, '');
  assert.equal(room(c({ turns: [turn({ stop: true })] }), hide, now).turns[0].err, '멈췄습니다');
  assert.equal(room(c({ cwd: 'C:\\Users\\a\\Documents\\Codex\\2026-12-02\\new-chat' }), hide, now).dir, '');
  assert.equal(
    room(c({ cwd: d + '/b' }), hide, now, cwd => ({ kind: '집', sub: '지붕', dir: cwd === d + '/b' ? '지붕' : '' })).dir,
    '지붕',
  );
  const id = shots('`c.mp4`', d)[0].id;
  writeFileSync(join(d, 'c.mp4'), 'xy');
  assert.notEqual(shots('`c.mp4`', d)[0].id, id);
  rmSync(d, { recursive: true }); // 다시 만든 파일은 새 결과다
});
test('페이지(HTML)도 결과물이다. 표시해서 보낸 말에 붙은 PC의 파일 자리는 화면으로 가는 말과 제목에서 뗀다', () => {
  const d = mkdtempSync(join(tmpdir(), 'apps-')),
    seen = new Map();
  writeFileSync(join(d, '표.html'), '<h1>');
  writeFileSync(join(d, 'a.png'), 'x');
  const q = `고쳐 줘\n\n표시한 곳\n① 표.html "합계"${WHERE}① ${d}/표.html`,
    r = room(
      {
        id: 'x-1',
        app: 'Codex',
        who: 'codex',
        title: '',
        cwd: d,
        run: false,
        link: '',
        turns: [{ at: now - 100, end: now - 60, q, a: '[표](<표.html>) 와 `a.png`, `없는.html`', ask: '', sent: [] }],
      },
      hide,
      now,
      undefined,
      seen,
    );
  assert.deepEqual(
    r.turns[0].pics.map(x => [x.name, x.v, x.w]),
    [
      ['표.html', 0, 1],
      ['a.png', 0, undefined],
    ],
  );
  assert.deepEqual(
    [...seen.values()].map(x => [x.path, x.w]),
    [
      [join(d, '표.html'), 1],
      [join(d, 'a.png'), undefined],
    ],
  ); // 어느 파일인지는 PC에만 남는다
  assert.equal(r.turns[0].q, '고쳐 줘\n\n표시한 곳\n① 표.html "합계"');
  assert.equal(r.title, '고쳐 줘 표시한 곳 ① 표.html "합계"');
  assert.ok(!JSON.stringify(r).includes(d));
  rmSync(d, { recursive: true });
});
test('목록: 앱에서 연 대화만, 열려 있으면 그 대화로 가는 주소까지. 바뀌지 않은 기록은 다시 읽지 않는다', () => {
  const d = mkdtempSync(join(tmpdir(), 'apps-')),
    put = (f, a, ago = 0) => {
      mkdirSync(join(d, f, '..'), { recursive: true });
      writeFileSync(join(d, f), L(a).join('\n') + '\n');
      utimesSync(join(d, f), now - ago, now - ago);
    };
  put('projects/a/s1.jsonl', [{ type: 'custom-title', customTitle: '지붕' }, me(90, '봐 줘'), ai(80, say('봤습니다'))]);
  put('projects/a/s2.jsonl', [me(90, '자동', { entrypoint: 'sdk-cli' }), ai(80, say('끝'))]);
  put('projects/a/s3.jsonl', [me(90, '옛것')], 15 * 86400);
  put('projects/-tmp-x/s4.jsonl', [me(90, '시험')]);
  put('sessions/7.json', [{ sessionId: 's1', status: 'busy', bridgeSessionId: 'session_ab1', cwd: '/x/a' }]);
  put('sessions/8.json', [{ sessionId: 's1', status: 'idle', bridgeSessionId: 'session_old' }]);
  const next = {},
    l = claude(now, {}, next, d, pid => pid === '7');
  assert.deepEqual(
    l.map(c => [c.id, c.title, c.run, c.link]),
    [['c-s1', '지붕', true, 'https://claude.ai/code/session_ab1']],
  );
  assert.equal(l[0].held, true); // 앱에 떠 있다. 닫혔거나 우리가 부른 claude -p면 아니다
  assert.equal(claude(now, {}, {}, d, () => false)[0].held, false);
  put('sessions/9.json', [{ sessionId: 's1', status: 'busy', entrypoint: 'sdk-cli' }]);
  assert.equal(claude(now, {}, {}, d, pid => pid === '9')[0].held, false);
  // 앱의 표시가 끝부분에서 밀려나도 계속 앱의 대화다
  put('projects/a/s2.jsonl', [me(90, '자동', { entrypoint: 'sdk-cli' }), ai(80, say('끝')), me(70, '또', { entrypoint: 'sdk-cli' })]);
  const old = { [join(d, 'projects/a/s2.jsonl')]: { k: '옛것', v: { app: true } } };
  assert.ok(claude(now, old, {}, d, () => false).some(c => c.id === 'c-s2'));
  assert.ok(!claude(now, {}, {}, d, () => false).some(c => c.id === 'c-s2'));
  put('projects/b/s5.jsonl', [me(99, '응'), me(95, '의자 그림 다시 붙여 줘'), me(90, '그래')]);
  assert.equal(claude(now, {}, {}, d).find(c => c.id === 'c-s5').title, '의자 그림 다시 붙여 줘');
  rmSync(join(d, 'projects/b'), { recursive: true });
  const f = join(d, 'projects/a/s1.jsonl');
  assert.equal(claude(now, { [f]: { ...next[f], v: { ...next[f].v, title: '기억' } } }, {}, d, () => false)[0].title, '기억');
  assert.equal(claude(now, {}, {}, d, () => false)[0].link, '');
  const day = 'cx/sessions/2026/12/28/',
    head = (id, source) => ({ type: 'session_meta', payload: { id, source, cwd: 'C:\\work' } }),
    u = { timestamp: iso(50), payload: { type: 'message', role: 'user', content: [{ text: '장면' }] } };
  put(day + 'rollout-1.jsonl', [head('t1', 'vscode'), u]);
  put(day + 'rollout-2.jsonl', [head('t2', 'exec'), u]);
  put('cx/session_index.jsonl', [{ id: 't1', thread_name: '재편집' }]);
  assert.deepEqual(
    codex(now, {}, {}, join(d, 'cx')).map(c => [c.id, c.title, c.run, c.link]),
    [['x-t1', '재편집', true, 'codex://threads/t1']],
  );
  rmSync(d, { recursive: true });
});
