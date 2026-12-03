import "server-only";
import { requireActiveBusiness } from "@/features/business-management/server";
import type {
  ItemMovement,
  ItemMovementDetail,
  SlowMovingWarnings,
} from "../types/inventory";
import {
  getItemMovementDetail,
  getItemMovements,
  getSlowingItems,
} from "../services/movement-service";

// Reads for app/ pages. The active business comes from the trusted session.

/** All items of the active business with their speedflow and FSN status (for /barang and /beranda). */
export async function getActiveBusinessItemMovements(): Promise<ItemMovement[]> {
  const { membership } = await requireActiveBusiness();
  return getItemMovements(
    membership.businessId,
    undefined,
    membership.business.slowMovingDohDays,
  );
}

/** One item of the active business (for /barang/[id]). Null when not found. */
export async function getActiveBusinessItemDetail(
  itemId: string,
): Promise<ItemMovementDetail | null> {
  const { membership } = await requireActiveBusiness();
  return getItemMovementDetail(
    membership.businessId,
    itemId,
    undefined,
    membership.business.slowMovingDohDays,
  );
}

/** Slowing/dead-stock items for warning lists, respecting the alert setting. */
export async function getActiveBusinessSlowMovingWarnings(): Promise<SlowMovingWarnings> {
  const { membership } = await requireActiveBusiness();
  const business = membership.business;
  if (!business.slowMovingAlertsEnabled) return { enabled: false, slowingItems: [] };

  const slowingItems = await getSlowingItems(
    business.id,
    undefined,
    business.slowMovingDohDays,
  );
  return { enabled: true, slowingItems };
}
