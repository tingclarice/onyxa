import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createElement } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import type { ReceiptDraftSummary, StoredReceiptDraft } from "../types/scan";

const draft: StoredReceiptDraft = {
  draftId: "11111111-1111-4111-8111-111111111111",
  imageUrl: "https://res.cloudinary.com/example/image/upload/foto.jpg",
  receipt: {
    supplier_name: "Pasar", date: "", total: 10000, overall_confidence: 0.8,
    items: [{ raw_name: "Beras", qty: 1, unit: "kg", unit_price: 10000, line_total: 10000,
      confidence: 0.9, matched_item: null }],
  },
};
const scan = mock.fn(() => { throw new Error("Reload must not scan an image"); });
mock.module(new URL("./actions.ts", import.meta.url).href, {
  namedExports: { scanReceiptAction: scan, uploadAndScanReceiptAction: scan, discardDraftAction: mock.fn(), saveReceiptAction: mock.fn() },
});
mock.module("next/navigation", { namedExports: { useRouter: () => ({}) } });
let drafts = Promise.resolve<ReceiptDraftSummary[] | null>([
  { id: draft.draftId, name: "Pasar", imageUrl: draft.imageUrl },
]);
mock.module("@/features/invoice-processing/ui/queries", { namedExports: {
  getActiveReceiptCatalog: async () => [],
  getActiveReceiptSuppliers: async () => [{ id: "sup-1", name: "Toko Jaya" }],
  getMyScanDrafts: async () => ({ memberId: "uploader", drafts }),
  getMyScanDraft: async (id: string) => id === draft.draftId ? draft : null,
} });

test("both scan pages render a persisted extraction on successive requests", async () => {
  const { default: ScanPage } = await import("@/app/(authenticated)/scan/page");
  const { default: ReviewPage } = await import("@/app/(authenticated)/scan/review/page");
  for (let reload = 0; reload < 2; reload++) {
    const stream = await renderToReadableStream(await ScanPage());
    await stream.allReady;
    const queue = await new Response(stream).text();
    assert.ok(queue.includes(`/scan/review?receiptId=${draft.draftId}`));
    assert.match(queue, /Draf siap dicek/);
    const review = renderToStaticMarkup(await ReviewPage({
      searchParams: Promise.resolve({ receiptId: draft.draftId }), params: Promise.resolve({}),
    }));
    assert.match(review, /<table/);
    assert.match(review, /Beras/);
    assert.match(review, /Edit Beras/);
    assert.match(review, /Hapus Beras/);
    assert.match(review, /role="combobox"/);
    assert.match(review, /Pemasok ini akan ditambahkan saat nota disimpan/);
    assert.match(review, /Barang ini akan ditambahkan saat nota disimpan/);
    assert.match(review, /Setujui dan simpan/);
    assert.ok(review.includes(draft.imageUrl));
  }
  assert.equal(scan.mock.callCount(), 0);
});

test("manual mode renders and ReceiptItemsTable displays empty, populated, and editing states", async () => {
  const { default: ReviewPage } = await import("@/app/(authenticated)/scan/review/page");
  const { ReceiptItemsTable } = await import("./review/receipt-items-table");
  const manualHtml = renderToStaticMarkup(await ReviewPage({
    searchParams: Promise.resolve({ mode: "manual" }), params: Promise.resolve({}),
  }));
  assert.match(manualHtml, /Menyiapkan struk untuk dicek/);

  const emptyTableHtml = renderToStaticMarkup(
    ReceiptItemsTable({
      items: [],
      catalog: [],
      editingIndex: null,
      onEdit: () => {},
      onRemove: () => {},
    }),
  );
  assert.match(emptyTableHtml, /Belum ada barang di nota/);

  const tableHtml = renderToStaticMarkup(
    ReceiptItemsTable({
      items: [
        {
          raw_name: "Gula Pasir",
          qty: 2,
          unit: "kg",
          unit_price: 15000,
          line_total: 30000,
          discount: 2000,
          confidence: 0.7,
          matched_item: null,
          category: "Bahan Baku",
        },
      ],
      catalog: [],
      editingIndex: 0,
      onEdit: () => {},
      onRemove: () => {},
    }),
  );
  for (const heading of ["Barang", "Jumlah", "Harga satuan", "Jumlah harga", "Potongan", "Subtotal", "Aksi"]) {
    assert.ok(tableHtml.includes(heading), heading);
  }
  assert.match(tableHtml, /Gula Pasir/);
  assert.match(tableHtml, /Bahan Baku/);
  assert.doesNotMatch(tableHtml, /COGS|OPEX|CAPEX/);
  assert.match(tableHtml, /Sedang diedit/);
  assert.match(tableHtml, /Perlu dicek/);
  assert.match(tableHtml, /Edit Gula Pasir/);
  assert.match(tableHtml, /Hapus Gula Pasir/);
});

test("the upload panel stays visible while drafts load and when they are empty or unavailable", async (context) => {
  const { default: ScanPage } = await import("@/app/(authenticated)/scan/page");
  const original = drafts;
  context.after(() => { drafts = original; });
  function checkPanel(html: string) {
    for (const text of ["Scan nota belanja", "Tambahkan foto nota", "Ambil foto", "Pilih dari galeri"]) {
      assert.ok(html.includes(text), text);
    }
    assert.doesNotMatch(html, /Catat manual/);
    assert.doesNotMatch(html, /<ul aria-label="Foto nota"/);
  }
  drafts = new Promise(() => {});
  checkPanel(renderToStaticMarkup(await ScanPage()));
  for (const result of [[], null]) {
    drafts = Promise.resolve(result);
    const stream = await renderToReadableStream(await ScanPage());
    await stream.allReady;
    const html = await new Response(stream).text();
    checkPanel(html);
    assert.equal(html.includes("Draf belum bisa dimuat"), result === null);
  }
});

test("SupplierPicker shows auto-create notice only when supplier does not exist", async () => {
  const { SupplierPicker } = await import("./review/supplier-picker");
  const suppliers = [{ id: "sup-1", name: "Toko Jaya" }];

  const existingHtml = renderToStaticMarkup(
    createElement(SupplierPicker, {
      value: "  toko jaya ",
      suppliers,
      onChange: () => {},
    }),
  );
  assert.match(existingHtml, /role="combobox"/);
  assert.doesNotMatch(existingHtml, /Pemasok ini akan ditambahkan saat nota disimpan/);

  const newHtml = renderToStaticMarkup(
    createElement(SupplierPicker, {
      value: "Pasar Baru",
      suppliers,
      onChange: () => {},
    }),
  );
  assert.match(newHtml, /role="combobox"/);
  assert.match(newHtml, /Pemasok ini akan ditambahkan saat nota disimpan/);
});

test("CategoryPicker renders combobox with existing categories and current value", async () => {
  const { CategoryPicker } = await import("./review/category-picker");
  const html = renderToStaticMarkup(
    createElement(CategoryPicker, {
      value: "Minuman",
      categories: ["Bahan Baku", "Minuman"],
      onChange: () => {},
    }),
  );
  assert.match(html, /role="combobox"/);
  assert.match(html, /Kategori barang \(opsional\)/);
  assert.match(html, /value="Minuman"/);
});
