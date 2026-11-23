/* ============================================================
   ตั้งค่าตรงนี้
   ============================================================ */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCednBtP8rRKs6BNkAzFPNrdbr_gw5Mr_I",
  authDomain: "scan-face-6311d.firebaseapp.com",
  projectId: "scan-face-6311d",
  storageBucket: "scan-face-6311d.firebasestorage.app",
  messagingSenderId: "168285322445",
  appId: "1:168285322445:web:7635c4d83da19d15517d84",
  measurementId: "G-3RNQLQMT6T"
};
const SCHOOL_DOMAIN = "lomsak.ac.th";
const SUPER_ADMIN = "59188@lomsak.ac.th";
const MATCH_THRESHOLD = 0.45;
const STREAK_NEEDED = 3;
const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/";
// Google Apps Script (ระบบเดิม): ทุกครั้งที่สแกนสำเร็จ จะส่งสำเนาไปบันทึกที่ชีต "Attendance" ด้วย (เว้นว่าง "" = ปิด)
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbylmGCCdgfllYLi7e5FqXLX36kpHzoSszMFC8nvp6oayKGVhCi9yd6ItciIBRy_Eef0lg/exec";
/* ============================================================ */

/* ============================================================
   Firestore Rules — วางที่ Firebase Console > Firestore > Rules แล้ว Publish
   ------------------------------------------------------------
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function verified() { return request.auth != null && request.auth.token.email_verified == true; }
    function mailOf()   { return request.auth.token.email.lower(); }
    function isSchool() { return verified() && mailOf().matches('.*@lomsak[.]ac[.]th'); }
    function isSuper()  { return verified() && mailOf() == '59188@lomsak.ac.th'; }
    function roleOf() {
      return (verified() && exists(/databases/$(db)/documents/admins/$(mailOf())))
        ? get(/databases/$(db)/documents/admins/$(mailOf())).data.role : null;
    }
    function isAdmin()   { return isSuper() || roleOf() == 'admin'; }
    function isTeacher() { return roleOf() == 'teacher'; }
    function isStaff()   { return isAdmin() || isTeacher(); }
    function own(mail)   { return isSchool() && mailOf() == mail; }

    // เวลาไทย (UTC+7) คำนวณจากเวลาเซิร์ฟเวอร์ ผู้ใช้แก้ไม่ได้
    function p2(n) { return n < 10 ? '0' + string(n) : string(n); }
    function bkk() { return request.time + duration.value(7, 'h'); }
    function bkkDate() { return string(bkk().year()) + '-' + p2(bkk().month()) + '-' + p2(bkk().day()); }
    function nowMin() { return bkk().hours() * 60 + bkk().minutes(); }
    function outStr() {
      return exists(/databases/$(db)/documents/settings/geofence)
        ? get(/databases/$(db)/documents/settings/geofence).data.get('outTime', '15:55') : '15:55';
    }
    function outMin() { return int(outStr().split(':')[0]) * 60 + int(outStr().split(':')[1]); }
    function lateStr() {
      return exists(/databases/$(db)/documents/settings/geofence)
        ? get(/databases/$(db)/documents/settings/geofence).data.get('lateTime', '08:00') : '08:00';
    }
    function lateMin() { return int(lateStr().split(':')[0]) * 60 + int(lateStr().split(':')[1]); }
    function cutAt(d) {
      return timestamp.date(int(d.split('-')[0]), int(d.split('-')[1]), int(d.split('-')[2]))
        + duration.value(lateMin() + 1, 'm') - duration.value(7, 'h');
    }
    function scanOk(id) {
      return isSchool()
        && request.resource.data.email == mailOf()
        && id == request.resource.data.date + '_' + request.resource.data.studentId
        && request.resource.data.date == bkkDate()
        && request.resource.data.ts == request.time
        && request.resource.data.devTs is number
        && request.resource.data.devTs > request.time.toMillis() - 300000
        && request.resource.data.devTs < request.time.toMillis() + 300000
        && get(/databases/$(db)/documents/students/$(request.resource.data.studentId)).data.email == mailOf()
        && request.resource.data.get('kind', 'student') == get(/databases/$(db)/documents/students/$(request.resource.data.studentId)).data.get('kind', 'student');
    }

    // สิทธิ์ผู้ดูแล/ครู: เพิ่ม-ลบได้เฉพาะผู้ดูแลระบบ
    match /admins/{mail} {
      allow read: if isAdmin() || own(mail);
      allow write: if isAdmin();
    }

    // โปรไฟล์ที่นักเรียน/ครูกรอกเอง: แก้ได้เฉพาะของตัวเอง และแก้ไม่ได้หลังผู้ดูแลลงทะเบียนใบหน้า (locked)
    match /profiles/{mail} {
      allow read: if isStaff() || own(mail);
      allow create: if own(mail) && request.resource.data.email == mail
        && request.resource.data.get('locked', false) == false
        && request.resource.data.get('faceRegistered', false) == false;
      allow update: if own(mail) && resource.data.get('locked', false) == false
        && request.resource.data.email == mail
        && request.resource.data.get('locked', false) == false
        && request.resource.data.get('faceRegistered', false) == false;
      allow write: if isAdmin();
    }

    // ข้อมูลใบหน้า (นักเรียนและครู): ผู้ดูแลเขียน/อ่านทั้งหมด เจ้าของอ่านได้เฉพาะของตัวเอง
    match /students/{id} {
      allow read: if isAdmin() || (isSchool() && resource.data.email == mailOf());
      allow write: if isAdmin();
    }
    match /settings/{id} { allow read: if isSchool(); allow write: if isAdmin(); }

    // สแกนเข้า: สร้างได้เฉพาะของตัวเอง (1 ครั้ง/วัน) ดูได้เฉพาะของตัวเอง ครูและผู้ดูแลดูทั้งหมด
    match /scans/{id} {
      allow get: if isStaff() || (isSchool() && (resource == null || resource.data.email == mailOf()));
      allow list: if isStaff() || (isSchool() && resource.data.email == mailOf());
      allow create: if scanOk(id) && nowMin() < outMin() + 3;
      allow update: if isAdmin();
      allow delete: if isStaff();
    }

    // สแกนกลับบ้าน: รูปแบบเดียวกับ scans (ต้องอยู่หลังเวลากลับบ้านที่ตั้งไว้)
    match /checkouts/{id} {
      allow get: if isStaff() || (isSchool() && (resource == null || resource.data.email == mailOf()));
      allow list: if isStaff() || (isSchool() && resource.data.email == mailOf());
      allow create: if scanOk(id) && nowMin() >= outMin() - 3;
      allow update: if isAdmin();
      allow delete: if isStaff();
    }

    // บันทึกประวัติการแก้ไข (ล้างการสแกน): ครู/ผู้ดูแลเพิ่มได้ ผู้ดูแลอ่านได้ ห้ามแก้
    match /audit/{id} {
      allow create: if isStaff() && request.resource.data.by == mailOf();
      allow read: if isAdmin();
    }

    // สถานะที่ครูบันทึก (มา/สาย/ลาป่วย/ลากิจ/กิจกรรม/สายกรณีพิเศษ): ครูและผู้ดูแลเขียน เจ้าของอ่านของตัวเอง สายกรณีพิเศษต้องบันทึกก่อนเวลา 08:00 ของวันนั้น (ตรวจที่เซิร์ฟเวอร์)
    match /marks/{id} {
      allow read: if isStaff() || (isSchool() && resource.data.email == mailOf());
      allow create, update: if isStaff()
        && (request.resource.data.status != 'special' || request.time <= cutAt(request.resource.data.date));
      allow delete: if isStaff();
    }
  }
}
   ============================================================ */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence, browserPopupRedirectResolver, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, deleteDoc, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const todayStr = () => new Date().toLocaleDateString("en-CA");
const show = (el, on = true) => el.classList.toggle("hidden", !on);
const timeTH = d => d.toLocaleTimeString("th-TH");

const showErr = m => { const el = $("#loginMsg"); if (el) el.textContent = "เกิดข้อผิดพลาด: " + m; };
window.addEventListener("error", e => showErr(e.message));
window.addEventListener("unhandledrejection", e => showErr(e.reason?.message || e.reason));

if (FIREBASE_CONFIG.apiKey.startsWith("YOUR_")) { show($("#login"), false); show($("#setup")); throw new Error("ยังไม่ได้ตั้งค่า Firebase"); }

const app = initializeApp(FIREBASE_CONFIG);
const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
  popupRedirectResolver: browserPopupRedirectResolver
});
const db = getFirestore(app);

let me = null, mail = "", role = null;
const kindOf = s => (s?.kind === "teacher" ? "teacher" : "student");
const lr = s => kindOf(s) === "teacher" ? ((s.room && s.room !== "-") ? s.room : "ครู-เจ้าหน้าที่") : `${s.level}/${s.room}`;
const isStaff = () => role === "admin" || role === "teacher";
let profile = null, myStudent = null;
let students = [], pending = [];
let geofence = { enabled: true, maxAccuracy: 100, zones: [] };
let modelsReady = false;

const withD = s => { s._d = (s.descriptors || []).map(x => Float32Array.from(x.v)); return s; };

