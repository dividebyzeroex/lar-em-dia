// Página para divulgar a quem aluga por dias: limpeza entre um hóspede e outro.
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BellRing, CalendarClock, Check, Home, Star, X } from "lucide-react";
import { useEffect, useState } from "react";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SiteTop } from "@/components/lar/SiteTop";
import { freeText } from "@/lib/business";
import { ONLY_HERE } from "@/lib/coverage";
import { getServiceTypes } from "@/lib/market";
import { formatBRLShort, TURN_ID, type ServiceType } from "@/lib/model";
import { serviceGuide } from "@/lib/serviceDetails";
import { useAppSettings } from "@/lib/settings";
import { useTitle } from "@/lib/useTitle";
import { useTopColor } from "@/lib/useTopColor";

export const Route = createFileRoute("/temporada")({ component: Temporada });

const steps = [
  { icon: Home, title: "Cadastre o imóvel uma vez", text: "Endereço, tamanho e como a diarista entra." },
  { icon: CalendarClock, title: "Diga as duas horas", text: "A hora que o hóspede sai e a hora que o imóvel precisa estar pronto." },
  { icon: Star, title: "Escolha a diarista", text: "Você vê o preço e o perfil de cada uma. A taxa do Lustrei só entra aqui." },
  { icon: BellRing, title: "Receba o aviso de pronto", text: "A diarista marca a lista e avisa. Se quiser, ela manda fotos." },
];

function Start() {
  return (
    <Link to="/meu-negocio" search={{ tipo: "temporada" }} className="flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-5 text-[20px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]">
      Pedir a primeira limpeza <ArrowRight className="size-5" aria-hidden="true" />
    </Link>
  );
}

function Temporada() {
  useTitle("Limpeza entre hóspedes em São Paulo · Lustrei");
  useTopColor("night");
  const { bizFree, feeBusiness } = useAppSettings();
  const [turn, setTurn] = useState<ServiceType | null>(null);
  useEffect(() => {
    void getServiceTypes().then((list) => setTurn(list.find((item) => item.id === TURN_ID) ?? null));
  }, []);
  const guide = serviceGuide({ id: TURN_ID, description: "" });
  const faqs = [
    { q: "A limpeza está incluída na taxa?", a: "Não. São dois valores. A taxa do Lustrei é para você encontrar a diarista e organizar os pedidos. A limpeza você paga à parte, direto para a diarista, no Pix." },
    { q: "Quem leva a roupa de cama e as toalhas?", a: "Você deixa no imóvel um jogo limpo para cada troca, e a diarista coloca. Lavar e passar não está incluído." },
    { q: "E os produtos de limpeza?", a: "Deixe no imóvel os produtos, a vassoura e o rodo, ou combine com a diarista antes. Papel e sabonete também ficam por sua conta." },
    { q: "Preciso estar no imóvel?", a: "Não. Você escreve como a diarista entra, e só a escolhida vê, da véspera até o dia. Senha de fechadura, passe por telefone." },
    { q: "E se a diarista não for?", a: "Avise pelo app. Procuramos outra na hora, mas não garantimos que haverá uma livre. Se a limpeza não acontecer, devolvemos a taxa inteira." },
    { q: "Tenho vários imóveis. Dá certo?", a: "Dá. Cadastre cada um e peça para o que precisar. Cada diarista faz no máximo 2 limpezas por semana para a mesma pessoa. Se precisar de mais, chame outras." },
    { q: "Atende domingo e feriado?", a: "Você pode pedir para qualquer dia. Depende de ter diarista livre, então peça com antecedência." },
    { q: "O Lustrei faz parte do Airbnb ou do Booking?", a: "Não. O Lustrei é independente e não tem ligação com esses sites." },
  ];
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <SiteTop enterTo="/meu-negocio" />
          <div>
            <p className="text-[19px] font-extrabold text-sol">Para quem anuncia no Airbnb, no Booking e em outros sites</p>
            <h1 className="mt-1 font-display text-[38px] font-extrabold leading-[1.05] sm:text-[52px]">Limpeza entre um hóspede e outro.</h1>
            <p className="mt-3 text-[20px] font-bold leading-8 text-white">Você diz até que horas o imóvel precisa ficar pronto. As diaristas mandam o preço, e você escolhe quem vai.</p>
            <p className="mt-2 text-[18px] font-extrabold text-sol">{ONLY_HERE}</p>
          </div>
          <Start />
          <Link to="/meu-negocio" className="flex min-h-14 items-center justify-center rounded-[18px] border-2 border-white/60 px-6 text-[18px] font-extrabold text-white">
            Já tenho conta: entrar
          </Link>
        </div>
      </header>

      <main className="pb-12">
        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="preco-title">
          <h2 id="preco-title" className="font-display text-[32px] font-extrabold leading-tight">Quanto custa</h2>
          <div className="card-lar mt-5 flex flex-col gap-4 p-5">
            <div>
              <p className="text-[17px] font-extrabold">Você paga ao Lustrei</p>
              <span className="font-display text-[40px] font-extrabold leading-none text-primary">{feeBusiness > 0 ? formatBRLShort(feeBusiness) : "Grátis"}</span> <span className="text-[18px] font-bold text-stone">{feeBusiness > 0 ? "por limpeza" : "por enquanto"}</span>
              {feeBusiness > 0 && bizFree > 0 ? <p className="mt-1 text-[18px] font-extrabold text-success">{freeText(bizFree, "limpeza")}</p> : null}
            </div>
            <div className="rounded-2xl bg-sol-tint p-3">
              <p className="text-[18px] font-extrabold">+ o valor da diarista</p>
              <p className="text-[16px] font-bold">Você paga direto para ela. Ela diz o preço antes{turn ? `: a partir de ${formatBRLShort(turn.minPrice)}` : ""}.</p>
            </div>
            <ul className="flex flex-col gap-1.5 text-[18px] font-bold">
              {["Pedir e ver os preços é grátis", ...(feeBusiness > 0 ? ["A taxa só é paga quando você escolher a diarista", "Se a limpeza não acontecer, devolvemos a taxa"] : []), "Sem mensalidade"].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
          </div>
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

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="inclui-title">
          <h2 id="inclui-title" className="font-display text-[32px] font-extrabold leading-tight">O que a diarista faz</h2>
          <div className="card-lar mt-5 flex flex-col gap-2 p-5 text-[18px] font-bold">
            {guide.includes.map((item) => (
              <p key={item} className="flex items-start gap-2">
                <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
              </p>
            ))}
            <p className="mt-2 text-[16px] font-extrabold text-stone">Não inclui</p>
            {guide.excludes.map((item) => (
              <p key={item} className="flex items-start gap-2 text-stone">
                <X className="mt-1 size-5 shrink-0" aria-hidden="true" /> {item}
              </p>
            ))}
          </div>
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
          <div className="mt-6">
            <Start />
          </div>
          <Link to="/negocios" className="mt-4 flex min-h-12 items-center justify-center text-[17px] font-extrabold text-primary underline underline-offset-4">
            É para escritório, loja ou imobiliária
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
