# Mindness

Área privada de gestão para um consultório de psicanálise. A primeira versão reúne login por e-mail e senha, recuperação de acesso, cadastro de pacientes e uma agenda semanal para marcar, editar, realizar e cancelar sessões.

Os perfis de profissional e administração compartilham os dados do consultório. O perfil de paciente tem acesso apenas à própria conta. O banco aplica políticas de acesso por registro e impede sobreposição de horários na mesma agenda. Os formulários coletam dados cadastrais básicos e informações administrativas da sessão.

## Prévia com dados fictícios

Use Node.js 22.18 ou superior para iniciar a prévia e executar os testes.

```sh
npm ci
npm run demo -- --port 3000
```

Abra o endereço exibido no terminal e clique em **Explorar demonstração**. Os dados ficam na memória da página e são descartados ao sair. A opção de demonstração existe apenas no servidor local iniciado por `npm run demo`, que ignora a conexão com o banco.

## Login e banco em desenvolvimento

1. Com Docker e a CLI do Supabase instalados, execute `supabase start` para iniciar o backend e aplicar a migração. [CLI do Supabase](https://supabase.com/docs/guides/local-development) · [Migrações](supabase/migrations)
2. Copie `.env.example` para `.env.local` e configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com a URL e a chave pública do ambiente local. A chave `anon` também é compatível.
3. No Studio do banco local recém-criado, execute [a configuração local de perfis](tests/local-roles.sql) no SQL Editor antes de criar usuários. Crie uma conta confirmada em **Authentication → Users**. Na tabela `user_roles`, atribua a função `doctor` ao UUID dessa conta de teste. Essa configuração de testes se destina apenas ao banco local vazio.
4. Execute `npm run dev -- --port 3000`. O ambiente local inclui uma caixa de e-mails de teste para verificar a recuperação de senha.

O fuso padrão é `America/Sao_Paulo`. Se o consultório operar em outro fuso, defina `VITE_MINDNESS_TIME_ZONE` antes da compilação.

## Minha conta

Clique no nome ou e-mail na barra lateral ou no cabeçalho do celular. A tela **Minha conta** permite salvar o nome de exibição ou alterar a senha. O nome fica em `user_metadata.full_name` e é atualizado também quando a outra janela volta a receber o foco. A troca de senha pede a senha atual e a confirmação de uma nova senha diferente, com pelo menos 10 caracteres. O e-mail de login é somente para leitura.

A autenticação é compartilhada entre as duas versões. O perfil de acesso vem de `public.user_roles` e independe do nome de exibição. As contas de pacientes também podem abrir **Minha conta** pela tela de acesso restrito.

## Atendimentos de telemedicina

1. Em **Telemedicina**, escolha **Nova sessão online**, selecione o paciente e salve. A equipe de administração pode agendar. Somente a conta com a função `doctor` abre a sala, solicita a gravação e consulta o resumo.
2. Na semana do atendimento, use **Abrir sala** e **Copiar link do paciente**. Também é possível abrir o atendimento online pela agenda. Envie o convite por um canal privado combinado com o paciente. O convite usa o domínio da Lovable, inclusive quando a médica usa o Sites. Abrir o link dispensa cadastro e dá acesso apenas à sala de espera.
3. A entrada fica disponível 30 minutos antes do início e a sala expira uma hora depois do fim agendado. O paciente testa os dispositivos e escolhe **Pedir para entrar**. A médica deve conferir a identidade por um canal conhecido e comparar o código exibido nas duas telas antes de admitir. Uma alteração de horário, paciente, modalidade ou situação invalida o convite. Se houver dúvida, use **Invalidar e gerar outro link** e compartilhe o novo endereço em particular.
4. Para gravar, esclareça finalidade, armazenamento, acesso e prazo de retenção. Obtenha e documente a autorização adequada. O paciente precisa autorizar na chamada e pode recusar ou retirar a autorização. A médica confirma o início. O aplicativo interrompe a gravação em caso de revogação, desconexão detectada ou encerramento. A autorização na interface é temporária e não constitui um registro documental do consentimento.
5. Prefira um computador com Chrome ou Edge atualizados. A gravação fica temporariamente na aba. Ao parar, escolha **Baixar gravação** ou **Descartar**. A gravação não é salva automaticamente e não pode ser recuperada do banco, do armazenamento de arquivos ou do histórico do Mindness. O limite de cada trecho é de aproximadamente 400 MB. Mantenha a aba ativa até terminar de baixar e confira o arquivo. Use uma pasta local protegida e sem sincronização automática.
6. Anote os pontos da sessão e os próximos passos. **Montar resumo** organiza o texto com a data e a duração medida até esse momento. **Salvar resumo** grava o texto revisado na Lovable Cloud. A versão em TXT é opcional. Os rascunhos ainda não salvos ficam na memória da aba. O aplicativo não transcreve a conversa. Ao encerrar, atualize a situação na agenda quando apropriado.

A chamada usa WebRTC. O navegador consulta o STUN da Cloudflare para descobrir o caminho da conexão. Os participantes podem conhecer os endereços IP de rede um do outro. O Supabase Realtime transporta apenas a negociação em um canal aleatório liberado depois da admissão. Os comandos de consentimento trafegam pelo canal de dados da conexão. A instalação atual não inclui um servidor TURN de produção. Algumas redes corporativas, móveis ou com NAT restritivo podem impedir chamadas diretas. Teste antes do atendimento, use uma aba HTTPS com permissão para câmera e microfone e combine um plano alternativo de contato. Antes de atender pacientes reais, revise os procedimentos de consentimento, sigilo e retenção de dados e a adequação dos provedores.

### Testes locais da telemedicina

Após configurar os perfis em um banco local de testes vazio, aplique [o esquema de teste](tests/telemedicine.sql) e execute [os testes de integração](tests/telemedicine.integration.sql). O teste SQL usa uma transação que é revertida no final. A manutenção do banco da Lovable Cloud deve seguir o fluxo de migrações da Lovable. O comando `npm test` inclui os testes dos convites, horários, consentimento e composição do resumo.

## Dados compartilhados entre o Sites e a Lovable

As duas interfaces usam o mesmo projeto Lovable Cloud. Entre com a mesma conta profissional nos dois endereços. A autenticação do ChatGPT controla quem consegue abrir o Sites, e a autenticação do Mindness controla os dados do consultório. Cada endereço mantém sua própria sessão de login.

O banco inclui `patients` e `sessions` na publicação `supabase_realtime`. A interface escuta as alterações autorizadas pelo banco, agrupa eventos próximos e consulta novamente os dados com as políticas de acesso da conta. Ao reconectar ou voltar à janela, o app busca as alterações pendentes. Enquanto o canal estiver indisponível, uma janela visível com rede consulta os dados a cada 15 segundos.

Para verificar a integração, use uma conta de teste. Crie um paciente fictício em uma tela, confira a outra, agende uma sessão na segunda e confira a primeira sem recarregar. Recarregue ambas para conferir a persistência. Uma conta de paciente deve permanecer sem acesso à agenda. O comando `npm test` verifica também os formulários de conta, o acesso por perfil e as reconexões, sem acessar a nuvem.

## Código e publicação

Este repositório contém a versão Vite do Mindness. O projeto na Lovable usa os mesmos componentes React dentro de uma rota TanStack Start. A conexão inicial em **More → Developer → Git → GitHub → Connect** cria outro repositório. A Lovable sincroniza apenas a branch ativa do repositório apontado pelo painel. [Como funciona o Git Sync](https://docs.lovable.dev/integrations/github)

Para editar pelo Codex e atualizar a prévia na Lovable, trabalhe no repositório indicado em **View on GitHub**. Confira a branch ativa, teste e envie os commits para ela. Confirme o mesmo commit nos dois serviços. Para atualizar o Sites, mantenha os mesmos arquivos compartilhados de `src/` e `public/`, compile com a mesma URL e chave publicável e publique no Site existente. A versão Vite usa `src/main.tsx` e a Lovable usa `src/routes/index.tsx`. Alterar o código ou publicar uma versão em uma plataforma não substitui a publicação na outra.

## Banco e primeiro acesso

O projeto Mindness na Lovable Cloud já recebeu a [migração inicial](supabase/migrations/20261210000000_mindness.sql) e a [configuração do Realtime](supabase/migrations/20261222000000_practice_realtime.sql). Aplique essas migrações somente em bancos novos. O Git Sync transporta o código e os arquivos de migração. As alterações de estrutura precisam ser aplicadas no banco separadamente. Preserve as configurações de ambiente geradas pela Lovable e mantenha dados de pacientes e segredos fora do Git.

1. Em **More → Users → Settings**, mantenha **Email** ativo e os cadastros públicos e anônimos desativados. Confira a senha mínima de 10 caracteres.
2. Novas contas recebem o perfil de paciente. A área de gestão exige a função `doctor` ou `admin` atribuída pelo responsável pelo banco. A Lovable Cloud já tem a configuração de perfis.
3. Quando definir o domínio, configure **Site URL** e adicione os endereços exatos de retorno da Lovable e do Sites com `/?recuperar=1` em **More → Users → Settings → Advanced → Redirect URLs**. A recuperação usa o mesmo navegador que iniciou o pedido.
4. Antes de usar dados reais, valide o login, a recuperação de senha e a persistência com uma conta de teste. Revise a região de armazenamento e as permissões de acesso ao projeto. [Uso e custos da Lovable Cloud](https://docs.lovable.dev/features/project-usage)

`npm run build` verifica os tipos e compila a aplicação para `dist/`.
