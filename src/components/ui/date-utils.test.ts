// Test helpers DatePicker/TimePicker custom.

import { describe, expect, it } from "vitest";
import {
  formatDisplay,
  isValidISO,
  isValidTime,
  monthGrid,
  parseISODate,
  parseTime,
  toISO,
  toTime,
} from "./date-utils";

describe("isValidISO/parseISODate", () => {
  it("nhận YYYY-MM-DD hợp lệ", () => {
    expect(parseISODate("2026-10-13")).toEqual({ y: 2026, m: 10, d: 13 });
  });
  it("loại ngày không tồn tại và sai format", () => {
    expect(isValidISO("2026-02-30")).toBe(false);
    expect(isValidISO("13/10/2026")).toBe(false);
    expect(isValidISO("")).toBe(false);
    expect(parseISODate("abc")).toBeNull();
  });
  it("toISO pad số 0", () => {
    expect(toISO({ y: 2026, m: 1, d: 5 })).toBe("2026-01-05");
  });
  it("formatDisplay ra dd/mm/yyyy", () => {
    expect(formatDisplay("2026-10-13")).toBe("13/10/2026");
    expect(formatDisplay("x")).toBe("");
  });
});

describe("monthGrid", () => {
  it("tuần bắt đầu Thứ 2, đủ 7 cột", () => {
    // 10/2026: 01/10 là Thứ 5 → 3 ô trống đầu.
    const g = monthGrid(2026, 9);
    expect(g[0].slice(0, 3)).toEqual([null, null, null]);
    expect(g[0][3]).toBe(1);
    for (const row of g) expect(row).toHaveLength(7);
    expect(g.flat().filter((d) => d !== null)).toHaveLength(31);
  });
  it("tháng bắt đầu đúng Thứ 2 thì không ô trống", () => {
    // 06/2026: 01/06 là Thứ 2.
    const g = monthGrid(2026, 5);
    expect(g[0][0]).toBe(1);
  });
});

describe("time helpers", () => {
  it("parse/format HH:MM", () => {
    expect(parseTime("18:30")).toEqual({ h: 18, m: 30 });
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("")).toBeNull();
    expect(toTime(8, 5)).toBe("08:05");
    expect(isValidTime("07:00")).toBe(true);
  });
});
