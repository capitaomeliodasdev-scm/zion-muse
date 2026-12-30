# APP CCAF — Plataforma de Gestão Esportiva

Aplicação web completa (SPA + API REST + PWA) da **Confederação CCAF** para administrar clubes, dirigentes, jogadores, competições, partidas, súmulas, estatísticas, mensagens e movimentações.

**Princípio do projeto: BÁSICO FEITO. FUNCIONAL, PROFISSIONAL E PREPARADO PARA CRESCER.**

---

## ✅ O que está implementado

| Módulo | Status | Descrição |
|---|---|---|
| Autenticação | ✔ | Login por **identificador CCAF ou usuário** + senha. Sem e-mail. Sessões opacas revogáveis, hash scrypt, rate-limit |
| Contas pela CCAF | ✔ | CCAF cria todas as contas (admin, auxiliar, dirigente, jogador) com **credencial temporária individual** e troca obrigatória no 1º acesso |
| Recuperação de senha | ✔ | Fluxo **interno**: usuário solicita no app → CCAF analisa → redefine → entrega nova credencial (nunca por e-mail) |
| Administração de contas | ✔ | Criar, bloquear, reativar, regenerar credencial, permissões granulares de auxiliar, histórico de acessos |
| Central de Mensagens | ✔ | Conversas individuais, anexos (PNG/JPG/PDF), não lidas, regras: CCAF↔todos; dirigente↔próprio clube |
| Solicitações de alteração oficial | ✔ | Dirigente solicita (nome, sigla, CNPJ…); CCAF aprova/recusa; aplicação automática |
| Ficha institucional PDF | ✔ | Documento com logo, escudo, dados oficiais e selo de situação — gerado sem dependências |
| Clubes e jogadores | ✔ | Cadastro permanente, identificador único (CCAF-JOG-0001), histórico de vínculos, solicitações de jogador com aprovação |
| Competições e inscrições | ✔ | Múltiplas competições, inscrição de clubes/jogadores com aprovação CCAF |
| Partidas e súmulas | ✔ | Súmula online (placar, gols, cartões, substituições, escalações), **homologação**, PDF de súmula |
| Estatísticas | ✔ | Classificação, artilharia, cartões por clube, suspensos — derivadas **somente de súmulas homologadas** |
| Movimentações | ✔ | Janelas controladas pela CCAF; contratação/renovação/transferência/desligamento com aprovação |
| Auditoria | ✔ | Todas as operações importantes: quem, o quê, quando, referência. **Sem senhas** |
| Notificações | ✔ | Internas, com link direto, badges no menu |
| PWA | ✔ | Instalável, ícones gerados do logo oficial, service worker com estratégia segura (API nunca em cache) |
| Segurança | ✔ | Isolamento entre clubes, permissões por perfil, proteção de anexos, headers de segurança, dotfiles bloqueados |

**79 testes de integração/segurança aprovados** (ver `scripts/test.js`).

---

## 🚀 Como executar

Requisito único: **Node.js ≥ 22.5** (testado no Node 24). Não há dependências externas — nem banco separado, nem npm install.

```bash
# 1. Configurar (opcional — há padrões sensatos)
cp .env.example .env        # ajuste PORT, ADMIN_USERNAME, ADMIN_INITIAL_PASSWORD…

# 2. Iniciar
node server/index.js

# 3. Acessar
#    http://localhost:3000
```

Na primeira execução o banco SQLite é criado em `./data/ccaf.db` (migrações versionadas aplicadas) e, se vazio, recebe **dados de demonstração identificados como TESTE**.

### Contas de demonstração (senha temporária — o sistema exigirá troca no 1º acesso)

| Perfil | Identificador CCAF | Usuário | Senha temporária |
|---|---|---|---|
| Administrador | CCAF-ADM-0001 | `admin` | `Ccaf@Admin2026` (ou `ADMIN_INITIAL_PASSWORD`) |
| Auxiliar | CCAF-AUX-0001 | `auxiliar1` | `Ccaf@Aux2026` |
| Dirigente | CCAF-DIR-0001/2/3 | `dir.alvinegro`, `dir.esporte`, `dir.atletico` | `Ccaf@Dir2026` |
| Jogador | CCAF-JOG-0001 | `jogador.carlos` | `Ccaf@Jog2026` |

### Scripts npm

```bash
npm start          # inicia o servidor
npm run seed       # aplica seed se o banco estiver vazio
npm run reset      # recria o banco do zero (apaga dados!) + seed
npm test           # suíte de testes (requer servidor rodando em :3999 ou BASE_URL)
npm run icons      # regenera ícones do PWA a partir do logo
```

### Variáveis de ambiente (`.env`)

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | 3000 | Porta HTTP |
| `HOST` | 0.0.0.0 | Interface de escuta |
| `DATA_DIR` | ./data | Banco SQLite + uploads (backup = copiar esta pasta) |
| `ADMIN_USERNAME` | admin | Usuário do administrador inicial |
| `ADMIN_INITIAL_PASSWORD` | Ccaf@Admin2026 | Senha temporária inicial do admin |
| `TEMP_PASSWORD_TTL_DAYS` | 7 | Validade da credencial temporária |
| `TOKEN_TTL_DAYS` | 30 | Validade da sessão |
| `MAX_UPLOAD_MB` / `MAX_IMAGE_MB` | 5 / 2 | Limites de anexo/escudo |

