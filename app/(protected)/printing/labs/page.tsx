import { fetchLabsList, getLabOptions, getLabProductPrices } from "@/app/actions/lab-queries";
import LabListPage from "@/components/printing/labs/lab-list-page";
import LabQuotePage from "@/components/printing/labs/lab-quote-page";

export const metadata = {
  title: "Lab in ấn",
};

export const dynamic = "force-dynamic";

export default async function PrintingLabsPage({ searchParams }: PageProps<"/printing/labs">) {
  const { view } = await searchParams;
  if (view === "prices" && process.env.NEXT_PUBLIC_LAB_CATALOG !== "0") {
    const options = await getLabOptions();
    if (!options.success) throw new Error(options.error);
    const firstLab = options.data[0];
    const firstPrices = firstLab ? await getLabProductPrices({ labId: firstLab.id }) : undefined;
    return <LabQuotePage labs={options.data} firstPrices={firstPrices} />;
  }

  const labsResult = await fetchLabsList();

  if (!labsResult.success) {
    throw new Error(labsResult.error);
  }

  return (
    <LabListPage initialLabs={labsResult.data} />
  );
}

