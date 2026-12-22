import { ExpenseVoucherPage } from "./voucher-page";

export const metadata = { title: "Chi tiết phiếu chi" };
export const dynamic = "force-dynamic";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ExpenseVoucherPage params={params} detail />;
}
