const STORAGE_KEY = 'kameti_rounds_v2';
const THEME_KEY = 'kameti_theme';

const defaultState = {
  isSetupComplete: false,
  settings: { 
    committeeName: "", daysPerRound: 10, defaultAmount: 20, 
    totalRounds: 27, memberLimit: 27, billingFrequency: "daily"
  },
  members: [],
  roundWinners: {}, 
};

let state = loadState();
let activeRound = 1;
let editMemberId = null;
let activePaymentMemberId = null;

const el = {
  views: {
    setup: document.getElementById('view-setup'),
    dashboard: document.getElementById('view-dashboard'),
    roundDetail: document.getElementById('view-round-detail')
  },
  setupName: document.getElementById('setup-name'),
  setupDaysPerRound: document.getElementById('setup-days-per-round'),
  setupAmount: document.getElementById('setup-amount'),
  setupRounds: document.getElementById('setup-rounds'),
  setupLimit: document.getElementById('setup-limit'),
  setupFrequency: document.getElementById('setup-frequency'),
  labelDaysPerRound: document.getElementById('label-days-per-round'),
  labelAmount: document.getElementById('label-amount'),
  
  displayName: document.getElementById('display-committee-name'),
  displayDays: document.getElementById('display-days'),
  
  // Global Stats
  gStatMembers: document.getElementById('g-stat-members'),
  gStatExpected: document.getElementById('g-stat-expected'),
  gStatCollected: document.getElementById('g-stat-collected'),
  gStatPending: document.getElementById('g-stat-pending'),
  roundsListContainer: document.getElementById('rounds-list-container'),
  
  // Round Detail
  roundTitleDisplay: document.getElementById('round-title-display'),
  roundDaysDisplay: document.getElementById('round-days-display'),
  rStatExpected: document.getElementById('r-stat-expected'),
  rStatCollected: document.getElementById('r-stat-collected'),
  rStatPending: document.getElementById('r-stat-pending'),
  roundWinnerSelect: document.getElementById('round-winner-select'),
  roundMemberList: document.getElementById('round-member-list'),

  // Modals
  modalMember: document.getElementById('modal-member'),
  modalMemberTitle: document.getElementById('modal-member-title'),
  modalMemberName: document.getElementById('modal-member-name'),
  modalMemberShares: document.getElementById('modal-member-shares'),
  
  modalPayment: document.getElementById('modal-payment'),
  modalPaymentTitle: document.getElementById('modal-payment-title'),
  paymentGrid: document.getElementById('payment-grid'),
  
  btnTheme: document.getElementById('btn-theme'),
  btnExport: document.getElementById('btn-export')
};

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(defaultState);
    const parsed = JSON.parse(saved);
    if (!parsed.roundWinners) parsed.roundWinners = {};
    // Old settings button could leave saved data hidden behind the setup screen
    if (parsed.settings?.committeeName) parsed.isSetupComplete = true;
    return parsed;
  } catch (e) { return structuredClone(defaultState); }
}

function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function formatMoney(num) { return Number(num).toLocaleString('en-IN'); }

// ----------------------------------------------------
// NAVIGATION & THEME
// ----------------------------------------------------
function showView(viewName) {
  Object.values(el.views).forEach(v => v.classList.add('hidden'));
  el.views[viewName].classList.remove('hidden');
}

function initTheme() {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === 'light') { document.body.classList.add('light-mode'); el.btnTheme.textContent = '☀️'; } 
  else { document.body.classList.remove('light-mode'); el.btnTheme.textContent = '🌙'; }
}
el.btnTheme.addEventListener('click', () => {
  document.body.classList.toggle('light-mode');
  const isLight = document.body.classList.contains('light-mode');
  localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
  el.btnTheme.textContent = isLight ? '☀️' : '🌙';
});

