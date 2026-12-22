"use client";

import { cloneElement, useState, type ReactElement } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VoucherSheetProps } from "./voucher-sheet";
import { VoucherPrint } from "./voucher-print";

interface VoucherPreviewProps {
  kind: "receipts" | "expenses" | "inventory";
  id: string;
  code: string;
  detail?: boolean;
  onClose?: () => void;
  secondCopy: string;
  children: ReactElement<VoucherSheetProps>;
}

export function VoucherPreview({ kind, id, code, detail, onClose, secondCopy, children }: VoucherPreviewProps) {
  const [twoCopies, setTwoCopies] = useState(false);
  const list = kind === "inventory" ? "/inventory" : `/finance/${kind}`;
  const sheets = (
    <div className={twoCopies ? "voucher-stack voucher-pair" : "voucher-stack"}>
      {twoCopies ? <>
        {cloneElement(children, { copyLabel: "Liên 1 · Lưu" })}
        {cloneElement(children, { copyLabel: `Liên 2 · ${secondCopy}` })}
      </> : children}
    </div>
  );
  return (
    <div className={onClose ? "voucher-view voucher-embedded" : "voucher-view"}>
      <div className="voucher-tools">
        {!onClose && <Link href={detail ? list : `${list}/${encodeURIComponent(id)}`} className="voucher-back">
          <ArrowLeft size={17} />{detail ? "Danh sách" : "Chi tiết"}
        </Link>}
        <div className="voucher-options" role="group" aria-label="Số liên và khổ giấy">
          <Button unstyled type="button" aria-pressed={!twoCopies} onClick={() => setTwoCopies(false)}>1 liên · A5</Button>
          <Button unstyled type="button" aria-pressed={twoCopies} onClick={() => setTwoCopies(true)}>2 liên · A4</Button>
        </div>
        <Button type="button" onClick={() => window.print()} aria-label={`In phiếu ${code}`} className="gap-2">
          <Printer size={17} />In phiếu
        </Button>
        {!detail && !onClose && <Button unstyled type="button" aria-label="Đóng trang in" onClick={() => window.close()}><X size={19} /></Button>}
      </div>
      {sheets}
      <VoucherPrint paper={twoCopies ? "A4 landscape" : "A5 portrait"}>{sheets}</VoucherPrint>
    </div>
  );
}
