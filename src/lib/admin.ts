// Ajudas do painel de administração.
import { supabase } from "@/lib/supabase";

const ERRORS: Record<string, string> = {
  premio_invalido: "O prêmio precisa ficar abaixo da mensalidade.",
  indicacao_sem_pix: "Ela ainda não tem chave Pix no perfil. Peça para ela cadastrar em Eu → Meu perfil.",
  indicacao_nada_a_pagar: "Não há prêmio liberado para pagar.",
  parceiro_status_invalido: "Situação inválida.",
  parceiro_taxa_invalida: "A porcentagem vai de 0 a 200.",
  parceiro_nao_encontrado: "Parceiro não encontrado. Atualize a página.",
  parceiro_nada_a_pagar: "Não há valor liberado para pagar.",
  predio_vagas_invalidas: "As vagas vão de 0 a 30.",
  predio_nao_encontrado: "Ela já não está no grupo. Atualize a página.",
  bairro_nome_invalido: "Confira o nome do bairro (de 2 a 60 letras).",
  bairro_destino_invalido: "Escolha um bairro da lista.",
  bairro_nao_encontrado: "Esse bairro não existe mais. Atualize a página.",
  sem_acesso: "Esta conta não é de administrador.",
  dias_invalidos: "Escolha de 1 a 365 dias.",
  nao_encontrado: "Não encontrado.",
  nome_invalido: "O nome precisa ter de 2 a 40 letras.",
  horas_invalidas: "As horas vão de 1 a 12.",
  preco_invalido: "O preço mínimo vai de R$ 20 a R$ 5.000.",
  ultimo_tipo: "Deixe pelo menos um tipo de faxina ligado.",
  telefone_invalido: "Confira o celular com DDD.",
  email_invalido: "Confira o e-mail.",
  bairro_invalido: "Escolha o bairro da lista.",
  bairros_demais: "No máximo 60 bairros no piloto.",
  sem_conta: "Essa pessoa ainda não tem conta. Peça para ela criar a conta em /admin primeiro.",
  icone_invalido: "Escolha um dos ícones.",
  dias_teste_invalidos: "O teste grátis vai de 1 a 90 dias.",
  dias_convite_invalidos: "O teste com convite vai de 1 a 120 dias.",
  nao_pode_se_remover: "Você não pode tirar a si mesmo. Peça a outro administrador.",
};

export function adminError(message: string): string {
  const key = Object.keys(ERRORS).find((code) => message.includes(code));
  return key ? ERRORS[key]! : "Não deu certo. Tente de novo.";
}

/** Chama uma função do painel e devolve os dados ou a mensagem de erro. */
export async function adminCall<T>(name: string, args: Record<string, unknown> = {}): Promise<{ data: T | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Sem banco de dados." };
  const { data, error } = await supabase.rpc(name, args);
  return error ? { data: null, error: adminError(error.message) } : { data: data as T, error: null };
}

export const dateBR = (value: string) =>
  new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export const dateTimeBR = (value: string) =>
  new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
