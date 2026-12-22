# Roteiro tela a tela: publicar o Lustrei no Google Play

Tempo estimado: 40 minutos. Tenha aberto o `lustrei-app-android.zip` (pasta `app-android`).
Os nomes dos menus podem mudar um pouco; se não achar um item, procure pela palavra em negrito.

---

## Parte 1 — Criar o app

**Tela: play.google.com/console → Página inicial**

1. Toque em **Criar app**.
2. Preencha:
   - Nome do app: `Lustrei`
   - Idioma padrão: `Português (Brasil) – pt-BR`
   - App ou jogo: **App**
   - Gratuito ou pago: **Gratuito**
3. Marque as duas declarações (políticas do programa e leis de exportação dos EUA).
4. Toque em **Criar app**.

Você cai no **Painel** do app, com uma lista "Configurar o app". As partes 2 a 4 seguem essa lista.

---

## Parte 2 — Primeira versão (teste interno)

**Menu: Testar e lançar → Testes → Teste interno**

1. Toque em **Criar nova versão**.
2. Se aparecer **Assinatura de apps do Google Play**, toque em **Continuar** / **Usar a chave gerada pelo Google**.
3. Em **Pacotes de apps**, envie o arquivo `lustrei.aab`.
4. Nome da versão: `1.0.0` (preenche sozinho).
5. Notas da versão (português):
   ```
   <pt-BR>
   Primeira versão do Lustrei.
   </pt-BR>
   ```
6. Toque em **Próxima** e depois **Salvar e publicar** (ou **Revisar versão** → **Iniciar lançamento**).
7. Aba **Testadores**: crie uma lista com o seu e-mail (e de quem for testar) e salve.
   Copie o **link de participação** e abra no celular para instalar pela loja.

---

## Parte 3 — ⚠️ Mande o código para mim

**Menu: Testar e lançar → Configuração → Integridade do app → aba Assinatura de apps**
(em algumas contas: **Configuração → Assinatura de apps**)

1. Procure o quadro **Certificado da chave de assinatura do app**.
2. Copie a linha **Impressão digital do certificado SHA-256** (formato `AB:CD:12:...`).
3. Mande esse código para o Claude. Ele coloca no site em poucos minutos.

Sem esse passo, o app baixado da loja abre com uma barra de endereço no topo.
(Não confunda com o quadro "Certificado da chave de upload" — esse já está no site.)

---

## Parte 4 — Configurar o app (lista do Painel)

**Menu: Painel → "Configurar o app" → abrir cada item**

### 4.1 Política de privacidade
- URL: `https://lar-em-dia-three.vercel.app/privacidade`

### 4.2 Acesso ao app
- Escolha **Todas ou algumas funcionalidades estão restritas**.
- Toque em **Adicionar instruções** e preencha:
  - Nome: `Demonstração`
  - Instruções: `Para ver o app sem criar conta, abra https://lar-em-dia-three.vercel.app/demo no app ou toque em "Ver demonstração" na tela inicial. A demonstração usa dados de exemplo.`
  - (Se quiser dar uma conta de teste: crie uma diarista de teste e informe e-mail e PIN.)

### 4.3 Anúncios
- **Não, meu app não contém anúncios.**

### 4.4 Classificação do conteúdo
1. **Iniciar questionário**. E-mail: o seu. Categoria: **Todos os outros tipos de app**.
2. Responda **Não** para violência, sexo, linguagem, drogas, apostas.
3. Interação entre usuários: **Sim** (clientes e diaristas trocam informações).
   Compartilha localização: **Não**. Compras digitais: **Sim** (mensalidade da diarista).
4. **Salvar** → **Enviar**.

### 4.5 Público-alvo
- Faixa etária: marque só **18 anos ou mais**.
- Atrai crianças sem querer: **Não**.

### 4.6 Segurança dos dados
1. Coleta ou compartilha dados? **Sim**.
2. Dados criptografados em trânsito? **Sim**.
3. Forma de pedir exclusão: **Pelo app** e **por um link** →
   `https://lar-em-dia-three.vercel.app/privacidade`
4. Tipos de dados — marque e, em cada um, responda: **Coletado: sim · Compartilhado: não ·
   Processamento temporário: não · Obrigatório · Finalidade: Funcionalidade do app e Gerenciamento da conta**
   - Informações pessoais: **Nome**, **Endereço de e-mail**, **Número de telefone**, **Endereço** (local da faxina)
   - Mensagens: **Outro conteúdo gerado pelo usuário** (avaliações e recados)
   - Atividade no app: **Interações com o app** (contagem de visitas, sem identificar a pessoa)
     → Finalidade: **Estatísticas** · Opcional
5. Informações financeiras: **não marque**. O pagamento da mensalidade é feito no Stripe, fora do app.
6. **Salvar**.

### 4.7 Apps governamentais / Recursos financeiros / Saúde
- Governamental: **Não**. Recursos financeiros: **Meu app não oferece recursos financeiros**. Saúde: **nenhum**.

### 4.8 Categoria e detalhes de contato
**Menu: Aumentar usuários → Presença na loja → Configurações da loja**
- Categoria: **App** → **Casa e decoração** (alternativa: **Estilo de vida**)
- Tags: `Serviços domésticos`, `Limpeza`
- E-mail de contato: **um e-mail que funcione** (ex.: o seu). Não use contato@lustrei.com.br enquanto
  o domínio não estiver registrado.
- Site: `https://lar-em-dia-three.vercel.app`

---

## Parte 5 — Ficha da loja

**Menu: Aumentar usuários → Presença na loja → Versão principal da página "Detalhes do app"**

- Nome do app: `Lustrei`
- Descrição curta: copie de `COMO-PUBLICAR.md` (“Peça faxina e receba respostas…”)
- Descrição completa: copie de `COMO-PUBLICAR.md`
- Ícone do app: `loja/icone-512.png`
- Recurso gráfico: `loja/destaque-1024x500.png`
- Capturas de tela do telefone: as 5 imagens `loja/1-inicio.png` a `loja/5-perfil.png`
- Tablets: pode deixar em branco.
- **Salvar**.

---

## Parte 6 — Ir para produção

Contas pessoais criadas depois de nov/2023 precisam de **teste fechado com 12 testadores por 14 dias**
antes de liberar a produção. Contas de organização (CNPJ) não precisam.

**Se a sua conta for pessoal:**
1. **Testar e lançar → Testes → Teste fechado → Criar faixa** (ou usar "Alfa").
2. **Criar nova versão** → **Adicionar da biblioteca** → escolha a versão `1 (1.0.0)` → salvar e publicar.
3. Aba **Testadores**: lista com 12+ e-mails (diaristas parceiras, amigos). Mande o link de participação.
4. Peça que mantenham o app instalado e abram de vez em quando por 14 dias.
5. Depois, no Painel aparece **Solicitar acesso à produção**: responda o formulário.

**Se a conta for de organização:**
1. **Testar e lançar → Produção → Criar nova versão** → **Adicionar da biblioteca** → versão `1.0.0`.
2. Países: **Brasil**. **Revisar versão** → **Iniciar lançamento para produção**.
3. A análise do Google leva de algumas horas a alguns dias.

---

## Checklist

- [ ] App criado
- [ ] `lustrei.aab` enviado em teste interno
- [ ] Código SHA-256 da chave de assinatura enviado ao Claude
- [ ] Política de privacidade, acesso, anúncios, classificação, público, segurança dos dados
- [ ] Categoria e e-mail de contato
- [ ] Ficha da loja com textos e imagens
- [ ] Teste fechado (conta pessoal) ou produção (conta de organização)
