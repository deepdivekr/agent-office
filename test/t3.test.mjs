import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeFailure, claudeLimit, claudeTool, geminiFailure, limitWords } from '../chats/t3.mjs';
import { trouble } from '../chats/rooms.mjs';
import { answer, doing } from '../chats/talk.mjs';

const NOW = Date.parse('2026-12-30T10:00:00Z'),
  at = min => Math.floor(NOW / 1000) + min * 60, // Claude는 풀리는 때를 초로 적는다
  ok = more => ({ type: 'result', subtype: 'success', is_error: false, result: '됐습니다', terminal_reason: 'completed', ...more }),
  limit = (status, more) => ({
    type: 'rate_limit_event',
    rate_limit_info: { status, rateLimitType: 'five_hour', resetsAt: at(90), ...more },
  });

test('도구 분류: 이름을 어떻게 적든 같은 도구로 읽고, 표에 없으면 그냥 도구', () => {
  assert.deepEqual(claudeTool('MultiEdit'), { item: 'file_change', ask: 'file-change' });
  assert.deepEqual(claudeTool('notebook_edit'), { item: 'file_change', ask: 'file-change' });
  assert.deepEqual(claudeTool('Web Search'), { item: 'web_search', ask: 'command' });
  assert.deepEqual(claudeTool('LS'), { item: 'dynamic_tool', ask: 'file-read' });
  assert.deepEqual(claudeTool('mcp__blender__look'), { item: 'dynamic_tool', ask: 'command' });
  assert.deepEqual(claudeTool(undefined), { item: 'dynamic_tool', ask: 'command' });
});

test('잘 끝난 답은 실패가 아니다. 한도 알림이 왔어도 막히지 않았으면 그대로', () => {
  assert.equal(claudeFailure(ok()), null);
  assert.equal(claudeFailure(ok(), claudeLimit(limit('allowed_warning'))), null);
  assert.equal(claudeFailure(ok(), claudeLimit(limit('rejected'))), null); // 막혔다고 왔어도 답이 끝까지 왔으면 된 것이다
});

test('한도에 막힌 답: 어느 창인지와 언제 풀리는지를 말한다', () => {
  const seen = claudeLimit(limit('rejected')),
    f = claudeFailure(ok({ is_error: true, result: "You've hit your limit", terminal_reason: 'blocking_limit' }), seen, NOW);
  assert.equal(f.class, 'usage_limit');
  assert.equal(f.message, 'Claude 5시간 한도에 닿았습니다. 1시간 30분 뒤에 풀립니다');
  assert.equal(f.resetAt, new Date(at(90) * 1000).toISOString());
  assert.equal(f.quoted, false);
  // 나중에 풀렸다고 오면 한도가 아니다. 그때의 blocking_limit은 대화가 다 찼다는 뜻이다
  const full = claudeFailure(
    ok({ is_error: true, result: 'x', terminal_reason: 'blocking_limit' }),
    claudeLimit(limit('allowed'), seen),
    NOW,
  );
  assert.equal(full.class, 'provider_error');
  assert.match(full.message, /대화가 너무 길어/);
  // 추가 사용이 켜져 있으면 막힌 것이 아니다. 꺼 둔 추가 사용은 기다려도 풀리지 않으므로 한도로 치지 않는다
  assert.deepEqual(claudeLimit(limit('rejected', { overageStatus: 'allowed' })).blocked, {});
  assert.deepEqual(claudeLimit(limit('rejected', { rateLimitType: 'overage', overageDisabledReason: 'org_level_disabled' })).blocked, {});
});

test('막힌 답에 붙어 온 한도도 읽고, 그 뒤에 답이 이어지면 잊는다', () => {
  const blocked = {
      type: 'assistant',
      error: 'rate_limit',
      api_error_params: { rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: at(600) } },
    },
    seen = claudeLimit(blocked);
  assert.deepEqual(seen.last, ['seven_day', new Date(at(600) * 1000).toISOString()]);
  assert.equal(
    claudeFailure(ok({ is_error: true, result: 'x', terminal_reason: 'api_error' }), seen, NOW).message,
    'Claude 7일 한도에 닿았습니다. 10시간 뒤에 풀립니다',
  );
  assert.equal(claudeLimit({ type: 'assistant', message: { content: [] } }, seen).last, null);
});

test('429와 529: 다시 보내면 될 수 있다고 알리고, 글에 적힌 기다릴 시간을 읽는다', () => {
  const busy = claudeFailure(ok({ api_error_status: 529 }));
  assert.deepEqual([busy.class, busy.code, busy.retryable], ['provider_error', 'api_error_529', true]);
  assert.match(busy.message, /붐빕니다/);
  const f = claudeFailure(
    ok({ is_error: true, api_error_status: 429, result: 'API Error: 429 rate limited (retry after 2m 30s)', terminal_reason: 'api_error' }),
    {},
    NOW,
  );
  assert.deepEqual([f.class, f.code, f.retryable], ['usage_limit', 'api_error_429', true]);
  assert.equal(f.resetAt, new Date(NOW + 150000).toISOString());
  assert.equal(f.message, 'Claude 한도에 닿았습니다. 3분 뒤에 풀립니다');
});

