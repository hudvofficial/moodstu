import { CURRENCY_SYMBOL, formatCurrency, formatVnd } from "@/lib/utils";
import { compactAmount } from "./model";

export function Amount({ value, compact, signed }: { value: number; compact?: boolean; signed?: boolean }) {
  const amount = compact ? compactAmount(value) : { value: formatCurrency(value), unit: CURRENCY_SYMBOL };
  return (
    <strong title={formatVnd(value)} className="fd-amount">
      {signed && value > 0 && "+"}{amount.value} <small>{amount.unit}</small>
    </strong>
  );
}
