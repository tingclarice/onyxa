import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TransactionDetail } from "../types/transactions";

const id = "11111111-1111-4111-8111-111111111111";
const receipt: TransactionDetail = {
  supplierName: "Pasar", receiptNumber: "INV-2026-01", date: "2026-11-21", discount: 3000,
  tax: 2970, shippingFee: 5000, serviceFee: 1000, notes: "Transfer BCA",
  total: 35970, subtotal: 30000,
  lines: [{ position: 1, name: "Roti", printedName: "RT TWR", quantity: 3, unit: "pcs", unitPrice: 11000, discount: 3000, lineTotal: 30000 }],
  imageUrl: null,
};
mock.module(new URL("./actions.ts", import.meta.url).href, {
  namedExports: {
    payTransactionAction: mock.fn(async () => ({ ok: true })),
    updateTransactionSupplierAction: mock.fn(async () => ({ ok: true, supplierName: "Pasar Baru" })),
    updateTransactionAction: mock.fn(async () => ({ ok: true })),
    deleteTransactionAction: mock.fn(async () => ({ ok: true })),
  },
});
mock.module("next/navigation", { namedExports: {
  useRouter: () => ({}),
  notFound: () => { throw new Error("404"); },
} });
let currentDrafts: { id: string }[] = [];
mock.module("@/features/invoice-processing/ui/queries", {
  namedExports: {
    getActiveBusinessTransaction: async (requested: string) => requested === id ? receipt : null,
    getActiveBusinessTransactions: async () => [],
    getActiveReceiptSuppliers: async () => [{ id: "sup-1", name: "Pasar" }],
    getMyScanDrafts: async () => ({ drafts: Promise.resolve(currentDrafts), memberId: "m1" }),
  },
});

test("transaction rows link to the detail page, show payment status, and render PAY action when unpaid", async () => {
  const { ReceiptTransactions } = await import("./receipt-transactions");
  const paidId = "22222222-2222-4222-8222-222222222222";
  const html = renderToStaticMarkup(createElement(ReceiptTransactions, {
    receipts: [
      { ...receipt, id, status: "saved", isPaid: false },
      { ...receipt, id: paidId, status: "saved", isPaid: true },
    ],
  }));
  assert.match(html, /<table/);
  assert.ok(html.includes(`href="/transaksi/${id}"`));
  assert.match(html, /Rp35\.970/);
  assert.doesNotMatch(html, /Tersimpan/);
  assert.match(html, /Status/);
  assert.match(html, /Belum dibayar/);
  assert.match(html, /Sudah dibayar/);
  assert.match(html, />Bayar</);
  assert.match(html, /Lunas/);
});

test("detail shows purchased items, discounts, final total and the available receipt image", async () => {
  const { default: Page } = await import("@/app/(authenticated)/transaksi/[id]/page");
  const params = Promise.resolve({ id });
  const manual = renderToStaticMarkup(await Page({ params }));
  assert.match(manual, /aria-label="Edit nota"/);
  assert.match(manual, /aria-label="Hapus nota"/);
  assert.match(manual, /Roti/);
  assert.match(manual, /RT TWR/);
  assert.match(manual, /INV-2026-01/);
  assert.match(manual, /Potongan seluruh nota/);
  assert.match(manual, /Pajak \/ PPN/);
  assert.match(manual, /Biaya pengiriman/);
  assert.match(manual, /Biaya layanan \/ pemesanan/);
  assert.match(manual, /Transfer BCA/);
  assert.match(manual, /Rp35\.970/);
  assert.doesNotMatch(manual, /Foto nota/);
  receipt.imageUrl = "https://res.cloudinary.com/example/image/upload/nota.jpg";
  const scanned = renderToStaticMarkup(await Page({ params }));
  assert.ok(scanned.includes(`src="${receipt.imageUrl}"`));
  await assert.rejects(Page({ params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) }), /404/);
});

test("transaksi page shows draft count badge on Scan nota button without a draft banner", async () => {
  const { default: TransaksiPage } = await import("@/app/(authenticated)/transaksi/page");
  currentDrafts = [{ id: "d1" }, { id: "d2" }];
  const withDrafts = renderToStaticMarkup(await TransaksiPage());
  assert.doesNotMatch(withDrafts, /belum selesai ditinjau/);
  assert.doesNotMatch(withDrafts, /Lanjutkan review/);
  assert.match(withDrafts, /aria-label="Scan nota, 2 draft nota"/);
  assert.match(withDrafts, />2<\/span>/);

  currentDrafts = [];
  const withoutDrafts = renderToStaticMarkup(await TransaksiPage());
  assert.doesNotMatch(withoutDrafts, /draft nota/);
  assert.doesNotMatch(withoutDrafts, />0<\/span>/);
});
