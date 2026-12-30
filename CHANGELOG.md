# CHANGELOG — APP CCAF

## [0.1.0] — 2026-12-30 · Etapa 1+2 (Consolidação)

### Construído
- **Autenticação CCAF**: login por identificador CCAF **ou** nome de usuário + senha; sem e-mail em qualquer etapa; sessões opacas revogáveis (hash persistido); rate-limit por identificador+IP.
- **Contas criadas pela CCAF**: criação de administradores, auxiliares (permissões granulares), dirigentes e jogadores; **credencial temporária individual** exibida uma única vez; **troca de senha obrigatória** no primeiro acesso (bloqueio total até concluir); expiração da credencial temporária em 7 dias.
- **Recuperação de senha interna**: solicitação no app → fila administrativa → redefinição com registro em auditoria e notificação; entrega sempre presencial/direta.
- **Administração de contas**: listar/filtrar, bloquear/reativar (encerra sessões), regenerar credencial, editar permissões, histórico de acessos por usuário.
- **Clubes**: cadastro pela CCAF (pendente → ativo → suspenso/inativo), escudo (PNG/JPG validados), **campos oficiais protegidos** (nome oficial, sigla, CNPJ, cidade, estado, fundação, cores, modalidade) alteráveis só via solicitação aprovada; campos de contato editáveis pelo dirigente.
- **Ficha institucional em PDF**: logo CCAF, escudo, dados oficiais, dirigente responsável, selo de situação e marca d'água de registro TESTE quando aplicável — gerada sem dependências externas.
- **Jogadores**: cadastro permanente com identificador único (CCAF-JOG-0000); solicitação pelo dirigente → aprovação CCAF (com criação opcional de acesso); histórico de vínculos; estatísticas individuais derivadas de súmulas homologadas.
- **Competições**: criação/edição, situação (planejamento/inscrições/andamento/encerrada), inscrição de clubes (CCAF) e de jogadores (dirigente solicita → CCAF aprova).
- **Partidas e súmulas online**: criação pela CCAF com validação de inscritos; súmula com placar, ocorrências (gol, gol contra, amarelo, vermelho, substituição) e escalações (titulares/reservas); **homologação** restrita; súmula em PDF com assinaturas; bloqueio de edição pós-homologação.
- **Estatísticas**: classificação completa (P J V E D GP GC SG aproveitamento) com desempate, artilharia, cartões por clube, suspensos — **somente de resultados homologados**.
- **Movimentações**: janelas abertas/fechadas somente pela CCAF (fechamento automático por data); contratação de livres, renovação, transferência e desligamento com aprovação; histórico do jogador atualizado; busca de jogador por ID CCAF com nome mascarado entre clubes.
- **Central de Mensagens**: conversas individuais com regras (CCAF↔todos; dirigente↔jogadores/dirigentes do próprio clube; jogador↔dirigente do clube e CCAF); anexos PNG/JPG/PDF até 5 MB validados por magic bytes; não lidas; download apenas pelos participantes.
- **Notificações internas**: por evento (solicitações, homologações, contas, mensagens), badge no menu e na topbar, marcar lidas.
- **Auditoria ampliada**: criações, alterações, aprovações, recusas, bloqueios, redefinições de senha, alterações cadastrais, transferências, homologações, logins/logouts — com usuário, entidade, referência, IP e data; **sem senhas/credenciais**; filtros e paginação.
- **Painéis por perfil**: CCAF (totais + pendências + atividade), dirigente (clube, elenco, partidas, solicitações) e jogador (estatísticas, clube, competições).
- **PWA**: manifest, ícones gerados do logo oficial, instalação, service worker (código network-first; imagens cache-first; **API nunca em cache**).
- **Dados de demonstração**: 3 clubes, 26 jogadores, 1 competição, 6 partidas (4 homologadas), solicitações pendentes e mensagens — **todos identificados como TESTE**.

### Segurança
- Isolamento entre clubes verificado por testes (404/403 em acesso cruzado).
- Permissões: admin (tudo), auxiliar (por permissão), dirigente e jogador (escopo próprio).
- Anexos e mídia validados e protegidos; path traversal bloqueado; dotfiles não servidos.
- Headers: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy.
- Front-end sem chaves ou segredos; `.env` fora do versionamento.

### Testes
- **79 testes de integração/segurança aprovados** (`node scripts/test.js`): login (usuário/ID CCAF), troca obrigatória, política de senha, fluxo clube+dirigente, isolamento, permissões, campos oficiais, solicitações de jogador, regras de mensagens, anexo inválido, súmula/homologação (incl. duplicidade), classificação, movimentações, recuperação interna, bloqueio/reativação, auditoria, PDFs, mídia, ausência de segredos, rate-limit.

### Infra
- Node.js ≥ 22.5 sem **nenhuma** dependência externa; SQLite nativo com migrações versionadas; migração PostgreSQL equivalente preparada para o Supabase futuro.
