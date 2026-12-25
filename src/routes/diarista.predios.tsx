import { BackButton } from "@/components/lar/SubPage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, Check, Loader2, LogOut, MapPin, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { joinBuilding, kindLabel, leaveBuilding, proBuildings, type BuildingList } from "@/lib/partners";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/predios")({ component: Predios });

// Prédios parceiros com vagas no bairro da diarista: ela entra sozinha, se houver vaga.
function Predios() {
  useTitle("Prédios com vagas · Lustrei");
  const { mode } = useStore();
  const [list, setList] = useState<BuildingList | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    if (mode !== "live") return setList(null);
    void proBuildings().then(setList);
  }, [mode]);
  useEffect(() => load(), [load]);

  const join = async (id: string, name: string) => {
    setBusy(id);
    const problem = await joinBuilding(id);
    setBusy(null);
    if (problem) return toast.error(problem);
    toast.success(`Você agora é diarista do ${name}!`);
    load();
  };

  const leave = async (id: string, name: string) => {
    if (!window.confirm(`Sair do grupo do ${name}? A sua vaga fica livre para outra diarista.`)) return;
    setBusy(id);
    const problem = await leaveBuilding(id);
    setBusy(null);
    if (problem) return toast.error(problem);
    load();
  };

  const mine = (list?.items ?? []).filter((item) => item.member);
  const open = (list?.items ?? []).filter((item) => !item.member);

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <BackButton />
      <div>
        <p className="text-[17px] font-bold text-stone">Mais faxinas no mesmo lugar</p>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Prédios com vagas</h1>
        <p className="mt-2 text-[16px] font-bold text-stone">
          Condomínios parceiros mostram as diaristas do prédio para os moradores. Se tiver vaga, é só entrar: você aparece na página do prédio com os seus dias livres.
        </p>
        <p className="mt-2 text-[15px] font-semibold text-stone">
          Entrar no grupo não cria vínculo com o prédio nem garante faxinas: os pedidos dos moradores chegam primeiro para o grupo, por 30 minutos. Se o seu plano vencer, você sai do grupo. O Lustrei também pode tirar quem faltar ou tiver reclamações.{" "}
          <Link to="/termos" hash="grupo-predio" className="font-extrabold text-primary underline">
            Regras
          </Link>
        </p>
      </div>

      {list === undefined ? (
        <div className="flex justify-center py-10 text-primary">
          <Loader2 className="size-8 animate-spin" aria-hidden="true" />
        </div>
      ) : null}
      {list === null ? <p className="rounded-2xl bg-card p-4 text-[17px] font-semibold text-stone">Os prédios aparecem aqui na sua conta do Lustrei.</p> : null}

      {list && !list.active ? (
        <p className="rounded-2xl bg-warning-bg p-4 text-[16px] font-bold text-warning">Seu plano precisa estar em dia para entrar em um prédio.</p>
      ) : null}

      {mine.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-[20px] font-extrabold">
            Seus prédios ({list?.mine}/{list?.max})
          </h2>
          {mine.map((item) => (
            <div key={item.id} className="card-lar flex flex-col gap-2 border-2 border-success p-4">
              <p className="flex items-center gap-2 text-[19px] font-extrabold">
                <Check className="size-5 text-success" aria-hidden="true" /> {item.name}
              </p>
              <p className="flex items-center gap-2 text-[16px] font-semibold text-stone">
                <MapPin className="size-4" aria-hidden="true" /> {item.street ? `${item.street} · ` : ""}
                {item.neighborhood}
              </p>
              <p className="text-[15px] font-semibold text-stone">{item.requests} {item.requests === 1 ? "pedido de morador" : "pedidos de moradores"} nos últimos 30 dias</p>
              <Button variant="ghost" sending={busy === item.id} icon={<LogOut className="size-5" aria-hidden="true" />} onClick={() => void leave(item.id, item.name)}>
                Sair deste prédio
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      {list ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-[20px] font-extrabold">Perto de você</h2>
          {open.length === 0 ? (
            <p className="rounded-2xl bg-card p-4 text-[17px] font-semibold text-stone">Ainda não há prédios parceiros nos bairros que você atende. Quando chegar um, ele aparece aqui.</p>
          ) : null}
          {open.map((item) => {
            const free = Math.max(item.slots - item.taken, 0);
            return (
              <div key={item.id} className="card-lar flex flex-col gap-2 p-4">
                <p className="flex items-center gap-2 text-[19px] font-extrabold">
                  <Building2 className="size-5 text-primary" aria-hidden="true" /> {item.name}
                </p>
                <p className="text-[16px] font-semibold text-stone">
                  {kindLabel(item.kind)} · {item.neighborhood}
                </p>
                <p className="flex items-center gap-2 text-[16px] font-bold">
                  <Users className="size-4" aria-hidden="true" /> {free > 0 ? `${free} ${free > 1 ? "vagas livres" : "vaga livre"}` : "Sem vagas agora"}
                </p>
                {free > 0 ? (
                  <Button sending={busy === item.id} disabled={!list.active || list.mine >= list.max} onClick={() => void join(item.id, item.name)}>
                    Entrar no prédio
                  </Button>
                ) : null}
              </div>
            );
          })}
          {list.mine >= list.max ? <p className="text-[15px] font-semibold text-stone">Você já está em {list.max} prédios, o máximo.</p> : null}
        </section>
      ) : null}
      <p className="text-[14px] font-semibold text-stone">Faltas ou problemas relatados pelos moradores podem tirar você do grupo do prédio.</p>
    </div>
  );
}
