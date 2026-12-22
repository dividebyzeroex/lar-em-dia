/**
 * A jornada "Começar grátis" junta duas partes: criar a conta (e-mail e PIN)
 * e o cadastro (8 perguntas). Esta marca diz ao cadastro que a diarista veio
 * da criação de conta, para pular a apresentação e seguir a contagem de passos.
 */
const KEY = "lustrei-comecar";
export const ACCOUNT_STEPS = 3;

export function markJourney() {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // sem armazenamento: o cadastro só mostra a contagem dele
  }
}

export function inJourney(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function endJourney() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // nada a limpar
  }
}
