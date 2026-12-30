// Selo "Identidade conferida": o que a cliente vê, e o cartão da diarista para pedir.
import { BadgeCheck, Gem, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { myIdentity, requestIdentity, type MyIdentity } from "@/lib/identity";
import { openExternal, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function IdentitySeal({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[14px] font-extrabold", light ? "bg-card text-brand-deep" : "bg-brand-pale text-brand-deep", className)}>
      <BadgeCheck className="size-4 shrink-0" aria-hidden="true" /> Identidade conferida
    </span>
  );
}

const monthYear = (value: string) => new Date(value).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

/** No perfil: diz exatamente o que o selo quer dizer, e o que não quer. */
export function IdentityNote({ first, at }: { first: string; at: string }) {
  return (
    <section className="card-lar flex items-start gap-3 p-4" aria-label="Identidade conferida">
      <BadgeCheck className="size-7 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <h2 className="text-[19px] font-extrabold">Identidade conferida</h2>
        <p className="text-[16px]">Em {monthYear(at)}, a equipe do Lustrei comparou o documento com foto de {first} com o rosto e o nome dela. O selo não é consulta de antecedentes criminais nem garantia do serviço.</p>
      </div>
    </section>
  );
}

/** Minha página: a diarista vê se já tem o selo e pede para a equipe conferir. */
export function IdentityCard() {
  const { mode, data } = useStore();
  const [state, setState] = useState<MyIdentity | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== "live") return;
    let alive = true;
    void myIdentity().then((value) => alive && setState(value));
    return () => {
      alive = false;
    };
  }, [mode]);

  if (!state) return null;
  const chat = () => openExternal(whatsappLink(SUPPORT_WHATSAPP || null, `Oi! Sou ${data.profile?.name ?? "diarista"}, do Lustrei. Quero o selo de identidade conferida. Quando podemos fazer a chamada de vídeo?`));

  const ask = async () => {
    setBusy(true);
    const ok = await requestIdentity();
    setBusy(false);
    if (!ok) return void toast.error("Não conseguimos registrar. Tente de novo.");
    setState({ ...state, requested: true });
    toast.success("Pedido feito! A equipe vai chamar você.");
  };

  return (
    <section id="identidade" className="card-lar flex scroll-mt-24 flex-col gap-3 p-5" aria-labelledby="identidade-title">
      <h2 id="identidade-title" className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight">
        <BadgeCheck className="size-7 shrink-0 text-primary" aria-hidden="true" /> Selo de identidade
      </h2>
      {state.checkedAt ? (
        <p className="text-[17px]">Você já tem o selo <strong>Identidade conferida</strong>. As clientes veem no seu perfil. Se mudar o nome no cadastro, a equipe precisa conferir de novo.</p>
      ) : (
        <>
          {state.nameChanged ? <p className="rounded-2xl bg-sol-tint p-3 text-[17px] font-bold">Seu nome mudou, e o selo saiu. Peça para conferir de novo.</p> : null}
          <p className="text-[17px]">A cliente fica mais tranquila quando vê o selo. É grátis e leva poucos minutos:</p>
          <ol className="flex list-decimal flex-col gap-1 pl-6 text-[17px] font-bold">
            <li>A equipe faz uma chamada de vídeo com você.</li>
            <li>Você mostra seu RG ou CNH e o seu rosto.</li>
            <li>O selo aparece no seu perfil.</li>
          </ol>
          <p className="text-[16px] font-bold text-stone">Não mande foto do documento. Não gravamos a chamada nem guardamos o número.</p>
          {state.requested ? (
            <>
              <p className="rounded-2xl bg-success-bg p-3 text-[17px] font-bold text-success-deep">Pedido feito. A equipe vai chamar você no WhatsApp.</p>
              {SUPPORT_WHATSAPP ? (
                <Button variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={chat}>
                  Combinar o horário
                </Button>
              ) : null}
            </>
          ) : (
            <Button sending={busy} icon={<BadgeCheck className="size-5" aria-hidden="true" />} onClick={() => void ask()}>
              Quero o selo
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** Selo da faxina premium: a equipe conferiu antecedentes, referências e experiência. */
export function PremiumSeal({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[14px] font-extrabold", light ? "bg-sol text-night" : "bg-sol-tint text-night", className)}>
      <Gem className="size-4 shrink-0" aria-hidden="true" /> Premium
    </span>
  );
}
