"use client";

import Image from "next/image";
import Button from "./button";
import type { Invoice } from "@/modules/billing/container";
import type { OrgProfile } from "@/modules/identity/domain";
import { amountToWords, buildTransferContent, buildVietQrUrl } from "@/modules/billing/receipt";

interface ReceiptModalProps {
  invoice: Invoice;
  org: OrgProfile | null;
  collectorName: string;
  onClose: () => void;
  onPrinted: () => void;
}

// Biên lai in từ HTML (F1-05): nhẹ + tiếng Việt sẵn. Chỉ mở khi invoice đã thu.
export default function ReceiptModal({ invoice, org, collectorName, onClose, onPrinted }: ReceiptModalProps) {
  const hasBank = Boolean(org?.bankBin && org?.accountNumber);
  const qrUrl = hasBank
    ? buildVietQrUrl(
        org!.bankBin!,
        org!.accountNumber!,
        org?.accountName || org?.name || "",
        invoice.amount,
        buildTransferContent(invoice.studentId, invoice.monthKey)
      )
    : null;

  const handlePrint = () => {
    onPrinted();
    setTimeout(() => window.print(), 100);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-950/60 p-4 sm:items-center">
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <div id="receipt-print" className="bg-white p-6 text-black">
          <div className="flex items-center gap-3 border-b-2 border-black pb-3">
            {org?.logoUrl ? (
              <Image src={org.logoUrl} alt="logo" width={48} height={48} className="h-12 w-12 object-contain" />
            ) : null}
            <div>
              <p className="text-base font-bold uppercase">{org?.name ?? "Trung tâm"}</p>
              {org?.address && <p className="text-xs">{org.address}</p>}
              {org?.phone && <p className="text-xs">SĐT: {org.phone}</p>}
            </div>
          </div>
          <h3 className="mt-3 text-center text-lg font-bold uppercase">Biên lai thu học phí</h3>
          <div className="mt-3 space-y-1.5 text-sm">
            <p>Học viên: <strong>{invoice.studentName}</strong></p>
            <p>Lớp: <strong>{invoice.className}</strong></p>
            <p>Tháng: <strong>{invoice.month}</strong></p>
            <p>
              Số tiền:{" "}
              <strong>
                {new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(invoice.amount)}
              </strong>
            </p>
            <p>
              <em>Bằng chữ: {amountToWords(invoice.amount)}</em>
            </p>
            <p>
              Ngày thu:{" "}
              {invoice.paidAt
                ? new Date(invoice.paidAt).toLocaleDateString("vi-VN")
                : new Date().toLocaleDateString("vi-VN")}
            </p>
            <p>Người thu: <strong>{collectorName}</strong></p>
          </div>
          {qrUrl && (
            <div className="mt-4 flex flex-col items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="QR thanh toán" width={180} height={180} />
              <p className="mt-1 text-xs">Quét mã để chuyển khoản đúng số tiền</p>
            </div>
          )}
          <div className="mt-6 grid grid-cols-2 gap-4 text-center text-sm">
            <div>
              <p className="font-semibold">Người nộp</p>
              <p className="mt-12 text-xs text-neutral-500">(Ký, ghi rõ họ tên)</p>
            </div>
            <div>
              <p className="font-semibold">Người thu</p>
              <p className="mt-12 text-xs text-neutral-500">(Ký, ghi rõ họ tên)</p>
            </div>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button onClick={handlePrint}>In biên lai</Button>
        </div>
      </div>
    </div>
  );
}
