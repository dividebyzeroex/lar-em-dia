import { BackButton } from "@/components/lar/SubPage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Check, Copy, HeartHandshake, MapPin, Send, Trash2, UserPlus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FlagButton } from "@/components/lar/FlagPerson";
import { RepasseCard } from "@/components/lar/ClientPromo";
import { FriendRow } from "@/components/lar/Friends";
import { HouseSummary } from "@/components/lar/HouseDetails";
import { Button, inputClass } from "@/components/lar/ui";
import { addFriend, answerFriend, answerOffer, cancelOffer, removeFriend, type JobOffer } from "@/lib/friends";
import { formatBRLShort, getPublicLink, hour, openExternal, relativeDay } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useFriends } from "@/lib/useFriends";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/amigas")({ component: Amigas });

function Amigas() {
  useTitle("Amigas da faxina · Lustrei");
  const { data, refresh, mode } = useStore();
  const live = mode !== "demo";
  const { friends, offers, loading, reload } = useFriends();
  const [link, setLink] = useState("");
  const [adding, setAdding] = useState(false);
  const myLink = getPublicLink(data.profile!.slug);

  const received = offers.filter((offer) => offer.direction === "recebido");
  const sent = offers.filter((offer) => offer.direction === "enviado");
  const invites = friends.filter((friend) => friend.status === "pendente" && friend.direction === "recebido");
  const waiting = friends.filter((friend) => friend.status === "pendente" && friend.direction === "enviado");
  const accepted = friends.filter((friend) => friend.status === "aceita");

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setAdding(true);
    const result = await addFriend(link);
    setAdding(false);
    if (!result.ok) return toast.error(result.error);
    setLink("");
    toast.success(result.status === "aceita" ? "Agora vocês são amigas!" : result.status === "ja_amigas" ? "Vocês já são amigas." : "Convite enviado. Quando ela aceitar, aparece aqui.");
    void reload();
  };

  const invite = () => {
    const text = `Oi! Quer ser minha amiga da faxina no Lustrei? Assim a gente se indica quando não puder ir. Meu link: ${myLink}`;
    if (navigator.share) void navigator.share({ text }).catch(() => undefined);
    else openExternal(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(myLink).catch(() => undefined);
    toast.success("Link copiado.");
  };

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <BackButton />
      <div>
        <p className="text-[17px] font-bold text-stone">Uma ajuda a outra</p>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Amigas da faxina</h1>
        <p className="mt-2 text-[16px] font-bold text-stone">
          São colegas que também usam o Lustrei. Não pode pegar uma faxina? Indique para uma amiga. A faxina já está marcada? Passe para ela, e a cliente é avisada.
        </p>
      </div>

      {received.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="ofertas-title">
          <h2 id="ofertas-title" className="flex items-center gap-2 text-[20px] font-extrabold">
            <HeartHandshake className="size-6 text-primary" aria-hidden="true" /> Faxinas que passaram para você
          </h2>
          {received.map((offer) => (
            <OfferCard key={offer.id} offer={offer} onDone={async () => { await reload(); await refresh(); }} />
          ))}
        </section>
      ) : null}

      {live ? <RepasseCard /> : null}

      {invites.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="convites-title">
          <h2 id="convites-title" className="text-[20px] font-extrabold">Querem ser suas amigas</h2>
          {invites.map((friend) => (
            <div key={friend.id} className="card-lar flex flex-col gap-3 p-4">
              <FriendRow friend={friend} />
              <div className="grid grid-cols-2 gap-2">
                <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={async () => {
                  const result = await answerFriend(friend.id, true);
                  if (!result.ok) return toast.error(result.error);
                  toast.success(`Agora você e ${friend.name.split(" ")[0]} são amigas.`);
                  void reload();
                }}>
                  Aceitar
                </Button>
                <Button variant="secondary" icon={<X className="size-5" aria-hidden="true" />} onClick={async () => {
                  const result = await answerFriend(friend.id, false);
                  if (!result.ok) return toast.error(result.error);
                  void reload();
                }}>
                  Agora não
                </Button>
              </div>
              <FlagButton target={{ from: "diarista", kind: "amiga", ref: friend.proId }} name={friend.name.split(" ")[0]!} onBlocked={() => void reload()} className="-my-1" />
            </div>
          ))}
        </section>
      ) : null}

      <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="add-title">
        <h2 id="add-title" className="flex items-center gap-2 text-[19px] font-extrabold">
          <UserPlus className="size-5 text-primary" aria-hidden="true" /> Adicionar amiga
        </h2>
        <form onSubmit={(event) => void add(event)} className="flex flex-col gap-2">
          <label htmlFor="link-amiga" className="text-[15px] font-bold text-stone">
            Cole o link da página dela no Lustrei
          </label>
          <input id="link-amiga" className={inputClass} value={link} onChange={(event) => setLink(event.target.value)} placeholder="lustrei.com.br/joana" autoCapitalize="none" autoCorrect="off" />
          <Button type="submit" sending={adding} disabled={!link.trim()}>
            Enviar convite
          </Button>
        </form>
        <div className="border-t-2 border-mist pt-3">
          <p className="text-[15px] font-bold text-stone">Ou mande o seu link para ela adicionar você:</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<Send className="size-5" aria-hidden="true" />} onClick={invite}>
              Convidar
            </Button>
            <Button variant="secondary" icon={<Copy className="size-5" aria-hidden="true" />} onClick={() => void copy()}>
              Copiar link
            </Button>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="amigas-title">
        <h2 id="amigas-title" className="px-1 text-[18px] font-extrabold text-stone">
          Minhas amigas {accepted.length > 0 ? `(${accepted.length})` : ""}
        </h2>
        {loading ? null : accepted.length === 0 ? (
          <p className="card-lar p-4 text-[16px] font-bold text-stone">Ainda nenhuma. Convide uma colega de confiança.</p>
        ) : (
          accepted.map((friend) => (
            <div key={friend.id} className="card-lar flex flex-wrap items-center gap-2 p-3">
              <Link to="/$slug" params={{ slug: friend.slug }} className="min-w-0 flex-1">
                <FriendRow friend={friend} />
              </Link>
              <button
                type="button"
                className="flex min-h-12 min-w-12 items-center justify-center rounded-full text-stone"
                aria-label={`Desfazer amizade com ${friend.name}`}
                onClick={async () => {
                  if (!window.confirm(`Desfazer a amizade com ${friend.name}?`)) return;
                  const result = await removeFriend(friend.id);
                  if (!result.ok) return toast.error(result.error);
                  void reload();
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </button>
              <div className="w-full">
                <FlagButton target={{ from: "diarista", kind: "amiga", ref: friend.proId }} name={friend.name.split(" ")[0]!} onBlocked={() => void reload()} className="-my-1" />
              </div>
            </div>
          ))
        )}
        {waiting.map((friend) => (
          <div key={friend.id} className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-mist p-3">
            <div className="min-w-0 flex-1 opacity-70">
              <FriendRow friend={friend} />
            </div>
            <span className="text-[14px] font-extrabold text-stone">Esperando aceitar</span>
          </div>
        ))}
      </section>

      {sent.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="enviadas-title">
          <h2 id="enviadas-title" className="px-1 text-[18px] font-extrabold text-stone">Faxinas que você ofereceu</h2>
          {sent.map((offer) => (
            <div key={offer.id} className="card-lar flex items-center gap-3 p-4">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-extrabold">
                  {relativeDay(offer.date)}, {hour(offer.start)} · {offer.clientName}
                </span>
                <span className="block text-[15px] font-bold text-stone">Esperando {offer.otherName} responder</span>
              </span>
              <button type="button" className="min-h-11 px-2 font-extrabold text-error underline" onClick={async () => {
                const result = await cancelOffer(offer.id);
                if (!result.ok) return toast.error(result.error);
                toast.success("Oferta cancelada. A faxina continua com você.");
                void reload();
              }}>
                Cancelar
              </button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function OfferCard({ offer, onDone }: { offer: JobOffer; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState<"sim" | "nao" | null>(null);
  const answer = async (accept: boolean) => {
    setBusy(accept ? "sim" : "nao");
    const result = await answerOffer(offer, accept);
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    toast.success(accept ? "Faxina na sua agenda. A cliente vai ver que agora é você." : `Tudo bem. Avisamos ${offer.otherName}.`);
    await onDone();
  };
  return (
    <article className="card-lar flex flex-col gap-3 border-2 border-primary p-5">
      <p className="text-[16px] font-bold text-stone">{offer.otherName} passou esta faxina para você</p>
      <h3 className="text-[22px] font-extrabold leading-tight">
        {relativeDay(offer.date)}, {hour(offer.start)} às {hour(offer.end)}
      </h3>
      <p className="flex items-center gap-2 text-[16px] font-bold">
        <CalendarDays className="size-5 text-primary" aria-hidden="true" /> {offer.service} · casa de {offer.clientName}
      </p>
      {offer.neighborhood ? (
        <p className="flex items-center gap-2 text-[16px] font-bold">
          <MapPin className="size-5 text-primary" aria-hidden="true" /> {offer.neighborhood}
        </p>
      ) : null}
      <HouseSummary house={offer.house} size={offer.size} rooms={offer.rooms} compact />
      <p className="font-display text-[28px] font-extrabold">{formatBRLShort(offer.value)}</p>
      {offer.note ? <p className="rounded-2xl bg-foam p-3 text-[16px] font-bold">“{offer.note}”</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="success" sending={busy === "sim"} disabled={busy !== null} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void answer(true)}>
          Eu vou
        </Button>
        <Button variant="secondary" sending={busy === "nao"} disabled={busy !== null} onClick={() => void answer(false)}>
          Não posso
        </Button>
      </div>
      <p className="text-[13px] font-bold text-stone">O endereço e o telefone da cliente aparecem na sua agenda quando você aceitar.</p>
    </article>
  );
}
