import { ONLY_HERE } from "@/lib/coverage";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, Check, HandCoins, Home, Megaphone, QrCode, ShieldCheck, Users } from "lucide-react";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SiteTop } from "@/components/lar/SiteTop";
import { PLAN_PRICE, formatBRL } from "@/lib/model";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/empresas")({ component: Empresas });

const RATE = 50;
const RATE10 = 100;

const steps = [
  { icon: Building2, title: "Cadastre a empresa", text: "Leva 2 minutos. A nossa equipe aprova em até 1 dia útil." },
  { icon: QrCode, title: "Divulgue seu link", text: "Você recebe um link, um QR code e um cartaz pronto para imprimir." },
  { icon: Users, title: "Diaristas se cadastram", text: "Quem entra pelo seu link ganha 30 dias grátis no Lustrei." },
  { icon: HandCoins, title: "Você recebe por Pix", text: "30 dias depois que ela paga a primeira mensalidade, se continuar usando o Lustrei, liberamos um valor único por ela." },
];

const who = [
  "Condomínios e síndicos",
  "Administradoras de condomínios",
  "Imobiliárias",
  "Construtoras",
  "Cursos e escolas profissionalizantes",
  "Associações, igrejas e ONGs",
  "Lojas de produtos de limpeza",
];

const faqs = [
  { q: "Quanto a empresa ganha?", a: `${formatBRL((PLAN_PRICE * RATE) / 100)} por diarista, uma única vez (${RATE}% da primeira mensalidade dela). A partir da 10ª diarista que pagar, ${formatBRL((PLAN_PRICE * RATE10) / 100)} (${RATE10}%).` },
  { q: "É um valor por mês?", a: "Não. Cada diarista gera um pagamento só, mesmo que ela continue assinando o Lustrei. As próximas mensalidades dela não geram outro valor." },
  { q: "Quando o valor é liberado?", a: "30 dias depois do primeiro pagamento da diarista, se ela não pediu o dinheiro de volta e está usando o Lustrei (respondeu algum pedido ou anotou alguma faxina). O Pix sai no dia 5 de cada mês, quando o total liberado passa de R$ 50." },
  { q: "Tem algum custo para a empresa?", a: "Não. A parceria é gratuita e você pode parar quando quiser." },
  { q: "O que eu vejo das diaristas?", a: "O primeiro nome e em que etapa ela está. Telefone, e-mail e endereço ficam protegidos (LGPD)." },
  { q: "E os condomínios?", a: "O valor é pago na chave Pix da empresa ou do condomínio, nunca na conta pessoal do síndico. Converse com a sua contabilidade sobre a nota fiscal." },
];

function Empresas() {
  useTitle("Parceria Lustrei · Condomínios e empresas");
  useTopColor("night");
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <SiteTop enterTo="/parceiro" />
          <div>
            <p className="text-[19px] font-extrabold text-sol">Parceria Lustrei</p>
            <h1 className="mt-1 font-display text-[38px] font-extrabold leading-[1.05] sm:text-[52px]">Indique diaristas e ganhe por cada uma que assinar.</h1>
            <p className="mt-3 text-[20px] font-bold leading-8 text-white">
              Condomínios, imobiliárias e administradoras conhecem muitas diaristas. Ajude-as a conseguir mais faxinas e receba {formatBRL((PLAN_PRICE * RATE) / 100)} por cada uma que assinar o plano do Lustrei.
            </p>
            <p className="mt-2 text-[18px] font-extrabold text-sol">{ONLY_HERE}</p>
          </div>
          <Link
            to="/parceiro"
            className="flex min-h-[72px] items-center justify-center gap-2 rounded-[22px] bg-manga px-6 text-[22px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
          >
            Quero ser parceiro
          </Link>
          <Link to="/negocios" className="text-center text-[18px] font-extrabold text-white underline underline-offset-4">
            Preciso de faxina para a minha empresa
          </Link>
          <Link to="/parceiro" className="text-center text-[18px] font-extrabold text-white underline underline-offset-4">
            Já sou parceiro: entrar
          </Link>
        </div>
      </header>

      <main className="pb-12">
        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="como-title">
          <h2 id="como-title" className="font-display text-[32px] font-extrabold leading-tight">Como funciona</h2>
          <ol className="mt-5 flex flex-col gap-3">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="card-lar flex items-center gap-4 p-4">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                  <Icon className="size-7" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[20px] font-extrabold leading-tight">
                    {index + 1}. {title}
                  </span>
                  <span className="mt-1 block text-[18px] font-semibold text-foreground/80">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="valor-title">
          <div className="card-lar flex flex-col gap-3 border-2 border-primary p-6 text-center">
            <h2 id="valor-title" className="text-[20px] font-extrabold">Valor único por diarista que assinar</h2>
            <p className="font-display text-[52px] font-extrabold leading-none text-primary">{formatBRL((PLAN_PRICE * RATE) / 100)}</p>
            <p className="text-[18px] font-extrabold">Pago uma vez por diarista. Não é mensal.</p>
            <p className="text-[19px] font-bold">
              A partir da 10ª: <span className="text-primary">{formatBRL((PLAN_PRICE * RATE10) / 100)}</span> cada
            </p>
            <p className="text-[16px] font-semibold text-stone">Exemplo: 20 diaristas que assinaram = {formatBRL(9 * (PLAN_PRICE * RATE) / 100 + 11 * (PLAN_PRICE * RATE10) / 100)} no total</p>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="moradores-title">
          <div className="card-lar flex flex-col gap-3 bg-brand-pale p-6">
            <h2 id="moradores-title" className="flex items-center gap-2 font-display text-[28px] font-extrabold leading-tight">
              <Home className="size-7 text-primary" aria-hidden="true" /> Página dos moradores
            </h2>
            <p className="text-[18px] font-semibold">
              Condomínios e imobiliárias ganham uma página própria, com o selo de parceiro, onde moradores e clientes pedem faxina para as diaristas do bairro. As diaristas que vocês indicarem aparecem primeiro.
            </p>
            <ul className="flex flex-col gap-2 text-[17px] font-bold">
              {["Endereço do prédio já preenchido no pedido", "Cartaz com QR code para o elevador ou o mural", "Você acompanha quantos pedidos saíram pela página"].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-5 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="quem-title">
          <h2 id="quem-title" className="font-display text-[32px] font-extrabold leading-tight">Quem pode ser parceiro</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {who.map((item) => (
              <li key={item} className="flex items-center gap-3 text-[19px] font-bold">
                <Check className="size-6 shrink-0 text-success" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="bom-title">
          <h2 id="bom-title" className="font-display text-[32px] font-extrabold leading-tight">Bom para todo mundo</h2>
          <ul className="mt-4 flex flex-col gap-3 text-[18px] font-semibold">
            <li className="flex gap-3"><Megaphone className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" /> A diarista ganha 30 dias grátis e mais clientes, sem comissão nas faxinas.</li>
            <li className="flex gap-3"><ShieldCheck className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" /> Moradores e clientes comparam os preços e escolhem a diarista.</li>
            <li className="flex gap-3"><HandCoins className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" /> A empresa recebe por Pix e acompanha tudo num painel.</li>
          </ul>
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
          <Link to="/parceiro" className="mt-6 flex min-h-16 items-center justify-center rounded-[20px] bg-primary text-[20px] font-extrabold text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]">
            Cadastrar minha empresa
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
