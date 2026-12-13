"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Download } from "lucide-react";
import SummaryCard from "./summary-card";
import CustomerInfoBlock from "./customer-info-block";
import FinancialDashboard from "./financial-dashboard";
import PaymentPlanCard from "./payment-plan-card";
import PaymentReceiptsCard from "./payment-receipts-card";
import WorkflowStepper from "./workflow-stepper";
import QuickActionsGrid from "./quick-actions-grid";
import MobileTabNav from "./mobile-tab-nav";
import DriveGalleryBlock from "./drive-gallery-block";
import { SkeletonCard } from "@/components/ui/skeleton";
import { LazyLoad } from "@/components/ui/lazy-load";
import { TwoColumnGrid } from "@/components/layout/fullpage-form-shell";
import type {
  Contract,
  Payment,
  PaymentPlan,
  DressReservationRow,
  PrintingOrder,
  TaskStatus,
  WorkTask,
} from "@/types/contract";
import type { ActiveEmployee } from "@/types/employee";
import type { Vendor } from "@/types/vendor";

const CostumesBlock = dynamic(() => import("./costumes-block"), {
  ssr: false,
  loading: () => <SkeletonCard className="h-64" />,
});

const EventTimeline = dynamic(() => import("./event-timeline"), {
  ssr: false,
  loading: () => <SkeletonCard className="h-80" />,
});

const NotesTimeline = dynamic(() => import("./notes-timeline"), {
  ssr: false,
  loading: () => <SkeletonCard className="h-64" />,
});

const PrintOrdersBlock = dynamic(() => import("./print-orders-block"), {
  ssr: false,
  loading: () => <SkeletonCard className="h-64" />,
});

const ServiceDetailsBlock = dynamic(() => import("./service-details-block"), {
  ssr: false,
  loading: () => <SkeletonCard className="h-64" />,
});

// ═══════════════════════════════════════════
// Detail Layout Sections — Desktop + Mobile
// Extracted from contract-detail-client.tsx (V2 split)
// ═══════════════════════════════════════════

// ─── Common Props ─────────────────────────
interface LayoutProps {
  contract: Contract;
  payments: Payment[];
  paymentPlans: PaymentPlan[];
  reservations: DressReservationRow[];
  printOrders: PrintingOrder[];
  activeEmployees?: ActiveEmployee[];
  activeVendors?: Vendor[];
  initialGalleries?: any[]; // SSR gallery data
  refreshContract: () => void;
  onTaskAdded?: (task: WorkTask) => void;
  onTaskDeleted?: (taskId: string, eventId: string) => void;
  onTaskStatusChange: (taskId: string, eventId: string, status: TaskStatus) => void;
  onEventDeleted: (eventId: string) => void;
  onPaymentClick: () => void;
  onCollectPlan?: (planId?: string) => void;
  onAddEvent: () => void;
  onAddAddon?: () => void;
  onQuickAction: (key: string) => void;
  onMuteRealtime?: () => void;
}

function buildPrintAddonMaps(contract: Contract, printOrders: PrintingOrder[]) {
  const printOrderCodeById: Record<string, string> = {};
  for (const order of printOrders || []) {
    if (order.id && order.order_code) {
      printOrderCodeById[order.id] = order.order_code;
    }
  }
  const addonSummaryByOrderId: Record<string, { count: number; total: number }> = {};
  for (const item of contract.contract_items || []) {
    if (item.is_addon && item.printing_order_id) {
      const prev = addonSummaryByOrderId[item.printing_order_id] || { count: 0, total: 0 };
      addonSummaryByOrderId[item.printing_order_id] = {
        count: prev.count + 1,
        total: prev.total + Number(item.total_amount || 0),
      };
    }
  }
  return { printOrderCodeById, addonSummaryByOrderId };
}

