export function SinPermiso() {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
      <h1 className="text-lg font-semibold">No tienes permiso para esta acción</h1>
      <p className="mt-1 text-sm">Esta pantalla es solo para el dueño de la tienda.</p>
    </div>
  );
}
