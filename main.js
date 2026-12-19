import { supabase } from './supabase.js';

const ACTIVE_KEY = 'wakos_building_admin_active_project_v2';

const state = {
  user: null,
  projects: [],
  materials: [],
  expenses: [],
  workers: [],
  attendance: [],
  documentation: [],
  progress: [],
  activeProjectId: localStorage.getItem(ACTIVE_KEY) || null,
  pendingDocPhoto: '',
  reportFrom: '',
  reportTo: '',
};

const $ = (id) => document.getElementById(id);
const today = () => new Date().toISOString().slice(0, 10);

function initDefaultDates() {
  ['matDate', 'attDate', 'docDate', 'eDate', 'prDate'].forEach((id) => {
    const el = $(id);
    if (el && !el.value) el.value = today();
  });
}

const rupiah = (n) =>
  'Rp' + Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 0 });

const numFmt = (n) =>
  Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[c])
  );

const xmlEsc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function slugFile(str) {
  return (
    String(str || 'Revitalisasi-SMPN14-Borong')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'Laporan-P2SP'
  );
}

function inRange(dateStr, from, to) {
  if (!dateStr) return true;
  if (from && dateStr < from) return false;
  if (to && dateStr > to) return false;
  return true;
}

function injectProStyles() {
  if ($('wakosProStyle')) return;
  const style = document.createElement('style');
  style.id = 'wakosProStyle';
  style.textContent = `
    #dashboard .card.metric { display:flex; align-items:center; gap:13px; }
    .wakos-metric-icon { width:44px; height:44px; border-radius:50%; display:grid; place-items:center; font-size:19px; flex-shrink:0; }
    .wakos-metric-body { min-width:0; flex:1; }
    #dashboard .metric .hint { display:inline-block; background:#f1f5f9; color:#64748b; padding:2px 8px; border-radius:7px; font-size:11px; margin-top:3px; }
    .wakos-panel-title { display:inline-flex; align-items:center; gap:8px; }
    .wakos-stock-total { font-weight:700; white-space:nowrap; }
    .wakos-stock-total.is-pos { color:#16865b; }
    .wakos-stock-total.is-neg { color:#c44949; }
    .wakos-audit-bar { display:flex; flex-wrap:wrap; gap:8px 14px; align-items:center; padding:10px 12px; border-radius:10px; background:#f8fafc; border:1px solid var(--line); margin-bottom:14px; font-size:12px; }
    .wakos-warn-box { padding:10px 12px; border-radius:10px; background:#fff7ed; border:1px solid #fed7aa; color:#9a3412; font-size:12px; margin:10px 0 14px; }
    .wakos-filter-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:end; margin-bottom:14px; padding:12px; border:1px solid var(--line); border-radius:12px; background:#fbfcfe; }
    .wakos-filter-bar .field { margin-bottom:0; min-width:155px; }
    .wakos-filter-actions { display:flex; flex-wrap:wrap; gap:8px; margin-left:auto; }
    @media print {
      .wakos-filter-bar, .no-print { display:none !important; }
      body, #appScreen, #reports, #reportContent { background:#fff !important; color:#000 !important; }
      h3 { break-after:avoid; page-break-after:avoid; }
      table, .wakos-audit-bar, .wakos-warn-box, .wakos-sign-grid { break-inside:avoid; page-break-inside:avoid; }
    }
  `;
  document.head.appendChild(style);
}

function enhanceDashboardDOM() {
  injectProStyles();

  const metricSpecs = [
    { id: 'mBudget', icon: '🪙', bg: '#e8f1ff', fg: '#2457d6' },
    { id: 'mExpense', icon: '👛', bg: '#e7f8ef', fg: '#16865b' },
    { id: 'mBalance', icon: '📊', bg: '#fff3e2', fg: '#d97706' },
    { id: 'mProgress', icon: '✓', bg: '#e8f8f1', fg: '#16865b' },
  ];

  for (const spec of metricSpecs) {
    const el = $(spec.id);
    if (!el) continue;
    const card = el.closest('.card.metric');
    if (!card || card.dataset.wakosPolished === '1') continue;

    const labelEl = card.querySelector('.label');
    const hintEl = card.querySelector('.hint');

    const iconBox = document.createElement('div');
    iconBox.className = 'wakos-metric-icon';
    iconBox.style.background = spec.bg;
    iconBox.style.color = spec.fg;
    iconBox.textContent = spec.icon;

    const bodyBox = document.createElement('div');
    bodyBox.className = 'wakos-metric-body';
    if (labelEl) bodyBox.appendChild(labelEl);
    bodyBox.appendChild(el);
    if (hintEl) bodyBox.appendChild(hintEl);

    card.innerHTML = '';
    card.appendChild(iconBox);
    card.appendChild(bodyBox);
    card.dataset.wakosPolished = '1';
  }

  const infoPanel = $('projectSummary')?.closest('.panel');
  const infoHeading = infoPanel?.querySelector('.panelhead h2');
  if (infoHeading && infoHeading.dataset.wakosIconAdded !== '1') {
    infoHeading.classList.add('wakos-panel-title');
    infoHeading.insertAdjacentHTML('afterbegin', '<span>📄</span>');
    infoHeading.dataset.wakosIconAdded = '1';
  }

  const matPanel = $('materialSummary')?.closest('.panel');
  const matHeading = matPanel?.querySelector('h2');
  if (matHeading && matHeading.dataset.wakosIconAdded !== '1') {
    matHeading.classList.add('wakos-panel-title');
    matHeading.insertAdjacentHTML('afterbegin', '<span>📦</span>');
    matHeading.dataset.wakosIconAdded = '1';
  }
}

