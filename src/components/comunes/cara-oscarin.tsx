import Image from "next/image";
import { cn } from "@/lib/utilidades";

// La cara de Oscarin, el asistente de IA de todos los sistemas de TI. Es la misma ilustración
// de la app oscarin-c44.vercel.app: si cambia allá, se copia public/oscarin-cara.svg.
export function CaraOscarin({ tamano = 20, className }: { tamano?: number; className?: string }) {
  return (
    <Image
      src="/oscarin-cara.svg"
      alt=""
      aria-hidden
      width={tamano}
      height={tamano}
      unoptimized
      className={cn("shrink-0 rounded-full ring-1 ring-primario", className)}
    />
  );
}
