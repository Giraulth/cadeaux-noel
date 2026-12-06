(() => {
  const STORE = 'cadeaux-noel-v1';
  const ME_STORE = 'cadeaux-noel-me';

  let state = { people: [], gifts: [] };
  const $ = (s) => document.querySelector(s);
  const uid = () => Math.random().toString(36).slice(2, 9);

  // --- Sauvegarde : localStorage + adresse de la page (#d=...) pour partager ---
  const encode = (obj) => {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const decode = (str) => {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  };
  const valid = (s) => s && Array.isArray(s.people) && Array.isArray(s.gifts);

  function load() {
    const m = location.hash.match(/d=([\w-]+)/);
    if (m) {
      try { const s = decode(m[1]); if (valid(s)) return s; } catch (e) { /* lien abîmé */ }
    }
    try { const s = JSON.parse(localStorage.getItem(STORE)); if (valid(s)) return s; } catch (e) {}
    return { people: [], gifts: [] };
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {}
    try { history.replaceState(null, '', '#d=' + encode(state)); } catch (e) {}
  }
  const shareUrl = () => location.href.split('#')[0] + '#d=' + encode(state);

  // Petite fenêtre de confirmation intégrée à la page
  function ask(msg, okLabel = 'Oui', cancel = true) {
    const d = $('#dlg');
    $('#dlg-msg').textContent = msg;
    $('#dlg-ok').textContent = okLabel;
    $('#dlg-cancel').hidden = !cancel;
    d.showModal();
    return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }));
  }

  const nameOf = (id) => (state.people.find((p) => p.id === id) || {}).name || '?';
  const list = (names) =>
    names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1];
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // --- Rendu ---
  function render() {
    const me = localStorage.getItem(ME_STORE) || '';
    const people = state.people;

    // Famille
    $('#people').innerHTML = people.length
      ? people.map((p) => `<li>${esc(p.name)}<button class="x" data-del-person="${p.id}" title="Retirer">×</button></li>`).join('')
      : '<li class="empty" style="background:none">Ajoute les membres de la famille 👆</li>';

    // Sélecteurs du formulaire (on garde les cases cochées)
    const checkedGivers = [...document.querySelectorAll('#givers input:checked')].map((i) => i.value);
    const checkedTo = ($('#recipient input:checked') || {}).value;
    $('#givers').innerHTML = people.map((p) =>
      `<label><input type="checkbox" value="${p.id}" ${checkedGivers.includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('')
      || '<span class="empty">Personne pour l\'instant</span>';
    $('#recipient').innerHTML = people.map((p) =>
      `<label><input type="radio" name="to" value="${p.id}" ${checkedTo === p.id ? 'checked' : ''}>${esc(p.name)}</label>`).join('')
      || '<span class="empty">Personne pour l\'instant</span>';
    syncPickers();

    // "Je suis"
    $('#me').innerHTML = '<option value="">— personne —</option>' +
      people.map((p) => `<option value="${p.id}" ${p.id === me ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    $('#me-hint').textContent = me
      ? `Mode surprise : les cadeaux pour ${nameOf(me)} sont cachés 🙈`
      : 'Choisis ton prénom pour cacher qui t\'offre quelque chose 🙈';

    // Liste des cadeaux
    let hiddenForMe = 0;
    const rows = state.gifts.filter((g) => {
      if (me && g.to === me) { hiddenForMe++; return false; }
      return true;
    }).map((g) => {
      const commun = g.from.length > 1 ? '<span class="tag">commun</span>' : '';
      return `<li><span class="txt"><strong>${esc(list(g.from.map(nameOf)))}</strong><span class="arrow">→</span><strong>${esc(nameOf(g.to))}</strong>${commun}</span>
        <button class="x" data-del-gift="${g.id}" title="Supprimer">×</button></li>`;
    });
    if (hiddenForMe) rows.push(`<li class="secret">🎁 ${hiddenForMe} cadeau${hiddenForMe > 1 ? 'x' : ''} pour toi… mais c'est une surprise !</li>`);
    $('#gifts').innerHTML = rows.join('') || '<li class="empty" style="border:none">Aucun cadeau pour l\'instant.</li>';

    // Récap
    $('#recap tbody').innerHTML = people.map((p) => {
      const received = state.gifts.filter((g) => g.to === p.id);
      const given = state.gifts.filter((g) => g.from.includes(p.id) && !(me && g.to === me));
      let recCell;
      if (!received.length) recCell = '<td class="none">❌ Rien</td>';
      else if (p.id === me) recCell = `<td>✅ ${received.length} 🤫</td>`;
      else recCell = `<td>✅ ${received.length} <span class="muted">(de ${esc(list([...new Set(received.flatMap((g) => g.from))].map(nameOf)))})</span></td>`;
      const givCell = given.length
        ? `<td>${esc(list(given.map((g) => nameOf(g.to) + (g.from.length > 1 ? ' (commun)' : ''))))}</td>`
        : '<td class="muted">—</td>';
      return `<tr><td><strong>${esc(p.name)}</strong></td>${recCell}${givCell}</tr>`;
    }).join('') || '<tr><td colspan="3" class="empty">—</td></tr>';

    // Progression
    const covered = people.filter((p) => state.gifts.some((g) => g.to === p.id));
    const missing = people.filter((p) => !covered.includes(p));
    $('#progress-label').textContent = `${covered.length} / ${people.length}`;
    $('#progress-bar').style.width = people.length ? (100 * covered.length / people.length) + '%' : '0';
    const m = $('#missing');
    if (!people.length) { m.textContent = 'Commence par ajouter la famille.'; m.className = 'missing'; }
    else if (missing.length) { m.textContent = `Pas encore de cadeau pour : ${list(missing.map((p) => p.name))}`; m.className = 'missing'; }
    else { m.textContent = '🎉 Tout le monde a au moins un cadeau !'; m.className = 'missing all-good'; }
  }

  // On ne peut pas s'offrir un cadeau à soi-même
  function syncPickers() {
    const givers = [...document.querySelectorAll('#givers input:checked')].map((i) => i.value);
    const to = ($('#recipient input:checked') || {}).value;
    document.querySelectorAll('#recipient input').forEach((i) => {
      const off = givers.includes(i.value);
      i.disabled = off; i.parentElement.classList.toggle('disabled', off);
    });
    document.querySelectorAll('#givers input').forEach((i) => {
      const off = i.value === to;
      i.disabled = off; i.parentElement.classList.toggle('disabled', off);
    });
  }

  // --- Actions ---
  $('#add-person').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#person-name').value.trim();
    if (!name) return;
    if (state.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      ask(`${name} est déjà dans la liste !`, 'OK', false); return;
    }
    state.people.push({ id: uid(), name });
    $('#person-name').value = '';
    save(); render();
  });

  $('#add-gift').addEventListener('change', syncPickers);
  $('#add-gift').addEventListener('submit', (e) => {
    e.preventDefault();
    const from = [...document.querySelectorAll('#givers input:checked')].map((i) => i.value);
    const to = ($('#recipient input:checked') || {}).value;
    const err = $('#gift-error');
    if (!from.length) { err.textContent = 'Choisis au moins une personne qui offre.'; return; }
    if (!to) { err.textContent = 'Choisis à qui est le cadeau.'; return; }
    const key = [...from].sort().join(',');
    if (state.gifts.some((g) => g.to === to && [...g.from].sort().join(',') === key)) {
      err.textContent = 'Ce cadeau est déjà dans la liste.'; return;
    }
    err.textContent = '';
    state.gifts.push({ id: uid(), from, to });
    document.querySelectorAll('#add-gift input').forEach((i) => (i.checked = false));
    save(); render();
  });

  document.addEventListener('click', async (e) => {
    const pid = e.target.dataset.delPerson;
    const gid = e.target.dataset.delGift;
    if (pid) {
      const name = nameOf(pid);
      const n = state.gifts.filter((g) => g.to === pid || g.from.includes(pid)).length;
      if (!(await ask(`Retirer ${name} de la famille ?` + (n ? ` Ses cadeaux seront mis à jour (${n} concerné${n > 1 ? 's' : ''}).` : ''), 'Retirer'))) return;
      state.people = state.people.filter((p) => p.id !== pid);
      // retire la personne des cadeaux communs, supprime les cadeaux qui n'ont plus de sens
      state.gifts = state.gifts
        .filter((g) => g.to !== pid)
        .map((g) => ({ ...g, from: g.from.filter((f) => f !== pid) }))
        .filter((g) => g.from.length);
      if (localStorage.getItem(ME_STORE) === pid) localStorage.removeItem(ME_STORE);
      save(); render();
    } else if (gid) {
      state.gifts = state.gifts.filter((g) => g.id !== gid);
      save(); render();
    }
  });

  $('#me').addEventListener('change', (e) => {
    localStorage.setItem(ME_STORE, e.target.value);
    render();
  });

  $('#share').addEventListener('click', async () => {
    save();
    const msg = $('#share-msg');
    const url = shareUrl();
    $('#share-url').value = url;
    $('#share-url').hidden = false;
    try {
      await navigator.clipboard.writeText(url);
      msg.textContent = '✅ Lien copié ! Colle-le dans le groupe de la famille.';
    } catch (e) {
      $('#share-url').select();
      msg.textContent = 'Copie le lien ci-dessus 👆';
    }
    setTimeout(() => (msg.textContent = ''), 5000);
  });

  $('#reset').addEventListener('click', async () => {
    if (!(await ask('Tout effacer (famille et cadeaux) ?', 'Tout effacer'))) return;
    state = { people: [], gifts: [] };
    localStorage.removeItem(ME_STORE);
    save(); render();
  });

  window.addEventListener('hashchange', () => { state = load(); localStorage.setItem(STORE, JSON.stringify(state)); render(); });

  // --- Neige ---
  const snow = $('#snow');
  for (let i = 0; i < 30; i++) {
    const f = document.createElement('span');
    f.className = 'flake';
    f.textContent = Math.random() > .5 ? '❄' : '•';
    f.style.left = Math.random() * 100 + 'vw';
    f.style.fontSize = 6 + Math.random() * 12 + 'px';
    f.style.animationDuration = 8 + Math.random() * 12 + 's';
    f.style.animationDelay = -Math.random() * 20 + 's';
    snow.appendChild(f);
  }

  state = load();
  save();
  render();
})();
