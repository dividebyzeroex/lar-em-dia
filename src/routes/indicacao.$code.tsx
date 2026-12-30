import { usePayTexts } from "@/lib/payTexts";
import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { SOON_CITIES } from "@/lib/coverage";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAppSettings } from "@/lib/settings";
import { BadgeCheck, ChevronRight, ClipboardList, Gift, QrCode, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandName, Button } from "@/components/lar/ui";
import { getPublicProfile } from "@/lib/market";
import { PLAN_PRICE, firstName, formatBRL } from "@/lib/model";
import { rememberReferral } from "@/lib/referral";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/indicacao/$code")({ component: Convite });

// Página que a diarista recebe quando uma colega indica o Lustrei.
function Convite() {
  const pay = usePayTexts();
  const { referralTrialDays: REFERRAL_TRIAL_DAYS } = useAppSettings();
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const [inviter, setInviter] = useState<string | null>(null);
  useTitle(inviter ? `${inviter} te chamou para o Lustrei` : "Convite para o Lustrei");
  useTopColor("diarista");

  useEffect(() => {
    rememberReferral(code);
    let alive = true;
    void getPublicProfile(code).then((profile) => {
      if (alive && profile) setInviter(firstName(profile.fullName));
    });
    return () => {
      alive = false;
    };
  }, [code]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col lado-diarista bg-foam px-5 pb-8 pt-12 text-foreground">
      <BrandName compact />
      <span className="mt-8 flex size-16 items-center justify-center rounded-full bg-sol text-night">
        <Gift className="size-8" aria-hidden="true" />
      </span>
      <h1 className="mt-4 font-display text-[34px] font-extrabold leading-tight">
        {inviter ? `${inviter} te chamou para o Lustrei` : "Você foi convidada para o Lustrei"}
      </h1>
      <p className="mt-3 text-[19px] font-medium">
        Com o convite, você ganha {REFERRAL_TRIAL_DAYS} dias grátis. {inStoreApp ? "Você recebe por Pix depois da faxina." : `Depois, ${formatBRL(PLAN_PRICE)} por mês${pay.proFee}.`}
      </p>
      <ul className="mt-6 flex flex-col gap-3">
        {[
          { icon: ClipboardList, text: `Pedidos de faxina em São Paulo e, em breve, em ${SOON_CITIES}` },
          { icon: Users, text: "Clientes, agenda e avaliações num lugar só" },
          { icon: QrCode, text: "Pix na sua conta" },
          { icon: BadgeCheck, text: "Cancele quando quiser, sem multa" },
        ].map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 border-t-2 border-foreground/25 pt-3">
            <Icon className="size-6 shrink-0 text-sol" aria-hidden="true" />
            <span className="text-[18px] font-extrabold">{text}</span>
          </li>
        ))}
      </ul>
      <Button
        className="mt-8 min-h-16 text-[21px]"
        icon={<ChevronRight className="size-6" aria-hidden="true" />}
        onClick={() => navigate({ to: liveEnabled ? "/comecar" : "/demo" })}
      >
        Criar minha conta
      </Button>
      <p className="mt-3 text-center text-[15px] text-brand-soft">Use este mesmo celular para o convite valer.</p>
    </main>
  );
}
