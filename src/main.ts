import './shared/fonts';
import './shared/styles.css';
import './app.css';
import { sb, whoami, errText, can, type Whoami, owners, keptIn } from './shared/supabase';
import { requireSession, ensureMfa, signOut, notice } from './shared/auth';
import { h, mount, toast, fmtDate, fmtDateTime } from './shared/ui';
import { t, lang } from './shared/i18n';
import { shell, card, field, sheet } from './shared/shell';
import { navGroups } from './shared/nav';
import { tx, type TKey } from './text';
import { loadPm, pmView, type PmData } from './shared/pmplans';

type Req = { id: string; ref: string; kind: 'grant' | 'remove'; system_id: string; system_code: string; system_name: string; for_id: string; for_name: string;
  requested_by: string; requested_by_name: string; level: string; reason: string | null; needed_by: string | null; status: string;
  supervisor_name: string | null; supervisor_at: string | null; owner_name: string | null; owner_at: string | null; done_by_name: string | null; done_at: string | null;
  note: string | null; created_at: string; for_supervisor_id: string | null; system_owner_id: string | null };
type Acc = { id: string; system_id: string; system_code: string; system_name: string; employee_id: string; employee_name: string; employee_status: string;
  level: string; granted_at: string; granted_by_name: string | null; removed_at: string | null };
type Sys = { id: string; code: string; name: string; name_th: string | null; asset_type: string | null; owner_id: string | null; owner_name: string | null };
type Review = { id: string; ref: string; title: string; system_id: string | null; system_name: string | null; due_on: string | null; status: 'open' | 'closed';
  created_by_name: string; created_at: string; closed_by_name: string | null; closed_at: string | null; items: number; decided: number; removed: number };
type Item = { id: string; review_id: string; system_id: string; system_code: string; system_name: string; employee_id: string; employee_name: string; employee_status: string;
  level: string; reviewer_id: string | null; reviewer_name: string | null; decision: 'keep' | 'remove' | null; note: string | null; decided_by_name: string | null; decided_at: string | null };
type Leaver = { id: string; full_name: string; employee_no: string | null; unit: string | null; status: string; left_on: string | null; live: number; waiting: number };
type Person = { id: string; full_name: string; email: string; supervisor_id: string | null };

const TABS = ['dashboard', 'work', 'requests', 'access', 'reviews', 'leavers', 'changes', 'pm', 'systems'] as const;
const SIDE: readonly string[] = ['dashboard', 'work'];
type Tab = typeof TABS[number];
const OPEN = ['supervisor', 'owner', 'it'];

const root = document.getElementById('app')!;
let me: Whoami;
/** The page in the address: Self/Team in the menu opens the overview, shown as #team (old #dashboard links still work). */
const hashKey = () => { const k = location.hash.slice(1); return k === 'team' ? 'dashboard' : k; };
let tab: Tab = (TABS as readonly string[]).includes(hashKey()) ? hashKey() as Tab : 'dashboard';
let reqs: Req[] = [], acc: Acc[] = [], systems: Sys[] = [], people: Person[] = [];
let q = '';
let pm: PmData | null = null;
/** IT asset PM: shown to whoever sets up plans, and to anyone with IT asset PM jobs to see. */
const pmOn = () => can(me, 'it', 'pm.edit') || Boolean(pm && pm.jobs.length);
let leavers: Leaver[] = [];
let reviews: Review[] = [], todo: Item[] = [], openRv: Review | null = null, rvItems: Item[] = [];

const isIt = () => Boolean(me.access.admin || me.access.it);
const myId = () => me.employee!.id;
const opt = (v: string, label: string, sel = false) => h('option', { value: v, selected: sel || undefined }, label);
const d = (iso: string | null) => (iso ? fmtDate(iso.slice(0, 10), lang) : '');
const sname = (s: Sys) => (lang === 'th' && s.name_th ? s.name_th : s.name);
const pill = (s: string) => h('span', { class: `pill ${s === 'granted' || s === 'removed' ? 'grn' : s === 'rejected' ? 'red' : OPEN.includes(s) ? 'amb' : ''}` }, tx(('st_' + s) as TKey));
const goTab = (k: Tab) => { tab = k; openRv = null; history.replaceState(null, '', '#' + k); render(); };
const kpi = (v: number, l: string, tone = '', go?: () => void) =>
  h(go ? 'button' : 'div', { class: `kpi ${tone}`, onclick: go }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));

/** Requests that wait on me: as supervisor, as system owner, or as IT. Never my own. */
const forMe = () => reqs.filter((r) => r.for_id !== myId() && (
  (r.status === 'supervisor' && (r.for_supervisor_id === myId() || me.access.admin)) ||
  (r.status === 'owner' && (r.system_owner_id === myId() || me.access.admin)) ||
  (r.status === 'it' && can(me, 'it', 'access.complete'))));

