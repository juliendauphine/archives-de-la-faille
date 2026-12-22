// Assistant des notes : le professeur explique une Note Vanilla question par question, avec les stats brutes.
// Images : site/assets/assistant/ (planche fournie par l'équipe, découpée). Données : champ « explication » des
// joueurs de site/notes/ (écrit par notes_site.py) : par question, z (écart à l'attendu), sans (note affichée si la
// question était pile à l'attendu) et [stat, valeur, attendu].
(() => {
  const BASE = 'assets/assistant/';
  // parle_ferme : pose parle retouchée bouche fermée (même main pour la baguette, pour l'animation de la parole)
  const POSES = ['repos', 'repos_cligne', 'parle', 'parle_ferme', 'pointe', 'pointe_2', 'content', 'content_2', 'decu',
                 'surpris', 'surpris_2', 'reflechit', 'reflechit_2'];
  const V = '?v=4';   // à changer quand les images changent, sinon le navigateur garde les anciennes
  // petite animation d'un seul élément : la baguette se lève, les étincelles scintillent, etc. [image 2, durée en ms]
  const ANIM = {pointe: ['pointe_2', 450], content: ['content_2', 300], surpris: ['surpris_2', 220], reflechit: ['reflechit_2', 550]};
  const LABEL = {combats: 'Combats', morts: 'Survie', degats: 'Dégâts', farm: 'Farm', lane: 'Phase de lane', duels: 'Duels',
                 vision: 'Vision', objectifs: 'Objectifs', structures: 'Structures', controle: 'Contrôle', soutien: 'Soutien'};
  const label = (k, pos) => { try { return v3Label(k, pos) } catch (_) { return LABEL[k] || k } };
  const e = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const fr = (v, d = 0) => v.toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d});
  const pct = v => fr(100 * v) + ' %';
  const sgn = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + fr(Math.abs(v), d);
  // par stat : nom court, format d'une valeur, phrase (valeur, attendu)
  const STAT = {
    combats: ['Participation aux kills de la partie', pct, (v, a) => `tu as participé à ${pct(v)} des kills de toute la partie, pour ${pct(a)} attendus`],
    morts: ['Morts sur les kills de la partie', pct, (v, a) => `tu es mort dans ${pct(v)} des kills de la partie, pour ${pct(a)} attendus (moins = mieux)`],
    degats_min: ['Dégâts aux champions par minute', v => fr(v), (v, a) => `${fr(v)} dégâts par minute, pour ${fr(a)} attendus`],
    part_degats: ['Part des dégâts de l’équipe', pct, (v, a) => `${pct(v)} des dégâts de ton équipe, pour ${pct(a)} attendus`],
    degats_or: ['Dégâts par pièce d’or gagnée', v => fr(v, 2), (v, a) => `${fr(v, 2)} dégât par pièce d’or gagnée, pour ${fr(a, 2)} attendu`],
    cs_min: ['CS par minute', v => fr(v, 1), (v, a) => `${fr(v, 1)} CS par minute, pour ${fr(a, 1)} attendus`],
    xp15: ['Écart d’XP à 15 min', v => sgn(v), (v, a) => `${sgn(v)} d’XP sur ton vis-à-vis à 15 min, pour ${sgn(a)} attendu`],
    or15: ['Écart d’or à 15 min', v => sgn(v), (v, a) => `${sgn(v)} d’or sur ton vis-à-vis à 15 min, pour ${sgn(a)} attendu`],
    duels: ['Solo kills − morts en solo (par 10 min)', v => sgn(10 * v, 1), (v, a) => `un bilan de duels de ${sgn(10 * v, 1)} par 10 minutes, pour ${sgn(10 * a, 1)} attendu`],
    vision: ['Score de vision par minute', v => fr(v, 2), (v, a) => `${fr(v, 2)} de score de vision par minute, pour ${fr(a, 2)} attendu`],
    objectifs: ['Présence aux objectifs (face au coéquipier le plus présent)', pct, (v, a) => `tu étais sur ${pct(v)} des objectifs par rapport au coéquipier le plus présent, pour ${pct(a)} attendus`],
    obj_equipe_15: ['Objectifs pris par l’équipe avant 15 min', pct, (v, a) => `ton équipe a pris ${pct(v)} des dragons, larves et Héraut avant 15 min, pour ${pct(a)} attendus`],
    part_batiments: ['Part des dégâts de l’équipe aux bâtiments', pct, (v, a) => `${pct(v)} des dégâts de ton équipe aux bâtiments, pour ${pct(a)} attendus`],
    part_epiques: ['Part des dégâts de l’équipe aux monstres épiques', pct, (v, a) => `${pct(v)} des dégâts de ton équipe aux monstres épiques, pour ${pct(a)} attendus`],
    cc: ['Contrôle infligé (secondes par minute)', v => fr(v, 2), (v, a) => `${fr(v, 2)} s de contrôle infligé par minute, pour ${fr(a, 2)} attendues`],
    soins: ['Soins et boucliers sur les alliés par minute', v => fr(v * v), (v, a) => `${fr(v * v)} de soins et boucliers par minute sur tes alliés, pour ${fr(a * a)} attendus`],
  };
  const phrase = q => { const p = q.stats.filter(s => s[1] != null && s[2] != null && STAT[s[0]]).map(s => STAT[s[0]][2](s[1], s[2])).join(' ; ');
                        return p.charAt(0).toUpperCase() + p.slice(1); };
  const ok = x => x != null && isFinite(x);

  // ----- scénario : une liste d'étapes {pose, html} -----
  function steps(j) {
    const note = j.note_v3, Q = (j.explication || []).filter(q => ok(q.sans)).map(q => ({...q, a: Math.round(10 * (note - q.sans)) / 10}));
    const up = Q.filter(q => q.a >= 1).sort((x, y) => y.a - x.a).slice(0, 3);
    const down = Q.filter(q => q.a <= -1).sort((x, y) => x.a - y.a).slice(0, 3);
    const who = j.nom ? e(j.nom.split('#')[0]) : 'Ce joueur';
    const place = j.place_v3 ? ` Ça le place ${j.place_v3 === 1 ? '1er' : j.place_v3 + 'e'} des 10 joueurs de la partie.` : '';
    const tag = j.mvp_v3 === 'MVP' ? ' Meilleure note de l’équipe gagnante : <b>MVP</b> !' : j.mvp_v3 === 'ACE' ? ' Meilleure note de l’équipe perdante : <b>ACE</b>, malgré la défaite.' : '';
    const S = [{pose: 'parle', html: `${who} a une Note Vanilla de <b>${fr(note, 1)}</b> sur 100.${place}${tag}<br><small>61, c’est ce qu’on attend d’un joueur sur ce champion, à ce poste et dans la même situation : durée de la partie, avance de ses alliés, niveau du lobby.</small>`}];
    up.forEach((q, i) => S.push({pose: q.a >= 8 ? 'content' : 'pointe', q,
      html: `${i ? 'Autre point fort' : 'Son point fort'} : <b class="hm-up">${e(label(q.q, j.pos))}</b>. ${phrase(q)}.<br>Ça lui rapporte <b class="hm-up">${sgn(q.a, 1)} points</b>.`}));
    down.forEach((q, i) => S.push({pose: q.a <= -8 ? 'decu' : 'reflechit', q,
      html: `${i ? 'Ce qui coûte aussi' : 'Ce qui lui a le plus coûté'} : <b class="hm-down">${e(label(q.q, j.pos))}</b>. ${phrase(q)}.<br>Ça lui coûte <b class="hm-down">${sgn(q.a, 1)} points</b>.`}));
    if (!up.length && !down.length) S.push({pose: 'parle', html: 'Tout est proche de l’attendu : aucune question ne change la note de plus d’un point.'});
    const end = j.mvp_v3 === 'ACE' ? 'surpris' : note >= 75 || j.mvp_v3 === 'MVP' ? 'content' : note < 40 ? 'decu' : 'repos';
    S.push({pose: end, html: (up.length ? `En résumé : surtout <b class="hm-up">${e(label(up[0].q, j.pos))}</b> en plus` : 'En résumé : pas de vrai point fort') +
      (down.length ? `, et <b class="hm-down">${e(label(down[0].q, j.pos))}</b> en moins.` : ', sans gros point faible.') +
      '<br><small>Les apports ne s’additionnent pas tout à fait : la note est un classement, et chaque apport se lit « à reste égal ». Toutes les stats sont dans le tableau ci-dessous.</small>'});
    return S;
  }

  function table(j) {
    const note = j.note_v3;
    const rows = (j.explication || []).map(q => ({...q, a: ok(q.sans) ? note - q.sans : null})).sort((x, y) => (y.a ?? 0) - (x.a ?? 0));
    return '<table class="hm-t"><thead><tr><th>Question</th><th>Stat</th><th>Lui</th><th>Attendu</th><th>Apport</th></tr></thead><tbody>' +
      rows.map(q => q.stats.map((s, i) => '<tr>' + (i ? '' : `<th rowspan="${q.stats.length}">${e(label(q.q, j.pos))}</th>`) +
        `<td>${e(STAT[s[0]]?.[0] || s[0])}</td><td>${s[1] == null ? '–' : STAT[s[0]]?.[1](s[1]) ?? s[1]}</td><td>${s[2] == null ? '–' : STAT[s[0]]?.[1](s[2]) ?? s[2]}</td>` +
        (i ? '' : `<td rowspan="${q.stats.length}" class="${q.a >= 1 ? 'hm-up' : q.a <= -1 ? 'hm-down' : ''}">${q.a == null ? '–' : sgn(q.a, 1)}</td>`) + '</tr>').join('')).join('') +
      '</tbody></table><p class="hm-n">Apport : note affichée moins la note qu’il aurait eue si cette question avait été pile à l’attendu (le reste inchangé).</p>';
  }

  // ----- scène : le professeur, sa bulle et les boutons (dans la fenêtre ou dans la page) -----
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const preload = () => POSES.forEach(p => { const i = new Image(); i.src = BASE + p + '.webp' + V; });
  const stageHtml = '<div class="hm-stage"><img class="hm-sprite" alt="" width="163" height="152"><div class="hm-bubble" aria-live="polite"></div></div>' +
    '<div class="hm-nav"><button class="hm-prev">◂ Précédent</button><span class="hm-step"></span><button class="hm-next">Suivant ▸</button></div>';
  function stage(root, S, onEnd) {
    const sprite = root.querySelector('.hm-sprite'), bubble = root.querySelector('.hm-bubble');
    let timers = [], base = 'repos', k = 0;
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const pose = p => { sprite.src = BASE + p + '.webp' + V; };
    const loop = p => {             // alterne l'image de la pose et sa 2e image (un seul élément bouge)
      const a = ANIM[p]; if (!a) return; let f = 0;
      const tick = () => { pose(f++ % 2 ? a[0] : p); timers.push(setTimeout(tick, a[1])); }; timers.push(setTimeout(tick, a[1]));
    };
    const blink = () => timers.push(setTimeout(() => {
      if (base === 'repos') { pose('repos_cligne'); timers.push(setTimeout(() => base === 'repos' && pose('repos'), 140)); }
      blink();
    }, 2200 + Math.random() * 2600));
    function show(i) {
      clear(); k = i; const st = S[i];
      bubble.innerHTML = st.html;
      root.querySelector('.hm-step').textContent = (i + 1) + ' / ' + S.length;
      root.querySelector('.hm-prev').disabled = i === 0;
      const next = root.querySelector('.hm-next'); next.textContent = i < S.length - 1 ? 'Suivant ▸' : onEnd ? 'Fermer' : 'Recommencer';
      sprite.classList.remove('hm-pop'); void sprite.offsetWidth; sprite.classList.add('hm-pop');
      if (reduce) { base = st.pose === 'parle' ? 'parle_ferme' : st.pose; pose(base); blink(); return; }
      // il parle le temps que le texte apparaisse (bouche ouverte / fermée), puis garde la pose de l'étape
      const talk = st.pose === 'parle', dur = Math.min(2200, 18 * bubble.textContent.length);
      bubble.classList.remove('hm-in'); void bubble.offsetWidth; bubble.classList.add('hm-in');
      base = talk ? 'parle_ferme' : st.pose; pose(talk ? 'parle' : base);
      if (talk) { let f = 0; const tick = () => { pose(f++ % 2 ? 'parle_ferme' : 'parle'); if (f * 150 < dur) timers.push(setTimeout(tick, 150)); else pose('parle_ferme'); }; tick(); }
      else loop(base);
      blink();
    }
    const go = d => { const i = k + d; if (i >= 0 && i < S.length) show(i); else if (i >= S.length) onEnd ? onEnd() : show(0); };
    root.querySelector('.hm-prev').onclick = () => go(-1);
    root.querySelector('.hm-next').onclick = () => go(1);
    preload(); show(0);
    return {go, stop: clear};
  }

  // ----- fenêtre : explication d'une note -----
  let box = null, st = null, opener = null;
  function close() {
    st?.stop(); box?.remove(); box = null; document.removeEventListener('keydown', keys); opener?.focus();
  }
  function keys(ev) {
    if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowRight') st.go(1);
    else if (ev.key === 'ArrowLeft') st.go(-1);
    else if (ev.key === 'Tab') {                 // le focus reste dans la fenêtre
      const f = [...box.querySelectorAll('button:not([disabled]),summary')]; if (!f.length) return;
      if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    }
  }
  function open(j, from) {
    close(); opener = from;
    box = document.createElement('div'); box.className = 'hm-back';
    box.innerHTML = '<div class="hm" role="dialog" aria-modal="true" aria-labelledby="hm-title">' +
      '<div class="hm-top"><h2 id="hm-title">D’où vient cette note ?</h2><button class="hm-x" aria-label="Fermer">✕</button></div>' + stageHtml +
      '<details class="hm-all"><summary>Toutes les stats de la partie</summary>' + table(j) + '</details></div>';
    document.body.appendChild(box);
    box.addEventListener('click', ev => { if (ev.target === box || ev.target.closest('.hm-x')) close(); });
    document.addEventListener('keydown', keys);
    st = stage(box, steps(j), close); box.querySelector('.hm-next').focus();
  }

  // bouton à placer dans le détail d'une note (vnWhy et vnDetail, app.js)
  const store = new Map(); let seq = 0;
  window.heimerBtn = j => {
    if (!j?.explication?.length || j.note_v3 == null) return '';
    const id = 'hm' + (++seq); store.set(id, j);
    return `<button class="hm-open" data-hm="${id}"><img src="${BASE}repos.webp${V}" alt="" width="34" height="32">Le professeur t’explique cette note</button>`;
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest('.hm-open'); if (b && store.has(b.dataset.hm)) open(store.get(b.dataset.hm), b);
  });

  // ----- onglet Bilan de la page joueur -----
  // games : [{champ, win, vn (note affichée), rel (note relative à ses alliés), axes ({question: percentile, 50 = attendu})}]
  // prof : profil.json du joueur à ce poste ({s: {stat: [percentile, valeur]}, m: {stat: valeur du joueur moyen}, notes})
  const B_MIN = 10, B_CHAMP = 5, B_CMP = 8, B_GAP = 5, B_DIFF = 10;   // parties minimum ; écarts pour parler d'un point fort / d'une différence
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const ORDER = ['combats', 'morts', 'degats', 'farm', 'lane', 'duels', 'vision', 'objectifs', 'structures', 'controle', 'soutien'];
  function means(G) {
    const s = {};
    G.forEach(g => Object.entries(g.axes || {}).forEach(([q, v]) => v != null && (s[q] ??= []).push(v)));
    return Object.fromEntries(Object.entries(s).map(([q, v]) => [q, {m: avg(v), n: v.length}]));
  }
  // pistes : hypothèses à partir des moyennes par question (a), des notes avant / après 15 min et de l'écart avec les alliés
  function hints(a, notes, rel, role) {
    const lo = q => a[q] && a[q].m <= 45, hi = q => a[q] && a[q].m >= 55, mid = q => a[q] && a[q].m >= 50, H = [];
    if (lo('farm') && mid('combats')) H.push('Tu es dans les combats mais tu farmes peu : sois un peu plus <b>selfish</b>, prends les vagues et les camps qui traînent entre deux actions.');
    if (lo('farm') && lo('combats')) H.push('Peu de farm et peu de combats : ce sont plutôt tes <b>timings</b> et tes déplacements à revoir (quand farmer, quand rejoindre ton équipe).');
    if (lo('combats') && hi('morts')) H.push('Tu meurs peu mais tu participes peu : tu joues peut-être <b>trop en retrait</b>. Rejoins plus tôt les combats.');
    if (lo('morts')) H.push('Tu meurs souvent par rapport aux kills de la partie : <b>positionnement</b> et prises de risque à revoir (avoir la vision avant d’avancer).');
    if (lo('degats') && mid('combats')) H.push('Présent dans les combats mais peu de dégâts : regarde ton <b>placement en combat</b> et ton build.');
    if (lo('lane')) H.push(role === 'JUNGLE' ? 'Tu es souvent en retard d’or et d’XP à 15 min : <b>chemin de jungle</b> et timings des camps à optimiser, ou des lanes qui ne te suivent pas.'
                                              : 'Phase de lane en retard à 15 min : matchup, <b>timings</b> de retour en base, ou peu d’aide de ta jungle.');
    if (lo('vision')) H.push('Vision sous l’attendu : achète et pose plus de <b>wards</b>, surtout avant les objectifs.');
    if (lo('objectifs')) H.push(role === 'JUNGLE' ? 'Ton équipe prend peu d’objectifs avant 15 min : prépare les <b>timings</b> des dragons et des larves avec tes lanes.'
                                                   : 'Peu présent aux objectifs : anticipe les <b>timings</b> et sois là quand ton équipe les joue.');
    if (notes?.[1] != null && notes?.[2] != null && notes[1] < notes[2] - 6) H.push('Ton début de partie est moins bon que la suite : <b>early</b> difficile (matchup, alliés en difficulté ou timings des premières minutes).');
    if (notes?.[1] != null && notes?.[2] != null && notes[2] < notes[1] - 6) H.push('Bon début, mais ça s’essouffle ensuite : la gestion du <b>mid et late game</b> (regroupements, objectifs) peut progresser.');
    if (rel != null && rel >= 5) H.push(`Tes alliés ont souvent des notes plus basses que la tienne (${sgn(rel, 1)} en moyenne) : une partie des difficultés vient peut-être <b>d’alliés qui ne t’aident pas assez</b>.`);
    if (rel != null && rel <= -5) H.push(`Dans tes parties, tes alliés ont en moyenne une note un peu plus haute que la tienne (${sgn(rel, 1)}). Plusieurs raisons possibles : un rôle plus effacé, au service de l’équipe, ou <b>une aide de tes alliés qui arrive peu jusqu’à toi</b>.`);
    return H;
  }
  // profils de joueur par rôle : indices de performance et barres de style (percentiles de profil.json, 50 = joueur moyen)
  // h = plutôt haut, l = plutôt bas ; le joueur va au profil dont il est le plus proche (moyenne des percentiles orientés)
  const ARCH = {
    TOP: [['Duelliste', 'cherche le 1 contre 1 et la pression sur sa lane, souvent loin de son équipe', {solo_kills: 'h', groupe: 'l', batiments: 'h'}],
          ['Tank de première ligne', 'encaisse pour son équipe et se bat avec elle', {encaisse: 'h', kp: 'h', groupe: 'h'}],
          ['Carry de lane', 'prend l’avantage en lane et le transforme en dégâts', {or15: 'h', cs: 'h', degats: 'h'}],
          ['Joueur d’équipe', 'présent aux combats et aux objectifs, au service du groupe', {groupe: 'h', objectifs: 'h', vision: 'h', kp: 'h'}],
          ['Top weakside', 'tient sa lane sans ressources ni aide, en limitant les morts', {or15: 'l', solo_morts: 'h', kp: 'l', groupe: 'l'}]],
    JUNGLE: [['Gankeur', 'passe son temps près des lanes pour créer des avantages', {pres_lanes: 'h', kp: 'h', cs: 'l'}],
             ['Farmer', 'maximise son farm et son avance d’or avant de se montrer', {cs: 'h', or15: 'h', pres_lanes: 'l', kp: 'l'}],
             ['Contrôleur d’objectifs', 'joue autour des dragons, des larves et de la vision', {drag_larves: 'h', epiques: 'h', vision: 'h'}],
             ['Envahisseur', 'vole la jungle adverse et cherche les duels', {camps: 'h', solo_kills: 'h', or15: 'h'}],
             ['Tank initiateur', 'ouvre les combats et encaisse pour son équipe', {encaisse: 'h', kp: 'h', degats: 'l'}]],
    MIDDLE: [['Roamer', 'quitte souvent sa lane pour aider les autres', {roaming: 'h', kp: 'h', cs: 'l'}],
             ['Assassin agressif', 'cherche les kills et prend des risques pour les obtenir', {solo_kills: 'h', degats: 'h', risque: 'h'}],
             ['Mage de contrôle', 'farme, reste en sécurité et inflige ses dégâts sur la durée', {cs: 'h', degats: 'h', risque: 'l', roaming: 'l'}],
             ['Joueur d’objectifs', 'suit les objectifs et la vision avec son équipe', {objectifs: 'h', vision: 'h', kp: 'h'}]],
    BOTTOM: [['Hypercarry farmeur', 'farme beaucoup et porte les dégâts de l’équipe', {cs: 'h', degats: 'h', kp: 'l', groupe: 'l'}],
             ['ADC agressif', 'prend l’avantage tôt et cherche les kills', {solo_kills: 'h', risque: 'h', or15: 'h'}],
             ['ADC d’équipe', 'reste avec son équipe et participe à tous les combats', {kp: 'h', groupe: 'h', risque: 'l'}],
             ['Sniper prudent', 'inflige ses dégâts de loin en mourant peu', {risque: 'l', degats: 'h', solo_kills: 'l'}],
             ['ADC de fin de partie', 'joue le scaling : une lane calme, puis beaucoup de dégâts dans les combats', {or15: 'l', degats: 'h', kp: 'h'}]],
    UTILITY: [['Engage', 'ouvre les combats, contrôle et encaisse', {encaisse: 'h', cc: 'h', kp: 'h'}],
              ['Enchanteur', 'protège et soigne ses alliés en restant derrière', {soins: 'h', encaisse: 'l', degats_style: 'l'}],
              ['Support dégâts', 'harcèle et inflige beaucoup de dégâts pour un support', {degats_style: 'h', kp: 'h'}],
              ['Roamer de vision', 'bouge sur la carte, pose la vision et suit les objectifs', {roaming: 'h', vision: 'h', pinks: 'h', objectifs: 'h'}]],
  };
  // badge du profil (assets/assistant/badges/<nom sans accents>.webp)
  const badge = (name, cls = 'hm-bdg') => `<img class="${cls}" alt="" src="${BASE}badges/${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.webp${V}">`;
  // Calibrage (patch 16.23, joueurs Émeraude+ ayant au moins 20 parties au poste) : score de proximité aux
  // percentiles 0, 5, …, 100 de chaque profil. Le rang dit si le joueur est plus marqué dans ce profil que X % des joueurs.
  // Un profil « ressort » à partir de B_STYLE[poste], choisi pour que 20 % des joueurs du poste soient polyvalents ;
  // tendance secondaire 5 points plus bas.
  const ARCH_Q = {
    'Duelliste': [1.0, 15.7, 22.0, 26.7, 30.7, 34.3, 37.3, 41.0, 44.0, 47.0, 49.7, 52.7, 55.7, 58.7, 62.0, 65.7, 69.3, 73.7, 78.7, 85.7, 99.0],
    'Tank de première ligne': [1.3, 17.0, 23.0, 28.0, 32.0, 35.7, 38.7, 41.7, 44.7, 47.3, 50.0, 53.0, 56.0, 58.7, 61.3, 64.7, 68.0, 71.7, 76.3, 82.3, 99.0],
    'Carry de lane': [1.0, 12.7, 19.0, 24.0, 28.7, 32.3, 36.0, 39.7, 43.0, 46.3, 49.7, 53.0, 56.7, 60.0, 63.7, 67.5, 71.7, 76.0, 81.3, 88.3, 99.0],
    'Joueur d’équipe': [1.0, 19.2, 25.8, 30.2, 33.8, 37.0, 40.0, 42.8, 45.0, 47.5, 50.0, 52.5, 55.0, 57.5, 60.2, 63.0, 66.2, 69.8, 73.8, 79.2, 97.5],
    'Top weakside': [5.5, 26.2, 30.8, 34.0, 37.0, 39.5, 41.5, 43.8, 45.8, 47.8, 49.8, 51.8, 54.0, 56.0, 58.5, 60.5, 63.2, 66.2, 69.5, 74.0, 94.2],
    'Gankeur': [1.0, 17.0, 23.3, 28.3, 32.7, 36.0, 39.0, 42.0, 44.7, 47.7, 50.3, 53.0, 55.7, 58.7, 61.3, 64.7, 68.0, 71.3, 76.0, 82.0, 98.0],
    'Farmer': [4.0, 22.5, 27.8, 31.5, 34.8, 37.5, 40.2, 42.8, 45.0, 47.2, 49.5, 52.0, 54.2, 56.8, 59.5, 62.2, 65.2, 68.8, 72.8, 78.5, 97.8],
    'Contrôleur d’objectifs': [1.0, 15.0, 21.3, 26.3, 30.7, 34.0, 37.7, 41.0, 44.3, 47.3, 50.3, 53.3, 56.0, 59.3, 62.7, 65.7, 69.3, 73.3, 78.3, 84.7, 99.0],
    'Envahisseur': [1.0, 14.7, 21.0, 25.7, 29.7, 33.3, 37.0, 40.0, 43.3, 46.3, 49.3, 52.7, 55.7, 59.0, 62.7, 66.3, 70.0, 74.7, 80.0, 87.3, 99.0],
    'Tank initiateur': [6.7, 32.0, 35.7, 38.3, 40.7, 42.3, 44.0, 45.7, 47.0, 48.7, 50.0, 51.7, 53.0, 54.7, 56.0, 57.7, 59.7, 61.3, 64.0, 67.3, 92.3],
    'Roamer': [1.0, 17.7, 24.3, 28.7, 32.7, 36.0, 39.0, 42.0, 44.7, 47.3, 50.0, 52.7, 55.3, 58.3, 61.0, 64.0, 67.3, 71.0, 75.7, 81.7, 99.0],
    'Assassin agressif': [1.0, 13.7, 20.0, 24.7, 29.0, 33.0, 36.3, 40.0, 43.0, 46.3, 49.7, 52.7, 56.3, 59.7, 63.3, 66.7, 71.0, 75.7, 80.3, 87.0, 99.0],
    'Mage de contrôle': [2.8, 22.8, 28.2, 32.0, 35.2, 38.0, 40.8, 43.0, 45.2, 47.8, 50.0, 52.2, 54.8, 57.0, 59.5, 62.2, 64.8, 68.0, 72.0, 77.2, 98.5],
    'Joueur d’objectifs': [1.0, 20.0, 26.3, 30.7, 34.3, 37.3, 40.0, 42.3, 45.0, 47.3, 50.0, 52.3, 55.0, 57.3, 60.0, 62.7, 65.7, 69.3, 73.3, 79.3, 99.0],
    'Hypercarry farmeur': [4.2, 26.2, 30.5, 34.0, 36.8, 39.5, 41.8, 43.8, 46.0, 48.0, 49.8, 51.8, 53.8, 56.0, 58.2, 60.8, 63.2, 66.2, 69.5, 74.2, 95.5],
    'ADC agressif': [2.3, 19.0, 25.3, 29.3, 32.7, 36.0, 39.0, 41.7, 44.3, 47.0, 49.3, 52.0, 55.0, 57.7, 60.7, 63.7, 67.0, 71.0, 76.0, 82.3, 98.3],
    'ADC d’équipe': [1.0, 18.0, 24.7, 29.7, 33.3, 36.7, 39.3, 42.3, 45.0, 47.7, 50.0, 53.0, 55.3, 58.0, 60.7, 63.7, 67.0, 70.7, 75.0, 81.0, 98.3],
    'Sniper prudent': [6.3, 26.7, 31.3, 34.7, 37.3, 39.7, 41.7, 43.7, 45.7, 48.0, 49.7, 51.7, 53.7, 55.7, 58.0, 60.3, 62.7, 65.4, 68.7, 74.3, 97.3],
    'ADC de fin de partie': [4.7, 26.0, 30.7, 33.7, 36.0, 38.7, 41.0, 43.3, 45.7, 48.0, 50.0, 52.3, 54.7, 57.0, 59.3, 61.3, 63.7, 66.0, 69.0, 74.0, 95.7],
    'Engage': [1.3, 16.3, 23.0, 28.0, 32.0, 35.7, 38.7, 41.7, 44.7, 47.3, 50.3, 53.0, 56.0, 58.7, 61.7, 64.7, 68.0, 71.7, 76.0, 82.3, 99.0],
    'Enchanteur': [1.0, 13.7, 21.0, 26.3, 30.5, 34.3, 38.0, 41.0, 44.3, 47.0, 50.0, 52.5, 55.5, 58.5, 61.5, 65.0, 68.3, 72.5, 77.5, 84.3, 99.0],
    'Support dégâts': [1.0, 11.5, 18.0, 23.5, 28.0, 32.0, 36.5, 40.0, 43.5, 47.0, 50.0, 53.5, 56.5, 60.0, 64.0, 68.0, 72.0, 76.5, 82.0, 88.0, 99.0],
    'Roamer de vision': [1.0, 19.0, 25.0, 29.5, 33.0, 36.2, 39.2, 42.0, 44.8, 47.2, 49.8, 52.5, 55.0, 57.8, 60.5, 63.8, 67.0, 70.8, 75.2, 80.5, 99.0]
  };
  const B_STYLE = {TOP: 74, JUNGLE: 72, MIDDLE: 66, BOTTOM: 69, UTILITY: 67};
  const rankOf = (name, fit) => { const q = ARCH_Q[name]; if (!q) return fit;
    if (fit <= q[0]) return 0; if (fit >= q[20]) return 100;
    let i = 0; while (fit > q[i + 1]) i++;
    return 5 * (i + (q[i + 1] > q[i] ? (fit - q[i]) / (q[i + 1] - q[i]) : .5)); };
  function archetypes(role, s) {
    return (ARCH[role] || []).map(([name, desc, want]) => {
      const keys = Object.keys(want).filter(k => s?.[k]);
      if (keys.length < Math.ceil(Object.keys(want).length / 2)) return null;   // trop peu de repères mesurés
      const fit = avg(keys.map(k => want[k] === 'h' ? s[k][0] : 100 - s[k][0]));
      return {name, desc, want, keys, fit, rank: rankOf(name, fit)};
    }).filter(Boolean).sort((a, b) => b.rank - a.rank);
  }
  // pro qui lui ressemble : mêmes percentiles (profil.json et pros.json, calculés pareil, 50 = joueur moyen Émeraude+),
  // sur les stats de performance et de style du poste. On compare la forme des profils (chacun moins sa propre moyenne) :
  // un pro est au-dessus du joueur moyen presque partout, ce qui compte c'est où il est fort et où il l'est moins.
  // Ressemblance = 100 − 2 × écart moyen entre les deux formes.
  const P_MIN = 6;
  // photo Leaguepedia du pro (pros.json), rien si absente ou si l'image ne charge pas
  const face = (p, cls) => p.photo ? `<img class="${cls}" src="${e(p.photo)}" alt="${e(p.nom)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  function lookalikes(pros, s, axes) {
    const keys = [...new Set([...(axes?.perf || []), ...(axes?.style || [])])].filter(k => s?.[k]);
    return (pros || []).map(p => {
      const k = keys.filter(x => p.s?.[x]);
      if (k.length < P_MIN) return null;
      const ms = avg(k.map(x => s[x][0])), mp = avg(k.map(x => p.s[x][0]));
      const a = x => s[x][0] - ms, b = x => p.s[x][0] - mp;
      const gap = avg(k.map(x => Math.abs(a(x) - b(x))));
      // points communs : traits marqués dans le même sens chez les deux (par rapport à leur moyenne), et du même côté
      // de 50, pour que les deux valeurs affichées se lisent pareil (« 12 et 38 » : tous les deux sous la moyenne)
      const near = k.filter(x => a(x) * b(x) > 0 && (s[x][0] - 50) * (p.s[x][0] - 50) > 0)
        .sort((x, y) => Math.min(Math.abs(a(y)), Math.abs(b(y))) - Math.min(Math.abs(a(x)), Math.abs(b(x))));
      return {...p, fit: Math.max(0, 100 - 2 * gap), near, level: mp - ms};
    }).filter(Boolean).sort((a, b) => b.fit - a.fit);
  }
  window.heimerBilan = (host, {nom, role, games, poids, prof, stats, qmap, pros, proMin, axes}) => {
    const who = e(nom.split('#')[0]), G = games.filter(g => g.vn != null), L = q => e(label(q, role));
    const pic = (c, sz = 28) => { try { return img(c, sz) } catch (_) { return '' } }, cn = c => { try { return cname(c) } catch (_) { return e(c) } };
    if (G.length < B_MIN) {
      host.innerHTML = `<div class="hm-bilan"><div class="hm-stage"><img class="hm-sprite" alt="" width="163" height="152" src="${BASE}reflechit.webp${V}"><div class="hm-bubble">Il me faut au moins ${B_MIN} parties notées en ${e(roleName(role))} pour faire un bilan : ${who} en a ${G.length} pour l’instant.</div></div></div>`;
      return;
    }
    // valeurs comparées : vraie valeur du joueur et du joueur moyen (percentile 50, sur ses champions), stats de la question
    const fmt = (k, v) => { const st = stats?.[k]; if (!st) return fr(v, 1); const u = st[1]; let t;
      try { t = num(v, st[2], k === 'or15' || k === 'xp15') } catch (_) { t = fr(v, st[2]) } return t + (u ? (u[0] === '/' ? '' : ' ') + u : ''); };
    const ex = q => Object.entries(qmap || {}).filter(([k, x]) => x === q && prof?.s?.[k] && prof?.m?.[k] != null)
      .map(([k]) => `${e(stats[k][0])} : <b class="hm-v">${fmt(k, prof.s[k][1])}</b>, pour <span class="hm-avg">${fmt(k, prof.m[k])}</span> chez le joueur moyen`);
    const all = means(G), w = q => poids?.[q] ?? null, used = q => w(q) == null || w(q) >= 2;
    const Q = Object.entries(all).filter(([q, x]) => x.n >= B_MIN && used(q)).map(([q, x]) => ({q, ...x}));
    const up = Q.filter(x => x.m >= 50 + B_GAP).sort((a, b) => b.m - a.m).slice(0, 3);
    const down = Q.filter(x => x.m <= 50 - B_GAP).sort((a, b) => a.m - b.m).slice(0, 3);
    const byC = {}; G.forEach(g => (byC[g.champ] ??= []).push(g));
    const C = Object.entries(byC).map(([c, x]) => ({c, n: x.length, vn: avg(x.map(g => g.vn)), wr: x.filter(g => g.win).length / x.length, ax: means(x)}));
    const best = C.filter(x => x.n >= B_CHAMP).sort((a, b) => b.vn - a.vn).slice(0, 3);
    const diffs = C.filter(x => x.n >= B_CMP).sort((a, b) => b.n - a.n).slice(0, 4).map(x => {
      const d = Object.entries(x.ax).filter(([q, v]) => v.n >= B_CHAMP && all[q] && used(q)).map(([q, v]) => ({q, d: v.m - all[q].m}));
      return {...x, plus: d.filter(y => y.d >= B_DIFF).sort((a, b) => b.d - a.d)[0], moins: d.filter(y => y.d <= -B_DIFF).sort((a, b) => a.d - b.d)[0]};
    });
    const R = G.map(g => g.rel).filter(x => x != null), rel = R.length >= B_MIN ? avg(R) : null;
    const vn = avg(G.map(g => g.vn)), H = hints(all, prof?.notes, rel, role);
    const S = [{pose: 'parle', html: `Bilan de ${who} en <b>${e(roleName(role))}</b> : ${G.length} parties notées, Note Vanilla moyenne de <b>${fr(vn, 1)}</b>` +
      (prof?.notes?.[1] != null ? ` (avant 15 min : ${fr(prof.notes[1], 1)}, après 15 min : ${fr(prof.notes[2], 1)})` : '') +
      `.<br><small>61 = ce qu’on attend sur ces champions, à ce poste. Ensuite, chaque question est sur 100, où 50 = attendu.</small>`}];
    const say = (x, good) => { const v = ex(x.q), c = good ? 'hm-up' : 'hm-down'; return `<b class="${c}">${L(x.q)}</b> : <b class="${c}">${Math.round(x.m)}</b> sur 100 en moyenne.` + (v.length ? '<br>' + v.join('<br>') : ''); };
    up.forEach((x, i) => S.push({pose: x.m >= 62 ? 'content' : 'pointe', html: (i ? 'Autre point fort, ' : 'Point fort, ') + say(x, 1)}));
    if (!up.length) S.push({pose: 'reflechit', html: `Pas de point fort qui ressort nettement : aucune question n’est au-dessus de ${50 + B_GAP} en moyenne.`});
    down.forEach((x, i) => S.push({pose: x.m <= 38 ? 'decu' : 'reflechit', html: (i ? 'Autre point à améliorer, ' : 'À améliorer, ') + say(x, 0)}));
    if (!down.length) S.push({pose: 'content', html: `Rien de vraiment faible : aucune question n’est sous ${50 - B_GAP} en moyenne.`});
    if (H.length) S.push({pose: 'reflechit', html: '<b>Pistes</b> pour comprendre :<ul class="hm-ul">' + H.slice(0, 3).map(h => '<li>' + h + '</li>').join('') + '</ul>'});
    // style de jeu : profil le plus proche parmi ceux du rôle
    const A = archetypes(role, prof?.s), top = A[0], second = A[1];
    const cue = k => { const st = stats?.[k], p = prof.s[k][0], side = st?.[4] && st?.[3] ? (p >= 50 ? st[4] : st[3]) : null;
      return `${e(st?.[0] || k)} : <b class="hm-v">${fmt(k, prof.s[k][1])}</b>` + (prof.m?.[k] != null ? `, pour <span class="hm-avg">${fmt(k, prof.m[k])}</span> chez le joueur moyen` : '') +
        (side ? ` (<span class="${(top.want[k] === 'h') === (p >= 50) ? 'hm-up' : 'hm-down'}">${e(side)}</span>)` : ''); };
    const TS = B_STYLE[role] ?? 70;
    if (top) S.push(top.rank < TS
      ? {pose: 'reflechit', html: badge('Polyvalent') + `Son style : <b>polyvalent</b>. Aucun profil ne ressort nettement ; le plus proche est <b>${e(top.name)}</b> : plus marqué que ${Math.round(top.rank)} % des joueurs du poste (il en faut ${TS} %).`}
      : {pose: 'content', html: badge(top.name) + `Son style de jeu : <b class="hm-up">${e(top.name)}</b>. Il ${e(top.desc)}.<br>` + top.keys.slice(0, 3).map(cue).join('<br>') +
         (second && second.rank >= TS - 5 ? `<br><small>Avec un peu de <b>${e(second.name)}</b>.</small>` : '')});
    if (best.length) S.push({pose: 'pointe', html: `Ses meilleures performances, sur au moins ${B_CHAMP} parties :<div class="hm-champs">` +
      best.map(x => `<span>${pic(x.c, 36)}<b>${cn(x.c)}</b><small>${fr(x.vn, 1)} · ${x.n} parties</small></span>`).join('') + '</div>'});
    diffs.filter(x => x.plus || x.moins).forEach(x => S.push({pose: x.plus && !x.moins ? 'content' : 'reflechit',
      html: `<span class="hm-inl">${pic(x.c, 32)}</span>Sur <b>${cn(x.c)}</b> (${x.n} parties), comparé à ses autres champions : ` +
        [x.plus && `plus fort en <b class="hm-up">${L(x.plus.q)}</b> (${Math.round(x.ax[x.plus.q].m)} contre ${Math.round(all[x.plus.q].m)})`,
         x.moins && `moins bon en <b class="hm-down">${L(x.moins.q)}</b> (${Math.round(x.ax[x.moins.q].m)} contre ${Math.round(all[x.moins.q].m)})`].filter(Boolean).join(', mais ') + '.'}));
    S.push({pose: vn >= 61 ? 'content' : 'repos', html: (down.length ? `Si je devais choisir un seul chantier : <b class="hm-down">${L(down[0].q)}</b>.` : 'Continue comme ça !') +
      (up.length ? ` Et garde ce qui marche : <b class="hm-up">${L(up[0].q)}</b>.` : '') + '<br><small>Le détail est dans les tableaux ci-dessous.</small>'});
    // clin d'œil final : le pro (LEC, LCS, LCK, LPL) dont le profil SoloQ est le plus proche
    const PR = lookalikes(pros, prof?.s, axes), pro = PR[0];
    if (pro) {
      // stat en minuscule dans la phrase (« CS/min » garde sa majuscule), avec son pôle de style s'il en a un (« Isolé »)
      const sn = k => { const t = stats?.[k]?.[0] || k; return e(/^.[A-Z]/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)); };
      const pole = (k, hi) => stats?.[k]?.[hi ? 4 : 3] ? ` : « ${e(stats[k][hi ? 4 : 3])} »` : '';
      const both = hi => { const L = pro.near.slice(0, 3).filter(k => (prof.s[k][0] > 50) === hi);
        return L.length ? `<br>Tous les deux ${hi ? 'au-dessus de la moyenne' : 'en dessous de la moyenne'} en ` +
          L.map(k => `<b>${sn(k)}</b> (${prof.s[k][0]} et ${pro.s[k][0]}${pole(k, hi)})`).join(' et en ') + '.' : ''; };
      // champions en commun : seulement ceux qu'il joue vraiment (au moins B_CHAMP parties et 5 % de ses parties à ce poste)
      const mine = new Set(C.filter(x => x.n >= Math.max(B_CHAMP, 0.05 * G.length)).map(x => x.c)), common = pro.champs.filter(c => mine.has(c));
      S.push({pose: 'surpris', html: face(pro, 'hm-pro') + `Pour finir, un petit clin d’œil : en ${e(roleName(role))}, le pro dont le jeu ressemble le plus à celui de ${who}, c’est <b class="hm-up">${e(pro.nom)}</b> ` +
        `(${e(pro.equipe)}, ${e(pro.ligue)}), à <b>${Math.round(pro.fit)} %</b> de ressemblance !` +
        both(true) + both(false) +
        (common.length ? `<div class="hm-champs">${common.slice(0, 3).map(c => `<span>${pic(c, 32)}<b>${cn(c)}</b><small>joué par les deux</small></span>`).join('')}</div>` : '') +
        `<br><small>${pro.level >= 10 ? `${e(pro.nom)} est plus fort presque partout : la` : 'La'} ressemblance porte sur le style, c’est-à-dire là où chacun est le plus et le moins fort. ` +
        `Stats sur 100 (50 = joueur moyen Émeraude+ sur les mêmes champions), pros comparés sur leurs parties SoloQ.</small>`});
    }
    const col = v => v == null ? '' : v >= 50 + B_GAP ? 'hm-up' : v <= 50 - B_GAP ? 'hm-down' : '';
    const cell = v => v == null ? '–' : `<span class="${col(v)}">${Math.round(v)}</span>`;
    const qs = ORDER.filter(q => all[q]);
    host.innerHTML = '<div class="hm-bilan">' + stageHtml +
      '<h3>Question par question <small>moyenne sur 100, 50 = attendu</small></h3><div class="scroll"><table class="hm-t"><thead><tr><th>Question</th><th>Moyenne</th><th>Parties</th><th>Poids à ce poste</th><th>Ses stats, comparées au joueur moyen</th></tr></thead><tbody>' +
      Object.entries(all).sort((a, b) => b[1].m - a[1].m).map(([q, x]) => `<tr><th>${L(q)}</th><td>${cell(x.m)}</td><td>${x.n}</td><td>${w(q) == null ? '–' : fr(w(q), w(q) < 1 ? 1 : 0)}</td><td class="hm-ex">${ex(q).join('<br>') || '–'}</td></tr>`).join('') + '</tbody></table></div>' +
      (H.length ? '<h3>Pistes d’explication <small>des hypothèses, à vérifier en revoyant tes parties</small></h3><ul class="hm-ul">' + H.map(h => '<li>' + h + '</li>').join('') + '</ul>' : '') +
      (A.length ? '<h3>Style de jeu <small>pour chaque profil : plus marqué que X % des joueurs du poste ; le profil ressort à partir de ' + TS + '</small></h3><div class="hm-arch">' +
        A.map((x, i) => `<div class="hm-ar${i === 0 && x.rank >= TS ? ' on' : ''}">${badge(x.name, 'hm-arb')}<div class="hm-arh"><b>${e(x.name)}</b><span>${Math.round(x.rank)}</span></div>` +
          `<span class="hm-bar"><i style="width:${Math.max(0, Math.min(100, x.rank))}%"></i></span><small>${e(x.desc)}. Repères : ` +
          x.keys.map(k => `${e(stats?.[k]?.[0] || k)} ${x.want[k] === 'h' ? '↑' : '↓'} (${Math.round(prof.s[k][0])})`).join(', ') + '</small></div>').join('') + '</div>' : '') +
      (PR.length ? '<h3>Les pros qui lui ressemblent <small>ressemblance sur 100, avec leurs parties SoloQ à ce poste</small></h3><div class="hm-arch">' +
        PR.slice(0, 5).map((x, i) => `<div class="hm-ar${i === 0 ? ' on' : ''}"><div class="hm-arh"><b>${face(x, 'hm-pro-s')}${e(x.nom)}</b><span>${Math.round(x.fit)}</span></div>` +
          `<span class="hm-bar"><i style="width:${Math.max(0, Math.min(100, x.fit))}%"></i></span><small>${e(x.equipe)} · ${e(x.ligue)} · ${x.n} parties SoloQ. ` +
          `Champions : ${x.champs.slice(0, 3).map(cn).join(', ')}</small></div>`).join('') + '</div>' : '') +
      `<h3>Par champion <small>différences avec ses autres champions à partir de ${B_CMP} parties · clique un en-tête pour trier</small></h3><div class="scroll"><table class="hm-t hm-bych"><thead><tr><th class="s">Champion</th><th class="s">Parties</th><th class="s">Victoires</th><th class="s">Note moyenne</th><th class="s">Plus fort en</th><th class="s">Moins bon en</th></tr></thead><tbody>` +
      C.sort((a, b) => b.n - a.n || b.vn - a.vn).map(x => { const d = diffs.find(y => y.c === x.c);
        // data-v : valeurs de tri ; « plus fort / moins bon en » triés sur la taille de l'écart avec ses autres champions
        return `<tr data-v="${e(JSON.stringify([cn(x.c), x.n, x.wr, x.vn, d?.plus ? Math.abs(d.plus.d) : null, d?.moins ? Math.abs(d.moins.d) : null]))}"><th><span class="hm-cc">${pic(x.c, 24)}${cn(x.c)}</span></th><td>${x.n}</td><td>${Math.round(100 * x.wr)} %</td><td>${fr(x.vn, 1)}</td>` +
          `<td>${d?.plus ? `<span class="hm-up">${L(d.plus.q)} ${sgn(d.plus.d)}</span>` : '–'}</td><td>${d?.moins ? `<span class="hm-down">${L(d.moins.q)} ${sgn(d.moins.d)}</span>` : '–'}</td></tr>`; }).join('') +
      '</tbody></table></div>' +
      '<h3>Détail par champion et par catégorie <small>moyenne sur 100, 50 = attendu · clique un en-tête pour trier</small></h3><div class="scroll"><table class="hm-t hm-grid"><thead><tr><th class="s">Champion</th><th class="s">Parties</th><th class="s">Note</th>' +
      qs.map(q => `<th class="s">${L(q)}</th>`).join('') + '</tr></thead><tbody>' +
      // data-v : valeurs de tri de chaque colonne (nom, parties, note, puis chaque catégorie ; vide = pas de valeur)
      C.map(x => `<tr data-v="${e(JSON.stringify([cn(x.c), x.n, x.vn, ...qs.map(q => x.ax[q]?.m ?? null)]))}"><th><span class="hm-cc">${pic(x.c, 24)}${cn(x.c)}</span></th><td>${x.n}</td><td>${fr(x.vn, 1)}</td>` + qs.map(q => `<td>${cell(x.ax[q]?.m)}</td>`).join('') + '</tr>').join('') +
      `<tr class="hm-tot"><th>Tous</th><td>${G.length}</td><td>${fr(vn, 1)}</td>` + qs.map(q => `<td>${cell(all[q].m)}</td>`).join('') + '</tr></tbody></table></div>' +
      `<p class="hm-n">Point fort ou à améliorer : moyenne d’au moins ${50 + B_GAP} ou d’au plus ${50 - B_GAP} sur au moins ${B_MIN} parties ; les questions qui pèsent moins de 2 % de la note à ce poste sont ignorées. Joueur moyen : percentile 50 des joueurs Émeraude+ à ce poste, sur les mêmes champions. Différences par champion : au moins ${B_DIFF} points d’écart avec sa moyenne habituelle, sur au moins ${B_CHAMP} parties où la question le concerne. Sur peu de parties, une moyenne par champion bouge beaucoup.` +
      (PR.length ? ` Pros : joueurs LEC, LCS, LCK et LPL 2026 (Leaguepedia), avec au moins ${proMin} parties SoloQ à leur poste sur leurs comptes KR, EUW ou NA (comptes : Leaguepedia, lolpros.gg et dpm.lol ; la LPL joue sur les serveurs chinois, absents de l’API Riot). Photos : Leaguepedia (lol.fandom.com) ; ressemblance = 100 − 2 × l’écart moyen entre ses stats sur 100 et celles du pro, une fois retiré le niveau général de chacun (un pro est au-dessus presque partout : on compare où chacun est le plus et le moins fort).` : '') + `</p></div>`;
    sortable(host.querySelector('.hm-bych'));
    sortable(host.querySelector('.hm-grid'));
    stage(host.querySelector('.hm-bilan'), S, null);
  };

  // tri d'un tableau par clic sur un en-tête (lignes avec data-v ; la ligne « Tous » éventuelle reste en bas) :
  // 1er clic = plus grand d'abord (ordre alphabétique pour le nom), 2e clic = ordre inverse ; sans valeur = toujours en bas
  function sortable(table) {
    if (!table) return;
    const heads = [...table.querySelectorAll('thead th')], body = table.tBodies[0];
    const label = heads.map(h => h.textContent);
    let key = -1, dir = -1;
    heads.forEach((h, i) => h.addEventListener('click', () => {
      dir = key === i ? -dir : (i === 0 ? 1 : -1); key = i;
      const rows = [...body.querySelectorAll('tr[data-v]')], tot = body.querySelector('tr.hm-tot');
      const v = r => JSON.parse(r.dataset.v)[i];
      rows.sort((a, b) => { const x = v(a), y = v(b);
        if (x == null || y == null) return (x == null) - (y == null);
        return dir * (typeof x === 'string' ? x.localeCompare(y, 'fr') : x - y); });
      rows.forEach(r => body.insertBefore(r, tot));
      heads.forEach((t, j) => { t.classList.toggle('cur', j === i); t.textContent = label[j] + (j === i ? (dir < 0 ? ' ▾' : ' ▴') : ''); });
    }));
  }
})();
