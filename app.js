/**
 * app.js — Goods Receipt Form
 * GitHub Pages → calls Google Apps Script Web App via fetch()
 */

'use strict';

/* ════════════════════════════════════════
   State
════════════════════════════════════════ */
let allEmployees     = [];   // [{id, name}]
let selectedEmployee = null;
let photoBase64      = '';
let camStream        = null;
let hasSig           = false;
let isDrawing        = false;
let lastX = 0, lastY = 0;
let sigCtx;
let itemRowCount     = 0;    // running counter for unique IDs

/* ════════════════════════════════════════
   Init
════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('date').value = todayStr();
  initConnectionCheck();
  initItemList();
  initSearch();
  initPhotoTabs();
  initWebcam();
  initUpload();
  initSignature();
  document.getElementById('removePhoto').addEventListener('click', clearPhoto);
  document.getElementById('btnClearSig').addEventListener('click', clearSig);
  document.getElementById('submitBtn').addEventListener('click', handleSubmit);
});

/* ════════════════════════════════════════
   Connection Check — load employees
════════════════════════════════════════ */
async function initConnectionCheck() {
  const status = document.getElementById('connectionStatus');

  try {
    const res  = await fetch(`${CONFIG.SCRIPT_URL}?action=receivers`);
    const data = await res.json();

    if (data.status === 'ok' && Array.isArray(data.employees)) {
      allEmployees = data.employees;  // [{id, name}]
      setStatus('connected', `เชื่อมต่อแล้ว (${allEmployees.length} คน)`);
    } else {
      throw new Error('bad response');
    }
  } catch (err) {
    console.error('Connection error:', err);
    setStatus('error', 'เชื่อมต่อไม่ได้ — ตรวจสอบ config.js');
    showToast('⚠️ ไม่สามารถโหลดข้อมูลพนักงานได้', 'error');
  }

  function setStatus(state, label) {
    status.className = `conn-status ${state}`;
    status.querySelector('.conn-label').textContent = label;
  }
}

/* ════════════════════════════════════════
   Employee Search
════════════════════════════════════════ */

// Avatar color palette (gradient pairs)
const AVATAR_COLORS = [
  ['#4f8ef7','#2c5fc2'], ['#f0a040','#c07020'],
  ['#34c98c','#1a8f60'], ['#f05060','#b02030'],
  ['#a060f0','#7030c0'], ['#20c0d0','#107090'],
];

function getAvatarGrad(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h * 31) + str.charCodeAt(i)) >>> 0;
  const [c1, c2] = AVATAR_COLORS[h % AVATAR_COLORS.length];
  return `background:linear-gradient(135deg,${c1},${c2})`;
}

function getInitials(name, id) {
  if (!name) return (id || '??').slice(0, 2).toUpperCase();
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase();
}

let currentHits = [];

