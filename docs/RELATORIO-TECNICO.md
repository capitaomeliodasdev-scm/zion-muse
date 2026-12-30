# RELATÓRIO TÉCNICO — APP CCAF · Etapa 1+2 (Consolidada)

**Data:** 30/12/2026 · **Versão:** 0.1.0 · **Status:** Funcional e testado

---

## 1. O que foi construído

Plataforma completa de gestão esportiva da CCAF, entregue **pronta para rodar** com back-end, front-end, PWA, banco de dados e testes:

- **Autenticação sem e-mail** — login por **identificador CCAF** (ex.: CCAF-DIR-0001) **ou** nome de usuário + senha. Todas as contas são criadas pela CCAF com **credencial temporária individual** (exibida uma única vez) e **troca de senha obrigatória** no primeiro acesso — o sistema bloqueia qualquer outra operação até a troca.
- **Administração de contas** — criação de administradores, auxiliares (com permissões granulares), dirigentes e jogadores; bloqueio/reativação (encerra sessões ativas); regeneração de credencial; histórico de acessos por usuário.
- **Recuperação de senha 100% interna** — o usuário solicita no próprio aplicativo; a solicitação entra na fila administrativa; a CCAF redefine e entrega a nova credencial diretamente. Nenhum fluxo de e-mail, link de ativação ou serviço externo.
- **Clubes com dados oficiais protegidos** — nome oficial, sigla, CNPJ, cidade/estado, fundação, cores e modalidade só mudam via **Solicitação de Alteração Oficial** aprovada pela CCAF. Campos de contato ficam a cargo do dirigente.
- **Ficha Institucional em PDF** — logo CCAF, escudo, dados oficiais, dirigente responsável, situação cadastral em selo colorido, marca de registro TESTE quando aplicável. Gerada pelo servidor **sem dependências externas**.
- **Jogadores** — cadastro permanente com identificador único; dirigente **solicita**, CCAF **aprova** (com criação opcional do acesso do jogador); histórico completo de vínculos.
- **Competições e inscrições** — múltiplas competições por temporada; inscrição de clubes e jogadores com aprovação da CCAF.
- **Partidas e Súmulas online** — placar, ocorrências (gol, gol contra, cartões, substituições), escalações titulares/reservas; **homologação restrita** a autorizados; súmula em PDF com campos de assinatura; nada editável após homologação.
- **Estatísticas oficiais** — classificação completa com critérios de desempate, artilharia, cartões por clube e suspensos — calculadas **exclusivamente** de súmulas homologadas.
- **Movimentações** — janelas abertas/fechadas apenas pela CCAF (com fechamento automático por data); contratação de jogadores livres, renovação, transferência e desligamento — sempre com aprovação e histórico.
- **Central de Mensagens interna** — conversas individuais com regras claras (CCAF ↔ todos; dirigente ↔ próprio clube), anexos PNG/JPG/PDF validados, contagem de não lidas, notificações. **Sem WhatsApp, sem e-mail.**
- **Auditoria ampliada** — criações, alterações, aprovações, recusas, bloqueios, redefinições de senha, alterações cadastrais, transferências, homologações, logins. Registra responsável, operação, entidade, referência, IP e data. **Nunca senhas.**
- **Painéis por perfil** — CCAF (indicadores + pendências + atividade), Dirigente (clube, elenco, partidas, solicitações) e Jogador (estatísticas, clube, competições).
- **PWA instalável** — ícones gerados a partir do logo oficial; service worker com estratégia segura (API jamais em cache).

## 2. Estrutura do banco (SQLite — fonte oficial na entrega)

20 tabelas: `users`, `clubs`, `players`, `player_history`, `player_requests`, `competitions`, `competition_clubs`, `competition_players`, `matches`, `match_events`, `match_lineups`, `messages`, `change_requests`, `password_reset_requests`, `transfer_windows`, `transfer_requests`, `audit_logs`, `notifications`, `sessions`, `_migrations`.

Migrações versionadas em `migrations/sqlite/` (aplicadas automaticamente, com registro). A versão **PostgreSQL/Supabase com Row Level Security** completa está em `migrations/postgres/0001_init.sql` — pronta para quando a CCAF autorizar a migração.

## 3. API REST `/api/v1`

