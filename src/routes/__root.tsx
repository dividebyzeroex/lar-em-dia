import { createRootRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { captureClientInvite } from "@/lib/clientInvite";
import { getServiceTypes } from "@/lib/market";
import { Toaster } from "sonner";
import "@/lib/install";
import { useEffect } from "react";
import { countPage, watchGestures } from "@/lib/funnel";
import { captureOrigin } from "@/lib/origin";
import { captureFriendCode } from "@/lib/promo";
import { registerServiceWorker } from "@/lib/push";
import { StoreProvider } from "@/lib/store";
import { outsideStoreApp } from "@/lib/storeApp";

captureOrigin();
captureClientInvite();
captureFriendCode();
void getServiceTypes();
registerServiceWorker();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="card-lar max-w-md p-8 text-center">
        <h1 className="font-display text-7xl font-extrabold text-primary">404</h1>
        <h2 className="mt-3 font-display text-3xl font-bold text-foreground">Essa página não existe</h2>
        <p className="mt-3 text-[18px] text-stone">Confira o link ou volte para o começo.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex min-h-14 items-center justify-center rounded-[18px] bg-primary px-6 font-extrabold text-primary-foreground">
            Voltar para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: { error: unknown }) {
  console.error("[lustrei]", error);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="card-lar max-w-md p-8 text-center">
        <h1 className="font-display text-3xl font-extrabold text-foreground">Não conseguimos abrir</h1>
        <p className="mt-3 text-[18px] text-stone">Tente de novo. Seus dados continuam guardados.</p>
        <div className="mt-6 flex flex-col gap-3">
          <button onClick={() => window.location.reload()} className="min-h-14 rounded-[18px] bg-primary px-5 font-extrabold text-primary-foreground">
            Tentar de novo
          </button>
          <Link to="/" className="flex min-h-14 items-center justify-center rounded-[18px] border-2 border-mist bg-card px-5 font-extrabold text-foreground">
            Voltar para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/** Áreas de empresa e de parceiro não fazem parte do app da loja. */
function OutsideStoreApp() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="card-lar max-w-md p-8 text-center">
        <h1 className="font-display text-3xl font-extrabold text-foreground">Esta área não faz parte do aplicativo</h1>
        <p className="mt-3 text-[18px] text-stone">Aqui você pede faxina para a sua casa ou trabalha como diarista.</p>
        <Link to="/" className="mt-6 flex min-h-14 items-center justify-center rounded-[18px] bg-primary px-6 font-extrabold text-primary-foreground">
          Voltar para o início
        </Link>
      </div>
    </div>
  );
}

function RootComponent() {
  const pathname = useLocation({ select: (location) => location.pathname });
  useEffect(() => countPage(pathname), [pathname]);
  useEffect(() => watchGestures(), []);
  const outside = useLocation({ select: (location) => outsideStoreApp(location.pathname) });
  return (
    <StoreProvider>
      {outside ? <OutsideStoreApp /> : <Outlet />}
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "var(--card)",
            color: "var(--noite)",
            border: "2px solid var(--nevoa)",
            fontFamily: "var(--font-text)",
            fontWeight: 800,
            fontSize: "16px",
            borderRadius: "20px",
          },
          actionButtonStyle: {
            background: "var(--turquesa)",
            color: "var(--on-turquesa)",
            fontWeight: 800,
            fontSize: "16px",
            borderRadius: "12px",
            padding: "0 16px",
            height: "40px",
          },
        }}
      />
    </StoreProvider>
  );
}
