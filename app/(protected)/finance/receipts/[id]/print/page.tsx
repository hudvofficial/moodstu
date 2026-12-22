import { ReceiptVoucherPage } from "../voucher-page";

export const metadata = { title: "In phiếu thu" };
export const dynamic = "force-dynamic";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ReceiptVoucherPage params={params} />;
}