test('끝난 까닭마다 우리말로. 모르는 까닭이면 Claude가 한 말을 그대로 보인다', () => {
  const end = (reason, more) => claudeFailure(ok({ is_error: true, result: 'raw words', terminal_reason: reason, ...more }));
  assert.match(end('prompt_too_long').message, /대화가 너무 길어/);
  assert.match(end('image_error').message, /그림 하나를 읽지 못해/);
  assert.equal(end('turn_setup_failed').quoted, false);
  assert.deepEqual([end('api_error').message, end('api_error').quoted], ['raw words', true]);
  assert.deepEqual([end('something_new').message, end('something_new').quoted], ['raw words', true]);
  // 크레딧이 있어야 하는 모델은 한도가 아니고, 기다려도 풀리지 않는다
  const paid = end('api_error', { api_error_status: 429, result: 'API Error: Usage credits are required for long context requests' });
  assert.deepEqual([paid.class, paid.retryable, paid.quoted], ['provider_error', null, true]);
  // result가 success가 아닐 때는 적힌 오류를 보인다
  const died = claudeFailure({
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    errors: ['[ede_diagnostic] x', 'No conversation found with session ID: 1'],
  });
  assert.deepEqual([died.code, died.message, died.quoted], ['error_during_execution', 'No conversation found with session ID: 1', true]);
});

test('Gemini: 한도 글에서 풀리는 때를 읽는다. 한도가 아니면 가르지 않는다', () => {
  assert.equal(
    geminiFailure('RESOURCE_EXHAUSTED (code 429): You have exhausted your capacity. Resets in 4m42s.', NOW).message,
    'Gemini 한도에 닿았습니다. 5분 뒤에 풀립니다',
  );
  assert.equal(
    geminiFailure('Details: [map[reason:QUOTA_EXHAUSTED quotaResetDelay:1h2m3s]]', NOW).resetAt,
    new Date(NOW + 3723000).toISOString(),
  );
  assert.equal(
    geminiFailure('{"reason": "QUOTA_EXHAUSTED", "quotaResetTimeStamp": "2026-12-30T12:00:00Z"}', NOW).resetAt,
    '2026-12-30T12:00:00.000Z',
  );
  assert.equal(geminiFailure('reason: QUOTA_EXHAUSTED', NOW).message, 'Gemini 한도에 닿았습니다. 한도가 풀린 뒤에 다시 보내 주세요');
  assert.equal(geminiFailure('INTERNAL (code 500): boom'), null);
  assert.equal(limitWords('Claude', 'seven_day_opus', null), 'Claude 7일 Opus 한도에 닿았습니다. 한도가 풀린 뒤에 다시 보내 주세요');
});

test('대화에서: 여러 파일 고치기는 고친 파일로, 한도는 화면 글로 나온다', () => {
  const line = o => JSON.stringify(o),
    use = (name, input) => line({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
  const a = answer(
    'claude-code',
    [
      use('MultiEdit', { file_path: '/p/a.js' }),
      use('NotebookEdit', { notebook_path: '/p/n.ipynb' }),
      use('PowerShell', { command: 'dir' }),
      line(limit('rejected', { resetsAt: Math.floor(Date.now() / 1000) + 1800 })),
      line(ok({ is_error: true, result: "You've hit your limit · resets 3pm", terminal_reason: 'blocking_limit' })),
    ].join('\n'),
  );
  assert.deepEqual(
    a.items.map(i => i.file ?? i.what),
    ['/p/a.js', '/p/n.ipynb', 'dir'],
  );
  assert.equal(a.error, "You've hit your limit · resets 3pm"); // 원래 글은 그대로 둔다. 세션을 못 여는 경우를 이 글로 가른다
  assert.equal(a.fail.class, 'usage_limit');
  assert.match(
    trouble({ agent: 'claude-code', error: a.error, fail: a.fail }),
    /^Claude 5시간 한도에 닿았습니다\. (30|29)분 뒤에 풀립니다$/,
  );
  assert.equal(doing({ items: [a.items[2]] }), '명령 실행 중'); // 표에 이름이 없던 PowerShell
  // 오류라고 적히지 않았어도 서버가 붐벼 답이 비면 실패로 보인다
  const busy = answer('claude-code', line(ok({ api_error_status: 529, result: '' })));
  assert.match(trouble({ agent: 'claude-code', error: busy.error, fail: busy.fail }), /붐빕니다/);
  // Claude가 한 말 그대로일 때는 전처럼 누구의 답을 못 받았는지와 함께 보인다
  const raw = answer('claude-code', line(ok({ is_error: true, result: 'boom', terminal_reason: 'api_error' })));
  assert.equal(trouble({ agent: 'claude-code', error: raw.error, fail: raw.fail }), 'Claude의 답을 받지 못했습니다: boom');
  const g = answer(
    'antigravity',
    line({ event: 'result', result: { status: 'ERROR', error: 'RESOURCE_EXHAUSTED (code 429): Resets in 2h.' } }),
  );
  assert.equal(trouble({ agent: 'antigravity', error: g.error, fail: g.fail }), 'Gemini 한도에 닿았습니다. 2시간 뒤에 풀립니다');
  assert.equal(answer('antigravity', line({ event: 'result', result: { status: 'ERROR', error: 'boom' } })).fail, null);
  // 까닭이 하나도 안 적힌 실패도 빈 답으로 보이지 않고 오류로 남는다
  assert.equal(
    answer('claude-code', line({ type: 'result', subtype: 'error_during_execution', is_error: true })).error,
    'error_during_execution',
  );
});
