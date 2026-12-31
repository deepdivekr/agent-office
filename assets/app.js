// 화면은 전부 서버가 그린다. 이 파일은 바뀐 자리만 갈아 끼우고 움직임을 붙인다. 꺼져 있어도 모든 링크와 버튼은 그대로 동작한다.
// 움직임 참고: Lucian UX/UI Prompt 096 098 328 459 462번 (MIT, © 2026 Seokwoooo, lucianlabs.dev/uxui-prompt)
const $ = (s, r = document) => r.querySelector(s),
  S = $('#sheet'),
  F = $('#folder'),
  body = document.body,
  base = () => location.pathname;
const doc0 = () => performance.now() / 1000;
let ahead = +body.dataset.now - doc0();
const clock = () => ahead + doc0(); // 서버의 시각
const two = n => String(n).padStart(2, '0'),
  at = () => new URL(location).searchParams.get('o');
let did = '',
  timer,
  bye,
  ready = new Map(),
  readyAt = -1e9;
// ── 바뀐 자리만 갈아 끼우기 ──
function sync(a, b) {
  if (a.id === 'zoom' || a.isEqualNode(b) || a.matches?.('.nm:focus-within')) return; // 확대·축소와 지금 고치는 이름은 여기서만 안다
  if (a.nodeName !== b.nodeName || a.dataset?.k !== b.dataset?.k) return a.replaceWith(document.importNode(b, true));
  if (a.nodeType !== 1) return void (a.data = b.data);
  const keep = ['on', 'hold', 'vt'].filter(c => a.classList.contains(c)),
    x = a.matches('.slide') && a.style.getPropertyValue('--x');
  for (const { name } of [...a.attributes])
    if (!b.hasAttribute(name) && !(name === 'open' && a.matches('details'))) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.matches('.nm input')) a.value = a.defaultValue;
  a.classList.add(...keep);
  if (x && a.classList.contains('ok')) push(a, 1);
  const B = [...b.childNodes];
  B.forEach((y, i) => {
    const k = y.dataset?.k,
      z = k && [...a.children].find(c => c.dataset.k === k);
    if (z && z !== a.childNodes[i]) a.insertBefore(z, a.childNodes[i] ?? null); // 차례가 바뀐 칸은 옮긴다
    a.childNodes[i] ? sync(a.childNodes[i], y) : a.append(document.importNode(y, true));
  });
  while (a.childNodes.length > B.length) a.lastChild.remove();
}
const parse = t => new DOMParser().parseFromString(t, 'text/html');
async function get(u, o) {
  const r = await fetch(u, o),
    t = await r.text();
  if (!r.ok) {
    let m = '';
    try {
      m = JSON.parse(t).error;
    } catch {
      /* 글이 아님 */
    }
    throw new Error(m || '연결이 끊겼어요');
  }
  return [parse(t), r.url];
}
function put(d) {
  if (
    d.body.dataset.v !== body.dataset.v &&
    ![...document.querySelectorAll('input[name=text]')].some(i => i.value) &&
    !$('.nm:focus-within')
  )
    return location.reload(); // 새 버전이 나왔다. 옛 스타일에 새 내용을 끼우면 화면이 깨진다
  ahead = +d.body.dataset.now - doc0();
  body.dataset.poll = d.body.dataset.poll;
  body.dataset.path = d.body.dataset.path;
  document.title = d.title;
  const was = J.clientWidth && look();
  sync($('main'), $('main', d));
  sync(F.firstElementChild, $('#folder', d).firstElementChild);
  lay(was);
  const T = $('#sheet', d),
    t = $('.toast', d),
    old = $('.toast'),
    n = S.querySelectorAll('.talk .r').length;
  if (t) t.remove();
  if (S.open && T.open && !moving) {
    paint(T);
    const l = S.querySelectorAll('.talk .r');
    if (l.length > n) l[l.length - 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  if (t && old?.dataset.k !== t.dataset.k) toast(t);
  else if (!t && old?.dataset.k) old.remove();
  dress();
}
function paint(T) {
  S.dataset.o = T.dataset.o;
  S.className = `${T.className}${S.classList.contains('vt') ? ' vt' : ''}`;
  const y = S.style.translate;
  S.setAttribute('style', T.getAttribute('style'));
  S.style.translate = y;
  sync(S.firstElementChild, T.firstElementChild);
}
const busy = () => air.size || grip || y0 !== null || moving || document.hidden;
async function refresh(u) {
  clearTimeout(timer);
  if (!busy())
    try {
      const here = location.href,
        x = new URL(u ?? here);
      if (did) x.searchParams.set('did', did);
      const [d] = await get(x);
      if (here === location.href && !busy()) put(d);
    } catch {
      /* 다음 번에 다시 받는다 */
    }
  if (clock() - readyAt > 120 && !document.hidden) warm();
  clearTimeout(timer);
  timer = setTimeout(refresh, (+body.dataset.poll || 30) * 1000);
}
async function warm() {
  readyAt = clock();
  try {
    const [d] = await get('/sheets?at=' + base());
    ready = new Map([...d.querySelectorAll('dialog')].map(x => [x.dataset.o, x]));
  } catch {
    /* 없어도 누르면 받아 온다 */
  }
} // 누르면 바로 열리게 상세를 미리 받아 둔다
async function send(form, more) {
  const f = new URLSearchParams(new FormData(form));
  for (const [k, v] of Object.entries(more ?? {})) f.set(k, v);
  try {
    const [d, u] = await get(form.action, { method: 'POST', body: f });
    did = new URL(u).searchParams.get('did') ?? did;
    ready.clear();
    readyAt = -1e9;
    if (S.open && !new URL(u).searchParams.has('o')) shut();
    /* 숨기면 서버가 상세 없이 돌려보낸다 */ if (new URL(location).searchParams.has('ask'))
      go(base() + '?o=' + encodeURIComponent(at()), true);
    put(d);
  } catch (e) {
    say(e.message);
    if (form.matches('.name')) {
      form.reset();
      fit($('.nm', form));
    }
    refresh();
  }
  clearTimeout(timer);
  timer = setTimeout(refresh, (+body.dataset.poll || 30) * 1000);
}
function toast(t) {
  $('.toast')?.remove();
  clearTimeout(bye);
  const e = document.importNode(t, true);
  (S.open ? S : body).append(e);
  if (!('wait' in e.dataset))
    bye = setTimeout(() => {
      e.remove();
      did = '';
    }, 4000);
}
const say = m => {
  const e = document.createElement('div');
  e.className = 'toast';
  e.setAttribute('role', 'status');
  e.textContent = m;
  toast(e);
};
// ── 누른 칸이 그대로 커져 상세가 되고, 닫으면 그 칸으로 돌아간다. 지원하지 않는 브라우저에서는 그냥 떠오른다 ──
const VT = document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches;
let from = null;
const tile = id =>
  [...document.querySelectorAll(`#folder[open] [data-open="${CSS.escape(id ?? '')}"],main [data-open="${CSS.escape(id ?? '')}"]`)]
    .map(b => b.closest('.b') ?? b.closest('.w'))
    .find(e => e?.offsetWidth) ?? (J.offsetWidth ? $('.fold .w', J) : null);
const name = (e, n) => {
  if (e) e.style.viewTransitionName = n;
};
let moving = null,
  queue = Promise.resolve();
const next = f => (queue = queue.then(f).catch(e => console.error(e))); // 빠르게 눌러도 하나씩 차례로
function morph(a, b, act, twin = () => []) {
  // twin: 함께 옮겨 갈 작은 것들(폴더의 아이콘). 부를 때마다 지금 보이는 것을 준다
  if (!VT || !a) return act();
  moving?.skipTransition();
  document.querySelectorAll('[style*="view-transition-name"]').forEach(e => name(e, ''));
  name(a, 'card');
  const few = () => twin().forEach((e, i) => name(e, 'm' + i));
  few();
  const t = (moving = document.startViewTransition(() => {
    name(a, '');
    twin().forEach(e => name(e, ''));
    act();
    name(b(), 'card');
    few();
  }));
  t.ready.catch(() => {});
  t.finished
    .catch(() => {})
    .then(() => {
      if (moving === t) {
        moving = null;
        name(b(), '');
        twin().forEach(e => name(e, ''));
      }
    });
  return t.updateCallbackDone;
}
const hide = () =>
  next(() => {
    if (S.open)
      return morph(
        S,
        () => tile(from),
        () => {
          const t = $('.toast', S);
          S.close();
          if (t) body.append(t);
        },
      );
  });
const show = T =>
  next(() => {
    const id = (from = T.dataset.o);
    S.classList.toggle('vt', !!VT);
    if (S.open) return paint(T);
    return morph(
      tile(id),
      () => S,
      () => {
        S.replaceChildren(document.importNode(T.firstElementChild, true));
        paint(T);
        lift();
      },
    );
  });
function lift() {
  S.removeAttribute('open');
  S.showModal();
  S.scrollTop = 0;
  S.style.translate = '';
  const t = $('.talk', S);
  if (t) t.scrollTop = t.lastElementChild?.previousElementSibling?.offsetTop ?? 0;
  dress();
}
async function open(u, id) {
  // 미리 받아 둔 것이 있으면 바로 열고, 새것은 열린 뒤에 갈아 끼운다
  const T = ready.get(id);
  if (T && !S.open) show(T);
  try {
    const [d] = await get(u);
    await queue;
    await moving?.finished.catch(() => {});
    if (at() !== id) return;
    const N = $('#sheet', d);
    if (S.open || !N.open) put(d);
    else {
      show(N);
      put(d);
    }
  } catch (e) {
    if (!T) location.href = u;
    else say(e.message);
  }
}
const folder = on =>
  next(() => {
    // 폴더 칸이 그대로 커져 열리고, 안의 아이콘도 제자리에서 커진다
    if (F.open === on) return;
    const c = $('.fold .w', J),
      minis = () => [...$('.minis', J).children].filter(e => !e.hidden && e.offsetHeight).slice(0, 15),
      big = () => minis().map(m => $(`.b[data-at="${m.dataset.at}"] .app`, F));
    F.classList.toggle('vt', !!VT);
    return morph(
      !c?.offsetWidth ? null : on ? c : F,
      () => (on ? F : c),
      () => {
        if (!on) return F.close();
        F.removeAttribute('open');
        F.showModal();
      },
      () => (F.open ? big() : minis()),
    );
  });
function go(u, swap) {
  // 주소가 바뀌면 화면이 따라간다
  const x = new URL(u, location),
    id = x.searchParams.get('o'),
    deep = (history.state?.deep ?? 0) + 1;
  if (x.searchParams.has('f')) {
    if (!pinched()) {
      history.pushState({ f: 1 }, '', x);
      folder(true);
    }
    return;
  }
  if (!id) return x.pathname === base() ? shut() : tab(x.pathname);
  if (x.pathname !== base()) return void (location.href = x.href);
  swap ? history.replaceState(history.state, '', x) : history.pushState({ deep }, '', x);
  fold(false);
  open(x.href, id);
}
const shut = () => {
  const h = history.state;
  if (h?.deep) history.go(-h.deep);
  else if (h?.f) history.back();
  else {
    history.replaceState(null, '', base());
    hide();
    folder(false);
  }
};
function tab(path) {
  const k = +(path === '/jobs');
  if (path !== base()) history.pushState(null, '', path);
  $('.seg').dataset.at = k;
  [0, 1].forEach(n => $('#t' + n).setAttribute('aria-selected', n === k));
  $('#today').hidden = k === 1;
  J.hidden = k === 0;
  body.dataset.path = path;
  scrollTo(0, 0);
  lay();
  readyAt = -1e9;
  refresh();
}
addEventListener('popstate', () => {
  const id = at();
  if (id) return open(location.href, id);
  if (S.open) hide();
  folder(new URL(location).searchParams.has('f'));
  if (body.dataset.path !== base()) {
    body.dataset.path = base();
    tab(base());
  } else refresh();
});
addEventListener('click', e => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (pinched()) return e.preventDefault();
  const z = e.target.closest('[data-z]');
  if (z) return void zoom(gi + +z.dataset.z);
  const a = e.target.closest('a[href]'),
    pick = e.target.closest('[data-one] button'),
    slide = e.target.closest('.slide button'),
    isl = e.target.closest('#isl');
  if (pick) choose(pick);
  else if (slide && e.detail)
    e.preventDefault(); // 눌러서는 보내지 않는다. 밀어야 한다(자판은 되묻는 화면으로)
  else if (isl) fold(!isl.classList.contains('on'));
  else if (a && !a.target && a.origin === location.origin) {
    e.preventDefault();
    if (!a.matches('.grab') || !dragged) go(a.href);
    dragged = false;
  } else if (e.target === S || e.target === F) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut();
  }
  if (!isl) fold(false);
});
const fit = l => (l.dataset.v = $('input', l).value || $('input', l).placeholder); // 이름 칸은 글 길이만큼
addEventListener('change', e => {
  const i = e.target;
  if (!i.matches('.nm input')) return;
  i.value = i.value.trim() || i.placeholder;
  fit(i.parentNode);
  if (i.value !== i.defaultValue) send(i.form);
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && e.target.matches('.nm input')) {
    e.preventDefault();
    e.target.value = e.target.defaultValue;
    fit(e.target.parentNode);
    e.target.blur();
  } else if (e.key === 'Escape') S.open || F.open || moving ? (e.preventDefault(), shut()) : fold(false);
});
addEventListener('submit', e => {
  const f = e.target,
    b = e.submitter,
    sw = $('.sw', f);
  if (f.method !== 'post') return;
  e.preventDefault();
  if (f.matches('.name')) return $('.nm input', f).blur();
  if (sw) {
    const on = sw.getAttribute('aria-checked') !== 'true',
      k = sw.dataset.sw;
    for (const s of k ? document.querySelectorAll(`[data-sw="${CSS.escape(k)}"]`) : [sw]) {
      s.setAttribute('aria-checked', on);
      (s.closest('dialog') ?? s.closest('.w,.bot'))?.classList.toggle(s.closest('.bot') ? 'no' : 'off', !on);
      if (s.closest('dialog') && !s.closest('.bot'))
        S.style.setProperty('--h', on ? (tile(k)?.style.getPropertyValue('--h') ?? '#889') : '#5b5e68');
    }
  }
  if (b?.name === 'mode') {
    const x = new URL(base(), location),
      v = new FormData(f);
    x.searchParams.set('o', at());
    x.searchParams.set('ask', v.get('a'));
    for (const [k, y] of v) if (k !== 'job' && k !== 'a') x.searchParams.set(k, y);
    return go(x.href);
  }
  send(f);
  const i = $('input[name=text]', f),
    t = f.previousElementSibling;
  if (i && t?.matches('.talk')) {
    const p = document.createElement('p');
    p.textContent = i.value;
    t.append(p);
    p.scrollIntoView({ block: 'nearest' });
  } else if (i) say(i.placeholder.replace('시킬 일', '보냈어요'));
  if (i) i.value = ''; // 카드에서 보낸 것은 알림으로 답하고, 큰 카드에는 '방금 시킨 일'로 나타난다
});
// ── 작업 화면: 칸을 키우면 넘치는 것이 폴더로 들어가고, 줄이면 나온다. 고른 것은 칸의 크기라서 창이나 브라우저 배율이 바뀌어도 같은 크기로 다시 채운다 ──
const J = $('#jobs'),
  Z = $('#zoom'),
  air = new Map();
