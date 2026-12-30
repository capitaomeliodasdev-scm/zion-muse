// ============================================================
// APP CCAF — Tela de login (identificador CCAF ou usuário + senha)
// ============================================================
import { api, setToken } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

export default async function (el) {
  el.innerHTML = `
  <div class="login-page">
    <div class="login-hero">
      <div class="login-logo"><img src="/assets/logo.png" alt="Logo CCAF"></div>
      <h1>APP CCAF</h1>
      <div class="tag">Gestão esportiva da Confederação CCAF</div>
      <ul>
        <li>${ui.icons.shield} Clubes, dirigentes e jogadores em um só lugar</li>
        <li>${ui.icons.trophy} Campeonatos, jogos e súmulas online</li>
        <li>${ui.icons.chart} Tabela, artilharia e estatísticas oficiais</li>
        <li>${ui.icons.mail} Central de mensagens interna — sem depender de WhatsApp</li>
      </ul>
    </div>
    <div class="login-form-side">
      <div class="login-card">
        <h2>Acesse sua conta</h2>
        <div class="sub">Use seu <b>identificador CCAF</b> ou nome de usuário.</div>
        <form id="login-form" class="form-grid">
          <div class="field">
            <label>Identificador CCAF ou usuário</label>
            <input class="input" name="identifier" autocomplete="username" placeholder="CCAF-DIR-0001 ou usuario" required autofocus>
          </div>
          <div class="field">
            <label>Senha</label>
            <input class="input" type="password" name="password" autocomplete="current-password" placeholder="••••••••" required>
          </div>
          <div class="field" id="totp-field" style="display:none">
            <label>Código de verificação (2 fatores)</label>
            <input class="input" name="totp" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="6">
          </div>
          <button class="btn btn-primary" type="submit" style="justify-content:center;padding:12px">${ui.icons.lock} Entrar</button>
          <div class="divider" style="margin:8px 0"></div>
          <button type="button" class="btn btn-ghost" id="recover-btn" style="justify-content:center">${ui.icons.key} Esqueci minha senha — solicitar à CCAF</button>
        </form>
        <div class="login-idents" id="demo-creds" style="display:none">
          <details>
            <summary>Ambiente de demonstração (dados TESTE)</summary>
            <div style="margin-top:8px;line-height:2">
              Administração: <code>admin</code> / <code>Ccaf@Admin2026</code><br>
              Dirigente: <code>dir.alvinegro</code> / <code>Ccaf@Dir2026</code><br>
              Auxiliar: <code>auxiliar1</code> / <code>Ccaf@Aux2026</code><br>
              Jogador: <code>jogador.carlos</code> / <code>Ccaf@Jog2026</code>
            </div>
            <div style="margin-top:8px">No primeiro acesso o sistema exige a troca da senha temporária.</div>
          </details>
        </div>
      </div>
    </div>
  </div>`;

  // Credenciais TESTE só aparecem em ambiente de demonstração.
  // Se a consulta falhar, o bloco continua escondido (uso real limpo).
  api.get('/config')
    .then(cfg => { if (cfg?.demo) el.querySelector('#demo-creds').style.display = ''; })
    .catch(() => {});

  const form = el.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = ui.readForm(form);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await api.post('/auth/login', data);
      setToken(res.token);
      await store.loadMe();
      if (res.must_change_password) {
        ui.toast('Primeiro acesso: defina sua nova senha.', 'success');
        location.hash = '#/trocar-senha?obrigatoria=1';
      } else {
        ui.toast(`Bem-vindo(a), ${res.user.full_name.split(' ')[0]}!`, 'success');
        location.hash = '#/dashboard';
        route();
      }
    } catch (err) {
      if (err.code === 'totp_necessario' || err.code === 'totp_invalido') {
        const f = form.querySelector('#totp-field');
        f.style.display = '';
        f.querySelector('input').focus();
      }
      ui.showFormError(form, err.message);
      ui.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  el.querySelector('#recover-btn').addEventListener('click', () => {
    const m = ui.modal({
      title: 'Recuperação de senha',
      body: `
        <p style="font-size:13.5px;margin-bottom:14px">A recuperação é feita <b>internamente pela administração da CCAF</b> — sem uso de e-mail. Informe seu identificador; após a análise, uma nova credencial temporária será entregue diretamente a você.</p>
        <form id="recover-form" class="form-grid">
          <div class="field">
            <label>Identificador CCAF ou usuário</label>
            <input class="input" name="identifier" placeholder="CCAF-DIR-0001" required>
          </div>
        </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="recover-send">${ui.icons.send} Enviar solicitação</button>`,
    });
    m.el.querySelector('#recover-send').addEventListener('click', async () => {
      const f = m.el.querySelector('#recover-form');
      const data = ui.readForm(f);
      try {
        const r = await api.post('/auth/recover-request', data);
        m.close();
        ui.toast(r.message, 'success');
      } catch (err) {
        ui.showFormError(f, err.message);
      }
    });
  });
}

// route() é global (app.js) — chamada direta após login bem-sucedido
function route() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
