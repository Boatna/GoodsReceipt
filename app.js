/**
 * app.js — Goods Receipt Form
 * GitHub Pages → calls Google Apps Script Web App via fetch()
 */

'use strict';

/* ════════════════════════════════════════
   State
════════════════════════════════════════ */
let allEmployees    = [];   // [{id, name}]
let selectedEmployee = null;
let photoBase64     = '';
let camStream       = null;
let hasSig          = false;
let isDrawing       = false;
let lastX = 0, lastY = 0;
let sigCtx;

/* ════════════════════════════════════════
   Init
════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('date').value = todayStr();
  initConnectionCheck();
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
function initSearch() {
  const input    = document.getElementById('receiverSearch');
  const dropdown = document.getElementById('searchDropdown');

  input.addEventListener('input', function () {
    const q = this.value.trim().toLowerCase();
    if (!q) { dropdown.classList.remove('open'); return; }

    const hits = allEmployees.filter(e =>
      e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)
    );

    if (!hits.length) {
      dropdown.innerHTML = `<div class="s-empty">ไม่พบข้อมูล "${this.value}"</div>`;
    } else {
      dropdown.innerHTML = hits.map((e, i) => {
        const hl = str => {
          const idx = str.toLowerCase().indexOf(q);
          if (idx === -1) return escHtml(str);
          return escHtml(str.slice(0, idx))
            + `<mark>${escHtml(str.slice(idx, idx + q.length))}</mark>`
            + escHtml(str.slice(idx + q.length));
        };
        return `<div class="s-item" data-i="${i}">
          <span class="s-item-id">${hl(e.id)}</span>
          <span class="s-item-name">${hl(e.name)}</span>
        </div>`;
      }).join('');

      dropdown.querySelectorAll('.s-item').forEach(el => {
        el.addEventListener('mousedown', ev => {
          ev.preventDefault();
          selectEmployee(hits[+el.dataset.i]);
        });
      });
    }
    dropdown.classList.add('open');
  });

  input.addEventListener('blur', () =>
    setTimeout(() => dropdown.classList.remove('open'), 160)
  );

  input.addEventListener('keydown', e => {
    const items = [...dropdown.querySelectorAll('.s-item')];
    const active = dropdown.querySelector('.s-item.active');
    let idx = items.indexOf(active);

    if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(idx + 1, items.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(idx - 1, 0); }
    else if (e.key === 'Enter' && active) {
      const q = input.value.trim().toLowerCase();
      const hits = allEmployees.filter(em =>
        em.id.toLowerCase().includes(q) || em.name.toLowerCase().includes(q)
      );
      selectEmployee(hits[+active.dataset.i]);
      return;
    } else if (e.key === 'Escape') { dropdown.classList.remove('open'); return; }

    items.forEach(it => it.classList.remove('active'));
    if (items[idx]) items[idx].classList.add('active');
  });

  document.getElementById('badgeClear').addEventListener('click', () => {
    selectedEmployee = null;
    input.value = '';
    input.style.display = '';
    document.getElementById('selectedBadge').classList.remove('show');
    input.focus();
  });
}

function selectEmployee(emp) {
  selectedEmployee = emp;
  const input = document.getElementById('receiverSearch');
  input.value = '';
  input.style.display = 'none';
  document.getElementById('searchDropdown').classList.remove('open');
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
   Submit
════════════════════════════════════════ */
async function handleSubmit() {
  const date     = document.getElementById('date').value.trim();
  const poNumber = document.getElementById('poNumber').value.trim();
  const itemName = document.getElementById('itemName').value.trim();
  const qty      = document.getElementById('quantity').value.trim();

  if (!date)              return showToast('กรุณาระบุวันที่', 'error');
  if (!poNumber)          return showToast('กรุณาระบุ PO Number', 'error');
  if (!itemName)          return showToast('กรุณาระบุชื่อสินค้า', 'error');
  if (!qty || +qty < 1)   return showToast('กรุณาระบุจำนวนที่ถูกต้อง', 'error');
  if (!selectedEmployee)  return showToast('กรุณาเลือกผู้รับสินค้า', 'error');
  if (!hasSig)            return showToast('กรุณาเซ็นลายเซ็น', 'error');

  // Loading state
  const btn   = document.getElementById('submitBtn');
  const label = document.getElementById('submitLabel');
  const icon  = document.getElementById('submitIcon');
  btn.disabled  = true;
  icon.outerHTML = '<span class="spinner" id="submitIcon"></span>';
  label.textContent = 'กำลังบันทึก…';

  const payload = {
    action:          'submit',
    date,
    poNumber,
    itemName,
    quantity:         +qty,
    receiverId:       selectedEmployee.id,
    receiverName:     selectedEmployee.name,
    photoBase64,
    signatureBase64:  document.getElementById('sigCanvas').toDataURL('image/png'),
  };

  try {
    const res    = await fetch(CONFIG.SCRIPT_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'text/plain' },  // avoid CORS preflight
      body:    JSON.stringify(payload),
    });
    const result = await res.json();

    if (result.status === 'ok') {
      showToast('✅ บันทึกข้อมูลสำเร็จ!', 'success');
      resetForm();
    } else {
      showToast('❌ ' + (result.message || 'เกิดข้อผิดพลาด'), 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('❌ เชื่อมต่อ Server ไม่ได้', 'error');
  }

  // Restore button
  btn.disabled = false;
  document.getElementById('submitIcon').outerHTML = `<svg id="submitIcon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;
  label.textContent = 'บันทึกข้อมูล';
}

function resetForm() {
  document.getElementById('date').value     = todayStr();
  document.getElementById('poNumber').value = '';
  document.getElementById('itemName').value = '';
  document.getElementById('quantity').value = '';
  selectedEmployee = null;
  const input = document.getElementById('receiverSearch');
  input.value = ''; input.style.display = '';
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
