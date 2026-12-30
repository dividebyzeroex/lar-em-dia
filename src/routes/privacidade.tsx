import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage } from "@/components/lar/LegalPage";
import { COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/privacidade")({ component: Privacidade });

function Privacidade() {
  usePageMeta(SITE_PAGES.privacidade);
  return (
    <LegalPage title="Política de privacidade" updated="28 de dezembro de 2026">
      <p>
        Esta política explica como o Lustrei, de {COMPANY_NAME}
        {COMPANY_DOC ? ` (${COMPANY_DOC})` : ""}, trata dados pessoais, de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).
      </p>
      <h2>Quais dados usamos</h2>
      <ul>
        <li><strong>Da diarista:</strong> e-mail (se tiver), nome, celular, bairros de atendimento, preço, chave Pix, agenda e, para emitir a cobrança do plano, CPF. Se ela pedir ajuda, a equipe do Lustrei preenche o cadastro com ela.</li>
        <li><strong>Do selo de identidade:</strong> se a diarista pedir o selo, a equipe vê o documento com foto e o rosto dela, em chamada de vídeo ou pessoalmente (consentimento). Não gravamos a chamada nem guardamos imagem ou número do documento. Fica registrado só o nome conferido, a data, a forma e quem da equipe conferiu. A página pública mostra o selo e o mês. A diarista pode pedir para tirar o selo a qualquer momento.</li>
        <li><strong>Da cliente:</strong> nome, celular, e-mail, cidade, bairro, endereço e recados informados no pedido ou cadastrados pela diarista, e a avaliação, se a cliente enviar. A diarista não vê o e-mail da cliente. Se a cliente criar uma conta, também a descrição da casa, para guardar o histórico de pedidos. Depois de cada faxina, a diarista pode dar uma nota à cliente, com marcações e um comentário curto.</li>
        <li><strong>Da Faxina express:</strong> o WhatsApp que você pode deixar enquanto espera, para a equipe do Lustrei chamar você quando uma diarista aceitar, e o e-mail que você deixa ao fechar. As diaristas chamadas não veem esse contato; só quem você escolhe vê seu telefone. Se a busca não virar faxina, apagamos o contato da busca em 30 dias. Na reserva com preço fechado, você deixa também o nome e o endereço, que só a diarista confirmada e a equipe veem. Se a reserva for devolvida, apagamos esses dados em 30 dias.</li>
        <li><strong>Da troca de login:</strong> quando você troca o e-mail ou o celular de entrada, guardamos o antigo, o novo, a data e, se a equipe ajudou, quem confirmou (segurança da conta). Mandamos um aviso ao e-mail antigo.</li>
        <li><strong>Da foto de perfil:</strong> diarista e cliente com conta podem colocar uma foto, se quiserem (consentimento). A foto da diarista é pública. A da cliente só aparece para a diarista escolhida, até o dia seguinte da faxina, e para a nossa equipe. O app tira da foto a localização e os outros dados da câmera. Não usamos reconhecimento de rosto. Cada uma troca ou tira a própria foto quando quiser.</li>
        <li><strong>De quem recebe a diarista:</strong> se a faxina for na casa de outra pessoa, o nome e, se informado, o telefone dela. Só a diarista escolhida e a nossa equipe veem, para combinar a chegada. Quem pede deve avisar essa pessoa. Para corrigir ou apagar, use a página do pedido ou escreva para {SUPPORT_EMAIL}.</li>
        <li><strong>Da casa:</strong> se a cliente escrever o combinado da casa, as tarefas de cada cômodo, os cuidados e o modo de entrar. Se ela permitir, também as fotos do antes e depois que a diarista enviar. O app tira das fotos a localização e os outros dados da câmera.</li>
        <li><strong>De quem dá referência:</strong> se uma diarista pedir a sua referência, o nome, o bairro, o WhatsApp e as respostas que você enviar. O perfil da diarista mostra só o primeiro nome, o bairro e as respostas de quem recomenda. O WhatsApp serve para a equipe conferir se a referência é verdadeira, e a diarista não o recebe de nós. Para apagar a sua referência, escreva para {SUPPORT_EMAIL}.</li>
        <li><strong>Da segurança da diarista:</strong> o nome e o WhatsApp da pessoa de confiança que ela escolher, e o e-mail, se essa pessoa quiser receber avisos. Por um link particular, a pessoa vê o bairro, o horário, a chegada e a saída das faxinas do dia, sem o nome da cliente. O endereço da faxina só aparece para ela e para a nossa equipe se a diarista pedir ajuda (proteção da vida e da segurança física). A diarista pode trocar ou tirar a pessoa, e a pessoa pode desligar os avisos, a qualquer momento.</li>
        <li><strong>Dos avisos de dia livre:</strong> se você escolher receber, usamos o seu e-mail, primeiro nome, cidade e bairro para avisar quando uma diarista tiver um dia livre perto de você (consentimento). A diarista vê só quantas pessoas foram avisadas. Você desliga pelo link que vai em cada aviso, na página do pedido ou na sua conta.</li>
        <li><strong>Do comprovante de trabalho:</strong> se a diarista gerar o PDF, guardamos por 90 dias o nome, a cidade, o período e os totais, para quem recebeu o PDF conferir pelo código. O PDF não mostra o nome das clientes. O CPF, se ela escrever, entra só no PDF e não é guardado.</li>
        <li><strong>Da empresa que pede faxina:</strong> nome da empresa, CNPJ ou CPF (se informado), nome, celular e e-mail do responsável, e, de cada imóvel ou local, o endereço, o tamanho, os recados e como entrar. O endereço e o modo de entrar só aparecem para a diarista escolhida.</li>
        <li><strong>Das taxas e dos planos de clientes e empresas:</strong> valor, data, situação e devoluções de cada pagamento.</li>
        <li><strong>Da empresa parceira:</strong> nome da empresa, CNPJ (quando informado), nome e telefone do responsável, e-mail, cidade, bairro e rua do prédio (quando liga a página dos moradores) e chave Pix para receber os valores.</li>
        <li><strong>Das indicações:</strong> quem indicou quem, o prêmio escolhido e a situação de cada prêmio. Para pagar o prêmio em Pix usamos a chave Pix do perfil da diarista. Nas promoções, guardamos também o celular de quem indicou e de quem foi indicado, o endereço de quem indicou (para o mesmo lar não contar duas vezes) e, no repasse, o nome e o celular da cliente passada.</li>
        <li><strong>Das respostas:</strong> preço e recado que cada diarista manda para uma solicitação.</li>
        <li><strong>Do aceite dos termos:</strong> data e hora, versão dos termos, endereço de internet (IP) e navegador usado, para comprovar o aceite (exercício de direitos e obrigação legal).</li>
        <li><strong>De uso:</strong> contagem de visitas e registros técnicos de erro, para manter o serviço funcionando. Também registramos os passos de cada visita, sem cookies de rastreamento e sem ligar ao seu nome: as telas abertas, os botões tocados, até onde a tela foi rolada, os erros que apareceram, quando você sai da página e volta, e quais campos do pedido foram preenchidos (nunca o que você escreveu), se é celular ou computador e o tipo de site de onde veio. Serve para achar onde o site atrapalha (legítimo interesse). O número da visita some quando você fecha a aba, e o registro é apagado em 7 dias.</li>
      </ul>
      <h2>Para que usamos</h2>
      <ul>
        <li>Mostrar as solicitações de faxina às diaristas da mesma cidade (sem telefone nem endereço), receber as respostas e mostrá-las à cliente (execução de contrato).</li>
        <li>
          Escolher a diarista no lugar da cliente, só quando ela pede "O Lustrei escolhe por mim" (execução de contrato). O sistema usa o valor máximo que ela informou e, de cada diarista, a nota, a quantidade de
          faxinas feitas e o preço. O valor máximo não é mostrado às diaristas. Cliente e diarista podem pedir explicação ou revisão dessa escolha pelo nosso e-mail.
        </li>
        <li>
          Preencher o pedido a partir do que a cliente escreveu ou da conversa de WhatsApp que ela teve com a equipe, com a ajuda de inteligência artificial (execução de contrato). Antes do envio, um
          programa retira telefone, e-mail, documentos, endereço e nomes que reconhece no texto. Usar é opcional: o pedido também pode ser preenchido à mão.
        </li>
        <li>Cobrar os planos, as taxas e as faxinas, por meio do Stripe, nosso parceiro de pagamentos (execução de contrato e obrigação legal). Os dados do cartão e do Pix ficam com o Stripe; o Lustrei não vê nem guarda o número do cartão. Para a cobrança, o Stripe recebe também o e-mail e, no plano, o nome de quem paga.</li>
        <li>Calcular e pagar prêmios de indicação e valores de empresas parceiras (execução de contrato e obrigação legal).</li>
        <li>Enviar e-mails, avisos no celular e mensagens de WhatsApp sobre a conta, os pedidos, as cobranças e os prêmios (execução de contrato). A diarista pode desligar os avisos no celular a qualquer momento.</li>
        <li>Prevenir abuso e fraude, inclusive conferir telefone e meio de pagamento entre contas para detectar indicações falsas, e manter a segurança (legítimo interesse).</li>
      </ul>
      <p>Não vendemos dados e não usamos os dados dos clientes da diarista para publicidade.</p>
      <h2>Quem mais acessa</h2>
      <ul>
        <li>Supabase: hospedagem do banco de dados, do login, das fotos de perfil e das fotos da faxina.</li>
        <li>Vercel: hospedagem do site e contagem de visitas.</li>
        <li>Stripe: cobrança, recebimento e devolução dos planos, das taxas e das faxinas.</li>
        <li>Anthropic (Estados Unidos): inteligência artificial que lê o texto do pedido, já sem os dados acima, quando a cliente ou a equipe usa esse recurso. O texto pode ficar guardado lá por até 30 dias, por segurança.</li>
        <li>Hostinger: envio dos e-mails do Lustrei.</li>
        <li>
          Atendimento no WhatsApp: pode ser feito por um programa de inteligência artificial contratado pelo Lustrei. Ele lê a conversa e, a seu pedido, faz o pedido de faxina ou o cadastro por você. Ele só vê
          os pedidos feitos com o seu WhatsApp. Você pode pedir para falar com a equipe quando quiser.
        </li>
        <li>Serviços de aviso dos navegadores e celulares (Google, Apple, Mozilla, Microsoft): entrega dos avisos no celular, sem o conteúdo da sua conta além do texto do aviso.</li>
        <li>Autoridades públicas, quando a lei exigir ou houver ordem judicial.</li>
      </ul>
      <p>
        Na página pública da diarista aparecem só o nome, a foto, se ela colocar, a cidade, os bairros, os serviços, o selo de identidade, as avaliações e o primeiro nome de quem avaliou. As diaristas veem as solicitações
        sem o telefone e o endereço da cliente, que só aparecem para a diarista escolhida. O combinado da casa também só aparece para a diarista escolhida, e o modo de entrar, só da véspera até o dia da faxina. As fotos da faxina só aparecem para a cliente e para a diarista que fez aquela faxina. A nota que as diaristas dão à cliente não é pública: só as diaristas veem, ao receber uma solicitação dela, sem saber quem escreveu
        cada avaliação, e a própria cliente vê a sua na conta. A chave Pix e o celular da diarista só aparecem para a cliente depois que ela escolhe a diarista.
        Na página dos moradores de um prédio parceiro aparecem o primeiro nome, as avaliações e os dias livres das diaristas do grupo do prédio. A empresa parceira vê no painel o primeiro nome das
        diaristas que vieram pelo link dela, em que etapa cada uma está e os valores a receber, e o primeiro nome das diaristas do grupo do prédio; não vê telefone, e-mail nem dados de pagamento delas.
      </p>
      <h2>Por quanto tempo guardamos</h2>
      <p>
        Enquanto a conta existir. Ao excluir a conta, apagamos na hora o perfil, a agenda, os endereços e os contatos. Os pedidos antigos da cliente ficam só como número, sem nome,
        telefone nem endereço. Cópias técnicas somem em até 30 dias. Guardamos o que a lei mandar (por exemplo, registros de cobrança e o aceite dos termos). As fotos da faxina são apagadas depois de 30 dias, ou antes, se a cliente ou a diarista apagar. A foto de perfil é apagada quando você troca, tira ou exclui a conta; cópias rápidas podem levar até 1 hora para sumir.
        As denúncias, com o nome e o celular de quem foi denunciado, ficam guardadas por 1 ano para a segurança das outras pessoas, mesmo que a conta seja excluída. Só a equipe do Lustrei lê, e a pessoa denunciada não fica sabendo quem
        denunciou. Quando uma diarista bloqueia uma cliente, guardamos o número do celular bloqueado até ela desbloquear ou excluir a conta.
      </p>
      <h2>Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados e revogar consentimentos. Qualquer conta pode ser excluída na página <Link to="/excluir-conta">Excluir minha conta</Link>, sem precisar do aplicativo. A diarista também exclui no app, em Eu → Avisos, PIN e sair → Excluir minha conta.
        Clientes de diaristas podem pedir a exclusão dos seus dados à própria diarista ou a nós. Fale com o encarregado de dados pelo e-mail {SUPPORT_EMAIL}.
      </p>
      <h2>Segurança</h2>
      <p>
        Os dados trafegam com criptografia (HTTPS) e cada diarista só acessa os próprios dados. A cliente acompanha o pedido por um código secreto guardado só no aparelho dela.
      </p>
      <h2>Mudanças</h2>
      <p>Avisaremos no app ou por e-mail se esta política mudar de forma importante.</p>
    </LegalPage>
  );
}