/** Review items waiting on me: mine as owner, or unowned ones for IT. Never my own access. */
const reviewForMe = () => todo.filter((i) => i.employee_id !== myId() && (i.reviewer_id === myId() || (i.reviewer_id === null && can(me, 'it', 'review.decide'))));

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
  const [r, a, s, p, rv, cg] = await Promise.all([
    sb.from('access_requests').select('*').order('created_at', { ascending: false }).limit(500),
    sb.from('system_access').select('*').is('removed_at', null).order('system_name').limit(5000),
    sb.rpc('it_systems'),
    sb.rpc('it_people'),
    sb.from('access_reviews').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('changes').select('*').order('created_at', { ascending: false }).limit(1000),
  ]);
  chgs = (cg.data ?? []) as Chg[];
  pm = can(me, 'it', 'pm.edit') || can(me, 'field', 'itpm.assign') || can(me, 'field', 'itpm.view') ? await loadPm('it', 'IT', 'itpm') : null;
  reviews = (rv.data ?? []) as Review[];
  leavers = can(me, 'it', 'leavers.view') ? (((await sb.rpc('it_leavers')).data ?? []) as Leaver[]) : [];
  const openIds = reviews.filter((x) => x.status === 'open').map((x) => x.id);
  todo = openIds.length ? (((await sb.from('access_review_items').select('*').in('review_id', openIds).is('decision', null).order('system_name').limit(2000)).data ?? []) as Item[]) : [];
  if (openRv) { openRv = reviews.find((x) => x.id === openRv!.id) ?? null; if (openRv) await loadItems(); }
  reqs = (r.data ?? []) as Req[]; acc = (a.data ?? []) as Acc[]; systems = (s.data ?? []) as Sys[]; people = (p.data ?? []) as Person[];
}
async function loadItems() {
  rvItems = ((await sb.from('access_review_items').select('*').eq('review_id', openRv!.id).order('system_name').order('employee_name').limit(5000)).data ?? []) as Item[];
}
async function refresh() { await loadAll(); render(); }

function render() {
  const waiting = forMe().length + reviewForMe().length + chgForMe().length;
  const view = shell({
    root, active: tab === 'dashboard' ? 'dash' : tab === 'work' ? 'work' : 'it', brand: tx('title'),
    groups: navGroups(me, '../', { dash: { href: undefined, onclick: () => goTab('dashboard') }, work: { href: undefined, onclick: () => goTab('work'), count: waiting || undefined } }),
    title: tx(tab), crumb: tx('title'), user: me.employee?.email ?? '', onLang: render, tab,
    acts: [tab === 'changes' && can(me, 'it', 'change.edit') ? h('button', { class: 'btn p', onclick: () => editChange() }, '+ ' + tx('newChange')) : h('button', { class: 'btn p', onclick: () => newRequest() }, '+ ' + tx('newRequest'))],
    tabs: TABS.filter((k) => !SIDE.includes(k) && ((k !== 'leavers' && k !== 'changes' && k !== 'pm') || (k === 'leavers' && can(me, 'it', 'leavers.view')) || (k === 'changes' && (can(me, 'it', 'change.edit') || chgs.length > 0)) || (k === 'pm' && pmOn()))).map((k) => ({ key: k, label: tx(k), onclick: () => goTab(k) })),
  });
  mount(view, tab === 'dashboard' ? dashboardView() : tab === 'work' ? workView() : tab === 'requests' ? requestsView() : tab === 'access' ? accessView() : tab === 'reviews' ? reviewsView() : tab === 'leavers' && can(me, 'it', 'leavers.view') ? leaversView() : tab === 'changes' ? changesView() : tab === 'pm' && pm ? [itEquipCard(), ...pmView({ team: 'it', data: pm, canEdit: can(me, 'it', 'pm.edit'), mfa: () => ensureMfa(root, render), refresh })] : systemsView());
}

// ---------- dashboard ----------
function dashboardView() {
  const open = reqs.filter((r) => OPEN.includes(r.status));
  const gone = leavers.filter((l) => l.status === 'left'), soon = leavers.filter((l) => l.status !== 'left');
  const mine = acc.filter((a) => a.employee_id === myId());
  return [
    h('div', { class: 'kpis' },
      kpi(forMe().length + reviewForMe().length + chgForMe().length, tx('kpiYou'), forMe().length + reviewForMe().length + chgForMe().length ? 'amb' : '', () => goTab('work')),
      kpi(open.length, tx('kpiOpen'), '', () => goTab('requests')),
      isIt() ? kpi(acc.length, tx('kpiAccess'), '', () => goTab('access')) : null,
      can(me, 'it', 'leavers.view') ? kpi(gone.length, tx('kpiLeavers'), gone.length ? 'red' : '', () => goTab('leavers')) : null,
      can(me, 'it', 'leavers.view') ? kpi(soon.length, tx('kpiLeaving'), soon.length ? 'amb' : '', () => goTab('leavers')) : null,
      isIt() ? kpi(chgs.filter((c) => c.status === 'approval' || c.status === 'approved').length, tx('kpiChanges'), '', () => goTab('changes')) : null),
    h('div', { class: 'banner info' }, tx('flowHelp')),
    card(tx('yourAccess'), mine.length ? h('ul', { class: 'list' }, mine.map((a) => h('li', null,
      h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, a.system_code), ' ', a.system_name), h('div', { class: 'xs mut' }, `${a.level} · ${tx('since')} ${d(a.granted_at)}`)),
      h('button', { class: 'btn sm ghost', onclick: () => newRequest(a.system_id, myId(), 'remove') }, tx('removeAccess'))))) : h('div', { class: 'empty' }, tx('nothing')), { flush: true }),
    card(tx('yourRequests'), reqList(reqs.filter((r) => r.requested_by === myId() || r.for_id === myId()).slice(0, 10)), { flush: true }),
  ];
}

