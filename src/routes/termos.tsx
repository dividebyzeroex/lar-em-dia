import { usePayTexts } from "@/lib/payTexts";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppSettings } from "@/lib/settings";
import { LegalPage } from "@/components/lar/LegalPage";
import { CARD_EXTRA_PCT, cancelRules, DEMAND, FEE } from "@/lib/rules";
import { COMPANY_ADDRESS, COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { MAX_PER_CLIENT_WEEK, PLAN_PRICE, formatBRL } from "@/lib/model";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/termos")({ component: Termos });

function Termos() {
  const pay = usePayTexts();
  const { promoCap, promoBonus, trialDays, referralTrialDays, referralCash, feeAgency, feeBusiness, bizFree, bizPlan, bizRental, bizOffice, bizTrialDays } = useAppSettings();
  usePageMeta(SITE_PAGES.termos);
  const price = formatBRL(PLAN_PRICE);
  return (
    <LegalPage title="Termos de uso">
      <div className="mt-6 rounded-2xl border-2 border-primary bg-brand-pale p-5">
        <p className="mt-0 font-extrabold">Resumo em palavras simples</p>
        <ul>
          <li>O Lustrei é um aplicativo que aproxima clientes e diaristas. Nós não fazemos faxina, não contratamos diaristas e não somos empregadores de ninguém.</li>
          <li>A diarista é profissional autônoma: escolhe os pedidos, define o preço e não tem vínculo de emprego com o Lustrei, com a cliente ou com o condomínio.</li>
          <li>Pedir faxina é grátis para a cliente, para qualquer dia, inclusive hoje e amanhã. Ela escolhe a diarista ou pede para o Lustrei escolher (seção 4). Empresas pagam um plano por mês ou uma taxa por limpeza (seção 12).</li>
          <li>A diarista paga o plano de {price} por mês e pode cancelar quando quiser. Na faxina paga ao Lustrei, a taxa é de {FEE.basePct}%, já descontada do que ela recebe. Na faxina paga direto a ela, não há comissão (seção 5).</li>
          <li>A tela mostra, antes de fechar, se a faxina é paga ao Lustrei ou direto à diarista. Paga ao Lustrei, o valor é final, a diarista só recebe depois da faxina, se ela faltar devolvemos tudo, e quem desiste perto da hora pode ter um custo (seção 5).</li>
          <li>O Lustrei não responde por furto, dano ou acidente durante a faxina. Esses assuntos são resolvidos entre as duas partes, e nós ajudamos com as informações que tivermos.</li>
          <li>Indicações dão prêmios com regras e prazos descritos abaixo. Fraude cancela o prêmio e a conta.</li>
        </ul>
        <p>Este resumo não substitui o texto completo, que é o que vale.</p>
      </div>

      <h2 id="quem-somos">1. Quem somos e quem usa</h2>
      <p>
        O Lustrei (lustrei.com.br e aplicativo) é oferecido por {COMPANY_NAME}
        {COMPANY_DOC ? `, ${COMPANY_DOC}` : ""}
        {COMPANY_ADDRESS ? `, com endereço em ${COMPANY_ADDRESS}` : ""}. Contato: {SUPPORT_EMAIL}. Nestes termos:
      </p>
      <ul>
        <li><strong>Diarista</strong> é a profissional autônoma que se cadastra para receber pedidos de faxina e organizar o próprio trabalho.</li>
        <li><strong>Cliente</strong> é quem pede faxina para a própria casa, inclusive o morador que pede pela página de um condomínio.</li>
        <li><strong>Empresa</strong> é quem pede faxina para um negócio: imóvel de temporada, escritório, consultório, loja ou imóveis de uma imobiliária. Tudo o que estes termos dizem da cliente vale para a empresa, e a seção 12 traz as regras próprias dela.</li>
        <li><strong>Parceiro</strong> é a empresa (condomínio, administradora, imobiliária, construtora, curso, associação, loja ou outra) aprovada no programa de empresas parceiras.</li>
        <li><strong>Usuário</strong> é qualquer pessoa que use o Lustrei. Ao criar conta, pedir faxina ou se cadastrar como parceiro, o usuário aceita estes termos e a <Link to="/privacidade">política de privacidade</Link>.</li>
      </ul>
      <p>Para usar o Lustrei é preciso ter 18 anos ou mais e informar dados verdadeiros. O trabalho doméstico de menores de 18 anos é proibido por lei, e contas de menores serão encerradas.</p>

      <h2 id="o-que-fazemos">2. O que o Lustrei faz e o que não faz</h2>
      <p>
        O Lustrei é uma plataforma de tecnologia. Ela mostra pedidos de faxina às diaristas, mostra as respostas às clientes e oferece ferramentas de agenda, cadastro de clientes e cobrança por Pix para
        as diaristas. <strong>O Lustrei não presta serviço de limpeza, não é agência de empregos, não é empregador e não é parte do acordo entre cliente e diarista.</strong>
      </p>
      <p>
        O Lustrei não garante que um pedido terá respostas, que uma diarista vai comparecer, nem a qualidade, nem o resultado de nenhuma faxina. As avaliações, os selos e as estrelas refletem a
        opinião de outros usuários e o uso do app; não são certificação nem garantia do Lustrei.
      </p>

      <h2 id="sem-vinculo">3. Sem vínculo de emprego ou de trabalho</h2>
      <ul>
        <li>
          A diarista trabalha por conta própria. Ela decide se responde ou não a cada pedido, quais dias e horários atende, quais bairros e serviços oferece e o preço que cobra (respeitado o preço mínimo
          publicado no app). Não há exclusividade, jornada, metas, ordens ou subordinação ao Lustrei.
        </li>
        <li>
          Não existe vínculo de emprego, de trabalho, de sociedade, de representação ou de agência entre a diarista e o Lustrei, nem entre a diarista e o parceiro (condomínio, administradora ou outra
          empresa). O plano mensal é a contratação de um serviço de tecnologia pela diarista; o Lustrei não paga salário nem remuneração pelas faxinas.
        </li>
        <li>
          Entre diarista e cliente, o Lustrei limita a {MAX_PER_CLIENT_WEEK} faxinas por semana (de segunda a domingo) para a mesma cliente, porque o trabalho doméstico por mais de dois dias por semana para a
          mesma pessoa ou família pode caracterizar vínculo de emprego doméstico (Lei Complementar 150/2015). Se cliente e diarista combinarem por fora do app uma frequência maior, a relação passa a ser
          responsabilidade exclusiva delas, inclusive as obrigações trabalhistas e previdenciárias que a lei impuser.
        </li>
        <li>
          A diarista é responsável pelos próprios tributos e contribuições, como o INSS. Recomendamos que se formalize, por exemplo como MEI, para ter acesso a aposentadoria e auxílio em caso de
          doença ou acidente.
        </li>
        <li>
          <strong>Comprovante de trabalho:</strong> a diarista pode gerar um PDF com as faxinas que ela marcou como pagas. Os valores são informados por ela, e as faxinas que ela mesma anotou aparecem separadas. O
          Lustrei não confere cada pagamento. O papel não é holerite, recibo, nota fiscal, declaração de imposto nem prova de vínculo, e a diarista responde pela verdade do que marcou.
        </li>
        <li>Os prêmios de indicação (seção 8) são bonificação por divulgação, pagos uma vez por colega indicada, e não são salário, comissão por faxina nem remuneração por trabalho.</li>
      </ul>

      <h2 id="pedidos">4. Como funcionam os pedidos</h2>
      <ul>
        <li>A cliente solicita a faxina informando o tipo de faxina, o dia, o horário, a cidade e o bairro. A solicitação fica aberta por até 24 horas ou até o dia da faxina. Se já houver diarista
          disponível e a cliente ainda não tiver escolhido, o prazo aumenta sozinho, no máximo até a véspera da faxina. No pedido para o mesmo dia, o prazo vai até pouco antes do horário marcado.</li>
        <li>As diaristas com plano ativo, que atendem aquela cidade, fazem aquele tipo de faxina e estão livres naquele dia podem responder com o preço delas. A cliente vê as respostas, com as avaliações, e escolhe uma, ou deixa a escolha com o Lustrei.</li>
        <li>
          <strong>O Lustrei escolhe por mim:</strong> é grátis e só funciona se a cliente pedir. Ela diz até quanto quer pagar, e o sistema escolhe entre as diaristas disponíveis que cabem nesse valor, nesta
          ordem: a nota nas avaliações, a quantidade de faxinas já feitas pelo Lustrei e o preço. Quem ainda tem poucas avaliações parte de uma nota média, para ter chance igual. O sistema espera até 1 hora depois do
          primeiro preço, em faxinas para hoje ou amanhã, ou até 6 horas, nos outros dias. Depois de escolher, avisa a cliente com o nome, o preço e o perfil da diarista. Ela tem até 1 hora para trocar ou voltar a escolher
          sozinha. Se não trocar, a faxina fica marcada, como se ela mesma tivesse escolhido. Quando a hora da faxina está perto, esses prazos são menores, e a hora certa aparece no aviso e no pedido. O valor máximo
          da cliente não é mostrado às diaristas. A escolha segue só essas regras: não é uma garantia sobre o serviço nem uma recomendação pessoal, e o que está nas seções 2, 3 e 6 continua valendo. Quem quiser entender ou rever uma
          escolha pode escrever para {SUPPORT_EMAIL}.
        </li>
        <li>Cada tipo de faxina tem um preço mínimo publicado no app. Nenhuma diarista pode responder com preço abaixo dele.</li>
        <li>Telefone e endereço da cliente só aparecem para a diarista escolhida. A cliente pode cancelar o pedido enquanto ele estiver aberto.</li>
        <li>
          Diaristas podem se adicionar como amigas da faxina e indicar uma solicitação ou passar uma faxina confirmada para a amiga. A faxina só muda de diarista quando a amiga aceita, com o mesmo dia,
          horário e valor, e a cliente vê no pedido quem vai fazer. O limite semanal por cliente vale também para a amiga.
        </li>
        <li>
          Cancelamentos e remarcações de uma faxina já combinada são acertados entre cliente e diarista, com o máximo de antecedência possível. O Lustrei não cobra multa de nenhuma das partes, mas
          faltas sem aviso e cancelamentos repetidos podem levar às medidas da seção 11.
        </li>
        <li>
          No dia da faxina, a diarista toca em "Cheguei". Se isso não acontecer até 15 minutos depois do horário, o Lustrei pergunta à cliente se ela chegou e avisa a diarista. Passados 30 minutos do
          horário sem a diarista chegar, a cliente pode chamar outra diarista ou mudar o dia, e a faxina conta como falta para quem não foi. O Lustrei procura outra diarista na hora. Se nenhuma puder
          no mesmo dia, a cliente escolhe outro dia e a procura continua até outra diarista aceitar ou a cliente cancelar o pedido, sem custo.
        </li>
        <li>
          A cliente pode contar o que precisa com as próprias palavras, e um programa de inteligência artificial preenche o pedido. Ele só preenche: não define preço, não escolhe diarista e não envia nada.
          Quem pede deve conferir tudo antes de enviar.
        </li>
        <li>
          <strong>Diarista fixa (disponível só enquanto a faxina é paga direto à diarista):</strong> depois de uma faxina feita, a cliente pode convidar a mesma diarista para toda semana ou a cada 15 dias, pelo valor da última faxina. A diarista aceita ou recusa
          livremente. Se aceitar, o Lustrei marca as datas das próximas semanas na agenda dela, e cada data é uma faxina separada, com as mesmas regras das outras. A cliente pode pular um dia até dois dias
          antes, e as duas podem parar quando quiserem, sem multa. Se a cliente parar, as faxinas de hoje e de amanhã continuam marcadas; se a diarista parar, continuam as dos próximos 7 dias. Se a diarista
          não puder ir num dia, a cliente pode pedir outra. Ser fixa não cria exclusividade, garantia de quantidade de faxinas nem vínculo de emprego (seção 3), e o limite semanal por cliente continua valendo.
        </li>
        <li>
          <strong>Combinado da casa:</strong> a cliente pode escrever o que fazer em cada cômodo, os cuidados da casa e como entrar. A lista fica guardada para as próximas faxinas e aparece só para a diarista
          escolhida; o modo de entrar, só da véspera até o dia. O combinado organiza a faxina que já foi pedida: tarefa a mais deve ser combinada, com o preço, antes de ser feita. A diarista marca o que
          terminou, e essa marcação é uma informação dela, não uma conferência do Lustrei.
        </li>
        <li>
          <strong>Fotos do antes e depois:</strong> só existem se a cliente permitir, e a diarista manda se quiser. Devem mostrar apenas o que foi limpo, sem pessoas, documentos ou objetos de valor. Só a cliente e
          a diarista daquela faxina veem, e não podem publicar nem repassar sem a autorização da outra. Qualquer uma pode apagar, e elas são apagadas depois de 30 dias.
        </li>
        <li>
          <strong>Faxina na casa de outra pessoa:</strong> a cliente pode pedir para a casa dos pais ou de outra pessoa. Quem pede é a cliente: ela paga a diarista e responde pelo combinado. Ela deve ter a
          autorização de quem vai receber e avisar essa pessoa de que passou o nome e o telefone dela. Os avisos de chegada e de fim dependem de a diarista marcar no app.
        </li>
        <li>
          <strong>Dia livre:</strong> a diarista pode avisar que está livre num dia. O Lustrei manda o aviso às clientes da região que escolheram receber, e elas desligam quando quiserem. O aviso não garante que
          alguém vai pedir nem que a diarista ainda estará livre.
        </li>
        <li>
          <strong>Referências:</strong> a diarista só pode pedir referência a quem já foi cliente dela de verdade. Referência falsa, combinada ou dada pela própria diarista é apagada e pode levar às medidas da seção 11.
        </li>
        <li>Depois da faxina, a cliente pode avaliar a diarista e a diarista pode avaliar a cliente. A avaliação da cliente só aparece para diaristas que recebem pedidos dela e para a própria cliente.</li>
      </ul>

      <h2 id="pagamento-faxina">5. Pagamento das faxinas</h2>
      <p>
        Há duas formas de pagar uma faxina. O Lustrei define qual vale para as faxinas novas e pode trocar a qualquer momento. A tela mostra a forma antes de a diarista mandar o preço e antes de a cliente fechar. Cada faxina segue até o
        fim a forma em que foi fechada. <strong>{pay.now}</strong>
      </p>
      <h3>5.1. Pago ao Lustrei</h3>
      <p>
        A cliente paga no Pix ou no cartão, por meio do Stripe. O Lustrei recebe o pagamento em nome da diarista, desconta a taxa e repassa o restante a ela depois da faxina.
      </p>
      <ul>
        <li><strong>Quando se paga:</strong> a cliente paga o valor inteiro ao escolher a diarista. A faxina só fica marcada depois do pagamento. Na reserva com preço fechado, ela paga antes.</li>
        <li>
          <strong>Reserva com preço fechado (Faxina express):</strong> em alguns dias, a cliente pode pagar no Pix um preço fechado antes de haver diarista. O valor é do Lustrei para aquela casa e aquele dia, sem acréscimos. Depois do pagamento, o Lustrei tem 2 horas para
          confirmar uma diarista. A primeira que aceitar o valor e o horário fica com a faxina. Se nenhuma aceitar nesse prazo, ou se a cliente cancelar antes da confirmação, devolvemos tudo em até 3 dias úteis. Depois da confirmação, valem as mesmas regras das outras faxinas pagas ao Lustrei.
        </li>
        <li>
          <strong>Valor final:</strong> o valor aparece antes de pagar e não muda depois, nem para mais, nem para menos. Ele é o preço da diarista, com acréscimo de {DEMAND.todayPct}% no pedido feito para o mesmo dia e de{" "}
          {DEMAND.tomorrowPct}% no pedido feito para o dia seguinte, sábado ou domingo (vale o maior, sem somar). O dia do pedido é o que conta, e não o dia do pagamento. No cartão, são mais {CARD_EXTRA_PCT}%, já no total mostrado.
        </li>
        <li>
          <strong>Taxa do Lustrei:</strong> {FEE.basePct}% do preço da diarista; {FEE.ownClientPct}% se a cliente pediu pela página dela; {FEE.premiumPct}% na faxina premium. Do acréscimo pelo dia, metade é da diarista. Antes de
          mandar o preço, ela vê quanto a cliente paga e quanto ela recebe.
        </li>
        <li>
          <strong>Quando a diarista recebe:</strong> por Pix, na chave do perfil dela. Se a cliente pagou no Pix, em até 3 dias úteis depois da faxina. Se pagou no cartão, cerca de 30 dias depois do pagamento, quando a operadora libera o dinheiro, e nunca antes da faxina. A data prevista aparece na tela da faxina.
        </li>
        <li>
          <strong>Proibido cobrar por fora:</strong> a diarista não pode pedir à cliente nenhum valor além do que foi pago, nem combinar o pagamento fora do Lustrei. A cliente que for cobrada não deve pagar e pode avisar na tela da
          faxina. O repasse fica parado até a equipe ouvir as duas partes. Se a cobrança se confirmar, o Lustrei pode devolver à cliente, com esse repasse, o que ela pagou a mais, e suspender ou encerrar a conta da diarista (seção 11). O mesmo vale
          para a cliente que propuser pagar por fora.
        </li>
        <li><strong>Diarista faltou ou desistiu:</strong> devolvemos à cliente tudo o que ela pagou. Ela deve avisar no app em até 24 horas depois do fim da faxina, porque depois disso o valor é repassado à diarista.</li>
        <li>
          <strong>Cliente desistiu:</strong>
          <ul>
            {cancelRules().map((rule) => (
              <li key={rule.when}>
                {rule.when}: {rule.pays.charAt(0).toLowerCase() + rule.pays.slice(1)}.
              </li>
            ))}
          </ul>
          O valor que fica é dividido entre a diarista, que reservou o dia, e a taxa do Lustrei, na mesma proporção da faxina.
        </li>
        <li><strong>Devolução:</strong> volta pelo mesmo meio do pagamento. No Pix, costuma cair no mesmo dia. No cartão, aparece em até duas faturas. Se o meio original não aceitar, combinamos um Pix com a cliente.</li>
      </ul>
      <h3>5.2. Pago direto à diarista</h3>
      <p>
        A cliente paga à diarista depois da faxina, por Pix para a chave informada por ela ou pelo meio que as duas combinarem. Nesse caso o Lustrei não recebe, não guarda e não repassa o dinheiro, não cobra comissão sobre ele e não responde
        por atraso, falta de pagamento, valor diferente do combinado, Pix enviado para chave errada ou devolução entre as partes.
      </p>
      <p>
        Vale sempre para as clientes que a diarista mesma anota na agenda dela e para as faxinas marcadas antes de 30 de dezembro de 2026.
      </p>
      <p>Nada nesta seção tira direitos que a lei dá ao consumidor.</p>

      <h2 id="seguranca">6. Segurança, furto, danos e acidentes</h2>
      <ul>
        <li>
          O Lustrei não faz verificação de antecedentes criminais, não confere documentos de todas as diaristas e clientes e não acompanha a faxina. As informações do perfil são dadas pelo próprio usuário.
        </li>
        <li>
          <strong>O Lustrei não responde por furto, roubo, perda, quebra ou dano a objetos, imóveis ou animais, nem por lesão, acidente, doença ou qualquer outro fato ocorrido antes, durante ou depois da
          faxina</strong>, que acontece fora da plataforma e sob responsabilidade de quem a combinou. Esses fatos devem ser resolvidos entre cliente e diarista e, quando for o caso, com as autoridades.
        </li>
        <li>
          Recomendações à cliente: guardar dinheiro, joias, documentos e objetos de valor; acompanhar a primeira faxina; combinar antes o que pode ser limpo e com quais produtos; informar riscos da casa
          (animais, produtos perigosos, instalações elétricas, trabalho em altura). Recomendações à diarista: recusar tarefas arriscadas, usar equipamento de proteção e não aceitar trabalho em altura sem
          segurança.
        </li>
        <li>
          Se houver um problema grave, avise o Lustrei pelo {SUPPORT_EMAIL}. Podemos suspender ou encerrar contas, guardar registros e, quando a lei exigir ou houver ordem de autoridade, fornecer os
          dados que tivermos às partes envolvidas, à polícia ou à Justiça.
        </li>
        <li>
          <strong>Pessoa de confiança e pedido de ajuda:</strong> a diarista pode escolher alguém para acompanhar as faxinas do dia e tocar em "Preciso de ajuda". O botão avisa a equipe do Lustrei e essa pessoa,
          depende de internet e não aciona a polícia nem o socorro. <strong>O Lustrei não é serviço de emergência.</strong> Em perigo, ligue 190 (polícia) ou 192 (SAMU).
        </li>
        <li>Nada nesta seção exclui a responsabilidade do Lustrei por falha do próprio aplicativo, na forma do Código de Defesa do Consumidor.</li>
      </ul>

      <h2 id="plano">7. Plano da diarista, teste grátis, garantia, cancelamento e reembolso</h2>
      <ul>
        <li>
          <strong>Teste grátis:</strong> os primeiros {trialDays} dias são grátis e não exigem cartão. Quem entra pelo convite de uma colega ou pelo link de um parceiro tem {referralTrialDays} dias grátis.
          O número de dias é o informado no app no momento do cadastro.
        </li>
        <li>
          <strong>Pré-lançamento:</strong> em cidades onde o Lustrei ainda não fez a abertura oficial, a diarista pode se cadastrar antes, e os pedidos podem começar antes em alguns bairros ou na cidade toda, como informado no app. Quem se cadastra antes
          da abertura é Diarista Fundadora: recebe o selo de Fundadora na abertura e dias grátis, na quantidade informada no app. Esses dias só começam a contar quando a diarista responde ao primeiro pedido com o seu preço ou fecha a primeira faxina pelo Lustrei. Ela é
          avisada por e-mail da data em que terminam. Até eles começarem, nada é cobrado. Se a abertura oficial acontecer antes, contam a partir da abertura. Clientes de bairros ainda não atendidos podem entrar numa lista de espera.
        </li>
        <li>
          <strong>Preço:</strong> depois do teste, o plano custa {price} por mês, pago pelo nosso parceiro de pagamentos (Stripe): no cartão, renovado todo mês automaticamente, ou com Pix, um mês por vez
          (cada Pix vale um mês contado do fim do período já pago e não renova sozinho). Além do plano, a diarista só paga a taxa das faxinas pagas ao Lustrei (seção 5); o que clientes e empresas pagam ao Lustrei está na seção 12 e não sai do valor da faxina. Mudanças no preço do plano
          são avisadas com pelo menos 30 dias de antecedência e valem a partir da cobrança seguinte.
        </li>
        <li>
          <strong>Atraso:</strong> se a cobrança falhar, o Stripe tenta de novo nos dias seguintes. Enquanto o plano estiver vencido, a diarista não responde pedidos, não aparece para as clientes e sai dos
          grupos de prédio (seção 10). Os dados continuam guardados.
        </li>
        <li>
          <strong>Garantia do primeiro mês:</strong> se, durante o primeiro mês pago, nenhum pedido de faxina chegar para a diarista (pedidos na cidade dela, de um tipo de faxina que ela marcou que faz),
          devolvemos a primeira mensalidade pelo mesmo meio de pagamento, sem ela precisar pedir. A garantia vale uma vez por pessoa e só para mensalidade paga em dinheiro, não para mês pago com crédito
          de indicação.
        </li>
        <li>
          <strong>Direito de arrependimento:</strong> como a contratação é feita pela internet, a diarista pode desistir em até 7 dias do primeiro pagamento e receber de volta o valor integral (Código de
          Defesa do Consumidor, art. 49). Basta pedir pelo {SUPPORT_EMAIL} ou pelo WhatsApp de ajuda.
        </li>
        <li>
          <strong>Cancelamento:</strong> a diarista pode cancelar a qualquer momento pelo app, sem multa. O acesso continua até o fim do período já pago. Fora a garantia, o arrependimento e os casos em
          que a lei exigir, não há reembolso proporcional de mês iniciado.
        </li>
        <li>
          <strong>Contestação de cobrança:</strong> contestar no banco ou no cartão uma mensalidade que foi usada, sem antes falar com o Lustrei, pode levar à suspensão da conta. Fale primeiro com a gente:
          resolvemos rápido.
        </li>
        <li>
          <strong>Dias grátis dados pelo Lustrei</strong> (cortesia, campanhas, compensação) valem pelo prazo informado, não podem ser trocados por dinheiro e não geram reembolso.
        </li>
      </ul>

      <h2 id="indicacao">8. Indicação de colegas diaristas</h2>
      <ul>
        <li>Cada diarista tem um link de convite. A colega que criar a conta por ele ganha {referralTrialDays} dias grátis.</li>
        <li>
          Quando a colega indicada pagar a primeira mensalidade em dinheiro, quem indicou ganha um prêmio, à escolha feita no app antes desse pagamento: <strong>1 mês grátis</strong> (crédito de {price}{" "}
          descontado da próxima mensalidade) ou <strong>{formatBRL(referralCash)} no Pix</strong>. Sem escolha, vale o mês grátis. O valor do prêmio em Pix é o vigente no dia em que a colega pagou.
        </li>
        <li>
          O prêmio em Pix fica em espera até o fim da garantia do primeiro mês da colega e é liberado se ela não pediu a devolução da garantia e se tiver atividade no app (respondeu
          algum pedido ou registrou alguma faxina). Se a colega pedir a devolução, o prêmio é cancelado. Se não houver atividade em até 60 dias depois do fim da garantia, também.
        </li>
        <li>
          Os prêmios liberados são pagos por Pix no fechamento de cada mês, na chave Pix cadastrada no perfil de quem indicou. Sem chave cadastrada, o valor fica guardado até ela ser informada. Chave errada
          informada pela diarista é responsabilidade dela.
        </li>
        <li>Não há limite de indicações. Cada colega gera um prêmio uma única vez.</li>
        <li>
          <strong>Promoção Indique 5:</strong> vale só para colegas que criarem a conta pelo convite enquanto a promoção aparecer como ativa na tela "Convidar colega". Nela, a colega conta quando pagar a{" "}
          <strong>segunda</strong> mensalidade e tiver atividade no app. Quem escolheu o Pix ganha, além do prêmio de cada colega, um bônus de {formatBRL(promoBonus)} na 3ª e outro na 5ª colega que contar, e a
          contagem recomeça a cada 5. O bônus da 5ª sai no máximo uma vez por mês: se completar outra vez no mesmo mês, ele é liberado no mês seguinte. O prêmio em mês grátis não soma para o bônus. Só vale a
          indicação direta: ninguém ganha pelas indicadas das indicadas.
        </li>
        <li>
          A colega só pode ter uma origem: vale o último link de convite ou de parceiro usado antes de criar a conta. Colega que chegou pelo link de um parceiro não gera prêmio de indicação, e vice-versa.
          Só valem contas novas, de pessoas diferentes.
        </li>
        <li>
          <strong>Fraude:</strong> indicar a si mesma, criar contas falsas ou de terceiros sem o conhecimento deles, pagar a mensalidade de outra pessoa para gerar prêmio, usar o mesmo cartão, telefone
          ou aparelho em várias contas, oferecer dinheiro para alguém se cadastrar ou divulgar o link com informações falsas cancela os prêmios em espera ou já liberados, permite cobrar de volta prêmios
          pagos e pode levar ao encerramento das contas. Indicações acima de 5 colegas pagantes no mesmo mês podem passar por conferência antes do pagamento.
        </li>
        <li>
          O Lustrei pode mudar o valor dos prêmios ou encerrar o programa a qualquer momento, avisando no app. Prêmios de colegas que já pagaram antes da mudança seguem a regra anterior.
        </li>
        <li>Quem recebe os prêmios é responsável por declarar esses valores, quando a lei exigir.</li>
      </ul>

      <h3 id="promo-clientes">8.1 Cliente indica cliente</h3>
      <ul>
        <li>Vale enquanto a promoção aparecer no app. Não há sorteio nem disputa: ganha quem cumprir as regras, até o limite do mês.</li>
        <li>
          Quem já teve uma faxina feita pelo Lustrei pode mandar seu link. A amiga que fizer o primeiro pedido por ele ganha um desconto, no valor mostrado no app, na primeira faxina, por 60 dias. Quando a faxina
          dela for feita e marcada como paga, quem indicou ganha um desconto de mesmo valor na próxima, por 90 dias.
        </li>
        <li>Cada desconto vale em uma faxina, não soma com outro na mesma faxina, não vira dinheiro e está ligado ao celular usado no pedido. Não vale para empresas.</li>
        <li>A cliente paga à diarista o valor com desconto, e o Lustrei completa a diferença no Pix da diarista. A diarista não perde nada.</li>
        <li>A amiga precisa ser cliente nova, outra pessoa e de outra casa. Se a faxina não acontecer, o desconto volta para ela usar em outra.</li>
        <li>Descontos novos e meses grátis do repasse (8.2) dividem um limite de {formatBRL(promoCap)} por mês. Se ele acabar, novos convites não dão desconto até o mês virar. O que já foi confirmado no app continua valendo.</li>
      </ul>

      <h3 id="promo-repasse">8.2 Repasse de clientes entre diaristas</h3>
      <ul>
        <li>
          Vale enquanto a promoção aparecer no app. A diarista que passar para uma amiga da faxina uma faxina de cliente própria, anotada na agenda com o celular da cliente, soma 1 ponto quando a amiga fizer a
          faxina e marcar como paga. A cada 3 pontos, ganha 1 mês grátis.
        </li>
        <li>Só conta cliente que ainda não tinha pedido pelo Lustrei, uma vez por cliente. Faxina que veio de um pedido do app não conta.</li>
        <li>A diarista precisa combinar antes com a cliente que outra pessoa vai no lugar dela e que os dados serão passados à amiga.</li>
        <li>A equipe confere antes de dar o mês grátis. Se o limite do mês (8.1) acabar, o prêmio fica guardado e é dado quando houver espaço, pela ordem.</li>
        <li>O mês grátis entra como 30 dias a mais no plano ou, para quem paga no cartão, como desconto na próxima mensalidade.</li>
      </ul>
      <p>As regras de fraude e de mudança do programa da seção 8 valem também para 8.1 e 8.2.</p>

      <h2 id="parceiros">9. Empresas parceiras (condomínios, imobiliárias e outras)</h2>
      <ul>
        <li>
          A empresa se cadastra em /parceiro e só passa a participar depois de aprovada pelo Lustrei. O Lustrei pode recusar, pausar ou encerrar um parceiro a qualquer momento, em especial por
          descumprimento destas regras.
        </li>
        <li>
          O parceiro recebe um link para indicar diaristas. Quando uma diarista que criou a conta por esse link paga a primeira mensalidade em dinheiro, o parceiro ganha uma parte dela: 50% da primeira
          mensalidade e 100% a partir da 10ª diarista pagante, salvo outra porcentagem combinada por escrito e mostrada no painel do parceiro. O valor é pago uma vez por diarista.
        </li>
        <li>
          O valor é liberado depois do fim da garantia do primeiro mês da diarista, se ela não pediu devolução e tiver atividade no app. Sem atividade em até 60 dias depois disso, o valor é cancelado. O
          Pix é feito no dia 5 de cada mês, na chave cadastrada pelo parceiro, quando o total liberado chega a R$ 50; abaixo disso, o saldo acumula para o mês seguinte.
        </li>
        <li>
          Vale o último link usado pela diarista antes de criar a conta. Não é permitido o parceiro, seus sócios ou funcionários se cadastrarem como diarista pelo próprio link, oferecer dinheiro ou
          vantagem para alguém se cadastrar, cobrar das diaristas ou dos moradores pelo acesso ao Lustrei, nem divulgar informações falsas sobre o Lustrei. Nesses casos os valores são cancelados.
        </li>
        <li>
          O parceiro é responsável pelos tributos sobre os valores que recebe e, quando a lei exigir, pela emissão de nota fiscal ou recibo. Não existe vínculo de emprego, sociedade, representação
          comercial ou exclusividade entre o parceiro e o Lustrei.
        </li>
        <li>
          <strong>Página dos moradores:</strong> o parceiro pode ligar uma página (/c/código) em que os moradores pedem faxina e veem as diaristas do bairro e do grupo do prédio. O parceiro apenas divulga
          a página: <strong>não contrata, não indica pessoalmente, não fiscaliza, não aprova e não responde pelas diaristas nem pelas faxinas</strong>, que são combinadas entre o morador e a diarista
          nos termos das seções 2 a 6. O selo do parceiro na página não é garantia da empresa sobre as diaristas.
        </li>
        <li>O parceiro pode desligar a página dos moradores ou sair do programa quando quiser, pelo painel ou pelo {SUPPORT_EMAIL}. Valores já liberados continuam devidos.</li>
      </ul>

      <h2 id="grupo-predio">10. Grupo de diaristas do prédio</h2>
      <ul>
        <li>
          Prédios com página dos moradores têm um grupo de diaristas com número limitado de vagas. Qualquer diarista com plano ativo que atende o bairro do prédio pode entrar numa vaga livre, por ordem de
          chegada, pelo app. O síndico, a administradora e o parceiro não aprovam nem recusam diaristas.
        </li>
        <li>
          As diaristas do grupo aparecem na página dos moradores com o primeiro nome, as avaliações e os dias livres. Pedidos feitos pela página dos moradores vão primeiro, por até 30 minutos, só para
          as diaristas do grupo que estão livres naquele dia; depois, para as demais diaristas da região. Essa prioridade não garante nenhum pedido nem quantidade de faxinas.
        </li>
        <li>
          Fazer parte do grupo não cria vínculo com o prédio, com o condomínio, com a administradora nem com os moradores, e não dá direito a exclusividade. Cada faxina continua sendo combinada entre o
          morador e a diarista.
        </li>
        <li>
          A diarista pode sair do grupo quando quiser. Ela sai automaticamente se o plano vencer. O Lustrei pode removê-la a qualquer momento por faltas, reclamações de moradores, avaliações ruins,
          descumprimento destes termos ou outro motivo relevante, e pode impedir que ela volte ao mesmo prédio.
        </li>
        <li>O Lustrei pode mudar o número de vagas de cada prédio.</li>
      </ul>

      <h2 id="conteudo">11. Uso proibido, avaliações e suspensão</h2>
      <p>
        Não é permitido: enganar clientes ou diaristas; publicar pedidos falsos; responder pedidos que não pretende cumprir; faltar sem aviso; anunciar serviços que não presta; combinar preços entre
        diaristas; discriminar ou assediar qualquer pessoa; publicar avaliações falsas ou ofensivas; enviar mensagens em massa não solicitadas; usar os dados de outras pessoas para outros fins; tentar
        acessar contas alheias ou prejudicar o funcionamento do serviço.
      </p>
      <p>
        O <Link to="/codigo-de-conduta">código de conduta</Link> detalha o que não pode e faz parte destes termos. Clientes e diaristas podem denunciar e bloquear outras pessoas pelo botão Denunciar ou bloquear. O bloqueio
        impede novos pedidos e respostas entre as duas pessoas, mas não desmarca uma faxina já combinada. Denúncia falsa, feita para prejudicar alguém, também é proibida.
      </p>
      <p>
        O Lustrei pode remover avaliações falsas, ofensivas ou sem relação com a faxina, e pode advertir, limitar, suspender ou encerrar contas que descumprirem estes termos, inclusive tirando a diarista
        dos grupos de prédio. Nos casos graves a medida pode ser imediata. Quem discordar pode pedir revisão pelo {SUPPORT_EMAIL}.
      </p>

      <h2 id="pagos">12. Serviços pagos por clientes e empresas</h2>
      <ul>
        <li>
          Pedir faxina para a própria casa ou para a casa de alguém é grátis, em qualquer dia. O Lustrei cobra de clientes e empresas só o que está nesta seção. São serviços de tecnologia, para encontrar e organizar as
          diaristas. <strong>Nenhum desses valores inclui a faxina</strong>, que é paga à parte, na forma da seção 5.
        </li>
        <li>
          <strong>Empresas:</strong> {feeBusiness > 0 ? `imóvel de temporada, escritório, consultório e loja pagam uma taxa de ${formatBRL(feeBusiness)} por faxina` : "imóvel de temporada, escritório, consultório e loja podem ter uma taxa por faxina"}.{" "}
          {feeAgency > 0 ? `Imobiliária paga ${formatBRL(feeAgency)} por limpeza` : "Imobiliária pode ter uma taxa por limpeza"}. Não há mensalidade obrigatória. O valor aparece antes de enviar o pedido e só é pago quando a empresa escolhe a
          diarista. A diarista fixa (seção 4) não está incluída para empresas que pagam por faxina.
        </li>
        {bizFree > 0 ? (
          <li>
            <strong>Sem taxa no começo:</strong> {bizFree === 1 ? "a primeira faxina de cada empresa é" : `as ${bizFree} primeiras faxinas de cada empresa são`} sem taxa. Se houver mais de um pedido aberto, vale para o que for fechado primeiro. A faxina
            que não aconteceu não conta. Contas com o mesmo celular, CPF ou CNPJ são a mesma empresa.
          </li>
        ) : null}
        {bizPlan ? (
          <li>
            <strong>Plano por mês, se a empresa quiser:</strong> {formatBRL(bizRental)} por mês por imóvel de temporada cadastrado, ou {formatBRL(bizOffice)} por mês para escritório, consultório ou loja, com quantos locais precisar, até o
            limite do app. Com o plano em dia, não há taxa por faxina.{bizTrialDays > 0 ? ` Empresas novas usam ${bizTrialDays} dias grátis.` : ""} Imóvel incluído ou retirado muda o valor a partir do próximo pagamento.
          </li>
        ) : null}
        <li>
          <strong>Pagamento:</strong> pelo Stripe, no cartão ou no Pix, uma vez por pedido.{bizPlan ? " O plano no cartão renova sozinho todo mês, até ser cancelado. No Pix, cada pagamento do plano vale um mês e não renova sozinho. Se o plano não for pago, a empresa volta a pagar por faxina." : ""}
        </li>
        <li>
          <strong>Devolução da taxa:</strong> devolvemos o valor inteiro da taxa, pelo mesmo meio de pagamento e sem precisar pedir, se o pedido for cancelado ou se a faxina não acontecer. Se a diarista faltar e outra fizer a
          faxina, a taxa não é cobrada de novo nem devolvida. No Pix, a devolução costuma cair no mesmo dia; no cartão, pode aparecer em até duas faturas.
        </li>
        <li>
          <strong>Desistência em 7 dias:</strong> quem contrata pela internet pode desistir em até 7 dias do pagamento e receber de volta o valor inteiro, enquanto a faxina não tiver acontecido.{bizPlan ? " No plano, vale em até 7 dias do primeiro pagamento." : ""} Basta pedir pelo {SUPPORT_EMAIL} ou pelo WhatsApp de ajuda.
        </li>
        {bizPlan ? (
          <li>
            <strong>Cancelamento do plano:</strong> a empresa cancela quando quiser, em Meu negócio, sem multa. O plano vale até o fim do mês já pago. Fora a desistência e os casos em que a lei exigir, não há devolução proporcional do mês
            iniciado.
          </li>
        ) : null}
        <li>
          <strong>Mudança de preço:</strong> a taxa é sempre a mostrada na hora de pedir. Mudança de preço não muda pedido já feito.{bizPlan ? " Mudança no plano é avisada com pelo menos 30 dias de antecedência e vale a partir da cobrança seguinte." : ""}
        </li>
        <li>
          <strong>Responsabilidades da empresa:</strong> ter autorização para mandar limpar o imóvel, informar endereço, acesso e riscos do local, oferecer condições seguras de trabalho e pagar a diarista pelo valor combinado.
          O limite de {MAX_PER_CLIENT_WEEK} faxinas por semana com a mesma diarista vale também para empresas (seção 3). O Lustrei não fornece mão de obra: a diarista não é empregada nem terceirizada do Lustrei, e
          valem para a empresa as mesmas regras das seções 2 a 6.
        </li>
      </ul>

      <h2 id="responsabilidade">13. Disponibilidade e limite de responsabilidade</h2>
      <p>
        Trabalhamos para manter o serviço no ar, mas podem acontecer interrupções, atrasos de avisos e falhas. Na medida permitida pela lei, a responsabilidade do Lustrei por danos ligados ao uso da
        plataforma fica limitada ao valor pago pelo usuário ao Lustrei nos 12 meses anteriores ao fato, e o Lustrei não responde por lucros que a diarista deixou de ter. Nada nestes termos limita
        direitos previstos no Código de Defesa do Consumidor.
      </p>

      <h2 id="dados">14. Dados pessoais</h2>
      <p>
        O tratamento de dados segue a Lei Geral de Proteção de Dados e está descrito na <Link to="/privacidade">política de privacidade</Link>. Quem recebe dados de outra pessoa pelo Lustrei (por
        exemplo, a diarista que recebe o endereço da cliente, ou o parceiro que vê o primeiro nome das diaristas) só pode usá-los para a faxina ou para o programa de parceiros.
      </p>

      <h2 id="encerramento">15. Encerramento da conta</h2>
      <p>
        A diarista pode excluir a conta a qualquer momento em Eu → Avisos, PIN e sair → Excluir minha conta; clientes, empresas e parceiros, pelo {SUPPORT_EMAIL}. O plano de empresa no cartão é cancelado junto com a conta. Isso apaga os dados como descrito na política de privacidade. Prêmios e
        valores de parceiro ainda em espera são cancelados com a exclusão da conta de quem receberia.
      </p>

      <h2 id="mudancas">16. Mudanças nestes termos e foro</h2>
      <p>
        Podemos atualizar estes termos. Mudanças importantes são avisadas no app ou por e-mail com antecedência razoável, e continuar usando o Lustrei depois do aviso significa aceitar a nova versão. Vale
        a lei brasileira. Fica eleito o foro do domicílio do consumidor; para parceiros que não sejam consumidores, o foro da sede do Lustrei.
      </p>
    </LegalPage>
  );
}
