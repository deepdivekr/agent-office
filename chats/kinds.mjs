// 대화를 묶는다. AI를 부르지 않고 그 대화가 일한 폴더만 본다.
//   작은 묶음  그 폴더가 든 프로젝트(.git·AGENTS.md·CLAUDE.md가 있는 가장 가까운 윗폴더, 없으면 그 폴더)
//   큰 묶음    사용자가 정한 것(설정의 groups: [{ name, folders: [프로젝트 이름] }]). 정하지 않은 프로젝트는 '프로젝트', 폴더가 없는 대화는 '그 밖'
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';

const MARKS = ['.git', 'AGENTS.md', 'CLAUDE.md'],
  REST = '프로젝트',
  ELSE = '그 밖',
  inside = (d, up) => d === up || d.startsWith(up.replace(/\/$/, '') + '/');
export function root(dir, home = homedir(), state = process.env.AGENT_OFFICE_HOME || join(homedir(), '.agent-office')) {
  // 집 폴더와 그 위, 임시 폴더, Codex 앱이 폴더 없이 연 대화에 붙인 폴더는 프로젝트가 아니다
  const bare = d => inside(home, d);
  if (
    !dir ||
    !isAbsolute(dir) ||
    bare(dir) ||
    [state, tmpdir(), '/tmp', '/private/tmp'].some(t => inside(dir, t)) ||
    /\/Documents\/Codex\/\d{4}-/.test(dir)
  )
    return '';
  for (let d = dir; !bare(d); d = dirname(d)) if (MARKS.some(m => existsSync(join(d, m)))) return d;
  return existsSync(dir) ? dir : '';
}
// 프로젝트 폴더들 → [{ dir, name }]. 이름이 같은 폴더가 둘이면 윗폴더 이름을 붙인다
export function folders(dirs, home, state) {
  const all = [...new Set(dirs.map(d => root(d, home, state)).filter(Boolean))].sort(),
    twin = n => all.filter(d => basename(d) === n).length > 1;
  return all
    .map(dir => ({ dir, name: (twin(basename(dir)) ? `${basename(dir)} (${basename(dirname(dir))})` : basename(dir)).slice(0, 40) }))
    .filter((d, i, a) => a.findIndex(x => x.name === d.name) === i)
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
// 일한 폴더 → { kind, sub, dir }
export const sorter =
  (list, groups = [], home, state) =>
  cwd => {
    const r = root(cwd, home, state),
      name = r && list.find(d => d.dir === r)?.name;
    return name
      ? { kind: groups.find(g => g.folders.includes(name))?.name ?? REST, sub: name, dir: name }
      : { kind: ELSE, sub: '', dir: '' };
  };
export const plan = (groups = []) => [...groups.map(g => [g.name, g.folders]), [REST, []], [ELSE, []]]; // 화면에 나올 차례
