// Reputação da cliente (só diaristas veem) e a avaliação que a diarista faz depois da faxina.
import { Star, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, inputClass, Stars } from "@/components/lar/ui";
import { getMyClientReview, reviewClient } from "@/lib/clientAccount";
import { CLIENT_REVIEW_TAGS, type ClientRep, type ClientReviewItem } from "@/lib/model";
import { cn } from "@/lib/utils";

function monthsSince(since: string | null): string | null {
  if (!since) return null;
  const months = Math.floor((Date.now() - new Date(since).getTime()) / (30 * 24 * 3600 * 1000));
  if (months < 1) return null;
  return months === 1 ? "pede pelo Lustrei há 1 mês" : `pede pelo Lustrei há ${months} meses`;
}

/** Cartão com o que outras diaristas acharam da cliente, para decidir e dar o preço. */
export function ClientRepCard({ name, rep }: { name: string; rep: ClientRep | null }) {
  const fresh = !rep || (rep.reviewCount === 0 && rep.jobsDone === 0);
  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="cliente-rep">
      <h2 id="cliente-rep" className="flex items-center gap-2 text-[19px] font-extrabold">
        <UserRound className="size-5 text-primary" aria-hidden="true" /> Sobre {name}
      </h2>
      {fresh ? (
        <p className="text-[16px] font-bold text-stone">Primeira faxina pelo Lustrei. Ainda não tem avaliação de diaristas.</p>
      ) : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2 text-[17px] font-extrabold">
            {rep.rating !== null ? (
              <span className="flex items-center gap-1 text-[26px]">
                <Star className="size-6 fill-sol text-sol" aria-hidden="true" /> {rep.rating.toFixed(1)}
              </span>
            ) : null}
            <span className="text-stone">
              {rep.reviewCount > 0 ? `${rep.reviewCount} ${rep.reviewCount === 1 ? "avaliação" : "avaliações"} de diaristas` : "Sem avaliação ainda"}
            </span>
          </p>
          <p className="text-[15px] font-bold text-stone">
            {rep.jobsDone} {rep.jobsDone === 1 ? "faxina feita" : "faxinas feitas"}
            {monthsSince(rep.since) ? ` · ${monthsSince(rep.since)}` : ""}
          </p>
          {rep.quotes.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {rep.quotes.map((quote, index) => (
                <QuoteRow key={index} item={quote} />
              ))}
            </ul>
          ) : null}
        </>
      )}
      <p className="text-[13px] font-bold text-stone">Só diaristas veem essas avaliações.</p>
    </section>
  );
}

function QuoteRow({ item }: { item: ClientReviewItem }) {
  return (
    <li className="rounded-2xl bg-foam p-3 text-[15px]">
      <span className="font-extrabold text-warning">{"★".repeat(item.rating)}</span>
      {item.tags.length > 0 ? <span className="ml-2 font-bold text-stone">{item.tags.join(" · ")}</span> : null}
      {item.quote ? <p className="mt-1 font-bold">“{item.quote}”</p> : null}
    </li>
  );
}

/** Depois da faxina, a diarista diz como foi com a cliente. */
export function RateClient({ requestId, clientName }: { requestId: string; clientName: string }) {
  const [saved, setSaved] = useState<ClientReviewItem | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [quote, setQuote] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void getMyClientReview(requestId).then((found) => {
      setSaved(found);
      if (found) {
        setRating(found.rating);
        setTags(found.tags);
        setQuote(found.quote);
      }
    });
  }, [requestId]);

  if (saved === undefined) return null;

  const send = async () => {
    if (rating < 1) return toast.error("Escolha de 1 a 5 estrelas.");
    setSending(true);
    const problem = await reviewClient(requestId, rating, tags, quote.trim());
    setSending(false);
    if (problem) return toast.error(problem);
    toast.success("Avaliação salva. Obrigado!");
    setSaved({ rating, tags, quote: quote.trim(), createdAt: new Date().toISOString() });
    setEditing(false);
  };

  if (saved && !editing) {
    return (
      <section className="card-lar flex items-center gap-3 p-4">
        <span className="flex-1 text-[16px] font-bold">
          Você deu <span className="text-warning">{"★".repeat(saved.rating)}</span> para {clientName}.
        </span>
        <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 font-extrabold text-primary underline">
          Mudar
        </button>
      </section>
    );
  }

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="avaliar-cliente">
      <h2 id="avaliar-cliente" className="text-[19px] font-extrabold">
        Como foi com {clientName}?
      </h2>
      <p className="text-[15px] font-bold text-stone">Sua nota ajuda outras diaristas. A cliente vê a nota, mas não sabe quem deu.</p>
      <Stars value={rating} onChange={setRating} />
      <div className="flex flex-wrap gap-2">
        {CLIENT_REVIEW_TAGS.map((tag) => {
          const on = tags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              onClick={() => setTags((list) => (on ? list.filter((item) => item !== tag) : [...list, tag]))}
              className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", on ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card text-stone")}
            >
              {tag}
            </button>
          );
        })}
      </div>
      <textarea
        className={cn(inputClass, "min-h-20 text-[16px]")}
        value={quote}
        maxLength={300}
        onChange={(event) => setQuote(event.target.value)}
        placeholder="Quer contar algo? (opcional)"
        aria-label="Comentário sobre a cliente"
      />
      <Button sending={sending} onClick={() => void send()}>
        Salvar avaliação
      </Button>
    </section>
  );
}
