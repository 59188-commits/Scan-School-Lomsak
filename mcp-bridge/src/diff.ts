import type { PersonRow } from "./types.js";
import { normId, normName, normLevel, normRoom } from "./normalize.js";

export interface Mismatch { studentId: string; fields: string[]; lsApp?: Partial<PersonRow>; school?: Partial<PersonRow> }
export interface RosterDiff { matched: number; onlyInLsApp: string[]; onlyInSchool: string[]; mismatched: Mismatch[] }

const FIELDS: [keyof PersonRow, (v: unknown) => string][] = [
  ["firstName", normName], ["lastName", normName], ["level", normLevel], ["room", normRoom],
];

/** เทียบรายชื่อด้วยรหัสนักเรียน อ่านอย่างเดียว ไม่แก้ข้อมูลทั้งสองฝั่ง */
export function diffRoster(lsApp: PersonRow[], school: PersonRow[], includeValues = false): RosterDiff {
  const a = new Map(lsApp.map(p => [normId(p.studentId), p]));
  const b = new Map(school.map(p => [normId(p.studentId), p]));
  const out: RosterDiff = { matched: 0, onlyInLsApp: [], onlyInSchool: [], mismatched: [] };
  for (const [id, p] of a) {
    const q = b.get(id);
    if (!q) { out.onlyInLsApp.push(id); continue; }
    const fields = FIELDS.filter(([k, f]) => f(p[k]) !== f(q[k])).map(([k]) => k);
    if (!fields.length) { out.matched++; continue; }
    const m: Mismatch = { studentId: id, fields };
    if (includeValues) { m.lsApp = pick(p, fields); m.school = pick(q, fields); }
    out.mismatched.push(m);
  }
  for (const id of b.keys()) if (!a.has(id)) out.onlyInSchool.push(id);
  return out;
}
const pick = (p: PersonRow, f: string[]) => Object.fromEntries(f.map(k => [k, p[k as keyof PersonRow]])) as Partial<PersonRow>;
