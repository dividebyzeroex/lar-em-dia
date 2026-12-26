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
Precisa de faxina em São Paulo? Conte o que precisa, receba o preço das diaristas e escolha quem vai.

PARA QUEM PRECISA DE FAXINA
• Conte como é a casa: quartos, salas, banheiros e o que mais quiser limpar.
• Escolha o dia e a hora.
• Veja o preço e o perfil de cada diarista antes de escolher.
• Está em dúvida? O Lustrei pode escolher por você, até o valor que você disser.
• A faxina pode ser na sua casa ou na casa de outra pessoa.
• Pague direto para a diarista, no Pix, só depois da faxina.
• Receba um aviso no celular quando um preço chegar.

PARA DIARISTAS
• Veja os pedidos de faxina da cidade de São Paulo.
• Diga o seu preço. O dinheiro da faxina é todo seu.
• A faxina marcada já entra na agenda, com endereço e telefone.
• Tenha clientes fixas, toda semana ou a cada 15 dias.
• Escolha uma pessoa de confiança para saber se você chegou e saiu bem.
• Teve um imprevisto? Passe a faxina para uma colega.

FÁCIL DE USAR
Letras grandes, uma pergunta por tela e botão "Ouvir", que lê a tela em voz alta. Para entrar, basta o e-mail ou o celular e um PIN de 6 números.

Pedir faxina é grátis. A diarista começa com dias grátis; depois deles, é preciso ter um plano para responder pedidos.

Por enquanto, o Lustrei atende só a cidade de São Paulo.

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
