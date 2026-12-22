import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/lar/LegalPage";
import { COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/privacidade")({ component: Privacidade });

function Privacidade() {
  useTitle("Política de privacidade · Lustrei");
  return (
    <LegalPage title="Política de privacidade">
      <p>
        Esta política explica como o Lustrei, de {COMPANY_NAME}
        {COMPANY_DOC ? ` (CNPJ ${COMPANY_DOC})` : ""}, trata dados pessoais, de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).
      </p>
      <h2>Quais dados usamos</h2>
      <ul>
        <li><strong>Da diarista:</strong> e-mail, nome, celular, bairros de atendimento, preço, chave Pix, agenda e, para emitir a cobrança do plano, CPF.</li>
        <li><strong>Da cliente:</strong> nome, celular, cidade, bairro, endereço e recados informados no pedido ou cadastrados pela diarista, e a avaliação, se a cliente enviar. Se a cliente criar uma conta, também o e-mail e a descrição da casa, para guardar o histórico de pedidos. Depois de cada faxina, a diarista pode dar uma nota à cliente, com marcações e um comentário curto.</li>
        <li><strong>Das respostas:</strong> preço e recado que cada diarista manda para uma solicitação.</li>
        <li><strong>De uso:</strong> contagem de visitas sem cookies e registros técnicos de erro, para manter o serviço funcionando.</li>
      </ul>
      <h2>Para que usamos</h2>
      <ul>
        <li>Mostrar as solicitações de faxina às diaristas da mesma cidade (sem telefone nem endereço), receber as respostas e mostrá-las à cliente (execução de contrato).</li>
        <li>Cobrar o plano mensal, por meio do Stripe, nosso parceiro de pagamentos (execução de contrato e obrigação legal). Os dados do cartão e do Pix ficam com o Stripe; o Lustrei não vê nem guarda o número do cartão.</li>
        <li>Prevenir abuso e fraude e manter a segurança (legítimo interesse).</li>
      </ul>
      <p>Não vendemos dados e não usamos os dados dos clientes da diarista para publicidade.</p>
      <h2>Quem mais acessa</h2>
      <ul>
        <li>Supabase: hospedagem do banco de dados e do login.</li>
        <li>Vercel: hospedagem do site e contagem de visitas.</li>
        <li>Stripe: cobrança e recebimento da mensalidade do plano.</li>
      </ul>
      <p>
        Na página pública da diarista aparecem só o nome, a cidade, os bairros, os serviços, as avaliações e o primeiro nome de quem avaliou. As diaristas veem as solicitações
        sem o telefone e o endereço da cliente, que só aparecem para a diarista escolhida. A nota que as diaristas dão à cliente não é pública: só as diaristas veem, ao receber uma solicitação dela, sem saber quem escreveu
        cada avaliação, e a própria cliente vê a sua na conta. A chave Pix e o celular da diarista só aparecem para a cliente depois que ela escolhe a diarista.
      </p>
      <h2>Por quanto tempo guardamos</h2>
      <p>
        Enquanto a conta existir. Ao excluir a conta, apagamos perfil, clientes, agenda, pedidos e avaliações em até 30 dias, exceto o que a lei mandar guardar
        (por exemplo, registros de cobrança).
      </p>
      <h2>Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados e revogar consentimentos. A diarista exclui a conta direto no app, em Eu → Excluir minha conta.
        Clientes de diaristas podem pedir a exclusão dos seus dados à própria diarista ou a nós. Fale com o encarregado de dados pelo e-mail {SUPPORT_EMAIL}.
      </p>
      <h2>Segurança</h2>
      <p>
        Os dados trafegam com criptografia (HTTPS) e cada diarista só acessa os próprios dados. O cliente acompanha o pedido por um código secreto guardado só no aparelho dele.
      </p>
      <h2>Mudanças</h2>
      <p>Avisaremos no app ou por e-mail se esta política mudar de forma importante.</p>
    </LegalPage>
  );
}
