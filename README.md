# Mindness

Área privada de gestão para um consultório de psicanálise. A primeira versão reúne login por e-mail e senha, recuperação de acesso, cadastro de pacientes e uma agenda semanal para marcar, editar, realizar e cancelar sessões.

Os dados de cada profissional ficam vinculados à sua conta. O banco aplica políticas de acesso por registro e impede sobreposição de horários na mesma agenda. Os formulários coletam dados cadastrais básicos e informações administrativas da sessão.

## Prévia com dados fictícios

Use Node.js 22.12 ou superior para iniciar a prévia.

```sh
npm ci
npm run demo -- --port 3000
```

Abra o endereço exibido no terminal e clique em **Explorar demonstração**. Os dados ficam na memória da página e são descartados ao sair. A opção de demonstração existe apenas no servidor de desenvolvimento iniciado por `npm run demo`.

## Login e banco em desenvolvimento

1. Com Docker e a CLI do Supabase instalados, execute `supabase start` para iniciar o backend e aplicar a migração. [CLI do Supabase](https://supabase.com/docs/guides/local-development) · [Migrações](supabase/migrations)
2. Copie `.env.example` para `.env.local` e configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com a URL e a chave pública do ambiente local. A chave `anon` também é compatível.
3. No Studio local, crie uma conta confirmada para o profissional em **Authentication → Users**.
4. Execute `npm run dev -- --port 3000`. O ambiente local inclui uma caixa de e-mails de teste para verificar a recuperação de senha.

O fuso padrão é `America/Sao_Paulo`. Se o consultório operar em outro fuso, defina `VITE_MINDNESS_TIME_ZONE` antes da compilação.

## Hospedagem na Lovable Cloud

Use um projeto Lovable com sincronização Git e envie o código do Mindness para a branch ativa do repositório vinculado. Na configuração inicial, a Lovable cria o repositório de sincronização a partir de um projeto Lovable existente. O GitHub `NannoNerd/mindness` pode continuar como repositório de origem, com as versões encaminhadas para o repositório vinculado. [Sincronização com o GitHub](https://docs.lovable.dev/integrations/github)

1. Em **More → Database**, habilite o backend do projeto. Em **Manage → SQL editor**, execute a migração inicial uma vez. [SQL da migração](supabase/migrations/20261210000000_mindness.sql)
2. Confira os valores públicos `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` no `.env` do projeto Lovable. Preserve os valores fornecidos pelo backend quando sincronizar o código. Use somente a chave publicável ou `anon` no cliente.
3. Em **More → Users → Settings**, habilite **Email**, desative o cadastro público e usuários anônimos e configure a senha mínima de 10 caracteres. Adicione a URL publicada em **Site URL** e o endereço correspondente com `/?recuperar=1` em **Redirect URLs**. A redefinição por e-mail usa o mesmo navegador que fez a solicitação.
4. Em **Users → Add user → Create new user**, crie a conta do profissional no painel. Para exibir o nome no console, defina `full_name` nos metadados quando disponível.
5. Publique e verifique o acesso com uma conta de teste. A sincronização de código e o deploy funcionam fora do chat de geração. O uso do backend segue a medição de consumo da Lovable Cloud. [Uso e custos da Lovable Cloud](https://docs.lovable.dev/features/project-usage)

`npm run build` verifica os tipos e compila a aplicação para `dist/`.
