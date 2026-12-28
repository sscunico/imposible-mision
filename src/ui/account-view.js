// La cuenta en la barra de arriba (src/ui/account.js; no es del juego original): el botón oficial de Google
// ("Acceder con Google", lo dibuja Google), o la foto y el nombre de quien entró, con Salir. En el celular (con el menú
// plegado), al lado del botón del menú: el botón de Google de sólo la G, o la foto y el primer nombre (abre las
// partidas). Lo arma build/loader.js (src/loader.js) apenas abre la página, así el botón está apenas carga el de Google
// aunque el juego (build/app.js) tarde en bajar; después sigue con él src/main.js (openSaves: la ventana de partidas).
// Sin jQuery: corre antes que él.

export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// La foto de la cuenta en un círculo; sin foto (o si no carga), la inicial del nombre.
export const avatarHtml = p => {
  const initial = `<span class="account-initial" aria-hidden="true">${escapeHtml((p.first || p.name || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
  if (!p.picture) return `<span class="account-avatar">${initial}</span>`;
  return `<span class="account-avatar"><img src="${escapeHtml(p.picture)}" alt="" referrerpolicy="no-referrer"
    onerror="this.remove()">${initial}</span>`;
};

export function createAccountView(account, { openSaves = null } = {}) {
  const view = { account, openSaves, onChange: null };
  let drawn = null;   // lo que está dibujado (para no volver a pedirle el botón a Google si no cambió nada)

  view.render = () => {
    // Lo que ve sólo el administrador (el menú Tráfico): lo dice el servidor (src/ui/account.js admin).
    for (const el of document.querySelectorAll('[data-admin]')) el.classList.toggle('d-none', !account.admin);
    const box = document.getElementById('account-area'), mini = document.getElementById('account-mini');
    const p = account.profile;
    const key = p ? `cuenta:${p.sub}:${p.name}:${p.picture}` : account.ready ? 'google' : 'nada';
    if (key === drawn) return;
    drawn = key;
    if (box) {
      if (p) {
        box.innerHTML = `<span class="account-chip" title="${escapeHtml(p.name)}">${avatarHtml(p)}<span class="account-name">${escapeHtml(p.name)}</span></span>
          <button type="button" class="btn btn-sm btn-outline-light account-out" data-signout>Salir</button>`;
      } else if (account.ready) {
        box.innerHTML = '<div class="account-google"></div>';
        account.renderButton(box.firstElementChild, { size: 'medium' });
      } else box.innerHTML = '';
    }
    if (mini) {
      if (p) {
        mini.innerHTML = `<button type="button" class="account-mini" data-open-saves aria-label="${escapeHtml(p.name)}: tus partidas">
          ${avatarHtml(p)}<span class="account-mini-name">${escapeHtml(p.first)}</span></button>`;
      } else if (account.ready) {
        mini.innerHTML = '<div class="account-google-icon"></div>';
        account.renderButton(mini.firstElementChild, { size: 'medium', icon: true });
      } else mini.innerHTML = '';
    }
  };

  // Un solo lugar para los clics de la cuenta (la barra, el celular y la ventana de partidas).
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-signout], [data-open-saves]');
    if (!t) return;
    if (t.matches('[data-signout]')) account.signOut();
    else view.openSaves?.();
  });

  account.onChange = () => { view.render(); view.onChange?.(); };
  view.render();
  return view;
}
