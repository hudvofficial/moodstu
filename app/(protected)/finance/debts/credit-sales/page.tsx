import { CreditSalesPage } from "@/components/inventory/credit-sales-page";
import { creditFinancePath } from "@/lib/inventory-credit";

export const metadata = { title: "Công nợ bán thiệp" };
export const dynamic = "force-dynamic";

export default function FinanceCreditSalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CreditSalesPage searchParams={searchParams} path={creditFinancePath} />;
}