function triggerPrintReport() {
  ensureReportFilterUI();
  renderReport();
  setTimeout(() => {
    window.print();
  }, 60);
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getFilteredProjectData() {
  const p = activeProject();
  if (!p) return null;

  const from = state.reportFrom;
  const to = state.reportTo;
  const periodeLabel =
    from || to ? `${from || 'Awal'} s.d. ${to || 'Akhir'}` : 'Semua periode';

  const ex = state.expenses.filter(
    (x) => x.project_id === p.id && inRange(x.date, from, to)
  );
  const ma = state.materials.filter(
    (x) => x.project_id === p.id && inRange(x.date, from, to)
  );
  const at = state.attendance.filter(
    (x) => x.project_id === p.id && inRange(x.date, from, to)
  );
  const dc = state.documentation.filter(
    (x) => x.project_id === p.id && inRange(x.date, from, to)
  );
  const pr = state.progress.filter(
    (x) => x.project_id === p.id && inRange(x.date, from, to)
  );
  const wk = state.workers.filter((x) => x.project_id === p.id);

  const totalSpent = ex.reduce((s, x) => s + Number(x.amount || 0), 0);
  const wageSpent = ex
    .filter((x) => String(x.category || '').toLowerCase().includes('upah'))
    .reduce((s, x) => s + Number(x.amount || 0), 0);

  const latest = pr.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const allTotals = summarizeMaterialsAll(ma);
  const matIn = ma.filter((x) => x.type === 'Masuk');
  const matDem = ma.filter((x) => x.type === 'Pembongkaran');
  const matUse = ma.filter((x) => x.type === 'Keluar');
  const workerSummary = summarizeAttendanceByWorker(at, wk);
  const totalDays = workerSummary.reduce(
    (s, x) => s + Number(x.totalDays || 0),
    0
  );
  const totalEstWage = workerSummary.reduce(
    (s, x) => s + Number(x.totalWage || 0),
    0
  );

  return {
    p,
    periodeLabel,
    ex,
    ma,
    at,
    dc,
    pr,
    wk,
    totalSpent,
    wageSpent,
    latest,
    allTotals,
    matIn,
    matDem,
    matUse,
    workerSummary,
    totalDays,
    totalEstWage,
  };
}

function saveReportHtml() {
  const data = getFilteredProjectData();
  if (!data) return alert('Pilih proyek terlebih dahulu.');
  renderReport();
  const reportHtml = $('reportContent')?.innerHTML || '';
  const filename = `${slugFile(data.p.name)}-Laporan-${today()}.html`;
  const docHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Revitalisasi SMP Negeri 14 Borong</title>
  <style>
    body { font-family: Arial, sans-serif; color:#111827; margin:24px; font-size:12.5px; }
    table { width:100%; border-collapse:collapse; margin:8px 0 16px; }
    th, td { border:1px solid #cbd5e1; padding:6px 8px; text-align:left; }
    th { background:#f1f5f9; }
    .num { text-align:right; }
    .cards { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin:12px 0 16px; }
    .card { border:1px solid #cbd5e1; border-radius:8px; padding:10px; }
    .doc-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
    .doc-card { border:1px solid #cbd5e1; border-radius:8px; padding:8px; }
    .doc-img { width:100%; height:150px; object-fit:cover; border-radius:6px; margin-bottom:6px; }
    .wakos-sign-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:24px; margin-top:24px; }
    .positive { color:#16865b; } .negative { color:#c44949; }
  </style>
</head>
<body>${reportHtml}</body>
</html>`;
  downloadFile(filename, docHtml, 'text/html;charset=utf-8');
}

function makeExcelSheet(name, headers, rowsData) {
  const safeName = String(name || 'Sheet')
    .replace(/[\\/?*[\]:]/g, ' ')
    .slice(0, 31);

  const headXml = headers
    .map((h) => `<Cell><Data ss:Type="String">${xmlEsc(h)}</Data></Cell>`)
    .join('');

  const bodyXml = rowsData
    .map((r) => {
      const cells = r
        .map((v) => {
          if (typeof v === 'number' && Number.isFinite(v)) {
            return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`;
          }
          return `<Cell><Data ss:Type="String">${xmlEsc(v ?? '')}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  return `<Worksheet ss:Name="${xmlEsc(safeName)}"><Table><Row>${headXml}</Row>${bodyXml}</Table></Worksheet>`;
}

function exportReportExcel() {
  const data = getFilteredProjectData();
  if (!data) return alert('Pilih proyek terlebih dahulu.');

  const {
    p,
    periodeLabel,
    ex,
    ma,
    at,
    pr,
    totalSpent,
    wageSpent,
    latest,
    allTotals,
    matIn,
    matDem,
    matUse,
    workerSummary,
    totalDays,
    totalEstWage,
  } = data;

  const sheets = [
    makeExcelSheet(
      'Ringkasan',
      ['Uraian', 'Nilai'],
      [
        ['Proyek', p.name || '-'],
        ['Pemilik', p.client || '-'],
        ['Lokasi', p.location || '-'],
        ['Pelaksana', p.contractor || '-'],
        ['Periode Cetak', periodeLabel],
        ['Tanggal Cetak', today()],
        ['Anggaran (Rp)', Number(p.budget || 0)],
        ['Total Pengeluaran (Rp)', totalSpent],
        ['Sisa Anggaran (Rp)', Number(p.budget || 0) - totalSpent],
        ['Pengeluaran Kategori Upah (Rp)', wageSpent],
        ['Estimasi Upah Daftar Hadir (Rp)', totalEstWage],
        ['Selisih Upah (Rp)', totalEstWage - wageSpent],
        ['Total Hari Kerja (Hari)', totalDays],
        ['Progres Terakhir (%)', latest ? Number(latest.percent || 0) : 0],
      ]
    ),
    makeExcelSheet(
      'Total Material',
      [
        'Nama Material',
        'Satuan',
        'Masuk',
        'Pembongkaran',
        'Pakai',
        'Total Keseluruhan',
        'Taksiran Nilai (Rp)',
        'Status Audit',
      ],
      allTotals.map((s) => [
        s.name,
        s.unit,
        Number(s.masuk || 0),
        Number(s.pembongkaran || 0),
        Number(s.keluar || 0),
        Number(s.totalKeseluruhan || 0),
        Number(s.nilai || 0),
        s.totalKeseluruhan < 0 ? 'SELISIH MINUS' : 'OK',
      ])
    ),
    makeExcelSheet(
      'Material Masuk',
      ['Tanggal', 'Nama Material', 'Jumlah', 'Satuan', 'Harga Satuan', 'Nilai', 'Kondisi', 'Keterangan'],
      matIn.map((x) => [
        x.date,
        x.name,
        Number(x.qty || 0),
        x.unit,
        Number(x.price || 0),
        Number(x.qty || 0) * Number(x.price || 0),
        x.condition_status || '',
        x.note || '',
      ])
    ),
    makeExcelSheet(
      'Pembongkaran',
      ['Tanggal', 'Nama Material', 'Jumlah', 'Satuan', 'Taksiran Satuan', 'Taksiran Nilai', 'Kondisi', 'Keterangan'],
      matDem.map((x) => [
        x.date,
        x.name,
        Number(x.qty || 0),
        x.unit,
        Number(x.price || 0),
        Number(x.qty || 0) * Number(x.price || 0),
        x.condition_status || '',
        x.note || '',
      ])
    ),
    makeExcelSheet(
      'Material Pakai',
      ['Tanggal', 'Nama Material', 'Jumlah', 'Satuan', 'Harga Satuan', 'Nilai', 'Keterangan'],
      matUse.map((x) => [
        x.date,
        x.name,
        Number(x.qty || 0),
        x.unit,
        Number(x.price || 0),
        Number(x.qty || 0) * Number(x.price || 0),
        x.note || x.condition_status || '',
      ])
    ),
    makeExcelSheet(
      'Rekap Tenaga Kerja',
      ['Nama Anggota Kerja', 'Jumlah Entri', 'Total Hari Kerja', 'Total Uang Tenaga Kerja (Rp)'],
      workerSummary.map((w) => [
        w.name,
        Number(w.entries || 0),
        Number(w.totalDays || 0),
        Number(w.totalWage || 0),
      ])
    ),
    makeExcelSheet(
      'Daftar Hadir',
      ['Tanggal', 'Nama', 'Status', 'Hari', 'Tarif/Hari', 'Estimasi Upah', 'Catatan'],
      at.map((x) => [
        x.date,
        x.worker_name,
        x.status,
        Number(x.day_factor || 0),
        Number(x.daily_rate || 0),
        Number(x.day_factor || 0) * Number(x.daily_rate || 0),
        x.note || '',
      ])
    ),
    makeExcelSheet(
      'Pengeluaran',
      ['Tanggal', 'Kategori', 'Uraian', 'Jumlah (Rp)', 'Catatan'],
      ex.map((x) => [
        x.date,
        x.category,
        x.description,
        Number(x.amount || 0),
        x.note || '',
      ])
    ),
    makeExcelSheet(
      'Progres',
      ['Tanggal', 'Persentase (%)', 'Uraian Pekerjaan', 'Catatan / Kendala'],
      pr.map((x) => [x.date, Number(x.percent || 0), x.work, x.issue || ''])
    ),
  ];

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  ${sheets.join('')}
</Workbook>`;

  const filename = `${slugFile(data.p.name)}-Rekap-P2SP-${today()}.xls`;
  downloadFile(filename, xml, 'application/vnd.ms-excel;charset=utf-8');
}

function ensureReportFilterUI() {
  const reportSection = $('reports');
  const contentEl = $('reportContent');
  if (!reportSection || !contentEl || $('wakosReportFilterBar')) return;

  const bar = document.createElement('div');
  bar.id = 'wakosReportFilterBar';
  bar.className = 'wakos-filter-bar no-print';
  bar.innerHTML = `
    <div class="field">
      <label for="repFrom">Dari tanggal</label>
      <input id="repFrom" type="date" />
    </div>
    <div class="field">
      <label for="repTo">Sampai tanggal</label>
      <input id="repTo" type="date" />
    </div>
    <button type="button" class="secondary small" id="repResetFilterBtn">Semua tanggal</button>
    <div class="wakos-filter-actions">
      <button type="button" class="primary small" id="wakosPrintBtn">🖨 Cetak / PDF</button>
      <button type="button" class="secondary small" id="wakosSaveHtmlBtn">💾 Simpan HTML</button>
      <button type="button" class="secondary small" id="wakosExportExcelBtn">📊 Ekspor Excel (.xls)</button>
    </div>
  `;
  reportSection.insertBefore(bar, contentEl);

  $('repFrom')?.addEventListener('change', (e) => {
    state.reportFrom = e.target.value || '';
    renderReport();
  });
  $('repTo')?.addEventListener('change', (e) => {
    state.reportTo = e.target.value || '';
    renderReport();
  });
  $('repResetFilterBtn')?.addEventListener('click', () => {
    state.reportFrom = '';
    state.reportTo = '';
    if ($('repFrom')) $('repFrom').value = '';
    if ($('repTo')) $('repTo').value = '';
    renderReport();
  });
  $('wakosPrintBtn')?.addEventListener('click', triggerPrintReport);
  $('wakosSaveHtmlBtn')?.addEventListener('click', saveReportHtml);
  $('wakosExportExcelBtn')?.addEventListener('click', exportReportExcel);
}

function activeProject() {
  return state.projects.find((p) => p.id === state.activeProjectId) || null;
}

function setActiveProject(id) {
  state.activeProjectId = id || null;
  if (state.activeProjectId) localStorage.setItem(ACTIVE_KEY, state.activeProjectId);
  else localStorage.removeItem(ACTIVE_KEY);
}

function ensureProject() {
  if (!activeProject()) {
    alert('Buat dan pilih proyek terlebih dahulu.');
    showTab('projects');
    return false;
  }
  return true;
}

function showTab(tab) {
  document.querySelectorAll('.page').forEach((p) => p.classList.add('hidden'));
  if ($(tab)) $(tab).classList.remove('hidden');
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  if (tab === 'dashboard') enhanceDashboardDOM();
  if (tab === 'reports') {
    ensureReportFilterUI();
    renderReport();
  }
}

function dayFactorByStatus(status) {
  if (status === 'Hadir') return 1;
  if (status === 'Setengah Hari') return 0.5;
  return 0;
}

function compressImageFile(file, maxWidth = 960, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Gagal memproses gambar'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas'));
    reader.readAsDataURL(file);
  });
}

function rows(arr, cols, empty, tableType, options = {}) {
  const allowEdit = options.allowEdit !== false;
  if (!arr.length) return `<div class="empty">${empty}</div>`;
  return `
    <table>
      <thead>
        <tr>
          ${cols.map((c) => `<th class="${c.right ? 'num' : ''}">${c.label}</th>`).join('')}
          <th class="no-print">Aksi</th>
        </tr>
      </thead>
      <tbody>
        ${arr
          .map(
            (x) => `
          <tr>
            ${cols.map((c) => `<td class="${c.right ? 'num' : ''}">${c.render(x)}</td>`).join('')}
            <td class="no-print">
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${allowEdit ? `<button class="secondary small" data-edit-table="${tableType}" data-edit-id="${esc(x.id)}">Edit</button>` : ''}
                <button class="danger small" data-del-table="${tableType}" data-del-id="${esc(x.id)}">Hapus</button>
              </div>
            </td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;
}

function summarizeMaterialsAll(mats) {
  const map = new Map();
  for (const m of mats) {
    const nameClean = (m.name || '').trim();
    const unitClean = (m.unit || '').trim();
    const key = `${nameClean.toLowerCase()}||${unitClean.toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, { name: nameClean, unit: unitClean, masuk: 0, pembongkaran: 0, keluar: 0, nilai: 0 });
    }
    const item = map.get(key);
    const qty = Number(m.qty || 0);
    item.nilai += qty * Number(m.price || 0);
    if (m.type === 'Masuk') item.masuk += qty;
    else if (m.type === 'Pembongkaran') item.pembongkaran += qty;
    else if (m.type === 'Keluar') item.keluar += qty;
  }
  return Array.from(map.values())
    .map((it) => ({ ...it, totalKeseluruhan: it.masuk + it.pembongkaran - it.keluar }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function renderMaterialSections(mats) {
  const matIn = mats.filter((x) => x.type === 'Masuk').slice().sort((a, b) => b.date.localeCompare(a.date));
  const matDem = mats.filter((x) => x.type === 'Pembongkaran').slice().sort((a, b) => b.date.localeCompare(a.date));
  const matUse = mats.filter((x) => x.type === 'Keluar').slice().sort((a, b) => b.date.localeCompare(a.date));

  if ($('matInCount')) $('matInCount').textContent = matIn.length + ' catatan';
  if ($('materialInTable')) {
    $('materialInTable').innerHTML = rows(
      matIn,
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Material masuk', render: (x) => `<b>${esc(x.name)}</b>${x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''}${x.condition_status ? `<div class="smalltxt">Kondisi: ${esc(x.condition_status)}</div>` : ''}` },
        { label: 'Jumlah masuk', right: true, render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>` },
        { label: 'Nilai', right: true, render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)) },
      ],
      'Belum ada catatan material masuk.',
      'wakos_materials'
    );
  }

  if ($('matDemolishCount')) $('matDemolishCount').textContent = matDem.length + ' catatan';
  if ($('materialDemolishTable')) {
    $('materialDemolishTable').innerHTML = rows(
      matDem,
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Material pembongkaran', render: (x) => `<b>${esc(x.name)}</b>${x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''}` },
        { label: 'Kondisi / berita acara', render: (x) => `<span class="pill pill-warn">${esc(x.condition_status || 'Tercatat')}</span>` },
        { label: 'Jumlah bongkaran', right: true, render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>` },
        { label: 'Taksiran', right: true, render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)) },
      ],
      'Belum ada catatan material pembongkaran.',
      'wakos_materials'
    );
  }

  if ($('matOutCount')) $('matOutCount').textContent = matUse.length + ' catatan';
  if ($('materialOutTable')) {
    $('materialOutTable').innerHTML = rows(
      matUse,
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Material pakai', render: (x) => `<b>${esc(x.name)}</b>${x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''}${x.condition_status ? `<div class="smalltxt">Ket: ${esc(x.condition_status)}</div>` : ''}` },
        { label: 'Jumlah pakai', right: true, render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>` },
        { label: 'Nilai', right: true, render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)) },
      ],
      'Belum ada catatan material pakai.',
      'wakos_materials'
    );
  }

  return { matIn, matDem, matUse };
}