// ----------------------------------------------------
// RENDER DASHBOARD (Global Stats & Rounds)
// ----------------------------------------------------
function renderDashboard() {
  showView('dashboard');
  el.displayName.textContent = state.settings.committeeName;
  el.displayDays.textContent = `${state.settings.daysPerRound} Days / Round`;

  let globalExpected = 0;
  let globalCollected = 0;

  state.members.forEach(member => {
    const expectedTotal = state.settings.defaultAmount * member.shares * state.settings.daysPerRound * state.settings.totalRounds;
    globalExpected += expectedTotal;
    for (let day in member.payments) {
      if (member.payments[day]) globalCollected += Number(member.payments[day]);
    }
  });

  el.gStatMembers.textContent = state.members.length;
  el.gStatExpected.textContent = formatMoney(globalExpected);
  el.gStatCollected.textContent = formatMoney(globalCollected);
  el.gStatPending.textContent = formatMoney(Math.max(0, globalExpected - globalCollected));

  // Render Rounds Grid
  el.roundsListContainer.innerHTML = '';
  const isMonthly = state.settings.billingFrequency === 'monthly';
  const unit = isMonthly ? 'Month' : 'Day';

  for (let r = 1; r <= state.settings.totalRounds; r++) {
    const startDay = (r - 1) * state.settings.daysPerRound + 1;
    const endDay = r * state.settings.daysPerRound;
    const winnerId = state.roundWinners[r];
    const winnerName = state.members.find(m => m.id == winnerId)?.name;

    let due = 0, got = 0;
    state.members.forEach(m => {
      due += state.settings.defaultAmount * m.shares * state.settings.daysPerRound;
      for (let d = startDay; d <= endDay; d++) got += Number(m.payments[d] || 0);
    });
    const pct = due ? Math.min(100, Math.round(got / due * 100)) : 0;

    const card = document.createElement('div');
    card.className = 'round-card-dash';
    card.innerHTML = `
      <div class="round-card-header">
        <div class="round-card-title">Round ${r}</div>
        <div class="round-card-dates">${unit} ${startDay} - ${endDay}</div>
      </div>
      ${winnerName 
        ? `<div class="round-card-winner">🏆 ${esc(winnerName)}</div>` 
        : `<div class="round-card-winner pending">⏳ Payout Pending</div>`
      }
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="round-card-dates">${formatMoney(got)} / ${formatMoney(due)}</div>
    `;
    card.addEventListener('click', () => openRoundDetail(r));
    el.roundsListContainer.appendChild(card);
  }
}

// ----------------------------------------------------
// RENDER ROUND DETAIL
// ----------------------------------------------------
function openRoundDetail(roundNumber, refresh) {
  if (!refresh && el.views.roundDetail.classList.contains('hidden')) { openLayer(renderDashboard); $('member-search').value = ''; }
  activeRound = roundNumber;
  showView('roundDetail');

  const isMonthly = state.settings.billingFrequency === 'monthly';
  const unit = isMonthly ? 'Month' : 'Day';
  const startDay = (activeRound - 1) * state.settings.daysPerRound + 1;
  const endDay = activeRound * state.settings.daysPerRound;

  el.roundTitleDisplay.textContent = `Round ${activeRound}`;
  el.roundDaysDisplay.textContent = `${unit} ${startDay} - ${endDay}`;

  // 1. Winner Dropdown
  const currentWinner = state.roundWinners[activeRound] || "";
  let optionsHTML = `<option value="">-- Pending --</option>`;
  state.members.forEach(m => {
    const wins = Object.values(state.roundWinners).filter(v => v == m.id).length;
    const isCurrent = currentWinner == m.id;
    const isDisabled = wins >= m.shares && !isCurrent;
    optionsHTML += `<option value="${m.id}" ${isCurrent ? 'selected' : ''} ${isDisabled ? 'disabled' : ''}>
      ${esc(m.name)} (${wins}/${m.shares} opened)
    </option>`;
  });
  el.roundWinnerSelect.innerHTML = optionsHTML;

  // 2. Round Stats & Member List
  let roundExpected = 0;
  let roundCollected = 0;
  el.roundMemberList.innerHTML = '';

  state.members.forEach(member => {
    const expectedPerRound = state.settings.defaultAmount * member.shares * state.settings.daysPerRound;
    roundExpected += expectedPerRound;

    let memberCollected = 0;
    for (let i = startDay; i <= endDay; i++) {
      if (member.payments[i]) memberCollected += Number(member.payments[i]);
    }
    roundCollected += memberCollected;

    const pending = Math.max(0, expectedPerRound - memberCollected);
    
    const row = document.createElement('div');
    row.className = 'member-row';
    row.dataset.name = member.name.toLowerCase();
    row.dataset.due = pending;
    row.innerHTML = `
      <div class="member-info">
        <div class="member-name" onclick="openMemberModal(${member.id})">${esc(member.name)} <span class="share-badge">${member.shares} share · ${Object.values(state.roundWinners).filter(v => v == member.id).length}/${member.shares} opened</span> ✎</div>
        <div class="member-details">
          <span class="paid">Paid: ${formatMoney(memberCollected)}</span>
          <span class="pending">Pending: ${formatMoney(pending)}</span>
        </div>
      </div>
      <div class="row-actions">
        <button class="btn-secondary" onclick="openPaymentModal(${member.id})">Days</button>
        ${pending ? `<button class="btn-primary" onclick="markPaid(${member.id})">Full paid</button>` : '<span class="done">✓ Paid</span>'}
      </div>
    `;
    el.roundMemberList.appendChild(row);
  });

  el.rStatExpected.textContent = formatMoney(roundExpected);
  el.rStatCollected.textContent = formatMoney(roundCollected);
  el.rStatPending.textContent = formatMoney(Math.max(0, roundExpected - roundCollected));
  filterMembers();
}

