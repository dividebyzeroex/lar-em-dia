// Destaque da página inicial: a garantia "a gente acha outra" ou, com a promoção ligada, o convite entre clientes.
import { Link } from "@tanstack/react-router";
import { Loader2, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getClientMemory, type ClientMemory } from "@/lib/market";
import { firstName, formatBRLShort, openExternal } from "@/lib/model";
import { friendCode, friendInviteText } from "@/lib/promo";
import { useAppSettings } from "@/lib/settings";

/** Escudo com o avental da próxima diarista: saiu uma, entra outra. */
function ShieldArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 270" aria-hidden="true">
      <path d="M120 6 226 42v92c0 66-44 108-106 130C58 242 14 200 14 134V42z" fill="var(--turquesa-clara)" />
      <path d="M120 6v258C58 242 14 200 14 134V42z" fill="#fff" opacity=".14" />
      <g transform="translate(120 34)">
        <path d="M-24 58C-20 32-10 18 0 16 10 18 20 32 24 58" fill="none" stroke="var(--noite)" strokeWidth="7" strokeLinecap="round" />
        <path d="M-25 50h50a6 6 0 0 1 6 5c2 22 11 34 28 41a7 7 0 0 1 4 6l3 72a9 9 0 0 1-9 9H-57a9 9 0 0 1-9-9l3-72a7 7 0 0 1 4-6c17-7 26-19 28-41a6 6 0 0 1 6-5z" fill="var(--sol)" />
        <path d="m-26 122 19 19 35-38" fill="none" stroke="var(--noite)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function BackupPanel() {
  return (
    <section className="relative overflow-hidden rounded-[18px] bg-brand-deep text-primary-foreground" aria-labelledby="garantia-title">
      <ShieldArt className="absolute -right-[30px] top-1/2 w-[138px] -translate-y-1/2 min-[380px]:-right-[38px] min-[380px]:w-[180px] sm:right-10 sm:w-[176px]" />
      <div className="relative w-[61%] py-7 pl-5 min-[380px]:w-[58%] sm:w-[66%] sm:py-12 sm:pl-9">
        <h2 id="garantia-title" className="font-display text-[clamp(24px,7.2vw,40px)] font-extrabold leading-[1.06] tracking-[-0.02em]">Se a diarista não for, a gente acha outra</h2>
        <p className="mt-3 text-[17px] font-semibold leading-snug text-brand-soft">Se ninguém puder no mesmo dia, você escolhe outro. Só paga depois da faxina.</p>
      </div>
    </section>
  );
}

function FriendPanel({ amount, memory }: { amount: number; memory: ClientMemory }) {
  const [busy, setBusy] = useState(false);
  const value = formatBRLShort(amount);

  // O link existe para quem já teve uma faxina feita: procura nos pedidos deste celular.
  const invite = async () => {
    setBusy(true);
    let code: string | null = null;
    for (const saved of memory.requests.slice(0, 5)) {
      code = await friendCode(saved.id, saved.token).catch(() => null);
      if (code) break;
    }
    setBusy(false);
    if (!code) return void toast("Seu link fica pronto quando a sua primeira faxina terminar.");
    openExternal(`https://wa.me/?text=${encodeURIComponent(friendInviteText(firstName(memory.name), value, code))}`);
  };

  return (
    <section className="ticket flex flex-col bg-night text-primary-foreground sm:flex-row" aria-labelledby="convite-title">
      <div className="flex-1 px-5 pb-6 pt-6 sm:px-9 sm:py-9">
        <h2 id="convite-title" className="font-display font-extrabold tracking-[-0.03em]">
          <span className="block text-[30px] leading-none">Ganhe</span>
          <span className="block whitespace-nowrap text-[clamp(88px,27vw,128px)] leading-[0.95] tracking-[-0.05em] text-sol">{value}</span>
        </h2>
        <p className="mt-2 text-[21px] font-extrabold leading-tight">Indique uma amiga e as duas ganham</p>
      </div>
      <div className="ticket-stub flex flex-col justify-center px-5 pb-5 pt-6 sm:w-[312px] sm:px-7 sm:py-8">
        <button type="button" disabled={busy} onClick={() => void invite()} className="flex min-h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-sol px-2 text-[17px] min-[380px]:text-[19px] sm:text-[18px] font-extrabold text-night transition active:scale-[0.99] disabled:opacity-70">
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <MessageCircle className="size-5" aria-hidden="true" />} Convidar no WhatsApp
        </button>
        <p className="mt-3 text-[15px] font-semibold leading-snug text-brand-soft">
          O dela vale na primeira faxina. O seu só é liberado depois que essa faxina for feita e paga, e vale na sua próxima. Até acabar o limite do mês.{" "}
          <Link to="/termos" hash="promo-clientes" className="font-extrabold text-primary-foreground underline underline-offset-4">
            Ver as regras
          </Link>
        </p>
      </div>
    </section>
  );
}

/** Um destaque por vez: quem já pediu vê o convite, se a promoção estiver ligada. Os outros veem a garantia. */
export function HomeHighlight({ className }: { className?: string }) {
  const { promoClients, promoClientAmount } = useAppSettings();
  const [memory, setMemory] = useState<ClientMemory | null>(null);
  useEffect(() => {
    const saved = getClientMemory();
    if (saved?.requests.length) setMemory(saved);
  }, []);
  return <div className={className}>{promoClients && memory ? <FriendPanel amount={promoClientAmount} memory={memory} /> : <BackupPanel />}</div>;
}
