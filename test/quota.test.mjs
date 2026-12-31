import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const T = mkdtempSync(join(tmpdir(), 'quota-'));
Object.assign(process.env, { HOME: T, AGENT_OFFICE_HOME: `${T}/state`, PATH: '/usr/bin:/bin' });
mkdirSync(`${T}/state`);
mkdirSync(`${T}/.local/bin`, { recursive: true });
const { READ, ask, quota } = await import('../chats/quota.mjs');
after(() => rmSync(T, { recursive: true }));
const ai = (name, js) => writeFileSync(`${T}/.local/bin/${name}`, `#!${process.execPath}\n${js}`, { mode: 0o755 });

test('세 AI의 답에서 남은 몫과 다시 차는 때를 읽는다. 없는 숫자는 지어내지 않는다', () => {
  const at = '2027-01-01T00:00:00Z',
    s = Date.parse(at) / 1000;
  assert.deepEqual(
    READ['claude-code']({
      rate_limits: { five_hour: { utilization: 37.6, resets_at: at }, seven_day: { utilization: 120, resets_at: null } },
    }),
    [
      ['5시간', 62, s],
      ['이번 주', 0, 0],
    ],
  );
  assert.deepEqual(READ.codex({ rateLimits: { primary: { usedPercent: 32, windowDurationMins: 10080, resetsAt: s }, secondary: null } }), [
    ['이번 주', 68, s],
  ]);
  assert.deepEqual(
    READ.antigravity({
      command: {
        data: {
          groups: [
            { name: 'Claude and GPT models', buckets: [] },
            {
              name: 'Gemini Models',
              buckets: [
                { window: 'weekly', remaining_fraction: 0.927, reset_time: at },
                { window: '5h', remaining_fraction: 0.98, reset_time: at },
              ],
            },
          ],
        },
      },
    }),
    [
      ['5시간', 98, s],
      ['이번 주', 93, s],
    ],
  );
  for (const k of Object.keys(READ)) assert.deepEqual(READ[k]({}), []);
});
test('인사한 뒤에 묻고, 답이 없거나 프로그램이 없으면 빈손으로 끝낸다', async () => {
  const body = `const l=require('readline').createInterface({input:process.stdin});let hi;l.on('line',x=>{const d=JSON.parse(x);if(d.request?.subtype==='initialize'){hi=1;console.log(JSON.stringify({type:'control_response',response:{request_id:d.request_id,response:{}}}))}else if(hi&&d.request?.subtype==='get_usage')console.log(JSON.stringify({type:'control_response',response:{request_id:d.request_id,response:{rate_limits:{five_hour:{utilization:10,resets_at:null}}}}}))});setTimeout(()=>{},9e4)`;
  ai('claude', body);
  assert.deepEqual(await ask('claude-code'), [['5시간', 90, 0]]);
  ai('codex', 'setTimeout(()=>{},9e4)');
  assert.deepEqual(await ask('codex', undefined, 300), []);
  assert.deepEqual(await ask('antigravity'), []);
});
test('10분에 한 번만 다시 묻고, 한 시간 묵은 숫자와 그사이 다시 찬 한도는 싣지 않는다', () => {
  const f = `${T}/state/quota.json`;
  let n = 0;
  const now = 1e6,
    read = t => quota(t, () => n++);
  assert.deepEqual([read(now), n, JSON.parse(readFileSync(f)).at], [{}, 1, now]);
  read(now + 60);
  assert.equal(n, 1);
  writeFileSync(
    f,
    JSON.stringify({
      at: now,
      ai: {
        codex: { at: now, left: [['이번 주', 68, now + 5000]] },
        'claude-code': {
          at: now,
          left: [
            ['5시간', 5, now + 100],
            ['이번 주', 40, 0],
          ],
        },
      },
    }),
  );
  assert.deepEqual(read(now + 200), { codex: [['이번 주', 68, now + 5000]], 'claude-code': [['이번 주', 40, 0]] });
  assert.deepEqual(read(now + 3700), {});
});
