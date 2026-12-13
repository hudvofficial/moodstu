"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { writeInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { invalidateFinanceAfterWrite, invalidateInventoryAfterWrite } from "@/lib/cache-invalidation";
import { creditFilterLabels, creditFilters, parseCreditVnd, type CreditFilter, type CreditDue, type CreditReceipt, type CreditSale, type CreditView } from "@/lib/inventory-credit";
import { formatVnd } from "@/lib/utils";
import { PAYMENT_METHOD_OPTIONS } from "@/types/contract-constants";

export function CreditFilterSelect({ filter }: { filter: CreditFilter }) {
  const [value, setValue] = useState<string>(filter);
  return <div>
    <Input unstyled type="hidden" name="filter" value={value} />
    <SimpleSelect label="Trạng thái" value={value} onChange={setValue} options={creditFilters.map(key => ({ value: key, label: creditFilterLabels[key] }))} />
  </div>;
}

const dueLabel: Record<CreditDue, string> = { open: "Chưa đến hạn", unscheduled: "Chưa hẹn", soon: "Sắp đến hạn", today: "Đến hạn hôm nay", overdue: "Quá hạn", closed: "Hết phải thu" };
const fmtDate = (value: string) => value.split("-").reverse().join("/");
const code = (sale: CreditSale) => `BT-${sale.code}`;
type Operation = { kind: "collect"; sale?: CreditSale } | { kind: "reschedule" | "adjust" | "refund"; sale: CreditSale } | { kind: "void"; receipt: CreditReceipt };
const titles = { collect: "Thu nợ bán thiệp", reschedule: "Đổi ngày hẹn", adjust: "Giảm trừ / trả hàng", refund: "Ghi nhận đã hoàn tiền", void: "Hủy phiếu thu nhập sai" };

export function CreditSalesDetail({ customer, name, phone, today, canAdjust, sales, period, from, to }: {
  customer: string; name: string; phone: string | null; today: string; canAdjust: boolean; sales: CreditSale[];
  period: CreditView["period"]; from: string | null; to: string | null;
}) {
  const router = useRouter();
  const [operation, setOperation] = useState<Operation | null>(null);
  const payable = sales.filter(s => s.remaining > 0);
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-h3">{name}{phone && ` · ${phone}`}</h2>
      {payable.length > 0 && <Button className="min-h-11" onClick={() => setOperation({ kind: "collect" })}>Thu theo đối tác</Button>}
    </div>
    {period && from && to && <div className="card-base p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Bảng kê {fmtDate(from)} – {fmtDate(to)}</h3>
        <Button variant="outline" className="min-h-11 print:hidden" onClick={() => window.print()}>In bảng kê</Button></div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Dư phải thu đầu kỳ", period.opening], ["Bán phát sinh", period.sold], ["Giảm trừ", period.reduction], ["Đã thu", period.collected],
          ["Đã hoàn tiền", period.refund], ["Cần hoàn đầu kỳ", period.opening_refund], ["Cần hoàn cuối kỳ", period.closing_refund], ["Dư phải thu cuối kỳ", period.closing]] as const).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd className="font-semibold">{formatVnd(value)}</dd></div>)}
      </dl>
    </div>}
    {!sales.length && <p>Không có đơn khớp bộ lọc.</p>}
    {sales.map(sale => <article key={sale.id} className="card-base p-4 space-y-2">
      <div className="flex flex-wrap justify-between gap-2">
        <div><h3 className="font-semibold">{code(sale)} · {sale.item_name}</h3>
          <p className="text-text-secondary">Giao {fmtDate(sale.sold_on)} · {sale.quantity} × {formatVnd(sale.price)}</p></div>
        <div><strong>{sale.to_refund > 0 ? `Cần hoàn ${formatVnd(sale.to_refund)}` : `Còn nợ ${formatVnd(sale.remaining)}`}</strong>
          <p className={sale.due_status === "overdue" ? "text-error" : "text-text-secondary"}>{dueLabel[sale.due_status]}{sale.due_on && ` · ${fmtDate(sale.due_on)}`}</p></div>
      </div>
      <p>Giá trị sau giảm {formatVnd(sale.net_sale)} · Đã thu {formatVnd(sale.collected)}{sale.refunded > 0 && ` · Đã hoàn ${formatVnd(sale.refunded)}`}</p>
      {sale.note && <p className="break-words text-text-secondary">{sale.note}</p>}
      <div className="flex flex-wrap gap-2">
        {sale.remaining > 0 && <>
          <Button variant="outline" className="min-h-11" onClick={() => setOperation({ kind: "collect", sale })}>Thu nợ</Button>
          <Button variant="ghost" className="min-h-11" onClick={() => setOperation({ kind: "reschedule", sale })}>Đổi hẹn</Button>
        </>}
        {canAdjust && sale.net_sale > 0 && <Button variant="ghost" className="min-h-11" onClick={() => setOperation({ kind: "adjust", sale })}>Giảm trừ / trả hàng</Button>}
        {canAdjust && sale.to_refund > 0 && <Button variant="outline" className="min-h-11" onClick={() => setOperation({ kind: "refund", sale })}>Ghi hoàn tiền</Button>}
      </div>
      {(sale.collections.length > 0 || sale.adjustments.length > 0 || sale.refunds.length > 0) && <details>
        <summary className="min-h-11 py-2 cursor-pointer">Lịch sử thu và điều chỉnh</summary>
        <ul className="grid gap-1">
          {sale.collections.map(r => <li key={r.id} className="flex flex-wrap items-center gap-x-3">
            <span>{fmtDate(r.date)} · Thu {formatVnd(r.amount)}{r.voided && " · Đã hủy"}</span>
            {!r.voided && <Link className="inline-flex min-h-11 items-center underline" href={`/finance/receipts/${r.id}`}>Xem phiếu</Link>}
            {canAdjust && !r.voided && <Button variant="ghost" className="min-h-11" onClick={() => setOperation({ kind: "void", receipt: r })}>Hủy phiếu nhập sai</Button>}
          </li>)}
          {sale.adjustments.map((a, i) => <li key={`adjust:${i}`}>{fmtDate(a.date)} · Giảm {formatVnd(a.amount)} · Trả {a.returned}, nhập lại {a.restocked} · {a.reason}</li>)}
          {sale.refunds.map(r => <li key={r.id}>{fmtDate(r.date)} · Hoàn {formatVnd(r.amount)} · {r.reason}</li>)}
        </ul>
      </details>}
    </article>)}
    {operation && <OperationForm op={operation} payable={payable} customer={customer} today={today}
      onClose={() => setOperation(null)} onDone={() => { setOperation(null); router.refresh(); }} />}
  </section>;
}

