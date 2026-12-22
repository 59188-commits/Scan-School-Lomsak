import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { makeAdapter } from "./adapters/index.js";
import { FirestoreStore } from "./school.js";
import { diffRoster } from "./diff.js";

const school = new FirestoreStore(process.env.FIREBASE_PROJECT_ID);
const ls = makeAdapter(process.env);
const server = new McpServer({ name: "lsapp-bridge", version: "0.1.0" });

const text = (o: unknown) => ({ content: [{ type: "text" as const, text: typeof o === "string" ? o : JSON.stringify(o, null, 2) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: `ผิดพลาด: ${e instanceof Error ? e.message : String(e)}` }] });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("วันที่ YYYY-MM-DD (เวลาไทย)");
const limit = z.number().int().min(1).max(200).default(50).describe("จำนวนรายการสูงสุดที่แสดง");
const checkDate = (d: string) => { if (d > today()) throw new Error("ห้ามระบุวันที่ในอนาคต"); };

server.registerTool("roster_diff", {
  title: "เทียบรายชื่อ ls-app.net กับระบบสแกนเวลา",
  description: "เทียบนักเรียนสองระบบด้วยรหัสนักเรียน: ใครมีแค่ฝั่งเดียว และใครข้อมูลไม่ตรงกัน (ชื่อ นามสกุล ชั้น ห้อง) อ่านอย่างเดียว ไม่แก้ข้อมูล ค่าเริ่มต้นไม่แสดงชื่อ",
  inputSchema: { includeValues: z.boolean().default(false).describe("true = แสดงค่าที่ไม่ตรงกัน (มีชื่อนักเรียน)"), limit },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ includeValues, limit }) => {
  try {
    const [a, b] = await Promise.all([ls.listStudents(), school.listStudents()]);
    const d = diffRoster(a, b, includeValues);
    return text({ source: ls.name, lsAppCount: a.length, schoolCount: b.length, matched: d.matched,
      onlyInLsApp: { total: d.onlyInLsApp.length, ids: d.onlyInLsApp.slice(0, limit) },
      onlyInSchool: { total: d.onlyInSchool.length, ids: d.onlyInSchool.slice(0, limit) },
      mismatched: { total: d.mismatched.length, items: d.mismatched.slice(0, limit) } });
  } catch (e) { return fail(e); }
});

server.registerTool("attendance_preview", {
  title: "ดูตัวอย่างข้อมูลเข้า-ออกเรียนของวันหนึ่ง",
  description: "ดึงเวลาเข้า เวลาออก และสถานะที่ครูบันทึกของวันที่ระบุจากระบบสแกนเวลา เพื่อดูก่อนส่งออก อ่านอย่างเดียว",
  inputSchema: { date, limit },
  annotations: { readOnlyHint: true },
}, async ({ date, limit }) => {
  try { checkDate(date); const rows = await school.attendanceFor(date); return text({ date, total: rows.length, rows: rows.slice(0, limit) }); }
  catch (e) { return fail(e); }
});

server.registerTool("attendance_push", {
  title: "ส่งข้อมูลเข้า-ออกเรียนไป ls-app.net",
  description: "ส่งข้อมูลของวันที่ระบุไปยัง ls-app.net (โหมด csv = สร้างไฟล์ให้นำเข้าเอง) ค่าเริ่มต้นเป็น dryRun ไม่ส่งจริง การส่งจริงต้องตั้ง LSAPP_ALLOW_PUSH=1 ที่เซิร์ฟเวอร์ด้วย",
  inputSchema: { date, dryRun: z.boolean().default(true).describe("true = ซ้อมเฉย ๆ ไม่ส่งจริง") },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
}, async ({ date, dryRun }) => {
  try {
    checkDate(date);
    if (!dryRun && process.env.LSAPP_ALLOW_PUSH !== "1") throw new Error("ปิดการส่งจริงไว้ที่เซิร์ฟเวอร์ (ตั้ง LSAPP_ALLOW_PUSH=1 เพื่อเปิด)");
    const rows = await school.attendanceFor(date);
    return text(await ls.pushAttendance(rows, { dryRun, date }));
  } catch (e) { return fail(e); }
});

await server.connect(new StdioServerTransport());   // stdio: รันในเครื่องเท่านั้น ไม่เปิดพอร์ตเครือข่าย
console.error(`lsapp-bridge พร้อมใช้งาน (ตัวเชื่อม: ${ls.name})`);