let grids = [],
  gi = 0,
  like = +localStorage.unit || 0,
  tock = 0,
  pin = null; // air: 날아가는 칸 { p 지금 [중심x, 중심y, 폭, 높이], v 속도, t 갈 곳, base 배치된 자리 }
const spot = e => [e.offsetLeft + e.offsetWidth / 2, e.offsetTop + e.offsetHeight / 2, e.offsetWidth, e.offsetHeight],
  calmly = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
function measure() {
  // 이 창에서 고를 수 있는 격자들. 가장 크게 봐도 분류마다 하나와 폴더는 남고, 가장 작게 보면 전부 나온다
  const W = J.clientWidth,
    H = J.clientHeight,
    g = parseFloat(getComputedStyle(J).columnGap),
    n = J.children.length - 1,
    kinds = +J.dataset.kinds,
    min = kinds + 4,
    few = W < 700,
    w = c => (W + g) / c - g,
    h = r => (H + g) / r - g,
    off = (c, r) => Math.abs(Math.log(w(c) / h(r) / (few ? 1.05 : 1.3)));
  let [c, r] = Array.from({ length: 9 }, (_, i) => [i + 1, Math.ceil(min / (i + 1))]).sort(
    (a, b) => off(...a) + a[0] * a[1] * 0.12 - off(...b) - b[0] * b[1] * 0.12,
  )[0];
  for (grids = []; ; ) {
    const x = [c, r, Math.sqrt(w(c) * h(r)), (w(c) / h(r)).toFixed(1), 0];
    if (!grids.length || room(c, r, n, kinds) > room(...grids.at(-1).slice(0, 2), n, kinds)) grids.push(x);
    if (room(c, r, n, kinds) === n) break;
    off(c + 1, r) <= off(c, r + 1) ? c++ : r++;
    if (w(c) < 74 || h(r) < 62) {
      grids.at(-1)[4] = 1;
      break;
    }
  }
  const near = to => grids.reduce((b, x, i) => (Math.abs(Math.log(x[2] / to)) < Math.abs(Math.log(grids[b][2] / to)) ? i : b), 0),
    easy = near(few ? 110 : 150),
    all = grids.findIndex(([c, r]) => room(c, r, n, kinds) >= +J.dataset.on); // 처음에는 켜진 것이 다 보일 만큼, 다만 글이 편히 읽히는 크기까지만
  gi = like ? near(like) : all < 0 ? easy : Math.min(all, easy);
}
const look = () =>
  new Map([...J.children].filter(e => air.has(e) || !e.hidden).map(e => [e, air.get(e) ?? { p: spot(e), v: [0, 0, 0, 0], base: spot(e) }])); // 지금 보이는 자리
