import { NotifySetting } from "@/components/lar/Easy";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, ExternalLink, HeartHandshake, FileText, KeyRound, LifeBuoy, LogOut, ScrollText, MessageCircle, RotateCcw, Send, ShieldCheck, Tags, Trash2, UserRoundPen, Building2 } from "lucide-react";
import { toast } from "sonner";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { PlanCard } from "@/components/lar/PlanCard";
import { AskReferences } from "@/components/lar/References";
import { TrustedCard } from "@/components/lar/Safety";
import { ReferralCard } from "@/components/lar/ReferralCard";
import { Avatar, Badge, Button, CopyButton, Stars } from "@/components/lar/ui";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "@/lib/config";
import { firstName, enabledServices, formatBRLShort, getPublicLink, openExternal, ratingSummary, whatsappLink } from "@/lib/model";
import { loginLabel } from "@/lib/loginId";
import { useStore } from "@/lib/store";
import { callApi, liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/eu")({ component: Eu });

function MenuRow({ icon: Icon, label, onClick, danger = false }: { icon: typeof LogOut; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-[60px] w-full items-center gap-3 border-t-2 border-mist px-1 text-left text-[18px] font-extrabold first:border-0 ${danger ? "text-error" : ""}`}>
      <Icon className={`size-6 ${danger ? "text-error" : "text-primary"}`} aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-5 text-stone" aria-hidden="true" />
    </button>
  );
}

function Eu() {
  useTitle("Eu · Lustrei");
  const { data, mode, plan, email, signOut, resetDemo, refresh } = useStore();
  const navigate = useNavigate();
  const profile = data.profile!;
  const publicLink = getPublicLink(profile.slug);
  const shareMessage = `Oi! Estas são minhas avaliações no Lustrei: ${publicLink} . Para marcar faxina comigo, toque em "Pedir faxina com" na página.`;
  const rating = ratingSummary(data.reviews);
  const demo = mode === "demo";

  const deleteAccount = async () => {
    const answer = window.prompt('Isso apaga para sempre sua página, clientes, agenda e avaliações. Para confirmar, escreva EXCLUIR.');
    if (answer?.trim().toUpperCase() !== "EXCLUIR") return;
    const result = await callApi<{ ok: boolean }>("/api/conta", { method: "DELETE" });
    if (!result.ok) return toast.error(result.error);
    await signOut();
    toast.success("Conta excluída. Obrigada por ter usado o Lustrei.");
    navigate({ to: "/" });
  };

  const exit = async () => {
    await signOut();
    navigate({ to: demo ? "/" : "/entrar" });
  };

  const support = () =>
    SUPPORT_WHATSAPP ? openExternal(whatsappLink(SUPPORT_WHATSAPP, "Oi! Preciso de ajuda com o Lustrei.")) : (window.location.href = `mailto:${SUPPORT_EMAIL}`);

  return (
    <div className="pb-8">
      <section className="flex flex-col items-center gap-3 bg-linear-to-br from-night to-brand-deep px-5 pb-8 pt-28 text-center text-primary-foreground">
        <Avatar initial={profile.name.slice(0, 1)} name={profile.name} size="lg" verified />
        <h1 className="font-display text-[34px] font-extrabold">{profile.name}</h1>
        <div className="flex flex-wrap justify-center gap-2">
          <Badge tone="waiting">{rating.count > 0 ? `★ ${rating.average} · ${rating.count} avaliações` : "Ainda sem avaliações"}</Badge>
        </div>
        {email ? <p className="text-[15px] text-brand-soft">{loginLabel(email)}</p> : null}
      </section>
      <div className="flex flex-col gap-4 px-5 pt-5">
        <section className="card-lar flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2 text-[17px] font-bold text-stone">
            <Send className="size-5 text-primary" aria-hidden="true" />
            Sua página de avaliações
          </div>
          <p className="break-all font-display text-[24px] font-extrabold text-primary">{publicLink.replace(/^https?:\/\//, "")}</p>
          <p className="text-[17px]">Mostra suas estrelas e o que as clientes disseram. Quem abrir pode pedir faxina direto para você.</p>
          <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, shareMessage))}>
            Mandar no WhatsApp
          </Button>
          <CopyButton value={publicLink} label="Copiar endereço" client={false} />
          <Link to="/$slug" params={{ slug: profile.slug }} className="flex min-h-12 items-center justify-center gap-2 text-[17px] font-extrabold text-primary">
            Ver como a cliente vê <ExternalLink className="size-5" aria-hidden="true" />
          </Link>
        </section>

        {!demo ? <AskReferences proName={profile.name} /> : null}

        {!demo ? <TrustedCard /> : null}

        <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="servicos-title">
          <div className="flex items-center gap-2">
            <Tags className="size-6 text-primary" aria-hidden="true" />
            <h2 id="servicos-title" className="font-display text-[26px] font-bold">Meus serviços</h2>
          </div>
          <ul className="flex flex-col gap-2">
            {enabledServices(profile.services).map((service) => (
              <li key={service.id} className="flex items-center gap-3">
                <ServiceIcon icon={service.icon} className="size-10" />
                <span className="min-w-0 flex-1 text-[18px] font-extrabold">{service.name}</span>
                <span className="font-display text-[22px] font-extrabold text-primary">{formatBRLShort(service.price)}</span>
              </li>
            ))}
          </ul>
          <Link
            to="/diarista/servicos"
            className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)] transition active:translate-y-[2px] active:scale-[0.97] active:shadow-none"
          >
            Mudar serviços e preços <ChevronRight className="size-5" aria-hidden="true" />
          </Link>
        </section>

        <PlanCard profile={profile} plan={plan} demo={demo} onChanged={refresh} />

        {profile.slug ? <ReferralCard slug={profile.slug} demo={demo} /> : null}

        {data.reviews.length > 0 ? (
          <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="avaliacoes-title">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-6 text-primary" aria-hidden="true" />
              <h2 id="avaliacoes-title" className="font-display text-[26px] font-bold">
                Quem já chamou
              </h2>
            </div>
            {data.reviews.slice(0, 10).map((review) => (
              <div key={review.id} className="border-t-2 border-mist pt-3 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[18px] font-extrabold">{firstName(review.name)}</h3>
                  <Stars value={review.rating} />
                </div>
                {review.quote ? <p className="mt-2 text-[17px] italic text-stone">“{review.quote}”</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        {!demo ? <NotifySetting /> : null}

        <section className="card-lar flex flex-col px-4 py-1">
          <MenuRow icon={UserRoundPen} label="Meus dados, preço e horários" onClick={() => navigate({ to: "/diarista/perfil" })} />
          <MenuRow icon={FileText} label="Comprovante de trabalho" onClick={() => navigate({ to: "/diarista/comprovante" })} />
          <MenuRow icon={HeartHandshake} label="Amigas da faxina" onClick={() => navigate({ to: "/diarista/amigas" })} />
          <MenuRow icon={Building2} label="Prédios com vagas" onClick={() => navigate({ to: "/diarista/predios" })} />
          <MenuRow icon={LifeBuoy} label="Ajuda e suporte" onClick={support} />
          <MenuRow icon={ScrollText} label="Termos e privacidade" onClick={() => navigate({ to: "/termos" })} />
          {demo ? (
            <>
              <MenuRow
                icon={RotateCcw}
                label="Recomeçar demonstração"
                onClick={() => {
                  resetDemo();
                  toast.success("Demonstração recomeçada.");
                  navigate({ to: "/diarista" });
                }}
              />
              <MenuRow icon={LogOut} label="Sair da demonstração" onClick={() => void exit()} />
            </>
          ) : (
            <>
              <MenuRow icon={KeyRound} label="Trocar meu PIN" onClick={() => navigate({ to: "/novo-pin" })} />
              <MenuRow icon={LogOut} label="Sair" onClick={() => void exit()} />
              <MenuRow icon={Trash2} label="Excluir minha conta" onClick={() => void deleteAccount()} danger />
            </>
          )}
        </section>

        {demo && liveEnabled ? (
          <Button variant="manga" onClick={() => navigate({ to: "/entrar" })}>
            Criar minha conta de verdade
          </Button>
        ) : null}
      </div>

    </div>
  );
}
