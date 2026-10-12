import { describe, it, expect } from "vitest";
import { holdCoversMonth, validateHold } from "./domain";

describe("holdCoversMonth", () => {
  it("khoảng giao tháng → true", () => {
    expect(holdCoversMonth("2026-09-10", "2026-09-20", "2026-09")).toBe(true);
    expect(holdCoversMonth("2026-08-25", "2026-09-05", "2026-09")).toBe(true);
    expect(holdCoversMonth("2026-09-25", "2026-10-05", "2026-09")).toBe(true);
  });
  it("ngoài tháng → false; mở (không to) → true", () => {
    expect(holdCoversMonth("2026-08-01", "2026-08-31", "2026-09")).toBe(false);
    expect(holdCoversMonth("2026-10-01", "2026-10-31", "2026-09")).toBe(false);
    expect(holdCoversMonth("2026-01-01", undefined, "2027-05")).toBe(true);
  });
  it("validateHold: thiếu ngày / ngược → throw", () => {
    expect(() => validateHold("", "2026-09-01")).toThrow();
    expect(() => validateHold("2026-09-10", "2026-09-01")).toThrow();
    expect(() => validateHold("2026-09-01", "2026-09-10")).not.toThrow();
  });
});
