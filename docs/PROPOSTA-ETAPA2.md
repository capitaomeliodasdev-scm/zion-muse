# PROPOSTA TÉCNICA — CONTINUIDADE DO APP CCAF
## Resposta ao documento "CCAF — Consolidação da Etapa 1" (seções 1 a 9)

Esta proposta responde ponto a ponto aos 10 itens solicitados. **Nada aqui foi implementado além do autorizado** — o que já está entregue e testado está indicado como ENTREGUE; o que depende de decisão da CCAF está como PROPOSTA.

---

## 1. Acesso por identificador CCAF sem e-mail — como foi implementado

**ENTREGUE E TESTADO.**

Modelo adotado (sem armazenar senhas em tabelas próprias na variante Supabase):

- Cada usuário possui um **identificador CCAF único** (`CCAF-ADM-0001`, `CCAF-DIR-0002`, `CCAF-JOG-0007`) gravado junto ao perfil, e um nome de usuário opcional.
- O login aceita **qualquer um dos dois** (`username = ? OR ccaf_id = ?`) mais a senha.
- Na entrega atual (standalone), a senha é validada com **scrypt + salt** individual e a sessão é um token opaco de 256 bits — no banco guarda-se apenas o **hash** do token, nunca o valor.
- **Na migração para Supabase** (quando autorizada): o identificador CCAF passa a ser o `phone` (formato livre) ou o e-mail interno `ccaf-dir-0002@ccaf.local` do `auth.users` — ambos permitem login nativo pelo Supabase Auth **sem e-mail real**. A tabela `users` do aplicativo mantém apenas perfil, vínculos e estado; **nenhuma senha em tabela própria**. (Esta é a solução técnica recomendada: o Supabase Auth exige um identificador canônico; usamos um identificador sintético derivado do CCAF ID, invisível para o usuário, que continua digitando `CCAF-DIR-0002`.)

## 2. Recuperação administrativa de senhas — como funciona

**ENTREGUE E TESTADO.**

1. Usuário solicita recuperação na tela de login (informando identificador ou usuário).
2. A solicitação entra na fila `password_reset_requests` (uma ativa por usuário) e notifica todos os administradores.
3. O administrador analisa na aba **Administração → Recuperações**.
4. Ao **redefinir**: o sistema gera nova credencial temporária (exibida uma única vez), encerra todas as sessões do usuário, marca `must_change_password` e registra em auditoria (`recuperacao.redefinida`) com autor e data. É possível também **recusar**, com motivo registrado e notificado.
5. A entrega ao usuário é **presencial/direta** — o sistema nunca envia credencial por e-mail.
6. Redefinição sem autorização é impossível: o endpoint exige perfil admin e toda operação fica registrada.

## 3. Central de Mensagens — estrutura

**ENTREGUE E TESTADA.**

- Tabela `messages` (remetente, destinatário, corpo, anexo, lida em) com índices para conversas e não lidas.
- **Regras de comunicação validadas no servidor** (não apenas no front):
  - CCAF (admin/auxiliar) ↔ dirigentes e jogadores de qualquer clube;
  - Dirigente ↔ dirigentes e jogadores **do próprio clube**;
  - Jogador ↔ dirigentes do próprio clube e CCAF;
  - Bloqueado: dirigente de clubes diferentes entre si e jogador ↔ jogador.
- Anexos: PNG, JPG e PDF até 5 MB, validados por **magic bytes**, com nome aleatório no storage e acesso **apenas aos participantes da conversa**.
- Interface: lista de conversas com não lidas, busca de contatos permitidos, thread com bolhas, indicador "lida/enviada", download seguro de anexos via fetch autenticado.

## 4. Alterações necessárias no banco — já aplicadas

**ENTREGUE.** Nenhuma alteração pendente nesta etapa. A estrutura criada já contempla os pedidos da consolidação: `password_reset_requests`, `change_requests`, `messages`, `transfer_windows`/`transfer_requests`, `player_requests`, `audit_logs` ampliado, `notifications`, `sessions`. Migrações versionadas garantem evolução sem reconstrução.

## 5. Auditoria ampliada — como ficou

