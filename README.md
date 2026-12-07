# GMR Financeiro

## Versão 0.5.0 - relatórios visuais e consulta por ministério

- Relatórios: escolha Linhas, Rosca ou Barras. Linhas usam dias em períodos de até 62 dias e meses em períodos maiores, incluindo intervalos sem movimento. Rosca distribui entradas ou saídas positivas, com percentuais, sete grupos e Outros. Barras comparam resultados (inclusive negativos), até dez grupos. Todos os grupos permanecem nas tabelas. Clique em pontos/segmentos/legendas ou use Tab e Enter para detalhar.
- Comparativo mensal por ministério, tipo, categoria e subcategoria. Saídas negativas, aberturas separadas por tipo. Médias mensais incluem meses sem movimento e períodos parciais. Observações do responsável são opcionais, limitadas a 2.000 caracteres e restritas à sessão; constam no PDF e Excel, sem alterar lançamentos.
- PDF de prestação de contas: capa, identificação, período, resumo, gráficos, observações e seções mensais por ministério. Excel: Resumo, Lançamentos e Comparativo mensal. CSV contém dados detalhados, incluindo subcategoria. As exportações mantêm filtros, escopo e verificação de concorrência da versão anterior.
- Perfil de sistema `system-ministry-reader` (Membro de Ministério): somente `dashboard.view`, `movements.view`, `boxes.view` e `categories.view`. Permite relatórios e exportações com a permissão de consulta de movimentações. Não permite identificação de contribuintes, consulta geral de membros, gerenciamento ou escritas financeiras, mesmo se forem tentadas por API. O servidor impede ampliar as ações desse perfil.
- Cadastro, edição e aprovação com esse perfil exigem ao menos um ministério específico. Não permitem acesso geral nem caixas marcados `is_general`. O administrador pode identificar o caixa geral no cadastro de ministérios; essa identificação independe do nome. A migration identifica os nomes padrão já existentes. Alterações de vínculo invalidam sessões; classificar um caixa como geral tem efeito nas próximas consultas.
- Escopo é aplicado em operações, saldos, dashboards, relatórios e exportações. Contas compartilhadas exibem somente valores dos ministérios autorizados; nomes de contas sem posições acessíveis não são retornados nos saldos desse perfil. Ausência de escopo nesse perfil é tratada como acesso a zero ministérios.
- O rodapé usa `version` e `releaseTimestamp` (ISO com fuso) do package.json, fixos na compilação e exibidos com data e hora de Brasília. `releaseDate` é mantido por compatibilidade. Correções compatíveis avançam o último número (0.5.1); novas funções avançam o número do meio (0.6.0). A primeira versão estável é 1.0.0; após isso mudanças incompatíveis avançam a versão principal.

Publicação: aplicar a migration aditiva **0008_ministry_reader.sql** antes do código novo (inclusive antes de push que dispare publicação automática), com backup prévio. Ela adiciona a identificação de caixa geral e o perfil, sem mudar permissões existentes, usuários ou registros financeiros. A versão anterior permanece compatível durante a transição. A seção 0.5.0 prevalece sobre os limites visuais e a identificação de versão descritos nas seções históricas abaixo.

## Relatórios interativos — versão 0.4.0

Na Visão geral, **Saldo inicial** corresponde ao histórico anterior ao período e **Saldo final** ao histórico até a data final, incluindo saldos de abertura. Ambos respeitam a conta e o ministério selecionados. São exibidos quando não há filtros de categoria, tipo, forma de recebimento, membro ou detalhamento, pois esses recortes não representam o saldo financeiro completo.

Acesse **Relatórios** e escolha **Visão geral**, **Ministérios**, **Categorias**, **Cultos** ou **Membros**. Selecione período, ministério, conta, categoria, tipo e forma de recebimento. No painel Membros há também seleção por ID/nome ou **Não informado**. Clique nas barras ou nos nomes dos grupos para consultar os lançamentos daquele resultado; **Remover detalhamento** volta ao recorte anterior.

