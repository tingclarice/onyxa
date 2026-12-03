import { ReceiptReviewForm } from "@/features/invoice-processing/ui/receipt-review-form";

import { z } from "zod";
import {
  getActiveReceiptCatalog,
  getActiveReceiptSuppliers,
  getMyScanDraft,
} from "@/features/invoice-processing/ui/queries";

/**
 * /scan/review?receiptId=… — check and correct one scanned receipt.
 * The whole screen is interactive (its title shows live check results),
 * so it is one client component.
 */
export const instant = false;

export default async function ScanReviewPage({ searchParams }: PageProps<"/scan/review">) {
  const { receiptId, mode } = await searchParams;
  const manual = mode === "manual";
  const draftId = z.uuid().safeParse(receiptId);
  const [draft, catalog, suppliers] = await Promise.all([
    !manual && draftId.success ? getMyScanDraft(draftId.data) : null,
    getActiveReceiptCatalog(),
    getActiveReceiptSuppliers(),
  ]);
  return (
    <ReceiptReviewForm
      key={manual ? "manual" : draft?.draftId ?? "empty"}
      manual={manual}
      draft={draft}
      catalog={catalog}
      suppliers={suppliers}
    />
  );
}
