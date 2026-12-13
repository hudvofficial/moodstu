"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  CalendarClock,
  ExternalLink,
  FileSpreadsheet,
  History,
  Percent,
  Phone,
  Printer,
  ReceiptText,
  RotateCcw,
  Wallet,
} from "lucide-react";
import { writeInventoryCredit } from "@/app/actions/inventory-credit-actions";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { invalidateFinanceAfterWrite, invalidateInventoryAfterWrite } from "@/lib/cache-invalidation";
import {
  creditFilterLabels,
  creditFilters,
  parseCreditVnd,
  type CreditFilter,
  type CreditDue,
  type CreditReceipt,
  type CreditSale,
  type CreditView,
} from "@/lib/inventory-credit";
import { formatVnd } from "@/lib/utils";
import { PAYMENT_METHOD_OPTIONS } from "@/types/contract-constants";

export function CreditFilterSelect({ filter }: { filter: CreditFilter }) {
  const [value, setValue] = useState<string>(filter);
  return (
    <div>
      <Input unstyled type="hidden" name="filter" value={value} />
      <SimpleSelect
        label="Trạng thái"
        value={value}
        onChange={setValue}
        options={creditFilters.map((key) => ({ value: key, label: creditFilterLabels[key] }))}
      />
    </div>
  );
}

const dueLabel: Record<CreditDue, string> = {
  open: "Chưa đến hạn",
  unscheduled: "Chưa hẹn",
  soon: "Sắp đến hạn",
  today: "Đến hạn hôm nay",
  overdue: "Quá hạn",
  closed: "Hết phải thu",
};

const dueBadgeClass: Record<CreditDue, string> = {
  open: "bg-bg-hover text-text-secondary",
  unscheduled: "bg-bg-hover text-text-muted",
  soon: "bg-warning/15 text-warning",
  today: "bg-warning/20 text-warning",
  overdue: "bg-error/10 text-error",
  closed: "bg-success/10 text-success",
};

const fmtDate = (value: string) => value.split("-").reverse().join("/");
const code = (sale: CreditSale) => `BT-${sale.code}`;
type Operation =
  | { kind: "collect"; sale?: CreditSale }
  | { kind: "reschedule" | "adjust" | "refund"; sale: CreditSale }
  | { kind: "void"; receipt: CreditReceipt };

const titles = {
  collect: "Thu nợ bán thiệp",
  reschedule: "Đổi ngày hẹn",
  adjust: "Giảm trừ / trả hàng",
  refund: "Ghi nhận đã hoàn tiền",
  void: "Hủy phiếu thu nhập sai",
};