function OperationForm({ op, payable, customer, today, onClose, onDone }: {
  op: Operation; payable: CreditSale[]; customer: string; today: string; onClose: () => void; onDone: () => void;
}) {
  const sale = "sale" in op ? op.sale : undefined;
  const [date, setDate] = useState(today);
  const [due, setDue] = useState(sale?.due_on ?? "");
  const [amount, setAmount] = useState(String(op.kind === "refund" ? op.sale.to_refund : (op.kind === "collect" && sale ? sale.remaining : "")));
  const [shares, setShares] = useState<Record<string, string>>(sale ? { [sale.id]: String(sale.remaining) } : {});
  const amountValue = parseCreditVnd(amount) ?? 0;
  const [method, setMethod] = useState("tien_mat");
  const [reason, setReason] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [restock, setRestock] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ id: string; payload: string } | null>(null);
  const writing = useRef(false);
  const candidates = sale ? [sale] : payable;
  const validMoney = parseCreditVnd(amount) !== undefined && amountValue > 0;
  const allocations = candidates.flatMap(s => {
    const value = parseCreditVnd(shares[s.id] ?? "");
    return value ? [{ sale: s.id, amount: value }] : [];
  });
  const sum = allocations.reduce((total, a) => total + a.amount, 0);
  const overRemaining = candidates.some(s => (parseCreditVnd(shares[s.id] ?? "") ?? 0) > s.remaining || (shares[s.id] && parseCreditVnd(shares[s.id]) === undefined));
  const formId = "credit-operation-form";
  const valid = op.kind === "collect" ? validMoney && Boolean(date) && sum === amountValue && !overRemaining
    : reason.trim().length >= 3 && (op.kind === "void" || (op.kind === "reschedule" ? !due || due >= op.sale.sold_on
      : validMoney && (op.kind === "refund" ? amountValue <= op.sale.to_refund
        : /^\d+$/.test(quantity) && /^\d+$/.test(restock) && Number(restock) <= Number(quantity) && amountValue <= op.sale.net_sale)));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    const request = op.kind === "collect" ? { kind: op.kind, customer, amount: amountValue, date, method, note: reason.trim(), allocations }
      : op.kind === "reschedule" ? { kind: op.kind, sale: op.sale.id, due: due || null, expectedDue: op.sale.due_on, reason }
      : op.kind === "void" ? { kind: op.kind, receipt: op.receipt.id, date: today, reason }
      : op.kind === "refund" ? { kind: op.kind, sale: op.sale.id, amount: amountValue, method, date: today, reason }
      : { kind: op.kind, sale: op.sale.id, amount: amountValue, quantity: Number(quantity), restock: Number(restock), date: today, reason };
    const payload = JSON.stringify(request);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: crypto.randomUUID() };
    try {
      const result = await writeInventoryCredit(attempt.current.id, request);
      if (!result.success) { setError(result.error); return; }
      await Promise.allSettled([invalidateFinanceAfterWrite(), invalidateInventoryAfterWrite()]);
      onDone();
    } catch {
      setError("Chưa xác nhận được kết quả. Thử lại cùng dữ liệu hoặc đối chiếu trước khi ghi thao tác khác.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  return <UnifiedModal isOpen title={titles[op.kind]} description={sale ? `${code(sale)} · ${sale.item_name}` : undefined}
    onClose={() => { if (!busy) onClose(); }} size="lg" footer={<div className="flex justify-end gap-2">
      <Button variant="outline" onClick={onClose} disabled={busy}>Đóng</Button>
      <Button type="submit" form={formId} disabled={!valid || busy}>{busy ? "Đang ghi…" : "Xác nhận"}</Button>
    </div>}>
    <form id={formId} onSubmit={submit} className="space-y-3">
      {error && <p className="error-text" role="alert">{error}</p>}
      <fieldset disabled={busy} className="space-y-3">
        {op.kind === "collect" && <>
          <Input label="Ngày nhận tiền" type="date" max={today} value={date} onChange={e => setDate(e.target.value)} required />
          <CurrencyInput label="Số thực nhận" value={amount} parseInput={parseCreditVnd} onChange={value => { setAmount(value); if (sale) setShares({ [sale.id]: value }); }} />
          {!sale && <>
            <Button type="button" variant="outline" onClick={() => {
              let left = amountValue;
              setShares(Object.fromEntries(payable.map(s => { const take = Math.min(s.remaining, left); left -= take; return [s.id, String(take || "")]; })));
            }}>Gợi ý cấn theo ngày hẹn</Button>
            <p>Phân bổ cho các đơn đang hiển thị; có thể đổi số cấn trước khi lưu.</p>
            {payable.map(s => <CurrencyInput key={s.id} label={`${code(s)} · còn ${formatVnd(s.remaining)}`} value={shares[s.id] ?? ""} parseInput={parseCreditVnd}
              onChange={value => setShares(prev => ({ ...prev, [s.id]: value }))} />)}
          </>}
          <p aria-live="polite" className={sum === amountValue && validMoney ? "" : "text-error"}>Đã phân bổ {formatVnd(sum)} / {formatVnd(amountValue)}{overRemaining && " · có đơn vượt số còn nợ"}</p>
        </>}
        {op.kind === "reschedule" && <Input label="Ngày hẹn mới (trống nếu chưa hẹn)" type="date" min={op.sale.sold_on} value={due} onChange={e => setDue(e.target.value)} />}
        {op.kind === "void" && <p>Hủy phiếu {formatVnd(op.receipt.amount)} ngày {fmtDate(op.receipt.date)} sẽ mở lại nợ ở tất cả đơn đã cấn. Không hoàn kho. Không dùng nếu tiền đã nhận thật và cần trả lại.</p>}
        {op.kind === "adjust" && <>
          <CurrencyInput label="Giá trị giảm trừ" value={amount} parseInput={parseCreditVnd} onChange={setAmount} />
          <Input label="Số thiệp trả (0 nếu chỉ giảm giá)" type="number" min={0} max={op.sale.quantity} value={quantity} onChange={e => setQuantity(e.target.value)} />
          <Input label="Số thiệp đủ điều kiện nhập lại" type="number" min={0} max={quantity} value={restock} onChange={e => setRestock(e.target.value)} />
          <p>Giảm trừ sẽ cấn nợ trước. Phần vượt nợ hiện thành khoản cần hoàn, chưa ghi tiền ra.</p>
        </>}
        {op.kind === "refund" && <><CurrencyInput label="Số thực tế đã hoàn" value={amount} parseInput={parseCreditVnd} onChange={setAmount} />
          <p>Chỉ xác nhận khi đã trả tiền. Khoản này không phải chi phí vận hành.</p></>}
        {(op.kind === "collect" || op.kind === "refund") && <SimpleSelect label="Phương thức" value={method} onChange={setMethod} options={PAYMENT_METHOD_OPTIONS} />}
        <Input label={op.kind === "collect" ? "Tham chiếu / ghi chú" : "Lý do *"} value={reason} maxLength={500}
          onChange={e => setReason(e.target.value)} required={op.kind !== "collect"} />
      </fieldset>
    </form>
  </UnifiedModal>;
}
