import { ShieldX } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function SinPermiso() {
  return (
    <Card role="alert" className="border-destructive/30 bg-destructive/10 text-destructive ring-destructive/30">
      <CardContent className="flex items-start gap-3">
        <ShieldX aria-hidden className="mt-0.5 size-6 shrink-0" />
        <div>
          <h1 className="text-lg font-semibold">No tienes permiso para esta acción</h1>
          <p className="mt-1 text-sm">Esta pantalla es solo para el dueño de la tienda.</p>
        </div>
      </CardContent>
    </Card>
  );
}
