import { CreditSalesPage } from "@/components/inventory/credit-sales-page";

export const metadata = { title: "Công nợ bán thiệp" };
export const dynamic = "force-dynamic";

export default function InventoryCreditSalesPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CreditSalesPage searchParams={props.searchParams} />;
}