/* ---------------- Auth ---------------- */
const getPick = () => { try { return localStorage.getItem("loginAs") || ""; } catch (e) { return ""; } };
function applyPick(p) {
  $$(".rolecard").forEach(b => b.classList.toggle("sel", b.dataset.pick === p));
  $("#btnLogin").disabled = !p;
  $("#roleHint").textContent = ({ student: "เข้าสู่ระบบในฐานะ นักเรียน", teacher: "เข้าสู่ระบบในฐานะ ครู-เจ้าหน้าที่ (ต้องเป็นบัญชีที่ผู้ดูแลอนุญาต)", admin: "เข้าสู่ระบบในฐานะ ผู้ดูแลระบบ (เฉพาะผู้ดูแล)" })[p] || "เลือกประเภทผู้ใช้ก่อนเข้าสู่ระบบ";
}
$$(".rolecard").forEach(b => b.onclick = () => { try { localStorage.setItem("loginAs", b.dataset.pick); } catch (e) { } applyPick(b.dataset.pick); });
applyPick(getPick());
$("#btnLogin").onclick = async () => {
  $("#loginMsg").textContent = "";
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { $("#loginMsg").textContent = "เข้าสู่ระบบไม่สำเร็จ: " + (e.code || e.message); }
};
$("#btnLogout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  stopScan(); stopCam();
  if (!user) { me = null; role = null; document.body.classList.add("login-mode"); show($("#app"), false); show($("#consent"), false); show($("#login"), true); return; }
  mail = (user.email || "").toLowerCase();
  if (!mail.endsWith("@" + SCHOOL_DOMAIN)) {
    await signOut(auth);
    $("#loginMsg").textContent = `ใช้ได้เฉพาะอีเมลโรงเรียน @${SCHOOL_DOMAIN} (ที่เลือก: ${mail})`;
    return;
  }
  if (!hasConsent()) { showConsent(user); return; }
  await enterApp(user);
});
async function enterApp(user) {
  let has = null;
  if (mail === SUPER_ADMIN) has = "admin";
  else { try { const d = await getDoc(doc(db, "admins", mail)); if (d.exists()) has = d.data().role; } catch (e) { } }
  const pick = getPick() || "student";
  const deny = async m => { await signOut(auth); $("#loginMsg").textContent = m; };
  if (pick === "admin") { if (has !== "admin") return deny("บัญชีนี้ไม่ได้รับสิทธิ์ผู้ดูแลระบบ"); role = "admin"; }
  else if (pick === "teacher") { if (has !== "teacher" && has !== "admin") return deny("บัญชีนี้ไม่ได้รับสิทธิ์ครู-เจ้าหน้าที่ ให้ผู้ดูแลระบบเพิ่มสิทธิ์ให้ก่อน"); role = "teacher"; }
  else role = "user";
  me = user;
  document.body.classList.remove("login-mode");
  show($("#login"), false); show($("#app"), true);
  $("#who").textContent = `${user.email} · ${role === "admin" ? "ผู้ดูแลระบบ" : role === "teacher" ? "ครู-เจ้าหน้าที่" : "นักเรียน"} · ระบบทดลอง`;
  $$(".nonadmin").forEach(b => show(b, role !== "admin"));
  $$(".adminonly").forEach(b => show(b, role === "admin"));
  await loadData();
  go("home");
  setTimeout(() => ensureModels().catch(() => { }), 300);
}

/* ---------------- ข้อตกลงก่อนใช้งาน (ต้องติ๊กยอมรับ) ---------------- */
const consentKey = () => "consent_v2_" + mail;
function hasConsent() { try { return localStorage.getItem(consentKey()) === "1"; } catch (e) { return false; } }
function showConsent(user) {
  me = user;
  show($("#login"), false); show($("#app"), false); show($("#consent"), true);
  $("#consentWho").textContent = user.email;
  $("#cAgree").checked = false; $("#btnAccept").disabled = true;
  window.scrollTo({ top: 0 });
}
$("#cAgree").onchange = () => { $("#btnAccept").disabled = !$("#cAgree").checked; };
$("#btnAccept").onclick = async () => {
  if (!$("#cAgree").checked) return;
  try { localStorage.setItem(consentKey(), "1"); } catch (e) { }
  show($("#consent"), false);
  await enterApp(me);
};
$("#btnDecline").onclick = () => signOut(auth);

/* ---------------- Data ---------------- */
async function loadData() {
  show($("#mask"), true);
  try {
    const gs = await getDoc(doc(db, "settings", "geofence"));
    if (gs.exists()) geofence = { enabled: true, maxAccuracy: 100, zones: [], ...gs.data() };
    const ps = await getDoc(doc(db, "profiles", mail));
    profile = ps.exists() ? ps.data() : null;
    const ms = await getDocs(query(collection(db, "students"), where("email", "==", mail)));
    myStudent = ms.docs.length ? withD(ms.docs[0].data()) : null;
    if (role === "admin") {
      const [ss, pp] = await Promise.all([getDocs(collection(db, "students")), getDocs(collection(db, "profiles"))]);
      students = ss.docs.map(d => withD(d.data()));
      pending = pp.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.faceRegistered);
    } else if (role === "teacher") {
      const pp = await getDocs(collection(db, "profiles"));
      students = pp.docs.map(d => d.data()).filter(p => p.faceRegistered && kindOf(p) === "student");
    }
  } catch (e) { alert("โหลดข้อมูลไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
}

/* ---------------- Tabs ---------------- */
const ADMIN_TABS = ["register", "students", "zone", "logs", "users"];
const ALL_TABS = ["home", "scan", "me", "history", "stats", ...ADMIN_TABS];
$$("#nav [data-nav]").forEach(b => b.onclick = () => go(b.dataset.nav === "admin" ? "register" : b.dataset.nav));
$$("#subnav [data-tab]").forEach(b => b.onclick = () => go(b.dataset.tab));
function go(tab) {
  const allowed = role === "admin" ? ["home", "stats", ...ADMIN_TABS] : ["home", "scan", "me", "history", "stats"];
  if (!allowed.includes(tab)) tab = "home";
  const isAdminTab = ADMIN_TABS.includes(tab);
  $$("#nav [data-nav]").forEach(b => b.classList.toggle("active", b.dataset.nav === (isAdminTab ? "admin" : (tab === "history" || tab === "stats") ? "home" : tab)));
  $$("#subnav [data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  show($("#subnav"), isAdminTab || (role === "admin" && tab === "stats"));
  ALL_TABS.forEach(t => show($("#tab-" + t), t === tab));
  stopScan(); stopCam();
  window.scrollTo({ top: 0 });
  if (tab === "home") renderHome();
  if (tab === "history") loadMyHistory();
  if (tab === "stats") renderStats();
  if (tab === "scan") startScan();
  if (tab === "me") renderMe();
  if (tab === "register") { renderPending(); startRegCam(); }
  if (tab === "students") renderStudents();
  if (tab === "zone") initZone();
  if (tab === "logs") { if (!$("#logDate").value) $("#logDate").value = todayStr(); loadLogs(); }
  if (tab === "users") loadUsers();
}

/* ---------------- หน้าแรก ---------------- */
const IC = {
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 10v1.2M15 10v1.2M9.5 15c.7.7 1.5 1 2.5 1s1.8-.3 2.5-1"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  stats: '<path d="M5 20v-8M12 20V5M19 20v-12"/><path d="M3 20h18"/>',
  register: '<circle cx="10" cy="8" r="4"/><path d="M3 21c.6-3.6 3.4-5.5 7-5.5M18 14v6M15 17h6"/>',
  students: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3-5 6.5-5s5.9 1.6 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15.2c2 .6 3.2 2 3.5 4.8"/>',
  zone: '<path d="M12 21s7-5.6 7-11a7 7 0 0 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  logs: '<path d="M8 4h8a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2z"/><path d="M9 9h6M9 13h6"/>',
  users: '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>'
};
const MENU = [
  ["scan", "สแกนใบหน้า", "เข้าเรียน / กลับบ้าน ตามเวลาที่กำหนด", "u"],
  ["me", "ข้อมูลของฉัน", "สมัครและแก้ไขข้อมูลของตนเอง", "u"],
  ["history", "ประวัติการสแกนของฉัน", "แตะเพื่อดูรายการทั้งหมด", "u"],
  ["stats", "สถิติการมาเรียน", "ตาราง และแผนภูมิ", "ua"],
  ["register", "ลงทะเบียนใบหน้า", "นักเรียน และครู-เจ้าหน้าที่", "a"],
  ["students", "รายชื่อทั้งหมด", "ค้นหา แก้ไข ลบ", "a"],
  ["zone", "ขอบเขตการสแกน", "กำหนดพื้นที่ และเวลา", "a"],
  ["logs", "ประวัติทั้งหมด", "รายงานรายวัน ส่งออก CSV", "a"],
  ["users", "ผู้ดูแลและครู", "เพิ่มหรือลบสิทธิ์", "a"]
];
function setAvatar(el, photo, label) {
  el.textContent = "";
  if (photo) { const i = document.createElement("img"); i.src = photo; i.alt = ""; el.appendChild(i); }
  else el.textContent = (label || "?").trim().charAt(0).toUpperCase();
}
// ตัดภาพใบหน้าจากวิดีโอเป็นรูปโปรไฟล์ขนาดเล็ก (160x160 JPEG)
function grabPhoto(video, box, mirror = true) {
  try {
    const s = Math.min(Math.max(box.width, box.height) * 1.7, video.videoWidth, video.videoHeight);
    const sx = Math.max(0, Math.min(box.x + box.width / 2 - s / 2, video.videoWidth - s));
    const sy = Math.max(0, Math.min(box.y + box.height / 2 - s / 2, video.videoHeight - s));
    const c = document.createElement("canvas"); c.width = c.height = 160;
    const g = c.getContext("2d");
    if (mirror) { g.translate(160, 0); g.scale(-1, 1); }
    g.drawImage(video, sx, sy, s, s, 0, 0, 160, 160);
    return c.toDataURL("image/jpeg", 0.72);
  } catch (e) { return null; }
}
async function renderHome() {
  const p = myStudent || profile;
  const label = p ? p.firstName : (me.displayName || mail);
  setAvatar($("#hAvatar"), myStudent?.photo, label);
  $("#hName").textContent = p ? `${p.firstName} ${p.lastName}` : (me.displayName || mail);
  $("#hInfo").textContent = role === "admin" ? "ผู้ดูแลระบบ" : p ? (kindOf(p) === "teacher" ? `${lr(p)} · รหัส ${p.studentId}` : `ระดับชั้น ${p.level}/${p.room} · รหัส ${p.studentId}`) : "ยังไม่ได้สมัคร กรอกข้อมูลที่เมนู ข้อมูลของฉัน";
  show($("#hReg"), role !== "admin");
  const r = $("#hReg");
  if (!profile) { r.className = "chip bad"; r.textContent = "ยังไม่ได้สมัคร"; }
  else if (!myStudent) { r.className = "chip warn"; r.textContent = "รอลงทะเบียนใบหน้า"; }
  else { r.className = "chip ok"; r.textContent = "ลงทะเบียนใบหน้าแล้ว"; }
  const t = $("#hToday"); t.className = "chip"; t.textContent = myStudent ? "วันนี้ ยังไม่สแกน" : "";
  show(t, !!myStudent && role !== "admin");
  const card = (k, ti, d) => `<button class="mcard" data-go="${k}"><span class="mi"><svg class="i" viewBox="0 0 24 24">${IC[k]}</svg></span><span><b>${ti}</b><br><small>${d}</small></span></button>`;
  const aud = role === "admin" ? "a" : "u";
  const html = MENU.filter(m => m[3].includes(aud)).map(m => card(m[0], m[1], m[0] === "stats" && isStaff() ? "สถิติ และบันทึกสถานะ (ลา/กิจกรรม)" : m[2])).join("");
  $("#hMenu").innerHTML = html;
  $$("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
  if (role !== "admin") loadMyHistory();
  if (myStudent && role !== "admin") {
    try {
      const ex = await getDoc(doc(db, "scans", `${todayStr()}_${myStudent.studentId}`));
      if (ex.exists()) { const d = ex.data().ts?.toDate?.(); t.className = "chip ok"; t.textContent = `วันนี้สแกนแล้ว ${d ? timeTH(d) : ""}`; }
    } catch (e) { }
  }
}

/* ---------------- Camera & models ---------------- */
let stream = null;
let regFacing = "user", scanFacing = "user";
const facingName = f => f === "user" ? "กล้องหน้า" : "กล้องหลัง";
async function startCam(video, facing = "user") {
  stopCam();
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }, audio: false });
  video.classList.toggle("back", facing === "environment");
  video.srcObject = stream;
  await video.play();
}
function stopCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
let modelsPromise = null;
function ensureModels() {
  if (modelsReady) return Promise.resolve();
  if (!modelsPromise) {
    modelsPromise = (async () => {
      try { await faceapi.tf.ready(); } catch (e) { }
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]);
      modelsReady = true;
      // อุ่นเครื่อง: รันหนึ่งรอบให้ WebGL คอมไพล์เชเดอร์ล่วงหน้า ครั้งแรกที่สแกนจริงจะเร็วขึ้น
      try { const c = document.createElement("canvas"); c.width = c.height = 160; await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptor(); } catch (e) { }
    })().catch(e => { modelsPromise = null; throw e; });
  }
  return modelsPromise;
}
const detOpt = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
const scanOpt = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
function setStatus(el, text, cls = "") { el.textContent = text; el.className = "status " + cls; }

