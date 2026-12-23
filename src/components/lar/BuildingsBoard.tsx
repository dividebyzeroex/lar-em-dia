import { isServedCity } from "@/lib/coverage";
import { Building2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { kindLabel } from "@/lib/partners";
import { supabase } from "@/lib/supabase";

interface PublicBuilding {
  name: string;
  kind: string;
  city: string;
  neighborhood: string;
  free: number;
}

/** Página "Sou diarista": prédios parceiros com vaga no grupo de diaristas. */
export function BuildingsBoard() {
  const [items, setItems] = useState<PublicBuilding[]>([]);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.rpc("public_buildings").then(({ data }) => {
      if (alive && Array.isArray(data)) setItems((data as PublicBuilding[]).filter((item) => isServedCity(item.city)));
    });
    return () => {
      alive = false;
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <section id="predios" className="mx-auto max-w-3xl scroll-mt-6 px-5 pt-10 sm:px-8" aria-labelledby="predios-title">
      <h2 id="predios-title" className="font-display text-[32px] font-extrabold leading-tight">
        Prédios com vagas para diaristas
      </h2>
      <p className="mt-2 text-[18px] font-semibold text-foreground/80">
        Condomínios parceiros mostram as diaristas do prédio para os moradores. Cadastre-se, inclua o bairro e entre no grupo: mais faxinas no mesmo lugar.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={`${item.name}-${item.neighborhood}`} className="card-lar flex flex-col gap-1 p-4">
            <span className="flex items-center gap-2 text-[19px] font-extrabold">
              <Building2 className="size-5 shrink-0 text-primary" aria-hidden="true" /> {item.name}
            </span>
            <span className="text-[16px] font-semibold text-stone">
              {kindLabel(item.kind)} · {item.neighborhood}, {item.city}
            </span>
            <span className="flex items-center gap-2 text-[16px] font-extrabold text-success">
              <Users className="size-4" aria-hidden="true" /> {item.free} vaga{item.free > 1 ? "s" : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
