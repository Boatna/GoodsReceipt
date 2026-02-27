# 📦 Goods Receipt Form

แบบฟอร์มรับสินค้าออนไลน์ — บันทึกข้อมูลลง Google Sheets, รูปภาพและลายเซ็นใน Google Drive

---

## 🗂️ โครงสร้างไฟล์

```
goods-receipt/
├── index.html      ← หน้าฟอร์มหลัก
├── style.css       ← สไตล์
├── app.js          ← logic ทั้งหมด
├── config.js       ← ⚙️ ตั้งค่า URL (แก้ไขก่อนใช้)
└── gas/
    └── Code.gs     ← วาง code นี้ใน Google Apps Script
```

---

## 🚀 วิธีติดตั้ง (ทำครั้งเดียว)

### ขั้นที่ 1 — เตรียม Google Sheet

1. สร้าง **Google Sheet** ใหม่
2. สร้าง 2 ชีต: **`config`** และ **`Data`**
3. ในชีต `config` ให้ใส่หัวตารางและข้อมูลพนักงาน:

   | คอลัม A (รหัสพนักงาน) | คอลัม B (ชื่อพนักงาน) |
   |---|---|
   | EMP001 | สมชาย ใจดี |
   | EMP002 | สมหญิง รักงาน |

4. คัดลอก **Spreadsheet ID** จาก URL:
   ```
   https://docs.google.com/spreadsheets/d/【SPREADSHEET_ID】/edit
   ```

### ขั้นที่ 2 — เตรียม Google Drive Folder

1. สร้างโฟลเดอร์ใน Google Drive สำหรับเก็บรูปภาพ/ลายเซ็น
2. คัดลอก **Folder ID** จาก URL:
   ```
   https://drive.google.com/drive/folders/【FOLDER_ID】
   ```

### ขั้นที่ 3 — ตั้งค่า Google Apps Script

1. ใน Google Sheet → เมนู **Extensions → Apps Script**
2. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดจากไฟล์ `gas/Code.gs`
3. แก้ไขค่าใน CONFIG ด้านบน:
   ```javascript
   var SPREADSHEET_ID  = 'วาง ID ของ Sheet ที่นี่';
   var DRIVE_FOLDER_ID = 'วาง ID ของโฟลเดอร์ที่นี่';
   ```
4. บันทึก (Ctrl+S)

### ขั้นที่ 4 — Deploy เป็น Web App

1. คลิก **Deploy → New deployment**
2. เลือก Type: **Web app**
3. ตั้งค่า:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. คลิก **Deploy** → อนุญาต Permission
5. คัดลอก **Web app URL**

### ขั้นที่ 5 — ตั้งค่า config.js

เปิดไฟล์ `config.js` แล้วแก้ไข:

```javascript
const CONFIG = {
  SCRIPT_URL: 'วาง Web App URL ที่นี่',
};
```

### ขั้นที่ 6 — Push ขึ้น GitHub Pages

```bash
# สร้าง repository บน GitHub แล้วรัน:
git init
git add .
git commit -m "initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/goods-receipt.git
git push -u origin main
```

จากนั้น:
1. ไปที่ GitHub repository → **Settings → Pages**
2. Source: **Deploy from a branch** → Branch: **main** → Folder: **/ (root)**
3. กด Save → รอสักครู่ แล้วจะได้ URL: `https://YOUR_USERNAME.github.io/goods-receipt`

---

## ✅ ฟีเจอร์

- **ค้นหาพนักงาน** — พิมพ์รหัสหรือชื่อ แสดง dropdown แบบ real-time
- **ถ่ายภาพ 2 วิธี** — อัปโหลดไฟล์ หรือถ่ายจากกล้อง webcam
- **ลายเซ็นดิจิทัล** — วาดบนหน้าจอ รองรับ mouse และ touch
- **บันทึกลง Google Sheets** — พร้อม URL รูปภาพและลายเซ็น
- **รองรับมือถือ** — Responsive Design

---

## 📊 โครงสร้างข้อมูลใน Sheet

| Timestamp | Date | PO Number | Item Name | Quantity | Receiver ID | Receiver Name | Photo URL | Signature URL |
|---|---|---|---|---|---|---|---|---|

---

## ⚠️ หมายเหตุสำคัญ

- เมื่ออัปเดตโค้ดใน Apps Script ต้อง **Deploy ใหม่** (New deployment) ทุกครั้ง
- CORS จะทำงานได้เพราะ GAS Web App ตอบ JSON โดยไม่ต้องใช้ preflight
- รูปภาพที่อัปโหลดจะถูก resize เหลือสูงสุด 1280px เพื่อประหยัดพื้นที่
