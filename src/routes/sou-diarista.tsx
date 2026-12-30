import { usePayTexts } from "@/lib/payTexts";
import { inStoreApp } from "@/lib/storeApp";
import { useAppSettings } from "@/lib/settings";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { ArrowRight, CalendarCheck2, Check, ChevronRight, ClipboardList, HandCoins, HeartHandshake, Quote, Repeat2, Scale, ShieldCheck, Star, Award } from "lucide-react";
import { HelpButton } from "@/components/lar/Easy";
import { House } from "@/components/lar/House";
import { SiteTop, WhereForPros } from "@/components/lar/SiteTop";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { MAX_PER_CLIENT_WEEK, PLAN_PRICE, formatBRL } from "@/lib/model";
import { liveEnabled } from "@/lib/supabase";
import { useFounderCampaign, useTrialDays } from "@/lib/launch";
import { DemandBoard } from "@/components/lar/DemandBoard";
import { BuildingsBoard } from "@/components/lar/BuildingsBoard";
import { InvitedByClient } from "@/components/lar/InvitePro";
import { receivedInvite } from "@/lib/clientInvite";
import { SITE_PAGES } from "@/lib/sitePages";
import { proGood } from "@/lib/siteText";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/sou-diarista")({ component: SouDiarista });

const icons = [ClipboardList, HandCoins, Scale, Repeat2, Quote, Star, ShieldCheck, CalendarCheck2, HeartHandshake];
const goodFor = (inApp: boolean) => proGood(inApp ? "app" : "direct").map((item, index) => ({ ...item, icon: icons[index] ?? Star }));

const faqs = [
  { q: "Preciso pagar para testar?", a: "TRIAL_ANSWER" },
  { q: "Posso pagar com Pix?", a: `Pode. Cada Pix de ${formatBRL(PLAN_PRICE)} vale um mês. Se preferir, pague no cartão, que renova sozinho todo mês.` },
  { q: "E se não chegar pedido?", a: `Se nenhum pedido de faxina chegar para você no seu primeiro mês pago, devolvemos os ${formatBRL(PLAN_PRICE)}.` },
  { q: "Vocês ficam com parte do meu dinheiro?", a: "KEEP_ANSWER" },
  { q: "Posso parar quando quiser?", a: "Sim. Você cancela pelo app, sem multa." },
  { q: "Quantas faxinas posso fazer na mesma casa?", a: `Até ${MAX_PER_CLIENT_WEEK} por semana na mesma casa. Mais do que isso pode virar emprego doméstico, com carteira assinada. Em casas diferentes, quantas você quiser.` },
  { q: "Ganho algo se indicar uma amiga?", a: "REFERRAL_ANSWER" },
];

