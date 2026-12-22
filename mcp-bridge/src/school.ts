import type { AttendanceRow, PersonRow } from "./types.js";

export interface SchoolStore { listStudents(): Promise<PersonRow[]>; attendanceFor(date: string): Promise<AttendanceRow[]> }

const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

/** อ่านอย่างเดียวจาก Firestore ด้วย select() เฉพาะฟิลด์ที่จำเป็น ไม่ดึง descriptors / photo / email มาเลย */
export class FirestoreStore implements SchoolStore {
  constructor(private projectId?: string) {}
  private async db() {
    const { getApps, initializeApp, applicationDefault } = await import("firebase-admin/app");
    const { getFirestore } = await import("firebase-admin/firestore");
    const app = getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: this.projectId });
    return getFirestore(app);
  }
  async listStudents(): Promise<PersonRow[]> {
    const snap = await (await this.db()).collection("students").select("studentId", "firstName", "lastName", "level", "room", "kind").get();
    return snap.docs.map(d => d.data()).filter(x => x.kind !== "teacher").map(x => ({
      studentId: String(x.studentId ?? ""), firstName: String(x.firstName ?? ""), lastName: String(x.lastName ?? ""),
      level: String(x.level ?? ""), room: String(x.room ?? ""),
    }));
  }
  async attendanceFor(date: string): Promise<AttendanceRow[]> {
    const db = await this.db();
    const q = (c: string) => db.collection(c).where("date", "==", date).select("studentId", "ts", "status", "kind").get();
    const [scans, outs, marks] = await Promise.all([q("scans"), q("checkouts"), q("marks")]);
    const by = new Map<string, AttendanceRow>();
    const row = (id: string) => { let r = by.get(id); if (!r) { r = { studentId: id, date }; by.set(id, r); } return r; };
    const time = (v: unknown) => (v && typeof (v as { toDate?: unknown }).toDate === "function") ? hhmm((v as { toDate(): Date }).toDate()) : undefined;
    for (const d of scans.docs) { const x = d.data(); if (x.kind !== "teacher") row(String(x.studentId)).checkIn = time(x.ts); }
    for (const d of outs.docs) { const x = d.data(); if (x.kind !== "teacher") row(String(x.studentId)).checkOut = time(x.ts); }
    for (const d of marks.docs) { const x = d.data(); row(String(x.studentId)).status = String(x.status ?? ""); }
    return [...by.values()].sort((a, b) => a.studentId.localeCompare(b.studentId));
  }
}
