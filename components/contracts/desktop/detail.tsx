"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight, CirclePlus, FolderOpen, MapPin, NotebookPen, Package, Phone, Plus, Printer, Shirt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { getServiceLabel } from "@/types/contract-constants";
import type { Contract } from "@/types/contract";
import type { ActiveEmployee } from "@/types/employee";
import { formatDate } from "@/lib/utils";
import CustomerInfoBlock from "../detail/customer-info-block";
import { SectionTabs } from "./section-tabs";
import { ClientAvatar } from "./workspace";
import "./detail.css";

export function ClientCard({ contract, employees, canViewCrm }: {
  contract: Contract; employees?: ActiveEmployee[]; canViewCrm: boolean;
}) {
  const [open, setOpen] = useState(false);
  const customer = contract.customers;
  const name = customer?.full_name || "Khách vãng lai";
  const lead = employees?.find(person => person.id === contract.assigned_to);
  const fields = [
    ["Dịch vụ", getServiceLabel(contract.service_type)],
    ["Ngày ký", contract.contract_date && formatDate(contract.contract_date)],
    ["Ngày chụp", contract.work_date && formatDate(contract.work_date)],
    ["Phụ trách", lead?.full_name || (contract.assigned_to ? "Chưa rõ" : "Chưa phân công")],
  ];
  return (
    <section className="da-card ct-client">
      <div className="ct-identity">
        <ClientAvatar name={name} service={contract.service_type} />
        <div className="ct-contacts">
          <h2>{name}</h2>
          <div>
            {customer?.phone && <a href={`tel:${customer.phone}`}><Phone size={14} />{customer.phone}</a>}
            {customer?.address && <span><MapPin size={14} />{customer.address}</span>}
          </div>
        </div>
        {(customer || contract.notes) && (
          <Button unstyled className="ct-link" onClick={() => setOpen(true)}>
            {customer ? "Hồ sơ khách" : "Ghi chú hợp đồng"}<ArrowUpRight size={15} />
          </Button>
        )}
      </div>
      <dl className="ct-identifiers">
        {fields.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value || "Chưa xác định"}</dd></div>
        ))}
      </dl>
      {open && (
        <UnifiedModal isOpen onClose={() => setOpen(false)} title="Hồ sơ khách hàng" description={contract.contract_code}>
          {customer ? <CustomerInfoBlock
            customer={customer}
            linkToProfile={canViewCrm}
            notes={contract.notes}
            embedded
            brideName={customer.bride_name}
            groomName={customer.groom_name}
            bridePhone={customer.bride_phone}
            groomPhone={customer.groom_phone}
            brideHeight={customer.bride_height}
            brideWeight={customer.bride_weight}
            brideShoeSize={customer.bride_shoe_size}
            groomHeight={customer.groom_height}
            groomWeight={customer.groom_weight}
            groomShoeSize={customer.groom_shoe_size}
          /> : <p className="whitespace-pre-wrap">{contract.notes}</p>}
        </UnifiedModal>
      )}
    </section>
  );
}

const actions = [
  { key: "drive", label: "Ảnh & Drive", icon: FolderOpen },
  { key: "print", label: "Đặt in ảnh", icon: Printer },
  { key: "costume", label: "Trang phục", icon: Shirt },
  { key: "inventory", label: "Bán vật tư", icon: Package },
  { key: "addon", label: "Phát sinh", icon: CirclePlus },
  { key: "note", label: "Ghi chú", icon: NotebookPen },
] as const;

export function QuickActions({ onAction, onAddon, canManagePrinting, canSellInventory }: {
  canManagePrinting: boolean;
  canSellInventory: boolean;
  onAction: (key: string) => void;
  onAddon?: () => void;
}) {
  const available = actions.filter(({ key }) => {
    if (key === "print") return canManagePrinting;
    if (key === "inventory") return canSellInventory;
    return key !== "addon" || !!onAddon;
  });
  return (
    <section className="da-card ct-section ct-quick">
      <h2>Thao tác nhanh</h2>
      <div data-count={available.length}>
        {available.map(({ key, label, icon: Icon }) => (
          <Button unstyled key={key} onClick={key === "addon" ? onAddon : () => onAction(key)}
            title={key === "inventory" ? "Bán vật tư, thiệp theo hợp đồng" : undefined}>
            <Icon size={21} />{label}
          </Button>
        ))}
      </div>
    </section>
  );
}

type ProductSection = "services" | "costumes" | "prints";
export function ProductTabs({ sections, onAddon }: {
  sections: Record<ProductSection, ReactNode>;
  onAddon?: () => void;
}) {
  const [active, setActive] = useState<ProductSection>("services");
  return (
    <section className="da-card ct-section ct-items">
      <SectionTabs<ProductSection> active={active} select={setActive} label="Hạng mục hợp đồng" items={[
        { key: "services", label: "Dịch vụ & sản phẩm" },
        { key: "costumes", label: "Trang phục" },
        { key: "prints", label: "In ấn" },
      ]}>
        {onAddon && <Button unstyled className="ct-link" onClick={onAddon}><Plus size={15} />Phát sinh</Button>}
      </SectionTabs>
      <div className="ct-product-body">{sections[active]}</div>
    </section>
  );
}
