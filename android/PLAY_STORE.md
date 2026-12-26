# Lustrei na Google Play

O app Android é o próprio site (https://lustrei.com.br) aberto em tela cheia, no formato
"Trusted Web Activity" do Google. Toda melhoria no site já vale para o app; só é preciso
gerar uma versão nova do app quando mudar o ícone, o nome ou o endereço.

- Pacote: `br.com.lustrei.app`
- Endereço: `https://lustrei.com.br/?app=loja`
- Ligação de segurança site ↔ app: `public/.well-known/assetlinks.json`

## Chave de assinatura (upload key)

A chave fica FORA do repositório (`*.keystore` está no .gitignore). Guarde o arquivo
`lustrei-upload.keystore` e a senha num lugar seguro (gerenciador de senhas e uma cópia
em nuvem privada). Sem ela não dá para enviar atualizações; se perder, o Google permite
trocar a chave de envio pelo suporte do Play Console (com a assinatura gerenciada pelo Google).

## Publicar pela primeira vez

1. Crie a conta de desenvolvedor em play.google.com/console (taxa única de US$ 25).
2. "Criar app": nome **Lustrei**, idioma Português (Brasil), App, Gratuito.
3. Em "Testes > Teste interno" (ou "Produção"), crie uma versão e envie `lustrei.aab`.
   Aceite a "Assinatura de apps do Google Play".
4. Em "Configuração > Integridade do app > Assinatura de apps", copie a **impressão digital
   SHA-256 da chave de assinatura do app** e acrescente em `public/.well-known/assetlinks.json`
   (na lista `sha256_cert_fingerprints`, junto com a que já está lá). Publique o site.
   Sem isso, o app instalado pela loja mostra uma barra de endereço no topo.
5. Preencha a ficha da loja com os textos abaixo, o ícone `store_icon.png`, a imagem de
   destaque e as capturas de tela.
6. Os outros formulários (privacidade, exclusão de conta, segurança dos dados, classificação) estão
   prontos em `ROTEIRO-PLAY-CONSOLE.md`.

## Sem pagamento dentro do app (etapa 1)

A regra da loja pede o pagamento do próprio Google para planos vendidos no app e não deixa levar a pessoa
a outro jeito de pagar. Por isso, enquanto o pagamento do Google não estiver ligado:

- `src/lib/storeApp.ts` descobre se o site está dentro do app da loja (`?app=loja`, origem do app ou aviso).
- Dentro do app não aparecem preço do plano, taxa, botão de pagar nem as áreas de empresa e de parceiro.
- `callApi` recusa qualquer chamada de pagamento feita de dentro do app.
- Só links de pedido, faxina e agenda abrem no app (AndroidManifest). O link do plano, que vai por e-mail,
  abre no navegador, onde a diarista paga normalmente.
- Ao criar uma tela com preço de plano, taxa ou pagamento, use `inStoreApp` para esconder.

## Textos da ficha

**Nome:** Lustrei

**Descrição curta (até 80):**
Peça faxina em São Paulo. As diaristas mandam o preço e você escolhe quem vai.

**Descrição completa:**
Precisa de faxina em São Paulo? No Lustrei você conta o que precisa, recebe o preço das diaristas e escolhe quem vai. Simples, com letras grandes e uma pergunta por tela.

COMO PEDIR UMA FAXINA
1. Conte como é a casa: quartos, salas, banheiros e o que mais quiser limpar.
2. Escolha o dia e a hora.
3. Veja o preço, as avaliações e o perfil de cada diarista que respondeu.
4. Escolha quem vai e combine os detalhes pelo WhatsApp.
5. Pague direto para a diarista, no Pix, só depois da faxina.

TIPOS DE SERVIÇO
• Faxina padrão: chão, pó, cozinha e banheiros
• Faxina pesada: janelas, azulejos, dentro do armário e da geladeira
• Faxina rápida: só cozinha e banheiros
• Limpeza pós-obra
• Limpeza de mudança
• Limpeza pós-festa
• Passar roupa
• Cozinhar para a semana
• Organização de armários

PARA QUEM PRECISA DE FAXINA
• Pedir é grátis e não precisa criar conta para começar.
• Está em dúvida? O Lustrei pode escolher a diarista por você, até o valor que você disser.
• A faxina pode ser na sua casa ou na casa de outra pessoa, como seus pais.
• Gostou da diarista? Peça de novo direto para ela ou combine uma faxina fixa, toda semana ou a cada 15 dias.
• Deixe anotado o combinado da casa: o que fazer, os cuidados e como entrar.
• Receba um aviso no celular quando um preço chegar e um lembrete na véspera.
• Seu telefone e seu endereço só aparecem para a diarista que você escolher.

PARA DIARISTAS
• Veja os pedidos de faxina da cidade de São Paulo.
• Diga o seu preço. O dinheiro da faxina é todo seu.
• Trabalhe nos dias, nos bairros e nos serviços que você quiser.
• A faxina marcada já entra na agenda, com endereço e telefone.
• Tenha clientes fixas e acompanhe quanto você ganhou.
• Tem um dia livre? Avise as clientes da sua região.
• Teve um imprevisto? Passe a faxina para uma colega.
• Tenha a sua página, com avaliações e referências, para mandar para novas clientes.
• Faça o comprovante de trabalho em PDF com as faxinas que você recebeu.

SEGURANÇA E RESPEITO
• Clientes e diaristas se avaliam depois da faxina.
• A diarista pode escolher uma pessoa de confiança para saber se ela chegou e saiu bem.
• No dia da faxina, a diarista tem o botão "Preciso de ajuda".
• Clientes e diaristas podem denunciar e bloquear quem desrespeitar as regras.
• O código de conduta proíbe ofensa, assédio, preconceito, golpe e conteúdo impróprio.

FÁCIL DE USAR
O aplicativo foi feito também para quem tem pouca prática com celular. Tem botões grandes, frases curtas e, na área da diarista, o botão "Ouvir", que lê a tela em voz alta. Para entrar na conta, basta o e-mail ou o celular e um PIN de 6 números.

QUANTO CUSTA
Pedir faxina para a sua casa é grátis: você paga só a faxina, direto para a diarista. A diarista começa com dias grátis; depois deles, precisa ter um plano ativo para responder pedidos.

BOM SABER
O Lustrei aproxima clientes e diaristas, que trabalham por conta própria. Quem faz a faxina é a diarista escolhida por você. Por enquanto, atendemos só a cidade de São Paulo.

FALE COM A GENTE
Dúvidas ou sugestões: contato@lustrei.com.br
Código de conduta: lustrei.com.br/codigo-de-conduta
Privacidade: lustrei.com.br/privacidade

## Gerar uma versão nova

Pré-requisitos: JDK 17+ e Android SDK (platform 36, build-tools 36).

```bash
cd android
echo "sdk.dir=/caminho/do/android-sdk" > local.properties
# aumente versionCode e versionName em app/build.gradle e twa-manifest.json
./gradlew bundleRelease
jarsigner -keystore lustrei-upload.keystore -sigalg SHA256withRSA -digestalg SHA-256 \
  app/build/outputs/bundle/release/app-release.aab lustrei
```
