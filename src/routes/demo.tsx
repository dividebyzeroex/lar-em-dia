import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { enterDemo } from "@/lib/store";

export const Route = createFileRoute("/demo")({ component: Demo });

/** Abre o app com dados de exemplo neste aparelho. Nada é salvo no servidor. */
function Demo() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    enterDemo();
    setReady(true);
  }, []);
  return ready ? <Navigate to="/diarista" /> : null;
}
