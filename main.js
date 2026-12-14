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
};

const $ = (id) => document.getElementById(id);
const today = () => new Date().toISOString().slice(0, 10);
['matDate', 'attDate', 'docDate', 'eDate', 'prDate'].forEach((id) => {
  if ($(id)) $(id).value = today();
});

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

function activeProject() {
  return state.projects.find((p) => p.id === state.activeProjectId) || null;
}

function setActiveProject(id) {
  state.activeProjectId = id || null;
  if (state.activeProjectId) {
    localStorage.setItem(ACTIVE_KEY, state.activeProjectId);
  } else {
    localStorage.removeItem(ACTIVE_KEY);
  }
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
  $(tab).classList.remove('hidden');
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  if (tab === 'reports') renderReport();
}

document.querySelectorAll('.tabs button').forEach((b) => {
  b.addEventListener('click', () => showTab(b.dataset.tab));
});
$('goReportsBtn').addEventListener('click', () => showTab('reports'));
$('newProjectBtn').addEventListener('click', () => {
  showTab('projects');
  $('pName').focus();
});
$('printBtn').addEventListener('click', () => window.print());

function dayFactorByStatus(status) {
  if (status === 'Hadir') return 1;
  if (status === 'Setengah Hari') return 0.5;
  return 0;
}

$('attWorkerSelect').addEventListener('change', (e) => {
  const w = state.workers.find((x) => x.id === e.target.value);
  if (w) {
    $('attName').value = w.name;
    $('attRate').value = Number(w.rate || 0);
  }
});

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

$('docFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) {
    state.pendingDocPhoto = '';
    $('docPreview').classList.add('hidden');
    return;
  }
  try {
    const compressed = await compressImageFile(file);
    state.pendingDocPhoto = compressed;
    $('docPreview').src = compressed;
    $('docPreview').classList.remove('hidden');
  } catch (err) {
    alert(err.message);
  }
});