function lay(was, got) {
  // 지금 격자대로 놓는다. was(있던 자리)를 주면 거기서 새 자리로 날아간다
  if (!J.clientWidth) return;
  J.dataset.fit = '';
  measure();
  const n = J.children.length - 1,
    [c, r, , shape, tight] = grids[gi],
    { cap, spots } = got ?? pack(),
    pe = held(),
    out = n - cap - (pe?.dataset.at >= cap),
    fold = J.lastElementChild,
    den = was && was.get(fold)?.base,
    fly = was && !calmly();
  for (const [e] of air) bare(e);
  air.clear();
  J.style.setProperty('--c', c);
  J.style.setProperty('--n', r);
  fold.hidden = !out;
  for (const e of document.querySelectorAll('#jobs [data-at],#folder [data-at]'))
    e.hidden = e.dataset.at === pe?.dataset.at ? !e.matches('.cell') : e.matches('.cell') ? e.dataset.at >= cap : e.dataset.at < cap;
  [...J.children]
    .filter(e => !e.hidden)
    .forEach((e, i) => {
      e.style.gridArea = spots[i] ?? '';
    });
  $('strong b', fold).textContent = out + '개';
  document.cookie = `grid=${c}x${r}x${shape}x${tight};path=/;max-age=31536000;samesite=lax`;
  Z.hidden = false;
  const i = $('input', Z),
    o = $('output', Z);
  i.max = grids.length - 1;
  i.value = grids.length - 1 - gi;
  i.setAttribute('aria-valuetext', (o.textContent = out ? `${n - out}개` : `${n}개 모두`));
  $('[data-z="1"]', Z).disabled = gi === grids.length - 1;
  $('[data-z="-1"]', Z).disabled = !gi;
  if (!fly) return;
  const now = new Map([...J.children].filter(e => !e.hidden).map(e => [e, spot(e)])),
    mouth = now.get(fold) ?? den ?? [J.clientWidth, J.clientHeight, 0, 0],
    seed = (m, b) => [m[0], m[1], 30, (30 * b[3]) / b[2]];
  let k = 0;
  for (const e of J.children) {
    const a = was.get(e),
      b = now.get(e);
    if (!a && !b) continue;
    if (a && b && Math.hypot(...b.map((x, i) => x - a.p[i])) < 1) continue;
    if (!b) {
      e.hidden = false;
      const [x, y, w, h] = a.base;
      Object.assign(e.style, {
        gridArea: '',
        position: 'absolute',
        left: x - w / 2 + 'px',
        top: y - h / 2 + 'px',
        width: w + 'px',
        height: h + 'px',
        zIndex: 2,
      });
    } // 폴더로 들어가는 칸은 있던 자리에 띄워 놓고 보낸다
    const base = b ?? a.base;
    air.set(e, {
      p: a?.p ?? seed(e === fold ? b : (den ?? mouth), base),
      v: a?.v ?? [0, 0, 0, 0],
      b: a?.b,
      t: b ?? seed(mouth, base),
      base,
      out: !b,
      fade: !a || !b || a.fade,
      wait: !a || !b ? k++ * 0.014 : pe && e !== pe ? 0.07 : 0,
    });
    if (e === pe) e.style.zIndex = 1; // 키우는 카드가 먼저 움직이고 나머지가 뒤따라 비킨다
  }
  J.classList.add('fly');
  for (const [e, a] of air) draw(e, a);
  if (!tock) {
    let last = performance.now();
    tock = requestAnimationFrame(function step(t) {
      const dt = Math.min(0.06, Math.max(0, t - last) / 1000);
      last = t;
      for (const [e, a] of air) move(e, a, dt);
      tock = air.size ? requestAnimationFrame(step) : (J.classList.remove('fly'), 0);
    });
  }
}
const bare = e => {
  const a = e.style.gridArea;
  e.removeAttribute('style');
  e.style.gridArea = a;
  e.firstElementChild.style.transform = e.firstElementChild.lastElementChild.style.transform = '';
};
function land(e, a) {
  air.delete(e);
  bare(e);
  if (a.out) {
    e.hidden = true;
    const f = air.get(J.lastElementChild);
    if (f) {
      f.v[2] += 90;
      f.v[3] += 70;
    }
  }
} // 칸을 삼킨 폴더는 살짝 부푼다
function move(e, a, dt) {
  if ((a.wait -= dt) > 0) return;
  const { p, v, t } = a;
  for (let n = 0; n < 4; n++)
    for (let i = 0; i < 4; i++) {
      v[i] += (((t[i] - p[i]) * 230 - v[i] * 25) * dt) / 4;
      p[i] += (v[i] * dt) / 4;
    }
  a.b = (a.b ?? 0) + (Math.max(0, Math.min(9, (Math.hypot(v[0], v[1]) - 320) * 0.0046)) - (a.b ?? 0)) * (1 - Math.exp(-dt * 38)); // 번짐의 세기는 빠르기를 한 박자 늦게 따라간다. 빠를 때만 생기고, 켜지고 꺼지는 순간이 보이지 않는다
  const far = Math.hypot(t[0] - p[0], t[1] - p[1]) + Math.abs(t[2] - p[2]);
  (a.out ? far < 9 : far < 0.5 && Math.hypot(...v) < 9) ? land(e, a) : draw(e, a);
}
function draw(e, { p: [x, y, w, h], v, b = 0, base: [X, Y, W, H], fade }) {
  // 번짐은 가는 쪽으로만: 그 방향으로 눌러 놓고(q) 흐린 뒤 도로 늘린다. q는 1에서 이어져 커진다. 글과 아이콘은 찌그러지지 않게 안에서 되돌린다
  const sx = w / W,
    sy = h / H,
    k = Math.min(sx, sy),
    on = b > 0.3,
    soft = Math.min(b, 0.9 + b * 0.09),
    q = on ? b / soft : 1,
    a = Math.atan2(v[1], v[0]),
    box = e.firstElementChild;
  e.style.transform = `translate(${x - X}px,${y - Y}px)${on ? ` rotate(${a}rad) scale(${q},1)` : ''}`;
  e.style.filter = on ? `blur(${soft}px)` : '';
  e.style.opacity = fade ? Math.max(0, Math.min(1, (w - 30) / W / 0.4)) : '';
  box.style.transform = `${on ? `scale(${1 / q},1) rotate(${-a}rad) ` : ''}scale(${sx},${sy})`;
  box.lastElementChild.style.transform = `scale(${k / sx},${k / sy})`;
}
const held = () => (pin && grids[gi]?.join() === pin.g && $(`#jobs>[data-k="${CSS.escape(pin.k)}"]`)) || (pin = null),
  items = () => [...J.children].slice(0, -1).map(e => [+e.dataset.at, +e.dataset.c]); // 박아 둔 카드. 격자가 바뀌었거나 카드가 없어졌으면 푼다
