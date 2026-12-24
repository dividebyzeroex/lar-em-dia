import { createFileRoute } from "@tanstack/react-router";
import { AskReferences } from "@/components/lar/References";
import { SubPage } from "@/components/lar/SubPage";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/referencias")({ component: Referencias });

function Referencias() {
  useTitle("Pedir referência · Lustrei");
  const { data, mode } = useStore();
  return (
    <SubPage title="Pedir referência">
      {mode === "demo" ? <p className="card-lar p-5 text-[17px] font-bold">Na sua conta de verdade, você pede referência por aqui.</p> : <AskReferences proName={data.profile!.name} />}
    </SubPage>
  );
}
