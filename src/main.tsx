import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { inject } from "@vercel/analytics";
import { routeTree } from "./routeTree.gen";
import { directionBetween, setNavDirection } from "./lib/transitions";
import "./styles.css";

const router = createRouter({
  routeTree,
  scrollRestoration: true,
  defaultPreload: "intent",
  defaultViewTransition: true,
});

// Antes de cada troca de página, diz ao CSS para que lado a tela desliza.
router.subscribe("onBeforeNavigate", (event) => {
  setNavDirection(directionBetween(event.fromLocation?.pathname, event.toLocation.pathname));
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Contagem de visitas sem cookies (Vercel Web Analytics). Só liga em produção.
if (import.meta.env.PROD) inject({ mode: "production" });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
