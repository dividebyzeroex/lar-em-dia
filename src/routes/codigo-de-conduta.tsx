// O que não pode no Lustrei, para clientes e diaristas. A loja de aplicativos também pede esta página.
import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage } from "@/components/lar/LegalPage";
import { SUPPORT_EMAIL } from "@/lib/config";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/codigo-de-conduta")({ component: Conduta });

function Conduta() {
  usePageMeta(SITE_PAGES.conduta);
  return (
    <LegalPage title="Código de conduta">
      <p>Estas regras valem para todas as pessoas que usam o Lustrei: clientes, diaristas e empresas. Valem para tudo o que se escreve ou envia (nome, foto, recado, preço, avaliação) e para como as pessoas se tratam na faxina e no WhatsApp.</p>

      <h2>Não pode</h2>
      <ul>
        <li>
          <strong>Ofender ou ameaçar.</strong> Xingar, humilhar, intimidar ou perseguir alguém.
        </li>
        <li>
          <strong>Assediar.</strong> Cantada insistente, pedido de encontro, toque sem permissão, conversa ou foto sexual.
        </li>
        <li>
          <strong>Discriminar.</strong> Tratar mal ou recusar alguém por raça, cor, religião, origem, idade, deficiência, sexo, orientação sexual ou identidade de gênero.
        </li>
        <li>
          <strong>Publicar conteúdo proibido.</strong> Nudez, violência, apologia ao crime, drogas, armas ou qualquer conteúdo que envolva sexualmente crianças ou adolescentes.
        </li>
        <li>
          <strong>Enganar.</strong> Usar nome ou foto de outra pessoa, fazer pedido falso, inventar avaliação, cobrar por fora do combinado ou pedir senha, PIN ou dinheiro adiantado.
        </li>
        <li>
          <strong>Expor a vida dos outros.</strong> Divulgar telefone, endereço, fotos da casa ou da pessoa sem permissão.
        </li>
        <li>
          <strong>Pôr alguém em risco.</strong> Pedir serviço perigoso, chamar menor de 18 anos para trabalhar ou usar o Lustrei para qualquer coisa que não seja faxina.
        </li>
        <li>
          <strong>Fazer propaganda.</strong> Mandar mensagens em massa ou links que não têm a ver com a faxina.
        </li>
      </ul>

      <h2>Como denunciar</h2>
      <p>
        Toque em <strong>Denunciar ou bloquear</strong>. O botão aparece no pedido, na faxina, na ficha da cliente, na lista de amigas e na página da diarista. Marque o que aconteceu e, se quiser, conte com suas palavras. Também dá para escrever para {SUPPORT_EMAIL}.
      </p>
      <p>Não contamos para a pessoa quem denunciou. Se alguém estiver em perigo, ligue primeiro para o 190.</p>

      <h2>Como bloquear</h2>
      <p>
        No mesmo botão, escolha <strong>Só bloquear</strong>. As duas pessoas deixam de se ver no Lustrei: a diarista não recebe mais os pedidos da cliente, e a cliente não vê mais os preços da diarista. Quem foi bloqueado não é avisado. Uma faxina que já
        estava marcada continua marcada até alguém desmarcar. Você pode desbloquear quando quiser.
      </p>

      <h2>O que o Lustrei faz</h2>
      <ul>
        <li>Uma pessoa da nossa equipe lê cada denúncia.</li>
        <li>Podemos pedir mais informações, apagar o conteúdo, avisar a pessoa, suspender ou encerrar a conta.</li>
        <li>Nos casos graves, a suspensão é imediata. Quando a lei exige, avisamos as autoridades e guardamos os registros.</li>
        <li>
          Quem discordar pode pedir para revermos a decisão pelo {SUPPORT_EMAIL}.
        </li>
        <li>Denúncia falsa, feita para prejudicar alguém, também é contra estas regras.</li>
      </ul>
      <p>
        Este código faz parte dos <Link to="/termos">termos de uso</Link>.
      </p>
    </LegalPage>
  );
}