/* ---------------- Geolocation + geofence ---------------- */
let watchId = null, lastPos = null;
function setGps(cls, text) { const c = $("#gpsChip"); c.className = "chip dot " + cls; c.textContent = text; }
function startGps() {
  if (!navigator.geolocation) { setGps("bad", "อุปกรณ์ไม่รองรับ GPS"); return; }
  watchId = navigator.geolocation.watchPosition(
    p => { lastPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now(), fix: p.timestamp }; refreshGps(); },
    () => { lastPos = null; setGps("bad", "ไม่ได้รับสิทธิ์หรือหาตำแหน่งไม่ได้"); },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
}
function stopGps() { if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; }
function haversine(a, b) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function pointInPoly(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].lng, yi = pts[i].lat, xj = pts[j].lng, yj = pts[j].lat;
    if (((yi > p.lat) !== (yj > p.lat)) && (p.lng < (xj - xi) * (p.lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function checkZone(p) {
  if (!geofence.enabled) return { ok: true, zone: "(ไม่บังคับ)" };
  for (const z of geofence.zones || []) {
    if (z.type === "circle" && haversine(p, z.center) <= z.radius) return { ok: true, zone: z.name };
    if (z.type === "polygon" && pointInPoly(p, z.points)) return { ok: true, zone: z.name };
  }
  return { ok: false };
}
function refreshGps() {
  if (!lastPos) return;
  if (!geofence.enabled) return setGps("warn", `ไม่บังคับขอบเขต (±${Math.round(lastPos.acc)} ม.)`);
  if (lastPos.acc > geofence.maxAccuracy) return setGps("warn", `GPS ไม่แม่น ±${Math.round(lastPos.acc)} ม.`);
  const r = checkZone(lastPos);
  setGps(r.ok ? "ok" : "bad", r.ok ? `อยู่ในโซน: ${r.zone}` : "อยู่นอกขอบเขต");
}

/* ---------------- Scan (สแกนใบหน้าตัวเอง) ---------------- */
let scanning = false, busy = false, streak = 0;
let tFace = 0, misses = 0, lastSeen = 0;
let scanMode = "in";
let READY = "พร้อมสแกนเข้าเรียน มองกล้องตรง ๆ";
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function setScanMode(m) {
  scanMode = m;
  READY = m === "out" ? `พร้อมสแกนกลับบ้าน (หลัง ${geofence.outTime || "15:55"} น.)` : "พร้อมสแกนเข้าเรียน มองกล้องตรง ๆ";
  if (scanning && !busy) setStatus($("#scanStatus"), READY);
}
function faceChip() {
  const c = $("#faceChip");
  if (!profile) { c.className = "chip bad"; c.textContent = "ยังไม่ได้สมัคร"; }
  else if (!myStudent) { c.className = "chip warn"; c.textContent = "รอผู้ดูแลลงทะเบียนใบหน้า"; }
  else { c.className = "chip ok"; c.textContent = "ลงทะเบียนใบหน้าแล้ว"; }
}
async function startScan() {
  const st = $("#scanStatus");
  faceChip();
  setScanMode(nowMin() >= outMin() ? "out" : "in");
  if (!profile) return setStatus(st, 'ยังไม่ได้สมัคร\nไปที่เมนู "ข้อมูลฉัน" เพื่อกรอกข้อมูล', "warn");
  if (!myStudent) return setStatus(st, "รอผู้ดูแลลงทะเบียนใบหน้าให้\nนำมือถือไปติดต่อผู้ดูแล", "warn");
  scanning = true; busy = false; streak = 0;
  setStatus(st, "กำลังโหลดโมเดลใบหน้า...");
  try { await ensureModels(); await startCam($("#scanVideo"), scanFacing); }
  catch (e) { scanning = false; return setStatus(st, "เปิดกล้องไม่ได้: " + e.message, "bad"); }
  if (!scanning) return;
  startGps();
  setStatus(st, READY);
  loop();
}
function stopScan() { scanning = false; stopGps(); }
$("#btnReload").onclick = async () => { await loadData(); go(currentTabName()); };
function currentTabName() { return ALL_TABS.find(t => !$("#tab-" + t).classList.contains("hidden")) || "scan"; }

function ownDistance(desc) {
  let best = 9;
  for (const d of myStudent._d) best = Math.min(best, faceapi.euclideanDistance(desc, d));
  return best;
}
async function loop() {
  if (!scanning) return;
  const t0 = performance.now();
  const st = $("#scanStatus"), v = $("#scanVideo");
  { const auto = nowMin() >= outMin() ? "out" : "in"; if (auto !== scanMode && !busy) setScanMode(auto); }
  if (!busy && !document.hidden && v.readyState >= 2 && v.videoWidth) {
    try {
      const det = await faceapi.detectSingleFace(v, scanOpt).withFaceLandmarks().withFaceDescriptor();
      if (!scanning) return;
      if (!det) { streak = 0; setStatus(st, READY); if (tFace && performance.now() - lastSeen > 4000) { tFace = 0; misses = 0; } }
      else {
        lastSeen = performance.now(); if (!tFace) tFace = lastSeen;
        const dist = ownDistance(det.descriptor);
        if (dist < MATCH_THRESHOLD) {
          streak++;
          if (streak >= STREAK_NEEDED) { busy = true; await handleMatch(dist); streak = 0; busy = false; }
          else setStatus(st, "กำลังยืนยันตัวตน...", "warn");
        } else { streak = 0; misses++; setStatus(st, "ใบหน้าไม่ตรงกับบัญชีนี้", "bad"); }
      }
    } catch (e) { console.error(e); }
  }
  // ถ่วงเวลาให้ครบรอบละ ~120 มิลลิวินาที (เร็วกว่าเดิม 350) แต่ไม่ให้เครื่องช้าค้าง
  const spent = performance.now() - t0;
  setTimeout(loop, document.hidden ? 500 : Math.max(10, 120 - spent));
}
// ส่งสำเนาไป Google Sheets ผ่าน Apps Script (ไม่รอผล ไม่กระทบการบันทึกหลักที่ Firebase)
function sheetLog(name, pos) {
  if (!GAS_API_URL) return;
  try {
    fetch(GAS_API_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "logAttendance", name, lat: pos?.lat ?? null, lng: pos?.lng ?? null }) }).catch(() => { });
  } catch (e) { }
}
function askConfirm(s, dist, out = false) {
  return new Promise(res => {
    setAvatar($("#cAvatar"), s.photo, s.firstName);
    $("#cName").textContent = `${s.firstName} ${s.lastName}`;
    $("#cInfo").textContent = kindOf(s) === "teacher" ? `${lr(s)} · รหัส ${s.studentId}` : `ระดับชั้น ${s.level}/${s.room} · รหัส ${s.studentId}`;
    $("#cTime").textContent = (out ? "เวลากลับบ้าน " : "เวลาเข้าเรียน ") + timeTH(new Date());
    $("#btnConfirm").textContent = out ? "ยืนยันกลับบ้าน" : "ยืนยันเข้าเรียน";
    $("#cScore").textContent = `ความเหมือน ${((1 - dist) * 100).toFixed(1)}%`;
    show($("#confirmModal"), true);
    const done = v => { show($("#confirmModal"), false); res(v); };
    $("#btnConfirm").onclick = () => done(true);
    $("#btnNotMe").onclick = () => done(false);
  });
}
async function handleMatch(dist) {
  const st = $("#scanStatus"), s = myStudent;
  const name = `${s.firstName} ${s.lastName}`;
  const out = nowMin() >= outMin();
  const scanMs = tFace ? Math.round(performance.now() - tFace) : null, missN = misses; tFace = 0; misses = 0;
  let pos = lastPos;
  if (geofence.enabled && (!pos || Date.now() - pos.t > 20000 || (pos.fix && Date.now() - pos.fix > 30000))) {
    setStatus(st, "กำลังหาตำแหน่ง...", "warn");
    pos = await new Promise(res => navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now(), fix: p.timestamp }), () => res(null), { enableHighAccuracy: true, timeout: 10000 }));
  }
  let zoneName = "(ไม่บังคับ)";
  if (geofence.enabled) {
    if (!pos) { setStatus(st, `${name}\nไม่ได้ตำแหน่ง GPS`, "bad"); await sleep(3000); return; }
    if (pos.acc > geofence.maxAccuracy) { setStatus(st, `${name}\nGPS ไม่แม่นพอ (±${Math.round(pos.acc)} ม.)`, "bad"); await sleep(3000); return; }
    const z = checkZone(pos);
    if (!z.ok) { setStatus(st, `${name}\nอยู่นอกขอบเขตที่กำหนด`, "bad"); await sleep(3500); return; }
    zoneName = z.zone;
    if (!(pos.acc > 0)) { setStatus(st, `${name}\nข้อมูลตำแหน่งผิดปกติ ลองใหม่อีกครั้ง`, "bad"); await sleep(3000); return; }
  }
  // ธงตรวจสอบ (ไม่บล็อก แต่บันทึกให้ผู้ดูแลเห็น): พิกัดกลมผิดปกติ / ตำแหน่งเก่า
  const flags = [];
  if (pos) {
    if (!(pos.acc > 0) || pos.acc < 1) flags.push("acc0");
    if (String(pos.lat).split(".")[1]?.length <= 4 && String(pos.lng).split(".")[1]?.length <= 4) flags.push("round");
    if (pos.fix && Math.abs(pos.t - pos.fix) > 30000) flags.push("stale");
  }
  const date = todayStr();
  const ref = doc(db, out ? "checkouts" : "scans", `${date}_${s.studentId}`);
  try {
    const ex = await getDoc(ref);
    if (ex.exists()) {
      const t = ex.data().ts?.toDate?.();
      setStatus(st, `${name}\n${out ? "สแกนกลับบ้านแล้วเมื่อ" : "สแกนแล้วเมื่อ"} ${t ? timeTH(t) : "-"}`, "warn");
    } else {
      if (!(await askConfirm(s, dist, out))) { setStatus(st, "ยกเลิกการสแกน", "warn"); await sleep(2000); if (scanning) setStatus(st, READY); return; }
      await setDoc(ref, {
        studentId: s.studentId, firstName: s.firstName, lastName: s.lastName, level: s.level, room: s.room, email: mail, kind: kindOf(s),
        date, ts: serverTimestamp(), zone: zoneName,
        lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracy: pos ? Math.round(pos.acc) : null,
        confidence: +(1 - dist).toFixed(3), by: me.uid,
        devTs: Date.now(), flags: flags.join(","), scanMs, miss: missN
      });
      sheetLog(`${name} (${lr(s)}, ${s.studentId})${out ? " - กลับบ้าน" : ""}`, pos);
      setStatus(st, `${name}\n${lr(s)} ${out ? "กลับบ้านแล้ว" : "เข้าโรงเรียนแล้ว"}`, "ok");
    }
  } catch (e) { setStatus(st, "บันทึกไม่สำเร็จ: " + e.message, "bad"); }
  await sleep(3500);
  if (scanning) setStatus(st, READY);
}

