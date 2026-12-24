import { createFileRoute } from "@tanstack/react-router";
import { PreLaunchCard } from "@/components/lar/PreLaunch";
import { ReferralCard } from "@/components/lar/ReferralCard";
import { SubPage } from "@/components/lar/SubPage";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/indicar")({ component: Indicar });

function Indicar() {
  useTitle("Convidar colega · Lustrei");
  const { data, mode } = useStore();
  const profile = data.profile!;
  return (
    <SubPage title="Convidar colega">
      {profile.slug ? <ReferralCard slug={profile.slug} demo={mode === "demo"} /> : null}
      {profile.launch ? <PreLaunchCard launch={profile.launch} slug={profile.slug} /> : null}
    </SubPage>
  );
}
