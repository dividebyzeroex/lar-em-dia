// Cartão "Perfil para receber pedidos": o que falta para a diarista cumprir as regras novas.
import { Link } from "@tanstack/react-router";
import { Check, ChevronRight, Circle } from "lucide-react";
import { useEffect, useState } from "react";
import { useMyPhoto } from "@/components/lar/ProfilePhoto";
import { myIdentity } from "@/lib/identity";
import { getMyReferences } from "@/lib/references";
import { profileItems, rulesDateText, rulesStarted, type ProfileItem } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const LINKS: Record<ProfileItem["id"], string | null> = {
  foto: null,
  identidade: "/diarista/pagina#identidade",
  referencias: "/diarista/referencias",
  nota: null,
};

export function ProfileReadyCard() {
  const { data, mode } = useStore();
  const [photo] = useMyPhoto("diarista");
  const [identity, setIdentity] = useState(false);
  const [references, setReferences] = useState(0);

  useEffect(() => {
    if (mode === "demo") return;
    let alive = true;
    void myIdentity().then((row) => alive && setIdentity(Boolean(row?.checkedAt)));
    void getMyReferences().then((items) => alive && setReferences(items.filter((item) => item.published).length));
    return () => {
      alive = false;
    };
  }, [mode]);

  const items = profileItems({ photo: Boolean(photo), identity, references, reviews: data.reviews });
  const missing = items.filter((item) => !item.done).length;
  const started = rulesStarted();

  return (
    <section className={cn("card-lar flex flex-col gap-3 p-4", missing > 0 && "ring-2 ring-sol")} aria-labelledby="perfil-pedidos">
      <div>
        <h2 id="perfil-pedidos" className="text-[20px] font-extrabold leading-tight">
          {missing === 0 ? "Seu perfil está completo" : "Perfil para receber pedidos"}
        </h2>
        <p className="text-[15px] font-bold text-stone">
          {missing === 0
            ? "Você aparece primeiro para as clientes."
            : started
              ? `Falta${missing > 1 ? "m" : ""} ${missing} ${missing > 1 ? "itens" : "item"}. Só perfil completo manda preço.`
              : `A partir de ${rulesDateText}, só perfil completo manda preço. Até lá, quem completa aparece primeiro.`}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const to = LINKS[item.id];
          const body = (
            <>
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", item.done ? "bg-mint text-primary" : "bg-sol-tint text-brand-deep")}>
                {item.done ? <Check className="size-5" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-extrabold leading-tight">{item.label}</span>
                <span className="block text-[14px] font-bold text-stone">{item.id === "foto" && !item.done ? "Toque na sua foto, lá em cima" : item.detail}</span>
              </span>
              {to && !item.done ? <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" /> : null}
            </>
          );
          return (
            <li key={item.id}>
              {to && !item.done ? (
                <Link to={to.split("#")[0] as "/diarista/referencias"} hash={to.split("#")[1]} className="flex items-center gap-3 rounded-2xl p-1 transition active:scale-[0.98]">
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 p-1">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