function rows(arr, cols, empty, tableType) {
  if (!arr.length) return `<div class="empty">${empty}</div>`;
  return `
    <table>
      <thead>
        <tr>
          ${cols
            .map((c) => `<th class="${c.right ? 'num' : ''}">${c.label}</th>`)
            .join('')}
          <th class="no-print">Aksi</th>
        </tr>
      </thead>
      <tbody>
        ${arr
          .map(
            (x) => `
          <tr>
            ${cols
              .map(
                (c) => `<td class="${c.right ? 'num' : ''}">${c.render(x)}</td>`
              )
              .join('')}
            <td class="no-print">
              <button class="danger small" data-del-table="${tableType}" data-del-id="${esc(
              x.id
            )}">Hapus</button>
            </td>
          </tr>
        `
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
      map.set(key, {
        name: nameClean,
        unit: unitClean,
        masuk: 0,
        pembongkaran: 0,
        keluar: 0,
        nilai: 0,
      });
    }
    const item = map.get(key);
    const qty = Number(m.qty || 0);
    const val = qty * Number(m.price || 0);
    item.nilai += val;

    if (m.type === 'Masuk') item.masuk += qty;
    else if (m.type === 'Pembongkaran') item.pembongkaran += qty;
    else if (m.type === 'Keluar') item.keluar += qty;
  }
  return Array.from(map.values()).map((it) => ({
    ...it,
    totalKeseluruhan: it.masuk + it.pembongkaran - it.keluar,
  }));
}

function render() {
  const sel = $('projectSelect');
  sel.innerHTML = state.projects.length
    ? state.projects
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join('')
    : '<option value="">Belum ada proyek</option>';

  if (
    state.activeProjectId &&
    state.projects.some((p) => p.id === state.activeProjectId)
  ) {
    sel.value = state.activeProjectId;
  } else if (state.projects.length) {
    setActiveProject(state.projects[0].id);
    sel.value = state.activeProjectId;
  } else {
    setActiveProject(null);
  }

  const p = activeProject();
  const pid = p?.id || null;

  const mats = state.materials.filter((x) => x.project_id === pid);
  const exps = state.expenses.filter((x) => x.project_id === pid);
  const workers = state.workers.filter((x) => x.project_id === pid);
  const atts = state.attendance.filter((x) => x.project_id === pid);
  const docs = state.documentation.filter((x) => x.project_id === pid);
  const prs = state.progress.filter((x) => x.project_id === pid);

  $('attWorkerSelect').innerHTML =
    '<option value="">-- Pilih pekerja terdaftar (opsional) --</option>' +
    workers
      .map(
        (w) =>
          `<option value="${esc(w.id)}">${esc(w.name)}${
            w.role ? ` (${esc(w.role)})` : ''
          }</option>`
      )
      .join('');

  const spent = exps.reduce((s, x) => s + Number(x.amount || 0), 0);
  const budget = Number(p?.budget || 0);
  const latest = prs.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const balance = budget - spent;

  $('mBudget').textContent = rupiah(budget);
  $('mExpense').textContent = rupiah(spent);
  $('mBalance').textContent = rupiah(balance);
  $('mBalance').className = balance < 0 ? 'negative' : '';
  $('mProgress').textContent = (latest ? Number(latest.percent) : 0) + '%';

  const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  $('budgetPercent').textContent = pct + '%';
  $('budgetBar').style.width =
    Math.min(100, budget > 0 ? (spent / budget) * 100 : 0) + '%';

  $('projectStatus').textContent = p?.status || 'Belum ada proyek';
  $('projectSummary').innerHTML = p
    ? `<b>${esc(p.name)}</b>
       <p class="smalltxt">
         Pemilik: ${esc(p.client || '-')}<br>
         Lokasi: ${esc(p.location || '-')}<br>
         Pelaksana: ${esc(p.contractor || '-')}<br>
         Periode: ${esc(p.start_date || '-')} s.d. ${esc(p.end_date || '-')}
       </p>
       ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}`
    : 'Belum ada proyek. Tambahkan data melalui menu Data proyek.';

  const matIn = mats.filter((x) => x.type === 'Masuk');
  const matDem = mats.filter((x) => x.type === 'Pembongkaran');
  const matOut = mats.filter((x) => x.type === 'Keluar');
  const allMatTotals = summarizeMaterialsAll(mats);
  const totalHariKerja = atts.reduce(
    (s, x) => s + Number(x.day_factor || 0),
    0
  );
  const totalEstimasiUpah = atts.reduce(
    (s, x) => s + Number(x.day_factor || 0) * Number(x.daily_rate || 0),
    0
  );

  $('materialSummary').innerHTML = `
    <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)">
      <span>Catatan material masuk</span><b>${matIn.length}</b>
    </div>
    <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)">
      <span>Catatan material pembongkaran</span><b>${matDem.length}</b>
    </div>
    <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)">
      <span>Catatan material keluar / terpakai</span><b>${matOut.length}</b>
    </div>
    <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)">
      <span>Total hari hadir anggota kerja</span><b>${numFmt(
        totalHariKerja
      )} hari</b>
    </div>
    <div style="display:flex;justify-content:space-between;padding:7px 0">
      <span>Estimasi akumulasi upah hadir</span><b>${rupiah(
        totalEstimasiUpah
      )}</b>
    </div>
    ${
      allMatTotals.length
        ? `<div style="margin-top:8px">${allMatTotals
            .slice(0, 5)
            .map(
              (st) => `<div class="stock-row">
                <span><b>${esc(st.name)}</b> <span class="smalltxt">(${esc(
                st.unit
              )})</span></span>
                <span class="${
                  st.totalKeseluruhan < 0 ? 'negative' : 'positive'
                }">Total: <b>${numFmt(st.totalKeseluruhan)}</b></span>
              </div>`
            )
            .join('')}</div>`
        : ''
    }
    <p class="smalltxt" style="margin-top:10px">${docs.length} dokumentasi • ${
    workers.length
  } anggota kerja terdaftar</p>
  `;

  $('recentActivity').innerHTML =
    [
      ...exps.map((x) => ({
        date: x.date,
        title: `Pengeluaran: ${x.description}`,
        detail: rupiah(x.amount),
      })),
      ...mats.map((x) => ({
        date: x.date,
        title: `Material (${x.type}): ${x.name}`,
        detail: `${numFmt(x.qty)} ${x.unit}`,
      })),
      ...atts.map((x) => ({
        date: x.date,
        title: `Hadir: ${x.worker_name} (${x.status})`,
        detail: `${numFmt(x.day_factor)} hr`,
      })),
      ...docs.map((x) => ({
        date: x.date,
        title: `Dokumentasi: ${x.title}`,
        detail: x.location_note || 'Foto',
      })),
      ...prs.map((x) => ({
        date: x.date,
        title: 'Progres pekerjaan',
        detail: `${x.percent}%`,
      })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7)
      .map(
        (x) => `
        <div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line)">
          <div><b>${esc(x.title)}</b><div class="smalltxt">${esc(
          x.date
        )}</div></div>
          <b>${esc(x.detail)}</b>
        </div>
      `
      )
      .join('') || '<div class="empty">Belum ada aktivitas yang dicatat.</div>';

  $('matSummaryCount').textContent = allMatTotals.length + ' jenis material';
  $('materialTotalTable').innerHTML = allMatTotals.length
    ? `<table>
        <thead>
          <tr>
            <th>Nama material</th>
            <th>Satuan</th>
            <th class="num">Total masuk</th>
            <th class="num">Pembongkaran</th>
            <th class="num">Keluar/terpakai</th>
            <th class="num">Total keseluruhan</th>
            <th class="num">Taksiran nilai</th>
          </tr>
        </thead>
        <tbody>
          ${allMatTotals
            .map(
              (s) => `
            <tr>
              <td><b>${esc(s.name)}</b></td>
              <td>${esc(s.unit)}</td>
              <td class="num">${numFmt(s.masuk)}</td>
              <td class="num">${numFmt(s.pembongkaran)}</td>
              <td class="num">${numFmt(s.keluar)}</td>
              <td class="num"><b class="${
                s.totalKeseluruhan < 0 ? 'negative' : 'positive'
              }">${numFmt(s.totalKeseluruhan)}</b></td>
              <td class="num">${rupiah(s.nilai)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>`
    : '<div class="empty">Belum ada data material untuk dihitung totalnya.</div>';

  $('matInCount').textContent = matIn.length + ' catatan';
  $('materialInTable').innerHTML = rows(
    matIn.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      {
        label: 'Material',
        render: (x) =>
          `<b>${esc(x.name)}</b>${
            x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''
          }${
            x.condition_status
              ? `<div class="smalltxt">Kondisi: ${esc(
                  x.condition_status
                )}</div>`
              : ''
          }`,
      },
      {
        label: 'Jumlah',
        right: true,
        render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>`,
      },
      {
        label: 'Nilai',
        right: true,
        render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)),
      },
    ],
    'Belum ada catatan material masuk.',
    'wakos_materials'
  );

  $('matDemolishCount').textContent = matDem.length + ' catatan';
  $('materialDemolishTable').innerHTML = rows(
    matDem.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      {
        label: 'Material bongkaran',
        render: (x) =>
          `<b>${esc(x.name)}</b>${
            x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''
          }`,
      },
      {
        label: 'Kondisi / berita acara',
        render: (x) =>
          `<span class="pill pill-warn">${esc(
            x.condition_status || 'Tercatat'
          )}</span>`,
      },
      {
        label: 'Jumlah',
        right: true,
        render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>`,
      },
      {
        label: 'Taksiran',
        right: true,
        render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)),
      },
    ],
    'Belum ada catatan material pembongkaran.',
    'wakos_materials'
  );

  $('matOutCount').textContent = matOut.length + ' catatan';
  $('materialOutTable').innerHTML = rows(
    matOut.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      {
        label: 'Material terpakai',
        render: (x) =>
          `<b>${esc(x.name)}</b>${
            x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''
          }${
            x.condition_status
              ? `<div class="smalltxt">Ket: ${esc(x.condition_status)}</div>`
              : ''
          }`,
      },
      {
        label: 'Jumlah',
        right: true,
        render: (x) => `<b>${numFmt(x.qty)} ${esc(x.unit)}</b>`,
      },
      {
        label: 'Nilai',
        right: true,
        render: (x) => rupiah(Number(x.qty || 0) * Number(x.price || 0)),
      },
    ],
    'Belum ada catatan material keluar/terpakai.',
    'wakos_materials'
  );

  $('attSummaryText').textContent = `${atts.length} entri • ${numFmt(
    totalHariKerja
  )} hari • Estimasi ${rupiah(totalEstimasiUpah)}`;
  $('attendanceTable').innerHTML = rows(
    atts.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      {
        label: 'Anggota kerja',
        render: (x) =>
          `<b>${esc(x.worker_name)}</b>${
            x.note ? `<div class="smalltxt">${esc(x.note)}</div>` : ''
          }`,
      },
      {
        label: 'Status',
        render: (x) => {
          const cls =
            x.status === 'Hadir'
              ? 'pill-ok'
              : x.status === 'Setengah Hari'
              ? 'pill-warn'
              : '';
          return `<span class="pill ${cls}">${esc(x.status)}</span>`;
        },
      },
      { label: 'Hari', right: true, render: (x) => numFmt(x.day_factor) },
      {
        label: 'Estimasi upah',
        right: true,
        render: (x) =>
          `<b>${rupiah(
            Number(x.day_factor || 0) * Number(x.daily_rate || 0)
          )}</b>`,
      },
    ],
    'Belum ada catatan daftar hadir.',
    'wakos_attendance'
  );

  $('docCount').textContent = docs.length + ' dokumentasi';
  $('docList').innerHTML = docs.length
    ? docs
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((d) => {
          const imgSrc = d.photo_data || d.photo_url || '';
          return `
            <div class="doc-card">
              ${
                imgSrc
                  ? `<img src="${esc(imgSrc)}" class="doc-img" alt="${esc(
                      d.title
                    )}" />`
                  : ''
              }
              <div>
                <div class="smalltxt">${esc(d.date)}${
            d.location_note ? ` • ${esc(d.location_note)}` : ''
          }</div>
                <b>${esc(d.title)}</b>
                ${
                  d.description
                    ? `<div class="smalltxt" style="margin-top:4px">${esc(
                        d.description
                      )}</div>`
                    : ''
                }
                ${
                  d.photo_url
                    ? `<div style="margin-top:6px"><a href="${esc(
                        d.photo_url
                      )}" target="_blank" rel="noopener noreferrer" class="smalltxt">Buka tautan foto ↗</a></div>`
                    : ''
                }
              </div>
              <div class="no-print" style="margin-top:auto">
                <button class="danger small" data-del-table="wakos_documentation" data-del-id="${esc(
                  d.id
                )}">Hapus</button>
              </div>
            </div>
          `;
        })
        .join('')
    : '<div class="empty full">Belum ada dokumentasi proyek.</div>';

  $('expenseTotal').textContent = rupiah(spent);
  $('expenseTable').innerHTML = rows(
    exps.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      { label: 'Kategori', render: (x) => esc(x.category) },
      {
        label: 'Uraian',
        render: (x) =>
          `<b>${esc(x.description)}</b><div class="smalltxt">${esc(
            x.note
          )}</div>`,
      },
      {
        label: 'Jumlah',
        right: true,
        render: (x) => `<b>${rupiah(x.amount)}</b>`,
      },
    ],
    'Belum ada pengeluaran.',
    'wakos_expenses'
  );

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

  $('progressTable').innerHTML = rows(
    prs.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [
      { label: 'Tanggal', render: (x) => esc(x.date) },
      { label: 'Progres', right: true, render: (x) => `<b>${x.percent}%</b>` },
      {
        label: 'Pekerjaan',
        render: (x) =>
          `${esc(x.work)}${
            x.issue
              ? `<div class="smalltxt">Catatan: ${esc(x.issue)}</div>`
              : ''
          }`,
      },
    ],
    'Belum ada laporan progres.',
    'wakos_progress'
  );

  if (!$('reports').classList.contains('hidden')) renderReport();
}

function renderReport() {
  const p = activeProject();
  if (!p) {
    $('reportContent').innerHTML = '<div class="empty">Belum ada proyek.</div>';
    return;
  }
  const ex = state.expenses.filter((x) => x.project_id === p.id);
  const ma = state.materials.filter((x) => x.project_id === p.id);
  const at = state.attendance.filter((x) => x.project_id === p.id);
  const dc = state.documentation.filter((x) => x.project_id === p.id);
  const pr = state.progress.filter((x) => x.project_id === p.id);
  const wk = state.workers.filter((x) => x.project_id === p.id);

  const totalSpent = ex.reduce((s, x) => s + Number(x.amount || 0), 0);
  const latest = pr.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const allTotals = summarizeMaterialsAll(ma);
  const matIn = ma.filter((x) => x.type === 'Masuk');
  const matDem = ma.filter((x) => x.type === 'Pembongkaran');
  const totalDays = at.reduce((s, x) => s + Number(x.day_factor || 0), 0);
  const totalEstWage = at.reduce(
    (s, x) => s + Number(x.day_factor || 0) * Number(x.daily_rate || 0),
    0
  );

  $('reportContent').innerHTML = `
    <h2>${esc(p.name)}</h2>
    <p>Klien: ${esc(p.client || '-')} • Lokasi: ${esc(
    p.location || '-'
  )} • Pelaksana: ${esc(p.contractor || '-')}</p>
    <p>Periode: ${esc(p.start_date || '-')} s.d. ${esc(
    p.end_date || '-'
  )} • Status: ${esc(p.status)}</p>
    <hr>
    <div class="cards">
      <div class="card"><div class="label">Anggaran</div><strong>${rupiah(
        p.budget
      )}</strong></div>
      <div class="card"><div class="label">Pengeluaran</div><strong>${rupiah(
        totalSpent
      )}</strong></div>
      <div class="card"><div class="label">Sisa anggaran</div><strong>${rupiah(
        Number(p.budget || 0) - totalSpent
      )}</strong></div>
      <div class="card"><div class="label">Progres terakhir</div><strong>${
        latest ? latest.percent : 0
      }%</strong></div>
    </div>

    <h3>Total keseluruhan tiap material</h3>
    ${
      allTotals.length
        ? `<table><thead><tr><th>Material</th><th>Satuan</th><th class="num">Masuk</th><th class="num">Pembongkaran</th><th class="num">Keluar</th><th class="num">Total</th></tr></thead><tbody>${allTotals
            .map(
              (s) =>
                `<tr><td>${esc(s.name)}</td><td>${esc(
                  s.unit
                )}</td><td class="num">${numFmt(
                  s.masuk
                )}</td><td class="num">${numFmt(
                  s.pembongkaran
                )}</td><td class="num">${numFmt(
                  s.keluar
                )}</td><td class="num"><b>${numFmt(
                  s.totalKeseluruhan
                )}</b></td></tr>`
            )
            .join('')}</tbody></table>`
        : 'Belum ada data material.'
    }

    <h3>Daftar material masuk (${matIn.length})</h3>
    ${
      matIn.length
        ? `<table><thead><tr><th>Tanggal</th><th>Material</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${matIn
            .map(
              (x) =>
                `<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${esc(
                  x.note || '-'
                )}</td><td class="num">${numFmt(x.qty)} ${esc(
                  x.unit
                )}</td></tr>`
            )
            .join('')}</tbody></table>`
        : 'Belum ada material masuk.'
    }

    <h3>Daftar material pembongkaran (${matDem.length})</h3>
    ${
      matDem.length
        ? `<table><thead><tr><th>Tanggal</th><th>Material</th><th>Kondisi</th><th>Keterangan</th><th class="num">Jumlah</th></tr></thead><tbody>${matDem
            .map(
              (x) =>
                `<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${esc(
                  x.condition_status || '-'
                )}</td><td>${esc(x.note || '-')}</td><td class="num">${numFmt(
                  x.qty
                )} ${esc(x.unit)}</td></tr>`
            )
            .join('')}</tbody></table>`
        : 'Belum ada material pembongkaran.'
    }

    <h3>Daftar hadir anggota kerja (${at.length} catatan • ${numFmt(
    totalDays
  )} hari • Estimasi upah ${rupiah(totalEstWage)})</h3>
    ${
      at.length
        ? `<table><thead><tr><th>Tanggal</th><th>Nama</th><th>Status</th><th class="num">Hari</th><th class="num">Estimasi upah</th></tr></thead><tbody>${at
            .map(
              (x) =>
                `<tr><td>${esc(x.date)}</td><td>${esc(
                  x.worker_name
                )}</td><td>${esc(x.status)}</td><td class="num">${numFmt(
                  x.day_factor
                )}</td><td class="num">${rupiah(
                  Number(x.day_factor || 0) * Number(x.daily_rate || 0)
                )}</td></tr>`
            )
            .join('')}</tbody></table>`
        : 'Belum ada catatan kehadiran.'
    }

    <h3>Rekap pengeluaran (${rupiah(totalSpent)})</h3>
    ${
      ex.length
        ? `<table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Uraian</th><th class="num">Jumlah</th></tr></thead><tbody>${ex
            .map(
              (x) =>
                `<tr><td>${esc(x.date)}</td><td>${esc(
                  x.category
                )}</td><td>${esc(x.description)}</td><td class="num">${rupiah(
                  x.amount
                )}</td></tr>`
            )
            .join('')}</tbody></table>`
        : 'Tidak ada pengeluaran.'
    }

    <h3>Dokumentasi (${dc.length})</h3>
    ${
      dc.length
        ? `<div class="doc-grid">${dc
            .map((d) => {
              const src = d.photo_data || d.photo_url || '';
              return `<div class="doc-card">
                ${
                  src
                    ? `<img src="${esc(src)}" class="doc-img" alt="${esc(
                        d.title
                      )}" />`
                    : ''
                }
                <b>${esc(d.title)}</b>
                <div class="smalltxt">${esc(d.date)}${
                d.location_note ? ` • ${esc(d.location_note)}` : ''
              }</div>
                ${
                  d.description
                    ? `<div class="smalltxt">${esc(d.description)}</div>`
                    : ''
                }
              </div>`;
            })
            .join('')}</div>`
        : 'Belum ada dokumentasi.'
    }

    <h3>Anggota kerja terdaftar (${wk.length} orang)</h3>
    ${
      wk
        .map(
          (x) =>
            `${esc(x.name)} — ${esc(x.role || '-')} (${rupiah(x.rate)}/hari)`
        )
        .join('<br>') || 'Belum ada data.'
    }

    <h3>Riwayat progres</h3>
    ${
      pr
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(
          (x) =>
            `<p><b>${esc(x.date)} — ${x.percent}%</b><br>${esc(x.work)}${
              x.issue ? '<br>Catatan: ' + esc(x.issue) : ''
            }</p>`
        )
        .join('') || 'Belum ada progres.'
    }

    <p class="smalltxt">Dicetak dari WAKOS BUILDING ADMIN. Pastikan seluruh laporan dan dokumentasi diperiksa serta disahkan.</p>
  `;
}

async function loadAllData() {
  const [pRes, mRes, eRes, wRes, aRes, dRes, prRes] = await Promise.all([
    supabase
      .from('wakos_projects')
      .select('*')
      .order('created_at', { ascending: true }),
    supabase
      .from('wakos_materials')
      .select('*')
      .order('date', { ascending: false }),
    supabase
      .from('wakos_expenses')
      .select('*')
      .order('date', { ascending: false }),
    supabase
      .from('wakos_workers')
      .select('*')
      .order('created_at', { ascending: true }),
    supabase
      .from('wakos_attendance')
      .select('*')
      .order('date', { ascending: false }),
    supabase
      .from('wakos_documentation')
      .select('*')
      .order('date', { ascending: false }),
    supabase
      .from('wakos_progress')
      .select('*')
      .order('date', { ascending: false }),
  ]);

  const firstErr =
    pRes.error ||
    mRes.error ||
    eRes.error ||
    wRes.error ||
    aRes.error ||
    dRes.error ||
    prRes.error;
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

$('projectSelect').addEventListener('change', (e) => {
  setActiveProject(e.target.value);
  render();
});

$('projectForm').addEventListener('submit', async (e) => {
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
  const { data, error } = await supabase
    .from('wakos_projects')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menyimpan proyek: ' + error.message);
  state.projects.push(data);
  setActiveProject(data.id);
  e.target.reset();
  render();
  showTab('dashboard');
  alert('Data proyek berhasil disimpan ke Supabase.');
});

$('materialForm').addEventListener('submit', async (e) => {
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
  const { data, error } = await supabase
    .from('wakos_materials')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menyimpan material: ' + error.message);
  state.materials.unshift(data);
  const keepType = $('matType').value;
  e.target.reset();
  $('matDate').value = today();
  $('matType').value = keepType;
  render();
});

$('attendanceForm').addEventListener('submit', async (e) => {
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
  const { data, error } = await supabase
    .from('wakos_attendance')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menyimpan daftar hadir: ' + error.message);
  state.attendance.unshift(data);
  e.target.reset();
  $('attDate').value = today();
  render();
});

$('docForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.user || !ensureProject()) return;
  $('docSubmitBtn').disabled = true;
  $('docSubmitBtn').textContent = 'Menyimpan...';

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

  const { data, error } = await supabase
    .from('wakos_documentation')
    .insert(payload)
    .select()
    .single();
  $('docSubmitBtn').disabled = false;
  $('docSubmitBtn').textContent = '＋ Simpan dokumentasi';

  if (error) return alert('Gagal menyimpan dokumentasi: ' + error.message);
  state.documentation.unshift(data);
  state.pendingDocPhoto = '';
  $('docPreview').src = '';
  $('docPreview').classList.add('hidden');
  e.target.reset();
  $('docDate').value = today();
  render();
});

$('expenseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.user || !ensureProject()) return;
  const payload = {
    project_id: state.activeProjectId,
    user_id: state.user.id,
    date: $('eDate').value,
    category: $('eCategory').value,
    description: $('eDesc').value.trim(),
    amount: Number($('eAmount').value || 0),
    note: $('eNote').value.trim(),
  };
  const { data, error } = await supabase
    .from('wakos_expenses')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menyimpan pengeluaran: ' + error.message);
  state.expenses.unshift(data);
  e.target.reset();
  $('eDate').value = today();
  render();
});

$('workerForm').addEventListener('submit', async (e) => {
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
  const { data, error } = await supabase
    .from('wakos_workers')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menambah anggota kerja: ' + error.message);
  state.workers.push(data);
  e.target.reset();
  render();
});

$('progressForm').addEventListener('submit', async (e) => {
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
  const { data, error } = await supabase
    .from('wakos_progress')
    .insert(payload)
    .select()
    .single();
  if (error) return alert('Gagal menyimpan progres: ' + error.message);
  state.progress.unshift(data);
  e.target.reset();
  $('prDate').value = today();
  render();
});

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-del-id]');
  if (!btn) return;
  const table = btn.dataset.delTable;
  const id = btn.dataset.delId;
  if (!confirm('Hapus catatan ini dari Supabase?')) return;

  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) return alert('Gagal menghapus data: ' + error.message);

  if (table === 'wakos_materials')
    state.materials = state.materials.filter((x) => x.id !== id);
  if (table === 'wakos_attendance')
    state.attendance = state.attendance.filter((x) => x.id !== id);
  if (table === 'wakos_documentation')
    state.documentation = state.documentation.filter((x) => x.id !== id);
  if (table === 'wakos_expenses')
    state.expenses = state.expenses.filter((x) => x.id !== id);
  if (table === 'wakos_workers')
    state.workers = state.workers.filter((x) => x.id !== id);
  if (table === 'wakos_progress')
    state.progress = state.progress.filter((x) => x.id !== id);
  render();
});

$('exportBtn').addEventListener('click', () => {
  const backupPayload = {
    app: 'wakos-building-admin',
    exported_at: new Date().toISOString(),
    projects: state.projects,
    materials: state.materials,
    attendance: state.attendance,
    documentation: state.documentation,
    expenses: state.expenses,
    workers: state.workers,
    progress: state.progress,
  };
  const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
    type: 'application/json',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `wakos-building-admin-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('importBtn').addEventListener('click', () => $('importFile').click());

