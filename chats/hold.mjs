// 붙들기: 답을 마친 Claude를 2분 동안 살려 두고 다음 말을 그 프로세스에 바로 건넨다. 살아 있는 동안에는 명령을 쓰기 전에 묻고 기다리며, 도중에 한 말도 듣는다.
// 생각과 시간은 T3 Code의 ProviderSessionManager.ts(쉬면 2분, 뒤에서 도는 일이 있으면 30분)와 ClaudeAdapter.ts(can_use_tool에 답하는 법)에서 왔다. 따로 상주하는 프로그램은 없다:
//   hold.in    이름 붙은 관(FIFO). 말과 허락을 그때그때 뜬 프로그램이 한 줄씩 써넣는다. Claude가 읽고 쓰기로 열고 있어서 쓰는 쪽이 끝나도 닫히지 않는다
//   hold.json  { pid, born, n } 살려 둔 Claude와, 그가 처음 뜬 차례. 그 차례의 N.out 하나에 뒤 차례의 답까지 이어 적힌다(차례마다 어디서부터인지는 N.json의 held)
//   N.said     물은 것마다 한 줄 { rid, yes, late }. late: 사용자가 아직 답하지 않아 우선 안 된다고 한 것(버튼은 남는다)
// 내리는 것은 화면(office.mjs)이 매분 부르는 sweep.mjs. 안 쓰려면 ~/.agent-office에 hold.off 파일을 둔다
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  constants,
  existsSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  renameSync,
  writeFileSync,
  writeSync,
} from 'node:fs';

export const IDLE = 120,
  ASK = 600,
  TASKS = 1800; // 초. 쉬는 대화, 허락을 기다리는 대화, 뒤에서 일이 도는 대화를 이만큼 살려 둔다
const PROC = existsSync('/proc/self/stat');
export const born = pid => {
  if (!(+pid > 0)) return '';
  try {
    if (!PROC) {
      const [, stat, when] =
        /^\s*(\S+)\s+(.+?)\s*$/.exec(
          execFileSync('ps', ['-o', 'stat=,lstart=', '-p', String(pid)], {
            encoding: 'utf8',
            env: { ...process.env, LC_ALL: 'C' },
            stdio: ['ignore', 'pipe', 'ignore'],
          }),
        ) ?? [];
      return !stat || stat[0] === 'Z' ? '' : when.replace(/\s+/g, '_');
    } // 맥에는 /proc이 없다
    const s = readFileSync(`/proc/${pid}/stat`, 'utf8')
      .replace(/^.*\) /s, '')
      .split(' ');
    return s[0] === 'Z' ? '' : (s[19] ?? '');
  } catch {
    return '';
  }
}; // 번호는 다시 쓰이므로 태어난 때까지 같아야 그 AI다
export const nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function pipe(dir) {
  rmSync(`${dir}/hold.in`, { force: true });
  execFileSync('mkfifo', ['-m', '600', `${dir}/hold.in`]);
  return openSync(`${dir}/hold.in`, 'r+');
}
// 상태 파일은 옆에 다 쓰고 이름만 바꾼다. 쓰다가 꺼져도 앞의 것이 온전히 남는다
export const store = (f, o) => {
  writeFileSync(`${f}.${process.pid}`, JSON.stringify(o), { mode: 0o600 });
  renameSync(`${f}.${process.pid}`, f);
};
export const keep = (dir, pid, n) => store(`${dir}/hold.json`, { pid, born: born(pid), n });
export function kept(dir) {
  try {
    const h = JSON.parse(readFileSync(`${dir}/hold.json`, 'utf8'));
    return h.born && born(h.pid) === h.born ? h : null;
  } catch {
    return null;
  }
}
// 한 줄 써넣는다. 읽을 Claude가 없으면 기다리지 않고 false. 그림이 든 긴 줄은 Claude가 읽는 만큼씩 나눠 들어간다
export function put(dir, o, limit = 30000) {
  let fd;
  try {
    fd = openSync(`${dir}/hold.in`, constants.O_WRONLY | constants.O_NONBLOCK);
  } catch {
    return false;
  }
  const b = Buffer.from(JSON.stringify(o) + '\n'),
    end = Date.now() + limit;
  try {
    for (let i = 0; i < b.length; )
      try {
        i += writeSync(fd, b, i, Math.min(65536, b.length - i));
      } catch (e) {
        if (e.code !== 'EAGAIN' || Date.now() > end) return false;
        nap(20);
      }
    return true;
  } finally {
    closeSync(fd);
  }
}
// 말을 건네는 것과 내리는 것이 엇갈리지 않게 한 번에 하나만. 1분 넘은 자물쇠는 죽은 것이 두고 간 것이다
export function locked(dir, f) {
  const l = `${dir}/hold.lock`;
  for (let i = 0; ; i++)
    try {
      closeSync(openSync(l, 'wx', 0o600));
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        if (Date.now() - statSync(l).mtimeMs > 60000) rmSync(l, { force: true });
      } catch {
        /* 그사이 풀렸다 */
      }
      if (i > 400) throw new Error('이 대화에 다른 말을 건네는 중입니다');
      nap(100);
    }
  try {
    return f();
  } finally {
    rmSync(l, { force: true });
  }
}
const signal = (pid, s) => {
  try {
    process.kill(-pid, s);
  } catch {
    /* 그사이 끝났다 */
  }
};
// 내린다: Claude와 그가 띄운 것까지 한꺼번에. 5초 안에 안 끝나면 끊는다. 대화는 세션 번호로 다시 열린다
export function drop(dir) {
  const h = kept(dir);
  if (h) {
    signal(h.pid, 'SIGTERM');
    for (let i = 0; i < 50 && born(h.pid) === h.born; i++) nap(100);
    if (born(h.pid) === h.born) signal(h.pid, 'SIGKILL');
  }
  for (const x of ['json', 'in']) rmSync(`${dir}/hold.${x}`, { force: true });
}

// 말 한 줄, 물음에 대한 답 한 줄, 그만하라는 한 줄
export const user = (content, uuid) => ({ type: 'user', ...(uuid && { uuid }), message: { role: 'user', content } });
export const yes = (rid, input) => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: rid, response: { behavior: 'allow', updatedInput: input } },
});
export const no = (rid, message) => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: rid, response: { behavior: 'deny', message } },
});
export const STOP = { type: 'control_request', request_id: 'stop', request: { subtype: 'interrupt' } };
// 물은 것 하나에 답한다. 답은 N.said에 먼저 적는다(적히지 않은 허락은 하지 않는다)
export function settle(dir, n, x, { ok, late, input, say } = {}) {
  appendFileSync(`${dir}/${n}.said`, JSON.stringify({ rid: x.rid, yes: !!ok, ...(late && { late: true }) }) + '\n', { mode: 0o600 });
  return put(dir, ok ? yes(x.rid, input ?? x.input) : no(x.rid, say));
}
export const off = state => existsSync(`${state}/hold.off`);