function renderKopSekolah(project, periodeLabel = 'Semua periode') {
  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:10px;border-bottom:3px double #14243a;margin-bottom:14px">
      <img src="logo-kiri.png" alt="Logo Pemda" onerror="this.style.display='none'" style="width:68px;height:68px;object-fit:contain;flex-shrink:0" />
      <div style="text-align:center;line-height:1.35;flex:1">
        <div style="font-size:13px;font-weight:700;letter-spacing:0.4px">PEMERINTAH KABUPATEN MANGGARAI TIMUR</div>
        <div style="font-size:14px;font-weight:700;letter-spacing:0.4px">DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
        <div style="font-size:16px;font-weight:800;letter-spacing:0.5px">UPTD SMP NEGERI 14 BORONG</div>
        <div style="font-size:11.5px;margin-top:2px">Alamat: Wakos, Desa Poco Ri'i, Kecamatan Borong</div>
      </div>
      <img src="logo-kanan.png" alt="Logo Tut Wuri Handayani" onerror="this.style.display='none'" style="width:68px;height:68px;object-fit:contain;flex-shrink:0" />
    </div>
    <div style="text-align:center;margin-bottom:14px">
      <h2 style="margin:0;font-size:16px;text-transform:uppercase;letter-spacing:0.6px">Revitalisasi SMP Negeri 14 Borong</h2>
      <div class="smalltxt" style="margin-top:4px">
        Proyek: ${esc(project?.name || '-')} • Pemilik: ${esc(project?.client || '-')} • Lokasi: ${esc(project?.location || '-')} • Pelaksana: ${esc(project?.contractor || '-')}
      </div>
      <div class="smalltxt">
        Periode Cetak: <b>${esc(periodeLabel)}</b> • Tanggal Cetak: ${esc(today())} • Status: ${esc(project?.status || '-')}
      </div>
    </div>
  `;
}

function summarizeAttendanceByWorker(atts, workers) {
  const rateById = new Map();
  const rateByName = new Map();
  for (const w of workers || []) {
    if (w.id) rateById.set(w.id, Number(w.rate || 0));
    const nKey = (w.name || '').trim().toLowerCase();
    if (nKey) rateByName.set(nKey, Number(w.rate || 0));
  }

  const map = new Map();
  for (const a of atts || []) {
    const cleanName = (a.worker_name || '').trim() || 'Tanpa nama';
    const key = a.worker_id ? `id:${a.worker_id}` : `name:${cleanName.toLowerCase()}`;
    const factor = Number(a.day_factor ?? dayFactorByStatus(a.status) ?? 0);
    const rate =
      Number(a.daily_rate || 0) ||
      (a.worker_id ? rateById.get(a.worker_id) : 0) ||
      rateByName.get(cleanName.toLowerCase()) ||
      0;

    if (!map.has(key)) map.set(key, { name: cleanName, totalDays: 0, totalWage: 0, entries: 0 });
    const row = map.get(key);
    row.name = cleanName;
    row.totalDays += factor;
    row.totalWage += factor * rate;
    row.entries += 1;
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function render() {
  enhanceDashboardDOM();

  const sel = $('projectSelect');
  if (sel) {
    sel.innerHTML = state.projects.length
      ? state.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')
      : '<option value="">Belum ada proyek</option>';

    if (state.activeProjectId && state.projects.some((p) => p.id === state.activeProjectId)) {
      sel.value = state.activeProjectId;
    } else if (state.projects.length) {
      setActiveProject(state.projects[0].id);
      sel.value = state.activeProjectId;
    } else {
      setActiveProject(null);
    }
  }

  const p = activeProject();
  const pid = p?.id || null;

  const mats = state.materials.filter((x) => x.project_id === pid);
  const exps = state.expenses.filter((x) => x.project_id === pid);
  const workers = state.workers.filter((x) => x.project_id === pid);
  const atts = state.attendance.filter((x) => x.project_id === pid);
  const docs = state.documentation.filter((x) => x.project_id === pid);
  const prs = state.progress.filter((x) => x.project_id === pid);

  if ($('attWorkerSelect')) {
    $('attWorkerSelect').innerHTML =
      '<option value="">-- Pilih pekerja terdaftar (opsional) --</option>' +
      workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}${w.role ? ` (${esc(w.role)})` : ''}</option>`).join('');
  }

  const spent = exps.reduce((s, x) => s + Number(x.amount || 0), 0);
  const budget = Number(p?.budget || 0);
  const latest = prs.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const balance = budget - spent;

  if ($('mBudget')) $('mBudget').textContent = rupiah(budget);
  if ($('mExpense')) $('mExpense').textContent = rupiah(spent);
  if ($('mBalance')) {
    $('mBalance').textContent = rupiah(balance);
    $('mBalance').className = balance < 0 ? 'negative' : '';
  }
  if ($('mProgress')) $('mProgress').textContent = (latest ? Number(latest.percent) : 0) + '%';

  const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  if ($('budgetPercent')) $('budgetPercent').textContent = pct + '%';
  if ($('budgetBar')) $('budgetBar').style.width = Math.min(100, budget > 0 ? (spent / budget) * 100 : 0) + '%';

  if ($('projectStatus')) $('projectStatus').textContent = p?.status || 'Belum ada proyek';
  if ($('projectSummary')) {
    $('projectSummary').innerHTML = p
      ? `<div style="font-size:16px;font-weight:800;color:var(--ink);margin-bottom:6px">${esc(p.name)}</div>
         <p class="smalltxt" style="line-height:1.55">
           Pemilik: ${esc(p.client || '-')}<br>
           Lokasi: ${esc(p.location || '-')}<br>
           Pelaksana: ${esc(p.contractor || '-')}<br>
           Periode: ${esc(p.start_date || '-')} s.d. ${esc(p.end_date || '-')}
         </p>
         ${p.notes ? `<p style="font-weight:700;margin:8px 0 10px">${esc(p.notes)}</p>` : ''}
         <div class="no-print" style="display:flex;gap:8px;margin-top:8px;margin-bottom:14px">
           <button class="secondary small" data-edit-table="wakos_projects" data-edit-id="${esc(p.id)}">Edit</button>
           <button class="danger small" data-del-table="wakos_projects" data-del-id="${esc(p.id)}">Hapus</button>
         </div>`
      : 'Belum ada proyek. Tambahkan data melalui menu Data proyek.';
  }

  const { matIn, matDem, matUse } = renderMaterialSections(mats);
  const allMatTotals = summarizeMaterialsAll(mats);
  const workerSummary = summarizeAttendanceByWorker(atts, workers);
  const totalHariKerja = workerSummary.reduce((s, x) => s + Number(x.totalDays || 0), 0);
  const totalEstimasiUpah = workerSummary.reduce((s, x) => s + Number(x.totalWage || 0), 0);

  if ($('materialSummary')) {
    $('materialSummary').innerHTML = `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>Material masuk</span><b>${matIn.length}</b></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>Material pembongkaran</span><b>${matDem.length}</b></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>Material pakai</span><b>${matUse.length}</b></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>Total hari hadir anggota kerja</span><b>${numFmt(totalHariKerja)} hari</b></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>Estimasi akumulasi upah hadir</span><b>${rupiah(totalEstimasiUpah)}</b></div>
      ${
        allMatTotals.length
          ? `<div style="margin-top:6px">${allMatTotals.map((st) => `<div class="stock-row">
              <span><b>${esc(st.name)}</b> <span class="smalltxt">(${esc(st.unit)})</span></span>
              <span class="wakos-stock-total ${st.totalKeseluruhan < 0 ? 'is-neg' : 'is-pos'}">Total : ${numFmt(st.totalKeseluruhan)}</span>
            </div>`).join('')}</div>`
          : ''
      }
    `;
  }

  if ($('recentActivity')) {
    $('recentActivity').innerHTML =
      [
        ...exps.map((x) => ({ date: x.date, title: `Pengeluaran: ${x.description}`, detail: rupiah(x.amount) })),
        ...mats.map((x) => ({ date: x.date, title: `Material (${x.type === 'Keluar' ? 'Pakai' : x.type}): ${x.name}`, detail: `${numFmt(x.qty)} ${x.unit}` })),
        ...atts.map((x) => ({ date: x.date, title: `Hadir: ${x.worker_name} (${x.status})`, detail: `${numFmt(x.day_factor)} hr` })),
        ...docs.map((x) => ({ date: x.date, title: `Dokumentasi: ${x.title}`, detail: x.location_note || 'Foto' })),
        ...prs.map((x) => ({ date: x.date, title: 'Progres pekerjaan', detail: `${x.percent}%` })),
      ]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7)
        .map((x) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line)"><div><b>${esc(x.title)}</b><div class="smalltxt">${esc(x.date)}</div></div><b>${esc(x.detail)}</b></div>`)
        .join('') || '<div class="empty">Belum ada aktivitas yang dicatat.</div>';
  }

  if ($('matSummaryCount')) $('matSummaryCount').textContent = allMatTotals.length + ' jenis material';
  if ($('materialTotalTable')) {
    $('materialTotalTable').innerHTML = allMatTotals.length
      ? `<table><thead><tr><th>Nama material</th><th>Satuan</th><th class="num">Total masuk</th><th class="num">Pembongkaran</th><th class="num">Pakai</th><th class="num">Total keseluruhan</th><th class="num">Taksiran nilai</th></tr></thead><tbody>${allMatTotals.map((s) => `<tr><td><b>${esc(s.name)}</b>${s.totalKeseluruhan < 0 ? ' <span class="pill pill-warn">Selisih</span>' : ''}</td><td>${esc(s.unit)}</td><td class="num">${numFmt(s.masuk)}</td><td class="num">${numFmt(s.pembongkaran)}</td><td class="num">${numFmt(s.keluar)}</td><td class="num"><b class="${s.totalKeseluruhan < 0 ? 'negative' : 'positive'}">${numFmt(s.totalKeseluruhan)}</b></td><td class="num">${rupiah(s.nilai)}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Belum ada data material untuk dihitung totalnya.</div>';
  }

  if ($('attSummaryText')) $('attSummaryText').textContent = `${atts.length} entri • ${numFmt(totalHariKerja)} hari • Estimasi ${rupiah(totalEstimasiUpah)}`;
  if ($('attendanceTable')) {
    $('attendanceTable').innerHTML = rows(
      atts.slice().sort((a, b) => b.date.localeCompare(a.date)),
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Anggota kerja', render: (x) => `<b>${esc(x.worker_name)}</b>${x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''}` },
        { label: 'Status', render: (x) => `<span class="pill ${x.status === 'Hadir' ? 'pill-ok' : x.status === 'Setengah Hari' ? 'pill-warn' : ''}">${esc(x.status)}</span>` },
        { label: 'Hari', right: true, render: (x) => numFmt(x.day_factor) },
        { label: 'Estimasi upah', right: true, render: (x) => `<b>${rupiah(Number(x.day_factor || 0) * Number(x.daily_rate || 0))}</b>` },
      ],
      'Belum ada catatan daftar hadir.',
      'wakos_attendance',
      { allowEdit: false }
    );
  }

  if ($('docCount')) $('docCount').textContent = docs.length + ' dokumentasi';
  if ($('docList')) {
    $('docList').innerHTML = docs.length
      ? docs.slice().sort((a, b) => b.date.localeCompare(a.date)).map((d) => {
          const imgSrc = d.photo_data || d.photo_url || '';
          return `<div class="doc-card">${imgSrc ? `<img src="${esc(imgSrc)}" class="doc-img" alt="${esc(d.title)}" />` : ''}<div><div class="smalltxt">${esc(d.date)}${d.location_note ? ` • ${esc(d.location_note)}` : ''}</div><b>${esc(d.title)}</b>${d.description ? `<div class="smalltxt" style="margin-top:4px">${esc(d.description)}</div>` : ''}${d.photo_url ? `<div style="margin-top:6px"><a href="${esc(d.photo_url)}" target="_blank" rel="noopener noreferrer" class="smalltxt">Buka tautan foto ↗</a></div>` : ''}</div><div class="no-print" style="display:flex;gap:6px;margin-top:auto"><button class="secondary small" data-edit-table="wakos_documentation" data-edit-id="${esc(d.id)}">Edit</button><button class="danger small" data-del-table="wakos_documentation" data-del-id="${esc(d.id)}">Hapus</button></div></div>`;
        }).join('')
      : '<div class="empty full">Belum ada dokumentasi proyek.</div>';
  }

  if ($('expenseTotal')) $('expenseTotal').textContent = rupiah(spent);
  if ($('expenseTable')) {
    $('expenseTable').innerHTML = rows(
      exps.slice().sort((a, b) => b.date.localeCompare(a.date)),
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Kategori', render: (x) => esc(x.category) },
        { label: 'Uraian', render: (x) => `<b>${esc(x.description)}</b><div class="smalltxt">${esc(x.note || '')}</div>` },
        { label: 'Jumlah', right: true, render: (x) => `<b>${rupiah(x.amount)}</b>` },
      ],
      'Belum ada pengeluaran.',
      'wakos_expenses'
    );
  }

  if ($('workerTable')) {
    $('workerTable').innerHTML = rows(
      workers,
      [
        { label: 'Nama', render: (x) => `<b>${esc(x.name)}</b>` },
        { label: 'Peran / keahlian', render: (x) => esc(x.role || '-') },
        { label: 'Upah/hari', right: true, render: (x) => rupiah(x.rate) },
        { label: 'Kontak', render: (x) => esc(x.phone || '-') },
      ],
      'Belum ada anggota kerja.',
      'wakos_workers'
    );
  }

  if ($('progressTable')) {
    $('progressTable').innerHTML = rows(
      prs.slice().sort((a, b) => b.date.localeCompare(a.date)),
      [
        { label: 'Tanggal', render: (x) => esc(x.date) },
        { label: 'Progres', right: true, render: (x) => `<b>${x.percent}%</b>` },
        { label: 'Pekerjaan', render: (x) => `${esc(x.work)}${x.issue ? `<div class="smalltxt">Catatan: ${esc(x.issue)}</div>` : ''}` },
      ],
      'Belum ada laporan progres.',
      'wakos_progress'
    );
  }

  if ($('reports') && !$('reports').classList.contains('hidden')) {
    ensureReportFilterUI();
    renderReport();
  }
}

