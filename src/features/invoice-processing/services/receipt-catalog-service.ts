import {
  listActiveReceiptCatalog,
  listActiveReceiptSuppliers,
} from "../repository/receipt-catalog-repository";

export async function getReceiptCatalog(businessId: string) {
  return listActiveReceiptCatalog(businessId);
}

export async function getReceiptSuppliers(businessId: string) {
  return listActiveReceiptSuppliers(businessId);
}
