import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", {});

const redirect = () => { throw new Error("redirect:/scan"); };
mock.module("next/navigation", { namedExports: { redirect, notFound: () => { throw new Error("404"); }, usePathname: () => "/scan", useRouter: () => ({}) } });
mock.module("@/features/business-management/ui/queries", { namedExports: {
  getBusinessWorkspace: async () => ({ active: { role: "STAFF" } }), requireBusinessOwner: redirect,
} });
const dashboard = mock.fn(() => { throw new Error("BI data should not be read"); });
mock.module("@/features/business-finance/ui/queries", { namedExports: { getDashboard: dashboard } });
mock.module("@/features/inventory-intelligence/ui/queries", { namedExports: {
  getActiveBusinessItemDetail: dashboard,
  getActiveBusinessItemMovements: dashboard,
} });
mock.module("@/features/procurement-pricing/ui/queries", { namedExports: { getActiveBusinessItemPriceDetail: dashboard } });
mock.module("@/features/inventory-intelligence/ui/delete-item-button", { namedExports: { DeleteItemButton: () => null } });
mock.module("@/features/invoice-processing/ui/queries", { namedExports: {
  getActiveBusinessTransaction: async () => ({
    supplierName: "Pasar", date: "2026-11-22", total: 10, subtotal: 10, discount: 0, lines: [], imageUrl: null,
  }),
  getActiveReceiptSuppliers: async () => [],
} });

test("staff navigation and direct routes enforce dashboard and item restrictions while allowing transaction details", async () => {
  const { AppNavigation } = await import("@/components/app-navigation");
  const nav = renderToStaticMarkup(createElement(AppNavigation, { isOwner: false }));
  assert.ok(!nav.includes('href="/beranda"'));
  assert.ok(nav.includes('href="/pemasukan"') && nav.includes('href="/transaksi"'));
  assert.ok(!nav.includes('href="/scan"'));
  const home = await import("@/app/(authenticated)/beranda/page");
  await assert.rejects(home.default({ searchParams: Promise.resolve({ start: "2026-01-01", end: "2026-03-31" }), params: Promise.resolve({}) }), /redirect:\/scan/);
  const params = Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" });
  const item = await import("@/app/(authenticated)/barang/[id]/page");
  await assert.rejects(item.default({ params }), /redirect:\/scan/);
  assert.equal(dashboard.mock.callCount(), 0);
  const transaction = await import("@/app/(authenticated)/transaksi/[id]/page");
  assert.match(renderToStaticMarkup(await transaction.default({ params })), /Pasar/);
});
