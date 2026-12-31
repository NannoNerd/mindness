# Mindness

Área privada de gestão para um consultório de psicanálise. A primeira versão reúne login por e-mail e senha, recuperação de acesso, cadastro de pacientes e uma agenda semanal para marcar, editar, realizar e cancelar sessões.

Os perfis de profissional e administração compartilham os dados do consultório. O perfil de paciente permite gerenciar a própria conta e, depois do vínculo, consultar as próprias sessões agendadas. O banco aplica políticas de acesso por registro e impede sobreposição de horários na mesma agenda. Os formulários coletam dados cadastrais básicos e informações administrativas da sessão.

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

A autenticação é compartilhada entre as duas versões. O perfil de acesso vem de `public.user_roles` e independe do nome de exibição. As contas de pacientes também podem abrir **Minha conta** pela tela **Minhas sessões**.

## Atendimentos de telemedicina

1. Em **Telemedicina → Nova sessão online**, escolha o paciente e o horário. Ao salvar, a sessão abre com os controles da chamada e o editor. Para voltar a uma sessão, selecione o atendimento na **Agenda** ou use **Telemedicina → Abrir sessão**.
2. A médica ou a administração pode usar **Compartilhar link** antes de ligar a câmera. O convite abre no domínio público do Mindness na Lovable, inclusive quando gerado pelo Sites. Envie o link somente ao paciente por um canal privado. Ele permite solicitar a entrada sem login. Reagendar, mudar o paciente, a modalidade ou a situação da sessão invalida o convite.
3. Dentro da sessão, selecione **Iniciar videochamada** e permita o uso da câmera e do microfone. O paciente entra pelo perfil ou pelo link a partir de 30 minutos antes do horário. A sala expira uma hora após o fim agendado. O paciente testa os dispositivos e seleciona **Pedir para entrar**. Confirme a identidade pelo canal habitual e confira o código nos dois aparelhos antes de **Admitir paciente**. Em caso de dúvida, recuse a entrada e troque o link.

### Perfil do paciente

Crie e confirme uma conta em **Lovable Cloud → Users** com o e-mail do paciente e a função `patient`. Mantenha o cadastro público desativado. No Mindness, abra o cadastro ativo em **Pacientes**, confira a identidade e o e-mail e selecione **Vincular perfil**. Cada conta pode ser vinculada a um único cadastro. Alterar o e-mail cadastral ou inativar o paciente remove o vínculo. **Desvincular perfil** retira o acesso pelo perfil. Para invalidar um convite já compartilhado, troque o link na sala.

Depois de entrar no Mindness, o paciente abre **Minhas sessões**, escolhe o atendimento e seleciona **Entrar na videochamada**. O banco verifica o vínculo a cada consulta. O paciente vê apenas os próprios horários agendados, sem acesso às anotações, transcrições e resumos.

### Anotações e transcrição opcional