Os painéis usam somente lançamentos **efetivados**. O resultado do período corresponde a entradas menos saídas; saldos de abertura são informados separadamente. Esses valores não são o saldo acumulado da conta. Cultos correspondem às combinações de data e lote confirmado em **Lançamentos do Culto**; lançamentos avulsos não são tratados como cultos. O painel Membros considera apenas entradas e usa a identificação registrada no lançamento.

**PDF** baixa um resumo com gráficos, grupos, totais e filtros. **Excel** baixa as abas Resumo e Lançamentos, com valores monetários numéricos. **CSV** baixa os lançamentos em UTF-8, com separador ponto e vírgula e decimal brasileiro. Todas as exportações usam os filtros e o detalhamento selecionados. Se um lançamento mudar após a consulta, clique em **Atualizar** antes de exportar. As solicitações de exportação ficam registradas no histórico de atividades.

Relatórios e exportações exigem **Movimentações · Consultar** e respeitam os ministérios autorizados. A identificação e o painel de membros exigem também **Membros · Consultar**. O período pode incluir até 10.000 lançamentos efetivados acessíveis: acima disso, o sistema pede um período menor, sem apresentar totais parciais. A tabela de lançamentos tem páginas de 50 registros; Excel e CSV incluem todas as páginas. Gráficos na tela mostram até 20 grupos e no PDF até 6; as tabelas de resumo incluem todos os grupos.

Primeiro incremento local do sistema financeiro da igreja, com React, TypeScript, Cloudflare Workers e D1. Revisão de acesso e identidade: cadastro sujeito a aprovação, Master separado e identidade configurável da igreja. O PostgreSQL e o Docker existentes na máquina não são utilizados nem alterados.

## Executar no VS Code

Abra **esta pasta** no VS Code e use seu terminal integrado. Requer Node.js 22 ou superior e npm. Foi verificado com Node.js 24.

```powershell
npm.cmd install
npm.cmd run build
npm.cmd run db:migrate
npm.cmd run dev
```

Abra o endereço indicado pelo Vite, normalmente **http://127.0.0.1:5173**. A API local utiliza a porta **8787**. Use `Ctrl+C` para encerrar os dois processos.

As dependências já foram instaladas nesta entrega; `npm.cmd install` é necessário ao copiar o projeto para outro local sem `node_modules`. O `package-lock.json` mantém as versões resolvidas. Para instalação reproduzível em outra máquina, use `npm.cmd ci`.

Para visualizar somente a versão compilada, depois de compilar e aplicar as migrations:

```powershell
npm.cmd run preview
```

Nesse caso, abra **http://127.0.0.1:8787**. Os dados persistem localmente em `.wrangler/`. Não apague essa pasta se quiser preservar os registros locais. A prévia visual e os testes desta entrega utilizam bancos isolados fora dessa pasta, sem misturar os exemplos com seus dados.

## Primeiro acesso

**Na pasta original desta entrega, o Master local já foi provisionado.** O login e a senha temporária foram entregues ao proprietário no chat. A senha não está no código, no README ou no ZIP. Sua troca será obrigatória antes de acessar qualquer área do sistema.

1. O proprietário entra com o Master, troca a senha e entra novamente.
2. A pessoa que será responsável pela igreja abre **Solicitar acesso**, escolhe **Responsável pelo sistema na igreja** e informa nome, login e sua própria senha.
3. O proprietário acessa **Usuários**, analisa a solicitação e aprova o responsável com um perfil adequado, como **Administrador**.
4. Os demais usuários solicitam acesso como **Integrante da equipe**. O responsável ou alguém com a permissão **Usuários · Aprovar** escolhe o perfil e autoriza a entrada.
5. Cadastro pendente ou recusado não permite login. A escolha de responsável no formulário não concede privilégios; só o proprietário autoriza esse papel.
6. Em **Identidade da igreja**, a pessoa autorizada cadastra nome e logo. Após o login, a identidade da igreja ganha destaque e a GMR aparece como fornecedora em posição secundária.

