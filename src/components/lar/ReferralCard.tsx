import { Gift, MessageCircle } from "lucide-react";
import { useAppSettings } from "@/lib/settings";
import { useEffect, useState } from "react";
import { Badge, Button, CopyButton } from "@/components/lar/ui";
import { PLAN_PRICE, formatBRL, openExternal, whatsappLink } from "@/lib/model";
import { myReferrals, referralLink, type ReferralItem } from "@/lib/referral";

const DEMO_LIST: ReferralItem[] = [
  { name: "Joana", createdAt: new Date(Date.now() - 40 * 86400000).toISOString(), rewarded: true },
  { name: "Rita", createdAt: new Date(Date.now() - 5 * 86400000).toISOString(), rewarded: false },
];

/** Indique uma colega: ela ganha 30 dias grátis, você ganha uma mensalidade quando ela assinar. */
export function ReferralCard({ slug, demo }: { slug: string; demo: boolean }) {
  const { referralTrialDays: REFERRAL_TRIAL_DAYS } = useAppSettings();
  const [list, setList] = useState<ReferralItem[] | null>(demo ? DEMO_LIST : null);
  const link = referralLink(slug);
  const earned = (list ?? []).filter((item) => item.rewarded).length;

  useEffect(() => {
    if (demo) return;
    let alive = true;
    void myReferrals().then((items) => {
      if (alive) setList(items);
    });
    return () => {
      alive = false;
    };
  }, [demo]);

  const message = `Oi! Uso o Lustrei para receber pedidos de faxina e organizar minhas clientes. Pelo meu convite você ganha ${REFERRAL_TRIAL_DAYS} dias grátis: ${link}`;

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="indique-title">
      <div className="flex items-center gap-2">
        <Gift className="size-6 text-primary" aria-hidden="true" />
        <h2 id="indique-title" className="font-display text-[26px] font-bold">
          Indique uma colega
        </h2>
      </div>
      <p className="text-[17px]">
        Ela ganha <strong>{REFERRAL_TRIAL_DAYS} dias grátis</strong>. Quando ela pagar a primeira mensalidade, você ganha <strong>1 mês grátis</strong> ({formatBRL(PLAN_PRICE)}), sem limite de indicações.
      </p>
      <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, message))}>
        Convidar pelo WhatsApp
      </Button>
      <CopyButton value={link} label="Copiar link do convite" client={false} />
      {list && list.length > 0 ? (
        <div className="border-t-2 border-mist pt-3">
          <p className="text-[17px] font-extrabold">
            {list.length} {list.length === 1 ? "colega entrou" : "colegas entraram"} pelo seu convite
            {earned > 0 ? ` · ${earned} ${earned === 1 ? "mês ganho" : "meses ganhos"}` : ""}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {list.map((item) => (
              <li key={`${item.name}-${item.createdAt}`} className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-bold">{item.name}</span>
                <Badge tone={item.rewarded ? "paid" : "waiting"}>{item.rewarded ? "Você ganhou 1 mês" : "No teste grátis"}</Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
