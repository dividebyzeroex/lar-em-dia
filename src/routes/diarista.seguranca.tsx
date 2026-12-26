import { createFileRoute } from "@tanstack/react-router";
import { HandHelping } from "lucide-react";
import { BlockedList } from "@/components/lar/FlagPerson";
import { TrustedCard } from "@/components/lar/Safety";
import { SubPage } from "@/components/lar/SubPage";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/seguranca")({ component: Seguranca });

function Seguranca() {
  useTitle("Minha segurança · Lustrei");
  const { mode } = useStore();
  return (
    <SubPage title="Minha segurança">
      {mode === "demo" ? <p className="card-lar p-5 text-[17px] font-bold">Na sua conta de verdade, você escolhe aqui quem acompanha as suas faxinas.</p> : <TrustedCard />}
      <p className="flex items-start gap-3 rounded-3xl bg-sol-tint p-4 text-[17px]">
        <HandHelping className="mt-0.5 size-6 shrink-0 text-error" aria-hidden="true" />
        <span>
          No dia da faxina, o botão <strong>Preciso de ajuda</strong> aparece na tela Hoje. Em perigo, ligue 190.
        </span>
      </p>
      <BlockedList empty />
    </SubPage>
  );
}
