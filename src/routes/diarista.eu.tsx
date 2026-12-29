import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { BadgeCheck, Bell, Building2, CalendarDays, CalendarPlus, ChevronRight, CreditCard, Diamond, FileText, Gift, HeartHandshake, LogOut, MessageCircle, Quote, ShieldCheck, Star, Tags, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { ProfilePhoto } from "@/components/lar/ProfilePhoto";
import { ProfileReadyCard } from "@/components/lar/ProfileReady";
import { ReceiveCard } from "@/components/lar/ReceiveCard";
import { Button } from "@/components/lar/ui";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "@/lib/config";
import { ratingSummary, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

/** Links antigos, de e-mails e do pagamento: cada assunto ganhou a própria tela. */
const OLD_HASH: Record<string, string> = {
  plano: "/diarista/plano",
  referencias: "/diarista/referencias",
  seguranca: "/diarista/seguranca",
};

export const Route = createFileRoute("/diarista/eu")({
  beforeLoad: ({ location }) => {
    const target = OLD_HASH[location.hash] ?? ("assinatura" in location.search ? "/diarista/plano" : undefined);
    if (target) throw redirect({ to: target, search: location.search as never, replace: true });
  },
  component: Eu,
});

const tones = {
  green: "bg-mint text-primary",
  sol: "bg-sol-tint text-brand-deep",
  manga: "bg-manga-tint text-manga-dark",
} as const;

const tileClass = "card-lar relative flex min-h-[116px] flex-col items-start justify-between gap-2 p-4 text-left text-[18px] font-extrabold leading-tight transition last:odd:col-span-2 active:scale-[0.97]";

function TileBody({ icon: Icon, label, note, tone, alert = false }: { icon: LucideIcon; label: string; note?: string | undefined; tone: keyof typeof tones; alert?: boolean }) {
  return (
    <>
      <span className={cn("flex size-12 items-center justify-center rounded-2xl", alert ? "bg-error-bg text-error" : tones[tone])}>
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <span>
        <span className="block">{label}</span>
        {note ? <span className={cn("block text-[15px] font-bold", alert ? "text-error" : "text-stone")}>{note}</span> : null}
      </span>
    </>
  );
}

type Screen = "servicos" | "perfil" | "amigas" | "nova" | "ganhos" | "comprovante" | "plano" | "pagina" | "referencias" | "predios" | "indicar" | "seguranca" | "conta";

function Tile({ to, hash, ...body }: { to: Screen; hash?: string } & Parameters<typeof TileBody>[0]) {
  return (
    <Link to={`/diarista/${to}` as const} {...(hash ? { hash } : {})} className={tileClass}>
      <TileBody {...body} />
    </Link>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 px-1 font-display text-[22px] font-bold">{title}</h2>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </section>
  );
}

function Eu() {
  useTitle("Eu · Lustrei");
  const { data, mode, plan, signOut } = useStore();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const leave = async () => {
    if (!window.confirm("Sair da sua conta neste celular? Para voltar, é só entrar de novo com seu login e PIN.")) return;
    setLeaving(true);
    await signOut();
    navigate({ to: "/entrar" });
  };
  const profile = data.profile!;
  const rating = ratingSummary(data.reviews);
  const demo = mode === "demo";
  const paused = !plan.active;
  const planAlert = plan.active && plan.status === "overdue";

  return (
    <div className="pb-8">
      <section className="flex items-center gap-4 bg-linear-to-br from-night to-brand-deep px-5 pb-6 pt-24 text-primary-foreground">
        <ProfilePhoto side="diarista" name={profile.name} light verified />
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-extrabold leading-tight">{profile.name}</h1>
          <p className="text-[17px] font-bold text-brand-soft">{rating.count > 0 ? `★ ${rating.average} · ${rating.count} ${rating.count === 1 ? "avaliação" : "avaliações"}` : "Ainda sem avaliações"}</p>
        </div>
      </section>
      <div className="flex flex-col gap-6 px-5 pt-5">
        {!demo ? <ProfileReadyCard /> : null}
        {!demo ? <ReceiveCard /> : null}
        <Link to="/diarista/perfil" className="card-lar flex min-h-[84px] items-center gap-4 p-4 transition active:scale-[0.98]">
          <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", tones.green)}>
            <UserRound className="size-7" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[18px] font-extrabold leading-tight">Meus dados</span>
            <span className="block text-[15px] font-bold text-stone">Nome, celular, cidade e Pix</span>
          </span>
          <ChevronRight className="size-6 shrink-0 text-stone" aria-hidden="true" />
        </Link>
        <Group title="Meu trabalho">
          <Tile to="servicos" icon={Tags} label="Serviços e preços" tone="green" />
          <Tile to="perfil" icon={CalendarDays} label="Meus dias e bairros" tone="green" />
          <Tile to="nova" icon={CalendarPlus} label="Anotar uma faxina" tone="green" />
          <Tile to="amigas" icon={HeartHandshake} label="Amigas da faxina" tone="green" />
        </Group>
        <Group title="Meu dinheiro">
          <Tile to="ganhos" icon={Wallet} label="Meus ganhos" tone="sol" />
          <Tile to="perfil" hash="pix" icon={Diamond} label="Minha chave Pix" tone="sol" />
          <Tile to="comprovante" icon={FileText} label="Comprovante de trabalho" tone="sol" />
          <Tile to="plano" icon={CreditCard} label="Meu plano" note={planAlert ? (inStoreApp ? "Atrasado" : "Precisa pagar") : paused ? "Só a agenda, grátis" : undefined} alert={planAlert} tone="sol" />
        </Group>
        <Group title="Ter mais clientes">
          <Tile to="pagina" icon={Star} label="Minha página" tone="manga" />
          <Tile to="pagina" hash="identidade" icon={BadgeCheck} label="Selo de identidade" tone="manga" />
          <Tile to="referencias" icon={Quote} label="Pedir referência" tone="manga" />
          <Tile to="predios" icon={Building2} label="Prédios com vagas" tone="manga" />
          <Tile to="indicar" icon={Gift} label="Convidar colega" note="Ganhe prêmio" tone="manga" />
        </Group>
        <Group title="Ajuda e conta">
          <a href={SUPPORT_WHATSAPP ? whatsappLink(SUPPORT_WHATSAPP, "Oi! Preciso de ajuda com o Lustrei.") : `mailto:${SUPPORT_EMAIL}`} target="_blank" rel="noopener noreferrer" className={tileClass}>
            <TileBody icon={MessageCircle} label="Falar com o Lustrei" tone="green" />
          </a>
          <Tile to="seguranca" icon={ShieldCheck} label="Minha segurança" tone="green" />
          <Tile to="conta" icon={Bell} label="Avisos, PIN e sair" tone="green" />
        </Group>

        {demo && liveEnabled ? (
          <Button variant="manga" onClick={() => navigate({ to: "/entrar" })}>
            Criar minha conta de verdade
          </Button>
        ) : null}
        {!demo ? (
          <Button variant="danger" sending={leaving} icon={<LogOut className="size-6" aria-hidden="true" />} onClick={() => void leave()}>
            Sair da conta
          </Button>
        ) : null}
      </div>
    </div>
  );
}
