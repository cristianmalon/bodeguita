import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Aviso de stock bajo: texto + ícono + color (no depende solo del color). */
export function BadgeStockBajo() {
  return (
    <Badge variant="warning">
      <TriangleAlert aria-hidden />
      Stock bajo
    </Badge>
  );
}
