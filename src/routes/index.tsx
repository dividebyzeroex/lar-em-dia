import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, HeartHandshake, Palette, Sparkles } from "lucide-react";
import { BrandMark, WindowIllustration } from "@/components/lar/illustrations";
import { BrandName, SampleBadge } from "@/components/lar/ui";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/")({ component: Landing });

function Landing() {
  useTitle("Lar em Dia · demonstração para diaristas");
  return (
    <main className="min-h-screen bg-background">
      <section className="bg-linear-to-br from-primary to-brand-bright px-5 pb-16 pt-8 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandMark />
              <BrandName />
            </div>
            <SampleBadge dark />
          </div>
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr]">
            <div className="max-w-2xl">
              <p className="mb-3 flex items-center gap-2 text-[18px] font-extrabold text-sol">
                <Sparkles className="size-6" aria-hidden="true" />
                Demonstração para testar à vontade
              </p>
              <h1 className="font-display text-[42px] font-extrabold leading-[1.05] sm:text-[58px]">Seu trabalho, no seu ritmo.</h1>
              <p className="mt-5 max-w-xl text-[20px] leading-8 text-brand-soft">
                Clientes, agenda e Pix num lugar só. Veja como o Lar em Dia ajuda a diarista e o cliente.
              </p>
              <p className="mt-4 text-[17px] font-bold text-brand-soft">Sem cadastro. Sem pagamento real.</p>
            </div>
            <WindowIllustration className="mx-auto w-full max-w-[420px]" />
          </div>
        </div>
      </section>

      <section className="mx-auto -mt-8 flex max-w-5xl flex-col gap-5 px-5 pb-12 sm:px-8">
        <Link to="/diarista" className="card-lar group flex min-h-44 items-center gap-5 p-6 transition hover:-translate-y-1 hover:shadow-float sm:p-8">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-brand-pale text-brand">
            <CalendarDays className="size-8" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[30px] font-extrabold leading-tight text-foreground">Sou diarista</span>
            <span className="mt-2 block text-[18px] text-stone">Veja sua semana, seus clientes e seus recebimentos.</span>
            <span className="mt-4 flex items-center gap-2 text-[18px] font-extrabold text-primary">
              Abrir meu app <ArrowRight className="size-5 transition group-hover:translate-x-1" aria-hidden="true" />
            </span>
          </span>
        </Link>
        <Link to="/$slug" params={{ slug: "maria" }} className="card-lar group flex min-h-44 items-center gap-5 border-2 border-manga bg-manga-tint p-6 transition hover:-translate-y-1 hover:shadow-float sm:p-8">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-card text-manga-dark">
            <HeartHandshake className="size-8" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[30px] font-extrabold leading-tight text-foreground">Sou cliente</span>
            <span className="mt-2 block text-[18px] text-warm-text">Abrir o link da Maria e pedir uma faxina em 4 toques.</span>
            <span className="mt-4 flex items-center gap-2 text-[18px] font-extrabold text-primary">
              Abrir o link da Maria <ArrowRight className="size-5 transition group-hover:translate-x-1" aria-hidden="true" />
            </span>
          </span>
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4 px-2 pt-3">
          <Link to="/guia" className="flex min-h-14 items-center gap-2 text-[18px] font-extrabold text-primary underline underline-offset-4">
            <Palette className="size-5" aria-hidden="true" />
            Guia da marca
          </Link>
          <span className="text-[17px] font-semibold text-stone">Tudo aqui é fictício.</span>
        </div>
      </section>
    </main>
  );
}
