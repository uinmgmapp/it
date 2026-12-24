import './shared/fonts';
import './shared/styles.css';
import './app.css';
import { sb, whoami, errText, type Whoami } from './shared/supabase';
import { requireSession, ensureMfa, signOut, notice } from './shared/auth';
import { h, mount, toast, fmtDate, fmtDateTime } from './shared/ui';
import { t, lang } from './shared/i18n';
import { shell, card, field, sheet } from './shared/shell';
import { navGroups } from './shared/nav';
import { tx, type TKey } from './text';

type Req = { id: string; ref: string; kind: 'grant' | 'remove'; system_id: string; system_code: string; system_name: string; for_id: string; for_name: string;
  requested_by: string; requested_by_name: string; level: string; reason: string | null; needed_by: string | null; status: string;
  supervisor_name: string | null; supervisor_at: string | null; owner_name: string | null; owner_at: string | null; done_by_name: string | null; done_at: string | null;
  note: string | null; created_at: string; for_supervisor_id: string | null; system_owner_id: string | null };
type Acc = { id: string; system_id: string; system_code: string; system_name: string; employee_id: string; employee_name: string; employee_status: string;
  level: string; granted_at: string; granted_by_name: string | null; removed_at: string | null };
type Sys = { id: string; code: string; name: string; name_th: string | null; asset_type: string | null; owner_id: string | null; owner_name: string | null };
type Person = { id: string; full_name: string; email: string; supervisor_id: string | null };

const TABS = ['dashboard', 'work', 'requests', 'access', 'systems'] as const;
const SIDE: readonly string[] = ['dashboard', 'work'];
type Tab = typeof TABS[number];
const OPEN = ['supervisor', 'owner', 'it'];

const root = document.getElementById('app')!;
let me: Whoami;
let tab: Tab = (TABS as readonly string[]).includes(location.hash.slice(1)) ? location.hash.slice(1) as Tab : 'dashboard';
let reqs: Req[] = [], acc: Acc[] = [], systems: Sys[] = [], people: Person[] = [];
let q = '';

const isIt = () => Boolean(me.access.admin || me.access.it);
const myId = () => me.employee!.id;
const opt = (v: string, label: string, sel = false) => h('option', { value: v, selected: sel || undefined }, label);
const d = (iso: string | null) => (iso ? fmtDate(iso.slice(0, 10), lang) : '');
const sname = (s: Sys) => (lang === 'th' && s.name_th ? s.name_th : s.name);
const pill = (s: string) => h('span', { class: `pill ${s === 'granted' || s === 'removed' ? 'grn' : s === 'rejected' ? 'red' : OPEN.includes(s) ? 'amb' : ''}` }, tx(('st_' + s) as TKey));
const goTab = (k: Tab) => { tab = k; history.replaceState(null, '', '#' + k); render(); };
const kpi = (v: number, l: string, tone = '', go?: () => void) =>
  h(go ? 'button' : 'div', { class: `kpi ${tone}`, onclick: go }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));

/** Requests that wait on me: as supervisor, as system owner, or as IT. Never my own. */
const forMe = () => reqs.filter((r) => r.for_id !== myId() && (
  (r.status === 'supervisor' && (r.for_supervisor_id === myId() || me.access.admin)) ||
  (r.status === 'owner' && (r.system_owner_id === myId() || me.access.admin)) ||
  (r.status === 'it' && isIt())));

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) { toast(errText(error), 'err'); throw error; }
  return data as T;
}

async function start() {
  await requireSession(root);
  try { me = await whoami(); } catch (e) { notice(root, tx('title'), errText(e)); return; }
  if (!me.employee) { notice(root, tx('title'), t('notLinked'), h('button', { class: 'go', onclick: signOut }, t('signOut'))); return; }
  await loadAll();
  render();
}

async function loadAll() {
  const [r, a, s, p] = await Promise.all([
    sb.from('access_requests').select('*').order('created_at', { ascending: false }).limit(500),
    sb.from('system_access').select('*').is('removed_at', null).order('system_name').limit(5000),
    sb.rpc('it_systems'),
    sb.rpc('it_people'),
  ]);
  reqs = (r.data ?? []) as Req[]; acc = (a.data ?? []) as Acc[]; systems = (s.data ?? []) as Sys[]; people = (p.data ?? []) as Person[];
}
async function refresh() { await loadAll(); render(); }