// ─── Desktop Layout (65/35 grid) ──────────
export function DesktopLayout({
  contract,
  payments,
  paymentPlans,
  reservations,
  printOrders,
  activeEmployees,
  activeVendors,
  initialGalleries,
  refreshContract,
  onTaskAdded,
  onTaskDeleted,
  onTaskStatusChange,
  onEventDeleted,
  onPaymentClick,
  onCollectPlan,
  onAddEvent,
  onAddAddon,
  onQuickAction,
  onMuteRealtime,
}: LayoutProps) {
  const hrCost = (contract.work_tasks || []).reduce((sum, task) => sum + (Number(task.cost) || 0), 0);
  const printingCost = (printOrders || [])
    .filter((order) => order.status !== "huy_don")
    .reduce((sum, order) => sum + (Number(order.total_amount) || 0), 0);
  const totalCost = hrCost + printingCost;
  const estimatedProfit = totalCost > 0 ? contract.total_amount - totalCost : null;
  const { printOrderCodeById, addonSummaryByOrderId } = buildPrintAddonMaps(contract, printOrders);
  const isCancelled = contract.status === "da_huy";

  return (
    <div className="max-lg:hidden">
      <WorkflowStepper
        contract={contract}
        events={contract.contract_events || []}
      />
      <TwoColumnGrid
        className="mt-6"
        rightPanel={
          <>
            <div className="pb-6">
              <div data-section-payment className="flex flex-col gap-6">
                <FinancialDashboard
                  totalAmount={contract.total_amount}
                  paidAmount={contract.paid_amount}
                  remainingAmount={contract.remaining_amount}
                  onPaymentClick={onPaymentClick}
                  subtotal={contract.total_amount + (contract.discount_amount || 0)}
                  discountAmount={contract.discount_amount}
                  estimatedProfit={estimatedProfit}
                  hrCost={hrCost > 0 ? hrCost : undefined}
                  printingCost={printingCost > 0 ? printingCost : undefined}
                />

                <PaymentPlanCard
                  paymentPlans={paymentPlans}
                  onCollectPlan={(planId) => onCollectPlan?.(planId)}
                  contractRemaining={contract.remaining_amount}
                />

                <div id="section-drive">
                  <LazyLoad fallback={<SkeletonCard className="h-44" />}>
                    <DriveGalleryBlock contractId={contract.id} initialGalleries={initialGalleries} />
                  </LazyLoad>
                </div>

                <PaymentReceiptsCard payments={payments} />
              </div>
            </div>

            <LazyLoad fallback={<SkeletonCard className="h-64" />}>
              <NotesTimeline contractId={contract.id} />
            </LazyLoad>
          </>
        }
      >
        <div className="card-base p-6">
          <SummaryCard
            contract={contract}
            customer={contract.customers || null}
            embedded
          />
          <div className="h-px bg-border/30 my-4" />
          <CustomerInfoBlock
            customer={contract.customers || null}
            notes={contract.notes}
            embedded
            brideName={contract.customers?.bride_name}
            groomName={contract.customers?.groom_name}
            bridePhone={contract.customers?.bride_phone}
            groomPhone={contract.customers?.groom_phone}
            brideHeight={contract.customers?.bride_height}
            brideWeight={contract.customers?.bride_weight}
            brideShoeSize={contract.customers?.bride_shoe_size}
            groomHeight={contract.customers?.groom_height}
            groomWeight={contract.customers?.groom_weight}
            groomShoeSize={contract.customers?.groom_shoe_size}
          />
        </div>

        <EventTimeline
          events={contract.contract_events || []}
          tasks={contract.work_tasks || []}
          activeEmployees={activeEmployees}
          activeVendors={activeVendors}
          onRefresh={refreshContract}
          onTaskAdded={onTaskAdded}
          onTaskDeleted={onTaskDeleted}
          onTaskStatusChange={onTaskStatusChange}
          onAddEvent={onAddEvent}
          onEventDeleted={onEventDeleted}
        />

        <QuickActionsGrid
          onAction={onQuickAction}
          paymentLabel={contract.remaining_amount > 0 ? "Thu tiền" : "Phát sinh"}
        />

        <ServiceDetailsBlock
          items={contract.contract_items || []}
          totalAmount={contract.total_amount}
          discountAmount={contract.discount_amount}
          contractId={contract.id}
          isCancelled={isCancelled}
          printOrderCodeById={printOrderCodeById}
          onAddAddon={onAddAddon}
          onAddonDeleted={refreshContract}
        />

        <CostumesBlock
          reservations={reservations}
          contractId={contract.id}
          onStatusChange={onMuteRealtime}
          onAdd={() => onQuickAction("costume")}
        />

        <PrintOrdersBlock
          orders={printOrders}
          contractId={contract.id}
          customerName={contract.customers?.full_name}
          contractCode={contract.contract_code}
          remainingAmount={contract.remaining_amount}
          addonSummaryByOrderId={addonSummaryByOrderId}
          onStatusChange={onMuteRealtime}
          onAddonRemoved={refreshContract}
          onAdd={() => onQuickAction("print")}
        />
      </TwoColumnGrid>
    </div>
  );
}

