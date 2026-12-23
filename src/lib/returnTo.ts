// Link de pedido aberto sem login (WhatsApp, e-mail): guarda a página e volta para ela depois do PIN.
const KEY = "lustrei-voltar-para";
const ALLOWED = /^\/diarista\/pedido\/[0-9a-f-]{36}$/i;

export function rememberReturn(path: string): void {
  if (!ALLOWED.test(path)) return;
  try {
    window.sessionStorage.setItem(KEY, path);
  } catch {
    // sem armazenamento: ela cai na tela inicial, como antes
  }
}

export function returnPath(fallback: string): string {
  try {
    const path = window.sessionStorage.getItem(KEY);
    return path && ALLOWED.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}

export function clearReturn(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // nada a limpar
  }
}
