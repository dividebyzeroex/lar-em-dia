import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, MessageCircle, Star } from "lucide-react";
import { Avatar, Button, WarningBox } from "@/components/lar/ui";
import { getPublicLink, slugify } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/clientes")({ component: Clientes });

const baseClients = [
  { name: "Ana", initial: "A", days: "Segunda e quinta · desde março", rating: "5,0", tone: "manga" as const },
  { name: "Paulo", initial: "P", days: "Terça · a cada 15 dias", rating: "4,9", tone: "turquoise" as const },
  { name: "Carla", initial: "C", days: "Cliente nova · chegou pelo link", rating: "Novo", tone: "goiaba" as const },
];

function Clientes() {
  useTitle("Meus clientes · Lustrei");
  const { state } = useDemo();
  const extraClients = state.requests
    .filter((request) => !baseClients.some((client) => client.name === request.name))
    .filter((request, index, list) => list.findIndex((item) => item.name === request.name) === index)
    .map((request) => ({ name: request.name, initial: request.name.slice(0, 1), days: "Cliente nova · chegou pelo link", rating: "Novo", tone: "goiaba" as const }));
  const clients = [...baseClients, ...extraClients];
  const message = `Oi! Agora você pode marcar uma faxina comigo por este link: ${getPublicLink(state.profile.slug)}`;

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <p className="text-[17px] font-bold text-stone">Seu trabalho, suas relações</p>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Meus clientes</h1>
      </div>
      <WarningBox>A casa da Ana já tem 2 dias por semana. Um terceiro dia pode virar vínculo de empregada doméstica.</WarningBox>
      <div className="flex flex-col gap-3">
        {clients.map((client) => (
          <Link
            key={client.name}
            to="/diarista/clientes/$nome"
            params={{ nome: slugify(client.name) }}
            className="card-lar flex min-h-[84px] items-center gap-3 p-4 transition active:scale-[0.98]"
          >
            <Avatar initial={client.initial} name={client.name} size="sm" tone={client.tone} />
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-extrabold">{client.name}</h2>
              <p className="text-[17px] font-semibold text-stone">{client.days}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-[17px] font-extrabold text-warning">
              <Star className="size-5 fill-sol text-gold" aria-hidden="true" />
              {client.rating}
            </div>
            <ChevronRight className="size-6 shrink-0 text-stone" aria-hidden="true" />
          </Link>
        ))}
      </div>
      <Button
        variant="secondary"
        icon={<MessageCircle className="size-5" aria-hidden="true" />}
        onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer")}
      >
        Convidar cliente pelo WhatsApp
      </Button>
    </div>
  );
}
