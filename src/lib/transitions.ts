import { flushSync } from "react-dom";

// Movimento do Lustrei: avançar desliza da direita, voltar desliza da esquerda,
// trocar de aba só esmaece, comemoração sobe de baixo. Tudo em menos de 300 ms.
export type NavDirection = "forward" | "back" | "tab" | "up" | "none";

const TAB_PATHS = ["/diarista", "/diarista/pedidos", "/diarista/agenda", "/diarista/clientes", "/diarista/eu"];

type DocWithTransitions = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export function supportsViewTransitions(): boolean {
  return typeof document !== "undefined" && typeof (document as DocWithTransitions).startViewTransition === "function";
}

export function setNavDirection(direction: NavDirection): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.nav = direction;
}

function clean(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

function level(path: string): number {
  const p = clean(path);
  if (p === "/") return 0;
  if (TAB_PATHS.includes(p)) return 1;
  if (p === "/diarista/cadastro") return 0;
  return p.split("/").filter(Boolean).length;
}

/** Decide a direção da transição entre duas páginas do app. */
export function directionBetween(fromPath: string | undefined, toPath: string): NavDirection {
  if (!fromPath) return "none";
  const from = clean(fromPath);
  const to = clean(toPath);
  if (from === to) return "none";
  if (to === "/diarista/cobrar" || from === "/diarista/cobrar") return to === "/diarista/cobrar" ? "up" : "back";
  if (TAB_PATHS.includes(from) && TAB_PATHS.includes(to)) return "tab";
  const a = level(from);
  const b = level(to);
  if (b > a) return "forward";
  if (b < a) return "back";
  return "tab";
}

/** Troca de passo dentro da mesma página (fluxo do cliente, cadastro) com animação. */
export function runTransition(update: () => void, direction: NavDirection = "forward"): void {
  const doc = document as DocWithTransitions;
  if (!doc.startViewTransition || prefersReducedMotion() || direction === "none") {
    update();
    return;
  }
  setNavDirection(direction);
  doc.startViewTransition(() => {
    flushSync(update);
  });
}
