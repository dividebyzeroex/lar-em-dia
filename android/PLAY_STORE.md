# Lustrei na Google Play

O app Android é o próprio site (https://lar-em-dia-three.vercel.app) aberto em tela cheia, no formato
"Trusted Web Activity" do Google. Toda melhoria no site já vale para o app; só é preciso
gerar uma versão nova do app quando mudar o ícone, o nome ou o endereço.

- Pacote: `br.com.lustrei.app`
- Endereço: `lar-em-dia-three.vercel.app` (endereço da Vercel; para trocar por lustrei.com.br
  no futuro, gere uma versão nova do app com o host novo e mantenha o assetlinks.json nos dois endereços)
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
6. Política de privacidade: https://lar-em-dia-three.vercel.app/privacidade
7. Segurança dos dados (resumo do que o app coleta): nome, telefone, e-mail, endereço da faxina,
   cidade; usados para o serviço funcionar; criptografados em trânsito; a pessoa pode pedir
   exclusão (Eu > Excluir minha conta). Pagamentos da assinatura da diarista são feitos pelo Stripe.
8. Classificação de conteúdo: questionário (sem conteúdo sensível). Público-alvo: 18+.

## Textos da ficha

**Nome:** Lustrei

**Descrição curta (até 80):**
Peça faxina e receba respostas de diaristas da sua região, com preço e avaliações.

**Descrição completa:**
Lustrei junta quem precisa de faxina e diaristas da mesma cidade, de um jeito simples.

Para quem precisa de faxina:
• Conte como é a casa: quartos, banheiros, sala, cozinha e extras.
• Diga o dia, o horário e quanto quer pagar.
• Diaristas da sua região respondem com o preço delas.
• Veja avaliações de outras clientes e escolha quem vai.
• Receba um aviso no celular quando alguém responder.

Para diaristas:
• Receba solicitações de faxina da sua cidade, com aviso no celular.
• Responda com o seu preço e organize tudo na sua agenda.
• Clientes fixas, cobrança por Pix e lembrete na véspera.
• Amigas da faxina: indique uma faxina ou passe para uma colega de confiança.
• Letras grandes, botão "Ouvir" e entrada com e-mail e PIN de 6 números.

Sem taxa por faxina: a diarista paga só uma mensalidade fixa. A cliente não paga nada para usar.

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