function renderReport() {
  const data = getFilteredProjectData();
  if (!data) {
    if ($('reportContent')) $('reportContent').innerHTML = '<div class="empty">Belum ada proyek.</div>';
    return;
  }

  const {
    p,
    periodeLabel,
    ex,
    ma,
    at,
    dc,
    pr,
    wk,
    totalSpent,
    wageSpent,
    latest,
    allTotals,
    matIn,
    matDem,
    matUse,
    workerSummary,
    totalDays,
    totalEstWage,
  } = data;

  const negativeMaterials = allTotals.filter((s) => s.totalKeseluruhan < 0);
  const wageGap = totalEstWage - wageSpent;

  if ($('reportContent')) {
    $('reportContent').innerHTML = `
      ${renderKopSekolah(p, periodeLabel)}
      <div class="wakos-audit-bar">
        <span><b>Ringkasan Audit:</b></span>
        <span>Material: <b>${ma.length}</b></span>
        <span>Hadir: <b>${at.length}</b></span>
        <span>Pengeluaran: <b>${ex.length}</b></span>
        <span>Dokumentasi: <b>${dc.length}</b></span>
        <span>Selisih upah (estimasi − kas upah): <b class="${wageGap === 0 ? 'positive' : 'negative'}">${rupiah(wageGap)}</b></span>
      </div>

      ${
        negativeMaterials.length
          ? `<div class="wakos-warn-box"><b>Perhatian stok minus:</b> ${negativeMaterials
              .map((m) => `${esc(m.name)} (${numFmt(m.totalKeseluruhan)} ${esc(m.unit)})`)
              .join(', ')}. Periksa kembali catatan material masuk/pembongkaran atau satuan.</div>`
          : ''
      }

      <div class="cards">
        <div class="card"><div class="label">Anggaran</div><strong>${rupiah(p.budget)}</strong></div>
        <div class="card"><div class="label">Pengeluaran</div><strong>${rupiah(totalSpent)}</strong></div>
        <div class="card"><div class="label">Sisa anggaran</div><strong>${rupiah(Number(p.budget || 0) - totalSpent)}</strong></div>
        <div class="card"><div class="label">Progres terakhir</div><strong>${latest ? latest.percent : 0}%</strong></div>
      </div>

      <h3>Total keseluruhan tiap material</h3>
      ${
        allTotals.length
          ? `<table><thead><tr><th>Material</th><th>Satuan</th><th class="num">Masuk</th><th class="num">Pembongkaran</th><th class="num">Pakai</th><th class="num">Total</th><th class="num">Taksiran</th></tr></thead><tbody>${allTotals.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.unit)}</td><td class="num">${numFmt(s.masuk)}</td><td class="num">${numFmt(s.pembongkaran)}</td><td class="num">${numFmt(s.keluar)}</td><td class="num"><b class="${s.totalKeseluruhan < 0 ? 'negative' : 'positive'}">${numFmt(s.totalKeseluruhan)}</b></td><td class="num">${rupiah(s.nilai)}</td></tr>`).join('')}</tbody></table>`
          : 'Belum ada data material.'
      }

      <h3>Daftar material masuk (${matIn.length})</h3>
      ${matIn.length ? `<table><thead><tr><th>Tanggal</th><th>Material</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${matIn.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${esc(x.note || '-')}</td><td class="num">${numFmt(x.qty)} ${esc(x.unit)}</td></tr>`).join('')}</tbody></table>` : 'Belum ada material masuk.'}

      <h3>Daftar material pembongkaran (${matDem.length})</h3>
      ${matDem.length ? `<table><thead><tr><th>Tanggal</th><th>Material</th><th>Kondisi</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${matDem.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${esc(x.condition_status || '-')}</td><td>${esc(x.note || '-')}</td><td class="num">${numFmt(x.qty)} ${esc(x.unit)}</td></tr>`).join('')}</tbody></table>` : 'Belum ada material pembongkaran.'}

      <h3>Daftar material pakai (${matUse.length})</h3>
      ${matUse.length ? `<table><thead><tr><th>Tanggal</th><th>Material</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${matUse.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${esc(x.note || x.condition_status || '-')}</td><td class="num">${numFmt(x.qty)} ${esc(x.unit)}</td></tr>`).join('')}</tbody></table>` : 'Belum ada material pakai.'}

      <h3>Rekap jumlah hari kerja & uang per tenaga kerja (${workerSummary.length} orang)</h3>
      ${workerSummary.length ? `<table><thead><tr><th>Nama anggota kerja</th><th class="num">Jumlah entri</th><th class="num">Total hari kerja</th><th class="num">Total uang tenaga kerja</th></tr></thead><tbody>${workerSummary.map((w) => `<tr><td><b>${esc(w.name)}</b></td><td class="num">${w.entries}</td><td class="num"><b>${numFmt(w.totalDays)} hari</b></td><td class="num"><b>${rupiah(w.totalWage)}</b></td></tr>`).join('')}</tbody><tfoot><tr><th>Total keseluruhan</th><th class="num">${at.length}</th><th class="num">${numFmt(totalDays)} hari</th><th class="num">${rupiah(totalEstWage)}</th></tr></tfoot></table>` : 'Belum ada data daftar hadir tenaga kerja.'}

      <h3>Daftar hadir anggota kerja (${at.length} catatan • ${numFmt(totalDays)} hari • Total uang ${rupiah(totalEstWage)})</h3>
      ${at.length ? `<table><thead><tr><th>Tanggal</th><th>Nama</th><th>Status</th><th class="num">Hari</th><th class="num">Estimasi upah</th></tr></thead><tbody>${at.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.worker_name)}</td><td>${esc(x.status)}</td><td class="num">${numFmt(x.day_factor)}</td><td class="num">${rupiah(Number(x.day_factor || 0) * Number(x.daily_rate || 0))}</td></tr>`).join('')}</tbody></table>` : 'Belum ada catatan kehadiran.'}

      <h3>Rekap pengeluaran (${rupiah(totalSpent)})</h3>
      ${ex.length ? `<table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Uraian</th><th class="num">Jumlah</th></tr></thead><tbody>${ex.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.category)}</td><td>${esc(x.description)}</td><td class="num">${rupiah(x.amount)}</td></tr>`).join('')}</tbody></table>` : 'Tidak ada pengeluaran.'}

      <h3>Dokumentasi (${dc.length})</h3>
      ${dc.length ? `<div class="doc-grid">${dc.map((d) => { const src = d.photo_data || d.photo_url || ''; return `<div class="doc-card">${src ? `<img src="${esc(src)}" class="doc-img" alt="${esc(d.title)}" />` : ''}<b>${esc(d.title)}</b><div class="smalltxt">${esc(d.date)}${d.location_note ? ` • ${esc(d.location_note)}` : ''}</div>${d.description ? `<div class="smalltxt">${esc(d.description)}</div>` : ''}</div>`; }).join('')}</div>` : 'Belum ada dokumentasi.'}

      <h3>Anggota kerja terdaftar (${wk.length} orang)</h3>
      ${wk.map((x) => `${esc(x.name)} — ${esc(x.role || '-')} (${rupiah(x.rate)}/hari)`).join('<br>') || 'Belum ada data.'}

      <h3>Riwayat progres</h3>
      ${pr.slice().sort((a, b) => a.date.localeCompare(b.date)).map((x) => `<p><b>${esc(x.date)} — ${x.percent}%</b><br>${esc(x.work)}${x.issue ? '<br>Catatan: ' + esc(x.issue) : ''}</p>`).join('') || 'Belum ada progres.'}

      <div class="wakos-sign-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin-top:24px;padding-top:14px;border-top:1px solid var(--line)">
        <div style="text-align:center">
          <div>Penanggung jawab</div>
          <div style="font-weight:700">Kepala SMP Negeri 14 Borong</div>
          <div style="height:64px"></div>
          <div style="font-weight:700;text-decoration:underline">Wilibrodus Abraham, S.Pd</div>
          <div class="smalltxt">NIP : 197903312012121002</div>
        </div>
        <div style="text-align:center">
          <div>Sekretaris</div>
          <div style="font-weight:700">&nbsp;</div>
          <div style="height:64px"></div>
          <div style="font-weight:700;text-decoration:underline">Vinsensius Durman</div>
          <div class="smalltxt">NIP : 199204292025211119</div>
        </div>
      </div>

      <div style="margin-top:24px;padding-top:12px;border-top:1px solid var(--line)">
        <div style="font-weight:700;letter-spacing:0.4px;text-transform:uppercase">Laporan Revitalisasi SMP Negeri 14 Borong</div>
        <p class="smalltxt" style="margin-top:4px">Dicetak dari WAKOS BUILDING ADMIN. Pastikan seluruh lampiran nota, berita acara, dan daftar hadir diperiksa sebelum disahkan.</p>
      </div>
    `;
  }
}