function render() {
  const waiting = forMe().length;
  const view = shell({
    root, active: tab === 'dashboard' ? 'dash' : tab === 'work' ? 'work' : 'it', brand: tx('title'),
    groups: navGroups(me, '../', { dash: { href: undefined, onclick: () => goTab('dashboard') }, work: { href: undefined, onclick: () => goTab('work'), count: waiting || undefined } }),
    title: tx(tab), crumb: tx('title'), user: me.employee?.email ?? '', onLang: render, tab,
    acts: [h('button', { class: 'btn p', onclick: () => newRequest() }, '+ ' + tx('newRequest'))],
    tabs: TABS.filter((k) => !SIDE.includes(k)).map((k) => ({ key: k, label: tx(k), onclick: () => goTab(k) })),
  });
  mount(view, tab === 'dashboard' ? dashboardView() : tab === 'work' ? workView() : tab === 'requests' ? requestsView() : tab === 'access' ? accessView() : systemsView());
}

// ---------- dashboard ----------
function dashboardView() {
  const open = reqs.filter((r) => OPEN.includes(r.status));
  const leavers = acc.filter((a) => a.employee_status === 'left');
  const mine = acc.filter((a) => a.employee_id === myId());
  return [
    h('div', { class: 'kpis' },
      kpi(forMe().length, tx('kpiYou'), forMe().length ? 'amb' : '', () => goTab('work')),
      kpi(open.length, tx('kpiOpen'), '', () => goTab('requests')),
      isIt() ? kpi(acc.length, tx('kpiAccess'), '', () => goTab('access')) : null,
      isIt() ? kpi(leavers.length, tx('kpiLeavers'), leavers.length ? 'red' : '', () => goTab('access')) : null),
    h('div', { class: 'banner info' }, tx('flowHelp')),
    card(tx('yourAccess'), mine.length ? h('ul', { class: 'list' }, mine.map((a) => h('li', null,
      h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, a.system_code), ' ', a.system_name), h('div', { class: 'xs mut' }, `${a.level} · ${tx('since')} ${d(a.granted_at)}`)),
      h('button', { class: 'btn sm ghost', onclick: () => newRequest(a.system_id, myId(), 'remove') }, tx('removeAccess'))))) : h('div', { class: 'empty' }, tx('nothing')), { flush: true }),
    card(tx('yourRequests'), reqList(reqs.filter((r) => r.requested_by === myId() || r.for_id === myId()).slice(0, 10)), { flush: true }),
  ];
}

// ---------- my work ----------
function workView() {
  const list = forMe();
  return list.length ? card(`${tx('waitingYou')} (${list.length})`, reqList(list), { flush: true }) : h('div', { class: 'empty' }, tx('allClear'));
}

// ---------- requests ----------
function reqList(list: Req[]) {
  if (!list.length) return h('div', { class: 'empty' }, tx('nothing'));
  return h('ul', { class: 'list' }, list.map((r) => h('li', { class: 'r', onclick: () => showRequest(r) },
    h('div', { class: 'grow' },
      h('div', null, h('span', { class: 'ref' }, r.ref), ' ', h('b', null, r.for_name), ` · ${r.system_name} · ${r.level}`, r.kind === 'remove' ? [' ', h('span', { class: 'pill' }, tx('k_remove'))] : null),
      h('div', { class: 'xs mut' }, [fmtDateTime(r.created_at, lang), r.requested_by !== r.for_id ? `${tx('requestedBy')} ${r.requested_by_name}` : null, r.reason].filter(Boolean).join(' · '))),
    pill(r.status))));
}

function requestsView() {
  const open = reqs.filter((r) => OPEN.includes(r.status)), closed = reqs.filter((r) => !OPEN.includes(r.status)).slice(0, 50);
  return [
    card(`${tx('allOpen')} (${open.length})`, reqList(open), { flush: true }),
    card(tx('recent'), reqList(closed), { flush: true }),
  ];
}

