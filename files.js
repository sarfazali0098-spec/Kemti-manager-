// ---------- Export: full data as CSV ----------
const SETTING_ROWS = [['Kameti', 'committeeName'], ['Days per round', 'daysPerRound'], ['Amount per share', 'defaultAmount'],
  ['Total rounds', 'totalRounds'], ['Member limit', 'memberLimit'], ['Frequency', 'billingFrequency']];

function toRows(data) {
  const s = data.settings;
  const last = data.members.reduce((max, m) => Math.max(max, ...Object.keys(m.payments).map(Number)), s.daysPerRound * s.totalRounds);
  const days = Array.from({ length: last }, (_, i) => i + 1);
  const rows = SETTING_ROWS.map(([label, key]) => [label, s[key]]);
  rows.push([], ['Member', 'Shares', 'Won round', ...days]);
  data.members.forEach(m => rows.push([m.name, m.shares,
    Object.keys(data.roundWinners).filter(r => data.roundWinners[r] == m.id).join(' '),
    ...days.map(d => m.payments[d] ?? '')]));
  return rows;
}
const toCSV = rows => rows.map(r => r.map(v => /[",;\t\r\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\r\n');

document.getElementById('btn-export').onclick = () => {
  if (!state.members.length) return alert('No data to export!');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + toCSV(toRows(state))], { type: 'text/csv' }));
  a.download = `${state.settings.committeeName}_Data.csv`;
  a.click();
};

// ---------- Import: CSV, TSV, TXT, Excel, ODS, JSON ----------
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

const num = v => Number(String(v ?? '').replace(/,/g, '').trim() || NaN);

// Returns { full: true, data } for a complete file, { full: false, data } for a plain member list
function fromRows(rows) {
  rows = rows.map(r => Array.from(r, v => String(v ?? '').trim()));
  if (rows.some(r => r[0] === 'ROUND SUMMARY'))
    throw new Error('Ye purani summary file hai. Is mein members aur payments nahi hain, is liye data wapas nahi aa sakta. Naya data 📥 button se download hoga.');
  const h = rows.findIndex(r => r.some(v => /^(member|member name|name)$/i.test(v)));
  if (h < 0) throw new Error('No "Member" or "Name" column found in this file.');
  const head = rows[h].map(v => v.toLowerCase());
  const nameCol = head.findIndex(v => /^(member|member name|name)$/.test(v));
  const shareCol = head.findIndex(v => /^shares?$/.test(v));
  const wonCol = head.indexOf('won round');

  const settings = {};
  rows.slice(0, h).forEach(r => {
    const found = SETTING_ROWS.find(([label]) => label.toLowerCase() === r[0]?.toLowerCase());
    if (found) settings[found[1]] = ['committeeName', 'billingFrequency'].includes(found[1]) ? r[1] : num(r[1]);
  });
  const full = SETTING_ROWS.every(([, key]) => settings[key] !== undefined && !Number.isNaN(settings[key]));

  const data = { isSetupComplete: true, settings, members: [], roundWinners: {} };
  rows.slice(h + 1).filter(r => r[nameCol]).forEach((r, i) => {
    const m = { id: Date.now() + i, name: r[nameCol], shares: num(r[shareCol]) || 1, payments: {} };
    head.forEach((title, c) => {
      if (/^\d+$/.test(title) && !Number.isNaN(num(r[c]))) m.payments[title] = num(r[c]);
    });
    if (wonCol >= 0) (r[wonCol] || '').split(/\s+/).filter(Boolean).forEach(n => data.roundWinners[n] = String(m.id));
    data.members.push(m);
  });
  if (!data.members.length) throw new Error('No members found in this file.');
  return { full, data };
}

function loadExcelReader() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = ok;
    s.onerror = () => { s.remove(); fail(new Error('Excel files need internet the first time. Check your connection.')); };
    document.head.appendChild(s);
  });
}

async function readFile(file) {
  if (/\.(xlsx|xls|ods)$/i.test(file.name)) {
    await loadExcelReader();
    const book = XLSX.read(await file.arrayBuffer());
    return fromRows(XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '' }));
  }
  if (/\.(pdf|docx?|jpe?g|png)$/i.test(file.name)) throw new Error('Use a CSV, Excel, ODS, TXT or JSON file.');
  const text = await file.text();
  if (/\.json$/i.test(file.name) || text.trim().startsWith('{')) {
    const data = JSON.parse(text);
    if (!data.settings || !Array.isArray(data.members)) throw new Error('This is not a Kameti backup file.');
    data.roundWinners ||= {};
    return { full: true, data };
  }
  return fromRows(parseCSV(text));
}

document.getElementById('restore-file').onchange = async e => {
  try {
    const { full, data } = await readFile(e.target.files[0]);
    if (full) {
      if (!confirm(`Replace current data with "${data.settings.committeeName}" (${data.members.length} members)?`)) return;
      state = data;
    } else {
      if (!state.settings.committeeName) throw new Error('This file is a member list. Create the committee first, then import it from Settings.');
      const have = new Set(state.members.map(m => m.name.toLowerCase()));
      const fresh = data.members.filter(m => !have.has(m.name.toLowerCase()));
      if (state.members.length + fresh.length > state.settings.memberLimit) throw new Error('This list is over your member limit. Increase the limit first.');
      if (!confirm(`Add ${fresh.length} new members? Existing members will not change.`)) return;
      state.members.push(...fresh);
    }
    saveState();
    location.reload();
  } catch (err) { alert(err.message); }
  finally { e.target.value = ''; }
};
