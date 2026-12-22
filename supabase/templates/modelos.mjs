// Modelos dos e-mails do Supabase Auth, em português simples e com as cores do Lustrei.
// Aplique com: node supabase/templates/aplicar.mjs <project-ref>

const cor = {
  turquesa: "#0b7f78",
  profunda: "#0a5f5a",
  palida: "#ddf4f1",
  espuma: "#effaf7",
  noite: "#10302d",
  pedra: "#4e6461",
  sol: "#ffcb45",
  solClaro: "#fff3cc",
};
const fonte = "'Nunito Sans',Arial,Helvetica,sans-serif";
const fonteTitulo = "'Baloo 2','Arial Rounded MT Bold',Arial,Helvetica,sans-serif";

const botao = (texto, link = "{{ .ConfirmationURL }}") => `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;">
                  <tr>
                    <td align="center" style="border-radius:999px;background:${cor.turquesa};">
                      <a href="${link}" style="display:block;padding:18px 24px;font-family:${fonte};font-size:20px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">${texto}</a>
                    </td>
                  </tr>
                </table>`;

const codigo = `
                <div style="background:${cor.palida};border-radius:16px;padding:18px 8px;text-align:center;font-size:38px;font-weight:bold;letter-spacing:10px;color:${cor.profunda};font-family:'Courier New',Courier,monospace;">{{ .Token }}</div>`;

const p = (texto, extra = "") => `
                <p style="margin:0 0 16px;font-size:18px;line-height:1.5;color:${cor.noite};${extra}">${texto}</p>`;
const nota = (texto) => `
                <p style="margin:20px 0 0;font-size:15px;line-height:1.5;color:${cor.pedra};">${texto}</p>`;
const aviso = (texto) => `
                <div style="margin:22px 0 0;background:${cor.solClaro};border-left:6px solid ${cor.sol};border-radius:12px;padding:12px 14px;font-size:15px;line-height:1.5;color:${cor.noite};">${texto}</div>`;

function layout(titulo, corpo) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title></head>
  <body style="margin:0;padding:0;background:${cor.espuma};font-family:${fonte};color:${cor.noite};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${cor.espuma};padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border-radius:24px;overflow:hidden;">
            <tr>
              <td style="background:${cor.turquesa};padding:20px 28px;">
                <span style="font-family:${fonteTitulo};font-size:28px;font-weight:bold;color:#ffffff;">Lustrei</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 28px 30px;">
                <p style="margin:0 0 14px;font-family:${fonteTitulo};font-size:26px;line-height:1.2;font-weight:bold;color:${cor.noite};">${titulo}</p>${corpo}
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:13px;color:${cor.pedra};">Lustrei · faxina com diaristas avaliadas</p>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

const naoFoiVoce = nota("Não foi você? Pode apagar este e-mail. Nada muda na sua conta.");
const naoPasse = aviso("<b>Não passe este código para ninguém.</b> A equipe do Lustrei nunca pede.");

export const modelos = {
  confirmation: {
    assunto: "Falta só um toque para criar sua conta no Lustrei",
    html: layout(
      "Confirme seu e-mail",
      p("Que bom ter você no Lustrei!") +
        p("Toque no botão abaixo para confirmar que este e-mail é seu. Depois disso, você continua o cadastro.") +
        botao("Confirmar meu e-mail") +
        nota("O botão vale por 1 hora. Se não abrir, copie este endereço no navegador:<br><a href=\"{{ .ConfirmationURL }}\" style=\"color:" + cor.turquesa + ";word-break:break-all;\">{{ .ConfirmationURL }}</a>") +
        nota("Não pediu para criar conta? Pode apagar este e-mail."),
    ),
  },
  magic_link: {
    assunto: "{{ .Token }} é seu código do Lustrei",
    html: layout(
      "Entrar no Lustrei",
      p("Toque no botão para entrar e criar um PIN novo:") +
        botao("Entrar no Lustrei") +
        p("Ou digite este código no Lustrei:", "margin:24px 0 10px;") +
        codigo +
        nota("O botão e o código valem por 1 hora e só funcionam uma vez.") +
        naoPasse +
        naoFoiVoce,
    ),
  },
  recovery: {
    assunto: "Crie um PIN novo no Lustrei",
    html: layout(
      "Criar um PIN novo",
      p("Recebemos um pedido para trocar o PIN da sua conta.") +
        p("Toque no botão para escolher um PIN novo:") +
        botao("Criar PIN novo") +
        nota("O botão vale por 1 hora e só funciona uma vez.") +
        naoFoiVoce,
    ),
  },
  email_change: {
    assunto: "Confirme seu novo e-mail no Lustrei",
    html: layout(
      "Confirme seu novo e-mail",
      p("Você pediu para usar <b>{{ .NewEmail }}</b> na sua conta do Lustrei.") +
        p("Toque no botão para confirmar:") +
        botao("Confirmar novo e-mail") +
        nota("Não foi você? Pode apagar este e-mail. Seu e-mail continua o mesmo."),
    ),
  },
  invite: {
    assunto: "Você foi convidada para o Lustrei",
    html: layout(
      "Seu convite chegou",
      p("Você foi convidada para criar uma conta no Lustrei.") +
        p("Toque no botão para começar:") +
        botao("Criar minha conta") +
        nota("Não esperava este convite? Pode apagar este e-mail."),
    ),
  },
  reauthentication: {
    assunto: "{{ .Token }} é seu código do Lustrei",
    html: layout("Seu código de confirmação", p("Digite este código no Lustrei para confirmar que é você:") + codigo + nota("O código vale por pouco tempo.") + naoPasse),
  },
};
