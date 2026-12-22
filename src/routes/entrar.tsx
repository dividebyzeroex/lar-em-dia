import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { PinAuth } from "@/components/lar/PinAuth";
import { leaveDemo, useStore } from "@/lib/store";
import { demoChosen, liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/entrar")({ component: Entrar });

function Entrar() {
  useTitle("Entrar · Lustrei");
  const { mode, status, data } = useStore();

  useEffect(() => {
    if (demoChosen()) leaveDemo();
  }, []);

  if (!liveEnabled) return <Navigate to="/demo" />;
  if (mode === "live" && status === "ready" && data.profile) return <Navigate to="/diarista" />;
  return <PinAuth audience="diarista" />;
}