// ---------- my work ----------
function workView() {
  const list = forMe(), items = reviewForMe(), cl = chgForMe();
  if (!list.length && !items.length && !cl.length) return h('div', { class: 'empty' }, tx('allClear'));
  return [
    list.length ? card(`${tx('waitingYou')} (${list.length})`, reqList(list), { flush: true }) : null,
    items.length ? card(`${tx('yourReview')} (${items.length})`, itemList(items, true), { flush: true }) : null,
    cl.length ? card(`${tx('changesForYou')} (${cl.length})`, chgList(cl), { flush: true }) : null,
  ];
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
    h('div', { class: 'filters' }, search, can(me, 'it', 'access.record') ? h('button', { class: 'btn', onclick: () => recordExisting() }, '+ ' + tx('recordExisting')) : null),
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

// ---------- access reviews ----------
const canDecide = (i: Item) => i.employee_id !== myId() && (i.reviewer_id === myId() || can(me, 'it', 'review.decide'));
const rvTitle = (r: Review | undefined) => (r ? `${r.ref} · ${r.title}` : '');

function itemList(items: Item[], showReview = false) {
  return h('ul', { class: 'list' }, items.map((i) => h('li', null,
    h('div', { class: 'grow' },
      h('div', null, h('b', null, i.employee_name), i.employee_status === 'left' ? [' ', h('span', { class: 'pill red' }, tx('leftCo'))] : null,
        ` · `, h('span', { class: 'ref' }, i.system_code), ` ${i.system_name} · ${i.level}`),
      h('div', { class: 'xs mut' }, [showReview ? rvTitle(reviews.find((r) => r.id === i.review_id)) : null,
        `${tx('reviewer')}: ${i.reviewer_name ?? tx('itReviews')}`,
        i.decided_at ? `${i.decided_by_name} · ${fmtDateTime(i.decided_at, lang)}` : null, i.note].filter(Boolean).join(' · '))),
    i.decision ? h('span', { class: `pill ${i.decision === 'keep' ? 'grn' : 'red'}` }, i.decision === 'keep' ? tx('kept') : tx('removing'))
      : canDecide(i) && (reviews.find((r) => r.id === i.review_id)?.status === 'open') ? h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => decideItem(i, false) }, tx('remove')),
        h('button', { class: 'btn sm p', onclick: () => decideItem(i, true) }, tx('keep')))
      : h('span', { class: 'pill amb' }, tx('toReview')))));
}

async function decideItem(i: Item, keep: boolean) {
  const go = async (note: string | null) => {
    if (!(await ensureMfa(root, render))) return false;
    try { await rpc('review_decide', { p_item: i.id, p_keep: keep, p_note: note }); await refresh(); return true; } catch { return false; }
  };
  if (keep) { await go(null); return; }
  const why = h('textarea', { rows: 2, required: true });
  const { close } = sheet(`${tx('remove')} · ${i.employee_name} · ${i.system_name}`, [field(tx('removeWhy'), why, { full: true }), h('div', { class: 'mut sm' }, tx('mfa'))],
    [h('button', { type: 'submit', class: 'btn p' }, tx('remove'))], async () => { if (await go(why.value.trim())) close(); });
}

function reviewsView() {
  if (openRv) return reviewDetail(openRv);
  return [
    h('div', { class: 'banner info' }, tx('reviewHelp')),
    card(tx('reviews'), reviews.length ? h('ul', { class: 'list' }, reviews.map((r) => h('li', { class: 'r', onclick: async () => { openRv = r; await loadItems(); render(); } },
      h('div', { class: 'grow' },
        h('div', null, h('span', { class: 'ref' }, r.ref), ' ', h('b', null, r.title), ` · ${r.system_name ?? tx('allSystems')}`),
        h('div', { class: 'xs mut' }, [`${r.decided}/${r.items} ${tx('decided')}`, r.removed ? `${r.removed} ${tx('removing').toLowerCase()}` : null,
          r.due_on ? `${tx('due')} ${d(r.due_on)}` : null, r.closed_at ? `${tx('closed_')} ${d(r.closed_at)}` : null].filter(Boolean).join(' · ')),
        h('progress', { max: r.items || 1, value: r.decided })),
      h('span', { class: `pill ${r.status === 'open' ? 'amb' : 'grn'}` }, r.status === 'open' ? tx('open_') : tx('closed_'))))) : h('div', { class: 'empty' }, tx('noReviews')), {
      flush: true, acts: can(me, 'it', 'review.run') ? [h('button', { class: 'btn sm p', onclick: () => startReview() }, '+ ' + tx('startReview'))] : [],
    }),
  ];
}

