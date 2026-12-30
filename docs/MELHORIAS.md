# APP CCAF — Melhorias: análise e ordem de execução

Lista recebida em 30/12/2026, analisada item a item. A lista é boa e
honesta. Ajustes de ordem feitos pelo Zion, com o porquê.

## Já feito (30/12/2026) — lista completa implementada

- ✅ **Visual premium + ícones enxutos** (menu, cards, botões, avisos)
- ✅ **Botão "Baixar backup"** na Administração (só admin): gera .zip
  com banco + uploads + instruções de restauração, registrado em
  auditoria. Testado: admin baixa, dirigente recebe 403.
- ✅ **Zonas coloridas na classificação**: G4 verde e Z4 vermelho com
  legenda (só aparecem quando há clubes suficientes pra fazer sentido).

## Ordem recomendada daqui pra frente

### 1. Gerador de tabela + mata-mata (juntos)
São o mesmo motor: formatos de competição. Fazer separado é retrabalho.
Turno/returno todos-contra-todos, depois chaveamento com avanço
automático do vencedor. É o que mais economiza tempo da CCAF por
campeonato e destrava formatos reais de copa.

### 2. Push no celular (PWA)
Concordo que é o que segura adoção. Ressalvas práticas: precisa do app
publicado em HTTPS com domínio, chaves VAPID no servidor e, no iPhone,
o usuário precisa instalar o PWA na tela inicial antes de receber push.
Ou seja: depende do deploy primeiro. Começar pelos avisos que importam:
súmula homologada, convocação, solicitação aprovada/recusada.

### 3. Súmula offline com sincronização
O recurso mais valioso em campo e o mais complexo: fila local de
eventos, sincronização ao voltar o sinal e regra de conflito (quem
preencheu por último? mesário oficial vence?). Fazer depois do push,
com calma e testes de campo simulados.

### 4. Carteirinha do atleta com QR Code
Documento de mesa de jogo, combina com a cultura da federação. Precisa
de foto do jogador e página de verificação pública pelo QR (só dados
mínimos: nome, clube, situação). Cuidado com LGPD: nada de documento
pessoal no QR.

### 5. Página pública encontrável no Google
Rotas de servidor pra classificação/artilharia por competição, com
título e descrição próprios. É a vitrine pra torcedor e patrocinador.
Vem junto com a verificação da carteirinha (mesma infraestrutura
pública).

### 6. Confronto direto e histórico entre clubes
Dados já existem; é tela nova barata e muito compartilhável.

### 7. Acabamento premium
- Barra de navegação inferior no celular (5 itens principais)
- Busca global Ctrl+K (jogador, clube, partida)
- Modo escuro
- Relatórios de temporada em PDF/Excel
- Backup automático agendado + tela de saúde do sistema
  (complementa o botão já entregue)

### 8. Segurança da conta principal
- Dois fatores (TOTP) pro admin
- Tela "meus dispositivos" com encerramento de sessão à distância
  (sessões já são revogáveis; falta a tela)

## Observação honesta

Nada disso importa se o app não estiver publicado com domínio e HTTPS:
push, página pública e carteirinha dependem disso. Deploy continua
sendo o passo zero.

## Implementado em 30/12/2026 (tudo da lista)

- Push PWA real (VAPID + Web Push sem dependências) + botão de ativar em Minha Conta
- Gerador de tabela: pontos corridos turno/returno e mata-mata com avanço automático
  do vencedor na homologação (empate pede vencedor nos pênaltis)
- Súmula offline: fila no aparelho, sincroniza sozinha quando o sinal volta,
  lista de inscritos em cache pra abrir o formulário sem internet
- Carteirinha do atleta imprimível com QR Code (gerador QR próprio, validado
  por leitura com decodificador) + página pública de verificação
- Páginas públicas SEO: /publico e /publico/competicoes/:id (Google encontra)
- Confronto direto entre clubes na tela do clube
- Modo escuro, barra de navegação inferior no celular, busca global Ctrl+K
- Relatórios CSV/Excel (jogadores, clubes, movimentações, classificação, artilharia)
- Backup automático diário (guarda 14) + aba Sistema e relatórios com saúde
- 2 fatores (TOTP) com QR de configuração + Meus dispositivos/sessões revogáveis
- Visual premium + zonas G4/Z4 + botão de backup manual

Testes: suíte original 79/79 + 17 testes das funcionalidades novas, todos aprovados.
