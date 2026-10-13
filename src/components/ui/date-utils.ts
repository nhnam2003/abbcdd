// Helpers thuần cho DatePicker/TimePicker custom (không vỡ layout mobile,
// đồng nhất dark-mode). Lịch tuần bắt đầu Thứ 2 theo thói quen VN.

export interface YMD {
  y: number;
  m: number; // 1-12
  d: number;
}

export function isValidISO(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseISODate(v: string): YMD | null {
  if (!isValidISO(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  return { y, m, d };
}

export function toISO(p: YMD): string {
  const mm = String(p.m).padStart(2, "0");
  const dd = String(p.d).padStart(2, "0");
  return `${p.y}-${mm}-${dd}`;
}

/** Hiển thị dd/mm/yyyy cho người VN đọc. */
export function formatDisplay(iso: string): string {
  const p = parseISODate(iso);
  if (!p) return "";
  return `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.y}`;
}

export const VN_MONTHS = [
  "Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6",
  "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12",
];

export const VN_WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** Lưới ngày trong tháng: null = ô trống đầu tháng (tuần bắt đầu Thứ 2). */
export function monthGrid(year: number, monthIdx: number): (number | null)[][] {
  const first = new Date(year, monthIdx, 1);
  // getDay: 0=CN..6=T7 → đổi sang 0=T2..6=CN.
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, monthIdx + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

export function isValidTime(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function parseTime(v: string): { h: number; m: number } | null {
  if (!isValidTime(v)) return null;
  const [h, m] = v.split(":").map(Number);
  return { h, m };
}

export function toTime(h: number, m: number): string {
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
