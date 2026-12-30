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
      <div className="flex max-h-full w-full max-w-md flex-col rounded-[26px] bg-card p-5 shadow-xl">
        <div className="min-h-0 overflow-y-auto">
        <FileCheck2 className="size-10 text-primary" aria-hidden="true" />
        <h2 id="termos-gate-title" className="mt-2 font-display text-[26px] font-extrabold leading-tight">
          Leia e aceite as regras do Lustrei
        </h2>
        <p className="mt-2 text-[17px] font-semibold">
          Regras de {LEGAL_UPDATED}. O mais importante:
        </p>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[16px] font-semibold">
          <li>O Lustrei aproxima clientes e diaristas. Ele não faz a faxina e não é empregador de ninguém.</li>
          <li><strong className="font-extrabold">Mudou:</strong> toda faxina é paga ao Lustrei, no Pix ou no cartão. O valor é final e não muda depois.</li>
          <li><strong className="font-extrabold">Diarista:</strong> a taxa do Lustrei é de 15% por faxina, e você vê quanto recebe antes de mandar o preço. Cliente pagou no Pix: você recebe em até 3 dias úteis depois da faxina. Pagou no cartão: cerca de 30 dias depois do pagamento.</li>
          <li><strong className="font-extrabold">Cobrar por fora é proibido.</strong> Segura o pagamento e pode suspender a conta.</li>
          <li>Cliente que desiste com menos de 24 horas pode ter um custo. A tabela aparece antes de pagar.</li>
          <li>Se a diarista faltar, procuramos outra. Se nenhuma puder no mesmo dia, a cliente escolhe outro dia ou cancela, sem custo.</li>
          <li>O Lustrei não responde por furto, dano ou acidente durante a faxina.</li>
          <li>Ofensa, assédio, preconceito, golpe e conteúdo proibido levam à suspensão. Você pode denunciar e bloquear quem fizer isso.</li>
        </ul>
        <p className="mt-2 text-[16px] font-semibold">Os termos trazem também as regras de garantia, prêmios, diarista fixa, parceiros e grupos de prédio.</p>
        </div>
        <p className="mt-3 flex shrink-0 flex-wrap gap-x-4 text-[17px] font-extrabold">
          <Link to="/termos" target="_blank" className="text-primary underline">
            Ler os termos de uso
          </Link>
          <Link to="/privacidade" target="_blank" className="text-primary underline">
            Privacidade
          </Link>
          <Link to="/codigo-de-conduta" target="_blank" className="text-primary underline">
            Código de conduta
          </Link>
        </p>
        <label className="mt-3 flex shrink-0 items-start gap-3 rounded-2xl bg-brand-pale p-3 text-[16px] font-bold">
          <input type="checkbox" className="mt-1 size-6 shrink-0" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
          Li e aceito os termos de uso e a política de privacidade.
        </label>
        <Button className="mt-3 shrink-0" disabled={!checked} sending={saving} onClick={() => void accept()}>
          Continuar
        </Button>
      </div>
    </div>
  );
}