function showRequest(r: Req) {
  const mine = forMe().some((x) => x.id === r.id);
  const note = h('textarea', { rows: 2 });
  const step = (label: string, who: string | null, at: string | null, active: boolean) => h('li', null,
    h('div', { class: 'grow' }, h('div', { class: active ? 'b' : '' }, label), h('div', { class: 'xs mut' }, who ? `${who} · ${fmtDateTime(at!, lang)}` : '—')),
    who ? h('span', { class: 'pill grn' }, '✓') : active ? h('span', { class: 'pill amb' }, '…') : null);
  const decide = async (ok: boolean) => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('access_decide', { p_id: r.id, p_approve: ok, p_note: note.value.trim() || null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  };
  const { close } = sheet(`${r.ref} · ${r.system_name}`, [
    h('div', { class: 'row' }, pill(r.status), h('span', { class: 'pill' }, tx(('k_' + r.kind) as TKey))),
    h('div', { class: 'fg' },
      h('div', { class: 'fl' }, h('label', null, tx('person')), h('div', null, r.for_name)),
      h('div', { class: 'fl' }, h('label', null, tx('level')), h('div', null, r.level)),
      h('div', { class: 'fl' }, h('label', null, tx('requestedBy')), h('div', null, `${r.requested_by_name} · ${fmtDateTime(r.created_at, lang)}`)),
      r.needed_by ? h('div', { class: 'fl' }, h('label', null, tx('neededBy')), h('div', null, d(r.needed_by))) : null,
      r.reason ? h('div', { class: 'fl full' }, h('label', null, tx('reason')), h('div', null, r.reason)) : null,
      r.note ? h('div', { class: 'fl full' }, h('label', null, tx('note')), h('div', null, r.note)) : null),
    h('div', { class: 'dsec' }, tx('steps')),
    h('ul', { class: 'list' },
      r.kind === 'grant' ? step(tx('supStep'), r.supervisor_name, r.supervisor_at, r.status === 'supervisor') : null,
      r.kind === 'grant' ? step(tx('ownerStep'), r.owner_name, r.owner_at, r.status === 'owner') : null,
      step(tx('itStep'), r.status === 'granted' || r.status === 'removed' ? r.done_by_name : null, r.done_at, r.status === 'it')),
    mine ? [h('div', { class: 'mut sm' }, tx('mfa')), field(tx('note'), note, { full: true })] : null,
  ] as Node[], [
    r.requested_by === myId() && OPEN.includes(r.status) ? h('button', { type: 'button', class: 'btn', onclick: async () => {
      try { await rpc('access_cancel', { p_id: r.id }); close(); await refresh(); } catch { /* shown */ } } }, tx('cancelReq')) : null,
    mine ? h('button', { type: 'button', class: 'btn', onclick: () => decide(false) }, tx('reject')) : null,
    mine ? h('button', { type: 'button', class: 'btn p', onclick: () => decide(true) },
      r.status === 'it' ? (r.kind === 'grant' ? tx('grant') : tx('doRemove')) : tx('approve')) : null,
  ] as Node[]);
}

function newRequest(sys?: string, who?: string, kind: 'grant' | 'remove' = 'grant') {
  if (!systems.length) { toast(tx('noSystems'), 'err'); return; }
  const s = h('select', { required: true }, systems.map((x) => opt(x.id, `${x.code} · ${sname(x)}`, x.id === sys)));
  const p = h('select', null, people.map((x) => opt(x.id, x.id === myId() ? `${x.full_name} (${tx('me')})` : x.full_name, x.id === (who ?? myId()))));
  const level = h('input', { value: 'User', list: 'levels' });
  const reason = h('textarea', { rows: 2, required: kind === 'grant' });
  const by = h('input', { type: 'date' });
  const ownerLine = h('div', { class: 'xs mut' });
  const showOwner = () => { const x = systems.find((y) => y.id === s.value); ownerLine.textContent = `${tx('owner')}: ${x?.owner_name ?? tx('noOwner')}`; };
  s.addEventListener('change', showOwner); showOwner();
  const { close } = sheet(kind === 'grant' ? tx('newRequest') : tx('removeAccess'), [
    kind === 'grant' ? h('div', { class: 'mut sm' }, tx('flowHelp')) : null,
    h('div', { class: 'fg' }, field(tx('system'), s), field(tx('person'), p), field(tx('level'), level, { help: tx('levelHelp') }), kind === 'grant' ? field(tx('neededBy'), by) : null),
    ownerLine, field(tx('reason'), reason, { full: true }),
    h('datalist', { id: 'levels' }, ['User', 'Read only', 'Power user', 'Admin'].map((x) => h('option', { value: x }))),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, kind === 'grant' ? tx('newRequest') : tx('removeAccess'))], async () => {
    try {
      await rpc('access_request', { p_system: s.value, p_for: p.value, p_level: level.value, p_reason: reason.value.trim() || null, p_needed_by: by.value || null, p_kind: kind });
      close(); toast(tx('sent')); tab = 'dashboard'; await refresh();
    } catch { /* shown */ }
  });
}