---

## 🏗 Arquitetura

```
ccaf-app/
├── server/               # Back-end — Node puro, ZERO dependências
│   ├── index.js          # Servidor HTTP + estáticos + segurança
│   ├── seed.js           # Dados de demonstração (TESTE)
│   ├── lib/
│   │   ├── db.js         # SQLite nativo (node:sqlite) + migrações versionadas
│   │   ├── env.js        # Configuração via .env
│   │   ├── http.js       # Roteador, sessões, permissões, rate-limit
│   │   ├── passwords.js  # scrypt + política de senha + credencial temporária
│   │   ├── audit.js      # Auditoria (nunca registra senhas)
│   │   ├── notify.js     # Notificações internas
│   │   ├── maps.js       # Mapeadores entidade → API (sem dados sensíveis)
│   │   ├── pdf.js        # Gerador de PDF puro (Helvetica/WinAnsi)
│   │   ├── png.js        # Codec PNG puro (ícones e imagens no PDF)
│   │   └── fichas.js     # Ficha do clube + Súmula em PDF
│   └── routes/           # /api/v1: auth, users, clubs, players,
│                         #   competitions, matches, messages,
│                         #   requests, notifications, dashboard
├── migrations/
│   ├── sqlite/           # Migrações versionadas (fonte oficial)
│   └── postgres/         # Equivalente PostgreSQL p/ futura migração Supabase
├── public/               # Front-end SPA + PWA (sem build, sem framework)
│   ├── index.html        # Shell
│   ├── css/app.css       # Design system CCAF (azul-marino/amarelo/verde)
│   ├── js/               # app.js (router), api.js, store.js, ui.js
│   │   └── views/        # 18 telas
│   ├── assets/logo.png   # Logo oficial
│   ├── icons/            # Ícones PWA gerados do logo
│   ├── manifest.webmanifest
│   └── sw.js             # Service worker (rede-first p/ código; API nunca em cache)
├── scripts/
│   ├── test.js           # 79 testes de integração/segurança
│   └── gen-icons.js      # Geração de ícones
└── docs/                 # Relatório técnico e proposta de continuidade
```

### Decisões técnicas

- **Zero dependências**: servidor e front-end não usam npm externos. SQLite nativo do Node, scrypt nativo, PDF/PNG gerados em JavaScript puro. Nada para instalar, nada para quebrar, sem supply-chain.
- **Migrações versionadas**: `migrations/sqlite/*.sql` aplicadas com registro em `_migrations`. O PostgreSQL equivalente está em `migrations/postgres/` para a migração futura ao Supabase (ver `docs/PROPOSTA-ETAPA2.md`).
- **Sessões opacas**: token aleatório de 256 bits; apenas o **hash** é persistido; revogação total ao bloquear conta/trocar senha/redefinir credencial.
- **Autorização em duas camadas**: middleware por rota (perfil/permissão) **e** verificação de posse (clube do dirigente, participante da conversa, etc.) em cada handler.
- **Auditoria completa**: toda operação importante grava usuário, ação, entidade, referência, IP e data — com sanitização que bloqueia qualquer chave sensível.
- **PDF sem dependências**: ficha do clube e súmula com o logo CCAF embutido como XObject FlateDecode; fontes Helvetica/WinAnsi com acentuação.

---

## 🔒 Segurança (verificada por testes)

- Senhas com **scrypt + salt** individual; política mínima de 8 caracteres com letra e número
- **Isolamento entre clubes**: dirigente/jogador acessam somente o próprio clube (404 para outros)
- **Permissões administrativas**: dirigente jamais acessa usuários/auditoria/criação; auxiliar só o que receber
- **Campos oficiais protegidos**: alteração somente via solicitação aprovada
- **Anexos validados por magic bytes** (não por extensão) e servidos apenas aos participantes da conversa
- **Rate limit** no login (5 tentativas → 10 min de bloqueio por identificador+IP)
- **Sem segredos no cliente**: chaves apenas no servidor; `.env` no `.gitignore`; dotfiles bloqueados no HTTP
- **Headers de segurança**: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy
- **Service worker**: API nunca armazenada em cache; código sempre revalidado

## 📦 Backup e operação

- **Backup**: copiar a pasta `DATA_DIR` (banco + uploads). Recomenda-se rotina diária.
- **Restaurar**: parar o servidor, substituir a pasta, iniciar.
- **Produção**: usar HTTPS (proxy reverso com TLS) e `HOST` restrito conforme necessário.

## 🗺 Roadmap (etapas futuras — requerem autorização da CCAF)

Votação "melhor jogador" por partida · Páginas públicas das competições · Convocações · Patrocinadores · API pública documentada · Súmula offline com sincronização · Integração com os demais módulos da CCAF.

Ver `docs/PROPOSTA-ETAPA2.md` para o plano detalhado de migração para Supabase/PostgreSQL quando a CCAF autorizar.