Os usuários escolhem suas próprias senhas ao solicitar acesso. A troca obrigatória continua aplicável ao Master provisionado e às senhas temporárias redefinidas por um gestor. Ações de aprovação e recusa são auditadas; as operações do Master seguem indisponíveis para consulta na aplicação.

### Nova instalação a partir do ZIP

O ZIP não inclui o banco local nem credenciais. Depois de instalar dependências, compilar e aplicar as migrations, o proprietário executa uma única vez:

```powershell
npm.cmd run master:provision
```

O comando gera uma senha temporária aleatória, exibe-a no terminal e grava somente seu hash no banco. Ele não substitui um Master existente e não expõe um cadastro público para criar Master. Cada instalação recebe uma senha diferente.

### Nome e logo da igreja

A identidade da igreja é editável por quem possui **Identidade da igreja · Gerenciar**. São aceitas logos PNG, JPEG ou WebP de até 150 KB e 4096 × 4096 pixels. O nome e a logo permanecem no banco local após reiniciar a aplicação. A imagem GMR fornecida foi incorporada sem alterações em `public/gmr-logo.png`, com tema azul, azul-marinho e detalhes dourados.

## Funcionalidades deste incremento

- Login individual, logout e sessões com expiração de oito horas.
- Senhas protegidas por PBKDF2, limitação de tentativas e cookies HttpOnly/SameSite; Secure fora de localhost.
- Troca obrigatória de senha temporária, troca da própria senha e redefinição por usuário autorizado.
- Senhas de 8 a 128 caracteres, com botão de mostrar/ocultar. Copiar e colar permanecem disponíveis pelo teclado, sem ícones dedicados. Textos, foco e passagem do mouse seguem a paleta azul.
- O “X” fecha a troca opcional de senha. Na troca obrigatória, fechar encerra a sessão e retorna ao login; a exigência de trocar a senha permanece no próximo acesso.
- Invalidação de sessões após redefinição, troca de senha ou alteração administrativa do usuário.
- Perfis configuráveis e autorização por ação no servidor; bloqueio de concessão de permissões não possuídas.
- Proteção do último administrador ativo.
- Solicitação pública de acesso sem ativação automática, autorização do responsável pelo proprietário e aprovação dos demais por permissão específica.
- Cadastro de nome e logo da igreja, exibidos em destaque após o login; identidade GMR na tela inicial.
- Contas bancárias e dinheiro em espécie; caixas; categorias e subcategorias.
- Criação, edição e desativação de cadastros; saldos precisam estar zerados para desativar contas e caixas.
- Usuários e perfis sem exclusão física; perfis com usuários ativos não podem ser desativados.
- Abertura de saldo em posição não apropriada, com possibilidade de exigir aprovação por outro usuário.
- Entradas e saídas simples, com valor positivo em centavos, descrição obrigatória, categoria obrigatória e subcategoria opcional.
- Forma de pagamento nas saídas: dinheiro, Pix, crédito ou débito. Apenas pagamentos já efetivados.
- Datas retroativas; movimentação separada da data e hora de registro.
- Prévia do saldo antes de confirmar, aviso para valores negativos e bloqueio de saldo total negativo em espécie.
- Dashboard de saldos, entradas, saídas e posição não apropriada; detalhamento de caixas por conta.
- Consulta de movimentações com filtros por data, conta e caixa (até 500 por consulta).
- Auditoria de ações de usuários comuns (300 registros mais recentes), sem senhas.
- Gravação conjunta de operação, efeitos e auditoria, com proteções de integridade no banco.

Permissões de consulta dos cadastros devem ser concedidas junto às ações que os utilizam. Exemplo: quem inclui movimentações precisa consultar categorias e subcategorias para selecioná-las. A escolha de perfis para autorizar usuários mostra apenas os perfis cujas permissões o aprovador pode conceder.

