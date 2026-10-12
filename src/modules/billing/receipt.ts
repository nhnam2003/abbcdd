// Helpers biên lai (F1-05): số tiền thành chữ tiếng Việt + QR VietQR. Thuần, có test.

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function readThree(n: number): string {
  const tram = Math.floor(n / 100);
  const chuc = Math.floor((n % 100) / 10);
  const donvi = n % 10;
  const parts: string[] = [];
  if (tram > 0) {
    parts.push(`${DIGITS[tram]} trăm`);
    if (chuc === 0 && donvi > 0) parts.push("linh");
  }
  if (chuc > 1) {
    parts.push(`${DIGITS[chuc]} mươi`);
    if (donvi === 1) parts.push("mốt");
    else if (donvi === 5) parts.push("lăm");
    else if (donvi > 0) parts.push(DIGITS[donvi]);
  } else if (chuc === 1) {
    parts.push("mười");
    if (donvi === 5) parts.push("lăm");
    else if (donvi > 0) parts.push(DIGITS[donvi]);
  } else if (donvi > 0 && tram === 0) {
    parts.push(DIGITS[donvi]);
  } else if (donvi > 0) {
    parts.push(DIGITS[donvi]);
  }
  return parts.join(" ");
}

export function amountToWords(amount: number): string {
  const n = Math.round(Math.abs(amount));
  if (n === 0) return "Không đồng";
  const ty = Math.floor(n / 1_000_000_000);
  const trieu = Math.floor((n % 1_000_000_000) / 1_000_000);
  const nghin = Math.floor((n % 1_000_000) / 1000);
  const tram = n % 1000;
  const parts: string[] = [];
  if (ty > 0) parts.push(`${readThree(ty)} tỷ`);
  if (trieu > 0) parts.push(`${readThree(trieu)} triệu`);
  if (nghin > 0) parts.push(`${readThree(nghin)} nghìn`);
  if (tram > 0 || parts.length === 0) {
    // Nhóm cuối < 100 mà phía trước có nhóm lớn → thêm "không trăm" cho đúng văn biên lai.
    if (tram < 100 && parts.length > 0) parts.push(`không trăm ${readThree(tram)}`.trim());
    else parts.push(readThree(tram));
  }
  const s = parts.join(" ").replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1) + " đồng";
}

export function toAscii(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Nội dung CK: HP <mã HV rút gọn> <YYYYMM>, ASCII để QR quét chắc.
export function buildTransferContent(studentId: string, monthKey: string): string {
  const short = studentId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase() || "HV";
  return toAscii(`HP ${short} ${monthKey.replace("-", "")}`);
}

export function buildVietQrUrl(
  bankBin: string,
  accountNumber: string,
  accountName: string,
  amount: number,
  content: string
): string {
  const params = new URLSearchParams({
    amount: String(Math.round(amount)),
    addInfo: content,
    accountName,
  });
  return `https://img.vietqr.io/image/${bankBin}-${accountNumber}-compact.png?${params.toString()}`;
}
