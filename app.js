(() => {
  // ⚙️ Adresse de la Realtime Database Firebase (page « Realtime Database » de la console).
  // Laisser vide pour fonctionner sans base (sauvegarde dans le navigateur + lien à partager).
  const DB_URL = 'https://xmas-family-default-rtdb.europe-west1.firebasedatabase.app';

  const STORE = 'cadeaux-noel-v2';
  const ROOT = 'noel';

  // Données : { people: {id: {name, t}}, gifts: {id: {from: [ids], to: id, t}} }
  let tree = {};
  const $ = (s) => document.querySelector(s);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // --- Outils ---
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
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const list = (names) =>
    names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1];

  const COLORS = ['#c0392b', '#1e6b45', '#d4881a', '#2c5f8a', '#8e3b78', '#3d8b7a', '#a0522d', '#5b6b2f'];

  // Initiales courtes et uniques : « P » ; si deux prénoms commencent pareil : « Pa » / « Pi »…
  function initials(people) {
    const out = {};
    const taken = new Set();
    const firstCount = {};
    const norm = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '') || n;
    people.forEach((p) => { const f = norm(p.name)[0].toUpperCase(); firstCount[f] = (firstCount[f] || 0) + 1; });
    people.forEach((p, i) => {
      const n = norm(p.name);
      const f = n[0].toUpperCase();
      const cands = firstCount[f] === 1 ? [f] : [];
      const rest = n.slice(1).toLowerCase();
      if (rest[0]) cands.push(f + rest[0]);
      if (rest.length) cands.push(f + rest[rest.length - 1]);
      for (const c of rest) cands.push(f + c);
      cands.push(n.slice(0, 3), f + (i + 1));
      const pick = cands.find((c) => !taken.has(c));
      taken.add(pick);
      out[p.id] = pick;
    });
    return out;
  }

  // Écrit `value` à l'emplacement "a/b/c" de l'arbre (null = supprimer)
  function setPath(path, value) {
    const keys = path.split('/').filter(Boolean);
    if (!keys.length) { tree = value || {}; return; }
    let node = tree;
    keys.slice(0, -1).forEach((k) => { if (typeof node[k] !== 'object' || !node[k]) node[k] = {}; node = node[k]; });
    const last = keys[keys.length - 1];
    if (value === null || value === undefined) delete node[last]; else node[last] = value;
  }

  // Vue « tableau » des données, triées par date d'ajout
  function view() {
    const sorted = (o) => Object.entries(o || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.t || 0) - (b.t || 0));
    const people = sorted(tree.people).filter((p) => p.name);
    const gifts = sorted(tree.gifts)
      .map((g) => ({ ...g, from: (Array.isArray(g.from) ? g.from : Object.values(g.from || {})).filter(Boolean) }))
      .filter((g) => g.to && g.from.length);
    return { people, gifts };
  }

  // --- Sauvegarde ---
  function cacheLocal() {
    try { localStorage.setItem(STORE, JSON.stringify(tree)); } catch (e) {}
    if (!DB_URL) { try { history.replaceState(null, '', '#d=' + encode(tree)); } catch (e) {} }
  }

  function loadLocal() {
    const m = location.hash.match(/d=([\w-]+)/);
    if (!DB_URL && m) { try { return decode(m[1]) || {}; } catch (e) {} }
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }

  // updates = { "people/abc": {...}, "gifts/xyz": null, ... }
  async function write(updates) {
    Object.entries(updates).forEach(([p, v]) => setPath(p, v));
    cacheLocal();
    render();
    if (!DB_URL) return;
    try {
      const r = await fetch(`${DB_URL}/${ROOT}.json`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates),
      });
      if (!r.ok) throw new Error(r.status);
    } catch (e) {
      setStatus('⚠️ Pas enregistré : vérifie ta connexion et réessaie.', 'error');
    }
  }

  // --- Synchro en direct avec Firebase ---
  function setStatus(text, cls) {
    const el = $('#status');
    el.textContent = text;
    el.className = 'status ' + (cls || '');
  }

  function connect() {
    if (!DB_URL) { setStatus('💾 Sauvegardé dans ce navigateur', ''); return; }
    setStatus('⏳ Connexion…', '');
    const es = new EventSource(`${DB_URL}/${ROOT}.json`);
    const onEvent = (kind) => (e) => {
      const { path, data } = JSON.parse(e.data);
      if (kind === 'put') setPath(path, data);
      else Object.entries(data || {}).forEach(([k, v]) => setPath(path.replace(/\/$/, '') + '/' + k, v));
      setStatus('🟢 En direct : les changements de chacun apparaissent ici', 'live');
      cacheLocal();
      render();
    };
    es.addEventListener('put', onEvent('put'));
    es.addEventListener('patch', onEvent('patch'));
    es.addEventListener('cancel', () => setStatus('⚠️ Accès refusé par la base (vérifie les règles Firebase)', 'error'));
    es.onerror = () => setStatus('🔴 Hors ligne, nouvelle tentative…', 'error');
  }

  // --- Fenêtre de confirmation ---
  function ask(msg, okLabel = 'Oui', cancel = true) {
    const d = $('#dlg');
    $('#dlg-msg').textContent = msg;
    $('#dlg-ok').textContent = okLabel;
    $('#dlg-cancel').hidden = !cancel;
    d.showModal();
    return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }));
  }

  // --- Rendu ---
  function render() {
    const { people, gifts } = view();
    const nameOf = (id) => (people.find((p) => p.id === id) || {}).name || '?';

    $('#people').innerHTML = people.length
      ? people.map((p) => `<li>${esc(p.name)}<button class="x" data-del-person="${esc(p.id)}" title="Retirer">×</button></li>`).join('')
      : '<li class="empty" style="background:none">Ajoute les membres de la famille 👆</li>';

    const checkedGivers = [...document.querySelectorAll('#givers input:checked')].map((i) => i.value);
    const checkedTo = ($('#recipient input:checked') || {}).value;
    $('#givers').innerHTML = people.map((p) =>
      `<label><input type="checkbox" value="${esc(p.id)}" ${checkedGivers.includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('')
      || '<span class="empty">Personne pour l\'instant</span>';
    $('#recipient').innerHTML = people.map((p) =>
      `<label><input type="radio" name="to" value="${esc(p.id)}" ${checkedTo === p.id ? 'checked' : ''}>${esc(p.name)}</label>`).join('')
      || '<span class="empty">Personne pour l\'instant</span>';
    syncPickers();

    const rows = gifts.map((g) => {
      const commun = g.from.length > 1 ? '<span class="tag">commun</span>' : '';
      return `<li><span class="txt"><strong>${esc(list(g.from.map(nameOf)))}</strong><span class="arrow">→</span><strong>${esc(nameOf(g.to))}</strong>${commun}</span>
        <button class="x" data-del-gift="${esc(g.id)}" title="Supprimer">×</button></li>`;
    });
    $('#gifts').innerHTML = rows.join('') || '<li class="empty" style="border:none">Aucun cadeau pour l\'instant.</li>';

    // Tableau à double entrée : lignes = qui offre, colonnes = qui reçoit (avec initiales)
    const ini = initials(people);
    const badge = (p) => `<span class="ini" style="--c:${COLORS[people.indexOf(p) % COLORS.length]}" title="${esc(p.name)}">${esc(ini[p.id])}</span>`;
    if (!people.length) {
      $('#matrix').innerHTML = '<tbody><tr><td class="empty">Ajoute la famille pour voir le tableau.</td></tr></tbody>';
      $('#ini-legend').innerHTML = '';
    } else {
      const head = '<thead><tr><th class="corner">De ↓ À →</th>' +
        people.map((p) => `<th class="col">${badge(p)}</th>`).join('') +
        '<th class="col total" title="Nombre de cadeaux offerts">Total</th></tr></thead>';
      const body = people.map((giver) => {
        let count = 0;
        const cells = people.map((rec) => {
          if (giver.id === rec.id) return '<td class="self"></td>';
          const gs = gifts.filter((g) => g.to === rec.id && g.from.includes(giver.id));
          if (!gs.length) return '<td></td>';
          count += gs.length;
          const title = gs.map((g) => (g.from.length > 1 ? 'Commun : ' + list(g.from.map(nameOf)) : giver.name) + ' → ' + nameOf(g.to)).join('\n');
          return `<td class="gift" title="${esc(title)}">${gs.map((g) => (g.from.length > 1 ? '🤝' : '🎁')).join('')}</td>`;
        }).join('');
        return `<tr><th class="row">${badge(giver)}<span class="full">${esc(giver.name)}</span></th>${cells}<td class="total">${count || '–'}</td></tr>`;
      }).join('');
      const foot = '<tfoot><tr><th class="row">Reçoit</th>' + people.map((rec) => {
        const n = gifts.filter((g) => g.to === rec.id).length;
        return n ? '<td class="ok-cell">✅</td>' : '<td class="none">❌</td>';
      }).join('') + '<td></td></tr></tfoot>';
      $('#matrix').innerHTML = head + '<tbody>' + body + '</tbody>' + foot;
      $('#ini-legend').innerHTML = people.map((p) => `<span>${badge(p)} ${esc(p.name)}</span>`).join('');
    }

    const covered = people.filter((p) => gifts.some((g) => g.to === p.id));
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
    if (view().people.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      ask(`${name} est déjà dans la liste !`, 'OK', false); return;
    }
    $('#person-name').value = '';
    write({ [`people/${uid()}`]: { name, t: Date.now() } });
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
    if (view().gifts.some((g) => g.to === to && [...g.from].sort().join(',') === key)) {
      err.textContent = 'Ce cadeau est déjà dans la liste.'; return;
    }
    err.textContent = '';
    document.querySelectorAll('#add-gift input').forEach((i) => (i.checked = false));
    write({ [`gifts/${uid()}`]: { from, to, t: Date.now() } });
  });

  document.addEventListener('click', async (e) => {
    const pid = e.target.dataset.delPerson;
    const gid = e.target.dataset.delGift;
    if (pid) {
      const { people, gifts } = view();
      const name = (people.find((p) => p.id === pid) || {}).name;
      const touched = gifts.filter((g) => g.to === pid || g.from.includes(pid));
      const n = touched.length;
      if (!(await ask(`Retirer ${name} de la famille ?` + (n ? ` Ses cadeaux seront mis à jour (${n} concerné${n > 1 ? 's' : ''}).` : ''), 'Retirer'))) return;
      // On retire la personne des cadeaux communs et on supprime ceux qui n'ont plus de sens
      const updates = { [`people/${pid}`]: null };
      touched.forEach((g) => {
        const rest = g.from.filter((f) => f !== pid);
        updates[`gifts/${g.id}`] = g.to === pid || !rest.length ? null : { from: rest, to: g.to, t: g.t };
      });
      write(updates);
    } else if (gid) {
      write({ [`gifts/${gid}`]: null });
    }
  });

  $('#share').addEventListener('click', async () => {
    const base = location.href.split('#')[0];
    const url = DB_URL ? base : base + '#d=' + encode(tree);
    const msg = $('#share-msg');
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
    if (!(await ask('Effacer tous les cadeaux ? La famille est gardée (pratique pour l\'année prochaine).', 'Tout effacer'))) return;
    write({ gifts: null });
  });

  window.addEventListener('hashchange', () => { if (!DB_URL) { tree = loadLocal(); cacheLocal(); render(); } });

  $('#share-hint').textContent = DB_URL
    ? 'La liste est enregistrée en ligne : tout le monde voit la même, en direct. Envoie simplement l\'adresse de la page sur le groupe de la famille.'
    : 'Tout est enregistré dans ce navigateur et dans l\'adresse de la page. Pour partager la liste à jour, copie le lien et envoie-le sur le groupe de la famille.';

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

  tree = loadLocal();
  cacheLocal();
  render();
  connect();
})();