| Grupo | Endpoints principais |
|---|---|
| Auth | `POST /auth/login` · `GET /auth/me` · `POST /auth/logout` · `POST /auth/change-password` · `POST /auth/recover-request` |
| Usuários (CCAF) | `GET/POST /users` · `PATCH /users/:id` · `POST /users/:id/{block,unblock,regenerate-credential}` · `GET /users/:id/access-history` · `GET /password-reset-requests` · `POST /password-reset-requests/:id/resolve` |
| Clubes | `GET/POST /clubs` · `GET/PATCH /clubs/:id` · `POST /clubs/:id/status` · `POST /clubs/:id/shield` · `GET /clubs/:id/sheet.pdf` |
| Jogadores | `GET/POST /players` · `GET/PATCH /players/:id` · `GET /players/lookup` · `POST /players/request` · `GET /players/requests` · `POST /players/requests/:id/decide` · `POST /players/:id/create-access` |
| Competições | `GET/POST /competitions` · `GET/PATCH /competitions/:id` · `POST /competitions/:id/{clubs,players}` · `GET /competitions/:id/{players,standings,scorers,stats}` · `POST /competition-players/:id/decide` |
| Partidas | `GET/POST /matches` · `GET/PATCH /matches/:id` · `POST /matches/:id/{sheet,homologate}` · `GET /matches/:id/sheet.pdf` |
| Mensagens | `GET /messages/{contacts,unread-count,conversations,with/:id}` · `POST /messages` · `GET /messages/attachments/:id` |
| Solicitações/Movim. | `GET/POST /change-requests` · `POST /change-requests/:id/decide` · `GET/POST /transfer-windows` · `POST /transfer-windows/:id/close` · `GET/POST /transfer-requests` · `POST /transfer-requests/:id/decide` |
| Outros | `GET /dashboard` · `GET/POST /notifications…` · `GET /audit` · `GET /media/:folder/:file` |

## 4. Segurança — resultados dos testes (equivalentes RLS)

**79/79 testes aprovados** (`node scripts/test.js`):

| Verificação exigida pela CCAF | Resultado |
|---|---|
| Login do administrador | ✔ por usuário e por identificador CCAF |
| Cadastro de clube + criação do dirigente | ✔ com credencial temporária única |
| Primeiro acesso e troca de senha | ✔ bloqueio total até concluir; política de senha |
| Isolamento dos dados dos clubes | ✔ dirigente vê só o próprio clube (404 nos demais) |
| Permissões administrativas | ✔ dirigente/auxiliar sem permissão recebem 403 |
| Proteção de documentos | ✔ PDFs e anexos exigem autenticação/participação |
| Ausência de chaves no front-end | ✔ verificado por teste automatizado |
| Ausência de credenciais no repositório | ✔ `.env` no `.gitignore`; dotfiles bloqueados no HTTP |
| Rate-limit / força bruta | ✔ 5 falhas → bloqueio de 10 min (429) |
| Auditoria sem senhas | ✔ sanitização com lista de chaves proibidas |

Adicionalmente: rate-limit, validação de anexo por **magic bytes** (não por extensão), path traversal bloqueado, headers de segurança (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy), sessões opacas com hash e revogação total em bloqueio/troca/redefinição.

## 5. Testes executados

- **79 testes de integração/segurança** — fluxos completos de negócio e todas as verificações de segurança acima (saída completa na execução de `npm test`).
- **Testes de navegador (headless)** — login dos 4 perfis, troca obrigatória de senha, e navegação em **todas as 20 rotas** com **0 erros de JavaScript**; validação visual desktop (1440px) e mobile (390px).
- **Validação estrutural de PDF** — magic bytes, xref, fontes, imagens embutidas e extração de texto (ficha e súmula conferidas).

## 6. Dados de demonstração (identificados como TESTE)

3 clubes (TAF, TEC, TAC), 26 jogadores, 1 competição ("Copa Teste CCAF 2026"), 6 partidas (4 homologadas, 1 aguardando homologação), 1 solicitação de jogador, 1 alteração oficial de CNPJ, 1 recuperação de senha, 1 janela aberta, 1 contratação pendente, mensagens e notificações. **Todos com `is_test = 1`** e selo "TESTE" na interface. O relatório e o painel mostram a mesma realidade — não há divergência de contagens.

## 7. Problemas encontrados e resolvidos durante o desenvolvimento

1. Numeração de objetos no gerador de PDF corrigida (imagens embutidas).
2. Cache HTTP de módulos JS ajustado para `no-cache` (o service worker agora usa network-first para código).
3. Referências de helper sem prefixo `ui.` em 3 telas — corrigidas e verificadas por navegação automatizada com 0 erros.

## 8. Pendências / decisões que dependem da CCAF

- **Migração para Supabase/PostgreSQL** — migração com RLS já escrita (`migrations/postgres/`); requer a definição do projeto Supabase da CCAF (ver `docs/PROPOSTA-ETAPA2.md`).
- **Domínio e HTTPS** — `app.ccaf.com.br` a configurar no momento da publicação.
- **Logo definitivo** — os ícones do PWA foram gerados do logo fornecido; se houver versão final diferente, basta substituir `public/assets/logo.png` e rodar `npm run icons`.
- **Etapas futuras do plano original** — votação melhor jogador, páginas públicas, convocações, patrocinadores, API pública, súmula offline. Nada foi descartado; tudo permanece no roadmap conforme o documento de especificação.

## 9. Como executar

```bash
cp .env.example .env   # opcional
node server/index.js   # http://localhost:3000
```

Requisito: Node.js ≥ 22.5. **Zero dependências para instalar.**
