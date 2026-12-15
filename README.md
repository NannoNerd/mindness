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

## Sincronização com a Lovable

Este repositório contém a versão Vite do Mindness. O projeto na Lovable usa os mesmos componentes React dentro de uma rota TanStack Start. A conexão inicial em **More → Developer → Git → GitHub → Connect** cria outro repositório. A Lovable sincroniza apenas a branch ativa do repositório apontado pelo painel. [Como funciona o Git Sync](https://docs.lovable.dev/integrations/github)

Para editar pelo Codex e atualizar a prévia na Lovable, trabalhe no repositório indicado em **View on GitHub**. Confira a branch ativa, teste e envie os commits para ela. Confirme o mesmo commit nos dois serviços. Alterações feitas apenas nesta versão Vite ou na demonstração do Sites ficam separadas. Publicar uma versão para o público é uma operação independente.

## Banco e primeiro acesso

O projeto Mindness na Lovable Cloud já recebeu a [migração inicial](supabase/migrations/20261210000000_mindness.sql). Aplique esse arquivo somente em bancos novos. O Git Sync transporta o código e os arquivos de migração. As alterações de estrutura precisam ser aplicadas no banco separadamente. Preserve as configurações de ambiente geradas pela Lovable e mantenha dados de pacientes e segredos fora do Git.

1. Em **More → Users → Settings**, mantenha **Email** ativo e os cadastros públicos e anônimos desativados. Confira a senha mínima de 10 caracteres.
2. Em **Users → Add user → Create new user**, crie a conta do profissional. O campo de metadados `full_name` identifica o profissional na interface.
3. Quando definir o domínio, configure **Site URL** e adicione a URL com `/?recuperar=1` em **Redirect URLs**. A recuperação usa o mesmo navegador que iniciou o pedido.
4. Antes de usar dados reais, valide o login, a recuperação de senha e a persistência com uma conta de teste. Revise a região de armazenamento e as permissões de acesso ao projeto. [Uso e custos da Lovable Cloud](https://docs.lovable.dev/features/project-usage)

`npm run build` verifica os tipos e compila a aplicação para `dist/`.