// ─── Mobile Layout Props (extends) ────────
interface MobileLayoutProps extends LayoutProps {
  headerVisible: boolean;
  tabsMerged: boolean;
  activeTab: string;
  onTabClick: (tab: { key: string; sectionId: string }) => void;
  setActiveTab: React.Dispatch<React.SetStateAction<string>>;
  tabSentinelRef: React.RefObject<HTMLDivElement | null>;
}

// ─── Mobile Layout (stacked 1-col) ────────
export function MobileLayout({
  contract,
  payments,
  paymentPlans,
  reservations,
  printOrders,
  activeEmployees,
  activeVendors,
  initialGalleries,
  refreshContract,
  onTaskAdded,
  onTaskDeleted,
  onTaskStatusChange,
  onEventDeleted,
  onPaymentClick,
  onCollectPlan,
  onAddEvent,
  onAddAddon,
  onQuickAction,
  onMuteRealtime,
  headerVisible,
  tabsMerged,
  activeTab,
  onTabClick,
  setActiveTab,
  tabSentinelRef,
}: MobileLayoutProps) {
  const hrCost = (contract.work_tasks || []).reduce((sum, task) => sum + (Number(task.cost) || 0), 0);
  const printingCost = (printOrders || [])
    .filter((order) => order.status !== "huy_don")
    .reduce((sum, order) => sum + (Number(order.total_amount) || 0), 0);
  const totalCost = hrCost + printingCost;
  const estimatedProfit = totalCost > 0 ? contract.total_amount - totalCost : null;
  const { printOrderCodeById, addonSummaryByOrderId } = buildPrintAddonMaps(contract, printOrders);
  const isCancelled = contract.status === "da_huy";

  return (
    <div className="lg:hidden">
      <div className="flex flex-col gap-5">
        <div id="section-details" className="card-base p-4">
          <SummaryCard
            contract={contract}
            customer={contract.customers || null}
            embedded
          />
          <div className="h-px bg-border/30 my-4" />
          <CustomerInfoBlock
            customer={contract.customers || null}
            notes={contract.notes}
            embedded
            brideName={contract.customers?.bride_name}
            groomName={contract.customers?.groom_name}
            bridePhone={contract.customers?.bride_phone}
            groomPhone={contract.customers?.groom_phone}
            brideHeight={contract.customers?.bride_height}
            brideWeight={contract.customers?.bride_weight}
            brideShoeSize={contract.customers?.bride_shoe_size}
            groomHeight={contract.customers?.groom_height}
            groomWeight={contract.customers?.groom_weight}
            groomShoeSize={contract.customers?.groom_shoe_size}
          />
        </div>

        <div data-section-payment className="flex flex-col gap-4 px-1">
          <FinancialDashboard
            totalAmount={contract.total_amount}
            paidAmount={contract.paid_amount}
            remainingAmount={contract.remaining_amount}
            onPaymentClick={onPaymentClick}
            subtotal={contract.total_amount + (contract.discount_amount || 0)}
            discountAmount={contract.discount_amount}
            estimatedProfit={estimatedProfit}
            hrCost={hrCost > 0 ? hrCost : undefined}
            printingCost={printingCost > 0 ? printingCost : undefined}
          />

          <PaymentPlanCard
            paymentPlans={paymentPlans}
            onCollectPlan={(planId) => onCollectPlan?.(planId)}
            contractRemaining={contract.remaining_amount}
          />

          <PaymentReceiptsCard payments={payments} />
        </div>

        <WorkflowStepper
          contract={contract}
          events={contract.contract_events || []}
        />
      </div>

      {/* Sentinel */}
      <div ref={tabSentinelRef} className="h-0 w-full" />

      {/* MobileTabNav */}
      <MobileTabNav
        headerVisible={headerVisible}
        tabsMerged={tabsMerged}
        activeTab={activeTab}
        onTabClick={onTabClick}
        setActiveTab={setActiveTab}
      />

      <div className="flex flex-col gap-4 px-0 mt-4">
        <div id="section-events">
          <EventTimeline
            events={contract.contract_events || []}
            tasks={contract.work_tasks || []}
            activeEmployees={activeEmployees}
            activeVendors={activeVendors}
            onRefresh={refreshContract}
            onTaskAdded={onTaskAdded}
            onTaskDeleted={onTaskDeleted}
            onTaskStatusChange={onTaskStatusChange}
            onAddEvent={onAddEvent}
            onEventDeleted={onEventDeleted}
          />
        </div>

        <div id="section-actions">
          <QuickActionsGrid
            onAction={onQuickAction}
            paymentLabel={contract.remaining_amount > 0 ? "Thu tiền" : "Phát sinh"}
          />
        </div>

        {/* Mobile/tablet: header TopActionBar bị ẩn dưới lg nên nút Xuất file hợp đồng phải nằm trong trang. */}
        <Link
          href={`/contracts/${contract.id}/print?isExportMode=true`}
          className="btn btn-primary w-full justify-center mb-4"
        >
          <Download size={16} />
          <span>Xuất file hợp đồng (PDF)</span>
        </Link>

        {/* ⚡ Lazy load gallery - mobile */}
        <div id="section-drive-mobile">
          <LazyLoad fallback={<SkeletonCard className="h-64" />}>
            <DriveGalleryBlock contractId={contract.id} initialGalleries={initialGalleries} />
          </LazyLoad>
        </div>

        <div id="section-notes">
          <LazyLoad fallback={<SkeletonCard className="h-64" />}>
            <NotesTimeline contractId={contract.id} />
          </LazyLoad>
        </div>

        <ServiceDetailsBlock
          items={contract.contract_items || []}
          totalAmount={contract.total_amount}
          discountAmount={contract.discount_amount}
          contractId={contract.id}
          isCancelled={isCancelled}
          printOrderCodeById={printOrderCodeById}
          onAddAddon={onAddAddon}
          onAddonDeleted={refreshContract}
        />

        <CostumesBlock reservations={reservations} contractId={contract.id} onStatusChange={onMuteRealtime} onAdd={() => onQuickAction("costume")} />

        <div id="section-print">
          <PrintOrdersBlock
            orders={printOrders}
            contractId={contract.id}
            customerName={contract.customers?.full_name}
            contractCode={contract.contract_code}
            remainingAmount={contract.remaining_amount}
            addonSummaryByOrderId={addonSummaryByOrderId}
            onStatusChange={onMuteRealtime}
            onAddonRemoved={refreshContract}
            onAdd={() => onQuickAction("print")}
          />
        </div>
      </div>
    </div>
  );
}
