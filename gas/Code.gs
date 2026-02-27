// ===================================================
//  CONFIG — แก้ไขค่าเหล่านี้ก่อนใช้งาน
// ===================================================
var SPREADSHEET_ID    = '1wovqAXtLw-GyTTL1SKKl8qeiPhHO3eJlctth3IJxU7U';  // ID ของ Google Sheet
var DATA_SHEET_NAME   = 'Data';                       // ชีตเก็บข้อมูล
var CONFIG_SHEET_NAME = 'config';                     // ชีต config
var DRIVE_FOLDER_ID   = '1DiKig6TFvkBSf3yiE8ky32Rf5wO3lgGk';       // ID โฟลเดอร์ Drive
// ────────────────────────────────────────────────────────

/**
 * doGet — คืน employee list เป็น JSON
 * URL: {SCRIPT_URL}?action=receivers
 */
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';

  if (action === 'receivers') {
    return jsonResponse({ status: 'ok', employees: getEmployees() });
  }

  return jsonResponse({ status: 'ok', message: 'Goods Receipt API is running.' });
}

/**
 * doPost — รับข้อมูล form (JSON body) แล้วบันทึก
 */
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var result  = saveRecord(payload);
    return jsonResponse(result);
  } catch (err) {
    Logger.log('doPost error: ' + err.message);
    return jsonResponse({ status: 'error', message: err.message });
  }
}

// ───────────────────────────────────────────────────────
//  getEmployees — ดึงรายชื่อจาก config sheet
//  คอลัม A = รหัสพนักงาน | คอลัม B = ชื่อพนักงาน
//  เริ่มแถว 2 (แถว 1 = header)
// ───────────────────────────────────────────────────────
function getEmployees() {
  try {
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (!sheet) throw new Error('ไม่พบชีต config');

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return [];

    var rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    var out  = [];
    rows.forEach(function(r) {
      var id   = String(r[0]).trim();
      var name = String(r[1]).trim();
      if (id || name) out.push({ id: id, name: name });
    });
    return out;
  } catch (err) {
    Logger.log('getEmployees error: ' + err.message);
    return [];
  }
}

// ───────────────────────────────────────────────────────
//  saveRecord — บันทึกข้อมูลลง Sheet + อัปโหลด Drive
// ───────────────────────────────────────────────────────
function saveRecord(p) {
  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(DATA_SHEET_NAME);

  // สร้างชีต + header ถ้ายังไม่มี
  if (!sheet) {
    sheet = ss.insertSheet(DATA_SHEET_NAME);
    var headers = [
      'Timestamp', 'Date', 'PO Number', 'Item Name',
      'Quantity', 'Receiver ID', 'Receiver Name', 'Photo URL', 'Signature URL'
    ];
    sheet.appendRow(headers);
    var hRange = sheet.getRange(1, 1, 1, headers.length);
    hRange.setBackground('#0f1117');
    hRange.setFontColor('#4f8ef7');
    hRange.setFontWeight('bold');
    hRange.setFontFamily('Courier New');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(7, 200);
    sheet.setColumnWidth(8, 220);
    sheet.setColumnWidth(9, 220);
  }

  var folder    = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var timestamp = new Date();
  var tag       = (p.poNumber || 'PO').replace(/[^a-zA-Z0-9]/g, '_') + '_' + Date.now();

  // อัปโหลดรูปภาพ
  var photoUrl = '';
  if (p.photoBase64 && p.photoBase64.length > 100) {
    var pBlob = base64Blob(p.photoBase64, 'photo_' + tag);
    var pFile = folder.createFile(pBlob);
    pFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    photoUrl = pFile.getUrl();
  }

  // อัปโหลดลายเซ็น
  var sigUrl = '';
  if (p.signatureBase64 && p.signatureBase64.length > 100) {
    var sBlob = base64Blob(p.signatureBase64, 'sig_' + tag);
    var sFile = folder.createFile(sBlob);
    sFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    sigUrl = sFile.getUrl();
  }

  // เขียนแถว
  sheet.appendRow([
    timestamp,
    p.date         || '',
    p.poNumber     || '',
    p.itemName     || '',
    p.quantity     || 0,
    p.receiverId   || '',
    p.receiverName || '',
    photoUrl,
    sigUrl
  ]);

  return { status: 'ok', message: 'บันทึกสำเร็จ' };
}

// ───────────────────────────────────────────────────────
//  Helpers
// ───────────────────────────────────────────────────────
function base64Blob(b64, filename) {
  var mime = 'image/png', data = b64;
  if (b64.indexOf('data:') === 0) {
    var parts = b64.split(',');
    var m = parts[0].match(/:(.*?);/);
    if (m) mime = m[1];
    data = parts[1];
  }
  var ext   = mime.indexOf('png') !== -1 ? 'png' : 'jpg';
  var bytes = Utilities.base64Decode(data);
  return Utilities.newBlob(bytes, mime, filename + '.' + ext);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
