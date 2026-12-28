import "./lib/storeApp";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { inject } from "@vercel/analytics";
import { routeTree } from "./routeTree.gen";
import { otherAddress } from "./lib/host";
import { directionBetween, setNavDirection } from "./lib/transitions";
import "./styles.css";

const router = createRouter({
  routeTree,
  scrollRestoration: true,
  defaultPreload: "intent",
  defaultViewTransition: true,
});

// Painel e site têm endereços próprios: tela do outro endereço abre lá.
const elsewhere = otherAddress(window.location.pathname, window.location.search + window.location.hash);
if (elsewhere) window.location.replace(elsewhere);

// Antes de cada troca de página, diz ao CSS para que lado a tela desliza.
router.subscribe("onBeforeNavigate", (event) => {
  const other = otherAddress(event.toLocation.pathname, event.toLocation.searchStr + (event.toLocation.hash ? `#${event.toLocation.hash}` : ""));
  if (other) return window.location.assign(other);
  setNavDirection(directionBetween(event.fromLocation?.pathname, event.toLocation.pathname));
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Contagem de visitas sem cookies (Vercel Web Analytics). Só liga em produção.
// O endereço vai sem os códigos dos links (pedido, convite, senha): só fica a origem da visita.
function publicUrl(address: string): string {
  const url = new URL(address);
  for (const key of [...url.searchParams.keys()]) if (key !== "origem" && !key.startsWith("utm_")) url.searchParams.delete(key);
  url.hash = "";
  return url.toString();
}
if (import.meta.env.PROD) inject({ mode: "production", beforeSend: (event) => ({ ...event, url: publicUrl(event.url) }) });

if (!elsewhere) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
