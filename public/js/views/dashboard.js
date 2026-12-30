// ============================================================
// APP CCAF — Painel (dashboard por perfil)
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

function matchCards(list) {
  if (!list?.length) return ui.emptyState('Sem partidas');
  return `<div class="grid" style="gap:12px">${list.map(m => `
    <div class="card card-pad rowclick" data-match="${m.id}" style="cursor:pointer;padding:14px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span class="badge navy" style="flex:none">${m.round ? m.round + 'ª rodada' : 'Partida'}</span>
      <div class="club-cell" style="flex:1;justify-content:flex-end">${ui.crest(m.home)}<span class="nm" style="white-space:nowrap">${ui.esc(m.home?.abbreviation || '')}</span></div>
      <b style="font-size:16px;color:var(--navy-800)">${m.placar || '×'}</b>
      <div class="club-cell" style="flex:1"><span class="nm" style="white-space:nowrap">${ui.esc(m.away?.abbreviation || '')}</span>${ui.crest(m.away)}</div>
      <span style="color:var(--muted);font-size:12px;white-space:nowrap">${ui.fmtDateTime(m.date_time)}</span>
      ${ui.badge(m.sheet_status)}
    </div>`).join('')}</div>`;
}

function heroNextMatch(m, fallbackTitle, fallbackSub) {
  if (!m) return `<div class="hero-card"><div class="hero-eyebrow">CCAF</div>
    <h2>${fallbackTitle}</h2><p>${fallbackSub}</p></div>`;
  return `<div class="hero-card rowclick" data-match="${m.id}" style="cursor:pointer">
    <div class="hero-eyebrow">Próximo jogo · ${ui.fmtDateTime(m.date_time)}</div>
    <div class="hero-match">
      <div class="hero-team">${ui.crest(m.home, 'crest-lg')}<span>${ui.esc(m.home?.name || 'A definir')}</span></div>
      <div class="hero-vs">${m.placar || '×'}</div>
      <div class="hero-team">${ui.crest(m.away, 'crest-lg')}<span>${ui.esc(m.away?.name || 'A definir')}</span></div>
    </div>
    <p>${ui.esc(m.competition?.name || '')}${m.venue ? ' · ' + ui.esc(m.venue) : ''}</p>
  </div>`;
}
function quickActions(items) {
  return `<div class="quick-actions">${items.map(i => `
    <a class="quick-tile" href="${i.link}"><span class="qt-ico ${i.cls || ''}">${ui.icons[i.icon] || ''}</span>
    <span class="qt-title">${i.label}</span>${i.count ? `<b class="quick-count">${i.count}</b>` : ''}</a>`).join('')}</div>`;
}

// Primeiros passos: aparece pro admin enquanto a competição não está montada
function firstSteps(d) {
  const t = d.totais, p = d.pendencias;
  const totalClubes = (t.clubes_ativos || 0) + (p.clubes_pendentes || 0);
  const temCampeonato = (t.competicoes_ativas || 0) > 0;
  const temJogos = (d.proximas_partidas || []).length > 0;
  if (totalClubes > 0 && temCampeonato && temJogos) return '';
  const steps = [
    { done: totalClubes > 0, icon: 'club', title: '1. Criar os clubes (com escudo)',
      sub: totalClubes ? `${totalClubes} clube(s) cadastrado(s)` : 'Nome, sigla, cidade e a foto do escudo de cada time',
      link: '#/clubes' },
    { done: temCampeonato, icon: 'trophy', title: '2. Criar o campeonato e inscrever os clubes',
      sub: temCampeonato ? 'Campeonato criado' : 'Nome, temporada e os clubes participantes',
      link: '#/competicoes' },
    { done: temJogos, icon: 'calendar', title: '3. Gerar a tabela',
      sub: temJogos ? 'Jogos marcados' : 'Pontos corridos ou mata-mata, com data da primeira rodada',
      link: '#/competicoes' },
    { done: false, icon: 'users', title: '4. Criar os acessos dos dirigentes',
      sub: 'Cada dirigente entra com usuário e senha temporária próprios',
      link: '#/administracao?tab=usuarios' },
    { done: temCampeonato, icon: 'send', title: '5. Compartilhar o link público com a torcida',
      sub: 'Tabela, jogos e artilharia abertos, sem precisar de login',
      link: '/publico', external: true },
  ];
  return `<div class="card" style="margin-bottom:18px">
    <div class="card-head"><h3>${ui.icons.check} Primeiros passos pra deixar a competição pronta</h3></div>
    <div class="card-pad" style="padding-top:8px">
      ${steps.map(st => `
      <a class="task-item" href="${st.link}" ${st.external ? 'target="_blank" rel="noopener"' : ''} style="text-decoration:none;color:inherit;${st.done ? 'opacity:.65' : ''}">
        <span class="task-ico">${st.done ? ui.icons.check : ui.icons[st.icon]}</span>
        <span class="task-main"><span class="task-title">${st.title}${st.done ? ' — feito' : ''}</span>
        <span class="task-sub" style="display:block">${st.sub}</span></span>
        <span class="task-arrow" style="font-size:22px;line-height:1">›</span>
      </a>`).join('')}
    </div>
  </div>`;
}

