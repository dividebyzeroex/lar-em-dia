import { Link } from "@tanstack/react-router";
import { FileCheck2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { LEGAL_UPDATED } from "@/lib/config";
import { acceptTerms, termsAccepted, type TermsKind } from "@/lib/terms";

/** Pede o aceite quando a pessoa ainda não aceitou a versão atual dos termos. */
export function TermsGate({ kind }: { kind: TermsKind }) {
  const [needed, setNeeded] = useState(false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void termsAccepted(kind).then((ok) => {
      if (alive && ok === false) setNeeded(true);
    });
    return () => {
      alive = false;
    };
  }, [kind]);

  if (!needed) return null;

  const accept = async () => {
    setSaving(true);
    const ok = await acceptTerms(kind);
    setSaving(false);
    if (!ok) return void toast.error("Não deu para salvar. Confira a internet e tente de novo.");
    setNeeded(false);
    toast.success("Obrigado!");
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-night/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="termos-gate-title">
      <div className="w-full max-w-md rounded-[26px] bg-card p-6 shadow-xl">
        <FileCheck2 className="size-10 text-primary" aria-hidden="true" />
        <h2 id="termos-gate-title" className="mt-2 font-display text-[26px] font-extrabold leading-tight">
          Leia e aceite as regras do Lustrei
        </h2>
        <p className="mt-2 text-[17px] font-semibold">
          Os termos de uso são de {LEGAL_UPDATED}. Eles explicam o que acontece quando a diarista atrasa ou falta, como funcionam a diarista fixa, o combinado da casa, as fotos da faxina, a faxina na casa de outra pessoa, os avisos de dia livre, o comprovante de trabalho, o plano, a garantia, a taxa da faxina urgente, os planos para empresas, os prêmios de indicação, os parceiros e os grupos de prédio, e deixam claro que o Lustrei
          não é empregador e não responde por furto ou dano durante a faxina.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-4 text-[17px] font-extrabold">
          <Link to="/termos" target="_blank" className="text-primary underline">
            Ler os termos de uso
          </Link>
          <Link to="/privacidade" target="_blank" className="text-primary underline">
            Privacidade
          </Link>
        </p>
        <label className="mt-4 flex items-start gap-3 rounded-2xl bg-brand-pale p-4 text-[17px] font-bold">
          <input type="checkbox" className="mt-1 size-6 shrink-0" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
          Li e aceito os termos de uso e a política de privacidade.
        </label>
        <Button className="mt-4" disabled={!checked} sending={saving} onClick={() => void accept()}>
          Continuar
        </Button>
      </div>
    </div>
  );
}