function reviewDetail(r: Review) {
  const left = rvItems.filter((i) => !i.decision).length;
  const csv = () => {
    const rows = [['System', 'Person', 'Level', 'Reviewer', 'Decision', 'Decided by', 'Decided at', 'Note'],
      ...rvItems.map((i) => [`${i.system_code} ${i.system_name}`, i.employee_name, i.level, i.reviewer_name ?? 'IT', i.decision ?? '', i.decided_by_name ?? '', i.decided_at ?? '', i.note ?? ''])];
    const text = rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })), download: `${r.ref}-${r.title}.csv` });
    document.body.append(a); a.click(); a.remove();
  };
  const close = async () => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('it_review_close', { p_id: r.id }); toast(tx('reviewClosed')); await refresh(); } catch { /* shown */ }
  };
  return [
    h('div', { class: 'filters' }, h('button', { class: 'btn', onclick: () => { openRv = null; render(); } }, '← ' + tx('back')),
      h('button', { class: 'btn', onclick: csv }, tx('download')),
      can(me, 'it', 'review.run') && r.status === 'open' ? h('button', { class: 'btn p', disabled: left > 0 || undefined, onclick: close }, tx('closeReview')) : null),
    h('div', { class: 'kpis' }, kpi(r.items, tx('access')), kpi(r.decided, tx('decided')), kpi(left, tx('toReview'), left ? 'amb' : ''),
      kpi(r.removed, tx('removing'), r.removed ? 'red' : '')),
    card(`${rvTitle(r)}${r.due_on ? ` · ${tx('due')} ${d(r.due_on)}` : ''}`, rvItems.length ? itemList(rvItems) : h('div', { class: 'empty' }, tx('nothing')), { flush: true }),
  ];
}

function startReview() {
  if (!acc.length) { toast(tx('noAccessYet'), 'err'); return; }
  const now = new Date(), qn = Math.floor(now.getMonth() / 3) + 1;
  const name = h('input', { required: true, value: `Q${qn} ${now.getFullYear()}` });
  const s = h('select', null, opt('', tx('allSystems')), systems.map((x) => opt(x.id, `${x.code} · ${sname(x)}`)));
  const due = h('input', { type: 'date' });
  const { close } = sheet(tx('startReview'), [h('div', { class: 'mut sm' }, tx('reviewHelp')),
    h('div', { class: 'fg' }, field(tx('reviewName'), name), field(tx('system'), s), field(tx('due'), due))],
  [h('button', { type: 'submit', class: 'btn p' }, tx('startReview'))], async () => {
    if (!(await ensureMfa(root, render))) return;
    try {
      const v = await rpc<Review & { items: number }>('it_review_start', { p_title: name.value, p_system: s.value || null, p_due: due.value || null });
      close(); toast(tx('reviewStarted')); await refresh(); openRv = reviews.find((x) => x.id === v.id) ?? null; if (openRv) { await loadItems(); render(); }
    } catch { /* shown */ }
  });
}