Os saldos atuais consideram todo o histórico efetivado. Os filtros do dashboard alteram os indicadores do período e as movimentações; não transformam os saldos atuais em saldos históricos. Aberturas não compõem receitas ou despesas.

## Recorte e próximos incrementos

**Rateio fica para o próximo commit**, conforme combinado. Apropriações, devoluções, transferências, ajustes posteriores à abertura e edição/cancelamento de movimentações ainda não têm fluxo operacional neste incremento. Portanto, uma abertura permanece não apropriada até a entrega da apropriação. O cadastro de categorias e os lançamentos simples já funcionam; a V1 completa ainda não está concluída.

A interface de subcategorias permite criação, edição do nome e desativação/reativação.

Os detalhes destinados à V1.1 e V2 permanecem nessas versões. O cadastro inicial e a política simples de aprovação já permitem testar a abertura; o tratamento completo do ciclo de solicitações e a política específica do Master permanecem na V1.1. Nesta base, quando a política de dupla aprovação está ativa, o endpoint de aprovação sempre rejeita a autoaprovação, sem exceção técnica para o Master.

## Verificação

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd test
```

Os testes iniciam a API em **8790** e aplicam as migrations em um banco isolado. Validam autenticação, troca de senha, encerramento de sessões, permissões, último administrador, invisibilidade administrativa do Master, sua auditoria indisponível, aprovação independente, lançamentos, abertura única, classificação, datas e integridade do saldo em espécie. Não usam dados reais.

## Organização do código

| Caminho                   | Conteúdo                                      |
| ------------------------- | --------------------------------------------- |
| `src/main.tsx`            | Interface e formulários React.                |
| `src/style.css`           | Estilos e layout responsivo.                  |
| `worker/index.ts`         | API, sessões, permissões e regras de negócio. |
| `migrations/`             | Estrutura e proteções do banco D1.            |
| `scripts/integration.mjs` | Testes com banco e servidor isolados.         |
| `wrangler.jsonc`          | Configuração local do Cloudflare Workers/D1.  |

## Publicação futura

Não foi criada conta Cloudflare, banco remoto, repositório remoto ou publicação. O identificador D1 em `wrangler.jsonc` é reservado para desenvolvimento local e deve ser substituído pelo identificador real somente na preparação da hospedagem.

Antes de publicar, validar autenticação e tempo de processamento no plano gratuito, provisionamento remoto seguro e comportamento sob uso simultâneo. O teste local não comprova os limites de CPU do plano hospedado. Não enfraquecer o tratamento de senhas para caber na cota gratuita; se necessário, rever a solução de autenticação.

Backup e recuperação continuam destinados à V1.1. Não utilizar esta primeira base como registro financeiro definitivo sem concluir e validar os próximos incrementos e preparar a operação da hospedagem.

Nenhum commit Git foi criado: a pasta inicial não continha repositório. O código está pronto para revisão local e posterior versionamento.

## Regressão da navegação e tela branca

`npm test` mantém as 110 verificações da API e os 2 testes monetários, acrescenta 3 testes de contratos e valida os retornos reais da API local contra os contratos das telas. O banco usado é descartável e local.

Para os testes de navegador, execute `npm ci` e `npm run test:navigation`. É necessário ter Google Chrome instalado. A suíte inicia somente o Vite em `127.0.0.1:5178`, intercepta as chamadas `/api/*` com dados fictícios e não usa login, credenciais ou banco reais. Cobre Master e Administrador, 30 trocas de menu por perfil, resposta atrasada do dashboard, retorno inválido, erro HTTP e recuperação do Error Boundary sem perder o menu.

A tela só apresenta dados quando a chave da consulta concluída coincide com usuário, menu, filtros e atualização atuais. A consulta do dashboard verifica sua validade depois de todas as esperas. Respostas incompatíveis geram mensagem de erro, sem substituir valores financeiros ausentes por zero. O Error Boundary da página permite nova tentativa e navegação; a proteção externa permite recarregar se houver falha fora da página.

Validação local não substitui homologação da versão publicada. Publicação e push dependem de autorização explícita.

## Ajustes da homologação — Ministérios e lançamentos

A interface usa **Ministérios**, mantendo os identificadores e vínculos antigos de `boxes`. A migration `0005_homologation.sql` renomeia somente o cadastro cujo nome é exatamente “Caixa da Igreja” para “Administração Geral”, se esse nome ainda não existir. Outros nomes permanecem intactos.

- Categorias aceitam Entrada, Saída ou ambas, para todos os ministérios ou uma seleção de vários. As validações são aplicadas também pela API; configurações novas não reescrevem o histórico.
- A permissão `movements.edit` permite corrigir valor, categoria/subcategoria, data, descrição e forma de pagamento de entradas e saídas efetivadas. Tipo, conta, ministério e saldo de abertura ficam preservados. A edição exige motivo e versão atual; registra antes/depois, autor e horário. Não exige estorno manual. A diferença de valor atualiza o saldo na mesma transação, sem apagar lançamentos de saldo ou auditoria. Permanecem os limites monetários, a confirmação de saldo negativo e o bloqueio de dinheiro em espécie negativo.
- O cadastro de usuário permite restringir acesso a ministérios. O padrão atual continua sendo todos. Uma seleção vazia não concede acesso a movimentações. As consultas, saldos, totais, histórico e exportação respeitam o escopo no servidor; saldos sem ministério não são mostrados a usuários restritos. Usuários restritos podem operar conforme as permissões de seu perfil, mas não administrar usuários, perfis, cadastros globais ou saldos de abertura. Administradores precisam de acesso a todos os ministérios. Alterar o escopo encerra as sessões antigas.
- Usuário/login e Sair ficam somente na barra superior, sem duplicação no menu. A troca de senha fica no ícone de chave ao lado. O menu fixo tem rolagem própria em telas baixas e celulares.
- Histórico tem filtros por período (dias no horário de Brasília), usuário e ação; páginas de 100 registros. A permissão `audit.export` habilita CSV dos resultados filtrados, até 10.000 registros por exportação, com proteção contra fórmulas. A invisibilidade administrativa do Master permanece.

`npm test` executa os testes anteriores, uma atualização de banco antigo fictício e os novos cenários de homologação. `npm run test:navigation` executa 16 testes no Chrome, incluindo cinco resoluções e os seis cenários da correção da tela branca. Somente dados sintéticos e D1 local são usados.

### Preparação da publicação manual

A nova versão do Worker depende da migration **0005**. Na preparação da publicação, revisar a migration e o backup, aplicá-la no banco correto **antes de o Worker novo começar a atender** e depois publicar frontend/Worker juntos. Se o push aciona publicação automática, aplicar a migration antes desse push ou pausar o fluxo automático durante a preparação. O Worker anterior continua compatível com as colunas novas. Não publicar somente o frontend nem o Worker novo sem a migration. Não executar novamente migrations antigas, provisionamento Master ou comandos de limpeza no banco de produção.

Nenhum comando remoto de migration, commit, push ou deploy é executado pelos testes. Essas ações continuam sob controle manual do responsável. Homologar os novos fluxos após a publicação antes de retomar o manual.


## Identificação da versão

O rodapé autenticado informa a versão do sistema e a data de atualização. A versão vem de `version` e a data de `releaseDate` no `package.json`, incorporadas na compilação pelo Vite. Atualizar esses dois campos ao preparar uma nova versão; a data deve estar no formato YYYY-MM-DD. Assim a data exibida não muda a cada acesso nem usa o relógio do usuário. A versão 0.1.1 tem data de atualização 26/11/2026 e remove a duplicação dos dados de sessão e do botão Sair no menu lateral.

## Lançamentos do Culto — versão 0.2.0

Novo menu para quem possui `movements.create` (inclusive Master): entradas em lote por tabela, colagem de oito colunas do Excel ou importação CSV. O acesso aos ministérios continua restrito pelo usuário. Saídas permanecem em Movimentações; não foram adicionados fechamento físico, cadastro de membros, conciliação bancária, relatórios de culto nem modo offline.

No início do lote, selecionar a conta bancária para PIX e a conta de espécie para dinheiro. Só é obrigatória a conta de uma forma efetivamente usada. A coluna `conta` do CSV significa **ministério**, não conta bancária. Cada destinação é uma linha e gera uma entrada individual.

Campos, nesta ordem: `data;conta;categoria;subcategoria;valor;forma;numero_membro;detalhes`. O sistema oferece o modelo com cabeçalho e BOM UTF-8. Usar CSV UTF-8, separador ponto e vírgula, data DD/MM/AAAA, valor brasileiro (50,00) e forma `pix` ou `dinheiro`. Subcategoria, número do membro e detalhes são opcionais. Na colagem, copiar as oito colunas (com ou sem cabeçalho), incluindo as vazias. Preparar número do membro como texto no Excel para não perder zeros já existentes; o sistema não acrescenta zeros. Identificadores e nomes únicos dos cadastros são aceitos; subcategorias são resolvidas dentro da categoria selecionada.

Até 100 linhas por lote, arquivo de no máximo 1 MB e detalhes de até 1.000 caracteres. Cada valor deve ser positivo e respeitar o limite financeiro existente. A validação compartilhada em `shared/worship.ts` trata tabelas e arquivos; o servidor verifica novamente os cadastros ativos, categoria de Entrada/ambas, vínculo com ministério, subcategoria, tipo da conta e acesso do usuário. Erros são indicados por linha/campo e nenhum lote parcialmente válido é registrado.

O usuário gera a prévia, revisa as entradas e totais separados por forma, corrige/exclui linhas se necessário e confirma. Qualquer edição invalida a prévia anterior. As linhas só são gravadas ao confirmar, na mesma transação que os lançamentos de saldo, auditoria e registro de confirmação. SQL em lote usa um número fixo de instruções, sem uma chamada financeira por linha. Triggers reforçam os cadastros/permissões durante a gravação.

Número do membro fica armazenado separadamente, com até quatro caracteres; os detalhes originais também ficam separados. A descrição final é `Detalhes - Membro 10`, somente `Membro 10` se não houver detalhes, ou categoria/subcategoria se ambos estiverem vazios. A edição convencional de uma entrada do lote preserva membro, origem e forma de recebimento, recompõe os detalhes sem repetir o sufixo e mantém os controles anteriores de saldo e auditoria.

Cada confirmação tem uma chave de reenvio vinculada ao usuário e ao conteúdo. Reenviar a mesma confirmação retorna o resultado anterior sem repetir entradas; conteúdo diferente com a mesma chave é rejeitado. Confirmações concorrentes são cobertas pela mesma transação e chave única. Em caso de resposta perdida, a tela bloqueia mudanças e oferece **Reenviar a mesma confirmação**. Somente a confirmação em andamento fica temporariamente em `sessionStorage`, separada por usuário; é recuperada após atualizar a aba e removida após confirmar o resultado. Não é rascunho offline. Uma nova importação confirmada como novo lote representa uma nova operação; não se deduplicam contribuições apenas por terem dados iguais, pois podem ser legítimas.

### Migration e validação

A versão requer `migrations/0006_worship_batches.sql`: tabela de confirmações, três campos opcionais nas operações e triggers de proteção. Dados anteriores permanecem com os novos campos nulos. Aplicar a migration no ambiente correspondente antes de iniciar o Worker novo; não publicar frontend/Worker novos sem ela. O Worker anterior continua usando as colunas antigas. Os testes aplicam todas as migrations somente em D1 local descartável e verificam também atualização de um banco antigo com saldo e movimento existentes.

`npm test` inclui as verificações anteriores, 8 testes adicionais de importação/validação e cenários de API de lote máximo, recuperação, concorrência, permissões, saldo negativo e falha forçada no meio da gravação, comprovando rollback integral. `npm run test:navigation` inclui os 16 testes anteriores e 8 novos fluxos de culto, com dados fictícios. Para repetir: `npm ci`, `npm test`, `npm run build`, `npm run test:navigation` (Chrome instalado).

## Cadastro de membros e seleção por ID/nome — versão 0.3.0

Membros são pessoas identificadas nas contribuições; não são usuários de acesso. O cadastro mantém somente ID textual de 1 a 4 caracteres, nome de até 120 caracteres e controles internos de situação/versão/auditoria. IDs como `10` e `0010` permanecem distintos; não são preenchidos zeros automaticamente. O ID não é editável e não há exclusão física. Um cadastro pode ser inativado e reativado, preservando as referências históricas.

O menu **Membros** permite consultar e buscar pelo ID/nome. `members.view` autoriza consulta; `members.manage` autoriza inclusão, edição de nome, inativação e importação. Perfis administrativos existentes recebem essas permissões na migration 0007; o provisionamento novo também as inclui. Usuários limitados por ministério não administram este cadastro global. Quem lança contribuições recebe em `/worship/options` apenas a lista de membros ativos necessária à seleção, sem dados de contato ou valores financeiros de outras pessoas.

A importação usa CSV UTF-8 com BOM opcional, separador `;` e cabeçalho `id;nome`. Há modelo para baixar. São aceitas até 500 linhas por arquivo e arquivo de até 1 MB. A prévia não grava dados. IDs duplicados no arquivo, campos inválidos ou membros inativos impedem a confirmação integral. IDs existentes com o mesmo nome são ignorados, sem duplicação. Nomes diferentes exigem a opção explícita **Permitir atualizar nomes de IDs existentes**; membros inativos precisam ser reativados manualmente. Confirmação, cadastro e auditoria são atômicos e a mesma chave de confirmação pode ser reenviada sem repetir alterações ou logs. Erros de conexão mantêm o reenvio da mesma importação enquanto a tela estiver aberta.

Nos **Lançamentos do Culto**, o campo é uma seleção pesquisável por ID/nome, apresentando `10 — Nome` ou **Não informado** por padrão. Digitar um nome incompleto sem selecionar uma opção ou informar um ID desconhecido gera erro na prévia; não é transformado silenciosamente em pessoa não identificada. No CSV do culto, `numero_membro` continua sendo o ID cadastrado ou vazio; a estrutura de oito colunas permanece. O literal Não informado também é aceito como ausência de identificação. Não se cria automaticamente um membro ao lançar.

Nas entradas novas, `member_id`, `member_number` e uma cópia de `member_name` são armazenados junto com os detalhes originais. O texto final identifica ID/nome quando fornecidos; sem identificação, não é acrescentado um membro fictício nem o literal Não informado ao histórico. Alterar o nome no cadastro não reescreve operações anteriores. A edição convencional recompõe os detalhes usando a cópia histórica do nome, não o nome atual do cadastro. Registros antigos com apenas número não são associados automaticamente a um novo membro de mesmo ID.

A migration `0007_members.sql` cria o cadastro/importações e acrescenta os campos opcionais nas operações, sem preencher nomes ou alterar os valores financeiros antigos. Um trigger confere que o membro selecionado está ativo e corresponde à identificação gravada no lote novo. O Worker anterior continua compatível com os campos anteriores durante a publicação; a migration deve anteceder o Worker novo.

Foram acrescentados testes unitários de CSV/duplicidade/identificação, cenários de API de lote de 500 membros, concorrência, falha local forçada e rollback, permissões globais/escopo e conservação de nomes históricos. A atualização de banco antigo com número de membro preexistente confirma ausência de associação ou renomeação retroativa. Os testes de navegador cobrem cadastro, upload, atualização explícita, reenvio, perfil de consulta e o combo com Não informado. Não foram inseridos membros fictícios em produção. O guia rápido de duas páginas acompanha esta versão como material separado.
