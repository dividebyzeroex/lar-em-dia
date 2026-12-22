import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Go } from "@/components/lar/Go";
import { enterDemo, useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";

export const Route = createFileRoute("/demo")({ component: () => (liveEnabled ? <Go to="/comecar" /> : <Demo />) });

/** Abre o app com dados de exemplo neste aparelho. Nada é salvo no servidor. */
function Demo() {
  const navigate = useNavigate();
  const { mode } = useStore();
  // Primeiro liga a demonstração; só depois que o app trocou de modo abre a agenda,
  // para ela não ver por um instante o estado "sem login" do modo real.
  useEffect(() => {
    if (mode !== "demo") enterDemo();
    else void navigate({ to: "/diarista", replace: true });
  }, [mode, navigate]);
  return null;
}
