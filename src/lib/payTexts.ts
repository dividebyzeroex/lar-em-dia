// Os textos sobre pagamento que mudam com a chave "Pagamento pelo app" do painel (app_settings.pay_in_app).
// Ligada: a cliente paga ao Lustrei. Desligada: paga direto à diarista, no Pix. Todo texto novo sobre pagamento entra aqui, nos dois jeitos.
import { useAppSettings } from "./settings";

const app = {
  homePro: "Os pedidos chegam nos dias em que você está livre. Você dá o preço, vê quanto vai receber e não corre atrás de pagamento.",
  homePromise: "O valor que você vê é o que você paga. A diarista só recebe depois da faxina.",
  slugBadge: "Ela só recebe depois da faxina",
  hoodStep: "Pague aqui, no Pix ou no cartão. Ela só recebe depois da faxina.",
  condoIntro: "Você escolhe o dia e a diarista. Você vê o valor final e paga aqui, e ela só recebe depois da faxina.",
  condoStep: "Você paga aqui, no Pix ou no cartão, e avalia depois da faxina.",
  proPix: "A cliente paga antes, e você recebe por Pix depois da faxina",
  proFee: ", mais 15% por faxina feita",
  proPlanLine: "Taxa de 15% por faxina, só quando você trabalha",
  bizFaq: "à parte, aqui mesmo, e a diarista só recebe depois.",
  bizLine: "Você vê o valor final antes de fechar",
  bizStep: { title: "Pague a faxina aqui mesmo", text: "No Pix ou no cartão, na hora de escolher. A diarista só recebe depois do serviço." },
  proKeep: "O Lustrei fica com 15% de cada faxina. Quando a cliente pede pela sua página, são 10%. Você vê quanto vai receber antes de mandar o preço.",
  bizFee: "O valor da faxina é à parte, pago aqui na hora de escolher a diarista.",
  gate: [
    { who: "Pagamento:", text: "a faxina é paga ao Lustrei, no Pix ou no cartão. O valor é final e não muda depois." },
    { who: "Diarista:", text: "a taxa do Lustrei é de 15% por faxina, e você vê quanto recebe antes de mandar o preço. Cliente pagou no Pix: você recebe em até 3 dias úteis depois da faxina. Pagou no cartão: cerca de 30 dias depois do pagamento." },
    { who: "Cobrar por fora é proibido.", text: "Segura o pagamento e pode suspender a conta." },
    { who: "Cliente:", text: "se desistir com menos de 24 horas, pode ter um custo. A tabela aparece antes de pagar." },
  ],
  now: "Agora, as faxinas novas são pagas ao Lustrei (item 5.1).",
};

export type PayTexts = typeof app;

const direct: PayTexts = {
  homePro: "Os pedidos chegam nos dias em que você está livre. A cliente paga direto para você, no Pix, e o Lustrei não fica com nada da faxina.",
  homePromise: "Você paga só depois da faxina, no Pix, direto para ela.",
  slugBadge: "Você paga direto para ela, no Pix",
  hoodStep: "Pague direto para ela, no Pix, depois da faxina.",
  condoIntro: "Você escolhe o dia e a diarista. O pagamento é direto para ela, no Pix.",
  condoStep: "Depois da faxina, você paga direto para a diarista e avalia.",
  proPix: "A cliente paga no Pix, direto para você",
  proFee: ", sem comissão nas faxinas",
  proPlanLine: "O dinheiro da faxina é todo seu",
  bizFaq: "à parte, direto para a diarista, no Pix.",
  bizLine: "Você paga direto para ela. Ela diz o preço antes",
  bizStep: { title: "Pague a faxina no Pix", text: "Direto para a diarista, depois do serviço." },
  proKeep: "Não. A cliente paga a faxina direto na sua chave Pix.",
  bizFee: "O valor da diarista é à parte, pago direto para ela.",
  gate: [
    { who: "Pagamento:", text: "a faxina é paga direto para a diarista, no Pix, depois do serviço. O Lustrei não cobra comissão sobre ela." },
    { who: "Isso pode mudar.", text: "O Lustrei também pode receber o pagamento e repassar à diarista, com taxa de 15%. A tela sempre mostra qual é a forma antes de você mandar o preço ou fechar a faxina." },
  ],
  now: "Agora, as faxinas novas são pagas direto à diarista (item 5.2).",
};

export const payTexts = (inApp: boolean): PayTexts => (inApp ? app : direct);

/** Os textos da posição atual da chave. */
export function usePayTexts(): PayTexts {
  return payTexts(useAppSettings().payInApp);
}