export default async function (el) {
  const d = await api.get('/dashboard');
  const u = store.user;

  // ---------- Painel da Administração ----------
  if (d.perfil === 'admin' || d.perfil === 'auxiliar') {
    const t = d.totais, p = d.pendencias;
    const pendItems = [
      p.clubes_pendentes && { label: 'Clubes aguardando ativação', v: p.clubes_pendentes, link: '#/clubes?status=pendente' },
      p.solicitacoes_jogadores && { label: 'Cadastros de jogadores', v: p.solicitacoes_jogadores, link: '#/administracao?tab=solicitacoes' },
      p.inscricoes_pendentes && { label: 'Inscrições em competições', v: p.inscricoes_pendentes, link: '#/administracao?tab=solicitacoes' },
      p.alteracoes_pendentes && { label: 'Alterações oficiais de clubes', v: p.alteracoes_pendentes, link: '#/administracao?tab=solicitacoes' },
      p.movimentacoes_pendentes && { label: 'Movimentações', v: p.movimentacoes_pendentes, link: '#/administracao?tab=solicitacoes' },
      p.recuperacoes_pendentes && { label: 'Recuperações de senha', v: p.recuperacoes_pendentes, link: '#/administracao?tab=recuperacoes' },
      p.sumulas_aguardando && { label: 'Súmulas aguardando homologação', v: p.sumulas_aguardando, link: '#/partidas?sumulas=1&sheet=preenchida' },
    ].filter(Boolean);

    el.innerHTML = `
    <div class="page-head">
      <div><div class="page-title">Olá, ${ui.esc(u.full_name.split(' ')[0])} 👋</div>
      <div class="page-sub">O que precisa de você hoje · ${ui.fmtDate(new Date().toISOString())}</div></div>
      <div class="page-actions">
        <a class="btn btn-outline" href="#/competicoes">${ui.icons.trophy} Competição</a>
        <a class="btn btn-outline" href="#/clubes">${ui.icons.club} Clube</a>
        <a class="btn btn-accent" href="#/administracao?tab=usuarios">${ui.icons.users} Criar acesso</a>
      </div>
    </div>
    ${d.perfil === 'admin' ? firstSteps(d) : ''}
    ${heroNextMatch(d.proximas_partidas?.[0], 'Nenhum jogo marcado', 'Crie um campeonato e gere a tabela em poucos cliques.')}
    ${quickActions([
      { label: 'Novo campeonato', icon: 'trophy', link: '#/competicoes', cls: 'yellow' },
      { label: 'Súmulas pra homologar', icon: 'file', link: '#/partidas?sumulas=1&sheet=preenchida', count: p.sumulas_aguardando || '' },
      { label: 'Solicitações', icon: 'doc', link: '#/administracao?tab=solicitacoes', count: pendItems.reduce((a, i) => a + i.v, 0) || '' },
      { label: 'Clubes', icon: 'club', link: '#/clubes' },
      { label: 'Jogadores', icon: 'users', link: '#/jogadores' },
      { label: 'Mensagens', icon: 'mail', link: '#/mensagens' },
    ])}
    <div class="grid cols-4" style="margin-bottom:18px">
      <div class="stat"><div class="stat-ico navy">${ui.icons.club}</div><div><div class="stat-num">${t.clubes_ativos}</div><div class="stat-label">Clubes ativos</div></div></div>
      <div class="stat"><div class="stat-ico green">${ui.icons.users}</div><div><div class="stat-num">${t.jogadores}</div><div class="stat-label">Jogadores cadastrados</div></div></div>
      <div class="stat"><div class="stat-ico yellow">${ui.icons.trophy}</div><div><div class="stat-num">${t.competicoes_ativas}</div><div class="stat-label">Competições ativas</div></div></div>
      <div class="stat"><div class="stat-ico navy">${ui.icons.ball}</div><div><div class="stat-num">${t.gols}</div><div class="stat-label">Gols homologados</div></div></div>
    </div>
    <div class="grid cols-2" style="margin-bottom:18px">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.warn} Pendências da administração</h3>
          <div class="spacer">${pendItems.length ? `<a class="btn btn-sm btn-accent" href="#/administracao?tab=solicitacoes">Analisar solicitações</a>` : ''}</div></div>
        <div class="card-pad" style="padding-top:8px">
          ${pendItems.length ? pendItems.map(i => `
            <a class="notif-item" href="${i.link}" style="text-decoration:none;color:inherit">
              <span style="flex:1">${ui.esc(i.label)}</span>
              <span class="badge yellow" style="font-size:13px">${i.v}</span>
            </a>`).join('') : `<div class="empty" style="padding:20px">${ui.icons.check} <div class="t">Nenhuma pendência</div></div>`}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.clock} Próximas partidas</h3></div>
        <div class="card-pad" style="padding-top:8px">${matchCards(d.proximas_partidas)}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.history} Atividade recente</h3>
        <div class="spacer"><a class="btn btn-sm btn-outline" href="#/administracao?tab=auditoria">Auditoria completa</a></div></div>
      <div class="table-wrap" style="border:none">
        <table class="tbl" style="min-width:560px">
          <thead><tr><th>Operação</th><th>Responsável</th><th>Quando</th></tr></thead>
          <tbody>${d.atividade_recente.map(a => `
            <tr><td><b>${ui.esc(actionLabel(a.action))}</b></td>
            <td>${ui.esc(a.user_name || 'Sistema')}</td>
            <td style="color:var(--muted)">${ui.fmtTimeAgo(a.created_at)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
    ui.bindMatchRows(el);
    return;
  }

  // ---------- Painel do Dirigente ----------
  if (d.perfil === 'dirigente') {
    el.innerHTML = `
    <div class="page-head">
      <div><div class="page-title">Olá, ${ui.esc(u.full_name.split(' ')[0])} 👋</div>
      <div class="page-sub">${ui.esc(d.clube?.name || '')} ${ui.testBadge(d.clube?.is_test)} ${ui.badge(d.clube?.status || '')}</div></div>
      <div class="page-actions">
        <a class="btn btn-outline" href="#/jogadores">${ui.icons.users} Elenco</a>
        <a class="btn btn-outline" href="#/movimentacoes">${ui.icons.swap} Movimentações</a>
        <a class="btn btn-accent" href="#/mensagens">${ui.icons.mail} Mensagens${d.mensagens_nao_lidas ? ` (${d.mensagens_nao_lidas})` : ''}</a>
      </div>
    </div>
    ${heroNextMatch(d.proximas_partidas?.[0], 'Nenhum jogo marcado', 'Quando a CCAF marcar, aparece aqui.')}
    ${quickActions([
      { label: 'Meu elenco', icon: 'users', link: '#/jogadores', cls: 'yellow' },
      { label: 'Meu clube', icon: 'home', link: '#/meu-clube' },
      { label: 'Campeonatos', icon: 'trophy', link: '#/competicoes' },
      { label: 'Movimentações', icon: 'swap', link: '#/movimentacoes' },
      { label: 'Mensagens', icon: 'mail', link: '#/mensagens', count: d.mensagens_nao_lidas || '' },
      { label: 'Minha conta', icon: 'user', link: '#/perfil' },
    ])}
    <div class="grid cols-4" style="margin-bottom:18px">
      <div class="stat"><div class="stat-ico navy">${ui.icons.users}</div><div><div class="stat-num">${d.elenco}</div><div class="stat-label">Jogadores no elenco</div></div></div>
      <div class="stat"><div class="stat-ico yellow">${ui.icons.doc}</div><div><div class="stat-num">${d.pendencias.length}</div><div class="stat-label">Solicitações em análise</div></div></div>
      <div class="stat"><div class="stat-ico green">${ui.icons.mail}</div><div><div class="stat-num">${d.mensagens_nao_lidas}</div><div class="stat-label">Mensagens não lidas</div></div></div>
      <div class="stat"><div class="stat-ico navy">${ui.icons.calendar}</div><div><div class="stat-num">${d.proximas_partidas.length}</div><div class="stat-label">Próximas partidas</div></div></div>
    </div>
    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.calendar} Próximas partidas do clube</h3></div>
        <div class="card-pad" style="padding-top:8px">${matchCards(d.proximas_partidas)}</div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.history} Últimos resultados (homologados)</h3></div>
        <div class="card-pad" style="padding-top:8px">${matchCards(d.ultimos_resultados)}</div>
      </div>
    </div>
    ${d.pendencias.length ? `
    <div class="card" style="margin-top:18px">
      <div class="card-head"><h3>${ui.icons.doc} Solicitações em análise</h3>
        <div class="spacer"><a class="btn btn-sm btn-outline" href="#/solicitacoes">Ver todas</a></div></div>
      <div class="card-pad" style="padding-top:6px">
        ${d.pendencias.map(p => `<div class="notif-item">
          <span style="flex:1"><b>${ui.esc(p.tipo === 'jogador' ? p.descricao : tipoLabel(p.tipo))}</b> ${p.tipo === 'jogador' ? '(cadastro de jogador)' : ''}</span>
          ${ui.badge(p.status)}</div>`).join('')}
      </div>
    </div>` : ''}`;
    ui.bindMatchRows(el);
    return;
  }

  // ---------- Painel do Jogador ----------
  const j = d.jogador;
  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Olá, ${ui.esc((j?.full_name || u.full_name).split(' ')[0])}!</div>
    <div class="page-sub">${ui.esc(j?.position || '')}${j?.shirt_number ? ' · camisa ' + j.shirt_number : ''} ${j ? '· ' + ui.esc(j.ccaf_id) : ''}</div></div>
    <div class="page-actions">
      <a class="btn btn-outline" href="#/jogadores/${j?.id || ''}">${ui.icons.user} Meu perfil</a>
      <a class="btn btn-accent" href="#/mensagens">${ui.icons.mail} Mensagens${d.mensagens_nao_lidas ? ` (${d.mensagens_nao_lidas})` : ''}</a>
    </div>
  </div>
  ${heroNextMatch(d.proximas_partidas?.[0], 'Nenhum jogo marcado', 'Quando seu clube jogar, aparece aqui.')}
  ${quickActions([
    { label: 'Minha carteirinha', icon: 'file', link: `#/jogadores/${j?.id || ''}`, cls: 'yellow' },
    { label: 'Meu clube', icon: 'home', link: '#/meu-clube' },
    { label: 'Campeonatos', icon: 'trophy', link: '#/competicoes' },
    { label: 'Mensagens', icon: 'mail', link: '#/mensagens', count: d.mensagens_nao_lidas || '' },
  ])}
  <div class="grid cols-3" style="margin-bottom:18px">
    <div class="stat"><div class="stat-ico green">${ui.icons.ball}</div><div><div class="stat-num">${d.stats.gols}</div><div class="stat-label">Gols (homologados)</div></div></div>
    <div class="stat"><div class="stat-ico yellow">${ui.icons.card}</div><div><div class="stat-num">${d.stats.amarelos}</div><div class="stat-label">Cartões amarelos</div></div></div>
    <div class="stat"><div class="stat-ico red">${ui.icons.card}</div><div><div class="stat-num">${d.stats.vermelhos}</div><div class="stat-label">Cartões vermelhos</div></div></div>
  </div>
  <div class="grid cols-2">
    <div class="card">
      <div class="card-head"><h3>${ui.icons.club} Meu clube</h3></div>
      <div class="card-pad" style="display:flex;gap:16px;align-items:center">
        ${ui.crest(d.clube, 'crest-lg')}
        <div>
          <div style="font-weight:800;font-size:17px;color:var(--navy-800)">${ui.esc(d.clube?.name || 'Sem clube')}</div>
          <div style="color:var(--muted);font-size:13px">${ui.esc(d.clube?.city || '')}${d.clube?.state ? ' / ' + ui.esc(d.clube.state) : ''}</div>
          <div style="margin-top:8px" class="tagline">${ui.badge(d.clube?.status || 'inativo')} ${ui.testBadge(d.clube?.is_test)}</div>
        </div>
      </div>
      ${d.competicoes.length ? `<div class="card-pad" style="padding-top:0"><div class="divider"></div>
        <b style="font-size:12.5px;color:var(--muted)">INSCRITO EM</b>
        <div class="tagline" style="margin-top:8px">${d.competicoes.map(c => `<a class="badge navy" href="#/competicoes/${c.id}">${ui.esc(c.name)} ${ui.esc(c.season || '')}</a>`).join('')}</div></div>` : ''}
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.calendar} Próximas partidas</h3></div>
      <div class="card-pad" style="padding-top:8px">${matchCards(d.proximas_partidas)}</div>
    </div>
  </div>`;
  ui.bindMatchRows(el);
}

function actionLabel(action) {
  const map = {
    'auth.login': 'Login', 'auth.logout': 'Logout', 'auth.troca_senha': 'Troca de senha', 'auth.credencial_expirada': 'Credencial expirada',
    'user.criado': 'Usuário criado', 'user.bloqueado': 'Conta bloqueada', 'user.reativado': 'Conta reativada',
    'user.credencial_regenerada': 'Credencial regenerada', 'user.atualizado': 'Usuário atualizado', 'user.permissao_alterada': 'Permissões alteradas',
    'clube.criado': 'Clube cadastrado', 'clube.atualizado': 'Clube atualizado', 'clube.situacao_alterada': 'Situação do clube alterada',
    'jogador.cadastrado': 'Jogador cadastrado', 'jogador.solicitado': 'Cadastro de jogador solicitado',
    'jogador.aprovado': 'Jogador aprovado', 'jogador.recusado': 'Jogador recusado', 'jogador.atualizado': 'Jogador atualizado',
    'solicitacao_alteracao.criada': 'Alteração oficial solicitada', 'solicitacao_alteracao.aprovada': 'Alteração aprovada',
    'solicitacao_alteracao.recusada': 'Alteração recusada',
    'competicao.criada': 'Competição criada', 'competicao.atualizada': 'Competição atualizada', 'competicao.clube_inscrito': 'Clube inscrito',
    'inscricao_jogador.solicitada': 'Inscrição solicitada', 'inscricao_jogador.aprovada': 'Inscrição aprovada', 'inscricao_jogador.recusada': 'Inscrição recusada',
    'partida.criada': 'Partida criada', 'partida.atualizada': 'Partida atualizada', 'sumula.preenchida': 'Súmula preenchida',
    'resultado.homologado': 'Resultado homologado', 'janela.aberta': 'Janela aberta', 'janela.fechada': 'Janela fechada',
    'movimentacao.solicitada': 'Movimentação solicitada', 'movimentacao.aprovada': 'Movimentação aprovada', 'movimentacao.recusada': 'Movimentação recusada',
    'mensagem.enviada': 'Mensagem enviada', 'recuperacao.solicitada': 'Recuperação solicitada', 'recuperacao.redefinida': 'Senha redefinida',
    'recuperacao.recusada': 'Recuperação recusada',
  };
  return map[action] || action;
}
function tipoLabel(t) {
  return { jogador: 'Cadastro de jogador', alteracao: 'Alteração oficial', movimentacao: 'Movimentação' }[t] || t;
}
export { actionLabel };