function pack() {
  const [c, r, , shape, tight] = grids[gi],
    e = held(),
    [w, h] = e ? pin.sizes.at(-1) : [];
  return (
    (e && plan(items(), c, r, +shape, tight, [[...J.children].indexOf(e), Math.min(pin.x, c - w + 1), Math.min(pin.y, r - h + 1), w, h])) ||
    ((pin = null), plan(items(), c, r, +shape, tight))
  );
}
function grow(e, d) {
  // 커서를 올린 카드만 제자리에서 한 단계 키우거나(d 1) 줄인다(d -1). 격자는 그대로이고 나머지가 둘레에 다시 놓인다. 분류마다 하나와 폴더가 남지 못하게 되면 더 크지 않는다. 키웠으면 1
  if (
    d > 0 &&
    [...e.querySelectorAll('.x>div>*,.x dd small,.days>*,.say')].every(s => s.offsetHeight) &&
    ![...e.querySelectorAll('.x li')].some(l => l.offsetLeft) &&
    getComputedStyle($('.x>div', e)).visibility === 'visible'
  )
    return; // 숨은 것이 없으면 더 키우지 않는다
  const was = look(),
    [c, r, , shape] = grids[gi],
    old = pin,
    [y, x, h, w] = e.style.gridArea.match(/\d+/g).map(Number),
    p = e === held() ? pin : { k: e.dataset.k, g: grids[gi].join(), x, y, sizes: [[w, h]] },
    far = ([a, b]) => Math.abs(Math.log(((a / b) * shape) / 1.45));
  if (d < 0) {
    pin = p.sizes.length > 2 ? { ...p, sizes: p.sizes.slice(0, -1) } : null;
    return lay(was);
  }
  for (const s of [
    [w + 1, h],
    [w, h + 1],
  ]
    .filter(s => s[0] <= c && s[1] <= r)
    .sort((a, b) => far(a) - far(b))) {
    pin = { ...p, sizes: [...p.sizes, s] };
    const got = pack();
    if (pin) {
      lay(was, got);
      return 1;
    }
  }
  pin = old;
}
function zoom(i) {
  i = Math.max(0, Math.min(grids.length - 1, i));
  if (i === gi || !J.clientWidth) return;
  localStorage.unit = like = grids[i][2];
  lay(look());
  const o = $('output', Z);
  o.classList.remove('say');
  o.offsetWidth;
  o.classList.add('say');
}
Z.addEventListener('input', e => zoom(grids.length - 1 - e.target.value));
let turn = 0,
  wheel,
  hot;
