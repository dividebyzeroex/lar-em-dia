import { createFileRoute } from "@tanstack/react-router";
import { PlanCard } from "@/components/lar/PlanCard";
import { SubPage } from "@/components/lar/SubPage";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/plano")({ component: Plano });

function Plano() {
  useTitle("Meu plano · Lustrei");
  const { data, mode, plan, refresh } = useStore();
  return (
    <SubPage title="Meu plano">
      <PlanCard profile={data.profile!} plan={plan} demo={mode === "demo"} onChanged={refresh} />
    </SubPage>
  );
}
