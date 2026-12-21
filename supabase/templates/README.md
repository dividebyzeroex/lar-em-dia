# Modelos de e-mail do Supabase Auth

`codigo.html` é o e-mail de login. O app entra com código de 6 dígitos
(`signInWithOtp` + `verifyOtp`), então o modelo mostra `{{ .Token }}` e não tem link.

Usado em dois modelos do projeto (Authentication → Email Templates):

| Modelo         | Assunto                         |
| -------------- | ------------------------------- |
| Magic Link     | `{{ .Token }} é seu código do Lustrei` |
| Confirm signup | `{{ .Token }} é seu código do Lustrei` |

"Confirm signup" é o que chega na primeira vez que alguém entra (conta nova).

Aplicar pela Management API:

```sh
export SUPABASE_ACCESS_TOKEN=...   # supabase.com/dashboard/account/tokens
node supabase/templates/aplicar.mjs yxmnvqsacfpiqifuhxiu
```
