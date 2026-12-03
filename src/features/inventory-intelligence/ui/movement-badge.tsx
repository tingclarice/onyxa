import {
  AlertTriangle,
  HelpCircle,
  PackageX,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { FsnClassification } from "../types/inventory";

/** FSN badge: Stok mati, Lambat, Perlu hitung, Stok habis, Cepat, Normal, or Barang baru. */
export function MovementBadge({ fsn }: { fsn: FsnClassification }) {
  switch (fsn.status) {
    case "DEAD_STOCK":
      return (
        <span
          data-slot="badge"
          className={cn(
            badgeVariants({ variant: "outline" }),
            "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
          )}
        >
          {/* <AlertTriangle aria-hidden="true" /> */}
          Stok mati
        </span>
      );
    case "SLOW_MOVING":
      return (
        <Badge variant="warning">
          {/* <TrendingDown aria-hidden="true" /> */}
          Lambat
        </Badge>
      );
    case "NEEDS_COUNT":
      return (
        <Badge variant="outline">
          {/* <HelpCircle aria-hidden="true" /> */}
          Perlu hitung
        </Badge>
      );
    case "OUT_OF_STOCK":
      return (
        <Badge variant="secondary">
          {/* <PackageX aria-hidden="true" /> */}
          Stok habis
        </Badge>
      );
    case "FAST_MOVING":
      return (
        <Badge variant="success">
          {/* <Zap aria-hidden="true" /> */}
          Cepat
        </Badge>
      );
    case "NEW_ITEM":
      return (
        <Badge variant="outline">
          {/* <Sparkles aria-hidden="true" /> */}
          Barang baru
        </Badge>
      );
    case "NORMAL":
      return <Badge variant="secondary">Normal</Badge>;
  }
}