/* ---------------- ข้อมูลของฉัน ---------------- */
function renderMe() {
  const p = profile || {};
  $("#mId").value = (p.studentId || "").replace(/^T-/, ""); $("#mFirst").value = p.firstName || ""; $("#mLast").value = p.lastName || "";
  $("#mLevel").value = p.level || ""; $("#mRoom").value = p.room || ""; $("#mConsent").checked = !!p.consent;
  const locked = !!p.locked;
  const tch = role === "teacher";
  $("#lblMId").textContent = tch ? "รหัสบุคลากร" : "รหัสประจำตัวนักเรียน";
  $("#lblMLevel").textContent = tch ? "ตำแหน่ง" : "ชั้น";
  $("#lblMRoom").textContent = tch ? "ฝ่าย/กลุ่มสาระ (ไม่บังคับ)" : "ห้อง";
  $("#meTitle").textContent = tch ? "ข้อมูลครู-เจ้าหน้าที่" : "ข้อมูลนักเรียน";
  if (tch) $("#mLevel").removeAttribute("list"); else $("#mLevel").setAttribute("list", "levels");
  ["mId", "mFirst", "mLast", "mLevel", "mRoom", "mConsent"].forEach(i => $("#" + i).disabled = locked);
  $("#btnSaveMe").disabled = locked;
  const chip = $("#meChip");
  if (!profile) { chip.className = "chip bad"; chip.textContent = "ยังไม่ได้สมัคร"; $("#meMsg").textContent = "กรอกข้อมูลให้ครบแล้วกดบันทึก จากนั้นนำมือถือไปให้ผู้ดูแลลงทะเบียนใบหน้า"; }
  else if (!myStudent) { chip.className = "chip warn"; chip.textContent = "รอผู้ดูแลลงทะเบียนใบหน้า"; $("#meMsg").textContent = "สมัครแล้ว ให้ผู้ดูแลลงทะเบียนใบหน้าให้ที่เครื่องของผู้ดูแล (ยังแก้ไขข้อมูลได้จนกว่าจะลงทะเบียนใบหน้า)"; }
  else { chip.className = "chip ok"; chip.textContent = "ลงทะเบียนใบหน้าแล้ว"; $("#meMsg").textContent = "ข้อมูลถูกล็อก หากต้องแก้ไขให้ติดต่อผู้ดูแล"; }
}
$("#btnSaveMe").onclick = async () => {
  let id = $("#mId").value.trim(); const first = $("#mFirst").value.trim(), last = $("#mLast").value.trim();
  const tch = role === "teacher";
  const level = $("#mLevel").value.trim(); let room = $("#mRoom").value.trim();
  if (tch && !room) room = "-";
  if (!id || !first || !last || !level || !room) return alert("กรอกข้อมูลให้ครบทุกช่อง");
  if (!/^[A-Za-z0-9ก-๙_-]+$/.test(id)) return alert("รหัสนักเรียนใช้ได้เฉพาะตัวอักษร ตัวเลข - _");
  if (tch && !id.startsWith("T-")) id = "T-" + id;
  if (!$("#mConsent").checked) return alert("ต้องยืนยันความยินยอมก่อน");
  const data = { email: mail, kind: tch ? "teacher" : "student", studentId: id, firstName: first, lastName: last, level, room, consent: true, faceRegistered: false, locked: false, updatedAt: serverTimestamp() };
  if (!profile) data.createdAt = serverTimestamp();
  try {
    show($("#mask"), true);
    await setDoc(doc(db, "profiles", mail), data, { merge: true });
    await loadData(); renderMe();
    alert("บันทึกข้อมูลแล้ว ให้ผู้ดูแลลงทะเบียนใบหน้าให้ต่อไป");
  } catch (e) { alert("บันทึกไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
};
async function loadMyHistory() {
  const box = $("#myHistory");
  try {
    const [snap, osnap] = await Promise.all([getDocs(query(collection(db, "scans"), where("email", "==", mail))), getDocs(query(collection(db, "checkouts"), where("email", "==", mail)))]);
    const outBy = new Map(osnap.docs.map(d => [d.data().date, d.data()]));
    const rows = snap.docs.map(d => d.data()).sort((x, y) => y.date.localeCompare(x.date));
    const mon = todayStr().slice(0, 7);
    const stat = `เดือนนี้ ${rows.filter(r => r.date.startsWith(mon)).length} วัน · ทั้งหมด ${rows.length} วัน`;
    $("#hStat").textContent = stat;
    const cd = document.querySelector('[data-go="history"] small'); if (cd) cd.textContent = stat;
    box.innerHTML = rows.slice(0, 60).map(r => {
      const d = new Date(r.date + "T00:00:00").toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      const o = outBy.get(r.date);
      const map = r.lat != null ? ` · <a href="https://www.google.com/maps?q=${Number(r.lat)},${Number(r.lng)}" target="_blank" rel="noopener">แผนที่</a>` : "";
      return `<div class="rec"><b>${esc(d)}</b><span>เข้า ${r.ts?.toDate ? timeTH(r.ts.toDate()) : "-"}</span>${o?.ts?.toDate ? `<span>กลับ ${timeTH(o.ts.toDate())}</span>` : ""}<em>${esc(r.zone)}${map}</em></div>`;
    }).join("") || "ยังไม่มีประวัติการสแกน";
  } catch (e) { box.textContent = "โหลดประวัติไม่สำเร็จ"; }
}

/* ---------------- สถิติการมาเรียน ---------------- */
const thDate = s => new Date(s + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
const thMonth = s => new Date(s + "-01T00:00:00").toLocaleDateString("th-TH", { month: "long", year: "numeric" });
const hmToMin = hm => { const [h, m] = (hm || "").split(":").map(Number); return h * 60 + (m || 0); };
const isHoliday = ds => (geofence.holidays || []).some(h => h.date === ds);
const isOffDay = ds => { const d = new Date(ds + "T00:00:00").getDay(); return d === 0 || d === 6 || isHoliday(ds); };
const lateMin = () => hmToMin(geofence.lateTime || "08:00");
const outMin = () => hmToMin(geofence.outTime || "15:55");
const isLate = r => { const d = r.ts?.toDate?.(); return d ? (d.getHours() * 60 + d.getMinutes()) > lateMin() : false; };
const dateCut = date => { const d = new Date(date + "T00:00:00"); d.setMinutes(lateMin(), 59, 999); return d; };
const ST = {
  ontime: ["มาเช้า", "#34d399"], late: ["มาสาย", "#fbbf24"], absent: ["ขาดเรียน / ยังไม่สแกน", "#f87171"],
  sick: ["ลาป่วย", "#22d3ee"], leave: ["ลากิจ", "#a78bfa"], activity: ["กิจกรรม", "#60a5fa"]
};
const KEYS = Object.keys(ST);
const MARKS = { present: "มาเรียน (ครูบันทึก)", late: "มาสาย (ครูบันทึก)", sick: "ลาป่วย", leave: "ลากิจ", activity: "กิจกรรม", special: "สายกรณีพิเศษ" };
const emptyC = () => ({ ontime: 0, late: 0, absent: 0, sick: 0, leave: 0, activity: 0 });
// สายกรณีพิเศษ: ครูต้องบันทึกก่อนเวลามาสายของวันนั้น จึงจะนับว่ามาเช้าเมื่อสแกนหลังเวลา
function validSpecial(mark) { try { return mark?.status === "special" && !!mark.ts?.toDate && mark.ts.toDate() <= dateCut(mark.date); } catch (e) { return false; } }
function classify(scan, mark) {
  if (scan) { const late = isLate(scan), sp = late && validSpecial(mark); return { k: late && !sp ? "late" : "ontime", special: sp }; }
  if (mark && ["sick", "leave", "activity"].includes(mark.status)) return { k: mark.status, special: false };
  if (mark && mark.status === "present") return { k: "ontime", special: false, manual: true };
  if (mark && mark.status === "late") return { k: "late", special: false, manual: true };
  return { k: "absent", special: false };
}
function donut(parts, center) {
  const tot = parts.reduce((x, p) => x + p.v, 0);
  let off = 25, c = "";
  if (!tot) c = '<circle cx="21" cy="21" r="15.9155" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="6"/>';
  else parts.forEach(p => {
    const pc = p.v / tot * 100; if (pc <= 0) return;
    c += `<circle cx="21" cy="21" r="15.9155" fill="none" stroke="${p.color}" stroke-width="6" stroke-dasharray="${pc} ${100 - pc}" stroke-dashoffset="${off}"/>`;
    off -= pc;
  });
  return `<svg viewBox="0 0 42 42">${c}<text x="21" y="20" text-anchor="middle" font-size="6.5" font-weight="700" fill="#eef1fb">${esc(center)}</text><text x="21" y="26.5" text-anchor="middle" font-size="2.8" fill="#9aa3c0">มาเรียน</text></svg>`;
}
function fillSel(sel, arr, cur, all) {
  sel.innerHTML = `<option value="">${all}</option>` + arr.map(v => `<option>${esc(v)}</option>`).join("");
  sel.value = arr.includes(cur) ? cur : "";
}
function drawStats(title, c, special) {
  const tot = KEYS.reduce((x, k) => x + c[k], 0);
  $("#statTitle").textContent = title;
  $("#statBody").innerHTML = KEYS.map(k => `<tr><td><span class="sdot" style="background:${ST[k][1]}"></span> ${ST[k][0]}</td><td>${c[k].toLocaleString()}</td><td>${tot ? (c[k] / tot * 100).toFixed(2) : "0.00"} %</td></tr>`).join("")
    + `<tr><td class="muted">สายกรณีพิเศษ (นับรวมอยู่ในมาเช้า)</td><td class="muted">${special}</td><td></td></tr>`
    + `<tr><td><b>รวม</b></td><td><b>${tot.toLocaleString()}</b></td><td></td></tr>`;
  const attended = c.ontime + c.late;
  $("#statDonut").innerHTML = donut(KEYS.map(k => ({ v: c[k], color: ST[k][1] })), tot ? (attended / tot * 100).toFixed(0) + "%" : "-");
  $("#statLegend").innerHTML = KEYS.map(k => `<div class="leg"><span class="sdot" style="background:${ST[k][1]}"></span>${ST[k][0]} <b>${c[k]}</b></div>`).join("");
}
async function monthData() {
  const mon = $("#repMonth").value || todayStr().slice(0, 7); $("#repMonth").value = mon;
  const kind = role === "admin" ? $("#statKind").value : "student";
  const lv = $("#statLevel").value, rm = $("#statRoom").value;
  const list = students.filter(s => kindOf(s) === kind && (!lv || s.level === lv) && (!rm || s.room === rm))
    .sort((x, y) => (x.level + x.room + x.studentId).localeCompare(y.level + y.room + y.studentId, "th", { numeric: true }));
  const q = c => getDocs(query(collection(db, c), where("date", ">=", `${mon}-01`), where("date", "<=", `${mon}-31`)));
  const [s1, s3] = await Promise.all([q("scans"), q("marks")]);
  const sc = new Map(s1.docs.map(d => [d.data().date + "_" + d.data().studentId, d.data()]));
  const mk = new Map(s3.docs.map(d => [d.data().date + "_" + d.data().studentId, d.data()]));
  const [y, m] = mon.split("-").map(Number), nd = new Date(y, m, 0).getDate(), today = todayStr();
  const CODE = { ontime: "ม", late: "ส", absent: "ข", sick: "ปว", leave: "กจ", activity: "กก" };
  const rows = list.map(s => {
    const cnt = emptyC(); const days = [];
    for (let d = 1; d <= nd; d++) {
      const ds = `${mon}-${String(d).padStart(2, "0")}`;
      if (ds > today) { days.push(""); continue; }
      const r = classify(sc.get(ds + "_" + s.studentId), mk.get(ds + "_" + s.studentId));
      if (r.k === "absent" && (isOffDay(ds) || ds === today)) { days.push(isOffDay(ds) ? "-" : ""); continue; }
      cnt[r.k]++; days.push(CODE[r.k] + (r.special ? "*" : ""));
    }
    const tot = cnt.ontime + cnt.late + cnt.absent + cnt.sick + cnt.leave + cnt.activity;
    return { s, days, cnt, pct: tot ? Math.round((cnt.ontime + cnt.late + cnt.activity) * 100 / tot) : 0 };
  });
  return { mon, nd, kind, lv, rm, rows };
}
$("#btnRepCsv").onclick = async () => {
  show($("#mask"), true);
  try {
    const R = await monthData();
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["รหัส", "ชื่อ", "นามสกุล", "ชั้น/ห้อง", ...Array.from({ length: R.nd }, (_, i) => i + 1), "มา", "สาย", "ขาด", "ลาป่วย", "ลากิจ", "กิจกรรม", "ร้อยละการมา"];
    const lines = [head, ...R.rows.map(r => [r.s.studentId, r.s.firstName, r.s.lastName, lr(r.s), ...r.days, r.cnt.ontime, r.cnt.late, r.cnt.absent, r.cnt.sick, r.cnt.leave, r.cnt.activity, r.pct])];
    lines.push([], ["หมายเหตุ: ม=มา ส=สาย ข=ขาด ปว=ลาป่วย กจ=ลากิจ กก=กิจกรรม *=สายกรณีพิเศษ -=วันหยุด"]);
    const blob = new Blob(["\ufeff" + lines.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const el = document.createElement("a"); el.href = URL.createObjectURL(blob); el.download = `report_${R.mon}.csv`; el.click();
  } catch (e) { alert("สร้างรายงานไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
};
$("#btnRepPrint").onclick = async () => {
  show($("#mask"), true);
  try {
    const R = await monthData();
    const th = Array.from({ length: R.nd }, (_, i) => `<th>${i + 1}</th>`).join("");
    const body = R.rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l">${esc(r.s.firstName)} ${esc(r.s.lastName)}</td><td>${esc(lr(r.s))}</td>${r.days.map(d => `<td>${esc(d)}</td>`).join("")}<td>${r.cnt.ontime}</td><td>${r.cnt.late}</td><td>${r.cnt.absent}</td><td>${r.cnt.sick + r.cnt.leave}</td><td>${r.cnt.activity}</td><td>${r.pct}%</td></tr>`).join("");
    const w = window.open("", "_blank");
    if (!w) { alert("เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง"); }
    else {
      w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>รายงานการมาเรียน ${esc(thMonth(R.mon))}</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:"Noto Sans Thai",Tahoma,sans-serif;font-size:11px;color:#000}h2{margin:0 0 4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #444;padding:2px 3px;text-align:center}td.l{text-align:left;white-space:nowrap}</style></head><body><h2>รายงานการมาเรียน${R.kind === "teacher" ? " (ครู-เจ้าหน้าที่)" : ""} ประจำเดือน ${esc(thMonth(R.mon))}</h2><div>${R.lv ? "ชั้น " + esc(R.lv) : "ทุกชั้น"}${R.rm ? " ห้อง " + esc(R.rm) : ""} · จำนวน ${R.rows.length} คน · ระบบทดลอง (โครงงาน IS)</div><table><thead><tr><th>ที่</th><th>ชื่อ-นามสกุล</th><th>ชั้น/ห้อง</th>${th}<th>มา</th><th>สาย</th><th>ขาด</th><th>ลา</th><th>กิจกรรม</th><th>ร้อยละ</th></tr></thead><tbody>${body}</tbody></table><p>ม=มา ส=สาย ข=ขาด ปว=ลาป่วย กจ=ลากิจ กก=กิจกรรม *=สายกรณีพิเศษ -=วันหยุด</p><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
      w.document.close();
    }
  } catch (e) { alert("สร้างรายงานไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
};
async function resetScan(s, date) {
  if (!s || !confirm(`ล้างการสแกนของ ${s.firstName} ${s.lastName} วันที่ ${thDate(date)} เพื่อให้สแกนใหม่?\n(ระบบจะบันทึกประวัติการแก้ไขไว้)`)) return;
  const id = `${date}_${s.studentId}`;
  try {
    const [a1, a2] = await Promise.all([getDoc(doc(db, "scans", id)), getDoc(doc(db, "checkouts", id))]);
    await addDoc(collection(db, "audit"), { action: "reset_scan", studentId: s.studentId, date, by: me.email, ts: serverTimestamp(),
      prevIn: a1.exists() ? (a1.data().ts?.toDate?.().toISOString() || "") : "", prevOut: a2.exists() ? (a2.data().ts?.toDate?.().toISOString() || "") : "" });
    if (a1.exists()) await deleteDoc(doc(db, "scans", id));
    if (a2.exists()) await deleteDoc(doc(db, "checkouts", id));
  } catch (e) { alert("ล้างการสแกนไม่สำเร็จ: " + e.message); }
  renderStats();
}
async function saveMark(s, date, status) {
  const id = `${date}_${s.studentId}`;
  try {
    if (!status) await deleteDoc(doc(db, "marks", id));
    else {
      if (status === "special" && new Date() > dateCut(date)) { alert(`สายกรณีพิเศษต้องบันทึกก่อน ${geofence.lateTime || "08:00"} น. ของวันนั้น`); return renderStats(); }
      await setDoc(doc(db, "marks", id), { date, studentId: s.studentId, email: s.email || "", status, by: me.email, ts: serverTimestamp() });
    }
  } catch (e) { alert("บันทึกสถานะไม่สำเร็จ: " + e.message); }
  renderStats();
}
const chipCls = { ontime: "ok", late: "warn", absent: "bad", sick: "pri", leave: "pri", activity: "pri" };
async function renderStats() {
  const staff = isStaff();
  show($("#statTCtl"), staff); show($("#statSCtl"), !staff); show($("#statListCard"), staff); show($("#statKindBox"), role === "admin");
  show($("#mask"), true);
  try {
    if (staff) {
      if (!$("#statDate").value) $("#statDate").value = todayStr();
      const date = $("#statDate").value;
      const kind = role === "admin" ? $("#statKind").value : "student";
      const pool = students.filter(s => kindOf(s) === kind);
      const levels = [...new Set(pool.map(s => s.level))].sort((x, y) => x.localeCompare(y, "th", { numeric: true }));
      fillSel($("#statLevel"), levels, $("#statLevel").value, "ทุกชั้น");
      const lv = $("#statLevel").value;
      const rooms = [...new Set(pool.filter(s => !lv || s.level === lv).map(s => s.room))].sort((x, y) => x.localeCompare(y, "th", { numeric: true }));
      fillSel($("#statRoom"), rooms, $("#statRoom").value, "ทุกห้อง");
      const rm = $("#statRoom").value;
      const q = c => getDocs(query(collection(db, c), where("date", "==", date)));
      const [s1, s2, s3] = await Promise.all([q("scans"), q("checkouts"), q("marks")]);
      const by = new Map(s1.docs.map(d => [d.data().studentId, d.data()]));
      const outBy = new Map(s2.docs.map(d => [d.data().studentId, d.data()]));
      const mk = new Map(s3.docs.map(d => [d.data().studentId, d.data()]));
      const list = pool.filter(s => (!lv || s.level === lv) && (!rm || s.room === rm))
        .sort((x, y) => (x.level + x.room + x.studentId).localeCompare(y.level + y.room + y.studentId, "th", { numeric: true }));
      const c = emptyC(); let sp = 0, outN = 0;
      const rows = list.map(s => {
        const sc = by.get(s.studentId), m = mk.get(s.studentId), o = outBy.get(s.studentId), r = classify(sc, m);
        if (r.k === "absent" && isOffDay(date)) r.off = true; else c[r.k]++;
        if (r.special) sp++; if (o) outN++;
        return { s, sc, m, o, r };
      });
      $("#statSub").textContent = `${kind === "teacher" ? "ครู-เจ้าหน้าที่" : "นักเรียน"}ที่ลงทะเบียนใบหน้าแล้ว ${list.length} คน · มาสายหลัง ${geofence.lateTime || "08:00"} น. · กลับบ้านแล้ว ${outN} คน`;
      drawStats(`สรุปสถิติมาเรียน${kind === "teacher" ? " (ครู-เจ้าหน้าที่)" : ""} ประจำวันที่ ${thDate(date)}`, c, sp);
      $("#statHint").textContent = `เลือกวันที่ย้อนหลังได้ · มาเรียน/มาสาย (ครูบันทึก) ใช้กับคนที่สแกนไม่ติด · ปุ่ม สแกนใหม่ ล้างการสแกนของวันนั้นเพื่อให้สแกนซ้ำ · ลาป่วย/ลากิจ/กิจกรรม ใช้กับคนที่ไม่ได้สแกน · สายกรณีพิเศษ ต้องบันทึกก่อน ${geofence.lateTime || "08:00"} น. ของวันนั้น เมื่อบันทึกแล้วหากสแกนหลังเวลานี้จะนับเป็นมาเช้า`;
      const tm = t => t?.ts?.toDate ? timeTH(t.ts.toDate()) : "";
      $("#statList").innerHTML = rows.slice(0, 400).map(({ s, sc, m, o, r }) => {
        let label = (r.k === "ontime" ? (r.special ? "มาเช้า (สายกรณีพิเศษ)" : "มาเช้า") : ST[r.k][0].split(" / ")[r.k === "absent" ? 1 : 0]) + (r.manual ? " (ครูบันทึก)" : "");
        if (r.off) label = "วันหยุด";
        const times = [sc ? "เข้า " + tm(sc) : "", o ? "กลับ " + tm(o) : "", m && m.status === "special" && !r.special ? "(สายกรณีพิเศษ บันทึกเลยเวลา)" : ""].filter(Boolean).join(" · ");
        const opts = [["", "ไม่ระบุ"], ...Object.entries(MARKS)].map(([v, t]) => `<option value="${v}"${(m?.status || "") === v ? " selected" : ""}>${t}</option>`).join("");
        return `<div class="nm"><div><b>${esc(s.firstName)} ${esc(s.lastName)}</b><div class="muted">${esc(lr(s))}${times ? " · " + esc(times) : ""}</div></div>
          <div class="row" style="flex-wrap:nowrap"><span class="chip ${r.off ? "pri" : chipCls[r.k]}">${esc(label)}</span><select data-mk="${esc(s.studentId)}" style="width:auto;padding:8px 10px">${opts}</select>${sc || o ? `<button class="ghost sm" data-rs="${esc(s.studentId)}">สแกนใหม่</button>` : ""}</div></div>`;
      }).join("") || '<div class="muted">ไม่มีนักเรียน</div>';
      $$("[data-mk]").forEach(sel => sel.onchange = () => saveMark(students.find(x => x.studentId === sel.dataset.mk), date, sel.value));
      $$("[data-rs]").forEach(b => b.onclick = () => resetScan(students.find(x => x.studentId === b.dataset.rs), date));
    } else {
      if (!$("#statMonth").value) $("#statMonth").value = todayStr().slice(0, 7);
      const mon = $("#statMonth").value, today = todayStr();
      const [y, m] = mon.split("-").map(Number);
      const [s1, s3] = await Promise.all([getDocs(query(collection(db, "scans"), where("email", "==", mail))), getDocs(query(collection(db, "marks"), where("email", "==", mail)))]);
      const by = new Map(s1.docs.map(d => [d.data().date, d.data()]));
      const mk = new Map(s3.docs.map(d => [d.data().date, d.data()]));
      let start = `${mon}-01`;
      const cr = myStudent?.createdAt?.toDate?.();
      if (cr) { const cs = cr.toLocaleDateString("en-CA"); if (cs > start) start = cs; }
      const c = emptyC(); let sp = 0;
      for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
        const ds = `${mon}-${String(d).padStart(2, "0")}`;
        if (ds < start || ds > today) continue;
        const sc = by.get(ds), mm = mk.get(ds), wd = new Date(y, m - 1, d).getDay();
        const r = classify(sc, mm);
        if (r.k !== "absent") { c[r.k]++; if (r.special) sp++; }
        else if (ds < today && wd !== 0 && wd !== 6 && !isHoliday(ds)) c.absent++;
      }
      $("#statSub").textContent = myStudent ? `นับวันจันทร์-ศุกร์ ไม่รวมวันหยุดที่ผู้ดูแลกำหนด · มาสายหลัง ${geofence.lateTime || "08:00"} น.` : "ยังไม่ได้ลงทะเบียนใบหน้า จึงยังไม่มีสถิติ";
      drawStats(`สรุปสถิติมาเรียนของฉัน ประจำเดือน ${thMonth(mon)}`, c, sp);
    }
  } catch (e) { alert("โหลดสถิติไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
}
["statDate", "statKind", "statLevel", "statRoom", "statMonth"].forEach(i => $("#" + i).onchange = renderStats);
$("#btnStatBack").onclick = () => go("home");

/* ---------------- ลงทะเบียนใบหน้า (ผู้ดูแล) ---------------- */
let pendingDescs = null, pendingPhoto = null, editing = false;
function renderPending() {
  $("#pendCount").textContent = `${pending.length} คน`;
  $("#pendList").innerHTML = pending.map(p => `<div class="zrow"><div><b>${esc(p.firstName)} ${esc(p.lastName)}</b><div class="muted">${kindOf(p) === "teacher" ? "ครู-เจ้าหน้าที่ · " : ""}${esc(lr(p))} · รหัส ${esc(p.studentId)} · ${esc(p.id)}</div></div>
    <button class="sm" data-pick="${esc(p.id)}">ลงทะเบียนใบหน้า</button></div>`).join("") || '<div class="muted">ไม่มีรายการรอ</div>';
  $$("[data-pick]").forEach(b => b.onclick = () => {
    const p = pending.find(x => x.id === b.dataset.pick); if (!p) return;
    clearForm();
    $("#fKind").value = kindOf(p); updateKindLabels();
    $("#fEmail").value = p.id; $("#fId").value = p.studentId.replace(/^T-/, ""); $("#fFirst").value = p.firstName; $("#fLast").value = p.lastName;
    $("#fLevel").value = p.level; $("#fRoom").value = p.room; $("#fConsent").checked = !!p.consent;
    setStatus($("#regStatus"), `ให้ ${p.firstName} มองกล้อง แล้วกด "ถ่ายใบหน้า"`);
    window.scrollTo({ top: $("#fEmail").getBoundingClientRect().top + scrollY - 140, behavior: "smooth" });
  });
}
async function startRegCam() {
  const st = $("#regStatus");
  try { setStatus(st, "กำลังเตรียมกล้อง..."); await ensureModels(); await startCam($("#regVideo"), regFacing); setStatus(st, pendingDescs ? "ถ่ายใบหน้าแล้ว พร้อมบันทึก" : 'กดปุ่ม "ถ่ายใบหน้า" เพื่อเริ่ม'); }
  catch (e) { setStatus(st, "เปิดกล้องไม่ได้: " + e.message, "bad"); }
}
$("#btnCapture").onclick = async () => {
  const st = $("#regStatus"), btn = $("#btnCapture");
  if (!modelsReady || !stream) return;
  btn.disabled = true; pendingDescs = null; pendingPhoto = null; show($("#photoPrevBox"), false);
  let firstPhoto = null;
  const prompts = ["มองตรง", "หันซ้ายเล็กน้อย", "หันขวาเล็กน้อย"];
  setStatus(st, `ภาพที่ 1/3: ${prompts[0]}`, "warn"); await sleep(900);
  const samples = []; let tries = 0;
  while (samples.length < 3 && tries < 60) {
    tries++;
    const dets = await faceapi.detectAllFaces($("#regVideo"), detOpt()).withFaceLandmarks().withFaceDescriptors();
    if (dets.length === 1 && dets[0].detection.score > 0.7) {
      if (samples.length === 0) firstPhoto = grabPhoto($("#regVideo"), dets[0].detection.box, regFacing === "user");
      samples.push({ v: Array.from(dets[0].descriptor).map(x => +x.toFixed(4)) });
      setStatus(st, samples.length < 3 ? `ถ่ายแล้ว ${samples.length}/3\nต่อไป: ${prompts[samples.length]}` : "ถ่ายครบแล้ว", "warn");
      await sleep(1800);
    } else {
      setStatus(st, dets.length > 1 ? "พบหลายใบหน้า ให้เหลือ 1 คน" : "ไม่พบใบหน้าชัดเจน มองกล้องตรง ๆ", "bad");
      await sleep(300);
    }
  }
  btn.disabled = false;
  if (samples.length < 3) return setStatus(st, "ถ่ายไม่สำเร็จ ลองใหม่อีกครั้ง", "bad");
  pendingDescs = samples; pendingPhoto = firstPhoto;
  if (pendingPhoto) { setAvatar($("#photoPrev"), pendingPhoto); show($("#photoPrevBox"), true); }
  setStatus(st, 'ถ่ายใบหน้าครบ 3 ภาพ กด "บันทึก"', "ok");
};
function clearForm() {
  ["fEmail", "fId", "fFirst", "fLast", "fLevel", "fRoom"].forEach(i => $("#" + i).value = "");
  $("#fConsent").checked = false; $("#fId").disabled = false; $("#fEmail").disabled = false;
  $("#fKind").value = "student"; updateKindLabels();
  pendingDescs = null; pendingPhoto = null; show($("#photoPrevBox"), false); editing = false; $("#regTitle").textContent = "ลงทะเบียนใบหน้า";
  setStatus($("#regStatus"), 'กดปุ่ม "ถ่ายใบหน้า" เพื่อเริ่ม');
}
$("#btnClearForm").onclick = clearForm;
function updateKindLabels() {
  const t = $("#fKind").value === "teacher";
  $("#lblFId").textContent = t ? "รหัสบุคลากร" : "รหัสประจำตัวนักเรียน";
  $("#lblFLevel").textContent = t ? "ตำแหน่ง" : "ชั้น";
  $("#lblFRoom").textContent = t ? "ฝ่าย/กลุ่มสาระ (ไม่บังคับ)" : "ห้อง";
  if (t) $("#fLevel").removeAttribute("list"); else $("#fLevel").setAttribute("list", "levels");
}
$("#fKind").onchange = updateKindLabels;
$("#btnHistBack").onclick = () => go("home");
$("#btnFlipReg").onclick = async () => {
  regFacing = regFacing === "user" ? "environment" : "user";
  $("#btnFlipReg").textContent = regFacing === "user" ? "สลับเป็นกล้องหลัง" : "สลับเป็นกล้องหน้า";
  pendingDescs = null; pendingPhoto = null; show($("#photoPrevBox"), false);
  await startRegCam();
};
$("#btnFlipScan").onclick = async () => {
  scanFacing = scanFacing === "user" ? "environment" : "user";
  $("#btnFlipScan").textContent = scanFacing === "user" ? "สลับเป็นกล้องหลัง" : "สลับเป็นกล้องหน้า";
  try { await startCam($("#scanVideo"), scanFacing); } catch (e) { setStatus($("#scanStatus"), "เปิดกล้องไม่ได้: " + e.message, "bad"); }
};
$("#btnSaveStudent").onclick = async () => {
  const email = $("#fEmail").value.trim().toLowerCase();
  const isT = $("#fKind").value === "teacher";
  let id = $("#fId").value.trim(); const first = $("#fFirst").value.trim(), last = $("#fLast").value.trim();
  const level = $("#fLevel").value.trim(); let room = $("#fRoom").value.trim();
  if (isT && !room) room = "-";
  if (!email || !id || !first || !last || !level || !room) return alert("กรอกข้อมูลให้ครบทุกช่อง");
  if (!email.endsWith("@" + SCHOOL_DOMAIN)) return alert(`อีเมลต้องเป็น @${SCHOOL_DOMAIN}`);
  if (!/^[A-Za-z0-9ก-๙_-]+$/.test(id)) return alert("รหัสนักเรียนใช้ได้เฉพาะตัวอักษร ตัวเลข - _");
  if (isT && !id.startsWith("T-")) id = "T-" + id;
  if (!$("#fConsent").checked) return alert("ต้องยืนยันว่าได้รับความยินยอมแล้ว");
  const old = students.find(s => s.studentId === id);
  if (!old && !pendingDescs) return alert("นักเรียนใหม่ต้องถ่ายใบหน้าก่อน");
  if (students.some(s => s.email === email && s.studentId !== id)) return alert("อีเมลนี้ผูกกับนักเรียนคนอื่นแล้ว");
  if (old && !editing && !confirm(`รหัส ${id} มีอยู่แล้ว (${old.firstName}) ต้องการเขียนทับหรือไม่?`)) return;
  if (pendingDescs) {
    const probe = Float32Array.from(pendingDescs[0].v);
    for (const s of students) if (s.studentId !== id) for (const d of s._d)
      if (faceapi.euclideanDistance(probe, d) < 0.4 && !confirm(`ใบหน้านี้คล้ายกับ ${s.firstName} ${s.lastName} (${s.studentId}) มาก บันทึกต่อหรือไม่?`)) return;
  }
  const data = { kind: isT ? "teacher" : "student", studentId: id, email, firstName: first, lastName: last, level, room, fullName: `${first} ${last}`, consent: true, updatedAt: serverTimestamp(), updatedBy: me.email };
  if (!old) data.createdAt = serverTimestamp();
  if (pendingDescs) { data.descriptors = pendingDescs; if (pendingPhoto) data.photo = pendingPhoto; }
  try {
    show($("#mask"), true);
    await setDoc(doc(db, "students", id), data, { merge: true });
    await setDoc(doc(db, "profiles", email), { email, kind: isT ? "teacher" : "student", studentId: id, firstName: first, lastName: last, level, room, consent: true, faceRegistered: true, locked: true, updatedAt: serverTimestamp() }, { merge: true });
    await loadData();
    clearForm(); renderPending();
    setStatus($("#regStatus"), `บันทึก ${first} ${last} เรียบร้อย`, "ok");
  } catch (e) { alert("บันทึกไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
};

/* ---------------- Students list (ผู้ดูแล) ---------------- */
$("#stuSearch").oninput = renderStudents;
$("#stuKind").onchange = renderStudents;
function renderStudents() {
  const q = $("#stuSearch").value.trim().toLowerCase();
  const sk = $("#stuKind").value;
  const list = students.filter(s => (!sk || kindOf(s) === sk) && (!q || `${s.studentId} ${s.firstName} ${s.lastName} ${s.level} ${s.room} ${s.email || ""}`.toLowerCase().includes(q)))
    .sort((a, b) => (a.level + a.room + a.studentId).localeCompare(b.level + b.room + b.studentId, "th"));
  $("#stuCount").textContent = `${list.length} / ${students.length} คน`;
  $("#stuBody").innerHTML = list.map(s => `<tr>
    <td>${s.photo ? `<img src="${esc(s.photo)}" alt="" style="width:30px;height:30px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:8px">` : ""}${esc(s.studentId)}</td><td>${esc(s.firstName)} ${esc(s.lastName)}</td><td>${esc(lr(s))}</td><td class="muted">${esc(s.email || "-")}</td>
    <td><div class="row" style="flex-wrap:nowrap"><button class="ghost sm" data-edit="${esc(s.studentId)}">แก้ไข</button><button class="danger" data-del="${esc(s.studentId)}">ลบ</button></div></td></tr>`).join("") || `<tr><td colspan="5" class="muted">ไม่พบข้อมูล</td></tr>`;
  $$("[data-edit]").forEach(b => b.onclick = () => {
    const s = students.find(x => x.studentId === b.dataset.edit); if (!s) return;
    go("register");
    $("#fKind").value = kindOf(s); updateKindLabels();
    $("#fEmail").value = s.email || ""; $("#fId").value = s.studentId.replace(/^T-/, ""); $("#fId").disabled = true; $("#fFirst").value = s.firstName; $("#fLast").value = s.lastName;
    $("#fLevel").value = s.level; $("#fRoom").value = s.room; $("#fConsent").checked = !!s.consent;
    editing = true; pendingDescs = null; $("#regTitle").textContent = `แก้ไข: ${s.firstName} ${s.lastName}`;
    setStatus($("#regStatus"), 'แก้ข้อมูลแล้วกด "บันทึก" (ถ่ายใบหน้าใหม่เฉพาะเมื่อต้องการเปลี่ยน)');
  });
  $$("[data-del]").forEach(b => b.onclick = async () => {
    const s = students.find(x => x.studentId === b.dataset.del);
    if (!confirm(`ลบ ${s.firstName} ${s.lastName} (${s.studentId}) และข้อมูลใบหน้า?`)) return;
    await deleteDoc(doc(db, "students", s.studentId));
    if (s.email) { try { await setDoc(doc(db, "profiles", s.email), { faceRegistered: false, locked: false }, { merge: true }); } catch (e) { } }
    await loadData(); renderStudents();
  });
}

/* ---------------- Zone editor (Leaflet + OpenStreetMap) ---------------- */
let map = null, mode = "circle", dCenter = null, dPts = [], dShapes = [], savedShapes = [], mapLoading = null;
function loadMap() {
  if (window.L) return Promise.resolve();
  if (mapLoading) return mapLoading;
  mapLoading = new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    const sc = document.createElement("script"); sc.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; sc.onload = res;
    sc.onerror = () => { mapLoading = null; rej(new Error("โหลดแผนที่ไม่สำเร็จ ตรวจอินเทอร์เน็ต")); };
    document.head.appendChild(sc);
  });
  return mapLoading;
}
async function initZone() {
  try { await loadMap(); } catch (e) { return alert(e.message); }
  if (!map) {
    const first = geofence.zones?.[0];
    const c = first ? (first.center || first.points[0]) : { lat: 13.7563, lng: 100.5018 };
    map = L.map("map").setView([c.lat, c.lng], first ? 17 : 12);
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 18, attribution: "Imagery &copy; Esri" });
    const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" });
    sat.addTo(map);
    L.control.layers({ "ภาพดาวเทียม": sat, "แผนที่ถนน": street }).addTo(map);
    map.on("click", e => {
      const p = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (mode === "circle") dCenter = p; else dPts.push(p);
      drawDraft();
    });
  }
  setTimeout(() => map.invalidateSize(), 50);
  $("#zEnabled").checked = !!geofence.enabled;
  $("#zAcc").value = geofence.maxAccuracy ?? 100;
  $("#zLate").value = geofence.lateTime || "08:00";
  $("#zOut").value = geofence.outTime || "15:55";
  renderHol(); drawSaved(); drawDraft();
}
function setMode(m) {
  mode = m; dCenter = null; dPts = [];
  $("#mCircle").classList.toggle("active", m === "circle");
  $("#mPoly").classList.toggle("active", m === "polygon");
  show($("#radiusBox"), m === "circle");
  drawDraft();
}
$("#mCircle").onclick = () => setMode("circle");
$("#mPoly").onclick = () => setMode("polygon");
$("#zRadius").oninput = drawDraft;
$("#btnUndoPt").onclick = () => { if (mode === "polygon") dPts.pop(); else dCenter = null; drawDraft(); };
$("#btnClearDraft").onclick = () => { dCenter = null; dPts = []; drawDraft(); };
function drawDraft() {
  if (!map) return;
  dShapes.forEach(x => x.remove()); dShapes = [];
  const style = { color: "#f59e0b", fillColor: "#f59e0b", fillOpacity: 0.25, weight: 2, interactive: false };
  const dot = p => L.circleMarker([p.lat, p.lng], { radius: 6, color: "#f59e0b", fillColor: "#ffffff", fillOpacity: 1, weight: 2, interactive: false }).addTo(map);
  if (mode === "circle" && dCenter) {
    dShapes.push(L.circle([dCenter.lat, dCenter.lng], { ...style, radius: +$("#zRadius").value || 100 }).addTo(map), dot(dCenter));
    $("#draftInfo").textContent = `ศูนย์กลาง ${dCenter.lat.toFixed(6)}, ${dCenter.lng.toFixed(6)} · รัศมี ${+$("#zRadius").value || 100} ม.`;
  } else if (mode === "polygon" && dPts.length) {
    const ll = dPts.map(p => [p.lat, p.lng]);
    dShapes.push((dPts.length >= 3 ? L.polygon(ll, style) : L.polyline(ll, style)).addTo(map));
    dPts.forEach(p => dShapes.push(dot(p)));
    $("#draftInfo").textContent = `จุดพิกัด ${dPts.length} จุด${dPts.length < 3 ? " (ต้องมีอย่างน้อย 3 จุด)" : ""}`;
  } else $("#draftInfo").textContent = mode === "circle" ? "คลิกบนแผนที่เพื่อวางศูนย์กลาง" : "คลิกบนแผนที่เพื่อวางจุดพิกัด";
}
function drawSaved() {
  if (map) {
    savedShapes.forEach(x => x.remove()); savedShapes = [];
    const st = { color: "#38bdf8", fillColor: "#38bdf8", fillOpacity: 0.2, weight: 2, interactive: false };
    (geofence.zones || []).forEach(z => savedShapes.push((z.type === "circle"
      ? L.circle([z.center.lat, z.center.lng], { ...st, radius: z.radius })
      : L.polygon(z.points.map(p => [p.lat, p.lng]), st)).addTo(map)));
  }
  $("#zoneList").innerHTML = (geofence.zones || []).map((z, i) => `<div class="zrow">
    <div><b>${esc(z.name)}</b><div class="muted">${z.type === "circle" ? `วงกลม รัศมี ${z.radius} ม.` : `หลายเหลี่ยม ${z.points.length} จุด`}</div></div>
    <button class="danger" data-zdel="${i}">ลบ</button></div>`).join("") || '<div class="muted">ยังไม่มีโซน</div>';
  $$("[data-zdel]").forEach(b => b.onclick = async () => { geofence.zones.splice(+b.dataset.zdel, 1); await saveGeofence(); drawSaved(); });
}
function renderHol() {
  const l = [...(geofence.holidays || [])].sort((x, y) => x.date.localeCompare(y.date));
  $("#holList").innerHTML = l.map(h => `<div class="nm"><div><b>${esc(thDate(h.date))}</b> <span class="muted">${esc(h.name || "")}</span></div><button class="bad sm" data-hd="${esc(h.date)}">ลบ</button></div>`).join("") || '<div class="muted">ยังไม่มีวันหยุดพิเศษ</div>';
  $$("[data-hd]").forEach(b => b.onclick = async () => { geofence.holidays = (geofence.holidays || []).filter(h => h.date !== b.dataset.hd); await saveGeofence(); renderHol(); });
}
$("#btnAddHol").onclick = async () => {
  const d = $("#hDate").value; if (!d) return alert("เลือกวันที่ก่อน");
  geofence.holidays = (geofence.holidays || []).filter(h => h.date !== d).concat({ date: d, name: $("#hName").value.trim() });
  try { await saveGeofence(); $("#hDate").value = ""; $("#hName").value = ""; renderHol(); } catch (e) { alert("บันทึกไม่สำเร็จ: " + e.message); }
};
async function saveGeofence() {
  geofence.enabled = $("#zEnabled").checked; geofence.maxAccuracy = +$("#zAcc").value || 100;
  geofence.lateTime = $("#zLate").value || "08:00";
  geofence.outTime = $("#zOut").value || "15:55";
  await setDoc(doc(db, "settings", "geofence"), { enabled: geofence.enabled, maxAccuracy: geofence.maxAccuracy, lateTime: geofence.lateTime, outTime: geofence.outTime, zones: geofence.zones || [], holidays: geofence.holidays || [], updatedAt: serverTimestamp() });
}
$("#btnAddZone").onclick = async () => {
  const name = $("#zName").value.trim() || `โซน ${(geofence.zones?.length || 0) + 1}`;
  let z;
  if (mode === "circle") { if (!dCenter) return alert("คลิกบนแผนที่เพื่อวางศูนย์กลางก่อน"); z = { type: "circle", name, center: dCenter, radius: Math.max(10, +$("#zRadius").value || 100) }; }
  else { if (dPts.length < 3) return alert("ต้องมีอย่างน้อย 3 จุด"); z = { type: "polygon", name, points: dPts }; }
  geofence.zones = [...(geofence.zones || []), z];
  try { await saveGeofence(); dCenter = null; dPts = []; $("#zName").value = ""; drawDraft(); drawSaved(); } catch (e) { alert("บันทึกไม่สำเร็จ: " + e.message); }
};
$("#btnSaveZoneCfg").onclick = async () => { try { await saveGeofence(); alert("บันทึกแล้ว"); } catch (e) { alert(e.message); } };
$("#btnMyPos").onclick = () => navigator.geolocation.getCurrentPosition(p => {
  if (!map) return;
  const c = { lat: p.coords.latitude, lng: p.coords.longitude };
  map.setView([c.lat, c.lng], 18);
  if (mode === "circle") { dCenter = c; drawDraft(); }
}, e => alert("หาตำแหน่งไม่ได้: " + e.message), { enableHighAccuracy: true });
$("#btnGoLatLng").onclick = () => {
  const m = $("#latlng").value.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return alert("รูปแบบพิกัดไม่ถูกต้อง");
  if (!map) return;
  const c = { lat: +m[1], lng: +m[2] }; map.setView([c.lat, c.lng], 18);
  if (mode === "circle") { dCenter = c; drawDraft(); }
};

/* ---------------- ผู้ดูแล (เพิ่ม/ลบแอดมิน) ---------------- */
async function loadUsers() {
  const snap = await getDocs(collection(db, "admins"));
  const rows = [{ email: SUPER_ADMIN, fixed: true }, ...snap.docs.filter(d => ["admin", "teacher"].includes(d.data().role) && d.id !== SUPER_ADMIN).map(d => ({ email: d.id, role: d.data().role }))];
  $("#userBody").innerHTML = rows.map(u => `<tr><td>${esc(u.email)}</td>
    <td><span class="chip ${u.role === "teacher" ? "ok" : "pri"}">${u.role === "teacher" ? "ครู-เจ้าหน้าที่" : "ผู้ดูแลระบบ"}</span>${u.fixed ? ' <span class="muted">ผู้ดูแลหลัก</span>' : ""}</td>
    <td>${u.fixed ? "" : `<button class="danger" data-udel="${esc(u.email)}">ลบ</button>`}</td></tr>`).join("");
  $$("[data-udel]").forEach(b => b.onclick = async () => { if (confirm("ลบสิทธิ์ของ " + b.dataset.udel + " ?")) { await deleteDoc(doc(db, "admins", b.dataset.udel)); loadUsers(); } });
}
$("#btnAddUser").onclick = async () => {
  const m = $("#uMail").value.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(m)) return alert("อีเมลไม่ถูกต้อง");
  if (!m.endsWith("@" + SCHOOL_DOMAIN)) return alert(`ต้องเป็นอีเมล @${SCHOOL_DOMAIN}`);
  if (m === SUPER_ADMIN) return alert("อีเมลนี้เป็นผู้ดูแลหลักอยู่แล้ว");
  try { await setDoc(doc(db, "admins", m), { role: $("#uRole").value, addedBy: mail, addedAt: serverTimestamp() }); $("#uMail").value = ""; loadUsers(); }
  catch (e) { alert("เพิ่มไม่สำเร็จ: " + e.message); }
};

/* ---------------- Logs (ผู้ดูแล) ---------------- */
let logRows = [];
$("#btnLoadLogs").onclick = loadLogs;
$("#logKind").onchange = loadLogs;
$("#showAbsent").onchange = renderLogs;
async function loadLogs() {
  const date = $("#logDate").value || todayStr();
  show($("#mask"), true);
  try {
    const snap = await getDocs(query(collection(db, "scans"), where("date", "==", date)));
    logRows = snap.docs.map(d => d.data()).filter(r => kindOf(r) === $("#logKind").value).sort((a, b) => (a.ts?.toMillis?.() || 0) - (b.ts?.toMillis?.() || 0));
  } catch (e) { alert("โหลดประวัติไม่สำเร็จ: " + e.message); }
  show($("#mask"), false);
  renderLogs();
}
const FLAGS = { acc0: "ความแม่นยำผิดปกติ", round: "พิกัดกลมผิดปกติ", stale: "ตำแหน่งเก่า" };
const flagTxt = r => { const f = String(r.flags || "").split(",").filter(Boolean).map(x => FLAGS[x] || x); return f.length ? `<span class="chip warn">${esc(f.join(", "))}</span>` : '<span class="muted">ปกติ</span>'; };
function renderLogs() {
  const present = new Set(logRows.map(r => r.studentId));
  const absent = students.filter(s => kindOf(s) === $("#logKind").value && !present.has(s.studentId));
  $("#logPresent").textContent = `สแกนแล้ว ${logRows.length} คน`;
  $("#logAbsent").textContent = `ยังไม่สแกน ${absent.length} คน`;
  { const ms = logRows.map(r => r.scanMs).filter(v => typeof v === "number").sort((x, y) => x - y);
    const mi = logRows.filter(r => typeof r.miss === "number"), cf = logRows.map(r => r.confidence).filter(v => typeof v === "number");
    const fl = logRows.filter(r => String(r.flags || "").length).length;
    const chips = [];
    if (ms.length) chips.push(`เวลาสแกนเฉลี่ย ${(ms.reduce((x, y) => x + y, 0) / ms.length / 1000).toFixed(1)} วินาที (กลาง ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)})`);
    if (mi.length) chips.push(`สแกนผ่านในครั้งแรก ${Math.round(mi.filter(r => r.miss === 0).length * 100 / mi.length)}%`, `ใบหน้าไม่ตรงเฉลี่ย ${(mi.reduce((x, r) => x + r.miss, 0) / mi.length).toFixed(1)} ครั้ง/คน`);
    if (cf.length) chips.push(`ความมั่นใจเฉลี่ย ${Math.round(cf.reduce((x, y) => x + y, 0) / cf.length * 100)}%`);
    chips.push(`ธงเตือน ${fl} รายการ`);
    $("#logMetrics").innerHTML = chips.map(t => `<span class="chip pri">${esc(t)}</span>`).join(""); }
  const fmt = r => r.ts?.toDate ? timeTH(r.ts.toDate()) : "-";
  let html = logRows.map(r => `<tr><td>${fmt(r)}</td><td>${esc(r.studentId)}</td><td>${esc(r.firstName)} ${esc(r.lastName)}</td><td>${esc(lr(r))}</td><td>${esc(r.zone)}</td><td>${r.lat != null ? `<a href="https://www.google.com/maps?q=${Number(r.lat)},${Number(r.lng)}" target="_blank" rel="noopener" style="color:var(--pri)">แผนที่</a>` : "-"}</td><td>${flagTxt(r)}</td></tr>`).join("");
  if ($("#showAbsent").checked) html += absent.map(s => `<tr style="color:#fca5a5"><td>ยังไม่สแกน</td><td>${esc(s.studentId)}</td><td>${esc(s.firstName)} ${esc(s.lastName)}</td><td>${esc(lr(s))}</td><td></td><td></td><td></td></tr>`).join("");
  $("#logBody").innerHTML = html || `<tr><td colspan="7" class="muted">ไม่มีข้อมูล</td></tr>`;
}
$("#btnCsv").onclick = () => {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["รหัส", "ชื่อ", "นามสกุล", "ชั้น", "ห้อง", "เวลา", "โซน", "ความแม่นยำGPS(ม.)", "ลิงก์แผนที่", "ตรวจสอบ", "เวลาสแกน(มิลลิวินาที)", "ใบหน้าไม่ตรง(ครั้ง)", "ความมั่นใจ"]]
    .concat(logRows.map(r => [r.studentId, r.firstName, r.lastName, r.level, r.room, r.ts?.toDate?.().toLocaleTimeString("th-TH") || "", r.zone, r.accuracy ?? "", r.lat != null ? `https://www.google.com/maps?q=${r.lat},${r.lng}` : "", r.flags || "", r.scanMs ?? "", r.miss ?? "", r.confidence ?? ""]));
  const blob = new Blob(["﻿" + rows.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `scan_${$("#logDate").value || todayStr()}.csv`; a.click();
};
