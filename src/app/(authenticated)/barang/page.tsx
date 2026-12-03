import { requireActiveBusiness } from "@/features/business-management/ui/queries";
import { getActiveBusinessItemMovements } from "@/features/inventory-intelligence/ui/queries";
import { ItemMovementList } from "@/features/inventory-intelligence/ui/item-movement-list";
import { getActiveBusinessItemPrices } from "@/features/procurement-pricing/ui/queries";
import { PriceVarianceBadge } from "@/features/procurement-pricing/ui/price-variance-badge";
import { formatRupiah } from "@/lib/utils/format";

// Reads the active business from the session, so it renders on the server per request.
export const instant = false;

export default async function BarangPage() {
  const [{ membership }, items, priceSummaries] = await Promise.all([
    requireActiveBusiness(),
    getActiveBusinessItemMovements(),
    getActiveBusinessItemPrices(),
  ]);

  const attentionCount = items.filter(
    (item) =>
      item.fsn.status === "DEAD_STOCK" || item.fsn.status === "SLOW_MOVING",
  ).length;
  const priceUpCount = priceSummaries.filter(
    (price) =>
      price.purchaseCount >= 2 &&
      (price.alertLevel === "CRITICAL" || price.alertLevel === "WARNING"),
  ).length;
  const needsCount = items.filter(
    (item) => item.fsn.status === "NEEDS_COUNT",
  ).length;
  const fastCount = items.filter(
    (item) => item.fsn.status === "FAST_MOVING",
  ).length;

  const summaryCards = [
    ["Perlu perhatian", `${attentionCount} barang`, "Stok lambat atau tidak bergerak"],
    ["Harga naik", `${priceUpCount} barang`, "Harga beli naik dari biasanya"],
    ["Perlu hitung", `${needsCount} barang`, "Belum ada stok terkonfirmasi"],
    ["Laku cepat", `${fastCount} barang`, "Barang paling cepat terjual"],
  ];

  const priceCells = Object.fromEntries(priceSummaries.filter((price) => price.purchaseCount > 0).map((price) => [
    price.itemId,
    <div key={price.itemId} className="space-y-1">
      <PriceVarianceBadge alertLevel={price.alertLevel} variancePercent={price.latestVariancePercent} purchaseCount={price.purchaseCount} />
      {price.cheapestAlternative && (
        <p className="text-xs text-muted-foreground">
          Lebih murah di {price.cheapestAlternative.recommendedSupplierName} · {formatRupiah(price.cheapestAlternative.recommendedLatestUnitPrice)}/{price.cheapestAlternative.normalizedUnit.toLowerCase()}
        </p>
      )}
    </div>,
  ]));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 md:py-10">
      <header className="mb-6 space-y-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
          Barang
        </h1>
        <p className="text-base text-muted-foreground">
          Kelola katalog barang dan pantau harga beli serta pergerakan setiap barang.
        </p>
      </header>

      <dl className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map(([label, value, note]) => (
          <div key={label} className="rounded-2xl border bg-card p-4">
            <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>
          </div>
        ))}
      </dl>

      <ItemMovementList items={items} priceCells={priceCells} canOpenDetail={membership.role === "OWNER"} />
    </div>
  );
}