// ---------- leavers ----------
function leaversView() {
  const block = (l: Leaver) => {
    const rows = acc.filter((a) => a.employee_id === l.id);
    return card(null, [
      h('div', { class: 'lvhd' }, h('div', { class: 'grow' }, h('b', null, l.full_name), l.employee_no ? ` · ${l.employee_no}` : '', l.unit ? ` · ${l.unit}` : '',
        h('div', { class: 'xs mut' }, `${l.status === 'left' ? tx('leftOn') : tx('leavingOn')} ${d(l.left_on)} · ${tx('stillHas')} ${l.live}`, l.waiting ? ` · ${l.waiting} ${tx('waitingIt')}` : '')),
        h('span', { class: `pill ${l.status === 'left' ? 'red' : 'amb'}` }, l.status === 'left' ? tx('leftCo') : tx('leavingSoon'))),
      h('ul', { class: 'list' }, rows.map((a) => {
        const r = reqs.find((x) => x.for_id === l.id && x.system_id === a.system_id && x.kind === 'remove' && OPEN.includes(x.status));
        return h('li', null, h('div', { class: 'grow' }, h('span', { class: 'ref' }, a.system_code), ` ${a.system_name} · ${a.level}`),
          r ? h('button', { class: 'btn sm p', onclick: () => showRequest(r) }, tx('doRemove'))
            : l.status === 'left' ? h('button', { class: 'btn sm p', onclick: async () => {
                if (!(await ensureMfa(root, render))) return;
                try { await rpc('it_record_access', { p_system: a.system_id, p_employee: a.employee_id, p_level: a.level, p_remove: true }); toast(tx('saved')); await refresh(); } catch { /* shown */ }
              } }, tx('doRemove'))
            : h('button', { class: 'btn sm', onclick: () => newRequest(a.system_id, a.employee_id, 'remove') }, tx('removeAccess')));
      })),
    ], { flush: true });
  };
  return [h('div', { class: 'banner info' }, tx('leaversHelp')), leavers.length ? leavers.map(block) : h('div', { class: 'empty' }, tx('noLeavers'))];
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

// ---------- change log ----------
type Chg = { id: string; ref: string; title: string; description: string | null; system_id: string | null; system_code: string | null; system_name: string | null;
  affects: string | null; category: 'standard' | 'normal' | 'emergency'; risk: 'low' | 'medium' | 'high'; reason: string | null; impact: string | null; plan: string | null;
  backout: string | null; test_plan: string | null; planned_start: string | null; planned_end: string | null; requested_by: string; requested_by_name: string;
  assigned_to: string | null; assigned_name: string | null; status: 'approval' | 'approved' | 'done' | 'closed' | 'rejected' | 'cancelled';
  approved_by: string | null; approved_by_name: string | null; approved_at: string | null; approval_note: string | null; done_by: string | null; done_by_name: string | null;
  done_at: string | null; actual_start: string | null; actual_end: string | null; result: string | null; result_note: string | null;
  closed_by_name: string | null; closed_at: string | null; review_note: string | null; created_at: string; approver_id: string | null; approver_name: string | null };
let chgs: Chg[] = [];
let cTab: 'open' | 'review' | 'log' = 'open';

const chgWhat = (c: Chg) => (c.system_name ? `${c.system_code} ${c.system_name}` : c.affects ?? '');
const needsApproval = (c: Chg) => c.status === 'approval' || (c.category === 'emergency' && !c.approved_by && (c.status === 'approved' || c.status === 'done'));
const notMine = (c: Chg) => c.requested_by !== myId() && c.assigned_to !== myId() && c.done_by !== myId();
const canApprove = (c: Chg) => needsApproval(c) && notMine(c) && (c.approver_id === myId() || Boolean(me.access.admin) || (c.approver_id === null && can(me, 'it', 'change.approve')));
const canDo = (c: Chg) => c.status === 'approved' && can(me, 'it', 'change.do') && (c.assigned_to === null || c.assigned_to === myId() || Boolean(me.access.admin));
const canClose = (c: Chg) => c.status === 'done' && can(me, 'it', 'change.close') && (c.done_by !== myId() || Boolean(me.access.admin)) && !(c.category === 'emergency' && !c.approved_by);
const chgForMe = () => chgs.filter((c) => canApprove(c) || (canDo(c) && c.assigned_to === myId()) || canClose(c));
const chgPill = (c: Chg) => h('span', { class: `pill ${c.status === 'closed' ? 'grn' : c.status === 'rejected' ? 'red' : c.status === 'cancelled' ? '' : 'amb'}` },
  c.status === 'approved' && needsApproval(c) ? tx('c_emergencyOpen') : tx(('c_' + c.status) as TKey));
const toLocal = (iso: string | null) => { if (!iso) return ''; const x = new Date(iso); return new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const dt = (iso: string | null) => (iso ? fmtDateTime(iso, lang) : '');

function chgList(list: Chg[]) {
  if (!list.length) return h('div', { class: 'empty' }, tx('nothing'));
  return h('ul', { class: 'list' }, list.map((c) => h('li', { class: 'r', onclick: () => showChange(c) },
    h('div', { class: 'grow' },
      h('div', null, h('span', { class: 'ref' }, c.ref), ' ', h('b', null, c.title), ` · ${chgWhat(c)}`),
      h('div', { class: 'xs mut' }, [tx(('cat_' + c.category) as TKey), `${tx('risk')} ${tx(('r_' + c.risk) as TKey).toLowerCase()}`,
        c.planned_start ? `${tx('planned')} ${dt(c.planned_start)}` : null, c.assigned_name, c.result ? tx(('res_' + c.result) as TKey) : null].filter(Boolean).join(' · '))),
    chgPill(c))));
}

function changesView() {
  const open = chgs.filter((c) => c.status === 'approval' || c.status === 'approved')
    .sort((a, b) => (a.planned_start ?? '9').localeCompare(b.planned_start ?? '9'));
  const review = chgs.filter((c) => c.status === 'done');
  const log = chgs.filter((c) => ['closed', 'rejected', 'cancelled'].includes(c.status));
  const tabs: [typeof cTab, string, number][] = [['open', tx('cOpen'), open.length], ['review', tx('cReview'), review.length], ['log', tx('cLog'), log.length]];
  const strip = h('div', { class: 'ptabs' }, tabs.map(([k, l, n]) => h('button', { class: cTab === k ? 'on' : '', onclick: () => { cTab = k; render(); } }, l, h('span', { class: 'n' }, String(n)))));
  const csv = () => {
    const rows = [['Ref', 'Title', 'System', 'Type', 'Risk', 'Asked by', 'Approved by', 'Approved at', 'Carried out by', 'Start', 'End', 'Result', 'Closed by', 'Closed at', 'Status'],
      ...log.map((c) => [c.ref, c.title, chgWhat(c), c.category, c.risk, c.requested_by_name, c.approved_by_name ?? '', c.approved_at ?? '', c.done_by_name ?? '',
        c.actual_start ?? '', c.actual_end ?? '', c.result ?? '', c.closed_by_name ?? '', c.closed_at ?? '', c.status])];
    const text = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })), download: 'change-log.csv' });
    document.body.append(a); a.click(); a.remove();
  };
  return [strip,
    cTab === 'open' ? [h('div', { class: 'banner info' }, tx('changeHelp')), card(`${tx('cOpen')} (${open.length})`, chgList(open), { flush: true })] :
    cTab === 'review' ? card(`${tx('cReview')} (${review.length})`, chgList(review), { flush: true }) :
    card(`${tx('cLog')} (${log.length})`, chgList(log), { flush: true, acts: log.length ? [h('button', { class: 'btn sm', onclick: csv }, tx('download'))] : [] }),
  ];
}

