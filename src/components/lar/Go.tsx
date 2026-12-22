import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/**
 * Leva para outra página uma vez só. O <Navigate> do roteador navega de novo a cada
 * renderização; enquanto a troca de página não termina, o app re-renderiza e isso vira
 * um laço que trava a tela.
 */
export function Go({ to }: { to: string }) {
  const navigate = useNavigate();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current === to) return;
    last.current = to;
    void navigate({ to, replace: true });
  }, [to, navigate]);
  return null;
}
