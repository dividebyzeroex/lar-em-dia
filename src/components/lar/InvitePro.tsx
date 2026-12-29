// Cliente convida a diarista de confiança dela para o Lustrei (link pelo WhatsApp).
import { Check, HeartHandshake, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { ensureMyInvite, inviteInfo, inviteLink, myInviteCode } from "@/lib/clientInvite";
import { useFounderCampaign } from "@/lib/launch";
import { openExternal } from "@/lib/model";
import { liveEnabled } from "@/lib/supabase";

export function InviteProCard({ name, neighborhood, city, prelaunch = false }: { name: string; neighborhood: string; city: string; prelaunch?: boolean }) {
  const campaign = useFounderCampaign();
  const [joined, setJoined] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const code = myInviteCode();
    if (code) void inviteInfo(code).then((info) => setJoined(info?.joined ?? []));
  }, []);

  if (!liveEnabled) return null;
  const first = name.trim().split(/\s+/)[0] ?? "";

  const send = async () => {
    setBusy(true);
    const code = await ensureMyInvite(name.trim(), neighborhood.trim(), city.trim());
    setBusy(false);
    if (!code) return void toast.error("Não conseguimos criar o convite agora. Tente de novo.");
    const founder = campaign ? ` Agora, no lançamento em ${campaign.city}, quem entra é Diarista Fundadora: os dias grátis só começam quando ela responder ao primeiro pedido.` : "";
    const message =
      `Oi! Aqui é ${first || "sua cliente"}. Estou usando o Lustrei para pedir faxina e lembrei de você. ` +
      `Lá a diarista recebe pedidos de clientes da região, escolhe o próprio preço e não paga comissão sobre as faxinas.${founder} ` +
      `Cadastre-se pelo meu link: ${inviteLink(code)}`;
    openExternal(`https://wa.me/?text=${encodeURIComponent(message)}`);
  };

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-primary/30 p-5 text-left" aria-labelledby="convide-diarista">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-pale text-primary">
          <HeartHandshake className="size-7" aria-hidden="true" />
        </span>
        <h2 id="convide-diarista" className="font-display text-[22px] font-extrabold leading-tight">
          Tem uma diarista de confiança?
        </h2>
      </div>
      <p className="text-[17px] leading-6">
        {prelaunch
          ? "Convide ela para o Lustrei. Quanto mais diaristas da sua região entrarem, mais opções você tem para escolher."
          : "Convide ela para o Lustrei. Ela recebe pedidos de clientes da região e escolhe o próprio preço, sem comissão."}
      </p>
      {joined.length > 0 ? (
        <p className="flex items-center gap-2 rounded-2xl bg-success-bg p-3 text-[16px] font-extrabold text-success-deep">
          <Check className="size-5 shrink-0" aria-hidden="true" />
          {joined.join(", ")} {joined.length === 1 ? "entrou" : "entraram"} pelo seu convite. Obrigado!
        </p>
      ) : null}
      <Button client variant="success" sending={busy} icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => void send()}>
        {joined.length > 0 ? "Convidar outra diarista" : "Mandar convite no WhatsApp"}
      </Button>
    </section>
  );
}

/** Faixa na página da diarista que chegou pelo convite de uma cliente. */
export function InvitedByClient({ code }: { code: string | null }) {
  const [who, setWho] = useState<{ client: string; neighborhood: string } | null>(null);
  useEffect(() => {
    if (code) void inviteInfo(code).then((info) => (info?.client ? setWho(info) : null));
  }, [code]);
  if (!who) return null;
  return (
    <p className="flex items-start gap-3 rounded-[22px] bg-white/15 p-4 text-[18px] font-extrabold leading-7 text-white">
      <HeartHandshake className="mt-1 size-6 shrink-0 text-sol" aria-hidden="true" />
      <span>
        {who.client}
        {who.neighborhood ? `, cliente de ${who.neighborhood},` : ""} indicou você para o Lustrei.
      </span>
    </p>
  );
}