function showChange(c: Chg) {
  const row = (label: string, v: string | null) => (v ? h('div', { class: 'fl full' }, h('label', null, label), h('div', { class: 'pre' }, v)) : null);
  const step = (label: string, who: string | null, at: string | null, active: boolean, extra?: string | null) => h('li', null,
    h('div', { class: 'grow' }, h('div', { class: active ? 'b' : '' }, label), h('div', { class: 'xs mut' }, who ? [`${who} · ${dt(at)}`, extra].filter(Boolean).join(' · ') : '—')),
    who ? h('span', { class: 'pill grn' }, '✓') : active ? h('span', { class: 'pill amb' }, '…') : null);
  const approvalLabel = c.category === 'standard' ? tx('preApproved') : `${tx('approval')} · ${c.approver_name ?? tx('anyIt')}`;
  const { close } = sheet(`${c.ref} · ${c.title}`, [
    h('div', { class: 'row' }, chgPill(c), h('span', { class: 'pill' }, tx(('cat_' + c.category) as TKey)), h('span', { class: `pill ${c.risk === 'high' ? 'red' : c.risk === 'medium' ? 'amb' : ''}` }, `${tx('risk')} ${tx(('r_' + c.risk) as TKey).toLowerCase()}`)),
    h('div', { class: 'fg' },
      h('div', { class: 'fl' }, h('label', null, tx('system')), h('div', null, chgWhat(c))),
      h('div', { class: 'fl' }, h('label', null, tx('requestedBy')), h('div', null, `${c.requested_by_name} · ${dt(c.created_at)}`)),
      h('div', { class: 'fl' }, h('label', null, tx('assigned')), h('div', null, c.assigned_name ?? '—')),
      h('div', { class: 'fl' }, h('label', null, tx('planned')), h('div', null, c.planned_start ? `${dt(c.planned_start)}${c.planned_end ? ' – ' + dt(c.planned_end) : ''}` : '—')),
      row(tx('chgReason'), c.reason), row(tx('chgDesc'), c.description), row(tx('impact'), c.impact), row(tx('chgPlan'), c.plan), row(tx('testPlan'), c.test_plan), row(tx('backout'), c.backout)),
    h('div', { class: 'dsec' }, tx('steps')),
    h('ul', { class: 'list' },
      c.category === 'standard' ? step(approvalLabel, c.requested_by_name, c.created_at, false) : step(approvalLabel, c.approved_by_name, c.approved_at, needsApproval(c), c.approval_note),
      step(tx('carriedOut'), c.done_by_name, c.done_at, c.status === 'approved', c.result ? [tx(('res_' + c.result) as TKey), c.result_note].filter(Boolean).join(': ') : null),
      step(tx('reviewed'), c.closed_by_name, c.closed_at, c.status === 'done', c.review_note)),
    c.status === 'cancelled' && c.result_note ? h('div', { class: 'mut sm' }, `${tx('cancelled')}: ${c.result_note}`) : null,
  ] as Node[], [
    can(me, 'it', 'change.cancel') && (c.status === 'approval' || c.status === 'approved') ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); cancelChange(c); } }, tx('cancelChange')) : null,
    can(me, 'it', 'change.edit') && (c.status === 'approval' || c.status === 'approved') ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); editChange(c); } }, tx('edit')) : null,
    canApprove(c) ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); decideChange(c, false); } }, tx('reject')) : null,
    canApprove(c) ? h('button', { type: 'button', class: 'btn p', onclick: () => { close(); decideChange(c, true); } }, tx('approve')) : null,
    canDo(c) ? h('button', { type: 'button', class: 'btn p', onclick: () => { close(); recordResult(c); } }, tx('recordResult')) : null,
    canClose(c) ? h('button', { type: 'button', class: 'btn p', onclick: () => { close(); closeChange(c); } }, tx('reviewClose')) : null,
  ] as Node[]);
}

