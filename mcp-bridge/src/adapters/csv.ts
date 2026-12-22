import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { AttendanceRow, PersonRow, PushResult } from "../types.js";
import type { LsAppAdapter } from "./index.js";

export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  let delim = ",", best = 0;
  for (const d of [",", "\t", ";"]) { const n = first.split(d).length; if (n > best) { best = n; delim = d; } }
  const rows: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; rows.push(row); row = []; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ""));
}

// ชื่อคอลัมน์ที่ยอมรับ (ไทย/อังกฤษ) ปรับเพิ่มได้ตามไฟล์ส่งออกจริงของ ls-app.net
const ALIASES: Record<keyof PersonRow, string[]> = {
  studentId: ["studentid", "id", "รหัสนักเรียน", "เลขประจำตัว", "เลขประจำตัวนักเรียน", "รหัส"],
  firstName: ["firstname", "ชื่อ"],
  lastName: ["lastname", "นามสกุล"],
  level: ["level", "ระดับชั้น", "ชั้น"],
  room: ["room", "ห้อง"],
};
const key = (s: string) => s.replace(/\s+/g, "").toLowerCase();

export function rowsToPeople(rows: string[][]): PersonRow[] {
  const head = (rows[0] ?? []).map(key);
  const idx = {} as Record<keyof PersonRow, number>, missing: string[] = [];
  for (const k of Object.keys(ALIASES) as (keyof PersonRow)[]) {
    const i = head.findIndex(h => ALIASES[k].includes(h));
    if (i < 0) missing.push(k); else idx[k] = i;
  }
  if (missing.length) throw new Error(`ไฟล์ CSV ขาดคอลัมน์: ${missing.join(", ")} (พบหัวคอลัมน์: ${(rows[0] ?? []).join(" | ")})`);
  return rows.slice(1).map(r => ({
    studentId: (r[idx.studentId] ?? "").trim(), firstName: (r[idx.firstName] ?? "").trim(),
    lastName: (r[idx.lastName] ?? "").trim(), level: (r[idx.level] ?? "").trim(), room: (r[idx.room] ?? "").trim(),
  })).filter(p => p.studentId);
}

async function readText(path: string) {
  const buf = await readFile(path);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("windows-874").decode(buf); }   // ไฟล์ส่งออกจากระบบ PHP เก่ามักเป็น TIS-620
}

/** โหมดไม่ต้องมี API: อ่านไฟล์ส่งออกจาก ls-app.net และเขียนไฟล์ CSV ให้นำเข้าเอง */
export class CsvLsAppAdapter implements LsAppAdapter {
  name = "csv";
  constructor(private inPath: string, private outDir: string) {}
  async listStudents() { return rowsToPeople(parseCsv(await readText(this.inPath))); }
  async pushAttendance(rows: AttendanceRow[], o: { dryRun: boolean; date: string }): Promise<PushResult> {
    const target = join(this.outDir, `attendance-${o.date}.csv`);
    if (!o.dryRun) {
      const csv = ["studentId,date,checkIn,checkOut,status", ...rows.map(r => [r.studentId, r.date, r.checkIn ?? "", r.checkOut ?? "", r.status ?? ""].join(","))].join("\n");
      await mkdir(this.outDir, { recursive: true });
      await writeFile(target, "\uFEFF" + csv + "\n", "utf8");
    }
    return { sent: rows.length, target, dryRun: o.dryRun };
  }
}
