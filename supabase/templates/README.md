# Modelos de e-mail do Supabase Auth

`modelos.mjs` tem todos os e-mails de acesso, em português simples e com as cores do Lustrei:

| Modelo (Supabase)  | Quando chega                                        |
| ------------------ | --------------------------------------------------- |
| Confirm signup     | Conta nova: botão "Confirmar meu e-mail"            |
| Magic Link         | "Esqueci meu PIN": botão para entrar + código de 6 dígitos |
| Reset password     | Troca de PIN pelo link                              |
| Change email       | Troca de e-mail                                     |
| Invite user        | Convite feito pelo painel do Supabase               |
| Reauthentication   | Código para confirmar que é a pessoa                |

Aplicar pela Management API:

```sh
export SUPABASE_ACCESS_TOKEN=...   # supabase.com/dashboard/account/tokens
node supabase/templates/aplicar.mjs yxmnvqsacfpiqifuhxiu
```