function editChange(c?: Chg) {
  const title = h('input', { required: true, value: c?.title ?? '' });
  const cat = h('select', null, (['normal', 'standard', 'emergency'] as const).map((k) => opt(k, tx(('cat_' + k) as TKey), (c?.category ?? 'normal') === k))) as HTMLSelectElement;
  const risk = h('select', null, (['low', 'medium', 'high'] as const).map((k) => opt(k, tx(('r_' + k) as TKey), (c?.risk ?? 'low') === k)));
  const sys = h('select', null, opt('', tx('otherSystem'), !c?.system_id), systems.map((x) => opt(x.id, `${x.code} · ${sname(x)}`, x.id === c?.system_id))) as HTMLSelectElement;
  const affects = h('input', { value: c?.affects ?? '', placeholder: tx('affectsHint') });
  const who = h('select', null, opt('', '—', !c?.assigned_to), people.map((x) => opt(x.id, x.full_name, x.id === c?.assigned_to)));
  const ps = h('input', { type: 'datetime-local', value: toLocal(c?.planned_start ?? null) });
  const pe = h('input', { type: 'datetime-local', value: toLocal(c?.planned_end ?? null) });
  const ta = (v: string | null | undefined, req = false) => h('textarea', { rows: 2, required: req || undefined }, v ?? '') as HTMLTextAreaElement;
  const reason = ta(c?.reason), desc = ta(c?.description), impact = ta(c?.impact), plan = ta(c?.plan), test = ta(c?.test_plan), back = ta(c?.backout);
  const help = h('div', { class: 'mut sm' });
  const sync = () => { help.textContent = tx(('catHelp_' + cat.value) as TKey); back.required = cat.value !== 'standard'; };
  cat.addEventListener('change', sync); sync();
  const { close } = sheet(c ? `${tx('edit')} · ${c.ref}` : tx('newChange'), [
    help,
    h('div', { class: 'fg' }, field(tx('chgTitle'), title, { full: true }), field(tx('chgType'), cat), field(tx('risk'), risk),
      field(tx('system'), sys), field(tx('affects'), affects), field(tx('assigned'), who), h('div'), field(tx('plannedStart'), ps), field(tx('plannedEnd'), pe)),
    field(tx('chgReason'), reason, { full: true }), field(tx('chgDesc'), desc, { full: true }), field(tx('impact'), impact, { full: true, help: tx('impactHelp') }),
    field(tx('chgPlan'), plan, { full: true }), field(tx('testPlan'), test, { full: true }), field(tx('backout'), back, { full: true }),
    c?.status === 'approved' && c.category === 'normal' ? h('div', { class: 'banner warn' }, tx('editReapprove')) : null,
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, tx('save'))], async () => {
    try {
      const r = await rpc<Chg>('change_save', { p: { id: c?.id ?? '', title: title.value, category: cat.value, risk: risk.value, system_id: sys.value, affects: affects.value,
        assigned_to: who.value, planned_start: fromLocal(ps.value), planned_end: fromLocal(pe.value), reason: reason.value, description: desc.value, impact: impact.value,
        plan: plan.value, test_plan: test.value, backout: back.value } });
      close(); toast(r.status === 'approval' ? tx('sentApproval') : tx('saved')); tab = 'changes'; cTab = 'open'; await refresh();
    } catch { /* shown */ }
  });
}

