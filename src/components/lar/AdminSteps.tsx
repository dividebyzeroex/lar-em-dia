// Painel: quantas pessoas chegam a cada passo do pedido e onde elas param.
import { useCallback, useEffect, useState } from "react";
import { adminCall, dateBR } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

interface Steps {
  since: string | null;
  steps: Record<string, number>;
}

const MAIN = [
  ["inicial", "Abriu a página inicial"],
  ["tipo", "Começou o pedido"],
  ["detalhes", "Montou a casa"],
  ["quando", "Chegou na escolha do dia"],
  ["dados", "Escolheu o dia e chegou aos dados"],
  ["enviado", "Enviou o pedido"],
] as const;

const QUESTIONS: Record<string, string> = {
  lugar: "Que lugar é",
  casa: "Quantos cômodos",
  estado: "Como está a casa",
  azulejo: "Azulejo",
  obra: "Como foi a obra",
  entulho: "Entulho",
  roupa: "Quanta roupa",
  ferro: "Ferro e tábua",
  vazio: "Imóvel vazio",
  luz: "Água e luz",
  pessoas: "Quantas pessoas",
  refeicoes: "Quantas marmitas",
  organizar: "O que organizar",
  tamanho: "Quantos armários",
  potes: "Potes",
  festa: "Onde foi a festa",
  convidados: "Quantos convidados",
  produtos: "Produtos",
  bichos: "Bichos",
  mais: "Quer acrescentar algo",
};

export function StepsAdmin({ days }: { days: number }) {
  const [data, setData] = useState<Steps | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await adminCall<Steps>("admin_steps", { p_days: days });
    setError(result.error ?? "");
    if (result.data) setData(result.data);
  }, [days]);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const count = (step: string) => data?.steps[step] ?? 0;
  // A maior perda entre dois passos do pedido (a página inicial também recebe diaristas e empresas).
  const losses = MAIN.slice(2).map(([step], index) => ({ step, lost: count(MAIN[index + 1]![0]) - count(step) }));
  const worst = losses.reduce<(typeof losses)[number] | null>((top, item) => (item.lost > (top?.lost ?? 0) ? item : top), null);
  const top = Math.max(1, ...MAIN.map(([step]) => count(step)));
  const questions = Object.keys(QUESTIONS).filter((id) => count(`pergunta_${id}`) > 0);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="passos-pedido">
      <h2 id="passos-pedido" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Onde as pessoas param no pedido</h2>
      {error ? <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p> : null}
      {data && Object.keys(data.steps).length === 0 ? (
        <p className="card-lar p-4 text-[17px]">Ainda não há contagem neste período. Ela começa quando alguém abre o pedido.</p>
      ) : data ? (
        <div className="card-lar flex flex-col gap-4 p-4">
          <ol className="flex flex-col gap-3">
            {MAIN.map(([step, label], index) => {
              const before = index > 0 ? count(MAIN[index - 1]![0]) : 0;
              const lost = before - count(step);
              return (
                <li key={step}>
                  <p className="flex items-baseline justify-between gap-3 text-[17px] font-bold">
                    <span>{label}</span>
                    <span className="font-display text-[20px] font-extrabold">{count(step)}</span>
                  </p>
                  <span className="mt-1 block h-3 overflow-hidden rounded-full bg-mist" aria-hidden="true">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(count(step) / top) * 100}%` }} />
                  </span>
                  {index > 1 && lost > 0 ? (
                    <p className={cn("mt-1 text-[15px] font-bold", step === worst?.step ? "text-error-deep" : "text-stone")}>
                      {lost} {lost === 1 ? "parou" : "pararam"} antes daqui{step === worst?.step ? ": é onde mais gente para" : ""}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {count("livres_escolheu") + count("livres_todas") > 0 ? (
            <p className="rounded-2xl bg-brand-pale p-3 text-[16px] font-bold">
              Na lista de diaristas livres: {count("livres_escolheu")} pediram para uma diarista e {count("livres_todas")} pediram para todas.
            </p>
          ) : null}
          {count("express_abriu") > 0 ? (
            <p className="rounded-2xl bg-brand-pale p-3 text-[16px] font-bold">
              Faxina express: {count("express_abriu")} abriram, {count("express_contato")} chegaram ao contato, {count("express_chamou")} chamaram, {count("express_aceitou")} viram alguém aceitar, {count("express_fechou")} fecharam e {count("express_ninguem")} esperaram 10 minutos sem resposta.
            </p>
          ) : null}
          {questions.length > 0 ? (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 text-[16px] font-extrabold text-primary">Ver pergunta por pergunta</summary>
              <ul className="flex flex-col gap-1.5">
                {questions.map((id) => (
                  <li key={id} className="flex justify-between gap-3 text-[16px] font-bold">
                    <span>{QUESTIONS[id]}</span>
                    <span>{count(`pergunta_${id}`)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <p className="text-[15px] text-stone">
            Só o total de visitas em cada passo{data.since ? `, desde ${dateBR(data.since)}` : ""}. Não guardamos quem é a pessoa. Quem já pediu antes pode pular perguntas.
          </p>
        </div>
      ) : null}
    </section>
  );
}
