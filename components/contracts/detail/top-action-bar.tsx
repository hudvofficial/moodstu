"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Download, PencilLine, Printer } from "lucide-react";
import { Menu } from "@/components/dashboard/desktop/toolbar";
import { getStatusLabel } from "@/types/contract-constants";
import type { ContractStatus } from "@/types/contract";
import { ContractStatusBadge } from "../contract-status-badge";
import { ContractTools } from "../desktop/workspace";

const ContractActionsMenu = dynamic(() => import("./contract-actions-menu"), {
  ssr: false,
  loading: () => <div className="size-10 shrink-0" aria-hidden />,
});

export const CONTRACT_DETAIL_TABS = [
  { key: "details", label: "Chi tiết", sectionId: "section-details" },
  { key: "events", label: "Lịch trình", sectionId: "section-events" },
  { key: "print", label: "In ấn", sectionId: "section-print" },
  { key: "actions", label: "Thao tác", sectionId: "section-actions" },
] as const;

interface Props {
  contractId: string;
  contractCode: string;
  customerName: string;
  hasReceipts: boolean;
  status: ContractStatus;
  canManageLifecycle: boolean;
}

export default function TopActionBar({
  contractId, contractCode, customerName, hasReceipts, status, canManageLifecycle,
}: Props) {
  const cancelled = status === "da_huy";
  const base = "/contracts/" + contractId;
  return (
    <header className="da-bar">
      <div className="ct-title">
        <Link href="/contracts" className="da-control" aria-label="Quay lại danh sách hợp đồng">
          <ArrowLeft size={18} />
        </Link>
        <h1>{contractCode}</h1>
        {canManageLifecycle ? (
          <span className="ct-status-picker" data-state={status}>
            <ContractStatusBadge contractId={contractId} currentStatus={status} />
          </span>
        ) : <span className="ct-state" data-state={status}>{getStatusLabel(status)}</span>}
      </div>
      <div className="da-actions">
        <ContractTools />
        {!cancelled && (
          <Link href={base + "/edit"} prefetch={false} className="da-control ct-edit" aria-label="Sửa hợp đồng">
            <PencilLine size={16} />Chỉnh sửa
          </Link>
        )}
        <Menu label="In & xuất" className="ct-print"
          trigger={<><Printer size={16} />In & xuất<ChevronDown size={14} /></>}>
          <Link href={base + "/print"} prefetch={false} target="_blank" rel="noopener noreferrer">
            <Printer size={16} />In hợp đồng
          </Link>
          <Link href={base + "/print?isExportMode=true"} prefetch={false} target="_blank" rel="noopener noreferrer">
            <Download size={16} />Xuất file hợp đồng
          </Link>
        </Menu>
        {canManageLifecycle && !cancelled && (
          <ContractActionsMenu desktop contractId={contractId} contractCode={contractCode}
            customerName={customerName} hasReceipts={hasReceipts} isCancelled={cancelled} />
        )}
      </div>
    </header>
  );
}