addEventListener(
  'wheel',
  e => {
    if (!e.ctrlKey || !J.clientWidth || S.open || F.open) return;
    e.preventDefault();
    if (!wheel) hot = e.target.closest?.('#jobs>.cell:not(.fold)');
    clearTimeout(wheel);
    wheel = setTimeout(() => (turn = wheel = 0), 200);
    turn += e.deltaY * (e.deltaMode ? 30 : 1);
    if (Math.abs(turn) >= 30) {
      const d = Math.sign(turn),
        mine = hot && hot === held();
      if (!(hot && (d < 0 || mine) && grow(hot, -d)) && !mine) zoom(gi + d);
      turn = 0;
    }
  },
  { passive: false },
); // Ctrl+휠과 트랙패드 벌리기. 카드 위에서 키우면 그 카드만 큰다(손짓이 끝날 때까지 처음 가리킨 카드를 잡는다). 더 보여 줄 것이 없는 카드면 전체를 키우고, 이미 키워 둔 카드가 다 찼으면 그대로 둔다
const tips = new Map();
let gap0 = 0,
  pinch = -1e9;
const pinched = () => performance.now() - pinch < 350,
  apart = () => {
    const [a, b] = [...tips.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }; // 두 손가락으로 벌리고 오므리기
J.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  tips.set(e.pointerId, [e.clientX, e.clientY]);
  if (tips.size === 2) gap0 = apart();
});
addEventListener('pointermove', e => {
  if (!tips.has(e.pointerId)) return;
  tips.set(e.pointerId, [e.clientX, e.clientY]);
  if (tips.size !== 2) return;
  pinch = performance.now();
  const x = apart() / gap0;
  if (x > 1.2 || x < 0.83) {
    gap0 = apart();
    zoom(gi + (x > 1 ? -1 : 1));
  }
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => tips.delete(e.pointerId));
new ResizeObserver(() => {
  if (J.clientWidth) {
    const g = grids[gi]?.join();
    if (g) measure();
    if (g !== grids[gi]?.join()) lay(g && look());
  }
}).observe(J); // 창이나 배율이 바뀌면 같은 크기로 다시 채운다
// ── 날짜 고르기와 밀어서 제출 ──
function choose(b) {
  const i = $('input', b.closest('.field')),
    [d, t] = i.value.split('T');
  i.value = b.parentNode.dataset.one === 'd' ? `${b.dataset.v}T${t}` : `${d}T${b.dataset.v}`;
  press(i);
}
const press = i => {
  const v = i.value.split('T');
  i.closest('.field')
    .querySelectorAll('[data-one] button')
    .forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v[+(b.parentNode.dataset.one === 't')]));
};
addEventListener('input', e => {
  if (e.target.type === 'datetime-local') press(e.target);
  else if (e.target.matches('.nm input')) fit(e.target.parentNode);
});
let grip = null,
  dragged = false,
  sent = null;