function SouDiarista() {
  const pay = usePayTexts();
  const payInApp = useAppSettings().payInApp;
  const trial = useTrialDays();
  const { referralTrialDays, referralCash, promoPros, promoBonus } = useAppSettings();
  const referralAnswer = promoPros
    ? `Sim. Ela ganha ${referralTrialDays} dias grátis. Quando ela pagar a segunda mensalidade, você ganha ${formatBRL(referralCash)} no Pix, com bônus na 3ª e na 5ª colega: com 5, são ${formatBRL(referralCash * 5 + promoBonus * 2)}. Se preferir, escolha 1 mês grátis por colega, sem bônus.`
    : `Sim. Ela ganha ${referralTrialDays} dias grátis. Quando ela pagar a primeira mensalidade, você ganha o prêmio que escolheu no app: 1 mês grátis ou ${formatBRL(referralCash)} no Pix. O Pix sai depois que ela completar o primeiro mês. Não tem limite de indicações.`;
  const freeDays = trial ? `${trial} dias grátis` : "Primeiros dias grátis";
  usePageMeta(SITE_PAGES.souDiarista);
  useTopColor("diarista");
  const startTo = liveEnabled ? "/comecar" : "/demo";
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const campaign = useFounderCampaign();
  return (
    <div className="min-h-screen bg-background">
      <div data-speech>
        <header className="lado-diarista bg-foam px-5 pb-10 pt-5 text-foreground sm:px-10">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <SiteTop enterTo={enterTo} />
            <SiteNotice audience="diaristas" />
            <div>
              <p className="text-[19px] font-extrabold">Para diaristas</p>
              <h1 className="mt-1 font-display text-[40px] font-bold leading-[1.02] tracking-[-0.03em] sm:text-[54px]">Mais faxinas, com preço justo.</h1>
              <p className="mt-3 text-[21px] font-bold leading-8">
                {campaign ? `${campaign.founderDays} dias grátis, que só começam quando você responder ao primeiro pedido` : freeDays}. {inStoreApp ? "Você recebe por Pix depois da faxina." : `Depois, ${formatBRL(PLAN_PRICE)} por mês.`}
              </p>
              <WhereForPros className="mt-3" />
            </div>
            <InvitedByClient code={receivedInvite()} />
            {campaign ? (
              <p className="flex items-start gap-3 rounded-[22px] bg-sol p-4 text-[18px] font-extrabold leading-7 text-night">
                <Award className="mt-1 size-6 shrink-0" aria-hidden="true" />
                <span>
                  Lançamento em {campaign.city}: cadastre-se agora e seja Diarista Fundadora. Na abertura oficial, você ganha o selo de Fundadora no perfil.
                </span>
              </p>
            ) : null}
            <Link
              to={startTo}
              className="flex min-h-[72px] items-center justify-center gap-2 rounded-[22px] bg-primary px-6 text-[22px] font-extrabold text-primary-foreground transition"
            >
              Começar grátis <ArrowRight className="size-6" aria-hidden="true" />
            </Link>
            <Link to={enterTo} className="text-center text-[18px] font-extrabold underline underline-offset-4">
              Já tenho conta: entrar
            </Link>
          </div>
        </header>

        <main>
          <div className="mx-auto max-w-3xl px-5 pt-8 sm:px-10">
            <DemandBoard />
          </div>
          <BuildingsBoard />
          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="bom-title">
            <h2 id="bom-title" className="font-display text-[32px] font-extrabold leading-tight">O que você ganha</h2>
            <ul className="mt-5 flex flex-col gap-3">
              {goodFor(payInApp).map(({ icon: Icon, title, text }) => (
                <li key={title} className="card-lar flex items-center gap-4 p-4">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                    <Icon className="size-7" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[20px] font-extrabold leading-tight">{title}</span>
                    <span className="mt-1 block text-[18px] font-semibold text-foreground/80">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mx-auto grid max-w-3xl items-center gap-6 px-5 pt-10 sm:px-8" aria-labelledby="tela-title">
            <div>
              <h2 id="tela-title" className="font-display text-[32px] font-extrabold leading-tight">Os pedidos chegam assim</h2>
              <p className="mt-3 text-[19px] font-bold">Você vê o dia, o bairro e o tamanho da casa. Toque no pedido e mande seu preço. A cliente escolhe.</p>
            </div>
            <div className="lado-diarista overflow-clip rounded-[26px] bg-foam px-5 pb-6 pt-5">
              <p className="text-[15px] font-medium">Exemplo</p>
              <p className="text-[26px] font-bold leading-tight tracking-[-0.02em]">Faxina no seu bairro, amanhã</p>
              <p className="text-[18px]">2 quartos e 1 banheiro. Umas 6 horas.</p>
              <House house={{ bedrooms: 2, bathrooms: 1 }} className="mt-4 h-[min(52vw,280px)]" />
            </div>
          </section>

          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-label="Agenda grátis">
            <Link to="/agenda-gratis" className="flex items-center gap-4 rounded-[22px] bg-sol p-5 text-night transition active:scale-[0.98]">
              <CalendarCheck2 className="size-9 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-[21px] font-extrabold leading-tight">Já tem suas clientes?</span>
                <span className="mt-1 block text-[18px] font-bold">Use a agenda e a cobrança por Pix de graça, sem plano.</span>
              </span>
              <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
            </Link>
          </section>

          {inStoreApp ? null : (
          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="plano-title">
            <div className="card-lar flex flex-col gap-4 border-2 border-primary p-6 text-center">
              <h2 id="plano-title" className="text-[20px] font-extrabold">Quanto custa</h2>
              <p className="font-display text-[52px] font-extrabold leading-none text-primary">
                {formatBRL(PLAN_PRICE)}
                <span className="text-[22px] text-foreground/70"> por mês</span>
              </p>
              <p className="text-[19px] font-bold">Para receber pedidos. Uma faxina já paga o mês inteiro.</p>
              <ul className="flex flex-col gap-2 text-left text-[19px] font-bold">
                {[`${freeDays}, sem cartão`, "Não chegou pedido no 1º mês? Devolvemos o dinheiro", "Paga com Pix ou cartão", "Quantos pedidos quiser", pay.proPlanLine, "Pare quando quiser, sem multa"].map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <Check className="size-6 shrink-0 text-success" aria-hidden="true" /> {item}
                  </li>
                ))}
              </ul>
              <Link
                to={startTo}
                className="flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-primary px-6 text-[21px] font-extrabold text-primary-foreground"
              >
                Começar grátis <ArrowRight className="size-6" aria-hidden="true" />
              </Link>
            </div>
          </section>
          )}

          <section className="mx-auto max-w-3xl px-5 py-10 sm:px-8" aria-labelledby="duvidas-title">
            <h2 id="duvidas-title" className="font-display text-[32px] font-extrabold">Dúvidas</h2>
            <div className="mt-4 flex flex-col gap-3">
              {faqs.map((item) => (item.a === "REFERRAL_ANSWER" ? { ...item, a: referralAnswer } : item.a === "KEEP_ANSWER" ? { ...item, a: pay.proKeep } : item)).filter(({ a }) => !inStoreApp || !/R\$|mensalidade/.test(a)).map(({ q, a: text }) => ({ q, a: text === "TRIAL_ANSWER" ? `Não. ${trial ? `São ${trial} dias grátis` : "Os primeiros dias são grátis"} e não precisa de cartão.${inStoreApp ? " Depois deles, é preciso ter um plano para responder pedidos." : ""}` : text })).map(({ q, a }) => (
                <details key={q} className="group rounded-2xl border-2 border-mist bg-card p-5">
                  <summary className="cursor-pointer list-none text-[20px] font-extrabold marker:hidden">
                    <span className="flex items-center justify-between gap-3">
                      {q}
                      <ChevronRight className="size-6 shrink-0 text-primary transition group-open:rotate-90" aria-hidden="true" />
                    </span>
                  </summary>
                  <p className="mt-3 text-[19px] font-semibold text-foreground/85">{a}</p>
                </details>
              ))}
            </div>
            <div className="mt-6">
              <HelpButton text="Oi! Sou diarista e tenho uma dúvida sobre o Lustrei." />
            </div>
            <Link to="/" className="mt-6 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-brand-pale px-5 text-[19px] font-extrabold text-brand-deep">
              Quer pedir uma faxina? Toque aqui <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
            </Link>
          </section>
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