async function loadAllData() {
  const [pRes, mRes, eRes, wRes, aRes, dRes, prRes] = await Promise.all([
    supabase.from('wakos_projects').select('*').order('created_at', { ascending: true }),
    supabase.from('wakos_materials').select('*').order('date', { ascending: false }),
    supabase.from('wakos_expenses').select('*').order('date', { ascending: false }),
    supabase.from('wakos_workers').select('*').order('created_at', { ascending: true }),
    supabase.from('wakos_attendance').select('*').order('date', { ascending: false }),
    supabase.from('wakos_documentation').select('*').order('date', { ascending: false }),
    supabase.from('wakos_progress').select('*').order('date', { ascending: false }),
  ]);

  const firstErr = pRes.error || mRes.error || eRes.error || wRes.error || aRes.error || dRes.error || prRes.error;
  if (firstErr) {
    alert('Gagal memuat data Supabase: ' + firstErr.message);
    return;
  }

  state.projects = pRes.data || [];
  state.materials = mRes.data || [];
  state.expenses = eRes.data || [];
  state.workers = wRes.data || [];
  state.attendance = aRes.data || [];
  state.documentation = dRes.data || [];
  state.progress = prRes.data || [];
  render();
}

function bindEventsOnce() {
  if (window.__wakosBound) return;
  window.__wakosBound = true;

  document.querySelectorAll('.tabs button').forEach((b) => {
    b.addEventListener('click', () => showTab(b.dataset.tab));
  });
  $('goReportsBtn')?.addEventListener('click', () => showTab('reports'));
  $('newProjectBtn')?.addEventListener('click', () => {
    showTab('projects');
    $('pName')?.focus();
  });

  ['printBtn', 'btnPrint', 'cetakBtn'].forEach((id) => $(id)?.addEventListener('click', triggerPrintReport));
  ['saveReportBtn', 'saveHtmlBtn', 'downloadReportBtn'].forEach((id) => $(id)?.addEventListener('click', saveReportHtml));
  ['exportExcelBtn', 'excelBtn'].forEach((id) => $(id)?.addEventListener('click', exportReportExcel));

  $('attWorkerSelect')?.addEventListener('change', (e) => {
    const w = state.workers.find((x) => x.id === e.target.value);
    if (w) {
      if ($('attName')) $('attName').value = w.name;
      if ($('attRate')) $('attRate').value = Number(w.rate || 0);
    }
  });

  $('docFile')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) {
      state.pendingDocPhoto = '';
      $('docPreview')?.classList.add('hidden');
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      state.pendingDocPhoto = compressed;
      if ($('docPreview')) {
        $('docPreview').src = compressed;
        $('docPreview').classList.remove('hidden');
      }
    } catch (err) {
      alert(err.message);
    }
  });

  $('exportBtn')?.addEventListener('click', () => {
    const payload = {
      exported_at: new Date().toISOString(),
      activeProjectId: state.activeProjectId,
      projects: state.projects,
      materials: state.materials,
      expenses: state.expenses,
      workers: state.workers,
      attendance: state.attendance,
      documentation: state.documentation,
      progress: state.progress,
    };
    downloadFile(`wakos-p2sp-backup-${today()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  });

  if ($('importBtn') && $('importFile')) {
    $('importBtn').addEventListener('click', () => {
      $('importFile').value = '';
      $('importFile').click();
    });
    $('importFile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !state.user) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!confirm('Pulihkan data dari berkas backup ke Supabase?')) return;
        const tables = [
          { key: 'projects', table: 'wakos_projects' },
          { key: 'materials', table: 'wakos_materials' },
          { key: 'expenses', table: 'wakos_expenses' },
          { key: 'workers', table: 'wakos_workers' },
          { key: 'attendance', table: 'wakos_attendance' },
          { key: 'documentation', table: 'wakos_documentation' },
          { key: 'progress', table: 'wakos_progress' },
        ];
        for (const t of tables) {
          const rowsData = Array.isArray(parsed[t.key]) ? parsed[t.key] : [];
          if (!rowsData.length) continue;
          const withUser = rowsData.map((r) => ({ ...r, user_id: r.user_id || state.user.id }));
          const { error } = await supabase.from(t.table).upsert(withUser, { onConflict: 'id' });
          if (error) return alert(`Gagal memulihkan ${t.table}: ${error.message}`);
        }
        if (parsed.activeProjectId) setActiveProject(parsed.activeProjectId);
        await loadAllData();
        alert('Data backup berhasil dipulihkan.');
      } catch (err) {
        alert('Berkas backup tidak valid: ' + err.message);
      }
    });
  }

  $('projectSelect')?.addEventListener('change', (e) => {
    setActiveProject(e.target.value);
    render();
  });

  $('projectForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return;
    const payload = {
      user_id: state.user.id,
      name: $('pName').value.trim(),
      client: $('pClient').value.trim(),
      location: $('pLocation').value.trim(),
      contractor: $('pContractor').value.trim(),
      budget: Number($('pBudget').value || 0),
      start_date: $('pStart').value || null,
      end_date: $('pEnd').value || null,
      status: $('pStatus').value,
      notes: $('pNotes').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_projects').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan proyek: ' + error.message);
    state.projects.push(data);
    setActiveProject(data.id);
    e.target.reset();
    initDefaultDates();
    render();
    showTab('dashboard');
  });

  $('materialForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const payload = {
      project_id: state.activeProjectId,
      user_id: state.user.id,
      date: $('matDate').value,
      type: $('matType').value,
      name: $('matName').value.trim(),
      qty: Number($('matQty').value || 0),
      unit: $('matUnit').value,
      price: Number($('matPrice').value || 0),
      condition_status: $('matCondition').value.trim(),
      note: $('matNote').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_materials').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan material: ' + error.message);
    state.materials.unshift(data);
    const keepType = $('matType').value;
    e.target.reset();
    $('matDate').value = today();
    $('matType').value = keepType;
    render();
  });

  $('attendanceForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const status = $('attStatus').value;
    const payload = {
      project_id: state.activeProjectId,
      worker_id: $('attWorkerSelect').value || null,
      user_id: state.user.id,
      date: $('attDate').value,
      worker_name: $('attName').value.trim(),
      status,
      day_factor: dayFactorByStatus(status),
      daily_rate: Number($('attRate').value || 0),
      note: $('attNote').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_attendance').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan daftar hadir: ' + error.message);
    state.attendance.unshift(data);
    e.target.reset();
    $('attDate').value = today();
    render();
  });

  $('docForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const btn = $('docSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    const payload = {
      project_id: state.activeProjectId,
      user_id: state.user.id,
      date: $('docDate').value,
      title: $('docTitle').value.trim(),
      location_note: $('docLocation').value.trim(),
      photo_url: $('docUrl').value.trim(),
      photo_data: state.pendingDocPhoto || '',
      description: $('docDesc').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_documentation').insert(payload).select().single();
    if (btn) { btn.disabled = false; btn.textContent = '＋ Simpan dokumentasi'; }
    if (error) return alert('Gagal menyimpan dokumentasi: ' + error.message);
    state.documentation.unshift(data);
    state.pendingDocPhoto = '';
    $('docPreview')?.classList.add('hidden');
    e.target.reset();
    $('docDate').value = today();
    render();
  });

  $('expenseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const payload = {
      project_id: state.activeProjectId,
      user_id: state.user.id,
      date: $('eDate').value,
      category: $('eCategory').value,
      description: $('eDesc').value.trim(),
      amount: Number($('eAmount').value || 0),
      note: $('eNote') ? $('eNote').value.trim() : '',
    };
    const { data, error } = await supabase.from('wakos_expenses').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan pengeluaran: ' + error.message);
    state.expenses.unshift(data);
    e.target.reset();
    $('eDate').value = today();
    render();
  });

  $('workerForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const payload = {
      project_id: state.activeProjectId,
      user_id: state.user.id,
      name: $('wName').value.trim(),
      role: $('wRole').value.trim(),
      rate: Number($('wRate').value || 0),
      phone: $('wPhone').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_workers').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan anggota kerja: ' + error.message);
    state.workers.push(data);
    e.target.reset();
    render();
  });

  $('progressForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user || !ensureProject()) return;
    const payload = {
      project_id: state.activeProjectId,
      user_id: state.user.id,
      date: $('prDate').value,
      percent: Number($('prPercent').value || 0),
      work: $('prWork').value.trim(),
      issue: $('prIssue').value.trim(),
    };
    const { data, error } = await supabase.from('wakos_progress').insert(payload).select().single();
    if (error) return alert('Gagal menyimpan progres: ' + error.message);
    state.progress.unshift(data);
    e.target.reset();
    $('prDate').value = today();
    render();
  });

  document.addEventListener('click', async (e) => {
    const reportBtn = e.target.closest('#reports button');
    if (reportBtn && !reportBtn.id.startsWith('wakos') && reportBtn.id !== 'repResetFilterBtn') {
      const txt = (reportBtn.textContent || '').toLowerCase();
      if (txt.includes('excel') || txt.includes('xls')) return exportReportExcel();
      if (txt.includes('simpan') || txt.includes('html')) return saveReportHtml();
      if (txt.includes('cetak') || txt.includes('pdf') || txt.includes('print')) return triggerPrintReport();
    }

    const editBtn = e.target.closest('[data-edit-table]');
    if (editBtn) {
      const table = editBtn.dataset.editTable;
      const id = editBtn.dataset.editId;
      if (!table || !id || table === 'wakos_attendance') return;
      const map = {
        wakos_projects: 'projects',
        wakos_materials: 'materials',
        wakos_expenses: 'expenses',
        wakos_workers: 'workers',
        wakos_documentation: 'documentation',
        wakos_progress: 'progress',
      };
      const stateKey = map[table];
      const current = state[stateKey]?.find((item) => item.id === id);
      if (!current) return;

      let patch = null;
      if (table === 'wakos_projects') {
        const name = prompt('Nama proyek:', current.name ?? ''); if (name === null) return;
        const client = prompt('Pemilik / klien:', current.client ?? ''); if (client === null) return;
        const location = prompt('Lokasi:', current.location ?? ''); if (location === null) return;
        const contractor = prompt('Pelaksana:', current.contractor ?? ''); if (contractor === null) return;
        const budgetRaw = prompt('Anggaran (Rp):', String(current.budget ?? 0)); if (budgetRaw === null) return;
        const status = prompt('Status proyek:', current.status ?? 'Berjalan'); if (status === null) return;
        const notes = prompt('Catatan:', current.notes ?? ''); if (notes === null) return;
        patch = { name: name.trim(), client: client.trim(), location: location.trim(), contractor: contractor.trim(), budget: Number(budgetRaw || 0), status: status.trim(), notes: notes.trim() };
      } else if (table === 'wakos_materials') {
        const name = prompt('Nama material:', current.name ?? ''); if (name === null) return;
        const qtyRaw = prompt('Jumlah:', String(current.qty ?? 0)); if (qtyRaw === null) return;
        const unit = prompt('Satuan:', current.unit ?? ''); if (unit === null) return;
        const priceRaw = prompt('Harga / taksiran satuan (Rp):', String(current.price ?? 0)); if (priceRaw === null) return;
        const condition_status = prompt('Kondisi / keterangan:', current.condition_status ?? ''); if (condition_status === null) return;
        const note = prompt('Catatan / pemasok:', current.note ?? ''); if (note === null) return;
        patch = { name: name.trim(), qty: Number(qtyRaw || 0), unit: unit.trim(), price: Number(priceRaw || 0), condition_status: condition_status.trim(), note: note.trim() };
      } else if (table === 'wakos_expenses') {
        const category = prompt('Kategori pengeluaran:', current.category ?? ''); if (category === null) return;
        const description = prompt('Uraian:', current.description ?? ''); if (description === null) return;
        const amountRaw = prompt('Jumlah (Rp):', String(current.amount ?? 0)); if (amountRaw === null) return;
        const note = prompt('Catatan:', current.note ?? ''); if (note === null) return;
        patch = { category: category.trim(), description: description.trim(), amount: Number(amountRaw || 0), note: note.trim() };
      } else if (table === 'wakos_workers') {
        const name = prompt('Nama anggota kerja:', current.name ?? ''); if (name === null) return;
        const role = prompt('Peran / keahlian:', current.role ?? ''); if (role === null) return;
        const rateRaw = prompt('Upah per hari (Rp):', String(current.rate ?? 0)); if (rateRaw === null) return;
        const phone = prompt('Kontak:', current.phone ?? ''); if (phone === null) return;
        patch = { name: name.trim(), role: role.trim(), rate: Number(rateRaw || 0), phone: phone.trim() };
      } else if (table === 'wakos_documentation') {
        const title = prompt('Judul dokumentasi:', current.title ?? ''); if (title === null) return;
        const location_note = prompt('Lokasi / catatan tempat:', current.location_note ?? ''); if (location_note === null) return;
        const description = prompt('Deskripsi:', current.description ?? ''); if (description === null) return;
        patch = { title: title.trim(), location_note: location_note.trim(), description: description.trim() };
      } else if (table === 'wakos_progress') {
        const percentRaw = prompt('Persentase progres (%):', String(current.percent ?? 0)); if (percentRaw === null) return;
        const work = prompt('Uraian pekerjaan:', current.work ?? ''); if (work === null) return;
        const issue = prompt('Catatan / kendala:', current.issue ?? ''); if (issue === null) return;
        patch = { percent: Number(percentRaw || 0), work: work.trim(), issue: issue.trim() };
      }

      if (!patch) return;
      const { data, error } = await supabase.from(table).update(patch).eq('id', id).select().single();
      if (error) return alert('Gagal memperbarui data: ' + error.message);
      state[stateKey] = state[stateKey].map((item) => (item.id === id ? data : item));
      render();
      return;
    }

    const delBtn = e.target.closest('[data-del-table]');
    if (delBtn) {
      const table = delBtn.dataset.delTable;
      const id = delBtn.dataset.delId;
      if (!table || !id) return;
      if (!confirm('Yakin ingin menghapus data ini?')) return;
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) return alert('Gagal menghapus data: ' + error.message);
      const map = {
        wakos_projects: 'projects',
        wakos_materials: 'materials',
        wakos_expenses: 'expenses',
        wakos_workers: 'workers',
        wakos_attendance: 'attendance',
        wakos_documentation: 'documentation',
        wakos_progress: 'progress',
      };
      const stateKey = map[table];
      if (stateKey) {
        state[stateKey] = state[stateKey].filter((item) => item.id !== id);
        if (table === 'wakos_projects' && state.activeProjectId === id) setActiveProject(state.projects[0]?.id || null);
      }
      render();
    }
  });

  $('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('');
    const email = ($('loginEmail')?.value || '').trim();
    const password = $('loginPassword')?.value || '';
    const btn = $('loginSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Memproses...'; }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (btn) { btn.disabled = false; btn.textContent = 'Masuk'; }
    if (error) return setAuthError('Gagal masuk: ' + error.message);
    if (data?.user) {
      applyAuthUI(data.user);
      await loadAllData();
    }
  });

  $('logoutBtn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    state.user = null;
    state.projects = state.materials = state.expenses = state.workers = state.attendance = state.documentation = state.progress = [];
    applyAuthUI(null);
  });
}

function setAuthError(msg) {
  const box = $('authError');
  if (!box) return;
  box.textContent = msg || '';
  box.classList.toggle('hidden', !msg);
}

function applyAuthUI(user) {
  state.user = user || null;
  const isLoggedIn = Boolean(state.user);
  $('authScreen')?.classList.toggle('hidden', isLoggedIn);
  $('appScreen')?.classList.toggle('hidden', !isLoggedIn);
  if ($('userEmailBadge')) {
    $('userEmailBadge').textContent = isLoggedIn ? state.user.email || '' : '';
    $('userEmailBadge').classList.toggle('hidden', !isLoggedIn);
  }
  ['exportBtn', 'importBtn', 'logoutBtn'].forEach((id) => $(id)?.classList.toggle('hidden', !isLoggedIn));
}

async function initAuth() {
  initDefaultDates();
  enhanceDashboardDOM();
  bindEventsOnce();
  setAuthError('');

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    setAuthError('Gagal memeriksa sesi: ' + error.message);
    applyAuthUI(null);
    return;
  }

  const user = data?.session?.user || null;
  applyAuthUI(user);
  if (user) await loadAllData();

  supabase.auth.onAuthStateChange(async (_event, session) => {
    const nextUser = session?.user || null;
    const prevId = state.user?.id || null;
    applyAuthUI(nextUser);
    if (nextUser && nextUser.id !== prevId) await loadAllData();
  });
}

initAuth();