function decideChange(c: Chg, ok: boolean) {
  const note = h('textarea', { rows: 2, required: !ok || undefined });
  const { close } = sheet(`${ok ? tx('approve') : tx('reject')} · ${c.ref}`, [h('div', { class: 'sm' }, `${c.title} · ${chgWhat(c)}`),
    field(ok ? tx('note') : tx('rejectWhy'), note, { full: true }), h('div', { class: 'mut sm' }, tx('mfa'))],
  [h('button', { type: 'submit', class: 'btn p' }, ok ? tx('approve') : tx('reject'))], async () => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('change_decide', { p_id: c.id, p_approve: ok, p_note: note.value.trim() || null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function recordResult(c: Chg) {
  const res = h('select', null, (['success', 'partial', 'failed', 'rolled_back'] as const).map((k) => opt(k, tx(('res_' + k) as TKey), k === 'success'))) as HTMLSelectElement;
  const s = h('input', { type: 'datetime-local', value: toLocal(c.planned_start ?? new Date().toISOString()) });
  const e = h('input', { type: 'datetime-local', value: toLocal(new Date().toISOString()) });
  const note = h('textarea', { rows: 3 }) as HTMLTextAreaElement;
  res.addEventListener('change', () => { note.required = res.value !== 'success'; });
  const { close } = sheet(`${tx('recordResult')} · ${c.ref}`, [h('div', { class: 'fg' }, field(tx('howWent'), res), h('div'), field(tx('actualStart'), s), field(tx('actualEnd'), e)),
    field(tx('whatHappened'), note, { full: true }), h('div', { class: 'mut sm' }, tx('mfa'))],
  [h('button', { type: 'submit', class: 'btn p' }, tx('save'))], async () => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('change_done', { p_id: c.id, p_result: res.value, p_note: note.value.trim() || null, p_start: fromLocal(s.value), p_end: fromLocal(e.value) }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function closeChange(c: Chg) {
  const note = h('textarea', { rows: 3 });
  const { close } = sheet(`${tx('reviewClose')} · ${c.ref}`, [h('div', { class: 'sm' }, `${c.title} · ${tx(('res_' + c.result) as TKey)}${c.result_note ? ': ' + c.result_note : ''}`),
    h('div', { class: 'mut sm' }, tx('closeHelp')), field(tx('reviewNote'), note, { full: true }), h('div', { class: 'mut sm' }, tx('mfa'))],
  [h('button', { type: 'submit', class: 'btn p' }, tx('reviewClose'))], async () => {
    if (!(await ensureMfa(root, render))) return;
    try { await rpc('change_close', { p_id: c.id, p_note: note.value.trim() || null }); close(); toast(tx('changeClosed')); await refresh(); } catch { /* shown */ }
  });
}

function cancelChange(c: Chg) {
  const note = h('textarea', { rows: 2 });
  const { close } = sheet(`${tx('cancelChange')} · ${c.ref}`, [field(tx('note'), note, { full: true })],
    [h('button', { type: 'submit', class: 'btn d' }, tx('cancelChange'))], async () => {
      try { await rpc('change_cancel', { p_id: c.id, p_note: note.value.trim() || null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
    });
}

start().catch((e) => mount(root, h('div', { class: 'auth' }, h('div', { class: 'box' }, errText(e), h('button', { class: 'go', onclick: () => location.reload() }, t('retry'))))));


// ---------- IT equipment kept here while the Assets app is off (owner rule, 12-31) ----------
type ItEq = { id: string; code: string; name: string; name_th: string | null; asset_type: string | null; site_id: string | null; site_name: string | null;
  location: string | null; make: string | null; model: string | null; serial_no: string | null; criticality: string | null; status: string };
function itEquipCard(): Node {
  const th = lang === 'th';
  const box = h('div', null);
  void Promise.all([owners(), sb.from('assets').select('id, code, name, name_th, asset_type, site_id, site_name, location, make, model, serial_no, criticality, status')
    .eq('group_code', 'IT').neq('status', 'retired').order('code').limit(5000), sb.from('sites').select('id, code, name').order('code')]).then(([o, a, si]) => {
    const list = (a.data ?? []) as ItEq[], sites = (si.data ?? []) as { id: string; code: string; name: string }[];
    const mine = o.assets === 'it' && can(me, 'it', 'pm.edit');
    if (o.assets === 'assets' || o.assets === 'facility') { mount(box, h('div', { class: 'banner info' }, keptIn(o.assets, lang))); return; }
    if (o.assets !== 'it') return;
    mount(box, card(`${th ? 'อุปกรณ์ไอที' : 'IT equipment'} (${list.length})`, list.length ? h('ul', { class: 'list' }, list.map((e) => h('li', { class: mine ? 'r' : '', onclick: () => mine && edit(e) },
      h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, e.code), ' ', th && e.name_th ? e.name_th : e.name),
        h('div', { class: 'xs mut' }, [e.asset_type, e.site_name, e.location, [e.make, e.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '))))))
      : h('div', { class: 'empty' }, th ? 'ยังไม่มีอุปกรณ์' : 'No equipment yet.'),
    { flush: true, acts: mine ? [h('button', { class: 'btn sm p', onclick: () => edit() }, '+ ' + (th ? 'เพิ่มอุปกรณ์' : 'Add equipment'))] : [] }));
    function edit(e?: ItEq) {
      const f = {
        code: h('input', { value: e?.code ?? '', placeholder: th ? 'เว้นว่างเพื่อออกเลขอัตโนมัติ' : 'Leave blank for the next number' }) as HTMLInputElement,
        name: h('input', { required: true, value: e?.name ?? '' }) as HTMLInputElement, name_th: h('input', { value: e?.name_th ?? '' }) as HTMLInputElement,
        asset_type: h('input', { value: e?.asset_type ?? '', placeholder: th ? 'เช่น แล็ปท็อป' : 'e.g. Laptop' }) as HTMLInputElement,
        site_id: h('select', null, opt('', t('none'), !e?.site_id), sites.map((x) => opt(x.id, `${x.code} · ${x.name}`, x.id === e?.site_id))) as HTMLSelectElement,
        location: h('input', { value: e?.location ?? '' }) as HTMLInputElement, make: h('input', { value: e?.make ?? '' }) as HTMLInputElement,
        model: h('input', { value: e?.model ?? '' }) as HTMLInputElement, serial_no: h('input', { value: e?.serial_no ?? '' }) as HTMLInputElement,
        criticality: h('select', null, ['low', 'medium', 'high', 'critical'].map((x) => opt(x, x, x === (e?.criticality ?? 'medium')))) as HTMLSelectElement,
        status: h('select', null, [['active', th ? 'ใช้งาน' : 'In use'], ['out_of_service', th ? 'งดใช้งาน' : 'Out of service'], ['retired', th ? 'ปลดระวาง' : 'Retired']]
          .map(([x, l]) => opt(x, l, x === (e?.status ?? 'active')))) as HTMLSelectElement,
      };
      const { close } = sheet(e ? `${th ? 'แก้ไข' : 'Edit'} · ${e.code}` : (th ? 'เพิ่มอุปกรณ์' : 'Add equipment'), [h('div', { class: 'fg' },
        field(th ? 'รหัส' : 'Code', f.code), field(th ? 'ประเภท' : 'Type', f.asset_type), field(th ? 'ชื่อ' : 'Name', f.name), field(th ? 'ชื่อ (ไทย)' : 'Name (Thai)', f.name_th),
        field(th ? 'สถานที่' : 'Site', f.site_id), field(th ? 'ตำแหน่ง' : 'Location', f.location), field(th ? 'ยี่ห้อ' : 'Make', f.make), field(th ? 'รุ่น' : 'Model', f.model),
        field(th ? 'หมายเลขซีเรียล' : 'Serial no.', f.serial_no), field(th ? 'ความสำคัญ' : 'Criticality', f.criticality), field(th ? 'สถานะ' : 'Status', f.status))],
      [h('button', { type: 'submit', class: 'btn p' }, th ? 'บันทึก' : 'Save')], async () => {
        if (!(await ensureMfa(root, render))) return;
        const p: Record<string, string> = { id: e?.id ?? '' };
        for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
        try { await rpc('app_equipment_save', { p_app: 'it', p }); } catch { return; }
        close(); toast(th ? 'บันทึกแล้ว' : 'Saved'); await refresh();
      });
    }
  });
  return box;
}
