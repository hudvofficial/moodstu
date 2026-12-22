import type { ReactNode } from "react";
import Image from "next/image";
import { formatVnd } from "@/components/finance/finance-format";
import { readMoney } from "@/lib/finance-utils";
import "./voucher.css";

export interface VoucherSheetProps {
  title: string;
  date: string;
  code?: string;
  studio?: { name: string; logo_url?: string | null; address?: string | null; hotline?: string | null } | null;
  formNumber?: string;
  status?: string;
  copyLabel?: string;
  signatures: { role: string; name?: string | null }[];
  amount?: number | null;
  amountLabel?: string;
  reference?: string;
  createdAt?: string;
  children: ReactNode;
  afterAmount?: ReactNode;
}

export function VoucherField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="voucher-field">
      <div className="voucher-label">{label}</div>
      <div>{children}</div>
    </div>
  );
}

export function VoucherSheet({
  title, date, code, studio, formNumber, status, copyLabel, signatures, amount,
  amountLabel = "Số tiền", reference, createdAt, children, afterAmount,
}: VoucherSheetProps) {
  const studioName = studio?.name?.trim() || "Mood Studio";
  return (
    <article className="mood-voucher" aria-label={title}>
      <header className="voucher-head">
        <Image src={studio?.logo_url?.trim() || "/logo.png"} alt="" width={54} height={54} loading="eager" unoptimized />
        <div className="voucher-studio">
          <strong>{studioName}</strong>
          {studio?.address?.trim() && <div>{studio.address}</div>}
          {studio?.hotline?.trim() && <div>Hotline: {studio.hotline}</div>}
        </div>
        <div className="voucher-meta">
          {copyLabel && <strong>{copyLabel}</strong>}
          {formNumber && <div>Mẫu số {formNumber}</div>}
        </div>
      </header>
      <div className="voucher-title">
        <h1>{title}</h1>
        <div>{date}</div>
        {(code || status) && <div className="voucher-id">
          {code && <span>Số phiếu: <strong>{code}</strong></span>}
          {status && <span className="voucher-status">{status}</span>}
        </div>}
      </div>
      {children}
      <div className="voucher-settlement">
        {amount != null && Number.isFinite(amount) && (
          <div className="voucher-total">
            <div className="voucher-sum"><strong>{amountLabel}</strong><strong>{formatVnd(amount)}</strong></div>
            {Number.isSafeInteger(amount) && <div>Bằng chữ: {amount < 0 ? "Âm " : ""}{readMoney(Math.abs(amount))}</div>}
          </div>
        )}
        {afterAmount}
        <div className="voucher-end">
          <div className="voucher-signatures">
            {signatures.map(({ role, name }) => (
              <div key={role}>
                <strong>{role}</strong>
                <em>(Ký, họ tên)</em>
                <div>{name}</div>
              </div>
            ))}
          </div>
          <footer className="voucher-foot">
            <span>{reference || studioName}</span>
            <span>{createdAt ? <>Ngày tạo: {createdAt}</> : code}</span>
          </footer>
        </div>
      </div>
    </article>
  );
}
