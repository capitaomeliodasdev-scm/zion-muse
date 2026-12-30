# APP CCAF — caminho certo pra publicar

## Por que não é só jogar na Vercel?

O APP CCAF é um servidor Node que fica ligado direto e guarda o banco
SQLite e os uploads em arquivos no disco (`DATA_DIR`). Na Vercel o disco
é temporário: banco e anexos se perderiam a cada deploy.

O que esse app precisa é de **um servidor sempre ligado + disco
permanente**. Frontend e backend vão juntos no mesmo serviço, então não
precisa separar nada.

## Opções (preços conferidos em 30/12/2026)

| Opção | Custo/mês | Disco permanente | Trabalho de manutenção |
|---|---|---|---|
| **Railway Hobby** (recomendado pra começar) | US$ 5 (inclui US$ 5 de uso) | Volume até 5 GB | Quase zero: deploy automático do GitHub |
| Render Starter | US$ 7 + disco US$ 0,25/GB | Disco pago, snapshot diário | Quase zero |
| VPS (ex.: Hetzner) | ~€ 6 | Disco da máquina | Você/zion cuida de sistema, HTTPS, updates e backup |

A Vercel continua útil depois: páginas públicas, site institucional ou
uma frente separada. O app de gestão mora no servidor com disco.

## Preparado neste projeto

- `Dockerfile` — imagem de produção (Node 24, usuário sem privilégio,
  healthcheck em `/api/health`, dados em `/data`)
- `railway.json` — build por Dockerfile + healthcheck
- `render.yaml` — serviço + disco de 5 GB montado em `/data`
- `SEED_DEMO=false` — em produção cria **só o administrador**, sem
  contas e dados TESTE com senhas conhecidas

## Passo a passo (Railway)

1. Código no GitHub (repositório do APP CCAF).
2. Railway: New Project → Deploy from GitHub repo → escolher o repo.
3. No serviço, adicionar **Volume** montado em `/data`.
4. Variáveis de ambiente:
   - `DATA_DIR=/data`
   - `SEED_DEMO=false`
   - `ADMIN_USERNAME=admin`
   - `ADMIN_INITIAL_PASSWORD=` (senha forte, só você sabe; o app exige
     troca no primeiro acesso)
5. Gerar domínio público (Settings → Networking) e testar `/api/health`.
6. Entrar como admin, trocar a senha e criar as contas reais.
7. Domínio próprio depois, quando quiser (ex.: `app.ccaf.com.br`).

## Checklist antes de abrir pra valer

- [ ] `SEED_DEMO=false` e senha inicial forte fora do código
- [ ] Volume/disco permanente montado em `/data`
- [ ] Backup da pasta de dados testado (copiar e restaurar)
- [ ] HTTPS ativo (Railway/Render já entregam)
- [ ] Testes rodados: `npm test` contra o servidor (79 testes)
- [ ] Contas TESTE inexistentes em produção

## Atualizações depois de publicado

Push na branch principal do GitHub → deploy automático. Melhorias em
branch separada → preview pra aprovar antes de ir pra produção.

## E a Vercel?

O projeto inclui `vercel.json` + `api/index.js` e **roda na Vercel**, mas com
uma verdade importante: o disco da Vercel é temporário, então banco e uploads
**não persistem** entre deploys/reinícios. Serve pra demonstração e vitrine.

Pra produção de verdade (dados oficiais da CCAF), o caminho é:
- **Railway/Render/VPS** com disco permanente (recomendado), ou
- Vercel na frente + backend/banco fora (migração pra PostgreSQL/Supabase,
  migrações já preparadas em `migrations/postgres/`).

Não coloque dados oficiais numa hospedagem que apaga o disco.
