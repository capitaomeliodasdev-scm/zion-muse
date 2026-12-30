// ============================================================
// APP CCAF — Troca de senha (obrigatória no primeiro acesso)
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { query }) {
  const forced = query.obrigatoria === '1' || store.user?.must_change_password;
  const u = store.user || {};
  el.innerHTML = `
  <div style="max-width:520px;margin:30px auto 0">
    <div class="page-head">
      <div>
        <div class="page-title">Troca de senha</div>
        <div class="page-sub">${forced ? 'Troca obrigatória — senha temporária em uso' : 'Atualize sua senha de acesso'}</div>
      </div>
    </div>
    ${forced ? `<div class="mustchange-banner">${ui.icons.warn}
      <div><b>Primeiro acesso ou senha redefinida pela administração.</b><br>
      Por segurança, defina agora sua própria senha. Ela deve ter no mínimo 8 caracteres, com pelo menos uma letra e um número.</div></div>` : ''}
    <div class="card card-pad">
      <form id="pw-form" class="form-grid">
        <div class="field">
          <label>${forced ? 'Senha temporária atual' : 'Senha atual'}</label>
          <input class="input" type="password" name="current_password" autocomplete="current-password" required autofocus>
        </div>
        <div class="field">
          <label>Nova senha</label>
          <input class="input" type="password" name="new_password" autocomplete="new-password" minlength="8" required>
          <div class="hint">Mínimo de 8 caracteres, com ao menos uma letra e um número.</div>
        </div>
        <div class="field">
          <label>Confirmar nova senha</label>
          <input class="input" type="password" name="confirm" autocomplete="new-password" minlength="8" required>
        </div>
        <button class="btn btn-primary" type="submit">${ui.icons.key} Definir nova senha</button>
      </form>
    </div>
  </div>`;

  const form = el.querySelector('#pw-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = ui.readForm(form);
    if (d.new_password !== d.confirm) {
      ui.showFormError(form, 'A confirmação não confere com a nova senha.');
      return;
    }
    try {
      await api.post('/auth/change-password', { current_password: d.current_password, new_password: d.new_password });
      await store.loadMe();
      ui.toast('Senha atualizada com sucesso!', 'success');
      location.hash = '#/dashboard';
    } catch (err) {
      ui.showFormError(form, err.message);
    }
  });
}
