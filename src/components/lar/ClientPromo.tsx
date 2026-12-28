// Promoções na tela: convite entre clientes e repasse entre diaristas.
import { Link } from "@tanstack/react-router";
import { Gift, HeartHandshake, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { tokenFor } from "@/lib/market";
import { firstName, formatBRLShort, openExternal } from "@/lib/model";
import { friendCode, friendLink, myRepasse, pendingFriendInvite, requestPromo, type FriendInvite, type Repasse, type RequestPromo } from "@/lib/promo";
import { liveEnabled } from "@/lib/supabase";

/** Crédito e desconto deste pedido. `undefined` enquanto carrega; `null` quando não há. */
export function useRequestPromo(requestId: string, refreshKey: string): RequestPromo | null | undefined {
  const [promo, setPromo] = useState<RequestPromo | null | undefined>(liveEnabled ? undefined : null);
  useEffect(() => {
    if (!liveEnabled) return;
    const token = tokenFor(requestId);
    if (!token) return void setPromo(null);
    let alive = true;
    void requestPromo(requestId, token)
      .catch(() => null)
      .then((value) => alive && setPromo(value));
    return () => {
      alive = false;
    };
  }, [requestId, refreshKey]);
  return promo;
}

/** Faixa em /pedir para quem chegou pelo convite de uma amiga. */
export function FriendInviteNote() {
  const [invite, setInvite] = useState<FriendInvite | null>(null);
  useEffect(() => {
    let alive = true;
    void pendingFriendInvite()
      .catch(() => null)
      .then((value) => alive && setInvite(value));
    return () => {
      alive = false;
    };
  }, []);
  if (!invite) return null;
  return (
    <p className="mx-5 mt-4 flex items-center gap-2 rounded-2xl bg-sol-tint px-4 py-3 text-[16px] font-extrabold text-warning">
      <Gift className="size-5 shrink-0" aria-hidden="true" />
      <span>
        {invite.name || "Sua amiga"} te deu {formatBRLShort(invite.amount)} de desconto na primeira faxina.
      </span>
    </p>
  );
}

/** Depois da faxina: "indique uma amiga". */
export function InviteFriendCard({ requestId, name, promo }: { requestId: string; name: string; promo: RequestPromo | null | undefined }) {
  const [busy, setBusy] = useState(false);
  if (!promo?.on) return null;
  const value = formatBRLShort(promo.amount);

  const send = async () => {
    const token = tokenFor(requestId);
    if (!token) return;
    setBusy(true);
    const code = await friendCode(requestId, token);
    setBusy(false);
    if (!code) return void toast.error("Não conseguimos criar o convite agora. Tente de novo.");
    openExternal(
      `https://wa.me/?text=${encodeURIComponent(`Oi! Aqui é ${firstName(name)}. Pedi faxina pelo Lustrei e gostei. Pelo meu link você ganha ${value} de desconto na primeira: ${friendLink(code)}`)}`,
    );
  };

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-sol p-5 text-left" aria-labelledby="indique-amiga">
      <h2 id="indique-amiga" className="flex items-center gap-2 font-display text-[22px] font-extrabold leading-tight">
        <Gift className="size-7 shrink-0 text-primary" aria-hidden="true" /> Indique uma amiga e ganhe {value}
      </h2>
      <p className="text-[17px] leading-6">
        Ela ganha {value} na primeira faxina. Quando a faxina dela for feita, você ganha {value} na sua próxima. A diarista recebe o valor inteiro.
      </p>
      {promo.invited > 0 ? (
        <p className="rounded-2xl bg-success-bg p-3 text-[16px] font-extrabold text-success-deep">
          {promo.invited} {promo.invited === 1 ? "amiga pediu" : "amigas pediram"} pelo seu convite.
          {promo.ready > 0 ? ` Você tem ${formatBRLShort(promo.ready * promo.amount)} para usar, ${value} por faxina.` : ""}
        </p>
      ) : null}
      <Button client variant="success" sending={busy} icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => void send()}>
        Convidar no WhatsApp
      </Button>
      <Link to="/termos" hash="promo-clientes" className="text-[15px] font-extrabold text-primary underline">
        Regras: vale até acabar o limite do mês
      </Link>
    </section>
  );
}

/** Em Amigas da faxina: clientes passadas e o mês grátis. */
export function RepasseCard() {
  const [info, setInfo] = useState<Repasse | null>(null);
  useEffect(() => {
    let alive = true;
    void myRepasse()
      .catch(() => null)
      .then((value) => alive && setInfo(value));
    return () => {
      alive = false;
    };
  }, []);
  if (!info || (!info.on && info.waiting === 0)) return null;
  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-sol p-5" aria-labelledby="repasse-title">
      <h2 id="repasse-title" className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <HeartHandshake className="size-7 shrink-0 text-primary" aria-hidden="true" /> Agenda cheia? Repasse e ganhe
      </h2>
      {info.on ? (
        <>
          <p className="text-[17px]">
            Passe clientes suas para uma amiga. A cada <strong>{info.need} clientes novas</strong> no Lustrei com a faxina feita, você ganha <strong>1 mês grátis</strong>.
          </p>
          <div role="img" aria-label={`${info.count} de ${info.need} clientes`} className="flex gap-2">
            {Array.from({ length: info.need }, (_, index) => (
              <span key={index} className={`h-3 flex-1 rounded-full ${index < info.count ? "bg-primary" : "bg-mist"}`} />
            ))}
          </div>
          <p className="text-[16px] font-extrabold">
            {info.count} de {info.need} clientes
          </p>
          <ol className="list-decimal pl-5 text-[16px] font-semibold text-stone">
            <li>Combine com a cliente que outra diarista vai no seu lugar.</li>
            <li>Anote a faxina dela na sua agenda, com o celular.</li>
            <li>Abra a faxina e toque em passar para uma amiga.</li>
          </ol>
        </>
      ) : null}
      {info.waiting > 0 ? (
        <p className="rounded-2xl bg-success-bg p-3 text-[16px] font-extrabold text-success-deep">
          {info.waiting === 1 ? "Você ganhou 1 mês grátis" : `Você ganhou ${info.waiting} meses grátis`}. A equipe está conferindo e avisa por e-mail.
        </p>
      ) : null}
      <Link to="/termos" hash="promo-repasse" className="text-[15px] font-extrabold text-primary underline">
        Regras do repasse
      </Link>
    </section>
  );
}
