import type { ReceivableAgingResult } from "@/types/finance-intelligence";

interface AgingRow {
  key: string;
  name: string;
  value: number;
  count: number;
  dotClass: string;
  barClass: string;
  valueClass: string;
}

export function agingRows(data: ReceivableAgingResult | null): AgingRow[] {
  if (!data) return [];
  // M3: tuổi nợ đếm từ ngày GIAO sản phẩm; chưa giao = chờ giao
  return [
    {
      key: "not_delivered",
      name: "Chờ giao",
      value: data.not_delivered?.total ?? 0,
      count: data.not_delivered?.count ?? 0,
      dotClass: "bg-primary",
      barClass: "bg-primary",
      valueClass: "text-text-primary",
    },
    ...(data.delivered_no_date?.count
      ? [
          {
            key: "delivered_no_date",
            name: "Giao thiếu ngày",
            value: data.delivered_no_date.total,
            count: data.delivered_no_date.count,
            dotClass: "bg-warning",
            barClass: "bg-warning",
            valueClass: "text-warning",
          },
        ]
      : []),
    ...(data.credit_no_due?.count
      ? [
          {
            key: "credit_no_due",
            name: "Thiệp chưa hẹn",
            value: data.credit_no_due.total,
            count: data.credit_no_due.count,
            dotClass: "bg-info",
            barClass: "bg-info",
            valueClass: "text-info",
          },
        ]
      : []),
    ...(data.credit_not_overdue?.count
      ? [
          {
            key: "credit_not_overdue",
            name: "Thiệp chưa quá hạn",
            value: data.credit_not_overdue.total,
            count: data.credit_not_overdue.count,
            dotClass: "bg-info",
            barClass: "bg-info",
            valueClass: "text-info",
          },
        ]
      : []),
    {
      key: "0_30",
      name: "0–30 ngày",
      value: data["0_30"].total,
      count: data["0_30"].count,
      dotClass: "bg-info",
      barClass: "bg-info",
      valueClass: "text-text-primary",
    },
    {
      key: "31_60",
      name: "31–60 ngày",
      value: data["31_60"].total,
      count: data["31_60"].count,
      dotClass: "bg-warning",
      barClass: "bg-warning",
      valueClass: "text-warning",
    },
    {
      key: "61_90",
      name: "61–90 ngày",
      value: data["61_90"].total,
      count: data["61_90"].count,
      dotClass: "bg-error",
      barClass: "bg-error",
      valueClass: "text-error",
    },
    {
      key: "90_plus",
      name: ">90 ngày",
      value: data["90_plus"].total,
      count: data["90_plus"].count,
      dotClass: "bg-error",
      barClass: "bg-error",
      valueClass: "text-error",
    },
  ];
}