// ---------- who has access ----------
function accessView() {
  const ql = q.toLowerCase();
  const list = acc.filter((a) => !ql || a.employee_name.toLowerCase().includes(ql) || a.system_name.toLowerCase().includes(ql) || a.system_code.toLowerCase().includes(ql));
  const search = h('input', { type: 'search', placeholder: tx('search'), value: q });
  search.addEventListener('input', () => { q = search.value; const pos = search.selectionStart; render(); const s2 = document.querySelector<HTMLInputElement>('.filters input'); s2?.focus(); s2?.setSelectionRange(pos, pos); });
  return [
    h('div', { class: 'filters' }, search, isIt() ? h('button', { class: 'btn', onclick: () => recordExisting() }, '+ ' + tx('recordExisting')) : null),
    card(`${tx('access')} (${list.length})`, list.length ? h('div', { class: 'tw' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, [tx('system'), tx('person'), tx('level'), tx('since'), ''].map((x) => h('th', null, x)))),
      h('tbody', null, list.map((a) => h('tr', null,
        h('td', null, h('span', { class: 'ref' }, a.system_code), ' ', a.system_name),
        h('td', null, a.employee_name, a.employee_status === 'left' ? [' ', h('span', { class: 'pill red' }, tx('leftCo'))] : null),
        h('td', { class: 'sm' }, a.level), h('td', { class: 'sm' }, d(a.granted_at)),
        h('td', null, h('button', { class: 'btn sm ghost', onclick: () => newRequest(a.system_id, a.employee_id, 'remove') }, tx('removeAccess')))))))) : h('div', { class: 'empty' }, tx('nothing')), { flush: true }),
  ];
}

function recordExisting() {
  if (!systems.length) { toast(tx('noSystems'), 'err'); return; }
  const s = h('select', null, systems.map((x) => opt(x.id, `${x.code} · ${sname(x)}`)));
  const p = h('select', null, people.map((x) => opt(x.id, x.full_name)));
  const level = h('input', { value: 'User' });
  const { close } = sheet(tx('recordExisting'), [h('div', { class: 'mut sm' }, tx('recordHelp')),
    h('div', { class: 'fg' }, field(tx('system'), s), field(tx('person'), p), field(tx('level'), level))],
  [h('button', { type: 'submit', class: 'btn p' }, tx('save'))], async () => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('it_record_access', { p_system: s.value, p_employee: p.value, p_level: level.value, p_remove: false }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

// ---------- systems ----------
function systemsView() {
  return card(`${tx('systems')} (${systems.length})`, systems.length ? h('div', { class: 'tw' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, [tx('system'), tx('owner'), tx('access'), ''].map((x) => h('th', null, x)))),
    h('tbody', null, systems.map((s) => h('tr', null,
      h('td', null, h('span', { class: 'ref' }, s.code), ' ', sname(s), s.asset_type ? h('div', { class: 'xs mut' }, s.asset_type) : null),
      h('td', { class: 'sm' }, s.owner_name ?? h('span', { class: 'pill amb' }, tx('noOwner'))),
      h('td', { class: 'sm' }, String(acc.filter((a) => a.system_id === s.id).length)),
      h('td', null, h('button', { class: 'btn sm', onclick: () => newRequest(s.id) }, tx('newRequest')))))))) : h('div', { class: 'empty' }, tx('noSystems')), {
    flush: true, acts: isIt() ? [h('a', { class: 'btn sm', href: '../assets/#register' }, tx('openAssets'))] : [],
  });
}

start().catch((e) => mount(root, h('div', { class: 'auth' }, h('div', { class: 'box' }, errText(e), h('button', { class: 'go', onclick: () => location.reload() }, t('retry'))))));
