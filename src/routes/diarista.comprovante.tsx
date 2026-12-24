import { BackButton } from "@/components/lar/SubPage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Download, FileText, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { formatBRL, maskCpf, validCpf } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";
import { countText, dateText, makeProof, proofPdf, type WorkProof } from "@/lib/workProof";

export const Route = createFileRoute("/diarista/comprovante")({ component: Comprovante });

function Comprovante() {
  useTitle("Comprovante de trabalho · Lustrei");
  const { mode } = useStore();
  const [months, setMonths] = useState(6);
  const [cpf, setCpf] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ proof: WorkProof; file: File; url: string } | null>(null);
  useEffect(() => () => void (done && URL.revokeObjectURL(done.url)), [done]);

  const make = async () => {
    const problem = cpf.trim() && !validCpf(cpf) ? "Confira o CPF, ou deixe em branco." : "";
    setError(problem);
    if (problem) return;
    setBusy(true);
    const result = await makeProof(months);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    const file = new File([proofPdf(result.proof, cpf.trim())], `comprovante-lustrei-${result.proof.to}.pdf`, { type: "application/pdf" });
    setDone({ proof: result.proof, file, url: URL.createObjectURL(file) });
    window.scrollTo({ top: 0 });
  };

  const canShare = Boolean(done && typeof navigator.canShare === "function" && navigator.canShare({ files: [done.file] }));
  const share = async () => {
    try {
      await navigator.share({ files: [done!.file], title: "Comprovante de trabalho" });
    } catch (problem) {
      // Fechou a janela de envio: não é erro.
      if ((problem as Error).name !== "AbortError") toast.error("Não conseguimos enviar. Toque em Baixar.");
    }
  };

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <BackButton />
      <div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Comprovante de trabalho</h1>
        <p className="mt-2 text-[18px] text-stone">Um PDF com as faxinas que você marcou como pagas. Ajuda a mostrar quanto você ganha, para alugar casa ou abrir uma conta.</p>
      </div>
      {mode === "demo" ? (
        <p className="card-lar p-5 text-[17px] font-bold">Na sua conta de verdade, o PDF sai daqui.</p>
      ) : done ? (
        <section className="card-lar flex flex-col gap-4 p-5" aria-label="Comprovante pronto">
          <p className="flex items-center gap-2 text-[20px] font-extrabold text-success-deep" role="status">
            <Check className="size-6 shrink-0" aria-hidden="true" /> Seu PDF está pronto
          </p>
          <div>
            <p className="font-display text-[32px] font-extrabold leading-tight text-primary">{formatBRL(done.proof.appTotal + done.proof.ownTotal)}</p>
            <p className="text-[17px] font-bold text-stone">
              {countText(done.proof.appCount + done.proof.ownCount)}, de {dateText(done.proof.from)} a {dateText(done.proof.to)}
            </p>
          </div>
          {canShare ? (
            <Button icon={<Share2 className="size-5" aria-hidden="true" />} onClick={() => void share()}>
              Enviar
            </Button>
          ) : null}
          <a
            href={done.url}
            download={done.file.name}
            className={cn("flex min-h-14 items-center justify-center gap-2 rounded-[18px] px-5 text-[18px] font-extrabold", canShare ? "border-2 border-mist bg-card" : "bg-primary text-primary-foreground")}
          >
            <Download className="size-5" aria-hidden="true" /> Baixar
          </a>
          <p className="text-[16px] text-stone">Quem receber confere os totais pelo código do PDF, por 90 dias.</p>
          <button type="button" onClick={() => setDone(null)} className="min-h-11 text-[17px] font-extrabold text-primary underline underline-offset-4">
            Fazer outro
          </button>
        </section>
      ) : (
        <section className="card-lar flex flex-col gap-5 p-5" aria-label="Fazer o comprovante">
          <fieldset>
            <legend className="mb-2 text-[18px] font-extrabold">Quantos meses?</legend>
            <div className="grid grid-cols-3 gap-2">
              {[3, 6, 12].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={months === value}
                  onClick={() => setMonths(value)}
                  className={cn("min-h-14 rounded-2xl border-2 text-[19px] font-extrabold transition active:scale-[0.95]", months === value ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
                >
                  {value}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <Field label="Seu CPF (se quiser no PDF)" error={error || undefined}>
              <input className={inputClass} value={cpf} onChange={(event) => setCpf(maskCpf(event.target.value))} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" />
            </Field>
            <p className="mt-2 text-[16px] text-stone">O CPF fica só no PDF. O Lustrei não guarda.</p>
          </div>
          <Button sending={busy} icon={<FileText className="size-5" aria-hidden="true" />} onClick={() => void make()}>
            Fazer meu PDF
          </Button>
        </section>
      )}
      <p className="rounded-3xl bg-sol-tint p-4 text-[17px]">
        Só entram as faxinas marcadas como pagas. Faltou alguma? <Link to="/diarista/agenda" className="font-extrabold text-primary underline">Veja na agenda</Link>. Este papel não é holerite nem declaração de imposto.
      </p>
    </div>
  );
}
