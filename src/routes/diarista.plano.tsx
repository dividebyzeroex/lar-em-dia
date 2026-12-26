import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute } from "@tanstack/react-router";
import { PlanCard, StorePlanCard } from "@/components/lar/PlanCard";
import { SubPage } from "@/components/lar/SubPage";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/plano")({ component: Plano });

function Plano() {
  useTitle("Meu plano · Lustrei");
  const { data, mode, plan, refresh } = useStore();
  return (
    <SubPage title="Meu plano">
      {inStoreApp ? <StorePlanCard profile={data.profile!} plan={plan} onChanged={refresh} /> : <PlanCard profile={data.profile!} plan={plan} demo={mode === "demo"} onChanged={refresh} />}
    </SubPage>
  );
}
