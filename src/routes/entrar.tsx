import { Go } from "@/components/lar/Go";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { PinAuth } from "@/components/lar/PinAuth";
import { leaveDemo, useStore } from "@/lib/store";
import { returnPath } from "@/lib/returnTo";
import { demoChosen, liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/entrar")({ component: Entrar });

function Entrar() {
  useTitle("Entrar · Lustrei");
  const { mode, status, data } = useStore();

  useEffect(() => {
    if (demoChosen()) leaveDemo();
  }, []);

  if (!liveEnabled) return <Go to="/demo" />;
  if (mode === "live" && status === "ready" && data.profile) return <Go to={returnPath("/diarista")} />;
  return <PinAuth audience="diarista" />;
}
