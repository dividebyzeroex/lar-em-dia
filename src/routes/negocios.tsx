import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, Building2, CalendarCheck2, Check, HandCoins, KeyRound, MapPin, Star } from "lucide-react";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SiteTop } from "@/components/lar/SiteTop";
import type { BusinessKind } from "@/lib/business";
import { ONLY_HERE } from "@/lib/coverage";
import { formatBRLShort } from "@/lib/model";
import { useAppSettings } from "@/lib/settings";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";
import { useTopColor } from "@/lib/useTopColor";

export const Route = createFileRoute("/negocios")({ component: Negocios });

const steps = [
  { icon: MapPin, title: "Cadastre o local uma vez", text: "Endereço, tamanho e como a diarista entra." },
  { icon: CalendarCheck2, title: "Peça em poucos toques", text: "Escolha o dia, a hora e o tipo de faxina." },
  { icon: Star, title: "Escolha a diarista", text: "Você vê o preço e as estrelas de cada uma." },
  { icon: HandCoins, title: "Pague a faxina no Pix", text: "Direto para a diarista, depois do serviço." },
];

function Negocios() {
  useTitle("Lustrei para empresas · Faxina para o seu negócio");
  useTopColor("night");
  const { bizRental, bizOffice, feeAgency, feeUrgent, bizTrialDays } = useAppSettings();
  const free = bizTrialDays > 0 ? `${bizTrialDays} dias grátis para testar` : "";
  const options: { kind: BusinessKind; icon: typeof KeyRound; title: string; price: string; per: string; items: string[] }[] = [
    { kind: "temporada", icon: KeyRound, title: "Imóvel de temporada", price: formatBRLShort(bizRental), per: "por imóvel, por mês", items: ["Limpeza entre um hóspede e outro", "Hoje ou amanhã, sem taxa de urgência", ...(free ? [free] : [])] },
    { kind: "negocio", icon: BriefcaseBusiness, title: "Escritório, consultório ou loja", price: formatBRLShort(bizOffice), per: "por mês", items: ["Peça quando precisar", "Hoje ou amanhã, sem taxa de urgência", ...(free ? [free] : [])] },
    { kind: "imobiliaria", icon: Building2, title: "Imobiliária", price: feeAgency > 0 ? formatBRLShort(feeAgency) : "Grátis", per: feeAgency > 0 ? "por limpeza" : "por enquanto", items: ["Limpeza de entrada ou saída de inquilino", "Sem mensalidade", ...(feeAgency > 0 ? ["Só paga quando escolher a diarista"] : [])] },
  ];
  const faqs = [
    { q: "A faxina está incluída no preço?", a: "Não. O valor do Lustrei é pelo serviço de encontrar e organizar as diaristas. A faxina você combina e paga à parte, direto para a diarista." },
    { q: "O preço da faxina é fixo?", a: "Cada diarista manda o preço dela. Você compara e escolhe." },
    { q: "E se nenhuma diarista fizer a faxina?", a: feeAgency > 0 ? `Na imobiliária, os ${formatBRLShort(feeAgency)} voltam para você. Nos planos por mês, é só pedir de novo, sem pagar nada a mais.` : "É só pedir de novo, sem pagar nada a mais." },
    { q: "Posso cancelar?", a: "Pode, quando quiser, pelo próprio site. O plano vale até o fim do mês já pago." },
    { q: "A mesma diarista pode vir sempre?", a: "Pode ser a sua diarista fixa. Cada uma faz no máximo 2 faxinas por semana para a mesma empresa. Se precisar de mais dias, chame outras diaristas." },
    { q: "Como eu pago o plano?", a: "No cartão, todo mês, ou um mês de cada vez no Pix." },
    { q: "Sou de um condomínio. É aqui?", a: "Para condomínios e administradoras, a parceria é gratuita e tem uma página para os moradores. Veja em Parceria com condomínios, no fim desta página." },
  ];
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <SiteTop enterTo={liveEnabled ? "/entrar" : "/demo"} />
          <div>
            <p className="text-[19px] font-extrabold text-sol">Lustrei para empresas</p>
            <h1 className="mt-1 font-display text-[38px] font-extrabold leading-[1.05] sm:text-[52px]">Faxina para o seu negócio, sem correr atrás.</h1>
            <p className="mt-3 text-[20px] font-bold leading-8 text-white">Diaristas avaliadas para imóvel de temporada, escritório, consultório, loja e imobiliária.</p>
            <p className="mt-2 text-[18px] font-extrabold text-sol">{ONLY_HERE}</p>
          </div>
          <Link to="/meu-negocio" className="flex min-h-[64px] items-center justify-center rounded-[22px] border-2 border-white/60 px-6 text-[20px] font-extrabold text-white">
            Já tenho conta: entrar
          </Link>
        </div>
      </header>

      <main className="pb-12">
        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="opcoes-title">
          <h2 id="opcoes-title" className="font-display text-[32px] font-extrabold leading-tight">Qual é o seu caso?</h2>
          <div className="mt-5 flex flex-col gap-4">
            {options.map(({ kind, icon: Icon, title, price, per, items }) => (
              <article key={kind} className="card-lar flex flex-col gap-3 p-5">
                <h3 className="flex items-center gap-3 text-[22px] font-extrabold leading-tight">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  {title}
                </h3>
                <p>
                  <span className="font-display text-[40px] font-extrabold leading-none text-primary">{price}</span> <span className="text-[18px] font-bold text-stone">{per}</span>
                </p>
                <ul className="flex flex-col gap-1.5 text-[18px] font-bold">
                  {items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
                    </li>
                  ))}
                </ul>
                <Link
                  to="/meu-negocio"
                  search={{ tipo: kind }}
                  className="flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-5 text-[20px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
                >
                  Começar <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
          <p className="mt-4 rounded-2xl bg-sol-tint p-4 text-[18px] font-bold">A faxina é paga à parte, direto para a diarista, depois do serviço.{feeUrgent > 0 ? ` Fora dos planos, pedido para hoje ou amanhã tem taxa de ${formatBRLShort(feeUrgent)}.` : ""}</p>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="como-title">
          <h2 id="como-title" className="font-display text-[32px] font-extrabold leading-tight">Como funciona</h2>
          <ol className="mt-5 flex flex-col gap-3">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="card-lar flex items-center gap-4 p-4">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                  <Icon className="size-7" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[20px] font-extrabold">{index + 1}. {title}</span>
                  <span className="block text-[17px] font-semibold text-stone">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="faq-title">
          <h2 id="faq-title" className="font-display text-[32px] font-extrabold leading-tight">Dúvidas</h2>
          <div className="mt-4 flex flex-col gap-3">
            {faqs.map((item) => (
              <details key={item.q} className="card-lar p-4">
                <summary className="cursor-pointer text-[19px] font-extrabold">{item.q}</summary>
                <p className="mt-2 text-[18px] font-semibold text-foreground/80">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8">
          <Link to="/empresas" className="card-lar flex min-h-[84px] items-center gap-4 p-4">
            <Building2 className="size-8 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">
              <span className="block text-[20px] font-extrabold">Parceria com condomínios</span>
              <span className="block text-[17px] font-semibold text-stone">Página para os moradores e valor por diarista indicada.</span>
            </span>
            <ArrowRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
