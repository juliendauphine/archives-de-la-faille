// Bouton « Signaler un bug » (toutes les pages) : fenêtre avec description + email facultatif, envoyée à POST /api/bug
// (serve.py -> bug_report.py -> salon Discord). Joint le chemin de la page (sans paramètres), le navigateur et l'écran.
(() => {
  const MIN = 10, MAX = 1500;
  const page = () => location.pathname;                         // jamais location.search ni location.hash
  const screenSize = () => `${screen.width}×${screen.height}`;
  const el = (tag, attrs = {}, text) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  };

  const open = el('button', {type: 'button', class: 'bug-open', 'aria-haspopup': 'dialog'});
  open.innerHTML = '<span aria-hidden="true">🐞</span><span class="bug-open-t">Signaler un bug</span>';
  open.setAttribute('aria-label', 'Signaler un bug');

  let back = null, lastFocus = null, sending = false;

  function build() {
    back = el('div', {class: 'bug-back', hidden: ''});
    back.innerHTML = `
      <div class="bug" role="dialog" aria-modal="true" aria-labelledby="bug-title" aria-describedby="bug-intro">
        <div class="bug-top"><h2 id="bug-title">Signaler un bug</h2>
          <button type="button" class="bug-x" data-close aria-label="Fermer">✕</button></div>
        <p id="bug-intro" class="bug-intro">Un problème sur le site ? Décris ce qui s’est passé, merci !</p>
        <form novalidate>
          <label for="bug-desc">Description <span class="bug-req">(obligatoire)</span></label>
          <textarea id="bug-desc" name="description" rows="6" minlength="${MIN}" maxlength="${MAX}" required
            aria-describedby="bug-count" placeholder="Ce que tu faisais, ce qui s’est passé, ce que tu attendais…"></textarea>
          <small id="bug-count" class="bug-count"></small>
          <label for="bug-email">Email <span class="bug-req">(facultatif, si tu veux une réponse)</span></label>
          <input id="bug-email" name="email" type="email" maxlength="254" autocomplete="email" placeholder="toi@exemple.fr">
          <div class="bug-hp" aria-hidden="true"><label for="bug-website">Ne pas remplir</label>
            <input id="bug-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
          <p class="bug-info">Envoyé aussi automatiquement : la page (<code class="bug-page"></code>, sans les paramètres
            de l’adresse), ton navigateur et la taille de ton écran (<span class="bug-screen"></span>).</p>
          <p class="bug-msg" role="status" aria-live="polite"></p>
          <div class="bug-actions"><button type="button" data-close>Annuler</button>
            <button type="submit" class="on bug-send">Envoyer</button></div>
        </form>
      </div>`;
    document.body.appendChild(back);
    const form = back.querySelector('form'), desc = form.description, count = back.querySelector('#bug-count');
    const upd = () => { const n = desc.value.trim().length;
      count.textContent = `${desc.value.length} / ${MAX} caractères` + (n < MIN ? ` (au moins ${MIN})` : ''); };
    desc.addEventListener('input', upd); upd();
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    back.addEventListener('keydown', onKey);
    form.addEventListener('submit', e => { e.preventDefault(); send(form); });
  }

  function msg(text, kind) {
    const m = back.querySelector('.bug-msg');
    m.textContent = text; m.className = 'bug-msg' + (kind ? ' ' + kind : '');
  }

  function show() {
    if (!back) build();
    lastFocus = document.activeElement;
    back.querySelector('.bug-page').textContent = page();
    back.querySelector('.bug-screen').textContent = screenSize();
    back.hidden = false;
    document.documentElement.classList.add('bug-lock');
    back.querySelector('#bug-desc').focus();
  }

  function close() {
    if (!back || back.hidden) return;
    back.hidden = true;
    document.documentElement.classList.remove('bug-lock');
    (lastFocus && lastFocus.isConnected ? lastFocus : open).focus();
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    // le focus reste dans la fenêtre
    const f = [...back.querySelectorAll('button, textarea, input:not([tabindex="-1"]), a[href]')].filter(n => !n.disabled);
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  async function send(form) {
    if (sending) return;
    const desc = form.description, email = form.email, d = desc.value.trim();
    if (d.length < MIN || d.length > MAX) {
      msg(d.length < MIN ? `La description doit faire au moins ${MIN} caractères.` : `La description ne doit pas dépasser ${MAX} caractères.`, 'err');
      desc.setAttribute('aria-invalid', 'true'); desc.focus(); return;
    }
    desc.removeAttribute('aria-invalid');
    if (email.value.trim() && !email.checkValidity()) {
      msg('L’adresse email n’est pas valide (ou laisse le champ vide).', 'err');
      email.setAttribute('aria-invalid', 'true'); email.focus(); return;
    }
    email.removeAttribute('aria-invalid');
    const btn = form.querySelector('.bug-send');
    sending = true; btn.disabled = true; btn.textContent = 'Envoi…'; msg('Envoi en cours…');
    try {
      const r = await fetch('/api/bug', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({description: d, email: email.value.trim(), page: page(), userAgent: navigator.userAgent,
                              screen: screenSize(), website: form.website.value})});
      let j = {}; try { j = await r.json(); } catch (_) {}
      if (!r.ok || !j.ok) throw new Error(j.error || 'L’envoi a échoué. Réessaie dans un moment.');
      form.reset(); desc.dispatchEvent(new Event('input'));
      msg('Merci ! Ton signalement a bien été envoyé.', 'ok');
    } catch (err) {
      // le texte saisi est gardé
      msg(err instanceof TypeError ? 'Impossible de joindre le serveur. Vérifie ta connexion et réessaie.' : err.message, 'err');
    } finally {
      sending = false; btn.disabled = false; btn.textContent = 'Envoyer';
    }
  }

  open.addEventListener('click', show);
  const add = () => document.body.appendChild(open);
  document.body ? add() : document.addEventListener('DOMContentLoaded', add);
})();
