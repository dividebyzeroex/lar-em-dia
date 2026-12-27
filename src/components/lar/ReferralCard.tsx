import { inStoreApp } from "@/lib/storeApp";
import { Link } from "@tanstack/react-router";
import { Gift, MessageCircle } from "lucide-react";
import { useAppSettings } from "@/lib/settings";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, CopyButton } from "@/components/lar/ui";
import { PLAN_PRICE, formatBRL, formatBRLShort, openExternal, whatsappLink } from "@/lib/model";
import { referralInfo, referralLink, setReferralReward, type ReferralInfo, type ReferralInfoItem } from "@/lib/referral";
import { cn } from "@/lib/utils";

const DEMO: ReferralInfo = {
  reward: "pix",
  pixKey: "maria@exemplo.com",
  cash: 30,
  promo: false,
  bonus: 30,
  done: 0,
  bonuses: [],
  items: [
    { name: "Joana", createdAt: new Date(Date.now() - 40 * 86400000).toISOString(), rewarded: true, kind: "pix", amount: 30, status: "liberada", releaseAt: null, rules: 1, payments: 0 },
    { name: "Rita", createdAt: new Date(Date.now() - 5 * 86400000).toISOString(), rewarded: false, kind: null, amount: null, status: null, releaseAt: null, rules: 1, payments: 0 },
  ],
};

