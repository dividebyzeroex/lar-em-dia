// Diarista: confirma os preços com um toque. Só depois disso a cliente vê o preço na página inicial.
import { Link } from "@tanstack/react-router";
import { Check, Tag } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { confirmPrices, priceCheck, type PriceCheck } from "@/lib/freePros";
import { formatBRLShort } from "@/lib/model";
import { useStore } from "@/lib/store";

export function PriceCheckCard() {
  const { mode } = useStore();
  const [items, setItems] = useState<PriceCheck[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== "live") return;
    let alive = true;
    void priceCheck().then((list) => alive && setItems(list));
    return () => {
      alive = false;
    };
  }, [mode]);

  if (items.length === 0) return null;

  const confirm = async () => {
    setBusy(true);
    const ok = await confirmPrices(items);
    setBusy(false);
    if (!ok) {
      toast.error("Não conseguimos salvar. Tente de novo.");
      return;
    }
    setItems([]);
    toast.success("Pronto! As clientes já veem o seu preço.");
  };

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-primary p-5" aria-labelledby="confirma-preco">
      <h2 id="confirma-preco" className="flex items-center gap-2 font-display text-[24px] font-bold leading-tight">
        <Tag className="size-6 shrink-0 text-primary" aria-hidden="true" /> {items.length === 1 ? "Seu preço está certo?" : "Seus preços estão certos?"}
      </h2>
      <p className="text-[17px] text-stone">Se você confirmar, a cliente vê “a partir de” com este valor. O preço final você diz em cada pedido.</p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.id} className="flex items-baseline justify-between gap-3 border-b border-mist py-2 text-[18px] font-bold last:border-b-0">
            <span>{item.name}</span>
            <span className="shrink-0 font-extrabold text-primary">{formatBRLShort(item.price)}</span>
          </li>
        ))}
      </ul>
      <Button variant="success" sending={busy} disabled={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void confirm()}>
        Está certo, pode mostrar
      </Button>
      <Link to="/diarista/servicos" className="flex min-h-12 items-center justify-center text-[17px] font-extrabold text-primary underline underline-offset-4">
        Quero mudar
      </Link>
    </section>
  );
}
