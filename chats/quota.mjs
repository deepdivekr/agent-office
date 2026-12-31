// 세 AI에게 남은 한도. 글을 보내지 않고 숫자만 물어 한도를 쓰지 않는다. 막히기 전에 보고 다른 AI를 고르라고 있다
// 묻는 법은 T3 Code(github.com/pingdotgg/t3code, MIT)의 claudeUsageLimits.ts(get_usage, 처음 인사 뒤에)·codexUsageLimits.ts(account/rateLimits/read)·antigravityUsageLimits.ts(agy usage --json).
//   node quota.mjs            물어서 ~/.agent-office/quota.json에 적는다. 대화를 읽는 rooms.mjs가 10분에 한 번 따로 띄운다. 못 읽은 AI는 빼고, 없는 숫자를 지어내지 않는다
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { store } from './hold.mjs';
import { STATE, env, find } from './talk.mjs';

const FILE = `${STATE}/quota.json`,
  sec = t => Math.floor((typeof t === 'number' ? t * 1000 : Date.parse(t)) / 1000) || 0,
  row = (long, used, reset) =>
    Number.isFinite(used) ? [[long ? '이번 주' : '5시간', Math.max(0, Math.min(100, Math.round(100 - used))), sec(reset ?? 0)]] : [];
const kept = () => {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
};
// 답 → [[어느 한도, 남은 %, 다시 차는 때(초)]]
export const READ = {
  'claude-code': r =>
    ['five_hour', 'seven_day'].flatMap((k, i) => row(i, r?.rate_limits?.[k]?.utilization, r?.rate_limits?.[k]?.resets_at)),
  codex: r =>
    ['primary', 'secondary'].flatMap(k => (w => row(w?.windowDurationMins > 1440, w?.usedPercent, w?.resetsAt))(r?.rateLimits?.[k])),
  antigravity: r =>
    (r?.command?.data?.groups?.find(g => /gemini/i.test(g.name))?.buckets ?? [])
      .flatMap(b => row(b.window === 'weekly', 100 - 100 * b.remaining_fraction, b.reset_time))
      .sort((a, b) => (a[0] > b[0] ? 1 : -1)),
};
const hello = { clientInfo: { name: 'agent-office', title: 'Agent Office', version: '1' } },
  ctl = (request_id, request) => ({ type: 'control_request', request_id, request });
// 인사하고, 인사에 답이 오면 묻는다. 한 줄이 JSON 하나다
const ASK = {
  'claude-code': {
    args: [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--no-session-persistence',
      '--strict-mcp-config',
      '--setting-sources',
      '',
    ],
    first: [ctl('hi', { subtype: 'initialize', hooks: null })],
    then: [ctl('q', { subtype: 'get_usage', skip_behaviors: true })],
    id: d => d.type === 'control_response' && d.response?.request_id,
    got: d => d.response.response,
  },
  codex: {
    args: ['app-server'],
    first: [{ id: 'hi', method: 'initialize', params: hello }],
    then: [{ method: 'initialized' }, { id: 'q', method: 'account/rateLimits/read' }],
    id: d => d.id,
    got: d => d.result,
  },
  antigravity: { args: ['usage', '--json'], id: d => d.command?.name === 'usage' && 'q', got: d => d },
};
export function ask(agent, e = env(), limit = 30000) {
  const file = find(agent, e),
    a = ASK[agent];
  if (!file) return Promise.resolve([]);
  return new Promise(ok => {
    const p = spawn(file, a.args, { cwd: STATE, env: e, stdio: ['pipe', 'pipe', 'ignore'] }),
      say = l => l?.forEach(o => p.stdin.write(`${JSON.stringify(o)}\n`)),
      end = r => {
        clearTimeout(late);
        p.kill();
        ok(r ? READ[agent](r) : []);
      },
      late = setTimeout(end, limit);
    let rest = '';
    p.stdin.on('error', () => {});
    p.on('error', () => end());
    p.on('close', () => end());
    p.stdout.on('data', b => {
      const l = (rest += b).split('\n');
      rest = l.pop();
      for (const d of l.flatMap(x => {
        try {
          return [JSON.parse(x)];
        } catch {
          return [];
        }
      })) {
        if (a.id(d) === 'hi') say(a.then);
        if (a.id(d) === 'q') end(a.got(d));
      }
    });
    say(a.first);
  });
}
// 적어 둔 것을 읽고, 10분이 지났으면 다시 묻는 것을 따로 띄운다. 한 시간 넘게 못 읽은 숫자와 그사이 다시 찬 한도는 싣지 않는다
export function quota(
  now = Math.floor(Date.now() / 1000),
  go = () => spawn(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url)], { detached: true, stdio: 'ignore' }).unref(),
) {
  const q = kept();
  if (!(now - q.at < 600)) {
    store(FILE, { ...q, at: now }); // 묻는 동안 또 띄우지 않게
    go();
  }
  return Object.fromEntries(
    Object.entries(q.ai ?? {})
      .map(([k, x]) => [k, now - x.at < 3600 ? x.left.filter(w => !w[2] || w[2] > now) : []])
      .filter(x => x[1].length),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = Math.floor(Date.now() / 1000),
    was = kept(),
    got = await Promise.all(Object.keys(ASK).map(async k => [k, await ask(k)]));
  store(FILE, { at, ai: { ...was.ai, ...Object.fromEntries(got.filter(x => x[1].length).map(([k, left]) => [k, { at, left }])) } });
}