function initSearch() {
  const input    = document.getElementById('receiverSearch');
  const dropdown = document.getElementById('searchDropdown');

  input.addEventListener('input', function () {
    const q = this.value.trim().toLowerCase();
    if (!q) { dropdown.classList.remove('open'); currentHits = []; return; }

    currentHits = allEmployees.filter(e =>
      e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)
    );

    if (!currentHits.length) {
      dropdown.innerHTML = `
        <div class="emp-empty">
          <div class="emp-empty-icon">🔍</div>
          <div>ไม่พบ "<strong>${escHtml(this.value)}</strong>"</div>
        </div>`;
    } else {
      const hl = str => {
        const idx = str.toLowerCase().indexOf(q);
        if (idx === -1) return escHtml(str);
        return escHtml(str.slice(0, idx))
          + `<mark>${escHtml(str.slice(idx, idx + q.length))}</mark>`
          + escHtml(str.slice(idx + q.length));
      };

      dropdown.innerHTML = currentHits.map((e, i) => `
        <div class="emp-row" data-i="${i}">
          <div class="emp-row-avatar" style="${getAvatarGrad(e.name||e.id)}">${getInitials(e.name,e.id)}</div>
          <div class="emp-row-info">
            <div class="emp-row-name">${hl(e.name)}</div>
            <div class="emp-row-id">${hl(e.id)}</div>
          </div>
          <div class="emp-row-arrow">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        </div>`).join('');

      dropdown.querySelectorAll('.emp-row').forEach(el => {
        el.addEventListener('mousedown', ev => {
          ev.preventDefault();
          selectEmployee(currentHits[+el.dataset.i]);
        });
      });
    }

    dropdown.style.maxHeight = Math.min(currentHits.length, 5) * 62 + 'px';
    dropdown.style.overflowY = currentHits.length > 5 ? 'auto' : 'hidden';
    dropdown.classList.add('open');
  });

  input.addEventListener('blur', () =>
    setTimeout(() => dropdown.classList.remove('open'), 160)
  );

  input.addEventListener('keydown', e => {
    if (!dropdown.classList.contains('open')) return;
    const items  = [...dropdown.querySelectorAll('.emp-row')];
    const active = dropdown.querySelector('.emp-row.active');
    let idx = items.indexOf(active);

    if      (e.key === 'ArrowDown')  { e.preventDefault(); idx = Math.min(idx + 1, items.length - 1); }
    else if (e.key === 'ArrowUp')    { e.preventDefault(); idx = Math.max(idx - 1, 0); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const target = active || items[0];
      if (target) selectEmployee(currentHits[+target.dataset.i]);
      return;
    } else if (e.key === 'Escape') { dropdown.classList.remove('open'); return; }
    else return;

    items.forEach(it => it.classList.remove('active'));
    if (items[idx]) { items[idx].classList.add('active'); items[idx].scrollIntoView({ block: 'nearest' }); }
  });

  document.getElementById('badgeClear').addEventListener('click', () => {
    selectedEmployee = null;
    input.value = '';
    document.getElementById('empSearchBox').style.display = '';
    document.getElementById('selectedBadge').classList.remove('show');
    input.focus();
  });
}

function selectEmployee(emp) {
  selectedEmployee = emp;
  document.getElementById('receiverSearch').value = '';
  document.getElementById('searchDropdown').classList.remove('open');
  currentHits = [];

  // hide search, show selected card
  document.getElementById('empSearchBox').style.display = 'none';

  const av = document.getElementById('selectedAvatar');
  av.textContent  = getInitials(emp.name, emp.id);
  av.style.cssText = getAvatarGrad(emp.name || emp.id);
  document.getElementById('badgeId').textContent   = emp.id;
  document.getElementById('badgeName').textContent = emp.name;
  document.getElementById('selectedBadge').classList.add('show');
}

/* ════════════════════════════════════════
   Photo Tabs
════════════════════════════════════════ */
function initPhotoTabs() {
  document.getElementById('tabUpload').addEventListener('click', () => switchTab('upload'));
  document.getElementById('tabCam').addEventListener('click',    () => switchTab('cam'));
}

function switchTab(tab) {
  ['Upload','Cam'].forEach(t => {
    const isActive = t.toLowerCase() === tab;
    document.getElementById(`tab${t}`).classList.toggle('active', isActive);
    document.getElementById(`panel${t}`).classList.toggle('active', isActive);
  });
  if (tab !== 'cam' && camStream) stopCam();
}

/* ════════════════════════════════════════
   Upload
════════════════════════════════════════ */
function initUpload() {
  const zone  = document.getElementById('uploadZone');
  const input = document.getElementById('photoInput');

  input.addEventListener('change', e => {
    if (e.target.files[0]) processFile(e.target.files[0]);
  });

  // Drag & Drop
  zone.addEventListener('dragover',  e => { e.preventDefault(); zone.classList.add('drag'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); zone.classList.remove('drag');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) processFile(file);
  });
}

