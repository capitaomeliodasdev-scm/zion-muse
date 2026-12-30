# APP CCAF — Guia de uso real

Guia direto pra organizar a competição de verdade, sem dados de teste.
Segue a ordem: cada passo depende do anterior.

## 1. Primeiro acesso

1. Entre com o usuário e a senha temporária que você recebeu.
2. O sistema vai pedir pra trocar a senha logo no primeiro acesso. Troque e guarde a nova senha num lugar seguro — ela é a chave da administração.
3. Em **Minha Conta**, ative a verificação em 2 fatores (2FA) do administrador. Leva um minuto e protege a conta principal.
4. Nunca compartilhe a senha do administrador. Cada dirigente e auxiliar tem o acesso próprio dele.

Na tela inicial aparece o checklist **Primeiros passos**. Ele some sozinho quando clubes, campeonato e tabela estiverem prontos.

## 2. Ordem de cadastro

### Passo 1 — Clubes (com escudo)

Em **Clubes → Novo clube**, cadastre um por um: nome, sigla, cidade e o **escudo do time** (envie a imagem do escudo no cadastro ou na edição do clube). O escudo aparece na tabela, nos jogos e na página pública — é o que deixa tudo com cara de campeonato de verdade.

Dica: peça os escudos aos dirigentes antes, em PNG ou JPG. Imagem quadrada fica melhor.

### Passo 2 — Jogadores (com foto)

Em **Jogadores**, cadastre o elenco de cada clube: nome, posição, número da camisa e a **foto do jogador**. A foto aparece no perfil e na carteirinha com QR code, que serve pra conferir a identidade do atleta no dia do jogo.

### Passo 3 — Campeonato e inscrição dos clubes

Em **Campeonatos → Criar campeonato**: nome, temporada e formato. Depois inscreva os clubes participantes e aprove as inscrições dos jogadores.

### Passo 4 — Gerar a tabela

Dentro do campeonato, use **Gerar tabela**:

- **Pontos corridos**: todos contra todos. Escolha turno único ou turno e returno, a data da primeira rodada e o intervalo entre rodadas.
- **Mata-mata**: quartas, semifinal e final. Quem vence avança sozinho pra próxima fase quando o resultado é confirmado. Empate no mata-mata pede o vencedor nos pênaltis.

Confira datas e locais antes de divulgar. Dá pra ajustar jogo a jogo depois.

### Passo 5 — Acessos dos dirigentes

Em **Administração → Usuários**, crie o acesso de cada dirigente, ligado ao clube dele. Entregue usuário e senha temporária em particular (não em grupo). No primeiro acesso, cada um troca a própria senha.

## 3. No dia do jogo: súmula e resultado

1. Abra o jogo em **Jogos** e preencha a **súmula**: escalação, gols, cartões e substituições.
2. Sem internet no campo? Preencha mesmo assim — a súmula fica guardada no celular e envia sozinha quando o sinal voltar.
3. Depois do jogo, a administração confere e **confirma o resultado** (homologa). Só resultado confirmado entra na tabela, na artilharia e na página pública.
4. No mata-mata, confirmar o resultado já coloca o vencedor na próxima fase.

Regra de ouro: resultado só vale depois de confirmado. Isso evita briga de tabela.

## 4. Link público pra torcida

Cada campeonato tem uma página pública, sem login: tabela com zonas coloridas, próximos jogos, últimos resultados e artilharia.

- Lista de campeonatos: `/publico`
- Página de um campeonato: `/publico/competicoes/<número>`

Compartilhe esse link no WhatsApp da torcida. É a vitrine da competição — por isso escudo e foto fazem diferença.

## 5. Backup: antes de cada rodada

Em **Administração → Sistema e relatórios**, clique em **Baixar backup** antes de cada rodada e guarde o arquivo fora do servidor (seu computador, Google Drive, pendrive). O backup traz o banco completo e as imagens enviadas.

Também dá pra baixar relatórios em planilha (jogadores, clubes, classificação, artilharia) na mesma tela.

Se algo der errado, é esse arquivo que salva a competição. Backup que ninguém testou é só esperança: de vez em quando, confira se o arquivo abre e tem tamanho maior que zero.

## 6. Aviso importante sobre a hospedagem

**Na Vercel, os dados não persistem.** Ela serve pra mostrar o app funcionando e pra testar, mas o disco lá é temporário: clubes, jogadores, escudos, fotos e resultados cadastrados podem sumir quando o servidor reinicia. Não rode a competição oficial só na Vercel.

**Pra uso oficial**, o app precisa rodar onde o disco é permanente — Railway, Render ou um VPS, com volume ligado na pasta de dados (`DATA_DIR`). O passo a passo está em [DEPLOY.md](DEPLOY.md). Nesse ambiente:

- `SEED_DEMO=false` — nasce limpo, sem contas e dados de teste, só o administrador.
- Senha inicial forte do administrador definida fora do código (`ADMIN_INITIAL_PASSWORD`).
- Backup baixado antes de cada rodada (passo 5).

Resumo: Vercel é a vitrine. Competição de verdade, com dado que não pode sumir, é no servidor com disco permanente.
