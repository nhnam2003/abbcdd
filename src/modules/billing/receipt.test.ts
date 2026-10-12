import { describe, it, expect } from "vitest";
import { amountToWords, toAscii, buildTransferContent, buildVietQrUrl } from "./receipt";

describe("amountToWords", () => {
  it("các mốc cơ bản", () => {
    expect(amountToWords(0)).toBe("Không đồng");
    expect(amountToWords(800000)).toBe("Tám trăm nghìn đồng");
    expect(amountToWords(1500000)).toBe("Một triệu năm trăm nghìn đồng");
    expect(amountToWords(1200000)).toBe("Một triệu hai trăm nghìn đồng");
  });
  it("số lẻ và từ đặc biệt (mốt/lăm/linh)", () => {
    expect(amountToWords(15)).toBe("Mười lăm đồng");
    expect(amountToWords(21)).toBe("Hai mươi mốt đồng");
    expect(amountToWords(105)).toBe("Một trăm linh năm đồng");
  });
});

describe("vietqr", () => {
  it("toAscii bỏ dấu + ký tự lạ", () => {
    expect(toAscii("Nguyễn Minh Đức")).toBe("Nguyen Minh Duc");
    expect(toAscii("HP std-1 202608!")).toBe("HP std1 202608");
  });
  it("nội dung CK gọn ASCII", () => {
    expect(buildTransferContent("std-abc123", "2026-08")).toBe("HP ABC123 202608");
  });
  it("URL đúng chuẩn img.vietqr.io", () => {
    const url = buildVietQrUrl("970422", "123456789", "NGUYEN VAN A", 800000, "HP ABC123 202608");
    expect(url.startsWith("https://img.vietqr.io/image/970422-123456789-compact.png?")).toBe(true);
    expect(url).toContain("amount=800000");
    expect(url).toContain("addInfo=HP+ABC123+202608");
  });
});
