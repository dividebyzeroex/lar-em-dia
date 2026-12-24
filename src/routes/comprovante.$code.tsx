// Quem recebeu o PDF confere aqui se os totais são os mesmos.
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Shell } from "@/components/lar/ClientShell";
import { Button } from "@/components/lar/ui";
import { formatBRL } from "@/lib/model";
import { useTitle } from "@/lib/useTitle";
import { countText, dateText, getProof, monthText, PROOF_NOTES, showCode, type ProofSummary } from "@/lib/workProof";

export const Route = createFileRoute("/comprovante/$code")({ component: Conferir });

function Conferir() {
  useTitle("Conferir comprovante · Lustrei");
  const { code } = Route.useParams();
  const [proof, setProof] = useState<ProofSummary | null | "erro" | undefined>(undefined);
  const load = useCallback(async () => {
    setProof(undefined);
    setProof(await getProof(code));
  }, [code]);
  useEffect(() => {
    void load();
  }, [load]);

  if (proof === undefined) {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }
  if (proof === null || proof === "erro") {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">{proof === null ? "Não achamos este comprovante" : "Não conseguimos abrir agora"}</h1>
          <p className="text-[18px] text-stone">{proof === null ? "Confira o código. Ele vale por 90 dias: se já venceu, peça um novo para a diarista." : "Confira a internet e tente de novo."}</p>
          {proof === "erro" ? (
            <Button client full={false} onClick={() => void load()}>
              Tentar de novo
            </Button>
          ) : null}
        </div>
      </Shell>
    );
  }
  return (
    <Shell demo={false}>
      <div className="flex flex-1 flex-col gap-5 px-5 pb-10 pt-6">
        <div>
          <p className="flex items-center gap-2 text-[16px] font-extrabold text-success-deep">
            <ShieldCheck className="size-6 shrink-0" aria-hidden="true" /> Comprovante feito no Lustrei
          </p>
          <h1 className="mt-2 break-words font-display text-[30px] font-extrabold leading-tight">{proof.name}</h1>
          <p className="mt-1 text-[16px] font-bold text-stone">
            {dateText(proof.from)} a {dateText(proof.to)}
          </p>
          <p className="text-[16px] font-bold text-stone">Código {showCode(code.toUpperCase().replace(/[^0-9A-Z]/g, ""))}</p>
        </div>
        <section className="card-lar flex flex-col gap-3 p-5" aria-label="Totais">
          {(
            [
              ["Pedidas por clientes no Lustrei", proof.appCount, proof.appTotal],
              ["Anotadas pela própria diarista", proof.ownCount, proof.ownTotal],
            ] as const
          ).map(([label, count, total]) => (
            <div key={label} className="border-b-2 border-mist pb-3 last:border-0 last:pb-0">
              <p className="text-[16px] font-bold text-stone">{label}</p>
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-display text-[26px] font-extrabold">{formatBRL(total)}</span>
                <span className="text-[16px] font-bold">{countText(count)}</span>
              </p>
            </div>
          ))}
        </section>
        <section className="card-lar p-5" aria-labelledby="por-mes">
          <h2 id="por-mes" className="mb-2 text-[18px] font-extrabold">Por mês</h2>
          <ul className="flex flex-col">
            {proof.months.map((item) => (
              <li key={item.month} className="flex justify-between gap-3 border-t border-mist py-2 text-[16px]">
                <span className="font-bold">{monthText(item.month)}</span>
                <span className="font-extrabold">{formatBRL(item.appTotal + item.ownTotal)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-2 rounded-3xl bg-brand-pale p-5 text-[16px]" aria-label="O que este comprovante mostra">
          {PROOF_NOTES.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </section>
      </div>
    </Shell>
  );
}