const wide = el => el.clientWidth - 60,
  push = (el, p) => {
    el.style.setProperty('--x', p * wide(el) + 'px');
    el.style.setProperty('--p', p);
  };
addEventListener('pointerdown', e => {
  const b = e.target.closest('.slide:not(.ok) button');
  if (!b) return;
  const el = b.parentNode;
  grip = { el, x0: e.clientX, p: 0 };
  el.classList.add('hold');
  b.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', e => {
  if (!grip) return;
  grip.p = Math.max(0, Math.min(1, (e.clientX - grip.x0) / wide(grip.el)));
  push(grip.el, grip.p);
});
const drop = () => {
  if (!grip) return;
  const { el, p } = grip;
  grip = null;
  el.classList.remove('hold');
  if (p < 0.88 || !el.closest('form').reportValidity()) return push(el, 0);
  push(el, 1);
  el.classList.add('ok');
  $('span', el).textContent = '확인하는 중';
  send(el.closest('form'), { mode: 'go' });
};
addEventListener('pointerup', drop);
addEventListener('pointercancel', drop);
function dress() {
  for (const el of document.querySelectorAll('.slide.ok')) if (!el.style.getPropertyValue('--x')) push(el, 1);
  if ($('.slide[data-busy]', S)) sent = at();
  else if (sent && $('.slide[data-done]', S)) {
    const o = sent;
    sent = null;
    setTimeout(() => S.open && at() === o && shut(), 1100);
  }
  tick();
}
// ── 지금 도는 것, 끌어내려 닫기 ──
function tick() {
  const el = $('#isl'),
    { began, took } = el.dataset;
  if (!began) return;
  const s = Math.max(0, Math.floor(clock() - began)),
    t = `${Math.floor(s / 60)}:${two(s % 60)}`;
  el.querySelectorAll('time').forEach(x => {
    if (x.textContent !== t) x.textContent = t;
  });
  if (+took) el.querySelectorAll('circle+circle').forEach(c => (c.style.strokeDashoffset = 100 - Math.min(s / took, 1) * 100));
  if (el.classList.contains('on')) el.style.setProperty('--open', $('.l', el).offsetHeight + 'px');
}
const fold = on => {
  const el = $('#isl');
  on &&= 'began' in el.dataset;
  el.classList.toggle('on', on);
  el.style.setProperty('--open', $('.l', el).offsetHeight + 'px');
  $('.tap', el).setAttribute('aria-expanded', on);
};
setInterval(tick, 1000);
let y0 = null;
addEventListener('pointerdown', e => {
  if (e.target.closest('.grab')) {
    y0 = e.clientY;
    dragged = false;
    e.target.setPointerCapture(e.pointerId);
  }
});
addEventListener('pointermove', e => {
  if (y0 !== null) S.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`;
});
addEventListener('pointerup', e => {
  if (y0 === null) return;
  const d = e.clientY - y0;
  y0 = null;
  dragged = Math.abs(d) > 6;
  if (d <= 110) S.style.translate = '';
  else shut();
});
$('main').addEventListener('dragstart', e => e.preventDefault());
S.addEventListener('dragstart', e => e.preventDefault());
lay();
if (F.hasAttribute('open')) {
  F.removeAttribute('open');
  F.showModal();
}
if (S.hasAttribute('open')) {
  from = S.dataset.o;
  lift();
}
{
  const u = new URL(location);
  did = u.searchParams.get('did') ?? '';
  if (did) {
    u.searchParams.delete('did');
    history.replaceState(history.state, '', u);
  }
  const t = $('.toast');
  if (t) toast(t);
}
document.addEventListener('visibilitychange', () => document.hidden || refresh());
dress();
setTimeout(warm, 600);
timer = setTimeout(refresh, (+body.dataset.poll || 30) * 1000);
