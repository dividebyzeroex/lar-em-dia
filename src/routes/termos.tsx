import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/lar/LegalPage";
import { COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { PLAN_PRICE, TRIAL_DAYS, formatBRL } from "@/lib/model";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/termos")({ component: Termos });

function Termos() {
  useTitle("Termos de uso · Lustrei");
  return (
    <LegalPage title="Termos de uso">
      <h2>1. Quem somos</h2>
      <p>
        O Lustrei é um aplicativo de agenda, cadastro de clientes e cobrança por Pix para diaristas que trabalham por conta própria, oferecido por{" "}
        {COMPANY_NAME}
        {COMPANY_DOC ? `, CNPJ ${COMPANY_DOC}` : ""}. Contato: {SUPPORT_EMAIL}.
      </p>
      <h2>2. O que o Lustrei faz e o que não faz</h2>
      <p>
        O Lustrei é uma ferramenta. A diarista é quem combina, presta e cobra o serviço; o cliente contrata diretamente a diarista. O Lustrei não é empregador,
        agência, intermediador de pagamento nem parte do acordo entre diarista e cliente, e não garante a realização, a qualidade ou o pagamento de nenhuma faxina.
      </p>
      <p>
        Os pagamentos das faxinas são feitos por Pix diretamente da conta do cliente para a chave informada pela diarista. O Lustrei não recebe, não guarda e não repassa esse dinheiro.
      </p>
      <h2>3. Conta da diarista</h2>
      <p>
        Para usar o app é preciso ter 18 anos ou mais, informar dados verdadeiros e manter o acesso ao e-mail cadastrado. Você é responsável pelo que publica no seu link
        (nome, bairros, preços) e pelos dados dos seus clientes que guardar no app, que devem ser usados só para organizar o seu trabalho.
      </p>
      <h2>4. Plano, teste grátis e cancelamento</h2>
      <ul>
        <li>Os primeiros {TRIAL_DAYS} dias são grátis e não exigem cartão.</li>
        <li>Depois, o plano custa {formatBRL(PLAN_PRICE)} por mês, cobrado de forma recorrente por Pix, boleto ou cartão, através do nosso parceiro de pagamentos (Asaas).</li>
        <li>Se a mensalidade atrasar, o link para clientes fica pausado até o pagamento. Seus dados continuam guardados.</li>
        <li>Você pode cancelar a qualquer momento pelo app, sem multa. O acesso continua até o fim do período já pago. Não há reembolso proporcional de mês iniciado, exceto quando a lei exigir.</li>
        <li>Mudanças de preço serão avisadas com pelo menos 30 dias de antecedência.</li>
      </ul>
      <h2>5. Uso proibido</h2>
      <p>
        Não é permitido usar o Lustrei para enganar clientes, anunciar serviços que você não presta, enviar mensagens em massa não solicitadas, tentar acessar dados
        de outras pessoas ou prejudicar o funcionamento do serviço. Contas que fizerem isso podem ser suspensas.
      </p>
      <h2>6. Aviso sobre vínculo de emprego</h2>
      <p>
        O app avisa quando uma mesma casa passa a ter muitos dias por semana, porque o trabalho doméstico por mais de dois dias por semana para o mesmo contratante pode
        caracterizar vínculo empregatício (Lei Complementar 150/2015). O aviso é informativo e não substitui orientação jurídica.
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