// ----------------------------------------------------
// PAYMENT MODAL LOGIC
// ----------------------------------------------------
window.openPaymentModal = function(memberId) {
  activePaymentMemberId = memberId;
  const member = state.members.find(m => m.id === memberId);
  const isMonthly = state.settings.billingFrequency === 'monthly';
  const unit = isMonthly ? 'Month' : 'Day';
  const startDay = (activeRound - 1) * state.settings.daysPerRound + 1;

  el.modalPaymentTitle.textContent = `${member.name} - Round ${activeRound}`;
  el.paymentGrid.innerHTML = '';

  for (let i = 1; i <= state.settings.daysPerRound; i++) {
    const globalDay = startDay + i - 1;
    const val = member.payments[globalDay] || '';
    const expected = state.settings.defaultAmount * member.shares;

    const box = document.createElement('div');
    box.className = 'payment-day-box';
    box.innerHTML = `
      <label>${unit} ${i}</label>
      <input type="number" data-day="${globalDay}" value="${val}" placeholder="${expected}" data-expected="${expected}" inputmode="numeric">
    `;
    el.paymentGrid.appendChild(box);
  }

  el.modalPayment.classList.remove('hidden');
  openLayer(closePayment);
};

function closePayment() {
  // Save all payments from modal
  const member = state.members.find(m => m.id === activePaymentMemberId);
  document.querySelectorAll('#payment-grid input').forEach(input => {
    const day = input.dataset.day;
    const val = input.value;
    if (val === '') delete member.payments[day];
    else member.payments[day] = Number(val);
  });
  
  saveState();
  el.modalPayment.classList.add('hidden');
  openRoundDetail(activeRound, true); // Re-render to update stats
}
document.getElementById('btn-modal-payment-close').addEventListener('click', () => history.back());

// ----------------------------------------------------
// EVENT LISTENERS
// ----------------------------------------------------
document.getElementById('btn-back-dashboard').addEventListener('click', () => history.back());

el.roundWinnerSelect.addEventListener('change', (e) => {
  const memberId = e.target.value;
  if (memberId) state.roundWinners[activeRound] = memberId;
  else delete state.roundWinners[activeRound];
  saveState();
  openRoundDetail(activeRound, true); // Re-render
});

// Setup & Global Buttons
el.setupFrequency.addEventListener('click', (e) => {
  if (e.target.tagName !== 'BUTTON') return;
  const val = e.target.dataset.value;
  state.settings.billingFrequency = val;
  Array.from(el.setupFrequency.children).forEach(btn => btn.classList.toggle('active', btn.dataset.value === val));
  updateLabels();
});

function updateLabels() {
  const isMonthly = state.settings.billingFrequency === 'monthly';
  el.labelDaysPerRound.textContent = isMonthly ? 'Months per Round' : 'Days per Round';
  el.labelAmount.textContent = isMonthly ? 'Amount per Share (Monthly)' : 'Amount per Share (Daily)';
}

document.getElementById('btn-start').addEventListener('click', () => {
  const name = el.setupName.value.trim();
  const daysPerRound = parseInt(el.setupDaysPerRound.value);
  const amount = parseInt(el.setupAmount.value);
  const rounds = parseInt(el.setupRounds.value);
  const limit = parseInt(el.setupLimit.value);

  if (!name) return alert("Enter Committee Name");
  if (isNaN(daysPerRound) || daysPerRound < 1) return alert("Enter valid Days per Round");
  if (isNaN(amount) || amount < 0) return alert("Enter valid Amount");
  if (isNaN(rounds) || rounds < 1) return alert("Enter valid Total Rounds");
  if (isNaN(limit) || limit < 1) return alert("Enter valid Member Limit");

  state.settings = { committeeName: name, daysPerRound, defaultAmount: amount, totalRounds: rounds, memberLimit: limit, billingFrequency: state.settings.billingFrequency };
  state.isSetupComplete = true;
  saveState();
  if (layers.length) history.back();
  else renderDashboard();
});

document.getElementById('btn-edit-settings').addEventListener('click', () => {
  showView('setup');
  setupMode(true);
  openLayer(() => { setupMode(false); renderDashboard(); });
  Array.from(el.setupFrequency.children).forEach(b => b.classList.toggle('active', b.dataset.value === state.settings.billingFrequency));
  updateLabels();
  el.setupName.value = state.settings.committeeName;
  el.setupDaysPerRound.value = state.settings.daysPerRound;
  el.setupAmount.value = state.settings.defaultAmount;
  el.setupRounds.value = state.settings.totalRounds;
  el.setupLimit.value = state.settings.memberLimit;
});

document.getElementById('btn-reset').addEventListener('click', () => {
  if (confirm("Delete ALL data?")) {
    state = structuredClone(defaultState);
    saveState();
    location.reload();
  }
});

