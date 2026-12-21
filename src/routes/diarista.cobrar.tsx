import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, MessageCircle } from "lucide-react";
import { JobDoneIllustration } from "@/components/lar/illustrations";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { Button } from "@/components/lar/ui";
import { buildPixPayload, formatBRL } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/cobrar")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = search["id"];
    return typeof id === "string" ? { id } : {};
  },
  component: Cobrar,
});

function Cobrar() {
  useTitle("Cobrar pelo Pix · Lustrei");
  const { state, markPaid } = useDemo();
  const navigate = useNavigate();
  const { id } = Route.useSearch();
  const ana = state.jobs.find((job) => job.id === (id ?? "ana-hoje"));

  if (!ana) return null;

  if (ana.paid) {
    return (
      <div className="flex min-h-[720px] flex-col items-center justify-center gap-5 px-5 pb-8 pt-28 text-center">
        <JobDoneIllustration className="w-full max-w-[320px]" />
        <span className="confetti-pop rounded-2xl bg-success-bg px-4 py-2 text-[18px] font-extrabold text-success-deep">Deu certo</span>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Faxina feita e paga!</h1>
        <p className="text-[20px] font-semibold text-stone">{formatBRL(ana.value)} de {ana.clientName} caiu na sua conta.</p>
        <Button onClick={() => navigate({ to: "/diarista" })}>Voltar para Hoje</Button>
      </div>
    );
  }

  const payload = buildPixPayload(state.profile.pixKey, ana.value, state.profile.name);
  const message = `Oi ${ana.clientName}! A faxina ficou pronta. O valor é ${formatBRL(ana.value)}. Pix copia e cola (exemplo): ${payload}`;
  const whatsapp = `https://wa.me/5511900000000?text=${encodeURIComponent(message)}`;

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <JobDoneIllustration className="mx-auto h-36 w-full max-w-[280px]" />
      <div className="text-center">
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Faxina feita! Agora é só cobrar.</h1>
        <p className="mt-2 text-[18px] text-stone">Recebeu? Toque em Recebi.</p>
      </div>
      <PixPaymentCard pixKey={state.profile.pixKey} amount={ana.value} name={state.profile.name} />
      <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => window.open(whatsapp, "_blank", "noopener,noreferrer")}>
        Mandar para {ana.clientName} no WhatsApp
      </Button>
      <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => markPaid(ana.id)}>
        Recebi o Pix
      </Button>
    </div>
  );
}
