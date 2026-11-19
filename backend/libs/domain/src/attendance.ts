export type AttendanceStatus = "present" | "excused" | "absent";

export interface AttendanceRecord {
  studentId: string;
  studentName: string;
  status: AttendanceStatus;
  note: string;
}

export interface AttendanceSheet {
  classId: string;
  date: string;
  monthKey: string;
  records: AttendanceRecord[];
  orgId?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface StudentAttendanceStats {
  present: number;
  excused: number;
  absent: number;
  total: number;
  rate: number;
}

export function summarizeAttendance(
  sheets: AttendanceSheet[],
  studentId: string,
): StudentAttendanceStats {
  let present = 0;
  let excused = 0;
  let absent = 0;
  for (const sh of sheets) {
    const r = sh.records.find((x) => x.studentId === studentId);
    if (!r) continue;
    if (r.status === "present") present++;
    else if (r.status === "excused") excused++;
    else absent++;
  }
  const total = present + excused + absent;
  return { present, excused, absent, total, rate: total ? Math.round((present / total) * 100) : 0 };
}