const shortDate = (iso: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(new Date(iso));

function statusOf(item: ReferralInfoItem): { label: string; tone: "paid" | "waiting" | "absence" } {
  if (!item.rewarded) return { label: item.rules === 2 && item.payments > 0 ? "Falta a 2ª mensalidade" : "Nos dias grátis", tone: "waiting" };
  if (item.kind !== "pix") return { label: "Você ganhou 1 mês", tone: "paid" };
  const value = formatBRL(item.amount ?? 0);
  if (item.status === "paga") return { label: `${value} pago`, tone: "paid" };
  if (item.status === "liberada") return { label: `${value} a receber`, tone: "paid" };
  if (item.status === "cancelada") return { label: "Sem prêmio", tone: "absence" };
  return { label: item.releaseAt ? `${value} a partir de ${shortDate(item.releaseAt)}` : `${value} em breve`, tone: "waiting" };
}

/** Quanto ela ganha com 1, 2, 3, 4 e 5 colegas, e onde está agora. A contagem recomeça depois da 5ª. */
function Ladder({ info }: { info: ReferralInfo }) {
  const at = info.done % 5;
  const totals = [1, 2, 3, 4, 5].map((n) => n * info.cash + (n >= 3 ? info.bonus : 0) + (n >= 5 ? info.bonus : 0));
  const target = at < 3 ? 3 : 5;
  return (
    <div className="rounded-2xl bg-foam p-4">
      <ol className="grid grid-cols-5 gap-1.5 text-center" aria-label="Quanto você ganha">
        {totals.map((total, index) => (
          <li key={total} className={cn("rounded-xl border-2 px-1 py-2", index < at ? "border-primary bg-primary text-primary-foreground" : index === 2 || index === 4 ? "border-sol bg-sol-tint" : "border-mist bg-card")}>
            <span className="block text-[14px] font-bold">{index + 1}ª</span>
            <span className="block text-[15px] font-extrabold">{formatBRLShort(total)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[16px] font-extrabold">
        {target - at === 1 ? "Falta 1 colega" : `Faltam ${target - at} colegas`} para {formatBRLShort(totals[target - 1]!)}.
      </p>
      <p className="text-[15px] font-semibold text-stone">Total somado. Depois da 5ª, a conta recomeça. O bônus da 5ª sai uma vez por mês.</p>
    </div>
  );
}

/** Indique uma colega: ela ganha dias grátis; você escolhe 1 mês grátis ou prêmio no Pix quando ela pagar. */
export function ReferralCard({ slug, demo }: { slug: string; demo: boolean }) {
  const { referralTrialDays: REFERRAL_TRIAL_DAYS } = useAppSettings();
  const [info, setInfo] = useState<ReferralInfo | null>(demo ? DEMO : null);
  const [saving, setSaving] = useState(false);
  const link = referralLink(slug);
  const cash = info?.cash ?? 30;
  const promo = info?.promo ?? false;

  useEffect(() => {
    if (demo) return;
    let alive = true;
    void referralInfo().then((value) => {
      if (alive && value) setInfo(value);
    });
    return () => {
      alive = false;
    };
  }, [demo]);

  const choose = async (kind: "mes" | "pix") => {
    if (!info || info.reward === kind) return;
    setSaving(true);
    const ok = demo || (await setReferralReward(kind));
    setSaving(false);
    if (!ok) return void toast.error("Não deu para salvar. Tente de novo.");
    setInfo({ ...info, reward: kind });
    toast.success(kind === "pix" ? `Combinado: ${formatBRL(cash)} no Pix por colega que pagar.` : "Combinado: 1 mês grátis por colega que pagar.");
  };

  const message = `Oi! Uso o Lustrei para receber pedidos de faxina e organizar minhas clientes. Pelo meu convite você ganha ${REFERRAL_TRIAL_DAYS} dias grátis: ${link}`;
  const items = info?.items ?? [];
  const toReceive = items.filter((item) => item.kind === "pix" && (item.status === "liberada" || item.status === "aguardando")).reduce((sum, item) => sum + (item.amount ?? 0), 0) +
    (info?.bonuses ?? []).filter((item) => item.status !== "paga").reduce((sum, item) => sum + item.amount, 0);
  const months = items.filter((item) => item.rewarded && item.kind !== "pix").length;

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="indique-title">
      <div className="flex items-center gap-2">
        <Gift className="size-6 text-primary" aria-hidden="true" />
        <h2 id="indique-title" className="font-display text-[26px] font-bold">
          Indique uma colega
        </h2>
      </div>
      <p className="text-[17px]">
        Ela ganha <strong>{REFERRAL_TRIAL_DAYS} dias grátis</strong>. {promo ? (inStoreApp ? "Quando o segundo mês de plano dela for confirmado" : "Quando ela pagar a segunda mensalidade") : inStoreApp ? "Quando o primeiro mês de plano dela for confirmado" : "Quando ela pagar a primeira mensalidade"}, você ganha um prêmio, sem limite de indicações.
      </p>

      {info ? (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Qual prêmio você prefere?">
          <p className="text-[16px] font-extrabold">Qual prêmio você prefere?</p>
          {(
            [
              ["mes", "1 mês grátis", inStoreApp ? "Um mês do seu plano fica por nossa conta" : `Desconto de ${formatBRL(PLAN_PRICE)} na sua mensalidade`],
              ["pix", `${formatBRL(cash)} no Pix`, promo ? "Mais bônus na 3ª e na 5ª colega. Ela precisa responder a um pedido ou anotar uma faxina" : "Sai depois que a colega completar o 1º mês pago e responder a um pedido ou anotar uma faxina"],
            ] as const
          ).map(([kind, title, text]) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={info.reward === kind}
              disabled={saving}
              onClick={() => void choose(kind)}
              className={cn(
                "flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-2 text-left transition",
                info.reward === kind ? "border-primary bg-brand-pale" : "border-mist bg-card",
              )}
            >
              <span className={cn("size-5 shrink-0 rounded-full border-2", info.reward === kind ? "border-primary bg-primary shadow-[inset_0_0_0_3px_white]" : "border-stone")} aria-hidden="true" />
              <span>
                <span className="block text-[18px] font-extrabold">{title}</span>
                <span className="block text-[15px] font-semibold text-stone">{text}</span>
              </span>
            </button>
          ))}
          {info.reward === "pix" ? (
            info.pixKey ? (
              <p className="text-[15px] font-semibold text-stone">O Pix vai para a sua chave: {info.pixKey}</p>
            ) : (
              <Link to="/diarista/perfil" className="text-[16px] font-extrabold text-goiaba underline">
                Cadastre sua chave Pix para receber
              </Link>
            )
          ) : null}
        </div>
      ) : null}

      {info && promo && info.reward === "pix" ? <Ladder info={info} /> : null}

      <Link to="/termos" hash="indicacao" className="text-[15px] font-extrabold text-primary underline">
        Regras dos prêmios
      </Link>
      <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, message))}>
        Convidar pelo WhatsApp
      </Button>
      <CopyButton value={link} label="Copiar link do convite" client={false} />
      {items.length > 0 ? (
        <div className="border-t-2 border-mist pt-3">
          <p className="text-[17px] font-extrabold">
            {items.length} {items.length === 1 ? "colega entrou" : "colegas entraram"} pelo seu convite
            {months > 0 ? ` · ${months} ${months === 1 ? "mês ganho" : "meses ganhos"}` : ""}
            {toReceive > 0 ? ` · ${formatBRL(toReceive)} para receber` : ""}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {items.map((item) => {
              const status = statusOf(item);
              return (
                <li key={`${item.name}-${item.createdAt}`} className="flex items-center justify-between gap-2">
                  <span className="text-[17px] font-bold">{item.name}</span>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
