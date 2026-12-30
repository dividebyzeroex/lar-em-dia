// Ajudas do painel de administração.
import { supabase } from "@/lib/supabase";

const ERRORS: Record<string, string> = {
  pessoas_bloqueadas: "A cliente ou a diarista bloqueou a outra. Escolha outra diarista.",
  sessao_expirada: "Sua sessão acabou. Entre de novo no painel.",
  pro_nome_invalido: "Confira o nome dela (de 2 a 80 letras).",
  cidade_fechada: "O cadastro ainda não está aberto nessa cidade.",
  pedido_nao_encontrado: "Não achei esse pedido. Confira o link.",
  pedidos_fechados: "Os pedidos ainda não podem abrir nessa cidade: o site só aceita clientes da cidade de São Paulo.",
  pro_sem_cidade: "Escolha a cidade na lista.",
  pro_sem_bairro: "Escolha de 1 a 300 bairros, ou a cidade toda.",
  pro_valor_invalido: "Confira o valor da faxina.",
  pro_sem_servico: "Não carregamos os tipos de faxina. Atualize a página.",
  pro_pix_invalido: "Confira a chave Pix.",
  sem_autorizacao: "Marque que ela pediu o cadastro.",
  celular_ja_cadastrado: "Já existe uma diarista com esse celular. Procure na lista abaixo. Se ela esqueceu o PIN, use “Esqueceu o PIN” em Pessoas.",
  email_ja_cadastrado: "Já existe uma diarista com esse e-mail. Se ela esqueceu o PIN, use “Esqueceu o PIN” em Pessoas.",
  cliente_nome_invalido: "Confira o nome (de 2 a 80 letras).",
  cliente_sem_conta: "Não achamos o cadastro desta cliente. Volte ao painel e tente de novo.",
  login_de_outra_area: "Esse e-mail ou celular já entra em outra área do Lustrei (diarista, parceiro ou equipe). Use outro e-mail, ou faça só o pedido, sem cadastro.",
  email_de_admin: "Esse e-mail é de um administrador. Use outro.",
  chaves_demais: "Já existem 5 chaves ligadas. Desligue uma antes de criar outra.",
  referencia_nao_recomenda: "Esta pessoa não recomendou. Não dá para publicar.",
  premio_invalido: "O prêmio precisa ficar abaixo da mensalidade.",
  indicacao_sem_pix: "Ela ainda não tem chave Pix no perfil. Peça para ela cadastrar em Eu → Minha chave Pix.",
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
  sem_propostas: "Este pedido não tem preço valendo agora. Atualize a página.",
  cliente_sem_email: "Este pedido não tem e-mail. Use “Corrigir contato” para pôr um.",
  sem_pix: "Ela ainda não tem chave Pix no perfil. Peça para ela cadastrar em Eu, Meus dados.",
  abaixo_do_piso: "O preço precisa ficar entre o valor mínimo da faxina padrão e R$ 1.000.",
  lance_indisponivel: "Ela não está mais livre nesse dia, ou o plano está pausado. Escolha outra.",
  atribuir_sem_diarista: "Escolha uma diarista com o cadastro ativo.",
  endereco_incompleto: "Falta o endereço. Escreva a rua e o número.",
  atribuir_valor: "Confira o valor. Ele não pode ficar abaixo do mínimo desta faxina.",
  atribuir_ocupada: "Ela não pode ficar com esta faxina: o dia está ocupado ou de folga na agenda dela, o plano está parado, ou ela já chegou ao limite da semana com esta cliente.",
  liberar_nao_fechado: "Este pedido já está aberto ou foi cancelado. Atualize a página.",
  liberar_passou: "A faxina é hoje ou já passou. Faça um pedido novo com outro dia.",
  liberar_ja_feita: "Esta faxina já começou ou já foi feita. Não dá para liberar.",
  liberar_mudou: "A situação mudou agora há pouco. Atualize a página e veja como ficou.",
  pedido_fechado: "Este pedido já foi fechado, cancelado ou venceu. Atualize a página.",
  ja_chegou: "A chegada já foi marcada. Atualize a página.",
  tarde_para_hoje: "Já ficou tarde para chamar outra hoje. Combine outro dia com a cliente.",
  espere_um_pouco: "Ainda não dá para trocar. Espere passar o horário da faxina.",
  faxina_fechada: "Esta faxina já foi feita, cancelada ou passou. Atualize a página.",
  plano_encerrado: "Isso já mudou. Atualize a página.",
  sem_acesso: "Esta conta não é de administrador.",
  dias_invalidos: "Escolha de 1 a 365 dias.",
  nao_encontrado: "Não encontrado.",
  identidade_nome_mudou: "O nome dela mudou agora. Atualize a página e confira de novo.",
  identidade_metodo: "Diga se conferiu por vídeo ou pessoalmente.",
  nome_invalido: "O nome precisa ter de 2 a 40 letras.",
  horas_invalidas: "As horas vão de 1 a 12.",
  preco_invalido: "O preço mínimo vai de R$ 20 a R$ 5.000.",
  ultimo_tipo: "Deixe pelo menos um tipo de faxina ligado.",
  telefone_invalido: "Confira o celular com DDD.",
  telefone_bloqueado: "Este celular está na lista de bloqueados.",
  limite_semana: "Este número já tem o máximo de faxinas da semana com esta diarista.",
  email_invalido: "Confira o e-mail.",
  bairro_invalido: "Escolha o bairro da lista.",
  bairros_demais: "No máximo 60 bairros no piloto.",
  sem_conta: "Essa pessoa ainda não tem conta. Peça para ela criar a conta em /admin primeiro.",
  icone_invalido: "Escolha um dos ícones.",
  dias_teste_invalidos: "O teste grátis vai de 1 a 90 dias.",
  dias_convite_invalidos: "O teste com convite vai de 1 a 120 dias.",
  promo_teto_invalido: "O teto vai de R$ 0 a R$ 20.000.",
  taxa_invalida: "A taxa vai de R$ 0 a R$ 200.",
  plano_invalido: "O plano vai de R$ 10 a R$ 1.000.",
  gratis_invalido: "As faxinas sem taxa vão de 0 a 10.",
  dias_empresa_invalidos: "Os dias grátis para empresas vão de 0 a 90.",
  taxa_mudou_admin: "A situação da taxa mudou. Atualize a página.",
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