$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !state.user) return;

  try {
    const raw = JSON.parse(await file.text());
    const pList = Array.isArray(raw.projects) ? raw.projects : [];
    const mList = Array.isArray(raw.materials) ? raw.materials : [];
    const aList = Array.isArray(raw.attendance) ? raw.attendance : [];
    const dList = Array.isArray(raw.documentation) ? raw.documentation : [];
    const eList = Array.isArray(raw.expenses) ? raw.expenses : [];
    const wList = Array.isArray(raw.workers) ? raw.workers : [];
    const prList = Array.isArray(raw.progress) ? raw.progress : [];

    if (!confirm('Pulihkan data dari file backup ke akun Supabase Anda?'))
      return;

    const projectIdMap = new Map();
    for (const p of pList) {
      const { data, error } = await supabase
        .from('wakos_projects')
        .insert({
          user_id: state.user.id,
          name: p.name || 'Proyek Dipulihkan',
          client: p.client || '',
          location: p.location || '',
          contractor: p.contractor || '',
          budget: Number(p.budget || 0),
          start_date: p.start_date || p.start || null,
          end_date: p.end_date || p.end || null,
          status: p.status || 'Berjalan',
          notes: p.notes || '',
        })
        .select()
        .single();
      if (error) throw error;
      if (p.id) projectIdMap.set(p.id, data.id);
      if (!projectIdMap.has('__first__'))
        projectIdMap.set('__first__', data.id);
    }

    const fallbackPid = projectIdMap.get('__first__');

    if (mList.length) {
      const rowsMat = mList
        .map((m) => ({
          project_id: projectIdMap.get(m.project_id || m.pid) || fallbackPid,
          user_id: state.user.id,
          date: m.date || today(),
          type: ['Masuk', 'Pembongkaran', 'Keluar'].includes(m.type)
            ? m.type
            : 'Masuk',
          name: m.name || 'Material',
          qty: Number(m.qty || 0),
          unit: m.unit || 'sak',
          price: Number(m.price || 0),
          condition_status: m.condition_status || '',
          note: m.note || '',
        }))
        .filter((r) => r.project_id);
      if (rowsMat.length) {
        const { error } = await supabase
          .from('wakos_materials')
          .insert(rowsMat);
        if (error) throw error;
      }
    }

    if (aList.length) {
      const rowsAtt = aList
        .map((a) => ({
          project_id: projectIdMap.get(a.project_id || a.pid) || fallbackPid,
          user_id: state.user.id,
          date: a.date || today(),
          worker_name: a.worker_name || a.name || 'Anggota Kerja',
          status: ['Hadir', 'Setengah Hari', 'Izin', 'Sakit', 'Alfa'].includes(
            a.status
          )
            ? a.status
            : 'Hadir',
          day_factor: Number(
            a.day_factor ?? dayFactorByStatus(a.status || 'Hadir')
          ),
          daily_rate: Number(a.daily_rate || 0),
          note: a.note || '',
        }))
        .filter((r) => r.project_id);
      if (rowsAtt.length) {
        const { error } = await supabase
          .from('wakos_attendance')
          .insert(rowsAtt);
        if (error) throw error;
      }
    }

    if (dList.length) {
      const rowsDoc = dList
        .map((d) => ({
          project_id: projectIdMap.get(d.project_id || d.pid) || fallbackPid,
          user_id: state.user.id,
          date: d.date || today(),
          title: d.title || 'Dokumentasi',
          location_note: d.location_note || '',
          photo_url: d.photo_url || '',
          photo_data: d.photo_data || '',
          description: d.description || '',
        }))
        .filter((r) => r.project_id);
      if (rowsDoc.length) {
        const { error } = await supabase
          .from('wakos_documentation')
          .insert(rowsDoc);
        if (error) throw error;
      }
    }

    if (eList.length) {
      const rowsExp = eList
        .map((x) => ({
          project_id: projectIdMap.get(x.project_id || x.pid) || fallbackPid,
          user_id: state.user.id,
          date: x.date || today(),
          category: x.category || 'Lain-lain',
          description: x.description || x.desc || 'Pengeluaran',
          amount: Number(x.amount || 0),
          note: x.note || '',
        }))
        .filter((r) => r.project_id);
      if (rowsExp.length) {
        const { error } = await supabase.from('wakos_expenses').insert(rowsExp);
        if (error) throw error;
      }
    }

    if (wList.length) {
      const rowsWk = wList
        .map((w) => ({
          project_id: projectIdMap.get(w.project_id || w.pid) || fallbackPid,
          user_id: state.user.id,
          name: w.name || 'Pekerja',
          role: w.role || '',
          rate: Number(w.rate || 0),
          phone: w.phone || '',
        }))
        .filter((r) => r.project_id);
      if (rowsWk.length) {
        const { error } = await supabase.from('wakos_workers').insert(rowsWk);
        if (error) throw error;
      }
    }

    if (prList.length) {
      const rowsPr = prList
        .map((pr) => ({
          project_id: projectIdMap.get(pr.project_id || pr.pid) || fallbackPid,
          user_id: state.user.id,
          date: pr.date || today(),
          percent: Number(pr.percent || 0),
          work: pr.work || '',
          issue: pr.issue || '',
        }))
        .filter((r) => r.project_id);
      if (rowsPr.length) {
        const { error } = await supabase.from('wakos_progress').insert(rowsPr);
        if (error) throw error;
      }
    }

    await loadAllData();
    alert('Backup berhasil dipulihkan ke Supabase.');
  } catch (err) {
    alert('Gagal memulihkan backup: ' + (err.message || 'File tidak valid'));
  }
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('authError').classList.add('hidden');
  $('loginSubmitBtn').disabled = true;
  $('loginSubmitBtn').textContent = 'Memproses...';

  const { error } = await supabase.auth.signInWithPassword({
    email: $('loginEmail').value.trim(),
    password: $('loginPassword').value,
  });

  $('loginSubmitBtn').disabled = false;
  $('loginSubmitBtn').textContent = 'Masuk';

  if (error) {
    $('authError').textContent = 'Login gagal: ' + error.message;
    $('authError').classList.remove('hidden');
  }
});

$('logoutBtn').addEventListener('click', async () => {
  await supabase.auth.signOut();
});

function syncSessionUI(user) {
  state.user = user || null;
  const loggedIn = Boolean(user);

  $('authScreen').classList.toggle('hidden', loggedIn);
  $('appScreen').classList.toggle('hidden', !loggedIn);

  $('userEmailBadge').classList.toggle('hidden', !loggedIn);
  $('exportBtn').classList.toggle('hidden', !loggedIn);
  $('importBtn').classList.toggle('hidden', !loggedIn);
  $('logoutBtn').classList.toggle('hidden', !loggedIn);

  if (loggedIn) {
    $('userEmailBadge').textContent = user.email || 'Akun aktif';
    loadAllData();
  } else {
    state.projects = [];
    state.materials = [];
    state.attendance = [];
    state.documentation = [];
    state.expenses = [];
    state.workers = [];
    state.progress = [];
    render();
  }
}

const { data: sessionData } = await supabase.auth.getSession();
syncSessionUI(sessionData.session?.user || null);

supabase.auth.onAuthStateChange((_event, session) => {
  syncSessionUI(session?.user || null);
});
