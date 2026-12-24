// Tela de um assunto só, aberta a partir de "Eu": Voltar grande, título e o conteúdo.
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export function BackButton() {
  const router = useRouter();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/eu" }))}
      className="flex min-h-12 w-fit items-center gap-2 rounded-full bg-card px-4 text-[17px] font-extrabold text-primary shadow-sm"
    >
      <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
    </button>
  );
}

export function SubPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 px-5 pb-8 pt-28">
      <BackButton />
      <div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">{title}</h1>
        {intro ? <p className="mt-1 text-[18px] text-stone">{intro}</p> : null}
      </div>
      {children}
    </div>
  );
}
