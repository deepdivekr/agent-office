// 작업 화면의 벤토 배치. 서버(첫 그림)와 app.js(확대·축소)가 같이 쓴다.
// 화면을 분류마다 네모난 덩어리로 자르고 덩어리를 다시 카드로 자른다. 빈칸이 남지 않게 카드가 늘어나고, 앞 차례일수록 먼저 커진다.
const SIZES = [
  [1, 1],
  [2, 1],
  [1, 2],
  [2, 2],
  [3, 2],
];
export const room = (c, r, n, kinds, tight) => {
  const k = c * r - (tight ? 0 : Math.min(kinds, Math.round((c * r) / 4)));
  return k >= n ? n : Math.max(kinds, k - 1);
}; // 카드 몇 장이 나올지. 칸의 넷 중 하나는 대표를 키우는 데 쓴다. tight: 가장 작게 볼 때는 모두 한 칸씩
function bento(cards, c, r, shape) {
  // cards: 나올 카드의 [차례, 분류], 분류끼리 이어져 있고 폴더가 마지막이다. shape: 한 칸의 가로÷세로 → [줄, 칸, 높이, 너비] 목록
  const memo = new Map(),
    groups = [];
  cards.forEach((x, i) => {
    if (!i || cards[i - 1][1] !== x[1]) groups.push([]);
    groups.at(-1).push(i);
  });
  const want = cards.map(([, c], i) => (c < 0 || cards[i - 1]?.[1] === c ? 1 : c < 2 ? 4 : cards[i + 1]?.[1] === c ? 2 : 1)); // 덩어리의 첫 카드(대표)가 크다. 앞의 두 분류는 네 칸, 나머지는 두 칸, 혼자인 분류는 한 칸
  const card = (i, w, h) => {
    if (!SIZES.some(s => s[0] === w && s[1] === h)) return Infinity;
    const a = w * h;
    return (
      Math.abs(Math.log(a / want[i])) * (a > want[i] ? 2 + cards[i][0] / 12 : want[i] === 4 ? 2 : 1) +
      Math.abs(Math.log(((w / h) * shape) / 1.45)) * 0.5
    );
  };
  const cut = (key, l, w, h, leaf) => {
    // l을 차례대로 둔 채 가로나 세로로 잘라 가장 보기 좋은 것을 고른다
    const id = `${key}${l[0]}.${l.length}.${w}.${h}`;
    let best = memo.get(id);
    if (best) return best;
    best = [Infinity];
    if (l.length === 1) best = leaf(l[0], w, h);
    else
      for (let k = 1; k < l.length; k++) {
        const a = l.slice(0, k),
          b = l.slice(k);
        for (let x = 1; x < w + h - 1; x++) {
          const v = x < w,
            y = x - w + 1;
          if (!v && y >= h) break;
          const p = v ? cut(key, a, x, h, leaf) : cut(key, a, w, y, leaf);
          if (p[0] >= best[0]) continue;
          const q = v ? cut(key, b, w - x, h, leaf) : cut(key, b, w, h - y, leaf);
          if (p[0] + q[0] < best[0]) best = [p[0] + q[0], v ? x : 0, v ? 0 : y, p, q];
        }
      }
    memo.set(id, best);
    return best;
  };
  const kind = (g, w, h) => {
    const l = groups[g];
    if (w * h < l.length || w * h > l.length * 6) return [Infinity];
    const t = cut('c', l, w, h, (i, w, h) => [card(i, w, h), i]);
    return [t[0] + Math.abs(Math.log(((w / h) * shape) / 1.5)) * 0.5 * (l.length > 1), t];
  };
  const out = [],
    walk = (t, x, y, w, h) => {
      if (t.length === 2) return typeof t[1] === 'number' ? void (out[t[1]] = [y, x, h, w]) : walk(t[1], x, y, w, h);
      const [, cx, cy, p, q] = t;
      cx ? (walk(p, x, y, cx, h), walk(q, x + cx, y, w - cx, h)) : (walk(p, x, y, w, cy), walk(q, x, y + cy, w, h - cy));
    };
  const t = cut(
    'g',
    groups.map((_, i) => i),
    c,
    r,
    kind,
  );
  if (t[0] === Infinity) return null;
  walk(t, 1, 1, c, r);
  out.cost = t[0];
  return out;
}
function around(all, c, r, shape, tight, [pi, x, y, w, h], n, kinds) {
  // 한 장(pi)을 [칸, 줄, 너비, 높이]에 박아 두고 나머지를 그 둘레의 네모(많아야 넷)에 차례대로 나눠 담는다. 네모마다 bento()가 채운다
  const free = c * r - w * h,
    k = free - (tight ? 0 : Math.min(kinds, Math.round(free / 4))),
    rest = all.filter((_, i) => i !== pi),
    str = ([y, x, h, w]) => `${y}/${x}/span ${h}/span ${w}`;
  const ways = [
    [
      [1, 1, x - 1, r],
      [x, 1, w, y - 1],
      [x, y + h, w, r - y - h + 1],
      [x + w, 1, c - x - w + 1, r],
    ],
    [
      [1, 1, c, y - 1],
      [1, y, x - 1, h],
      [x + w, y, c - x - w + 1, h],
      [1, y + h, c, r - y - h + 1],
    ],
  ].map(l => l.filter(b => b[2] > 0 && b[3] > 0));
  for (let cap = n; cap >= Math.min(n, kinds); cap--) {
    // cap: 차례가 이보다 앞인 카드만 남는다(박아 둔 카드는 언제나 남는다)
    const l = rest.filter(v => v[0] < cap),
      all_in = l.length === n - 1;
    if (!all_in) l.push([n, -1]);
    if (l.length > free || (l.length > k && cap > kinds)) continue;
    const fill = regs => {
      const memo = new Map(),
        go = (j, o) => {
          const id = j * 99 + o;
          if (memo.has(id)) return memo.get(id);
          const [X, Y, W, H] = regs[j],
            last = j === regs.length - 1,
            left = l.length - o,
            share = Math.round((left * W * H) / regs.slice(j).reduce((s, b) => s + b[2] * b[3], 0));
          let best = null;
          for (let m = last ? left : Math.max(1, share - 2); m <= (last ? left : Math.min(left - (regs.length - 1 - j), share + 2)); m++) {
            const b = bento(l.slice(o, o + m), W, H, shape),
              q = b && (last ? [0, []] : go(j + 1, o + m));
            if (q && !(best?.[0] <= b.cost + q[0]))
              best = [b.cost + q[0], [...b.map(([yy, xx, hh, ww]) => [yy + Y - 1, xx + X - 1, hh, ww]), ...q[1]]];
          }
          memo.set(id, best);
          return best;
        };
      return regs.length ? go(0, 0) : null;
    };
    const best = ways
      .map(fill)
      .filter(Boolean)
      .sort((a, b) => a[0] - b[0])[0];
    if (!best) continue;
    let i = 0;
    return {
      cap,
      spots: [
        ...all.flatMap((v, j) => (j === pi ? [str([y, x, h, w])] : v[0] < cap ? [str(best[1][i++])] : [])),
        ...(all_in ? [] : [str(best[1][i])]),
      ],
    };
  }
  return null;
}
export function plan(all, c, r, shape, tight, pin) {
  // all: 모든 카드의 [차례, 분류]를 화면 차례로. 덩어리로 다 채울 수 없는 격자면 한 장씩 더 폴더로 보낸다. pin: 제자리에서 키울 카드 [all의 번호, 칸, 줄, 너비, 높이] — 못 채우면 null
  const n = all.length,
    kinds = new Set(all.map(x => x[1])).size,
    most = room(c, r, n, kinds, tight);
  if (pin) return around(all, c, r, shape, tight, pin, n, kinds);
  for (let cap = most; cap >= Math.min(n, kinds); cap--) {
    const l = all.filter(x => x[0] < cap);
    if (cap < n) l.push([n, -1]);
    const spots = bento(l, c, r, shape)?.map(([y, x, h, w]) => `${y}/${x}/span ${h}/span ${w}`);
    if (spots) return { cap, spots };
  }
  return { cap: most, spots: [] };
}
export const lap = s => {
  s = Math.max(0, Math.floor(s));
  return s < 60
    ? `${s}초`
    : s < 3600
      ? `${Math.floor(s / 60)}분 ${s % 60}초`
      : `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`;
}; // 걸린 시간. 채팅에서 서버와 화면이 같이 적는다