- Em **Anotações da sessão**, a médica e a administração podem escrever antes, durante e depois do atendimento. O editor também está disponível em sessões presenciais. Ele preserva títulos, negrito, itálico, sublinhado e listas. A Lovable Cloud guarda um documento por sessão. Confira **Salvo às** antes de sair. Com o editor aberto e sem mudanças pendentes, o aplicativo consulta a versão salva ao retomar o foco e a cada 12 segundos.
- Se outra pessoa salvar alterações antes de você, o editor avisa sobre o conflito. Baixe uma cópia em TXT e compare o texto com a versão salva antes de incorporar as diferenças. Proteja o arquivo de acordo com as regras de sigilo do consultório. A existência de anotações ou de resumo impede a troca de paciente na sessão.
- Explique o uso e a retenção do texto ao paciente e clique em **Solicitar transcrição**. O paciente pode recusar e continuar a chamada. Somente após o aceite o aplicativo coleta o áudio dos dois microfones para transcrição. Ao **Retirar autorização**, cancelar a transcrição ou perder a conexão inesperadamente, o áudio temporário é descartado. O aceite vale apenas para esta chamada. A interface não mantém um histórico documental do consentimento.
- Use **Encerrar → Confirmar e sair**. Com autorização ativa, o Whisper processa o áudio no navegador de quem iniciou a sessão e acrescenta as falas ao fim do documento. Mantenha a aba aberta até a conclusão e o salvamento. Revise o texto e a identificação dos participantes. O aplicativo não grava vídeo e não envia áudio ao banco ou a serviços de IA. O áudio temporário é descartado após o processamento. Se o modelo falhar, ele fica em memória para uma nova tentativa até o descarte ou fechamento da aba.
- Prefira Chrome ou Edge atualizado em um computador. No primeiro uso, o navegador baixa cerca de 100 MB de componentes públicos de jsDelivr e Hugging Face (Transformers.js, Silero VAD e Whisper Base). O processamento depende da CPU e pode demorar em sessões longas.
- Se os dois aparelhos estiverem no mesmo ambiente, use fones e silencie o microfone de quem estiver apenas ouvindo. O aplicativo compara os sons dos dois canais para reduzir o eco. O detector de voz [Silero VAD](https://huggingface.co/onnx-community/silero-vad) roda no dispositivo e filtra ruídos antes de enviar trechos ao Whisper local. A transcrição omite previsões com baixa confiança, repetições extensas ou duração incompatível. Mesmo com esses filtros, a IA pode trocar palavras, atribuir uma fala ao microfone errado ou omitir respostas curtas. Revise a transcrição antes de usá-la. Os filtros valem para as novas chamadas e preservam documentos já salvos.
- O resumo anterior continua separado e restrito à médica. **Montar resumo** organiza os pontos e os próximos passos, e **Salvar resumo** conserva a versão revisada. Atualize a situação do atendimento na agenda quando apropriado.

### Teste da administração

Em **Telemedicina → Testar câmera e microfone → Iniciar videochamada de teste**, use **Copiar link de teste** e abra o convite em outro aparelho. Confira o código e selecione **Admitir convidado**. Use somente dados fictícios. Essa sala temporária não cria sessão nem documento. A transcrição autorizada fica apenas na aba da administração. O convite de teste expira ao encerrar ou depois de 90 segundos sem contato com a administração.

A chamada usa WebRTC. O navegador consulta o STUN da Cloudflare para descobrir o caminho da conexão. Os participantes podem conhecer os endereços IP de rede um do outro. O Supabase Realtime transporta apenas a negociação em um canal aleatório liberado depois da admissão. Os comandos de consentimento trafegam pelo canal de dados da conexão. A instalação atual não inclui um servidor TURN de produção. Algumas redes corporativas, móveis ou com NAT restritivo podem impedir chamadas diretas. Teste antes do atendimento, use uma aba HTTPS com permissão para câmera e microfone e combine um plano alternativo de contato. Antes de atender pacientes reais, revise os procedimentos de consentimento, sigilo e retenção de dados e a adequação dos provedores.

### Testes locais da telemedicina

Use um banco isolado e vazio com as migrações iniciais e os perfis de teste. Para validar as permissões de cada etapa, execute os pares na ordem indicada. Cada teste de integração reverte a transação ao terminar.

1. Aplique [as salas clínicas originais](tests/telemedicine.sql) e execute [a integração inicial](tests/telemedicine.integration.sql).
2. Aplique [a sala de teste](tests/video-test-room.sql) e execute [a integração da sala de teste](tests/video-test-room.integration.sql).
3. Aplique [os vínculos, documentos e permissões atuais](tests/session-workspace.sql) e execute [a integração da sessão](tests/session-workspace.integration.sql). Esta etapa libera a administração para iniciar chamadas também nas sessões agendadas.

O comando `npm test` cobre o editor, a janela de entrada, o consentimento, o processamento e descarte de áudio, além das demais funções da aplicação. Na Lovable Cloud, aplique mudanças de estrutura pelo fluxo oficial de migrações do projeto.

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
