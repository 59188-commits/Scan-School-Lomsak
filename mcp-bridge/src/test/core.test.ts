import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, rowsToPeople } from "../adapters/csv.js";
import { diffRoster } from "../diff.js";
import { normLevel, normName, normRoom } from "../normalize.js";

test("parseCsv: BOM, เครื่องหมายคำพูด, คอมมาในช่อง", () => {
  const r = parseCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n');
  assert.deepEqual(r, [["a", "b"], ["x, y", 'he said "hi"']]);
});
test("parseCsv: ตรวจตัวคั่นแท็บ", () => assert.deepEqual(parseCsv("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]));
test("rowsToPeople: หัวคอลัมน์ภาษาไทย", () => {
  const p = rowsToPeople(parseCsv("รหัสนักเรียน,ชื่อ,นามสกุล,ระดับชั้น,ห้อง\n12345,เด็กชายสมชาย,ใจดี,มัธยมศึกษาปีที่ 3,2"));
  assert.equal(p[0]?.studentId, "12345"); assert.equal(p[0]?.level, "มัธยมศึกษาปีที่ 3");
});
test("rowsToPeople: ขาดคอลัมน์ ต้องแจ้งชัด", () => assert.throws(() => rowsToPeople(parseCsv("id,ชื่อ\n1,ก")), /ขาดคอลัมน์/));
test("normalize", () => {
  assert.equal(normLevel("มัธยมศึกษาปีที่ 3"), "ม.3"); assert.equal(normLevel("ม. 3"), "ม.3"); assert.equal(normRoom("ห้อง 2"), "2");
  assert.equal(normName("นางสาว  สุดา"), "สุดา"); assert.equal(normName("เด็กหญิงสุดา"), "สุดา");
});
test("diffRoster: จับคู่ข้ามรูปแบบ ชี้ส่วนต่าง", () => {
  const a = [
    { studentId: "1", firstName: "เด็กชายสมชาย", lastName: "ใจดี", level: "มัธยมศึกษาปีที่ 3", room: "2" },
    { studentId: "2", firstName: "สุดา", lastName: "รักเรียน", level: "ม.4", room: "1" },
    { studentId: "3", firstName: "มานะ", lastName: "ขยัน", level: "ม.5", room: "1" },
  ];
  const b = [
    { studentId: "1", firstName: "สมชาย", lastName: "ใจดี", level: "ม.3", room: "2" },
    { studentId: "2", firstName: "สุดา", lastName: "รักเรียน", level: "ม.4", room: "3" },
    { studentId: "T-9", firstName: "ครู", lastName: "ทดสอบ", level: "", room: "" },
  ];
  const d = diffRoster(a, b, true);
  assert.equal(d.matched, 1); assert.deepEqual(d.onlyInLsApp, ["3"]); assert.deepEqual(d.onlyInSchool, ["9"]);
  assert.deepEqual(d.mismatched[0]?.fields, ["room"]); assert.equal(d.mismatched[0]?.school?.room, "3");
  assert.equal(diffRoster(a, b).mismatched[0]?.school, undefined);   // ค่าเริ่มต้นไม่เปิดเผยข้อมูล
});