// Member Modal Logic
function openMemberModal(id = null) {
  editMemberId = id;
  if (id) {
    const m = state.members.find(x => x.id === id);
    el.modalMemberTitle.textContent = "Edit Member";
    el.modalMemberName.value = m.name;
    el.modalMemberShares.value = m.shares;
  } else {
    el.modalMemberTitle.textContent = "Add New Member";
    el.modalMemberName.value = "";
    el.modalMemberShares.value = "1";
  }
  document.getElementById('btn-delete-member').classList.toggle('hidden', !id);
  el.modalMember.classList.remove('hidden');
  openLayer(() => {
    el.modalMember.classList.add('hidden');
    if (el.views.roundDetail.classList.contains('hidden')) renderDashboard();
    else openRoundDetail(activeRound, true);
  });
  if (!id) el.modalMemberName.focus();
}

document.getElementById('btn-add-member-global').addEventListener('click', () => openMemberModal());
document.getElementById('btn-modal-member-cancel').addEventListener('click', () => history.back());

document.getElementById('btn-modal-member-save').addEventListener('click', () => {
  const name = el.modalMemberName.value.trim();
  const shares = parseInt(el.modalMemberShares.value) || 1;
  if (!name) return alert("Enter name");

  if (editMemberId) {
    const m = state.members.find(x => x.id === editMemberId);
    m.name = name; m.shares = shares;
  } else {
    if (state.members.length >= state.settings.memberLimit) return alert(`Limit (${state.settings.memberLimit}) reached!`);
    state.members.push({ id: Date.now(), name, shares, payments: {} });
  }
  saveState();
  history.back();
});

// ---------- Phone back button ----------
const $ = id => document.getElementById(id);
const layers = [];
let armed = false, toastTimer;
history.replaceState({ root: true }, '');

// First tap adds a guard entry, so one back press on home does not leave the app
document.addEventListener('click', () => {
  if (!armed) { history.pushState({ n: 0 }, ''); armed = true; }
}, true);

function openLayer(close) {
  layers.push(close);
  history.pushState({ n: layers.length }, '');
}
window.addEventListener('popstate', e => {
  const root = !e.state || e.state.root;
  const depth = root ? 0 : e.state.n;
  while (layers.length > depth) layers.pop()();
  if (root) { armed = false; toast('Press back again to exit'); }
});

function toast(msg, action, fn) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = msg;
  b.textContent = action || '';
  b.onclick = () => { t.classList.add('hidden'); fn && fn(); };
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), action ? 5000 : 2000);
}

// ---------- Easier management ----------
function markPaid(id) {
  const m = state.members.find(x => x.id === id);
  const before = { ...m.payments };
  const per = state.settings.defaultAmount * m.shares;
  const start = (activeRound - 1) * state.settings.daysPerRound + 1;
  for (let d = start; d < start + state.settings.daysPerRound; d++)
    if (!(m.payments[d] >= per)) m.payments[d] = per;
  saveState(); openRoundDetail(activeRound, true);
  toast(`${m.name} marked paid`, 'Undo', () => { m.payments = before; saveState(); openRoundDetail(activeRound, true); });
}
function filterMembers() {
  const q = $('member-search').value.toLowerCase();
  const only = $('btn-pending-only').classList.contains('active');
  [...el.roundMemberList.children].forEach(row =>
    row.classList.toggle('hidden', !row.dataset.name.includes(q) || (only && row.dataset.due === '0')));
}
$('member-search').oninput = filterMembers;
$('btn-pending-only').onclick = e => { e.target.classList.toggle('active'); filterMembers(); };
$('btn-add-member-round').onclick = () => openMemberModal();
$('btn-fill-all').onclick = () => el.paymentGrid.querySelectorAll('input').forEach(i => { if (i.value === '') i.value = i.dataset.expected; });
$('btn-clear-all').onclick = () => el.paymentGrid.querySelectorAll('input').forEach(i => i.value = '');
$('btn-delete-member').onclick = () => {
  if (!confirm('Delete this member and all their payments?')) return;
  state.members = state.members.filter(m => m.id !== editMemberId);
  for (const r in state.roundWinners) if (state.roundWinners[r] == editMemberId) delete state.roundWinners[r];
  saveState(); history.back();
};
$('btn-backup').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  a.download = 'kameti-backup.json';
  a.click();
};
$('btn-cancel-settings').onclick = () => history.back();

function setupMode(editing) {
  $('btn-start').textContent = editing ? 'Save changes' : 'Create committee';
  $('btn-cancel-settings').classList.toggle('hidden', !editing);
  $('btn-backup').classList.toggle('hidden', !editing);
  $('btn-reset').classList.toggle('hidden', !editing);
}
setupMode(false);

// Init App
initTheme();
updateLabels();
if (state.isSetupComplete) renderDashboard();
else showView('setup');
