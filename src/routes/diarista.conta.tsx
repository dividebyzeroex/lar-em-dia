import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronRight, KeyRound, LogOut, RotateCcw, ScrollText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { InstallCard, NotifySetting } from "@/components/lar/Easy";
import { SubPage } from "@/components/lar/SubPage";
import { loginLabel } from "@/lib/loginId";
import { useStore } from "@/lib/store";
import { callApi } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/conta")({ component: Conta });

function MenuRow({ icon: Icon, label, onClick, danger = false }: { icon: typeof LogOut; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-[60px] w-full items-center gap-3 border-t-2 border-mist px-1 text-left text-[18px] font-extrabold first:border-0 ${danger ? "text-error" : ""}`}>
      <Icon className={`size-6 ${danger ? "text-error" : "text-primary"}`} aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-5 text-stone" aria-hidden="true" />
    </button>
  );
}

function Conta() {
  useTitle("Avisos, PIN e sair · Lustrei");
  const { mode, email, signOut, resetDemo } = useStore();
  const navigate = useNavigate();
  const demo = mode === "demo";

  const deleteAccount = async () => {
    const answer = window.prompt('Isso apaga para sempre sua página, clientes, agenda e avaliações. Para confirmar, escreva EXCLUIR.');
    if (answer?.trim().toUpperCase() !== "EXCLUIR") return;
    const result = await callApi<{ ok: boolean }>("/api/conta", { method: "DELETE" });
    if (!result.ok) return toast.error(result.error);
    await signOut();
    toast.success("Conta excluída. Obrigado por ter usado o Lustrei.");
    navigate({ to: "/" });
  };

  const exit = async () => {
    await signOut();
    navigate({ to: demo ? "/" : "/entrar" });
  };

  return (
    <SubPage title="Avisos e conta" intro={email ? `Você entra com ${loginLabel(email)}` : undefined}>
      {!demo ? <NotifySetting /> : null}
      <InstallCard who="diarista" />
      <section className="card-lar flex flex-col px-4 py-1" aria-label="Conta">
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
    </SubPage>
  );
}
