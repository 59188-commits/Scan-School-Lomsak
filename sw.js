/* Service worker: ให้แอปเปิดและสแกนได้ตอนไม่มีอินเทอร์เน็ต
   - หน้าแอป: ลองเน็ตก่อน (รอสูงสุด 4 วินาที) ถ้าช้า/หลุดใช้ฉบับที่เก็บไว้
   - ไลบรารี/โมเดลใบหน้า/ฟอนต์ (เวอร์ชันตายตัว): ใช้ที่เก็บไว้ก่อน
   - Firestore, Auth, Google API, แผนที่: ไม่แตะ ผ่านตามปกติ (ข้อมูลออฟไลน์จัดการในแอป)
   เปลี่ยน VER เมื่อต้องการบังคับให้เครื่องทั้งหมดโหลดหน้าแอปใหม่ */
const VER = "v3";
const CORE = "core-" + VER;      // หน้าแอปและไฟล์ของเว็บเอง
const LIB = "lib-v1";            // ไลบรารีเวอร์ชันตายตัว ไม่ต้องล้างทุกครั้งที่อัปเดตแอป
const MODEL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/";
const LIB_URLS = [
  "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/dist/face-api.js",
  MODEL + "tiny_face_detector_model-weights_manifest.json", MODEL + "tiny_face_detector_model.bin",
  MODEL + "face_landmark_68_model-weights_manifest.json", MODEL + "face_landmark_68_model.bin",
  MODEL + "face_recognition_model-weights_manifest.json", MODEL + "face_recognition_model.bin",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"
];
const LIB_HOSTS = ["cdn.jsdelivr.net", "www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com", "unpkg.com"];

// ไลบรารี/โมเดล: โหลดเก็บไว้เบื้องหลัง ไม่ให้การติดตั้งรอจนเน็ตช้าแล้วค้าง (หน้าแอปยังส่งซ้ำผ่าน SW ให้อีกทางหนึ่ง)
async function precacheLibs() {
  const lib = await caches.open(LIB);
  await Promise.all(LIB_URLS.map(async u => { try { if (!(await lib.match(u))) await lib.add(u); } catch (err) { } }));
}
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const core = await caches.open(CORE);
    await Promise.all(["./", "manifest.json", "icon-192.png"].map(u => core.add(new Request(u, { cache: "reload" })).catch(() => { })));
    await self.skipWaiting();
  })());
  precacheLibs().catch(() => { });
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("core-") && k !== CORE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", e => { if (e.data === "skip") self.skipWaiting(); });

// Safari ไม่ยอมให้ตอบหน้าเว็บด้วย response ที่ผ่านการ redirect จึงสร้างใหม่
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}
async function nav(req) {
  const core = await caches.open(CORE);
  const netP = fetch(req);
  netP.then(res => { if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) core.put("./", res.clone()); }).catch(() => { });
  try {
    return await Promise.race([netP, new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 4000))]);
  } catch (err) {
    const hit = await core.match("./", { ignoreSearch: true });
    if (hit) return clean(hit);
    try { return await netP; } catch (e2) {
      return new Response("<meta charset=utf-8><body style='font-family:sans-serif;padding:24px'>ออฟไลน์ และยังไม่เคยเปิดแอปนี้ตอนมีอินเทอร์เน็ต กรุณาเชื่อมต่อเน็ตแล้วเปิดอีกครั้ง", { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
    }
  }
}
async function sameOrigin(req) {
  const c = await caches.open(CORE);
  const hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}
async function libFirst(req) {
  const c = await caches.open(LIB);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type !== "opaque") c.put(req, res.clone());
  return res;
}
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (r.mode === "navigate") return e.respondWith(nav(r));
  if (u.origin === location.origin) return e.respondWith(sameOrigin(r));
  if (LIB_HOSTS.includes(u.host)) return e.respondWith(libFirst(r));
});
