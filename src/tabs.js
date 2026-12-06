// Điều hướng của trang xưởng phim: thanh bên (các màn hình) + tab con trong từng thẻ.
//  - Màn hình: nút [data-tab=X] ↔ <section class="view" data-view=X>; màn hình chỉ có khi chạy bằng CHAY_GAME mang [data-local].
//  - Tab con: <div class="subtabs" data-group=G> với nút [data-sub=K] ↔ phần tử .pane[data-pane=K] trong cùng thẻ .tabhost.
//    Pane có thuộc tính hidden (tính năng không dùng được) thì nút của nó cũng ẩn.
// Màn hình / tab con đang mở được nhớ trong localStorage.
const KEY = 'gss.tab', SUB = 'gss.sub.';
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
const navBtns = () => [...document.querySelectorAll('.navbtn[data-tab]')];
const usable = b => b && !b.hidden;
const listeners = [];

export function showTab(name, { focus = false, scroll = true } = {}) {
  const btn = navBtns().find(b => b.dataset.tab === name);
  if (!usable(btn)) name = 'studio';
  for (const b of navBtns()) { const on = b.dataset.tab === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
  for (const v of document.querySelectorAll('.view[data-view]')) { if (v.dataset.view === name) v.dataset.active = '1'; else delete v.dataset.active; }
  store.set(KEY, name);
  if (scroll) window.scrollTo({ top: 0 });
  listeners.forEach(f => f(name));
}
export const currentTab = () => navBtns().find(b => b.getAttribute('aria-selected') === 'true')?.dataset.tab || 'studio';
export const onTab = f => listeners.push(f);

/** Chạy bằng CHAY_GAME: hiện các màn hình cần máy (Agent, Video, TikTok) rồi mở lại màn hình lần trước. */
export function revealLocal() {
  document.querySelectorAll('[data-local]').forEach(e => e.hidden = false);
  const saved = store.get(KEY); if (saved && saved !== currentTab()) showTab(saved, { scroll: false });
}

/** Số / chấm trạng thái trên nút màn hình ở thanh bên. kind: '' (đỏ) | 'on' (xanh lá) | 'busy' (xanh dương). */
export function setBadge(name, text, kind = '') {
  const b = document.getElementById('badge-' + name); if (!b) return;
  b.hidden = text === '' || text == null; b.textContent = text ?? ''; b.dataset.kind = kind;
}

// ---------------------------------------------------------------- tab con
const bars = new Map();   // group → {bar, host}
function panesOf(host) { return [...host.querySelectorAll('.pane[data-pane]')].filter(p => p.closest('.tabhost') === host); }
function subButtons(bar) { return [...bar.querySelectorAll('button[data-sub]')]; }

export function showSub(group, key, { focus = false, remember = true } = {}) {
  const g = bars.get(group); if (!g) return;
  const btns = subButtons(g.bar), panes = panesOf(g.host);
  const ok = k => { const p = panes.find(x => x.dataset.pane === k); return p && !p.hidden; };
  if (!ok(key)) key = btns.map(b => b.dataset.sub).find(ok);
  for (const b of btns) { const on = b.dataset.sub === key; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
  for (const p of panes) { if (p.dataset.pane === key) p.dataset.active = '1'; else delete p.dataset.active; }
  if (remember && key) store.set(SUB + group, key);
}
/** Số nhỏ cạnh tên tab con (vd số video trong hàng chờ). */
export function setSubCount(group, key, n) {
  const b = bars.get(group)?.bar.querySelector(`button[data-sub="${key}"]`); if (!b) return;
  let c = b.querySelector('.cnt'); if (!n) { c?.remove(); return; }
  if (!c) { c = document.createElement('span'); c.className = 'cnt'; b.append(c); } c.textContent = n;
}

function syncHidden(group) {
  const g = bars.get(group); const panes = panesOf(g.host);
  for (const b of subButtons(g.bar)) { const h = !!panes.find(p => p.dataset.pane === b.dataset.sub)?.hidden; if (b.hidden !== h) b.hidden = h; }   // chỉ đổi khi khác (không thì MutationObserver lặp vô tận)
  const cur = subButtons(g.bar).find(b => b.getAttribute('aria-selected') === 'true');
  if (!cur || cur.hidden) showSub(group, store.get(SUB + group), { remember: false });
}

function arrows(list, e, horiz, pick) {
  const keys = horiz ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const vis = list.filter(usable); const i = vis.indexOf(document.activeElement);
  if (i < 0) return;
  let j = null;
  if (e.key === keys[0]) j = (i - 1 + vis.length) % vis.length; else if (e.key === keys[1]) j = (i + 1) % vis.length;
  else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = vis.length - 1;
  if (j == null) return; e.preventDefault(); pick(vis[j]);
}

export function setupTabs() {
  const nav = navBtns();
  nav.forEach(b => b.onclick = () => showTab(b.dataset.tab));
  document.querySelector('.nav')?.addEventListener('keydown', e => arrows(navBtns(), e, matchMedia('(max-width:860px)').matches, b => showTab(b.dataset.tab, { focus: true })));
  for (const bar of document.querySelectorAll('.subtabs[data-group]')) {
    const group = bar.dataset.group, host = bar.closest('.tabhost');
    bars.set(group, { bar, host });
    subButtons(bar).forEach(b => b.onclick = () => showSub(group, b.dataset.sub));
    bar.addEventListener('keydown', e => arrows(subButtons(bar), e, true, b => showSub(group, b.dataset.sub, { focus: true })));
    new MutationObserver(recs => { if (recs.some(r => r.target.classList?.contains('pane'))) syncHidden(group); }).observe(host, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    showSub(group, store.get(SUB + group), { remember: false }); syncHidden(group);
  }
  showTab(store.get(KEY) || 'studio', { scroll: false });
}
