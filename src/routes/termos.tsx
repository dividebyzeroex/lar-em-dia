import { createFileRoute } from "@tanstack/react-router";
import { useAppSettings } from "@/lib/settings";
import { LegalPage } from "@/components/lar/LegalPage";
import { COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { MAX_PER_CLIENT_WEEK, PLAN_PRICE, formatBRL } from "@/lib/model";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/termos")({ component: Termos });

function Termos() {
  const { trialDays: TRIAL_DAYS } = useAppSettings();
  useTitle("Termos de uso · Lustrei");
  return (
    <LegalPage title="Termos de uso">
      <h2>1. Quem somos</h2>
      <p>
        O Lustrei é uma plataforma que aproxima clientes que precisam de faxina e diaristas que trabalham por conta própria, com agenda, cadastro de clientes e cobrança por Pix para as diaristas. É oferecido por{" "}
        {COMPANY_NAME}
        {COMPANY_DOC ? `, CNPJ ${COMPANY_DOC}` : ""}. Contato: {SUPPORT_EMAIL}.
      </p>
      <h2>2. Como funcionam os pedidos</h2>
      <ul>
        <li>A cliente solicita a faxina informando o tipo de faxina, o dia, o horário, a cidade e o bairro. A solicitação fica aberta por até 24 horas ou até o dia da faxina.</li>
        <li>As diaristas com plano ativo, da mesma cidade, que fazem aquele tipo de faxina e estão livres naquele dia podem responder com o preço delas. A cliente vê as respostas, com as avaliações de cada diarista, e escolhe uma.</li>
        <li>Cada tipo de faxina tem um preço mínimo definido pelo Lustrei e publicado no app. Nenhuma diarista pode responder com preço abaixo dele.</li>
        <li>Telefone e endereço da cliente só aparecem para a diarista escolhida. A cliente pode cancelar o pedido enquanto ele estiver aberto.</li>
        <li>
          A mesma diarista pode fazer no máximo {MAX_PER_CLIENT_WEEK} faxinas por semana (de segunda a domingo) para a mesma cliente. Para clientes diferentes não há limite. A regra existe
          porque o trabalho doméstico por mais de dois dias por semana para o mesmo contratante pode caracterizar vínculo de emprego (Lei Complementar 150/2015).
        </li>
        <li>
          Diaristas podem se adicionar como amigas da faxina. Uma diarista pode indicar uma solicitação aberta para uma amiga ou passar para ela uma faxina já confirmada. A faxina só muda de
          diarista quando a amiga aceita, com o mesmo dia, horário e valor, e a cliente vê no pedido quem vai fazer. O limite semanal por cliente vale também para a amiga.
        </li>
        <li>Depois da faxina, a diarista pode avaliar a cliente. Essa avaliação só aparece para diaristas que recebem solicitações dela e para a própria cliente, na conta dela.</li>
      </ul>
      <h2>3. O que o Lustrei faz e o que não faz</h2>
      <p>
        O Lustrei só aproxima as partes. A diarista é quem presta e cobra o serviço; a cliente contrata diretamente a diarista que escolheu. O Lustrei não é empregador,
        agência, intermediador de pagamento nem parte do acordo entre diarista e cliente, não cobra comissão sobre as faxinas e não garante a realização, a qualidade ou o pagamento de nenhuma faxina.
      </p>
      <p>
        Os pagamentos das faxinas são feitos por Pix diretamente da conta do cliente para a chave informada pela diarista. O Lustrei não recebe, não guarda e não repassa esse dinheiro.
      </p>
      <h2>4. Conta da diarista</h2>
      <p>
        Para usar o app é preciso ter 18 anos ou mais, informar dados verdadeiros e manter o acesso ao e-mail cadastrado. Você é responsável pelo que publica na sua página e nas suas respostas
        (nome, cidade, bairros, preços) e pelos dados dos seus clientes que guardar no app, que devem ser usados só para organizar o seu trabalho.
      </p>
      <h2>5. Plano, teste grátis e cancelamento</h2>
      <ul>
        <li>
          Pré-lançamento: em cidades onde o Lustrei ainda não abriu, a diarista pode se cadastrar antes da abertura. Nesse período não há pedidos de faxina e
          nada é cobrado. Quem se cadastra antes da abertura é Diarista Fundadora: recebe o selo de Fundadora no perfil e dias grátis contados a partir do dia
          da abertura, avisados no app. Clientes dessas cidades podem entrar numa lista de espera e são avisadas pelo WhatsApp quando a cidade abrir.
        </li>
        <li>Os primeiros {TRIAL_DAYS} dias são grátis e não exigem cartão.</li>
        <li>
          Garantia do primeiro mês: se, durante o primeiro mês pago, nenhum pedido de faxina chegar para a diarista (pedidos na cidade dela, de um tipo de
          faxina que ela marcou que faz), devolvemos a primeira mensalidade pelo mesmo meio de pagamento (cartão ou Pix), sem ela precisar pedir. A garantia vale uma vez por pessoa e
          só para mensalidade paga em dinheiro (não para mês pago com crédito de indicação).
        </li>
        <li>Depois, o plano custa {formatBRL(PLAN_PRICE)} por mês, pago através do nosso parceiro de pagamentos (Stripe) de um destes jeitos: no cartão, cobrado todo mês automaticamente, ou com Pix, um mês por vez (o Pix não renova sozinho; cada Pix vale um mês a partir do fim do período já pago). Se a cobrança no cartão falhar, o Stripe tenta de novo nos dias seguintes e a diarista pode pagar a fatura ou trocar o cartão pelo app.</li>
        <li>O plano mensal é a única cobrança do Lustrei para a diarista. A cliente não paga nada ao Lustrei.</li>
        <li>Se a mensalidade atrasar, a diarista não consegue responder solicitações e não aparece para as clientes até o pagamento. Seus dados continuam guardados.</li>
        <li>Você pode cancelar a qualquer momento pelo app, sem multa. O acesso continua até o fim do período já pago. Não há reembolso proporcional de mês iniciado, exceto quando a lei exigir.</li>
        <li>Mudanças de preço serão avisadas com pelo menos 30 dias de antecedência.</li>
      </ul>
      <h2>6. Uso proibido</h2>
      <p>
        Não é permitido usar o Lustrei para enganar clientes ou diaristas, publicar pedidos falsos, responder solicitações que não pretende cumprir, anunciar serviços que você não presta, combinar preços entre diaristas, enviar mensagens em massa não solicitadas, tentar acessar dados
        de outras pessoas ou prejudicar o funcionamento do serviço. Contas que fizerem isso podem ser suspensas.
      </p>
      <h2>7. Disponibilidade e responsabilidade</h2>
      <p>
        Trabalhamos para manter o serviço no ar, mas podem acontecer interrupções e falhas. Na medida permitida pela lei, a responsabilidade do Lustrei fica limitada ao
        valor pago pela diarista nos últimos 12 meses. Nada nestes termos limita direitos previstos no Código de Defesa do Consumidor.
      </p>
      <h2>8. Encerramento</h2>
      <p>Você pode excluir sua conta a qualquer momento em Eu → Excluir minha conta. Isso apaga seus dados, como descrito na política de privacidade.</p>
      <h2>9. Mudanças e foro</h2>
      <p>
        Podemos atualizar estes termos; mudanças importantes serão avisadas no app ou por e-mail. Vale a lei brasileira. Fica eleito o foro do domicílio do consumidor.
      </p>
    </LegalPage>
  );
}
