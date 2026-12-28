// Pedaços da amiga da faxina usados em várias telas: escolher a amiga e o aviso de faxina oferecida.
import { Link } from "@tanstack/react-router";
import { HeartHandshake, Star, UserPlus } from "lucide-react";
import { useState } from "react";
import { Avatar, Button, inputClass, Sheet } from "@/components/lar/ui";
import { toneFor } from "@/components/lar/clients";
import type { Friend } from "@/lib/friends";
import { initialOf } from "@/lib/model";
import { cn } from "@/lib/utils";

export function FriendRow({ friend, selected, onSelect }: { friend: Friend; selected?: boolean; onSelect?: () => void }) {
  const body = (
    <>
      <Avatar initial={initialOf(friend.name)} name={friend.name} photo={friend.photo} size="sm" tone={toneFor(friend.name)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[18px] font-extrabold">{friend.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-stone">
          {friend.rating !== null ? (
            <span className="flex items-center gap-1">
              <Star className="size-4 fill-sol text-sol" aria-hidden="true" /> {friend.rating.toFixed(1)}
            </span>
          ) : null}
          <span>{friend.neighborhoods.slice(0, 2).join(", ") || friend.city}</span>
        </span>
      </span>
    </>
  );
  if (!onSelect) return <div className="flex items-center gap-3">{body}</div>;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn("flex min-h-16 items-center gap-3 rounded-2xl border-2 p-3 text-left", selected ? "border-primary bg-brand-pale" : "border-mist bg-card")}
    >
      {body}
    </button>
  );
}

/** Janela para escolher a amiga (e escrever um recado, quando faz sentido). */
export function PickFriendSheet({
  open,
  title,
  intro,
  friends,
  withNote = false,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  intro: string;
  friends: Friend[];
  withNote?: boolean;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (friend: Friend, note: string) => Promise<boolean>;
}) {
  const accepted = friends.filter((friend) => friend.status === "aceita" && friend.active);
  const [chosen, setChosen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const friend = accepted.find((item) => item.id === chosen) ?? null;

  const confirm = async () => {
    if (!friend) return;
    setSending(true);
    const done = await onConfirm(friend, note);
    setSending(false);
    if (done) {
      setChosen(null);
      setNote("");
    }
  };

  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-[16px] font-bold text-stone">{intro}</p>
        {accepted.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-foam p-4">
            <p className="text-[16px] font-bold">Você ainda não tem amigas da faxina.</p>
            <Link to="/diarista/amigas" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 font-extrabold text-primary-foreground">
              <UserPlus className="size-5" aria-hidden="true" /> Adicionar amiga
            </Link>
          </div>
        ) : (
          accepted.map((item) => <FriendRow key={item.id} friend={item} selected={item.id === chosen} onSelect={() => setChosen(item.id)} />)
        )}
        {withNote && accepted.length > 0 ? (
          <textarea
            className={cn(inputClass, "min-h-20 text-[16px]")}
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Recado para ela (opcional). Ex.: fiquei doente, consegue ir?"
            aria-label="Recado para a amiga"
          />
        ) : null}
        {accepted.length > 0 ? (
          <Button disabled={!friend} sending={sending} icon={<HeartHandshake className="size-5" aria-hidden="true" />} onClick={() => void confirm()}>
            {friend ? `${confirmLabel} ${friend.name.split(" ")[0]}` : "Escolha uma amiga"}
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}
