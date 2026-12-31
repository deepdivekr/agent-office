// 살려 둔 Claude를 내린다. 화면(office.mjs)이 매분 부르고, 한 번 훑고 끝난다. 얼마나 살려 두는지는 hold.mjs
//   쉬는 대화 2분 · 허락이나 고르기를 기다리면 10분 뒤 "아직 답이 없다"고 하고 마무리하게(버튼은 남는다) · 뒤에서 일이 돌면 30분 · 다른 창이 같은 대화를 열었으면 바로
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ASK, IDLE, TASKS, drop, kept, locked, settle } from './hold.mjs';
import { opened } from './apps.mjs';
import { relay } from './relay.mjs';
import { HOME, QUIZ, chatOf } from './talk.mjs';

const LATE =
    '사용자가 아직 답하지 않았습니다. 이것은 하지 말고, 여기까지 한 일과 남은 것을 적고 마치세요. 사용자는 나중에 허락할 수 있습니다.',
  WRITE = '사용자가 아직 고르지 않았습니다. 무엇을 골라야 하는지 고를 거리와 함께 글로 적고 마치세요.';
// 이 대화를 어떻게 할지: drop(내린다) · late(기다리던 것을 닫는다) · ''(그대로)
export function plan(c, now, app = false) {
  const t = c.turns.at(-1),
    quiet = (now - (t?.sign ?? 0)) / 1000;
  if (app && !t?.running) return 'drop';
  if (t?.pending?.length) return quiet > ASK ? 'late' : '';
  if (t?.running) return '';
  return quiet > (t?.tasks ? TASKS : IDLE) ? 'drop' : '';
}
export function sweep(now = Date.now(), root = `${homedir()}/.claude`) {
  const did = [];
  for (const id of existsSync(HOME) ? readdirSync(HOME) : []) {
    const dir = `${HOME}/${id}`;
    try {
      if (existsSync(`${dir}/mail`) && relay(id) === 'back') did.push(`back ${id}`); // 맡긴 일의 답을 기다리던 쪽이 먼저 끝났어도 답은 돌아간다
    } catch (e) {
      console.error(`${id}: ${e.message}`);
    }
    if (!existsSync(`${dir}/hold.json`)) continue;
    try {
      locked(dir, () => {
        const c = chatOf(id),
          t = c.turns.at(-1),
          what = kept(dir) ? plan(c, now, c.app && opened(c.app.slice(2), root)) : 'drop';
        if (what === 'late') for (const x of t.pending) settle(dir, t.n, x, { late: true, say: x.tool === QUIZ ? WRITE : LATE });
        if (what === 'drop') drop(dir);
        if (what) did.push(`${what} ${id}`);
      });
    } catch (e) {
      console.error(`${id}: ${e.message}`);
    }
  }
  return did;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const x of sweep()) console.log(`${new Date().toISOString()} 붙들기 ${x}`);
