// ทำให้ข้อมูลจากสองระบบเทียบกันได้ (ระบบสแกนใช้ "ม.3" และห้อง "2")
const TITLE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.|นาย|นาง)\s*/;
export const normId = (v: unknown) => String(v ?? "").trim().replace(/^T-/, "");
export const normName = (v: unknown) => String(v ?? "").normalize("NFC").replace(TITLE, "").replace(/\s+/g, " ").trim();
export const normLevel = (v: unknown) => { const m = String(v ?? "").match(/[1-6]/); return m ? `ม.${m[0]}` : String(v ?? "").trim(); };
export const normRoom = (v: unknown) => String(v ?? "").match(/\d+/)?.[0] ?? String(v ?? "").trim();