function processFile(file) {
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const MAX = 1280;
      let { width: w, height: h } = img;
      if (w > MAX || h > MAX) {
        if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
        else       { w = Math.round(w * MAX / h); h = MAX; }
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      photoBase64 = c.toDataURL('image/jpeg', 0.88);
      showPhotoPreview(photoBase64);
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function showPhotoPreview(src) {
  document.getElementById('photoPreview').src = src;
  document.getElementById('photoPreviewWrap').style.display = 'block';
}

function clearPhoto() {
  photoBase64 = '';
  document.getElementById('photoPreviewWrap').style.display = 'none';
  document.getElementById('photoInput').value = '';
}

/* ════════════════════════════════════════
   Webcam
════════════════════════════════════════ */
function initWebcam() {
  document.getElementById('btnStartCam').addEventListener('click', startCam);
  document.getElementById('btnCapture').addEventListener('click',  capturePhoto);
  document.getElementById('btnStopCam').addEventListener('click',  stopCam);
}

async function startCam() {
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    const video = document.getElementById('webcamVideo');
    video.srcObject = camStream;
    document.getElementById('camOverlay').style.display = 'none';
    document.getElementById('btnCapture').disabled = false;
    document.getElementById('btnStartCam').style.display = 'none';
    document.getElementById('btnStopCam').style.display  = '';
  } catch (err) {
    showToast('ไม่สามารถเข้าถึงกล้องได้', 'error');
  }
}

function stopCam() {
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  document.getElementById('camOverlay').style.display = 'flex';
  document.getElementById('btnCapture').disabled = true;
  document.getElementById('btnStartCam').style.display = '';
  document.getElementById('btnStopCam').style.display  = 'none';
}

function capturePhoto() {
  const video  = document.getElementById('webcamVideo');
  const canvas = document.createElement('canvas');
  canvas.width  = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  photoBase64 = canvas.toDataURL('image/jpeg', 0.88);
  showPhotoPreview(photoBase64);
  stopCam();
  switchTab('upload');
}

/* ════════════════════════════════════════
   Signature Pad
════════════════════════════════════════ */
function initSignature() {
  const canvas = document.getElementById('sigCanvas');
  const dpr    = window.devicePixelRatio || 1;

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width  = width  * dpr;
    canvas.height = height * dpr;
    sigCtx = canvas.getContext('2d');
    sigCtx.scale(dpr, dpr);
    sigCtx.strokeStyle = '#1a1a2e';
    sigCtx.lineWidth   = 2.2;
    sigCtx.lineCap     = 'round';
    sigCtx.lineJoin    = 'round';
  };
  resize();
  window.addEventListener('resize', resize);

  const getPos = e => {
    const rect = canvas.getBoundingClientRect();
    const src  = e.touches ? e.touches[0] : e;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  };

  const onStart = e => {
    e.preventDefault(); isDrawing = true;
    const p = getPos(e); lastX = p.x; lastY = p.y;
    sigCtx.beginPath(); sigCtx.arc(lastX, lastY, 1, 0, Math.PI * 2); sigCtx.fill();
    if (!hasSig) { hasSig = true; document.getElementById('sigHint').style.opacity = '0'; }
  };
  const onDraw = e => {
    if (!isDrawing) return; e.preventDefault();
    const p = getPos(e);
    sigCtx.beginPath(); sigCtx.moveTo(lastX, lastY); sigCtx.lineTo(p.x, p.y); sigCtx.stroke();
    lastX = p.x; lastY = p.y;
  };
  const onStop = () => { isDrawing = false; };

  canvas.addEventListener('mousedown',  onStart);
  canvas.addEventListener('mousemove',  onDraw);
  canvas.addEventListener('mouseup',    onStop);
  canvas.addEventListener('mouseleave', onStop);
  canvas.addEventListener('touchstart', onStart, { passive: false });
  canvas.addEventListener('touchmove',  onDraw,  { passive: false });
  canvas.addEventListener('touchend',   onStop);
}

function clearSig() {
  const canvas = document.getElementById('sigCanvas');
  sigCtx.clearRect(0, 0, canvas.width, canvas.height);
  hasSig = false;
  document.getElementById('sigHint').style.opacity = '1';
}

/* ════════════════════════════════════════
   Item List (multi-item)
════════════════════════════════════════ */
function initItemList() {
  addItemRow(); // start with 1 row
  document.getElementById('btnAddItem').addEventListener('click', addItemRow);
}

function addItemRow() {
  itemRowCount++;
  const list = document.getElementById('itemsList');
  const idx  = list.children.length + 1;

  const row = document.createElement('div');
  row.className   = 'item-row';
  row.dataset.num = `#${idx}`;
  row.dataset.id  = itemRowCount;
  row.innerHTML = `
    <input type="text" class="item-name" placeholder="ชื่อสินค้า / Item Name" autocomplete="off">
    <div class="item-divider"></div>
    <div class="item-qty-wrap">
      <input type="number" class="item-qty" placeholder="0" min="1" style="width:72px">
      <span class="item-qty-unit">ชิ้น</span>
    </div>
    <button class="btn-item-del" type="button" title="ลบรายการ" ${idx === 1 ? 'disabled' : ''}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="3 6 5 6 21 6"/>
        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
        <path d="M10 11v6M14 11v6"/>
        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
      </svg>
    </button>`;

  row.querySelector('.btn-item-del').addEventListener('click', () => removeItemRow(row));
  list.appendChild(row);
  updateItemNumbers();

  // focus new row's name field
  row.querySelector('.item-name').focus();
}

