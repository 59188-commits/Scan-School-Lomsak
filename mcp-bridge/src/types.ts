/** ข้อมูลระบุตัวนักเรียนขั้นต่ำที่สะพานนี้แตะ ไม่มีใบหน้า รูป หรืออีเมล */
export interface PersonRow { studentId: string; firstName: string; lastName: string; level: string; room: string }
export interface AttendanceRow { studentId: string; date: string; checkIn?: string; checkOut?: string; status?: string }
export interface PushResult { sent: number; target: string; dryRun: boolean }
export class NotConfiguredError extends Error {}
