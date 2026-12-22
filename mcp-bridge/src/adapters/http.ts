import { NotConfiguredError, type AttendanceRow, type PersonRow, type PushResult } from "../types.js";
import type { LsAppAdapter } from "./index.js";

/**
 * ตัวเชื่อม API ของ ls-app.net  ← ยังเป็นโครง: ls-app.net ไม่มีเอกสาร API สาธารณะ
 * เมื่อเจ้าของระบบให้เอกสาร/คีย์แล้ว ให้เติม 2 เมธอดด้านล่างตาม endpoint จริง
 * (ใช้ this.cfg.baseUrl และ this.cfg.apiKey) ที่เหลือของระบบไม่ต้องแก้
 */
export class HttpLsAppAdapter implements LsAppAdapter {
  name = "http";
  constructor(private cfg: { baseUrl: string; apiKey: string }) {}
  async listStudents(): Promise<PersonRow[]> {
    throw new NotConfiguredError("ยังไม่ได้ทำตัวเชื่อม API ของ ls-app.net: ต้องมีเอกสาร API จากเจ้าของระบบก่อน (ดู src/adapters/http.ts)");
  }
  async pushAttendance(rows: AttendanceRow[], o: { dryRun: boolean; date: string }): Promise<PushResult> {
    if (o.dryRun) return { sent: rows.length, target: this.cfg.baseUrl, dryRun: true };
    throw new NotConfiguredError("ยังไม่ได้ทำตัวเชื่อม API ของ ls-app.net: ส่งข้อมูลจริงไม่ได้จนกว่าจะเติม endpoint (ดู src/adapters/http.ts)");
  }
}
