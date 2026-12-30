import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { SOON_CITIES } from "@/lib/coverage";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Building2, ChevronRight, ClipboardList, QrCode, Sparkles, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/lar/ui";
import { PLAN_PRICE, formatBRL } from "@/lib/model";
import { partnerPublic, rememberPartner } from "@/lib/partners";
import { useAppSettings } from "@/lib/settings";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/p/$code")({ component: ConviteParceiro });

// Link de uma empresa parceira (condomínio, imobiliária...): convida diaristas.
function ConviteParceiro() {
  const { referralTrialDays } = useAppSettings();
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const [partner, setPartner] = useState<{ name: string } | null | undefined>(undefined);
  useTitle(partner ? `${partner.name} te convida para o Lustrei` : "Convite para o Lustrei");
  useTopColor("night");

  useEffect(() => {
    let alive = true;
    void partnerPublic(code).then((found) => {
      if (!alive) return;
      setPartner(found);
      if (found) rememberPartner(code);
    });
    return () => {
      alive = false;
    };
  }, [code]);

  const invited = Boolean(partner);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col bg-linear-to-b from-night via-brand-deep to-primary px-5 pb-8 pt-12 text-primary-foreground">
      <p className="font-display text-[26px] font-extrabold">Lustrei</p>
      <span className="mt-8 flex size-16 items-center justify-center rounded-full bg-sol text-night">
        <Building2 className="size-8" aria-hidden="true" />
      </span>
      <h1 className="mt-4 font-display text-[34px] font-extrabold leading-tight">
        {partner ? `${partner.name} te convida para o Lustrei` : "Você foi convidada para o Lustrei"}
      </h1>
      <p className="mt-3 text-[19px] font-bold text-sol">
        {invited ? `Com este convite, a diarista ganha ${referralTrialDays} dias grátis.` : "Comece grátis."} {inStoreApp ? "O dinheiro das faxinas é todo seu." : `Depois, ${formatBRL(PLAN_PRICE)} por mês, sem comissão nas faxinas.`}
      </p>
      <ul className="mt-6 flex flex-col gap-3">
        {[
          { icon: ClipboardList, text: `Pedidos de faxina em São Paulo e, em breve, em ${SOON_CITIES}` },
          { icon: Users, text: "Clientes, agenda e avaliações num lugar só" },
          { icon: QrCode, text: "A cliente paga no Pix, direto para você" },
          { icon: BadgeCheck, text: "Cancele quando quiser, sem multa" },
        ].map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 rounded-2xl bg-card/12 p-3">
            <Icon className="size-6 shrink-0 text-sol" aria-hidden="true" />
            <span className="text-[18px] font-extrabold">{text}</span>
          </li>
        ))}
      </ul>
      <Button
        variant="manga"
        className="mt-8 min-h-16 text-[21px]"
        icon={<ChevronRight className="size-6" aria-hidden="true" />}
        onClick={() => navigate({ to: liveEnabled ? "/comecar" : "/demo" })}
      >
        Sou diarista: criar conta
      </Button>
      <Button
        variant="secondary"
        className="mt-3"
        icon={<Sparkles className="size-5" aria-hidden="true" />}
        onClick={() => navigate({ to: "/pedir" })}
      >
        Quero uma faxina
      </Button>
      {invited ? <p className="mt-3 text-center text-[15px] text-brand-soft">Use este mesmo celular para o convite valer.</p> : null}
    </main>
  );
}