export function CreditSalesDetail({
  customer,
  name,
  phone,
  today,
  canAdjust,
  sales,
  period,
  from,
  to,
}: {
  customer: string;
  name: string;
  phone: string | null;
  today: string;
  canAdjust: boolean;
  sales: CreditSale[];
  period: CreditView["period"];
  from: string | null;
  to: string | null;
}) {
  const router = useRouter();
  const [operation, setOperation] = useState<Operation | null>(null);
  const payable = sales.filter((s) => s.remaining > 0);
  const totalRemaining = sales.reduce((sum, s) => sum + s.remaining, 0);

  return (
    <section className="space-y-4">
      {/* ── Customer Header Card ── */}
      <div className="card-base flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ReceiptText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-h3 truncate text-text-primary">
              {name}
              {phone && ` · ${phone}`}
            </h2>
            <p className="text-caption text-text-secondary flex flex-wrap items-center gap-x-2">
              <span>{sales.length} đơn hàng</span>
              {totalRemaining > 0 && (
                <span>
                  · Còn phải thu <strong className="text-text-primary tabular-nums">{formatVnd(totalRemaining)}</strong>
                </span>
              )}
              {phone && (
                <span className="hidden sm:inline-flex items-center gap-1 text-text-muted">
                  <Phone className="h-3 w-3" />
                  {phone}
                </span>
              )}
            </p>
          </div>
        </div>
        {payable.length > 0 && (
          <Button
            variant="primary"
            className="min-h-11 sm:min-h-10 gap-2 shrink-0"
            onClick={() => setOperation({ kind: "collect" })}
          >
            <Wallet className="h-4 w-4" />
            <span>Thu theo đối tác</span>
          </Button>
        )}
      </div>

      {/* ── Period Statement ── */}
      {period && from && to && (
        <div className="card-base p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet className="h-4 w-4" />
              </div>
              <h3 className="text-body font-semibold text-text-primary">
                Bảng kê {fmtDate(from)} – {fmtDate(to)}
              </h3>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="min-h-10 gap-1.5 print:hidden"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" />
              <span>In bảng kê</span>
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(
              [
                ["Dư phải thu đầu kỳ", period.opening, false],
                ["Bán phát sinh", period.sold, false],
                ["Giảm trừ", period.reduction, false],
                ["Đã thu", period.collected, false],
                ["Đã hoàn tiền", period.refund, false],
                ["Cần hoàn đầu kỳ", period.opening_refund, false],
                ["Cần hoàn cuối kỳ", period.closing_refund, period.closing_refund > 0],
                ["Dư phải thu cuối kỳ", period.closing, period.closing > 0],
              ] as const
            ).map(([label, value, emphasize]) => (
              <div
                key={label}
                className={`rounded-xl border p-3 ${
                  emphasize ? "border-primary/25 bg-primary/5" : "border-border/60 bg-bg-hover/40"
                }`}
              >
                <dt className="text-caption text-text-secondary">{label}</dt>
                <dd className="mt-1 text-body font-bold tabular-nums text-text-primary">{formatVnd(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* ── Empty Sales State ── */}
      {!sales.length && (
        <div className="card-base py-12 px-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-bg-hover text-text-muted">
            <ReceiptText className="h-5 w-5" />
          </div>
          <p className="text-body-sm font-medium text-text-primary">Không có đơn khớp bộ lọc.</p>
          <p className="mt-1 text-caption text-text-secondary">
            Chọn trạng thái &ldquo;Tất cả&rdquo; hoặc điều chỉnh khoảng ngày bảng kê để xem lại các đơn cũ.
          </p>
        </div>
      )}

      {/* ── Sales Cards ── */}
      <div className="space-y-3">
        {sales.map((sale) => (
          <article key={sale.id} className="card-base p-4 sm:p-5 space-y-3">
            {/* Top row */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-body font-semibold text-text-primary">
                    {code(sale)} · {sale.item_name}
                  </h3>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${dueBadgeClass[sale.due_status]}`}
                  >
                    {dueLabel[sale.due_status]}
                    {sale.due_on && ` · ${fmtDate(sale.due_on)}`}
                  </span>
                </div>
                <p className="text-body-sm text-text-secondary">
                  Giao {fmtDate(sale.sold_on)} · {sale.quantity} × {formatVnd(sale.price)}
                </p>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <div className="text-caption text-text-muted">
                  {sale.to_refund > 0 ? "Cần hoàn" : "Còn nợ"}
                </div>
                <strong
                  className={`text-body-lg font-bold tabular-nums ${
                    sale.to_refund > 0
                      ? "text-info"
                      : sale.due_status === "overdue"
                        ? "text-error"
                        : "text-text-primary"
                  }`}
                >
                  {sale.to_refund > 0 ? `Cần hoàn ${formatVnd(sale.to_refund)}` : `Còn nợ ${formatVnd(sale.remaining)}`}
                </strong>
              </div>
            </div>

            {/* Summary strip */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-bg-hover/60 px-3 py-2 text-body-sm text-text-secondary tabular-nums">
              <span>
                Giá trị sau giảm <strong className="text-text-primary">{formatVnd(sale.net_sale)}</strong>
              </span>
              <span className="text-border">·</span>
              <span>
                Đã thu <strong className="text-success">{formatVnd(sale.collected)}</strong>
              </span>
              {sale.refunded > 0 && (
                <>
                  <span className="text-border">·</span>
                  <span>
                    Đã hoàn <strong className="text-info">{formatVnd(sale.refunded)}</strong>
                  </span>
                </>
              )}
            </div>

            {sale.note && (
              <p className="break-words text-body-sm text-text-secondary italic">&ldquo;{sale.note}&rdquo;</p>
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {sale.remaining > 0 && (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    className="min-h-11 sm:min-h-9 gap-1.5"
                    onClick={() => setOperation({ kind: "collect", sale })}
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    <span>Thu nợ</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9 gap-1.5"
                    onClick={() => setOperation({ kind: "reschedule", sale })}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>Đổi hẹn</span>
                  </Button>
                </>
              )}
              {canAdjust && sale.net_sale > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 sm:min-h-9 gap-1.5"
                  onClick={() => setOperation({ kind: "adjust", sale })}
                >
                  <Percent className="h-3.5 w-3.5" />
                  <span>Giảm trừ / trả hàng</span>
                </Button>
              )}
              {canAdjust && sale.to_refund > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-9 gap-1.5 border-info/40 text-info hover:bg-info/10"
                  onClick={() => setOperation({ kind: "refund", sale })}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Ghi hoàn tiền</span>
                </Button>
              )}
            </div>

            {/* History collapsible */}
            {(sale.collections.length > 0 || sale.adjustments.length > 0 || sale.refunds.length > 0) && (
              <details className="rounded-xl border border-border/60 bg-bg-hover/30 px-3.5 py-1">
                <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-body-sm font-medium text-text-secondary select-none hover:text-text-primary">
                  <History className="h-4 w-4 text-text-muted" />
                  <span>
                    Lịch sử thu và điều chỉnh (
                    {sale.collections.length + sale.adjustments.length + sale.refunds.length})
                  </span>
                </summary>
                <ul className="mt-1 space-y-1.5 border-t border-border/50 pb-2.5 pt-2 text-body-sm">
                  {sale.collections.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-bg-card/80">
                      <span className={r.voided ? "text-text-muted line-through" : "text-text-primary"}>
                        {fmtDate(r.date)} · Thu <strong className="tabular-nums">{formatVnd(r.amount)}</strong>
                        {r.voided && " · Đã hủy"}
                      </span>
                      <div className="flex items-center gap-2">
                        {!r.voided && (
                          <Link
                            className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary/10"
                            href={`/finance/receipts/${r.id}`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Xem phiếu</span>
                          </Link>
                        )}
                        {canAdjust && !r.voided && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="min-h-11 sm:min-h-8 text-xs text-error hover:bg-error/10"
                            onClick={() => setOperation({ kind: "void", receipt: r })}
                          >
                            Hủy phiếu nhập sai
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                  {sale.adjustments.map((a, i) => (
                    <li key={`adjust:${i}`} className="px-2 py-1 text-text-secondary">
                      {fmtDate(a.date)} · Giảm <strong className="tabular-nums text-text-primary">{formatVnd(a.amount)}</strong> · Trả {a.returned}, nhập lại {a.restocked} · {a.reason}
                    </li>
                  ))}
                  {sale.refunds.map((r) => (
                    <li key={r.id} className="px-2 py-1 text-text-secondary">
                      {fmtDate(r.date)} · Hoàn <strong className="tabular-nums text-info">{formatVnd(r.amount)}</strong> · {r.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </article>
        ))}
      </div>

      {operation && (
        <OperationForm
          op={operation}
          payable={payable}
          customer={customer}
          today={today}
          onClose={() => setOperation(null)}
          onDone={() => {
            setOperation(null);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

function OperationForm({
  op,
  payable,
  customer,
  today,
  onClose,
  onDone,
}: {
  op: Operation;
  payable: CreditSale[];
  customer: string;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const sale = "sale" in op ? op.sale : undefined;
  const [date, setDate] = useState(today);
  const [due, setDue] = useState(sale?.due_on ?? "");
  const [amount, setAmount] = useState(
    String(op.kind === "refund" ? op.sale.to_refund : op.kind === "collect" && sale ? sale.remaining : ""),
  );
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
  const allocations = candidates.flatMap((s) => {
    const value = parseCreditVnd(shares[s.id] ?? "");
    return value ? [{ sale: s.id, amount: value }] : [];
  });
  const sum = allocations.reduce((total, a) => total + a.amount, 0);
  const overRemaining = candidates.some(
    (s) =>
      (parseCreditVnd(shares[s.id] ?? "") ?? 0) > s.remaining ||
      (shares[s.id] && parseCreditVnd(shares[s.id]) === undefined),
  );
  const formId = "credit-operation-form";
  const valid =
    op.kind === "collect"
      ? validMoney && Boolean(date) && sum === amountValue && !overRemaining
      : reason.trim().length >= 3 &&
        (op.kind === "void" ||
          (op.kind === "reschedule"
            ? !due || due >= op.sale.sold_on
            : validMoney &&
              (op.kind === "refund"
                ? amountValue <= op.sale.to_refund
                : /^\d+$/.test(quantity) &&
                  /^\d+$/.test(restock) &&
                  Number(restock) <= Number(quantity) &&
                  amountValue <= op.sale.net_sale)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    const request =
      op.kind === "collect"
        ? { kind: op.kind, customer, amount: amountValue, date, method, note: reason.trim(), allocations }
        : op.kind === "reschedule"
          ? { kind: op.kind, sale: op.sale.id, due: due || null, expectedDue: op.sale.due_on, reason }
          : op.kind === "void"
            ? { kind: op.kind, receipt: op.receipt.id, date: today, reason }
            : op.kind === "refund"
              ? { kind: op.kind, sale: op.sale.id, amount: amountValue, method, date: today, reason }
              : {
                  kind: op.kind,
                  sale: op.sale.id,
                  amount: amountValue,
                  quantity: Number(quantity),
                  restock: Number(restock),
                  date: today,
                  reason,
                };
    const payload = JSON.stringify(request);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: crypto.randomUUID() };
    try {
      const result = await writeInventoryCredit(attempt.current.id, request);
      if (!result.success) {
        setError(result.error);
        return;
      }
      await Promise.allSettled([invalidateFinanceAfterWrite(), invalidateInventoryAfterWrite()]);
      onDone();
    } catch {
      setError("Chưa xác nhận được kết quả. Thử lại cùng dữ liệu hoặc đối chiếu trước khi ghi thao tác khác.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  return (
    <UnifiedModal
      isOpen
      title={titles[op.kind]}
      description={sale ? `${code(sale)} · ${sale.item_name}` : undefined}
      onClose={() => {
        if (!busy) onClose();
      }}
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Đóng
          </Button>
          <Button type="submit" form={formId} disabled={!valid || busy}>
            {busy ? "Đang ghi…" : "Xác nhận"}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-3">
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <fieldset disabled={busy} className="space-y-3">
          {op.kind === "collect" && (
            <>
              <Input
                label="Ngày nhận tiền"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
              <CurrencyInput
                label="Số thực nhận"
                value={amount}
                parseInput={parseCreditVnd}
                onChange={(value) => {
                  setAmount(value);
                  if (sale) setShares({ [sale.id]: value });
                }}
              />
              {!sale && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      let left = amountValue;
                      setShares(
                        Object.fromEntries(
                          payable.map((s) => {
                            const take = Math.min(s.remaining, left);
                            left -= take;
                            return [s.id, String(take || "")];
                          }),
                        ),
                      );
                    }}
                  >
                    Gợi ý cấn theo ngày hẹn
                  </Button>
                  <p className="text-caption text-text-secondary">
                    Phân bổ cho các đơn đang hiển thị; có thể đổi số cấn trước khi lưu.
                  </p>
                  {payable.map((s) => (
                    <CurrencyInput
                      key={s.id}
                      label={`${code(s)} · còn ${formatVnd(s.remaining)}`}
                      value={shares[s.id] ?? ""}
                      parseInput={parseCreditVnd}
                      onChange={(value) => setShares((prev) => ({ ...prev, [s.id]: value }))}
                    />
                  ))}
                </>
              )}
              <p aria-live="polite" className={`text-body-sm ${sum === amountValue && validMoney ? "text-text-secondary" : "text-error"}`}>
                Đã phân bổ <strong className="tabular-nums">{formatVnd(sum)}</strong> /{" "}
                <strong className="tabular-nums">{formatVnd(amountValue)}</strong>
                {overRemaining && " · có đơn vượt số còn nợ"}
              </p>
            </>
          )}
          {op.kind === "reschedule" && (
            <Input
              label="Ngày hẹn mới (trống nếu chưa hẹn)"
              type="date"
              min={op.sale.sold_on}
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          )}
          {op.kind === "void" && (
            <p className="rounded-lg bg-error/5 p-3 text-body-sm text-text-secondary">
              Hủy phiếu {formatVnd(op.receipt.amount)} ngày {fmtDate(op.receipt.date)} sẽ mở lại nợ ở tất cả đơn đã cấn.
              Không hoàn kho. Không dùng nếu tiền đã nhận thật và cần trả lại.
            </p>
          )}
          {op.kind === "adjust" && (
            <>
              <CurrencyInput label="Giá trị giảm trừ" value={amount} parseInput={parseCreditVnd} onChange={setAmount} />
              <Input
                label="Số thiệp trả (0 nếu chỉ giảm giá)"
                type="number"
                min={0}
                max={op.sale.quantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
              <Input
                label="Số thiệp đủ điều kiện nhập lại"
                type="number"
                min={0}
                max={quantity}
                value={restock}
                onChange={(e) => setRestock(e.target.value)}
              />
              <p className="text-caption text-text-secondary">
                Giảm trừ sẽ cấn nợ trước. Phần vượt nợ hiện thành khoản cần hoàn, chưa ghi tiền ra.
              </p>
            </>
          )}
          {op.kind === "refund" && (
            <>
              <CurrencyInput
                label="Số thực tế đã hoàn"
                value={amount}
                parseInput={parseCreditVnd}
                onChange={setAmount}
              />
              <p className="text-caption text-text-secondary">
                Chỉ xác nhận khi đã trả tiền. Khoản này không phải chi phí vận hành.
              </p>
            </>
          )}
          {(op.kind === "collect" || op.kind === "refund") && (
            <SimpleSelect
              label="Phương thức"
              value={method}
              onChange={setMethod}
              options={PAYMENT_METHOD_OPTIONS}
            />
          )}
          <Input
            label={op.kind === "collect" ? "Tham chiếu / ghi chú" : "Lý do *"}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            required={op.kind !== "collect"}
          />
        </fieldset>
      </form>
    </UnifiedModal>
  );
}