function removeItemRow(row) {
  const list = document.getElementById('itemsList');
  if (list.children.length <= 1) return;
  row.style.animation = 'rowOut .15s ease forwards';
  setTimeout(() => { row.remove(); updateItemNumbers(); }, 150);
}

function updateItemNumbers() {
  const list = document.getElementById('itemsList');
  const rows = list.querySelectorAll('.item-row');
  rows.forEach((r, i) => {
    r.dataset.num = `#${i + 1}`;
    const delBtn = r.querySelector('.btn-item-del');
    if (delBtn) delBtn.disabled = (rows.length === 1);
  });
  const count = rows.length;
  document.getElementById('itemsCount').textContent = `${count} รายการ`;
}

function getItems() {
  const rows = document.getElementById('itemsList').querySelectorAll('.item-row');
  const items = [];
  rows.forEach((row, i) => {
    const name = row.querySelector('.item-name').value.trim();
    const qty  = row.querySelector('.item-qty').value.trim();
    items.push({ index: i + 1, name, qty: +qty });
  });
  return items;
}

/* ════════════════════════════════════════
   Submit
════════════════════════════════════════ */
async function handleSubmit() {
  const date     = document.getElementById('date').value.trim();
  const poNumber = document.getElementById('poNumber').value.trim();
  const items    = getItems();

  if (!date)             return showToast('กรุณาระบุวันที่', 'error');
  if (!poNumber)         return showToast('กรุณาระบุ PO Number', 'error');
  if (!selectedEmployee) return showToast('กรุณาเลือกผู้รับสินค้า', 'error');
  if (!hasSig)           return showToast('กรุณาเซ็นลายเซ็น', 'error');

  // Validate all item rows
  for (const item of items) {
    if (!item.name) return showToast(`รายการ #${item.index}: กรุณาระบุชื่อสินค้า`, 'error');
    if (!item.qty || item.qty < 1) return showToast(`รายการ #${item.index}: กรุณาระบุจำนวน`, 'error');
  }

  // Loading state
  const btn   = document.getElementById('submitBtn');
  const label = document.getElementById('submitLabel');
  btn.disabled = true;
  document.getElementById('submitIcon').outerHTML = '<span class="spinner" id="submitIcon"></span>';
  label.textContent = `กำลังบันทึก ${items.length} รายการ…`;

  const sigBase64 = document.getElementById('sigCanvas').toDataURL('image/png');

  const payload = {
    action:         'submit',
    date,
    poNumber,
    items,                       // [{index, name, qty}]
    receiverId:     selectedEmployee.id,
    receiverName:   selectedEmployee.name,
    photoBase64,
    signatureBase64: sigBase64,
  };

  try {
    const res    = await fetch(CONFIG.SCRIPT_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'text/plain' },
      body:    JSON.stringify(payload),
    });
    const result = await res.json();

    if (result.status === 'ok') {
      showToast(`✅ บันทึก ${items.length} รายการสำเร็จ!`, 'success');
      resetForm();
    } else {
      showToast('❌ ' + (result.message || 'เกิดข้อผิดพลาด'), 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('❌ เชื่อมต่อ Server ไม่ได้', 'error');
  }

  btn.disabled = false;
  document.getElementById('submitIcon').outerHTML = `<svg id="submitIcon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;
  label.textContent = 'บันทึกข้อมูล';
}

function resetForm() {
  document.getElementById('date').value     = todayStr();
  document.getElementById('poNumber').value = '';

  // Reset item list to 1 empty row
  document.getElementById('itemsList').innerHTML = '';
  itemRowCount = 0;
  addItemRow();

  selectedEmployee = null;
  document.getElementById('receiverSearch').value = '';
  document.getElementById('empSearchBox').style.display = '';
  document.getElementById('selectedBadge').classList.remove('show');
  clearPhoto();
  clearSig();
}

/* ════════════════════════════════════════
   Helpers
════════════════════════════════════════ */
function todayStr() {
  return new Date().toISOString().split('T')[0];
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

let toastTimer;
function showToast(msg, type = 'info') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 3600);
}