**ENTREGUE E TESTADA.** A `audit_logs` registra **usuário responsável, ação, entidade, referência, detalhes (JSON), IP e data** para: criações, alterações, aprovações, recusas, bloqueios/reativações, redefinições e regenerações de senha, alterações cadastrais, transferências e movimentações, homologações de resultado, logins/logouts e mensagens enviadas. Filtros por operação, período, texto e paginação na interface. Teste automatizado garante que **nenhuma senha ou credencial aparece** no histórico (sanitização com lista de chaves proibidas).

## 6. Solicitações oficiais — implementação

**ENTREGUE E TESTADA.** Dirigente solicita alteração de campo oficial com justificativa (uma pendente por campo); CCAF aprova ou recusa com nota; a aprovação **aplica o valor automaticamente** ao clube, notifica os dirigentes e grava auditoria (valor anterior → novo). O dirigente jamais edita campos oficiais diretamente — verificado por teste.

## 7. Ficha PDF — como é gerada

**ENTREGUE E TESTADA.** Gerada pelo servidor a partir do cadastro: logo CCAF em cartão, escudo (ou monograma da sigla quando não houver), nome oficial, sigla, CNPJ, cidade/estado, modalidade, fundação, cores, dirigente responsável com identificador, **selo de situação cadastral** colorido e, quando aplicável, carimbo "REGISTRO DEMONSTRATIVO (TESTE)". Documento A4 imprimível com rodapé institucional e data de geração — **sem dependências externas** (PDF escrito em JavaScript puro, logo embutido como XObject).

## 8. Testes realizados

**79 testes automatizados aprovados** cobrindo: autenticação (usuário/ID CCAF), troca obrigatória e política de senha, fluxo completo clube→dirigente, isolamento entre clubes, permissões por perfil, proteção de campos oficiais, solicitações de jogador, regras da Central de Mensagens, validação de anexos, súmulas e homologação (inclusive duplicidade e bloqueio pós-homologação), classificação, movimentações, recuperação de senha, bloqueio/reativação com encerramento de sessões, auditoria, PDFs, mídia, ausência de segredos no front-end e rate-limit. Mais: navegação automatizada em navegador real (20 rotas × perfis, 0 erros JS) e validação visual desktop/mobile.

## 9. Riscos e limitações técnicas

- **Identidade no Supabase Auth**: o Auth exige um identificador canônico (e-mail ou telefone). A solução do item 1 (identificador sintético) resolve sem expor e-mail real; risco baixo, mas exige atenção na migração dos usuários existentes.
- **SQLite na entrega standalone**: atende plenamente o volume da CCAF (dezenas de clubes, milhares de jogadores); a migração PostgreSQL já está preparada e é recomendada apenas quando houver decisão de infraestrutura.
- **Anexos em base64**: para os tamanhos limitados (≤ 5 MB) o desempenho é adequado; na migração Supabase, passa a upload direto no Storage (melhor).
- **Votação popular** (etapa futura): exige proteção anti-abuso (captcha/limites) por ser pública — planejada com cautela.
- **Súmula offline**: complexidade elevada (sincronização e conflitos); permanece como evolução posterior, conforme o documento original.

## 10. Sequência recomendada de implementação

| # | Frente | Situação |
|---|---|---|
| 1 | Autenticação sem e-mail + contas pela CCAF | ✔ Entregue |
| 2 | Recuperação interna + administração de contas | ✔ Entregue |
| 3 | Central de Mensagens | ✔ Entregue |
| 4 | Solicitações oficiais + ficha PDF | ✔ Entregue |
| 5 | Auditoria ampliada | ✔ Entregue |
| 6 | Súmulas, homologação, estatísticas, movimentações | ✔ Entregue |
| 7 | **Migração Supabase/PostgreSQL** (quando autorizada) | Migração RLS pronta; executar em ambiente de teste → validar 79 testes → promover |
| 8 | Domínio + HTTPS + publicação | Requer definição da CCAF |
| 9 | Etapas 5–8 do plano original (votação, páginas públicas, convocações, patrocinadores, API pública) | Aguardando autorização, conforme REGRA PRINCIPAL |

---

**DIRETRIZ MANTIDA: PRIMEIRO FUNCIONAR. DEPOIS EXPANDIR.**

Nenhuma funcionalidade originalmente aprovada foi descartada. O projeto está preservado, versionado e pronto para crescer — cada frente acima é independente e testada.
