import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, ClipboardList, Clock3, MapPin } from "lucide-react";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { ExpressCalls } from "@/components/lar/ExpressCalls";
import { Badge } from "@/components/lar/ui";
import { HouseSummary } from "@/components/lar/HouseDetails";
import { awaitingAnswer, bidLabel, closesIn } from "@/lib/feedLabels";
import { MAX_PER_CLIENT_WEEK, formatBRLShort, hour, relativeDay, serviceType, type FeedItem } from "@/lib/model";
import { isWholeCity } from "@/lib/places";
import { useProGets } from "@/components/lar/PayoutLine";
import { PREMIUM_SERVICE_ID } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { useDeclined } from "@/lib/useDeclined";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/pedidos")({ component: Pedidos });

function FeedCard({ item }: { item: FeedItem }) {
  const { plan } = useStore();
  const proGets = useProGets();
  const label = bidLabel(item);
  const open = item.status === "aberto";
  return (
    <Link
      to="/diarista/pedido/$id"
      params={{ id: item.id }}
      className={cn("card-lar flex items-center gap-3 p-4 transition active:scale-[0.98]", open && !item.mine && "border-2 border-manga")}
    >
      <ServiceIcon icon={serviceType(item.serviceId)?.icon ?? "sparkles"} muted={!open && item.mine?.status !== "aceito"} />
      <span className="min-w-0 flex-1">
        <span className="block text-[19px] font-extrabold leading-tight">
          {relativeDay(item.date)}, {hour(item.start)}
        </span>
        <span className="block text-[16px] font-bold text-stone">
          {item.service} · {item.clientName}
          {item.client && item.client.rating !== null ? ` ★ ${item.client.rating.toFixed(1)}` : item.client && item.client.jobsDone === 0 ? " (nova)" : ""}
        </span>
        {item.direct ? <span className="block text-[15px] font-extrabold text-goiaba">Pediu direto para você</span> : null}
        {item.sharedBy ? <span className="block text-[15px] font-extrabold text-primary">{item.sharedBy} indicou você</span> : null}
        {item.building ? <span className="block text-[15px] font-extrabold text-success">Morador do {item.building}</span> : null}
        <span className="mt-1 block">
          <HouseSummary house={item.house} size={item.size} rooms={item.rooms} compact />
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] font-bold text-stone">
          <span className={cn("flex items-center gap-1", item.inMyArea && "text-success")}>
            <MapPin className="size-4" aria-hidden="true" /> {item.neighborhood || item.city}
          </span>
          {open ? (
            <span className="flex items-center gap-1">
              <Clock3 className="size-4" aria-hidden="true" /> {closesIn(item.expiresAt)}
            </span>
          ) : null}
        </span>
        <span className="mt-2 flex flex-wrap gap-2">
          {open && !item.mine && plan.active ? <span className="rounded-full bg-primary px-4 py-2 text-[16px] font-extrabold text-primary-foreground">Dar meu preço</span> : <Badge tone={label.tone}>{label.text}</Badge>}
          {open && !item.mine ? <span className="self-center text-[15px] font-bold text-stone">você recebe a partir de {formatBRLShort(Math.floor(proGets({ lance: item.minPrice, date: item.date, asked: item.createdAt, ownClient: Boolean(item.direct), premium: item.serviceId === PREMIUM_SERVICE_ID })))}</span> : null}
        </span>
      </span>
      <ChevronRight className="size-6 shrink-0 text-stone" aria-hidden="true" />
    </Link>
  );
}

function Pedidos() {
  useTitle("Pedidos · Lustrei");
  const { data, feed, plan } = useStore();
  const profile = data.profile!;
  const declined = useDeclined();
  const waiting = feed.filter((item) => awaitingAnswer(item, declined)).sort((a, b) => Number(b.inMyArea) - Number(a.inMyArea) || a.date.localeCompare(b.date));
  const mine = feed.filter((item) => item.mine);
  const refused = feed.filter((item) => item.status === "aberto" && !item.mine && declined.has(item.id));

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Pedidos</h1>
        <p className="mt-1 text-[18px] text-stone">
          Aqui chegam os pedidos de faxina das clientes. Toque em um, diga o seu preço e a cliente escolhe quem vai.
        </p>
      </div>

      {!profile.city ? (
        <Link to="/diarista/perfil" className="rounded-3xl bg-warning-bg p-5 text-[17px] font-bold text-warning">
          Diga em que cidade você trabalha para ver os pedidos. Toque aqui.
        </Link>
      ) : null}
      {!plan.active ? (
        <Link to="/diarista/plano" className="rounded-3xl bg-sol-tint p-5 text-[17px] font-bold text-warning">
          {inStoreApp ? "Você vê os pedidos, mas não consegue responder agora. A sua agenda continua grátis." : "Você vê os pedidos. Para responder, precisa do plano: toque aqui. A sua agenda continua grátis."}
        </Link>
      ) : null}

      <ExpressCalls />

      <section className="flex flex-col gap-3" aria-labelledby="abertos">
        <h2 id="abertos" className="px-1 text-[18px] font-extrabold text-stone">
          Esperando sua resposta
        </h2>
        {waiting.length === 0 ? (
          <div className="card-lar flex flex-col items-center gap-2 p-6 text-center">
            <ClipboardList className="size-10 text-primary" aria-hidden="true" />
            <p className="text-[18px] font-bold">{data.profile?.launch && data.profile.launch.pilot.length === 0 ? `Os pedidos começam quando o Lustrei abrir em ${data.profile.launch.city}.` : "Nenhum pedido novo agora."}</p>
            <p className="text-[16px] text-stone">
              {data.profile?.launch && data.profile.launch.pilot.length > 0
                ? `Já estamos recebendo pedidos em ${isWholeCity(data.profile.launch.pilot) ? `todos os bairros de ${data.profile.launch.city}. Você vê todos, mesmo fora dos seus bairros` : data.profile.launch.pilot.join(", ")}. Avisamos você quando chegar um. Deixe seus dias livres e seus preços em dia.`
                : data.profile?.launch
                ? "Estamos reunindo as diaristas. Avisamos no seu celular no dia da abertura. Enquanto isso, deixe seus serviços e preços prontos."
                : "Avisamos aqui quando aparecer. Deixe seus dias livres e seus serviços em dia."}
            </p>
            <Link to="/diarista/servicos" className="mt-1 font-extrabold text-primary underline">
              Ver meus serviços e preços
            </Link>
          </div>
        ) : (
          waiting.map((item) => <FeedCard key={item.id} item={item} />)
        )}
      </section>

      {mine.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="minhas-respostas">
          <h2 id="minhas-respostas" className="px-1 text-[18px] font-extrabold text-stone">
            Já respondi
          </h2>
          {mine.map((item) => (
            <FeedCard key={item.id} item={item} />
          ))}
        </section>
      ) : null}

      {refused.length > 0 ? (
        <details className="rounded-2xl">
          <summary className="cursor-pointer px-1 text-[17px] font-extrabold text-stone">Recusei ({refused.length})</summary>
          <div className="mt-3 flex flex-col gap-3 opacity-75">
            {refused.map((item) => (
              <FeedCard key={item.id} item={item} />
            ))}
          </div>
        </details>
      ) : null}

      <p className="rounded-2xl bg-foam px-1 text-[15px] text-stone">
        Regra do Lustrei: no máximo {MAX_PER_CLIENT_WEEK} faxinas por semana na casa da mesma cliente. Para clientes diferentes, quantas você conseguir.
      </p>
    </div>
  );
}
