import { Link } from "@tanstack/react-router";
import { Building2, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { proBuildings } from "@/lib/partners";
import { useStore } from "@/lib/store";

/** Início da diarista: avisa quando há prédio parceiro com vaga nos bairros dela. */
export function BuildingsNudge() {
  const { mode } = useStore();
  const [open, setOpen] = useState(0);

  useEffect(() => {
    if (mode !== "live") return;
    let alive = true;
    void proBuildings().then((list) => {
      if (!alive || !list || !list.active || list.mine >= list.max) return;
      setOpen(list.items.filter((item) => !item.member && item.slots > item.taken).length);
    });
    return () => {
      alive = false;
    };
  }, [mode]);

  if (open === 0) return null;
  return (
    <Link to="/diarista/predios" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4 shadow-float">
      <Building2 className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[18px] font-extrabold">{open === 1 ? "Um prédio perto de você tem vaga" : `${open} prédios perto de você têm vaga`}</span>
        <span className="block text-[15px] font-bold text-stone">Entre e apareça para os moradores</span>
      </span>
      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
    </Link>
  );
}
