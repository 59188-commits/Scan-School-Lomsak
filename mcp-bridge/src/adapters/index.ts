import type { AttendanceRow, PersonRow, PushResult } from "../types.js";
import { CsvLsAppAdapter } from "./csv.js";
import { HttpLsAppAdapter } from "./http.js";

export interface LsAppAdapter {
  name: string;
  listStudents(): Promise<PersonRow[]>;
  pushAttendance(rows: AttendanceRow[], o: { dryRun: boolean; date: string }): Promise<PushResult>;
}

export function makeAdapter(env: NodeJS.ProcessEnv): LsAppAdapter {
  if (env.LSAPP_SOURCE === "http") {
    if (!env.LSAPP_BASE_URL || !env.LSAPP_API_KEY) throw new Error("ตั้ง LSAPP_BASE_URL และ LSAPP_API_KEY ก่อน");
    return new HttpLsAppAdapter({ baseUrl: env.LSAPP_BASE_URL, apiKey: env.LSAPP_API_KEY });
  }
  if (!env.LSAPP_CSV_PATH) throw new Error("ตั้ง LSAPP_CSV_PATH ชี้ไปที่ไฟล์รายชื่อที่ส่งออกจาก ls-app.net");
  return new CsvLsAppAdapter(env.LSAPP_CSV_PATH, env.LSAPP_OUT_DIR ?? "./out");
}
