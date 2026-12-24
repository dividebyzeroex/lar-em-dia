// Link que vai em todo aviso de dia livre: ver e desligar (só muda quando a pessoa toca).
import { createFileRoute, Link } from "@tanstack/react-router";
import { BellOff, BellRing, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Shell } from "@/components/lar/ClientShell";
import { Button } from "@/components/lar/ui";
import { freeWatchLink, type WatchLink } from "@/lib/freeDay";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/avisos/$code")({ component: Avisos });

function Avisos() {
  useTitle("Avisos de dia livre · Lustrei");
  const { code } = Route.useParams();
  const [info, setInfo] = useState<WatchLink | null | "erro" | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setInfo(undefined);
    setInfo(await freeWatchLink(code));
  }, [code]);
  useEffect(() => {
    void load();
  }, [load]);

  const change = async (on: boolean) => {
    setBusy(true);
    const next = await freeWatchLink(code, on);
    setBusy(false);
    if (next === "erro") return void toast.error("Não conseguimos agora. Confira a internet e tente de novo.");
    setInfo(next);
  };

  const on = Boolean(info && info !== "erro" && info.on);
  return (
    <Shell demo={false}>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        {info === undefined ? (
          <div role="status" className="text-primary">
            <Loader2 className="size-10 animate-spin" aria-hidden="true" />
            <span className="sr-only">Carregando</span>
          </div>
        ) : info === null || info === "erro" ? (
          <>
            <h1 className="font-display text-3xl font-extrabold">{info === null ? "Este link não vale mais" : "Não conseguimos abrir agora"}</h1>
            <p className="text-[18px] text-stone">{info === null ? "Use o link do e-mail mais recente." : "Confira a internet e tente de novo."}</p>
            {info === "erro" ? (
              <Button client full={false} onClick={() => void load()}>
                Tentar de novo
              </Button>
            ) : null}
          </>
        ) : (
          <>
            {on ? <BellRing className="size-14 text-primary" aria-hidden="true" /> : <BellOff className="size-14 text-stone" aria-hidden="true" />}
            <h1 className="font-display text-3xl font-extrabold">{on ? "Seus avisos estão ligados" : "Seus avisos estão desligados"}</h1>
            <p className="text-[18px] text-stone">
              {on ? `Você recebe um e-mail quando uma diarista tiver um dia livre${info.neighborhood ? ` em ${info.neighborhood}` : ""}.` : "Você não recebe mais e-mails de dia livre. Os avisos das suas faxinas continuam."}
            </p>
            <Button client variant={on ? "danger" : "secondary"} sending={busy} onClick={() => void change(!on)}>
              {on ? "Desligar os avisos" : "Ligar de novo"}
            </Button>
            <Link to="/pedir" className="flex min-h-11 items-center font-extrabold text-primary underline underline-offset-4">
              Solicitar faxina
            </Link>
          </>
        )}
      </div>
    </Shell>
  );
}
