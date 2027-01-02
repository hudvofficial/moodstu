"use client";

import { useState } from "react";
import { ChartNoAxesCombined, Check, ChevronRight, Plus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Thread } from "@/components/dashboard/desktop/thread";
import { formatDate, formatVnd } from "@/lib/utils";
import { hasCollectableBalance } from "@/lib/contracts/payment-plans";
import { PAYMENT_STATUS_MAP } from "@/types/contract-constants";
import type { Contract, Payment, PaymentPlan } from "@/types/contract";
import {
  getPaymentSchedule, getPlanAmountLabel, getPlanLabel, getPlanPaidAmount, getPlanState,
} from "../detail/payment-schedule";
import PaymentReceiptsCard from "../detail/payment-receipts-card";
import { ContractValue } from "./summary";
import { SectionTabs } from "./section-tabs";

export function BalanceCard({ contract, onCollect }: { contract: Contract; onCollect: () => void }) {
  const { total_amount: total, paid_amount: paid, remaining_amount: remaining } = contract;
  const due = hasCollectableBalance(remaining);
  const progress = total > 0 ? Math.min(100, Math.max(0, paid / total * 100)) : due ? 0 : 100;
  return (
    <section className="da-card da-metric ct-balance" data-metric="earned" data-section-payment>
      <Thread />
      <div className="ct-balance-top">
        <div>
          <h2><Wallet size={17} />{remaining < 0 ? "Thu dư" : due ? "Còn phải thu" : "Đã thu đủ"}</h2>
          <div className="da-value"><ContractValue value={Math.abs(remaining)} /></div>
        </div>
        <Button unstyled className="ct-collect" onClick={onCollect}>
          <Plus size={16} />{due ? "Thu tiền" : "Thu phát sinh"}
        </Button>
      </div>
      <div>
        <div className="ct-balance-stats">
          <span>Đã thu <strong>{formatVnd(paid)}</strong></span>
          <span>Tổng <strong>{formatVnd(total)}</strong></span>
        </div>
        <div className="ct-track" role="progressbar" aria-label="Tỷ lệ đã thu"
          aria-valuenow={Math.round(progress)} title={"Đã thu " + Math.round(progress) + "%"}>
          <i style={{ width: `${progress}%` }} />
        </div>
      </div>
    </section>
  );
}

interface MoneyProps {
  contract: Contract;
  payments: Payment[];
  paymentPlans: PaymentPlan[];
  onCollectPlan?: (id: string) => void;
  canViewFinance: boolean;
  estimatedProfit: number | null;
  hrCost: number;
  printingCost: number;
}

function Installments({ contract, paymentPlans, onCollectPlan }: Pick<MoneyProps, "contract" | "paymentPlans" | "onCollectPlan">) {
  const { sortedPlans, nextPlan, canCollect, paidPlanCount, activePlans } =
    getPaymentSchedule(paymentPlans, contract.remaining_amount);
  if (!sortedPlans.length) return <p className="ct-empty">Chưa có kế hoạch thanh toán</p>;
  return (
    <ol className="ct-plans" aria-label={`Đã thu ${paidPlanCount}/${activePlans.length} đợt`}>
      {sortedPlans.map((plan, index) => {
        const status = getPlanState(plan);
        const next = plan.id === nextPlan?.id;
        const paid = status === "paid";
        const cancelled = status === "cancelled";
        const collectable = !!onCollectPlan && canCollect && !paid && !cancelled;
        const name = getPlanLabel(plan);
        const details = (
          <>
            <span className="ct-plan-number">{paid ? <Check size={15} /> : index + 1}</span>
            <span className="ct-plan-stage">
              <strong>{name}</strong>
              <small>{plan.due_date ? formatDate(plan.due_date) : "Chưa có hạn thu"}
                {status === "partial" && ` · Đã thu ${formatVnd(getPlanPaidAmount(plan))}`}
              </small>
            </span>
            <strong className="ct-amount">{getPlanAmountLabel(plan, status)}</strong>
            <span className="ct-plan-state">
              {paid ? "Đã thu" : cancelled ? "Đã hủy" : collectable ? "Thu" : "Đã tất toán"}
            </span>
          </>
        );
        return (
          <li key={plan.id} data-state={status} data-next={next}>
            {collectable ? (
              <Button unstyled className="ct-plan" onClick={() => onCollectPlan(plan.id)}
                aria-label={`Thu ${name}${next ? " · Tiếp theo" : ""}`} title={next ? "Đợt thu tiếp theo" : `Thu ${name}`}>
                {details}
              </Button>
            ) : <div className="ct-plan">{details}</div>}
          </li>
        );
      })}
    </ol>
  );
}

function ProfitEstimate({ estimatedProfit: profit, hrCost, printingCost }: MoneyProps) {
  return (
    <details className="ct-estimate">
      <summary>
        <ChartNoAxesCombined size={15} />Lợi nhuận dự tính
        {profit == null ? <small>Chưa xác định</small> : (
          <strong className={profit >= 0 ? "ct-green" : "ct-red"}>{profit > 0 && "+"}{formatVnd(profit)}</strong>
        )}
        <ChevronRight size={15} />
      </summary>
      {profit == null ? <p>Chưa ghi chi phí nhân sự hoặc in ấn.</p> : (
        <dl>
          <div><dt>Chi phí nhân sự</dt><dd>{formatVnd(hrCost)}</dd></div>
          <div><dt>Chi phí in ấn</dt><dd>{formatVnd(printingCost)}</dd></div>
        </dl>
      )}
      <p>Ước tính theo giá trị hợp đồng sau giảm giá, trừ chi phí nhân sự và đơn in chưa hủy.</p>
    </details>
  );
}

export function PaymentSection(props: MoneyProps) {
  const [active, setActive] = useState<"plan" | "receipts">("plan");
  return (
    <section className="da-card ct-section ct-money">
      <SectionTabs<"plan" | "receipts"> label="Thanh toán" active={active} select={setActive} items={[
        { key: "plan", label: "Kế hoạch thanh toán" },
        { key: "receipts", label: "Phiếu thu", count: props.payments.length },
      ]} />
      <div className="ct-region" key={active}>
        {active === "plan" ? <Installments {...props} /> : (
          <>
            <p className="ct-payment-status">{PAYMENT_STATUS_MAP[props.contract.payment_status]}</p>
            <PaymentReceiptsCard payments={props.payments} embedded canViewFinance={props.canViewFinance} />
          </>
        )}
      </div>
      {props.canViewFinance && <ProfitEstimate {...props} />}
    </section>
  );
}
