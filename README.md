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

1. Em **Telemedicina → Nova sessão online**, escolha o paciente e o horário. A médica pode **Apenas agendar** ou **Agendar e iniciar videochamada**. Para uma sessão já marcada, use **Iniciar videochamada** na semana do atendimento. A administração pode agendar sessões. A sala clínica, o pedido de transcrição de consultas e o resumo clínico são exclusivos da conta da médica.
2. Na sala, use **Copiar link do paciente** e envie o convite por um canal privado. O link usa o domínio da Lovable, inclusive quando a médica está no Sites. O paciente acessa sem cadastro a partir de 30 minutos antes da sessão. A sala expira uma hora depois do fim agendado. Alterar o horário, paciente, modalidade ou situação invalida o convite.
3. Ative os dispositivos. O paciente deve escolher **Pedir para entrar**. Confira a identidade por um canal conhecido e compare o código nas duas telas antes de **Admitir paciente**. Em caso de dúvida, use **Invalidar e gerar outro link**.

### Videochamada de teste da administração

1. Na conta de administração, abra **Telemedicina → Iniciar videochamada de teste**. O mesmo botão está em **Nova sessão online**. O teste não cria agendamento e dispensa cadastro de paciente.
2. Selecione **Copiar link de teste** e abra o convite em outro aparelho. Mantenha a aba da administração aberta. Nos dois aparelhos, permita a câmera e o microfone. Use fones de ouvido se estiverem no mesmo ambiente.
3. No segundo aparelho, selecione **Pedir para entrar**. Confira o código nas duas telas e clique em **Admitir convidado** na conta administrativa. Para testar a transcrição, use apenas informações fictícias, solicite autorização e confirme ou recuse pelo outro aparelho. Ao terminar, clique em **Encerrar → Confirmar e sair**.
4. A sala de teste tem convite e controle de acesso próprios. A função `video_test_room` mantém uma vaga temporária por administrador, com identificadores aleatórios para a sala e os participantes. O convite perde a validade ao encerrar ou após 90 segundos sem contato da administração com o servidor. Nenhum dado clínico é associado ao teste. A transcrição autorizada é local e identifica Administração e Convidado.

### Transcrição opcional em português

- Durante a chamada, explique a finalidade, quem terá acesso ao texto e como ele será protegido. Selecione **Solicitar transcrição**. O paciente recebe o pedido na tela com as opções **Não autorizar** e **Autorizar transcrição**. A autorização na interface vale apenas para essa chamada e não constitui um registro documental do consentimento.
- A transmissão ao vivo continua independente da escolha. Somente após o aceite, os dois microfones alimentam uma memória temporária na aba da médica. O vídeo não é gravado. A recusa impede a captura para transcrição. O paciente pode **Retirar autorização** e a médica pode cancelar durante a chamada. Nos dois casos o áudio temporário é descartado. Uma interrupção inesperada da conexão também descarta o áudio.
- Para finalizar normalmente, use **Encerrar → Confirmar e sair**. Havendo autorização ativa, o Whisper gera automaticamente o texto na aba da médica. Os trechos são organizados por tempo de chamada e microfone. Mantenha a aba aberta até terminar. Use um computador com Chrome ou Edge atualizado. O primeiro uso baixa cerca de 100 MB de componentes públicos de jsDelivr e Hugging Face (Transformers.js e Whisper Base). A transcrição usa a CPU do dispositivo e pode demorar em consultas longas.
- O aplicativo não envia áudio, vídeo ou texto da transcrição para o banco ou um serviço de IA. Não cria arquivo de mídia. O áudio é descartado após processar. Em caso de erro da IA, permanece apenas em memória para tentar novamente ou descartar. Sair da sala de revisão ou recarregar a página elimina os dados temporários. A transcrição não é recuperável no histórico. Revise falas, nomes e possíveis omissões. A médica pode **Baixar transcrição em TXT** se tiver autorização para conservar o texto. Proteja o arquivo de acordo com as regras de sigilo do consultório.
- O resumo permanece separado. **Montar resumo** organiza as anotações e os próximos passos com a data e a duração medida. **Salvar resumo** guarda o texto revisado na Lovable Cloud. Ao encerrar, atualize a situação da consulta na agenda quando apropriado.

A chamada usa WebRTC. O navegador consulta o STUN da Cloudflare para descobrir o caminho da conexão. Os participantes podem conhecer os endereços IP de rede um do outro. O Supabase Realtime transporta apenas a negociação em um canal aleatório liberado depois da admissão. Os comandos de consentimento trafegam pelo canal de dados da conexão. A instalação atual não inclui um servidor TURN de produção. Algumas redes corporativas, móveis ou com NAT restritivo podem impedir chamadas diretas. Teste antes do atendimento, use uma aba HTTPS com permissão para câmera e microfone e combine um plano alternativo de contato. Antes de atender pacientes reais, revise os procedimentos de consentimento, sigilo e retenção de dados e a adequação dos provedores.

### Testes locais da telemedicina

Após configurar os perfis em um banco local de testes vazio, aplique [o esquema de teste](tests/telemedicine.sql) e execute [os testes de integração](tests/telemedicine.integration.sql). Para a sala administrativa, aplique [o esquema da sala de teste](tests/video-test-room.sql) e execute [a integração de permissões e convites](tests/video-test-room.integration.sql). Os testes de integração usam transações revertidas no final. A manutenção do banco da Lovable Cloud deve seguir o fluxo de migrações da Lovable. O comando `npm test` inclui os testes dos convites, horários, consentimento, descarte de áudio, transcrição local e composição do resumo.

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
