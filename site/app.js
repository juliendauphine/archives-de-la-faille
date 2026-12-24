const S=[['kda','KDA',2],['gd15','Écart d’or @15',0,1],['gpm','Or/min',0],['cs15','CS @15',0],['csd15','Écart CS @15',0,1],
['cspm','CS/min',2],['k15','Kills @15',2],['kp','Part. kills %',0],['dpm','Dégâts/min',0],['dpm15','Dégâts/min @15',0]];
const ROLES={TOP:'Top',JUNGLE:'Jungle',MIDDLE:'Mid',BOTTOM:'ADC',UTILITY:'Support'},RORD=['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'];
const QN={0:'Personnalisée',400:'Normale draft',420:'Classée solo/duo',430:'Normale blind',440:'Classée flex',450:'ARAM',700:'Clash',710:'5c5 ranked',1700:'Arena'};
const qn=g=>QN[g.queueId]||g.queue;
const roleName=p=>ROLES[p]||'Inconnu';
let VER='15.1.1',BENCH={};
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num=(v,d=0,sg)=>v==null?'–':(sg&&v>0?'+':'')+v.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
const fs=(v,s)=>num(v,s[2],s[3]);
const who=l=>{const i=l.indexOf('#');return i<0?esc(l):esc(l.slice(0,i))+'<small>'+esc(l.slice(i))+'</small>'};
const dt=t=>t?new Date(t).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'';
const mmss=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const img=(c,sz,rd)=>'<img class="ch'+(rd?' rd':'')+'" width="'+sz+'" height="'+sz+'" src="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(c)+'.png" alt="'+esc(c)+'" title="'+esc(c)+'" loading="lazy" onerror="imgErr(this)">';
function imgErr(el){const s=document.createElement('span');s.className='chf';s.style.width=el.width+'px';s.style.height=el.height+'px';s.title=el.alt;s.textContent=el.alt.slice(0,2);if(el.classList.contains('rd'))s.style.borderRadius='50%';el.replaceWith(s)}
// dégradé rouge -> bleu, doré pour le meilleur
const heat=vals=>{
  const a=vals.filter(x=>x!=null);if(a.length<2)return()=>'';
  const mn=Math.min(...a),mx=Math.max(...a);if(mn===mx)return()=>'';
  return v=>v==null?'':v===mx?'background:color-mix(in srgb,var(--gold) 55%,transparent);font-weight:700;color:var(--ink)'
    :'background:color-mix(in srgb,color-mix(in srgb,var(--blue) '+Math.round((v-mn)/(mx-mn)*100)+'%,var(--red)) 32%,transparent)'};

document.body.insertAdjacentHTML('afterbegin','<header><a class="brand" href="./"><img src="assets/logo.webp" alt="" width="38" height="38"><b>Archives de la Faille</b></a><nav style="display:flex;gap:2px 18px">'+
[['./','Historique','h'],['replay','Replay','v'],['players','Joueurs','p'],['champions','Champions','c'],['champion','Fiche champion','m'],['adversaires','Adversaires','a'],['records','Records','r']]
.map(x=>'<a href="'+x[0]+'" class="'+((document.body.dataset.page==='j'?'p':document.body.dataset.page)===x[2]?'on':'')+'">'+x[1]+'</a>').join('')+'</nav></header>');

Promise.all([
  fetch('data.json').then(r=>{if(!r.ok)throw 0;return r.json()}),
  fetch('https://ddragon.leagueoflegends.com/api/versions.json').then(r=>r.json()).then(v=>v[0]).catch(()=>null),
  fetch('benchmarks.json').then(r=>r.ok?r.json():null).catch(()=>null)
]).then(async([D,v,B])=>{BENCH=fixBench(B||{});if(v){VER=v;try{const j=await(await fetch('https://ddragon.leagueoflegends.com/cdn/'+v+'/data/en_US/champion.json')).json();for(const k in j.data)NAMES[k]=j.data[k].name}catch(_){}}D.roles=D.roles||{};D.rows=D.rows.filter(r=>{const R=D.roles[r.p];return !R||!R.length||R.includes(r.pos)});({j:player,a:opponents,h:historyPage,v:replayPage,p:players,c:champions,r:records,m:metaChampion})[document.body.dataset.page](D)})
.catch(e=>{console.error(e);app.innerHTML='<p class="empty">Données momentanément indisponibles. Réessaie dans quelques instants.</p>'});

function summ(R){
  const o={n:R.length,wr:100*R.filter(r=>r.win).length/R.length};
  S.forEach(s=>{const v=R.map(r=>r[s[0]]).filter(x=>x!=null);o[s[0]]=v.length?v.reduce((a,b)=>a+b)/v.length:null});
  const t=k=>R.reduce((a,r)=>a+r[k],0);o.kda=(t('k')+t('a'))/Math.max(1,t('d'));return o}
// Une ligne par (joueur, rôle) pour ne pas mélanger des rôles différents
function agg(D){
  const m={};D.rows.forEach(r=>(m[r.p+'|'+r.pos]??=[]).push(r));
  const out=Object.values(m).map(R=>({p:R[0].p,pos:R[0].pos,...summ(R)}));
  // rôles de players.txt sans partie dans le dossier : une ligne quand même (Note Vanilla tirée de la SoloQ / Flex)
  D.tracked.forEach(p=>(D.roles[p]||[]).forEach(pos=>{if(!out.some(o=>o.p===p&&o.pos===pos))out.push({p,pos,n:0,wr:null})}));
  D.tracked.forEach(p=>{if(!out.some(o=>o.p===p))out.push({p,pos:null,n:0,wr:null})});
  return out;
}

function players(D){
  let key='n',dir=-1,role='';
  const A=agg(D);
  if(!A.length){app.innerHTML='<p class="empty">Aucun joueur à afficher pour le moment.</p>';return}
  const cols=[['n','Parties',0],['wr','Victoires %',0],...S];
  // couleurs : chaque case est située face à une même référence pour tous, jamais face aux autres joueurs du tableau
  // (avec 2 ou 3 joueurs par rôle, comparer entre nous donnait un joueur tout doré et l'autre tout rouge).
  // e = -1 (rouge plein) .. 0 (pas de couleur) .. +1 (bleu plein)
  const tint=e=>{if(e==null||isNaN(e))return '';e=Math.max(-1,Math.min(1,e));if(Math.abs(e)<.08)return '';
    return 'background:color-mix(in srgb,var(--'+(e>0?'blue':'red')+') '+Math.round(8+30*Math.abs(e))+'%,transparent)'};
  // stats avec une moyenne Émeraude (benchmarks.json) : moyenne = neutre, min / max du ladder = couleur pleine
  const vsEm=(pos,k,v)=>{const b=BENCH[pos],l=RLAB[k],mn=b?.min?.[l],mx=b?.max?.[l],av=b?.ranks?.Emerald?.[k];
    if(v==null||mn==null||mx==null||av==null||!(mn<av&&av<mx))return null;return v<av?(v-av)/(av-mn):(v-av)/(mx-av)};
  // stats sans moyenne Émeraude : référence fixe (victoires 50 %, écarts à 15 min 0) et écart qui donne la couleur pleine
  const FIX={wr:[50,25],gd15:[0,1500],csd15:[0,20]},CS=['cs15','csd15','cspm'];
  const cellTint=(r,k)=>{
    if(k==='n'||!r.pos||r.n<MIN_COL)return '';                // trop peu de parties : pas de couleur
    if(r.pos==='UTILITY'&&CS.includes(k))return '';             // un support n'a pas à farmer
    if(FIX[k])return r[k]==null?'':tint((r[k]-FIX[k][0])/FIX[k][1]);
    return tint(vsEm(r.pos,k,r[k]))};                           // kills et dégâts @15 : pas de référence, pas de couleur
  let vnOk=null;  // Note Vanilla : null = en chargement, false = indisponible, true = chargée dans A[i].vn
  // même calcul que la tuile Note Vanilla de la page joueur : moyenne des parties SoloQ / Flex notées à ce rôle
  const vnCell=r=>{
    if(r.pos==null||vnOk===false)return '<td>–</td>';
    if(vnOk===null)return '<td style="color:var(--mute)">…</td>';
    if(r.vn==null)return '<td>–</td>';
    // moins de VN_SUR parties notées à ce rôle : note encore incertaine, grisée et précédée de « ~ »
    return r.vnN<VN_SUR?'<td class="vn-unsure" title="'+plural(r.vnN,'partie notée')+' seulement (SoloQ + Flex de la saison à ce rôle) : note encore incertaine (moins de '+VN_SUR+')" style="color:'+vnc(r.vn)+'">~'+num(r.vn)+'</td>'
      :'<td title="'+plural(r.vnN,'partie notée')+' (SoloQ + Flex de la saison à ce rôle)" style="color:'+vnc(r.vn)+';font-weight:700">'+num(r.vn)+'</td>'};
  const th=(k,t,tip)=>'<th class="s'+(key===k?' cur':'')+'" data-k="'+k+'"'+(tip?' title="'+tip+'"':'')+'>'+t+(key===k?(dir<0?' ▾':' ▴'):'')+'</th>';
  const draw=()=>{
    const roles=RORD.filter(r=>A.some(a=>a.pos===r));
    let R=A.filter(a=>!role||a.pos===role);
    R=[...R].sort((a,b)=>key==='p'?(a.p.localeCompare(b.p)||RORD.indexOf(a.pos)-RORD.indexOf(b.pos))*dir:dir*((b[key]??-1e9)-(a[key]??-1e9))*-1);
    app.innerHTML='<h1>Joueurs</h1><div class="bar"><label>Rôle <select id="r"><option value="">Tous</option>'+roles.map(r=>'<option value="'+r+'"'+(r===role?' selected':'')+'>'+ROLES[r]+'</option>').join('')+'</select></label></div>'+
    '<div class="scroll"><table><thead><tr><th class="s'+(key==='p'?' cur':'')+'" data-k="p">Joueur</th><th>Rôle</th>'+th('vn','Note Vanilla','Moyenne de la Note Vanilla de ses parties SoloQ / Flex notées à ce rôle (61 = attendu)')+cols.map(c=>'<th class="s'+(c[0]===key?' cur':'')+'" data-k="'+c[0]+'">'+c[1]+(c[0]===key?(dir<0?' ▾':' ▴'):'')+'</th>').join('')+'</tr></thead><tbody>'+
    R.map(r=>'<tr><td><a class="pl" href="player?p='+encodeURIComponent(r.p)+(r.pos==null?'':'&r='+r.pos)+'"'+(r.pos==null?' title="Aucune partie dans le dossier : page basée sur la SoloQ / Flex de la saison"':'')+'>'+who(r.p)+'</a></td><td>'+(r.pos==null?'–':roleName(r.pos))+'</td>'+vnCell(r)+cols.map(c=>{
      const k=c[0],st=cellTint(r,k);
      return '<td style="'+st+'">'+(k==='n'?r.n:fs(r[k],c))+'</td>'}).join('')+'</tr>').join('')+
    '</tbody></table></div><p class="legend">Une ligne par joueur et par rôle (joué dans le dossier ou indiqué dans la liste des joueurs ; à 0 partie, seule la Note Vanilla est remplie). Couleurs : chaque stat est comparée aux joueurs Émeraude du même rôle (bleu = au-dessus de leur moyenne, rouge = en dessous, plus foncé quand l’écart est grand). Victoires comparées à 50 %, écarts d’or et de CS @15 à 0 (bleu = devant son adversaire direct). Pas de couleur pour les kills et dégâts @15 (pas de référence Émeraude), pour les CS en Support, ni sur les lignes de moins de '+MIN_COL+' parties. Les stats @15 ne comptent que les parties de 15 min ou plus avec timeline. KDA = total (K+A) / total des morts.'+' Note Vanilla : moyenne de ses parties SoloQ / Flex notées à ce rôle, sur 100 (61 = attendu ; vert dès 70, bleu dès 55, or dès 40, rouge en dessous). Note grisée précédée de « ~ » : moins de '+VN_SUR+' parties notées à ce rôle (SoloQ + Flex), donc encore incertaine.</p>';
    app.querySelectorAll('th.s').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(k===key)dir=-dir;else{key=k;dir=k==='p'?1:-1}draw()});
    $('#r').onchange=e=>{role=e.target.value;draw()};
  };draw();
  eloSection(D);
  vnIndex().then(idx=>{
    A.forEach(a=>{if(a.pos==null)return;const mine=idx.joueurs[a.p]||{},i=VNK.indexOf('vn');
      const v=[...srcRows(D,a.p,a.pos,'soloq'),...srcRows(D,a.p,a.pos,'flex')].map(r=>mine[r.game]?.[i]).filter(x=>x!=null);
      a.vn=v.length?v.reduce((x,y)=>x+y,0)/v.length:null;a.vnN=v.length});
    vnOk=true;draw()}).catch(e=>{console.error(e);vnOk=false;draw()});
}
const MIN_COL=3;  // page Joueurs : en dessous de ce nombre de parties, stats sans couleur
const VN_SUR=50;  // en dessous de ce nombre de parties notées, la note moyenne est affichée comme incertaine

// ——— Frise des élos (site/elo.json, un point par jour noté par elo.py) ———
const TIERS=['IRON','BRONZE','SILVER','GOLD','PLATINUM','EMERALD','DIAMOND','MASTER','GRANDMASTER','CHALLENGER'];
const TIER_FR={IRON:'Fer',BRONZE:'Bronze',SILVER:'Argent',GOLD:'Or',PLATINUM:'Platine',EMERALD:'Émeraude',DIAMOND:'Diamant',MASTER:'Maître',GRANDMASTER:'Grand Maître',CHALLENGER:'Challenger'};
const TIER_COL={IRON:'#7d726c',BRONZE:'#b0714f',SILVER:'#9aa7b4',GOLD:'#d8a93f',PLATINUM:'#3fb2a2',EMERALD:'#2fb86b',DIAMOND:'#6a8bff',MASTER:'#b066e6',GRANDMASTER:'#e2504b',CHALLENGER:'#f0c84a'};
const ELO_COL=['#5b9bf0','#ef6b61','#4cc58a','#e0b75a','#b07cf0','#f0924c','#45c7d8','#e870b0','#a6c95a','#c2a98c'];
const ROMAN=['','I','II','III','IV'];
// échelle continue : Fer IV 0 LP = 0, +100 par division ; Maître et au-dessus = 2800 + LP
const eloScore=(t,d,lp)=>{const i=TIERS.indexOf(t);return i>=7?2800+lp:i*400+(4-d)*100+lp};
const eloTxt=(t,d,lp)=>TIER_FR[t]+(TIERS.indexOf(t)>=7?'':' '+ROMAN[d])+' · '+lp+' LP';
const eloDay=s=>new Date(s+'T12:00:00');
const eloFmt=(s,y)=>eloDay(s).toLocaleDateString('fr-FR',y?{day:'numeric',month:'long',year:'numeric'}:{day:'numeric',month:'short'});
function eloSection(D){
  let sec=$('#elo');
  if(!sec){sec=document.createElement('section');sec.id='elo';sec.className='elo';app.after(sec)}
  fetch('elo.json').then(r=>{if(!r.ok)throw 0;return r.json()}).then(E=>eloDraw(sec,D,E)).catch(()=>sec.remove());
}
function eloDraw(sec,D,E){
  let queue='soloq',period=0,focus=null;  // period : nombre de jours affichés (0 = toute la saison)
  const order=[...D.tracked,...Object.keys(E.players).filter(p=>!D.tracked.includes(p))];
  const color={};order.forEach((p,i)=>color[p]=ELO_COL[i%ELO_COL.length]);
  const draw=()=>{
    const all=[...new Set(order.flatMap(p=>(E.players[p]?.[queue]||[]).map(x=>x[0])))].sort();
    const last=all[all.length-1];
    const from=period&&last?new Date(eloDay(last)-(period-1)*864e5).toISOString().slice(0,10):all[0];
    const days=all.filter(d=>d>=from);
    const S=order.map(p=>{const pts=(E.players[p]?.[queue]||[]).filter(x=>x[0]>=from).map(x=>({d:x[0],t:x[1],div:x[2],lp:x[3],w:x[4],l:x[5],s:eloScore(x[1],x[2],x[3])}));
      return pts.length?{p,pts,c:color[p],cur:pts[pts.length-1],delta:pts[pts.length-1].s-pts[0].s}:null}).filter(Boolean).sort((a,b)=>b.cur.s-a.cur.s);
    const none=order.filter(p=>!S.some(s=>s.p===p));
    const qBtn=(k,l)=>'<button data-q="'+k+'" class="'+(queue===k?'on':'')+'">'+l+'</button>';
    const pBtn=(n,l)=>'<button data-d="'+n+'" class="'+(period===n?'on':'')+'">'+l+'</button>';
    let h='<div class="elo-head"><h2>Évolution des élos</h2><div class="bar">'+qBtn('soloq','SoloQ')+qBtn('flex','Flex')+'<span class="elo-sep"></span>'+pBtn(7,'7 j')+pBtn(30,'30 j')+pBtn(0,'Saison')+'</div></div>';
    if(!S.length){sec.innerHTML=h+'<p class="empty">Aucun joueur classé en '+(queue==='soloq'?'SoloQ':'Flex')+' pour le moment.</p>';bind();return}
    // podium du moment
    const best=S[0],up=days.length>1?[...S].sort((a,b)=>b.delta-a.delta)[0]:null,down=days.length>1?[...S].sort((a,b)=>a.delta-b.delta)[0]:null;
    const kpi=(lab,s,val,cls)=>'<div class="elo-kpi"><small>'+lab+'</small><b style="color:'+s.c+'">'+esc(s.p.split('#')[0])+'</b><span class="'+(cls||'')+'">'+val+'</span></div>';
    const dl=v=>(v>0?'+':v<0?'−':'±')+Math.abs(v)+' LP';
    h+='<div class="elo-kpis">'+kpi('Plus haut classé',best,eloTxt(best.cur.t,best.cur.div,best.cur.lp))+
      (up&&up.delta>0?kpi('Meilleure progression',up,dl(up.delta),'up'):'')+(down&&down.delta<0?kpi('Plus forte baisse',down,dl(down.delta),'dn'):'')+'</div>';
    // géométrie : une barre horizontale de rangs, chaque joueur placé à son rang du jour
    const nar=sec.clientWidth<720,W=Math.max(300,sec.clientWidth-62),L=nar?14:24,R=L,pw=W-L-R,BY=nar?32:40,BH=nar?24:32,BC=BY+BH/2;
    const sc=S.flatMap(s=>s.pts.map(x=>x.s));
    let lo=Math.floor(Math.min(...sc)/400)*400,hi=Math.ceil((Math.max(...sc)+1)/400)*400;
    if(hi-lo<800)hi=lo+800;
    const X=v=>+(L+(v-lo)/(hi-lo)*pw).toFixed(1),dW=100/(hi-lo)*pw;  // dW : largeur d'une division
    let g='<defs><clipPath id="elobar"><rect x="'+L+'" y="'+BY+'" width="'+pw+'" height="'+BH+'" rx="'+BH/2+'"/></clipPath></defs><g clip-path="url(#elobar)">';
    let tl='';
    for(let v=lo;v<hi;v+=400){
      const ti=Math.min(7,v/400|0),t=TIERS[ti],c=TIER_COL[t],x1=X(v),x2=X(ti>=7?hi:v+400);
      g+='<rect x="'+x1+'" y="'+BY+'" width="'+(x2-x1)+'" height="'+BH+'" fill="'+c+'" fill-opacity=".32"/><rect x="'+x1+'" y="'+BY+'" width="'+(x2-x1)+'" height="3" fill="'+c+'" fill-opacity=".9"/>';
      if(ti<7)for(let k=0;k<4;k++){const dx=X(v+k*100);
        if(k)g+='<line x1="'+dx+'" x2="'+dx+'" y1="'+(BY+6)+'" y2="'+(BY+BH)+'" stroke="var(--panel)" stroke-width="1.5"/>';
        if(dW>=26)g+='<text x="'+(dx+dW/2)+'" y="'+(BY+BH/2+6)+'" text-anchor="middle" class="elo-div">'+ROMAN[4-k]+'</text>'}
      g+='<line x1="'+x1+'" x2="'+x1+'" y1="'+BY+'" y2="'+(BY+BH)+'" stroke="var(--panel)" stroke-width="3"/>';
      const nm=ti>=7?'Maître+':TIER_FR[t];
      tl+='<text x="'+((x1+x2)/2)+'" y="'+(BY-10)+'" text-anchor="middle" class="elo-tier" fill="'+c+'">'+(nar&&x2-x1<64?nm.slice(0,3):nm)+'</text>';
      if(ti>=7)break;
    }
    g+='</g>'+tl;
    // trajet depuis le début de la période (trait du point de départ au rang du jour)
    const moved=days.length>1;
    if(moved)g+=S.map(s=>{const a=X(s.pts[0].s),b=X(s.cur.s);if(Math.abs(b-a)<2)return '';
      return '<g class="elo-s elo-trail" data-p="'+esc(s.p)+'"><line x1="'+a+'" x2="'+b+'" y1="'+BC+'" y2="'+BC+'" stroke="'+s.c+'" stroke-width="4" stroke-linecap="round" stroke-opacity=".75"/>'+
        '<circle cx="'+a+'" cy="'+BC+'" r="4" fill="var(--panel)" stroke="'+s.c+'" stroke-width="2"/></g>'}).join('');
    // étiquettes sous la barre, réparties sur plusieurs lignes pour ne pas se chevaucher
    const fz=nar?12:14,lanes=[],LG=nar?20:22,LY=BY+BH+(nar?24:30);
    const lab=S.map(s=>{const x=X(s.cur.s),nm=s.p.split('#')[0],w=nm.length*fz*.56+6;
      const cx=Math.max(L+w/2,Math.min(W-R-w/2,x));return {s,x,cx,nm,w}}).sort((a,b)=>a.x-b.x);
    lab.forEach(o=>{let k=lanes.findIndex(e=>e+8<o.cx-o.w/2);if(k<0){k=lanes.length;lanes.push(0)}lanes[k]=o.cx+o.w/2;o.y=LY+k*LG});
    const H=LY+(lanes.length-1)*LG+12;
    g+=lab.map(o=>'<g class="elo-s elo-mk" data-p="'+esc(o.s.p)+'"><line x1="'+o.x+'" x2="'+o.cx+'" y1="'+(BC+(nar?8:11))+'" y2="'+(o.y-fz)+'" stroke="'+o.s.c+'" stroke-opacity=".55"/>'+
      '<text x="'+o.cx+'" y="'+o.y+'" text-anchor="middle" fill="'+o.s.c+'" font-size="'+fz+'" font-weight="700">'+esc(o.nm)+'</text>'+
      '<circle cx="'+o.x+'" cy="'+BC+'" r="'+(nar?8:11)+'" fill="'+o.s.c+'" stroke="var(--panel)" stroke-width="2.5"/></g>').join('');
    h+='<div class="elo-box"><div class="elo-plot"><svg class="chartsvg elo-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Rang actuel des joueurs, de Fer à Challenger">'+g+'</svg><div class="elo-tip" hidden></div></div>'+
      '<div class="elo-leg">'+S.map((s,i)=>'<button class="elo-chip elo-s" data-p="'+esc(s.p)+'"><i style="background:'+s.c+'"></i><span class="elo-rk">'+(i+1)+'</span><span class="elo-nm">'+esc(s.p.split('#')[0])+'</span><span class="elo-r" style="color:'+TIER_COL[s.cur.t]+'">'+eloTxt(s.cur.t,s.cur.div,s.cur.lp)+'</span>'+
        (moved?'<span class="'+(s.delta>0?'up':s.delta<0?'dn':'')+'">'+(s.delta>0?'▲ ':s.delta<0?'▼ ':'')+dl(s.delta)+'</span>':'<span class="elo-wr">'+s.cur.w+' V · '+s.cur.l+' D</span>')+'</button>').join('')+'</div></div>'+
      '<p class="legend">Rangs du '+eloFmt(last,1)+'. '+(moved?'Le trait part du rang du '+eloFmt(days[0],1)+' (petit rond) et va jusqu’au rang du jour. ':'Les rangs sont relevés chaque matin depuis le '+eloFmt(days[0],1)+' : avec 7 j, 30 j ou Saison, un trait montrera bientôt d’où vient chaque joueur. ')+
      'Survole un joueur pour le détail ; clique dessus pour le mettre en avant.'+(none.length?' Pas classé'+(none.length>1?'s':'')+' en '+(queue==='soloq'?'SoloQ':'Flex')+' : '+none.map(p=>esc(p.split('#')[0])).join(', ')+'.':'')+'</p>';
    sec.innerHTML=h;bind();
    // mise en avant d'un joueur
    const hl=()=>sec.querySelectorAll('.elo-s').forEach(e=>e.classList.toggle('dim',!!focus&&e.dataset.p!==focus));
    sec.querySelectorAll('.elo-s').forEach(e=>e.onclick=()=>{focus=focus===e.dataset.p?null:e.dataset.p;hl()});hl();
    // bulle au survol d'un joueur sur la barre
    const svg=sec.querySelector('svg'),tip=sec.querySelector('.elo-tip');
    sec.querySelectorAll('.elo-mk').forEach(e=>{const s=S.find(x=>x.p===e.dataset.p);
      e.onpointerenter=()=>{const c=s.cur,n=c.w+c.l,b=svg.getBoundingClientRect(),px=X(c.s)/W*b.width;
        tip.innerHTML='<b style="color:'+s.c+'">'+esc(s.p.split('#')[0])+'</b><div class="elo-tip1"><em style="color:'+TIER_COL[c.t]+'">'+eloTxt(c.t,c.div,c.lp)+'</em>'+
          (moved?'<small class="'+(s.delta>0?'up':s.delta<0?'dn':'')+'">'+dl(s.delta)+' depuis le '+eloFmt(days[0])+'</small>':'')+'</div>'+
          '<div class="elo-tip1"><span>'+c.w+' V · '+c.l+' D</span><small>'+(n?Math.round(100*c.w/n)+' % de victoires':'')+'</small></div>';
        tip.hidden=false;const tw=tip.offsetWidth;tip.style.left=Math.max(0,Math.min(b.width-tw,px-tw/2))+'px';tip.style.top=(BY+BH+8)+'px'};
      e.onpointerleave=()=>{tip.hidden=true}});
  };
  const bind=()=>{
    sec.querySelectorAll('button[data-q]').forEach(b=>b.onclick=()=>{queue=b.dataset.q;draw()});
    sec.querySelectorAll('button[data-d]').forEach(b=>b.onclick=()=>{period=+b.dataset.d;draw()});
  };
  draw();
  // redessine quand la largeur change (téléphone tourné, fenêtre redimensionnée)
  let lastW=sec.clientWidth;
  addEventListener('resize',()=>{const w=sec.clientWidth;if(w!==lastW&&(w<720||lastW<720)){lastW=w;draw()}else lastW=w});
}

function records(D){
  let mode='game',min=3;
  const draw=()=>{
    let h='<h1>Records</h1><div class="bar"><button data-m="game" class="'+(mode==='game'?'on':'')+'">En une partie</button><button data-m="avg" class="'+(mode==='avg'?'on':'')+'">Meilleures moyennes (par rôle)</button>'+
    (mode==='avg'?'<label>Parties minimum <input id="min" type="number" min="1" value="'+min+'" style="width:64px"></label>':'')+'</div><div class="cards">';
    const A=mode==='avg'?agg(D).filter(a=>a.n&&a.n>=min):null;
    S.forEach(s=>{
      const k=s[0];
      const L=(mode==='game'?D.rows:A).filter(r=>r[k]!=null).sort((a,b)=>b[k]-a[k]).slice(0,3);
      h+='<div class="card"><h2>'+s[1]+'</h2>'+(L.length?'<ol>'+L.map((r,i)=>'<li><span>'+(i+1)+'.</span><span>'+
        (mode==='game'?'<a href="./#'+esc(r.game)+'" class="cell">'+img(r.champ,32,1)+'<span>'+who(r.p)+' <small>'+roleName(r.pos)+' · '+dt(r.date).split(' ')[0]+'</small></span></a>'
        :'<span class="cell"><span>'+who(r.p)+' <small>'+roleName(r.pos)+' · '+r.n+' parties</small></span></span>')+
        '</span><b>'+fs(r[k],s)+'</b></li>').join('')+'</ol>':'<small>Pas de données</small>')+'</div>';
    });
    app.innerHTML=h+'</div>';
    app.querySelectorAll('button[data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;draw()});
    const mi=$('#min');if(mi)mi.onchange=()=>{min=Math.max(1,+mi.value||1);draw()};
  };draw();
}

function chart(g){
  if(!g.gd.length)return '<p><small>Pas de timeline : courbe d’or indisponible.</small></p>';
  const T=g.gdt&&g.gdt.length===g.gd.length?g.gdt:g.gd.map((_,i)=>i*60),maxT=T[T.length-1]||1,m=Math.max(1000,...g.gd.map(Math.abs)),id='c'+g.id.replace(/\W/g,'');
  const W=700,H=210,L=56,Rt=14,Tp=10,B=32,pw=W-L-Rt,ph=H-Tp-B,mid=Tp+ph/2;
  const X=t=>+(L+t/maxT*pw).toFixed(1),Y=v=>+(mid-v/m*(ph/2-4)).toFixed(1);
  const pts=g.gd.map((v,i)=>X(T[i])+','+Y(v)).join(' '),area=X(0)+','+mid+' '+pts+' '+X(maxT)+','+mid;
  let ax='';
  for(let t=0;t<=maxT;t+=60){
    const big=t%300===0,x=X(t);
    ax+='<line x1="'+x+'" x2="'+x+'" y1="'+(big?Tp:H-B)+'" y2="'+(H-B+(big?6:3))+'" stroke="var(--line)" opacity="'+(big?.9:.6)+'"/>';
    if(big)ax+='<text x="'+x+'" y="'+(H-10)+'" text-anchor="middle" font-size="11" fill="var(--mute)">'+mmss(t)+'</text>';
  }
  const lastBig=Math.floor(maxT/300)*300;
  if(maxT-lastBig>=60)ax+='<text x="'+X(maxT)+'" y="'+(H-10)+'" text-anchor="middle" font-size="11" fill="var(--mute)">'+mmss(Math.round(maxT))+'</text>';
  const yl=(v,y)=>'<text x="'+(L-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="var(--mute)">'+(v>0?'+':v<0?'−':'')+num(Math.abs(v))+'</text>';
  const hov=g.gd.map((v,i)=>'<circle cx="'+X(T[i])+'" cy="'+Y(v)+'" r="6" fill="transparent"><title>'+mmss(Math.round(T[i]))+' · '+(v>=0?'Blue':'Red')+' side +'+num(Math.abs(v))+' or</title></circle>').join('');
  return '<div class="chart"><small>Avance en or (bleu au-dessus = blue side devant, rouge en dessous). Survole la courbe pour voir l’écart à chaque minute.</small><svg viewBox="0 0 '+W+' '+H+'"><defs><clipPath id="'+id+'u"><rect x="0" y="0" width="'+W+'" height="'+mid+'"/></clipPath><clipPath id="'+id+'d"><rect x="0" y="'+mid+'" width="'+W+'" height="'+H+'"/></clipPath></defs>'+ax+
  '<polygon points="'+area+'" fill="var(--blue)" fill-opacity=".45" clip-path="url(#'+id+'u)"/><polygon points="'+area+'" fill="var(--red)" fill-opacity=".45" clip-path="url(#'+id+'d)"/>'+
  '<line x1="'+L+'" x2="'+(W-Rt)+'" y1="'+mid+'" y2="'+mid+'" stroke="var(--mute)"/><polyline fill="none" stroke="var(--ink)" stroke-width="1.5" points="'+pts+'"/>'+yl(m,Tp+4)+yl(0,mid)+yl(-m,H-B-4)+hov+'</svg></div>';
}
const COLS=[['KDA',p=>p.s.kda,2],['Dégâts',p=>p.dmg,0],['DPM',p=>p.s.dpm,0],['Or',p=>p.gold,0],['CS',p=>p.cs,0],['Vision',p=>p.vis,0],['KP %',p=>p.s.kp,0],['Écart or @15',p=>p.s.gd15,0,1]];
// V : Note Vanilla de la partie (site/notes/equipe.json) si elle a pu être notée ; sinon pas de colonne Note (Clash)
const vnOf=(V,p)=>V?.joueurs.find(j=>j.team===p.team&&nz(j.champ)===nz(p.champ));
// icône de champion avec un cadre doré (MVP) ou bleu (ACE)
const vnFrame=(j,html)=>j?.mvp_v3?'<span class="vfr '+j.mvp_v3.toLowerCase()+'" title="'+(j.mvp_v3==='MVP'?'MVP : meilleure note de l’équipe gagnante':'ACE : meilleure note de l’équipe perdante')+'">'+html+'</span>':html;
function team(g,id,Hs,V){
  const T=g.players.filter(p=>p.team===id),n=3+COLS.length;
  return '<h3 style="color:var(--'+(id===100?'blue':'red')+')">'+(id===100?'Blue side':'Red side')+' – '+g.kills[id]+' kills</h3><div class="scroll"><table><thead><tr><th>Joueur</th><th>K/D/A</th>'+COLS.map(c=>'<th>'+c[0]+'</th>').join('')+(V?'<th>Note</th>':'')+'</tr></thead><tbody>'+
  T.map((p,i)=>{const j=vnOf(V,p);return '<tr class="'+(p.tr?'tr':'')+'"><td><span class="cell">'+vnFrame(j,img(p.champ,28))+'<span>'+who(p.name+'#'+p.tag)+'</span></span></td><td>'+p.k+'/'+p.d+'/'+p.a+'</td>'+
    COLS.map((c,i)=>{const v=c[1](p);return '<td style="'+Hs[i](v)+'">'+num(v,c[2],c[3])+'</td>'}).join('')+
    (V?'<td class="vn-c">'+(j&&j.note_v3!=null?'<button class="vn-btn" data-t="'+id+'" data-i="'+i+'" aria-expanded="false" title="Voir d’où vient cette note">'+vnBadge(j.note_v3)+(j.mvp_v3?'<span class="dpm-tag'+(j.mvp_v3==='ACE'?' ace':'')+'">'+j.mvp_v3+'</span>':'')+'<span class="vn-car" aria-hidden="true">▾</span></button>':'–')+'</td></tr>'+
      (j&&j.note_v3!=null?'<tr class="vn-why" hidden><td colspan="'+n+'"></td></tr>':''):'</tr>')}).join('')+'</tbody></table></div>';
}
// d'où vient la note : une barre par question de la note v3 (percentile, 50 = attendu), les plus lourdes à ce poste d'abord
function vnWhy(j,F){
  const w=k=>F?.poids?.[j.pos]?.[k],ax=Object.entries(j.axes_v3||{}).sort((a,b)=>(w(b[0])??0)-(w(a[0])??0));
  const col=v=>v>=70?'var(--win)':v>=50?'var(--blue)':v>=30?'var(--gold)':'var(--red)';
  return '<div class="why"><div class="why-h">'+img(j.champ,32)+'<div><b>'+(j.nom?who(j.nom):'–')+'</b> · Note '+vnBadge(j.note_v3)+
    (j.note_v3_relative!=null?' <span style="color:'+vnRelC(j.note_v3_relative)+'">'+vnRel(j.note_v3_relative)+' vs ses alliés</span>':'')+
    '<small class="why-sub">'+cname(j.champ)+' · '+roleName(j.pos)+(j.place_v3?' · '+(j.place_v3===1?'1er':j.place_v3+'e')+' des 10 joueurs':'')+'</small></div></div>'+
    '<div class="why-g">'+ax.map(([k,v])=>'<div class="why-r'+(w(k)>5?' big':'')+'"><span class="why-l">'+esc(v3Label(k,j.pos))+'</span>'+
      '<span class="why-bar" role="img" aria-label="'+esc(v3Label(k,j.pos))+' : '+Math.round(v)+' sur 100"><i style="width:'+v+'%;background:'+col(v)+'"></i><em></em></span>'+
      '<b style="color:'+col(v)+'">'+Math.round(v)+'</b><small>'+(w(k)==null?'':'poids '+num(w(k),w(k)>0&&w(k)<1?1:0)+' %')+'</small></div>').join('')+'</div>'+
    (window.heimerBtn?heimerBtn(j):'')+   // assistant des notes (assistant.js)
    '<p class="legend">Chaque barre compare ce qu’il a fait aux joueurs du même poste, sur le même champion et dans la même situation : 50 (le trait) = attendu, plus = mieux (Survie : moins de morts). La note mélange ces questions selon leur poids à ce poste'+(F?.poids?' ; en gras, celles qui pèsent plus de 5 %':'')+'. Note sur 100, 61 = attendu.</p></div>';
}
// joueur suivi d'une partie du dossier : son compte principal (lab), même s'il jouait sur un autre compte (players.txt)
const pid=p=>p.lab||(p.name+'#'+p.tag);
const ours=(g,sel)=>{
  if(sel){const p=g.players.find(x=>pid(x).toLowerCase()===sel.toLowerCase());if(p)return p.team}
  const c={100:0,200:0};g.players.forEach(p=>p.tr&&c[p.team]++);return c[200]>c[100]?200:100};
const pick=(g,t)=>{const c=g.players.filter(p=>p.team===t&&p.tr);if(!c.length)return null;let h=0;for(const ch of g.id)h=(h*31+ch.charCodeAt(0))>>>0;return c[h%c.length]};
const nz=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const champId=n=>{const k=nz(n);for(const id in NAMES)if(nz(id)===k||nz(NAMES[id])===k)return id;return String(n).replace(/[^A-Za-z0-9]/g,'')};
const NAMES={},LANES=['Top','Jungle','Middle','Bottom','Support'];
const draftUrl=g=>{
  const side=t=>{
    const slots=[null,null,null,null,null],rest=[];
    g.players.filter(p=>p.team===t).forEach(p=>{const i=RORD.indexOf(p.pos);if(i>=0&&!slots[i])slots[i]=p;else rest.push(p)});
    rest.forEach(p=>{const i=slots.indexOf(null);if(i>=0)slots[i]=p});
    return slots.map((p,i)=>p?{champion:NAMES[p.champ]||p.champ,image:p.champ,lane:LANES[i]}:null)};
  return 'https://team-draft.onrender.com/?draft='+encodeURIComponent(JSON.stringify({version:1,team1:side(100),team2:side(200)}))};
const dpmUrl=(g,t)=>{const p=pick(g,t);return p?'https://dpm.lol/'+encodeURIComponent(p.name)+'-'+encodeURIComponent(p.tag)+'?match='+g.id.split('_').pop():null};
const won=(g,sel)=>g.players.find(p=>p.team===ours(g,sel)).win;
function historyPage(D){  // pas « history » : masquerait window.history
  let sel='';
  const mine=p=>p.tr&&(!sel||pid(p).toLowerCase()===sel.toLowerCase());
  const chip=(t,G)=>{
    const w=G.filter(g=>won(g,sel)).length,wr=G.length?100*w/G.length:0;
    return '<div class="chip"><span>'+esc(t)+'</span><b class="'+(wr>50?'win':wr<50?'loss':'')+'">'+num(wr)+' %</b><small>'+w+'V – '+(G.length-w)+'D</small></div>'};
  const pie=(t,G)=>{
    const X=G.filter(g=>ours(g,sel)===t),n=X.length,w=X.filter(g=>won(g,sel)).length,wr=n?100*w/n:0,c=t===100?'blue':'red';
    return '<div class="chip pie"><div class="pl8" style="color:var(--'+c+')">'+(t===100?'Blue':'Red')+' side</div>'+
      '<div class="pc" style="--ring:var(--'+c+');background:'+(n?'conic-gradient(var(--win) 0 '+wr+'%,var(--red) '+wr+'% 100%)':'var(--line)')+'"><span class="'+(!n?'':wr>50?'win':wr<50?'loss':'')+'">'+(n?num(wr)+' %':'–')+'</span></div>'+
      '<div class="pn8">'+n+' partie'+(n>1?'s':'')+'</div><small>'+w+'V – '+(n-w)+'D</small></div>'};
  let VE={};   // Note Vanilla des parties du dossier (site/notes/equipe.json)
  const draw=()=>{
    const G=D.games.filter(g=>g.players.some(mine)||(!sel&&!g.players.some(p=>p.tr)));
    const qs=[...new Set(G.map(qn))];
    app.innerHTML='<h1>Historique</h1><div class="bar"><label>Joueur <select id="f"><option value="">Tous</option>'+D.tracked.map(t=>'<option'+(t===sel?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label><span>'+G.length+' partie(s)</span></div>'+
    (G.length?'<div class="top"><div class="left"><div class="chips">'+chip('Winrate équipe',G)+(qs.length>1?qs.map(q=>chip(q,G.filter(g=>qn(g)===q))).join(''):'')+'</div><img class="vnl" src="assets/vanilla.webp" alt="Vanilla Gaming"></div><div class="pies">'+pie(100,G)+pie(200,G)+'</div></div>'+
    G.map(g=>{
      const t=ours(g,sel),w=won(g,sel),us=g.players.filter(p=>p.team===t),op=g.players.filter(p=>p.team!==t),V=VE[g.id],ic=p=>vnFrame(vnOf(V,p),img(p.champ,36));
      return '<div class="g '+(w?'w':'l')+'" id="'+esc(g.id)+'"><div class="gh" tabindex="0"><span class="side '+(t===100?'b':'r')+'">'+(t===100?'Blue':'Red')+' side</span><b class="'+(w?'win':'loss')+'">'+(w?'Victoire':'Défaite')+'</b><span class="tm">'+us.map(ic).join('')+'<i>vs</i>'+op.map(ic).join('')+'</span><span class="meta">'+(g.replay?'<a class="ext rp" href="replay#'+esc(g.id)+'" onclick="event.stopPropagation()" title="Revoir la partie sur la carte">▶ Replay</a> · ':'')+esc(qn(g))+' · '+mmss(g.dur)+' · '+dt(g.date)+(dpmUrl(g,t)?' · <a class="ext" href="'+dpmUrl(g,t)+'" target="_blank" rel="noopener" onclick="event.stopPropagation()">dpm.lol ↗</a>':'')+' · <a class="ext" href="'+draftUrl(g)+'" target="_blank" rel="noopener" onclick="event.stopPropagation()">Draft ↗</a></span></div><div class="gd"></div></div>';
    }).join(''):'<p class="empty">Aucune partie pour le moment.</p>');
    $('#f').onchange=e=>{sel=e.target.value;draw()};
    app.querySelectorAll('.g').forEach(el=>{
      const open=()=>{const b=el.querySelector('.gd');if(!b.innerHTML){
        const g=D.games.find(x=>x.id===el.id),Hs=COLS.map(c=>heat(g.players.map(c[1])));
        const V=VE[g.id];
        b.innerHTML=team(g,100,Hs,V)+team(g,200,Hs,V)+'<p class="legend">Couleurs : rouge = plus bas, bleu = plus haut de la partie, doré = meilleur des 10 joueurs.'+
          (V?' <b>Note</b> : Note Vanilla sur 100 (61 = attendu pour ce champion, à ce poste, dans cette situation) ; clique dessus pour voir d’où elle vient. Cadre doré : MVP, meilleure note de l’équipe gagnante ; cadre bleu : ACE, meilleure note de l’équipe perdante.':'')+'</p>'+chart(g);
        b.querySelectorAll('.vn-btn').forEach(btn=>btn.onclick=e=>{
          e.stopPropagation();
          const tr=btn.closest('tr'),row=tr.nextElementSibling,open=row.hidden;
          row.hidden=!open;btn.setAttribute('aria-expanded',open);tr.classList.toggle('vn-on',open);
          if(!open||row.firstElementChild.innerHTML)return;
          const j=vnOf(V,g.players.filter(x=>x.team===+btn.dataset.t)[+btn.dataset.i]),put=F=>row.firstElementChild.innerHTML=vnWhy(j,F);
          put(null);getProfil().then(put).catch(()=>{});   // poids par poste : profil.json
        });}
        el.classList.toggle('open')};
      const h=el.querySelector('.gh');h.onclick=open;h.onkeydown=e=>{if(e.target===h&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open()}};
    });
  };
  const go=()=>{draw();const id=decodeURIComponent(location.hash.slice(1)),el=id&&document.getElementById(id);
    if(el){el.querySelector('.gh').click();el.scrollIntoView()}};
  getJson('notes/equipe.json').then(x=>{VE=x}).catch(e=>console.error(e)).finally(go);
}

// Visualiseur de parties : replay/index.html (viewer porté de visu_lol) dans une iframe, données /replay_api
function replayPage(D){
  const G=D.games.filter(g=>g.replay),nm=c=>esc(NAMES[c]||c);
  const mine=new Set((D.tracked||[]).map(l=>l.split('#')[0].toLowerCase()));
  rcIndex().then(X=>{
  // parties : visualiseur minute par minute (dossier games/) et/ou récap tiré du replay du client (rc/)
  const by={};G.forEach(g=>by[g.id]={id:g.id,tl:g,date:+new Date(g.date)});
  ((X&&X.games)||[]).forEach(r=>{const id='EUW1_'+r.id;(by[id]??={id,date:+new Date(r.date)}).rc=r});
  const L=Object.values(by).sort((a,b)=>b.date-a.date);
  if(!L.length){app.innerHTML='<h1>Replay</h1><p class="empty">Aucune partie rejouable pour le moment.</p>';return}
  const label=e=>{if(e.tl){const g=e.tl,t=ours(g,''),us=g.players.filter(p=>p.team===t),op=g.players.filter(p=>p.team!==t);
      return dt(g.date)+' · '+qn(g)+' · '+(won(g,'')?'Victoire':'Défaite')+' · '+mmss(g.dur)+' · '+us.map(p=>nm(p.champ)).join(', ')+' vs '+op.map(p=>nm(p.champ)).join(', ')}
    const r=e.rc,me=r.players.find(p=>mine.has(p.name.toLowerCase()))||r.players[0],us=r.players.filter(p=>p.team===me.team),op=r.players.filter(p=>p.team!==me.team);
    return dt(r.date)+' · '+(QN[r.queue]||r.queue)+' · '+(me.win?'Victoire':'Défaite')+' · '+mmss(r.length)+' · '+us.map(p=>rcChamp(p.champ)).join(', ')+' vs '+op.map(p=>rcChamp(p.champ)).join(', ')};
  const cur=()=>{const id=decodeURIComponent(location.hash.slice(1).split('&')[0]);return L.find(e=>e.id===id)||L.find(e=>e.tl)||L[0]};
  let e=cur();
  // liste : seulement les parties du dossier (page Historique) ; une partie « récap seul » (SoloQ / Flex, ouverte depuis
  // un lien du profil joueur) n'y apparaît que lorsqu'elle est affichée
  const opts=()=>L.filter(x=>x.tl||x===e).map(x=>'<option value="'+esc(x.id)+'">'+label(x)+(x.tl?'':' (récap seul)')+'</option>').join('');
  app.innerHTML='<h1>Replay</h1><div class="bar"><label>Partie <select id="rg"></select></label><span id="rl"></span></div>'+
    '<div id="rtl"><iframe class="replay" id="rf" title="Replay de la partie" allow="fullscreen"></iframe>'+
    '<p class="legend">Raccourcis (clique d’abord sur le replay) : <b>Espace</b> lecture / pause · <b>← →</b> ±15 s · <b>Début / Fin</b> · <b>1…6</b> vitesse 1× à 80×. '+
    'Positions interpolées entre les relevés de la timeline (une par minute), retours à la base déduits des achats.</p></div><div id="rtn"></div>'+
    '<section id="rcsec"><h2>Récap de la partie</h2><div class="bar"><label>Vu par <select id="rcpl"></select></label><span class="legend">Tiré du replay du client : positions à la seconde près.</span></div><div id="rcr"></div></section>';
  const sel=$('#rg'),fr=$('#rf');
  const show=hash=>{
    e=L.find(x=>x.id===hash.split('&')[0])||e;sel.innerHTML=opts();sel.value=e.id;
    if(e.tl){const g=e.tl,t=ours(g,'');
      $('#rl').innerHTML='<span class="side '+(t===100?'b':'r')+'">'+(t===100?'Blue':'Red')+' side</span> <b class="'+(won(g,'')?'win':'loss')+'">'+(won(g,'')?'Victoire':'Défaite')+'</b> · <a class="ext" href="./#'+esc(g.id)+'">Stats de la partie ↗</a>';
      $('#rtl').hidden=false;$('#rtn').innerHTML='';if(!fr.src.endsWith('#'+hash))fr.src='replay/index.html#'+hash}
    else{const r=e.rc,me=r.players.find(p=>mine.has(p.name.toLowerCase()))||r.players[0];
      $('#rl').innerHTML='<span class="side '+(me.team===100?'b':'r')+'">'+(me.team===100?'Blue':'Red')+' side</span> <b class="'+(me.win?'win':'loss')+'">'+(me.win?'Victoire':'Défaite')+'</b>';
      $('#rtl').hidden=true;fr.removeAttribute('src');$('#rtn').innerHTML='<p class="legend">Pas de replay minute par minute pour cette partie : récap seul.</p>'}
    const sec=$('#rcsec');sec.hidden=!e.rc;
    if(e.rc){const ps=e.rc.players.filter(p=>mine.has(p.name.toLowerCase())),pl=$('#rcpl'),keep=pl.value;
      pl.innerHTML=(ps.length?ps:e.rc.players).map(p=>'<option value="'+esc(p.name)+'">'+esc(p.name)+' · '+rcChamp(p.champ)+'</option>').join('');
      if([...pl.options].some(o=>o.value===keep))pl.value=keep;
      const go=()=>rcRecap($('#rcr'),e.rc.id,pl.value);pl.onchange=go;go()}};
  const h0=location.hash.slice(1);show(h0&&h0.split('&')[0]===e.id?h0:e.id);
  sel.onchange=()=>{history.replaceState(null,'','#'+sel.value);show(sel.value)};
  addEventListener('hashchange',()=>show(location.hash.slice(1)||(L.find(x=>x.tl)||L[0]).id));
  fr.onload=()=>fr.focus();
  })
}

// Tableau de champions triable (clic sur un en-tête). st = {key,dir} conservé entre les rendus
function ctable(host,L,st,cols){
  const H={};cols.slice(1).forEach(c=>H[c[0]]=heat(L.map(o=>o[c[0]])));
  const R=[...L].sort((a,b)=>st.key==='c'?a.c.localeCompare(b.c)*st.dir:st.dir*((b[st.key]??-1e9)-(a[st.key]??-1e9))*-1);
  const arrow=k=>k===st.key?(st.dir<0?' ▾':' ▴'):'';
  host.innerHTML='<div class="scroll"><table><thead><tr><th class="s'+(st.key==='c'?' cur':'')+'" data-k="c">Champion'+arrow('c')+'</th>'+cols.map(c=>'<th class="s'+(c[0]===st.key?' cur':'')+'" data-k="'+c[0]+'">'+c[1]+arrow(c[0])+'</th>').join('')+'</tr></thead><tbody>'+
  R.map(o=>'<tr><td><span class="cell">'+img(o.c,28)+'<span>'+esc(o.c)+'</span></span></td>'+cols.map(c=>'<td style="'+(c[0]==='n'?'':H[c[0]](o[c[0]]))+'">'+fs(o[c[0]],c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  host.querySelectorAll('th.s').forEach(th=>{
    const go=()=>{const k=th.dataset.k;if(k===st.key)st.dir=-st.dir;else{st.key=k;st.dir=k==='c'?1:-1}ctable(host,L,st,cols)};
    th.tabIndex=0;th.onclick=go;th.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}};
  });
}

function champions(D){
  const cnt={};D.rows.forEach(r=>cnt[r.pos]=(cnt[r.pos]||0)+1);
  const oi=r=>RORD.indexOf(r)<0?9:RORD.indexOf(r);
  const roles=Object.keys(cnt).sort((a,b)=>oi(a)-oi(b));
  if(!roles.length){app.innerHTML='<p class="empty">Aucune donnée pour l’instant.</p>';return}
  let role=[...roles].sort((a,b)=>cnt[b]-cnt[a])[0],pl='',min=1;const st={key:'n',dir:-1};
  const cols=[['n','Parties',0],['wr','Victoires %',0],...S];
  const draw=()=>{
    const PL=D.tracked.filter(t=>{const R=D.roles[t];return !R||!R.length||R.includes(role)});
    if(pl&&!PL.includes(pl))pl='';
    const m={};D.rows.filter(r=>r.pos===role&&(!pl||r.p===pl)).forEach(r=>(m[r.champ]??=[]).push(r));
    const L=Object.entries(m).map(([c,x])=>({c,...summ(x)})).filter(o=>o.n>=min);
    app.innerHTML='<h1>Champions</h1><div class="bar"><label>Rôle <select id="r">'+roles.map(r=>'<option value="'+r+'"'+(r===role?' selected':'')+'>'+roleName(r)+'</option>').join('')+'</select></label>'+
    '<label>Joueur <select id="p"><option value="">Tous les joueurs</option>'+PL.map(t=>'<option'+(t===pl?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'+
    '<label>Parties minimum <input id="m" type="number" min="1" value="'+min+'" style="width:64px"></label></div>'+
    (L.length?'<div id="ct"></div><p class="legend">Moyennes par champion pour le rôle choisi. Clique sur un en-tête pour trier. Couleurs : rouge = plus bas, bleu = plus haut, doré = meilleur du tableau. Les stats @15 ne comptent que les parties de 15 min ou plus avec timeline.</p>':'<p class="empty">Aucun champion pour ce filtre.</p>');
    $('#r').onchange=e=>{role=e.target.value;draw()};
    $('#p').onchange=e=>{pl=e.target.value;draw()};
    $('#m').onchange=e=>{min=Math.max(1,+e.target.value||1);draw()};
    if(L.length)ctable($('#ct'),L,st,cols);
  };draw();
}

// Champions affrontés : stats cumulées des adversaires (parties où au moins un joueur suivi a joué)
function opponents(D){
  const rows=[];
  D.games.forEach(g=>{
    if(!g.players.some(p=>p.tr))return;
    const t=ours(g,''),w=won(g,'');
    g.players.filter(p=>p.team!==t).forEach(p=>rows.push({c:p.champ,pos:p.pos,win:w,k:p.k,d:p.d,a:p.a,...p.s}));
  });
  if(!rows.length){app.innerHTML='<h1>Adversaires</h1><p class="empty">Aucune partie pour l’instant.</p>';return}
  const roles=RORD.filter(r=>rows.some(x=>x.pos===r));
  let role='',min=1;const st={key:'n',dir:-1};
  const cols=[['n','Parties',0],['wr','Nos victoires %',0],...S];
  const draw=()=>{
    const m={};rows.filter(r=>!role||r.pos===role).forEach(r=>(m[r.c]??=[]).push(r));
    const L=Object.entries(m).map(([c,x])=>({c,...summ(x)})).filter(o=>o.n>=min);
    app.innerHTML='<h1>Adversaires</h1><div class="bar"><label>Rôle <select id="r"><option value="">Tous (ALL)</option>'+roles.map(r=>'<option value="'+r+'"'+(r===role?' selected':'')+'>'+ROLES[r]+'</option>').join('')+'</select></label>'+
    '<label>Parties minimum <input id="m" type="number" min="1" value="'+min+'" style="width:64px"></label><span>'+L.length+' champion(s)</span></div>'+
    (L.length?'<div id="ct"></div><p class="legend">Champions affrontés. « Nos victoires % » = notre winrate contre ce champion ; les autres colonnes sont les moyennes du champion adverse. Clique sur un en-tête pour trier. Rouge = plus bas, bleu = plus haut, doré = meilleur du tableau.</p>':'<p class="empty">Aucun champion pour ce filtre.</p>');
    $('#r').onchange=e=>{role=e.target.value;draw()};
    $('#m').onchange=e=>{min=Math.max(1,+e.target.value||1);draw()};
    if(L.length)ctable($('#ct'),L,st,cols);
  };draw();
}

function playerRecords(D,R,p,qOf){
  if(!R.length)return '';
  const best=(fn,filter=()=>true)=>{
    const L=R.filter(r=>filter(r)&&fn(r)!=null);
    return L.length?L.reduce((a,b)=>fn(b)>fn(a)?b:a):null;
  };
  const fmtDate=d=>d?new Date(d).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}):'';
  const sub=r=>{
    if(!r)return '';
    const g=(D.games||[]).find(x=>x.id===r.game);
    const q=g?qn(g):(qOf&&qOf(r))||'';
    // partie du dossier -> historique du site ; partie SoloQ / Flex -> dpm.lol
    const [nm,tg]=(p||'').split('#');
    const href=g?'./#'+esc(r.game):'https://dpm.lol/'+encodeURIComponent(nm)+'-'+encodeURIComponent(tg||'')+'?match='+String(r.game).split('_').pop();
    return '<a class="rec-sub" href="'+href+'"'+(g?'':' target="_blank" rel="noopener"')+'>'+img(r.champ,18,1)+'<span>'+esc(NAMES[r.champ]||r.champ)+(q?' · '+esc(q):'')+(r.date?' · '+fmtDate(r.date):'')+'</span></a>';
  };
  const cards=[
    {t:'Plus de kills',r:best(r=>r.k),v:r=>num(r.k)},
    {t:'Plus d’assists',r:best(r=>r.a),v:r=>num(r.a)},
    {t:'Meilleur KDA',r:best(r=>r.kda),v:r=>num(r.kda,1)+' · '+r.k+'/'+r.d+'/'+r.a},
    {t:'Plus gros écart d’or @15',r:best(r=>r.gd15,r=>r.gd15!=null),v:r=>num(r.gd15,0,1)}
  ].filter(c=>c.r);
  if(!cards.length)return '';
  return '<section class="prec"><h2>Ses records personnels</h2><div class="prec-grid">'+
    cards.map(c=>'<div class="prec-card"><small>'+c.t+'</small><b>'+c.v(c.r)+'</b>'+sub(c.r)+'</div>').join('')+
    '</div></section>';
}

// ---------- notes DPM.LOL (enregistrées dans le cache par python dpm_notes.py) ----------
const dpmc=v=>v>=70?'var(--win)':v>=55?'var(--blue)':v>=40?'var(--gold)':'var(--red)';
const dpmPlace=p=>p==null||p===''?'':p==='MVP'||p==='ACE'?p:(+p===1?'1er':p+'e');
const dpmHref=(p,id)=>{const [nm,tg]=(p||'').split('#');return 'https://dpm.lol/'+encodeURIComponent(nm)+'-'+encodeURIComponent(tg||'')+'?match='+String(id).split('_').pop()};
function dpmTile(N){
  if(!N.length)return '';
  const avg=N.reduce((a,r)=>a+r.dpm_score,0)/N.length,cnt=t=>N.filter(r=>r.dpm_place===t).length;
  return '<div class="st" title="Moyenne des notes DPM.LOL de ses parties SoloQ / Flex notées à ce rôle"><small>Note DPM</small><b style="color:'+dpmc(avg)+'">'+num(avg)+'</b><small>'+N.length+' partie'+(N.length>1?'s':'')+' · '+cnt('MVP')+' MVP · '+cnt('ACE')+' ACE</small></div>';
}
// un champion par ligne, sur les parties notées (k = nom du champ de la note)
// k15 : Vanilla, moyennes avant et après 15 min à la place de la note max et min
function champNotes(host,N,k,k15){
  const m={};N.forEach(r=>(m[r.champ]??=[]).push(r));
  const C=Object.entries(m).map(([c,x])=>{const sc=x.map(r=>r[k]),t=k=>x.reduce((a,r)=>a+r[k],0);
    return {c,n:x.length,wr:100*x.filter(r=>r.win).length/x.length,kda:(t('k')+t('a'))/Math.max(1,t('d')),
      avg:sc.reduce((a,b)=>a+b,0)/sc.length,max:Math.max(...sc),min:Math.min(...sc),...k15&&{avant:vnMean(x,'vn_15'),apres:vnMean(x,'vn_apres')}}});
  ctable(host,C,{key:'n',dir:-1},[['n','Parties',0],['wr','Victoires %',0],['kda','KDA moyen',2],['avg','Note moyenne',0],
    ...k15?[['avant','Avant 15 min',0],['apres','Après 15 min',0]]:[['max','Note max',0],['min','Note min',0]]]);
}
function dpmNotes(host,N,p,role,qOf){
  if(!host)return;
  if(!N.length){host.innerHTML='<p class="empty">Aucune partie SoloQ / Flex notée par dpm.lol en '+roleName(role)+' pour l’instant.</p>';return}
  // en haut : un champion par ligne (sur les parties notées) ; en dessous : la liste des parties
  host.innerHTML='<section class="dpmn"><h2>Par champion <small>parties notées par dpm.lol en '+roleName(role)+'</small></h2><div class="dpm-champs"></div></section><div class="dpm-games"></div>';
  champNotes(host.querySelector('.dpm-champs'),N,'dpm_score');
  const box=host.querySelector('.dpm-games');
  let all=false;
  const draw=()=>{
    const L=all?N:N.slice(0,15);
    box.innerHTML='<section class="dpmn"><h2>Notes DPM.LOL <small>'+N.length+' partie'+(N.length>1?'s':'')+' notée'+(N.length>1?'s':'')+' en '+roleName(role)+'</small></h2>'+
      '<div class="scroll"><table><thead><tr><th>Date</th><th>File</th><th>Champion</th><th>K / D / A</th><th>Résultat</th><th>Note</th><th>Place</th></tr></thead><tbody>'+
      L.map(r=>'<tr><td>'+new Date(r.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})+'</td><td>'+esc(qOf(r).replace('Classée ',''))+'</td>'+
        '<td><a class="cell" href="'+dpmHref(p,r.game)+'" target="_blank" rel="noopener" title="Voir sur dpm.lol">'+img(r.champ,24)+'<span>'+cname(r.champ)+'</span></a></td>'+
        '<td>'+r.k+' / '+r.d+' / '+r.a+'</td><td class="'+(r.win?'win':'loss')+'">'+(r.win?'Victoire':'Défaite')+'</td>'+
        '<td><b class="dpm-score" style="--c:'+dpmc(r.dpm_score)+'">'+num(r.dpm_score)+'</b></td>'+
        '<td>'+(r.dpm_place==='MVP'||r.dpm_place==='ACE'?'<span class="dpm-tag">'+r.dpm_place+'</span>':dpmPlace(r.dpm_place))+'</td></tr>').join('')+
      '</tbody></table></div>'+
      (N.length>15?'<p><button class="dpm-more">'+(all?'Voir moins':'Voir les '+N.length+' parties')+'</button></p>':'')+
      '<p class="legend">Note sur 100 donnée par dpm.lol à chaque partie, et place parmi les 10 joueurs (MVP : meilleur de l’équipe gagnante, ACE : meilleur de l’équipe perdante).</p></section>';
    const b=box.querySelector('.dpm-more');if(b)b.onclick=()=>{all=!all;draw()};
  };draw();
}

// ---------- Note Vanilla (site/notes/, écrit par python notes_site.py) ----------
// choix DPM / Vanilla : gardé d'une page à l'autre, pour tous les joueurs
const noteMode=()=>{try{return localStorage.getItem('note')==='vanilla'?'vanilla':'dpm'}catch(_){return 'dpm'}};
const saveNoteMode=m=>{try{localStorage.setItem('note',m)}catch(_){}};
let VNIDX=null;const VNGAME={};  // chargés une seule fois : index.json au premier passage en Vanilla, une partie à son ouverture
const getJson=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u+' : '+r.status);return r.json()});
const vnIndex=()=>VNIDX??=getJson('notes/index.json').catch(e=>{VNIDX=null;throw e});
const vnGame=id=>VNGAME[id]??=getJson('notes/parties/'+encodeURIComponent(id)+'.json').catch(e=>{delete VNGAME[id];throw e});
// ordre des valeurs de index.json. La note affichée (vn) est la note v3 ; avant / après 15 min restent ceux de l'ancienne note
const VNK=['old_vn','old_rel','vn_15','vn_apres','old_place','vn','vn_rel','vn_place','v3_axes','vn_mvp'];
// notes affichées = 100 × (percentile / 100) ^ 0,72 (notes_site.py, shown) : 61 = attendu. Mêmes seuils que la note DPM (dpmc),
// pour une partie comme pour une moyenne : vert dès 70 (devant 61 % des parties comparables), rouge sous 40 (les 28 % les plus basses)
const vnColor=v=>{v=Math.round(v);return v>=70?'var(--win)':v>=55?'var(--blue)':v>=40?'var(--gold)':'var(--red)'};
const vnc=v=>v==null?'var(--mute)':vnColor(v),vnAvgC=vnc;
const vnRelC=v=>Math.abs(v||0)<.5?'var(--mute)':v>0?'var(--win)':'var(--red)';
const vnRel=v=>v==null?'–':(Math.abs(v)<.5?'':v>0?'+':'−')+Math.round(Math.abs(v));
const vnBadge=v=>v==null?'–':'<b class="dpm-score" style="--c:'+vnc(v)+'">'+num(v)+'</b>';
const vnPlace=n=>n===1?'<span class="dpm-tag" title="Meilleur joueur de la partie">1er</span>':n+'e';
const vnMean=(N,k)=>{const v=N.map(r=>r[k]).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
const plural=(n,w)=>n+' '+w.split(' ').map(x=>x+(n>1?'s':'')).join(' ');
function vnTile(N){
  const avg=vnMean(N,'vn'),cnt=t=>N.filter(r=>r.vn_mvp===t).length;
  return '<div class="st" title="Moyenne de la Note Vanilla de ses parties SoloQ / Flex notées à ce rôle (61 = attendu). MVP : meilleure note de l’équipe gagnante, ACE : de l’équipe perdante."><small>Note Vanilla</small><b style="color:'+vnAvgC(avg)+'">'+num(avg)+'</b><small>'+(N.length?plural(N.length,'partie')+' · '+cnt('MVP')+' MVP · '+cnt('ACE')+' ACE':'aucune partie notée')+'</small></div>';
}
// les 10 joueurs d'une partie ; site/notes/parties/ les range déjà par équipe, de Top à Support
function vnDetail(g,p){
  return '<table class="vn-ten"><thead><tr><th>Joueur</th><th>K / D / A</th><th>Avant 15</th><th>Après 15</th><th>Note</th><th>Rel<span class="vn-l">ative</span></th><th>Place</th></tr></thead>'+[100,200].map(t=>{
    const T=g.joueurs.filter(j=>j.team===t);
    return '<tbody><tr class="vn-team"><th colspan="7" scope="rowgroup"><b style="color:var(--'+(t===100?'blue':'red')+')">'+(t===100?'Blue side':'Red side')+'</b> · <span class="'+(T[0].win?'win':'loss')+'">'+(T[0].win?'Victoire':'Défaite')+'</span></th></tr>'+
    T.map(j=>'<tr class="'+(j.nom===p?'tr':'')+(j.place_v3===1?' vn-best':'')+'"><td><span class="cell">'+img(j.champ,28)+'<span class="vn-who"><span>'+(j.nom?who(j.nom):'–')+'</span><small>'+cname(j.champ)+' · '+roleName(j.pos)+'</small></span></span></td>'+
      '<td>'+j.k+' / '+j.d+' / '+j.a+'</td><td>'+num(j.note_15)+'</td><td>'+num(j.note_apres_15)+'</td>'+
      '<td class="vn-c">'+(j.note_v3!=null?'<button class="vn-btn" data-j="'+g.joueurs.indexOf(j)+'" aria-expanded="false" title="Voir d’où vient cette note">'+vnBadge(j.note_v3)+'<span class="vn-car" aria-hidden="true">▾</span></button>':'–')+'</td>'+
      '<td style="color:'+vnRelC(j.note_v3_relative)+'">'+vnRel(j.note_v3_relative)+'</td><td>'+vnPlace(j.place_v3)+'</td></tr>'+
      (j.note_v3!=null?'<tr class="vn-why" hidden><td colspan="7"></td></tr>':'')).join('')+'</tbody>'}).join('')+
    '</table><p class="legend">Partie de '+mmss(g.duree_s)+'. Ligne surlignée : '+esc(p.split('#')[0])+'. Cadre doré : meilleur joueur de la partie. Clique sur une note pour voir d’où elle vient.'+(g.joueurs.some(j=>j.note_apres_15==null)?' Moins de 18 min : pas de note après 15 min.':'')+'</p>';
}
// boutons « d'où vient la note » d'un tableau des 10 joueurs (vnDetail) ; celui du joueur p s'ouvre tout seul
function vnWhyWire(cell,g,p){
  cell.querySelectorAll('.vn-btn').forEach(btn=>{
    btn.onclick=e=>{
      e.stopPropagation();
      const tr=btn.closest('tr'),row=tr.nextElementSibling,open=row.hidden;
      row.hidden=!open;btn.setAttribute('aria-expanded',open);tr.classList.toggle('vn-on',open);
      if(!open||row.firstElementChild.innerHTML)return;
      const j=g.joueurs[+btn.dataset.j],put=F=>row.firstElementChild.innerHTML=vnWhy(j,F);
      put(null);getProfil().then(put).catch(()=>{});   // poids par poste : profil.json
    };
    if(g.joueurs[+btn.dataset.j].nom===p)btn.click();
  });
}
// A = toutes ses parties SoloQ / Flex au rôle, la plus récente d'abord ; N = celles qui ont une note
function vnNotes(host,A,N,idx,p,role,qOf){
  if(!A.length){host.innerHTML='<p class="empty">Aucune partie SoloQ / Flex en '+roleName(role)+' cette saison.</p>';return}
  const card=(t,k,tip,rel)=>{const v=vnMean(N,k);return '<div class="prec-card" title="'+tip+'"><small>'+t+'</small><b style="color:'+(rel?vnRelC(v):vnAvgC(v))+'">'+(rel?vnRel(v):num(v))+'</b></div>'};
  host.innerHTML='<section class="dpmn"><h2>Note Vanilla <small>'+(N.length?'moyennes sur '+plural(N.length,'partie notée'):'aucune partie notée')+' en '+roleName(role)+'</small></h2><div class="prec-grid">'+
    card('Note globale','vn','Toute la partie')+card('Note relative','vn_rel','Note globale moins la moyenne de ses 4 alliés',1)+
    card('Avant 15 min','vn_15','Les 15 premières minutes')+card('Après 15 min','vn_apres','Ce qu’il fait ensuite, vu sa situation à 15 min')+'</div></section>'+
    (N.length?'<section class="dpmn"><h2>Par champion <small>parties notées en '+roleName(role)+'</small></h2><div class="vn-champs"></div></section>':'')+'<div class="vn-games"></div>';
  if(N.length)champNotes(host.querySelector('.vn-champs'),N,'vn',1);
  const box=host.querySelector('.vn-games');
  let all=false;
  const draw=()=>{
    const L=all?A:A.slice(0,15);
    box.innerHTML='<section class="dpmn"><h2>Parties <small>'+A.length+' en '+roleName(role)+(N.length?', dont '+plural(N.length,'notée'):'')+'</small></h2>'+
      '<div class="scroll"><table class="vn-list"><thead><tr><th>Date</th><th>File</th><th>Champ<span class="vn-l">ion</span></th><th>K / D / A</th><th>Rés<span class="vn-l">ultat</span></th><th>Note</th><th>Rel<span class="vn-l">ative</span></th><th>Place</th></tr></thead><tbody>'+
      L.map((r,i)=>{const day=new Date(r.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}),ok=r.vn!=null,why=idx.non_notees[r.game];
        return '<tr class="vn-row"'+(ok?' data-i="'+i+'"':'')+'><td>'+(ok?'<button class="vn-open" aria-expanded="false" aria-controls="vn'+i+'" aria-label="Les 10 joueurs de la partie du '+day+'">▸</button>':'<span class="vn-open"></span>')+day+'</td>'+
        '<td>'+(qOf(r)==='Classée flex'?'flex':'solo<span class="vn-l">/duo</span>')+'</td><td><span class="cell">'+img(r.champ,24)+'<span class="vn-l">'+cname(r.champ)+'</span></span></td>'+
        '<td>'+r.k+' / '+r.d+' / '+r.a+'</td><td class="'+(r.win?'win':'loss')+'">'+(r.win?'V<span class="vn-l">ictoire</span>':'D<span class="vn-l">éfaite</span>')+'</td>'+
        (ok?'<td>'+vnBadge(r.vn)+'</td><td style="color:'+vnRelC(r.vn_rel)+'">'+vnRel(r.vn_rel)+'</td><td>'+vnPlace(r.vn_place)+'</td>'
          :why?'<td colspan="3" class="vn-none">– <small>'+esc(why)+'</small></td>':'<td class="vn-none">–</td>'.repeat(3))+'</tr>'+
        (ok?'<tr class="vn-det" id="vn'+i+'" hidden><td colspan="8"></td></tr>':'')}).join('')+
      '</tbody></table></div>'+
      (A.length>15?'<p><button class="dpm-more">'+(all?'Voir moins':'Voir les '+A.length+' parties')+'</button></p>':'')+
      '<p class="legend">Notes sur 100, où 61 = ce qu’on attend de ce champion, à ce poste, dans cette situation (joueurs Émeraude+) ; 50 = mieux que 38 % des parties comparables, 90 = mieux que 86 %. <b>Note</b> : toute la partie (Note Vanilla). <b>Relative</b> : la note moins la moyenne de ses 4 alliés. <b>Avant 15</b> : les 15 premières minutes. <b>Après 15</b> : la suite, vu sa situation à 15 min (« – » si la partie dure moins de 18 min). <b>Place</b> : rang parmi les 10 joueurs selon la Note.<br>'+
      'Couleurs, comme pour la note DPM : vert dès 70, bleu dès 55, or dès 40, rouge en dessous. Attentes mesurées sur le patch '+esc(idx.modele)+' : notes moins précises sur les autres patchs.</p></section>';
    box.querySelectorAll('tr[data-i]').forEach(tr=>tr.onclick=()=>{
      const b=tr.querySelector('button'),det=tr.nextElementSibling,cell=det.firstElementChild,open=det.hidden,id=L[tr.dataset.i].game;
      det.hidden=!open;b.setAttribute('aria-expanded',open);tr.classList.toggle('open',open);
      if(!open||cell.querySelector('table'))return;
      cell.innerHTML='<p class="legend">Chargement…</p>';
      vnGame(id).then(g=>{cell.innerHTML=vnDetail(g,p);vnWhyWire(cell,g,p)}).catch(e=>{console.error(e);cell.innerHTML='<p class="legend">Détail de la partie indisponible : referme puis rouvre la ligne pour réessayer.</p>'});
    });
    const b=box.querySelector('.dpm-more');if(b)b.onclick=()=>{all=!all;draw()};
  };draw();
}
// switch « Note DPM / Note Vanilla » : change la tuile et l'onglet Historique sans recharger la page
function noteSwitch(D,p,role,DN,qOf){
  const sw=$('#nsw'),tile=$('#ntile'),host=$('#dpmn');
  const A=[...srcRows(D,p,role,'soloq'),...srcRows(D,p,role,'flex')].sort((a,b)=>b.date-a.date);
  let lastVn='';
  const draw=()=>{
    const mode=noteMode();
    sw.querySelectorAll('button').forEach(b=>{const on=b.dataset.n===mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    $('.hero').classList.toggle('vnm',mode==='vanilla');
    // tuile Vanilla déjà vue : gardée dessous, invisible, pour que la tuile ait la même largeur dans les deux modes
    if(mode==='dpm'){tile.innerHTML=lastVn?'<div class="ntwo">'+dpmTile(DN)+lastVn+'</div>':dpmTile(DN);dpmNotes(host,DN,p,role,qOf);return}
    vnIndex().then(idx=>{
      if(noteMode()!=='vanilla')return;
      const mine=idx.joueurs[p]||{},all=A.map(r=>mine[r.game]?{...r,...Object.fromEntries(VNK.map((k,i)=>[k,mine[r.game][i]]))}:r),N=all.filter(r=>r.vn!=null);
      // la tuile DPM reste dessous, invisible : même largeur dans les deux modes, le switch ne bouge pas
      lastVn=vnTile(N);tile.innerHTML='<div class="ntwo">'+lastVn+dpmTile(DN)+'</div>';vnNotes(host,all,N,idx,p,role,qOf);
    }).catch(e=>{console.error(e);if(noteMode()!=='vanilla')return;
      tile.innerHTML=vnTile([]);host.innerHTML='<p class="empty">Notes Vanilla momentanément indisponibles.</p>'});
  };
  sw.querySelectorAll('button').forEach(b=>b.onclick=()=>{saveNoteMode(b.dataset.n);draw()});
  draw();
}

const TEAM={name:'Vanilla Gaming',logo:'assets/vanilla.webp'};
const FR='<svg viewBox="0 0 3 2" width="22" height="15" style="border-radius:2px;vertical-align:middle"><rect width="1" height="2" fill="#0055a4"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#ef4135"/></svg>';

const EM_BADGES = {
  kda:          [null,            'Mauvais Kda',    'Bon Kda',            'Upset'],
  kp:           ['Rage Splitter', 'Isolé',          'Sociable',           'Membre de la secte'],
  fb_pct:       [null,            null,           'Warwick',            'Jankos'],
  solo_kills:   [null,            null,             'Maitre du 1v1',      'Ruler'],
  dpm:          ['Pacifiste',     'Économe en sorts','Artillerie lourde', 'Viper'],
  dmg_per_gold: ['Fils à papa',   null,             'Efficace',           'Gumayusi'],
  dmg_share:    ['Invisible',     'Timide',         'Menace',             '1v9'],
  gpm:          ['2008',          'Récession',      'Mozart de la finance','Banque centrale'],
  csd15:        ['Bad Laner',     'difficult lane', 'easy lane',          'Good Laner'],
  cspm:         ['No Farm',       'Fizz',           'Karthus',            'Stardew Valley'],
  vspm:         ['Lee sin',       'Lunettes',        'Bonne vision',       'Teemo']
};

function getRankedQueueRows(D, p, role, kind) {
  const byPlayer = D?.ranked?.[p];
  if (!byPlayer || typeof byPlayer !== 'object') return [];

  const entryKey = Object.keys(byPlayer).find(k => {
    const lk = k.toLowerCase();
    return kind === 'solo'
      ? (lk.includes('solo') && !lk.includes('flex'))
      : lk.includes('flex');
  });

  const rows = entryKey ? (byPlayer[entryKey]?.rows || []) : [];
  if (!role || role === 'all') return rows;

  const hasRole = rows.some(r => r && (r.role || r.pos || r.position));
  if (!hasRole) return rows;

  return rows.filter(r => (r.role || r.pos || r.position) === role);
}

function weightedStatMean(D, p, role, R, k) {
  const soloRows = getRankedQueueRows(D, p, role, 'solo');
  const flexRows = getRankedQueueRows(D, p, role, 'flex');
  const minGames = 10;
  const soloWeight   = (soloRows?.length || 0) >= minGames ? 3 : 0;
  const flexWeight   = (flexRows?.length || 0) >= minGames ? 1 : 0;
  const dossierWeight = (R?.length || 0) >= minGames ? 3 : 0;
  const parts = [
    { val: mean(soloRows, k), w: soloWeight },
    { val: mean(flexRows, k), w: flexWeight },
    { val: mean(R, k),        w: dossierWeight }
  ].filter(x => x.val != null && !isNaN(x.val));

  if (!parts.length) return null;
  const wSum = parts.reduce((acc, x) => acc + x.w, 0);
  return parts.reduce((acc, x) => acc + x.val * x.w, 0) / wSum;
}

function emeraldBadges(D, p, role, R){
  const emRanks = BENCH[role]?.ranks?.Emerald || {};
  const items = [];

  Object.entries(EM_BADGES).forEach(([k, tiers])=>{
    const val = weightedStatMean(D, p, role, R, k);
    const em = emRanks[k];
    if (val == null || isNaN(val) || em == null || isNaN(em)) return;

    const [mn, mx] = bounds(D, role, 'dossier', k);
    if (mx == null || mn == null || mx === mn) return;

    const toPct = v => Math.min(100, Math.max(0, ((v - mn) / (mx - mn)) * 100));
    const pVal = toPct(val);
    const pEm  = toPct(em);
    const delta = pVal - pEm; // distance en points sur l'axe 0-100 du graphe

    let idx = -1, tone = '';
    if (delta <= -30)      { idx = 0; tone = 'low'; }
    else if (delta <= -15) { idx = 1; tone = 'low'; }
    else if (delta >= 30)  { idx = 3; tone = 'high'; }
    else if (delta >= 10)  { idx = 2; tone = 'high'; }

    if (idx < 0) return;
    const label = tiers[idx];
    if (!label || label === 'None') return;

    const vFmt  = num(val, rdec(k));
    const emFmt = num(em, rdec(k));
    const dFmt  = (delta >= 0 ? '+' : '') + Math.round(delta) + ' pts sur le graphe';
    const reason = `${RLAB[k]} pondéré à ${vFmt} (${dFmt} vs Émeraude à ${emFmt}).`;

    items.push({ label, tone, reason });
  });

  if (!items.length) return '';
  return '<section class="embadges"><h2>Profil vs Émeraude</h2><div class="embadges-list">' +
    items.map(it=>'<span class="ebadge ' + it.tone + '" data-tip="' + esc(it.reason) + '">' +
      esc(it.label) + '</span>').join('') +
    '</div></section>';
}

function player(D){
  const q=new URLSearchParams(location.search),p=q.get('p')||'';
  const RK=(D.ranked||{})[p]||{};
  const nRanked=r=>srcRows(D,p,r,'soloq').length+srcRows(D,p,r,'flex').length;
  const cnt=L=>{const c={};L.forEach(x=>{if(x)c[x]=(c[x]||0)+1});return Object.keys(c).sort((a,b)=>c[b]-c[a])};
  const dosRoles=cnt(D.rows.filter(r=>r.p===p).map(r=>r.pos));
  let role=q.get('r')||'';
  // pas de rôle dans l'URL : rôle le plus joué dans le dossier, sinon 1er rôle de players.txt avec 10+ parties classées, sinon le plus joué en classée
  if(!role)role=dosRoles[0]||(D.roles[p]||[]).find(r=>nRanked(r)>=10)||cnt(Object.values(RK).flatMap(c=>c.rows||[]).map(r=>r.pos))[0]||'';
  const R=D.rows.filter(r=>r.p===p&&r.pos===role);
  // aucune partie dans le dossier à ce rôle : la page se base sur la SoloQ / Flex de la saison
  const fromRanked=!R.length,B=fromRanked?[...srcRows(D,p,role,'soloq'),...srcRows(D,p,role,'flex')]:R;
  if(!B.length){app.innerHTML='<p class="empty">'+(D.tracked.includes(p)?'Aucune partie pour '+esc(p.split('#')[0])+(role?' en '+roleName(role):'')+' (ni dans le dossier, ni en SoloQ / Flex cette saison).':'Joueur introuvable.')+' <a class="ext" href="players">Retour aux joueurs</a></p>';return}
  const soloIds=new Set((RK.soloq?.rows||[]).map(r=>r.game)),qOf=r=>soloIds.has(r.game)?'Classée solo/duo':'Classée flex';
  // notes DPM.LOL (python dpm_notes.py) : parties SoloQ / Flex notées à ce rôle, de la plus récente à la plus ancienne
  const DN=[...srcRows(D,p,role,'soloq'),...srcRows(D,p,role,'flex')].filter(r=>r.dpm_score!=null).sort((a,b)=>b.date-a.date);
  const o=summ(B),name=p.split('#')[0],w=B.filter(r=>r.win).length,dts=B.map(r=>r.date).filter(Boolean);
  const first=dts.length?new Date(Math.min(...dts)):null,last=dts.length?new Date(Math.max(...dts)):null;
  const t=k=>B.reduce((a,r)=>a+r[k],0),av=k=>num(t(k)/B.length,1);
  const others=RORD.filter(r=>r!==role&&(dosRoles.includes(r)||((D.roles[p]||[]).includes(r)&&nRanked(r))));
  document.title=name+' – Archives de la Faille';
  const m={};B.forEach(r=>(m[r.champ]??=[]).push(r));
  const L=Object.entries(m).map(([c,x])=>({c,...summ(x)}));
  const cols=[['n','Parties',0],['wr','Victoires %',0],...S];
  const fav=D.champs&&D.champs[p];
  document.querySelectorAll('.splash').forEach(e=>e.remove());
  if(fav)document.body.insertAdjacentHTML('beforeend','<div class="splash"><img src="https://ddragon.leagueoflegends.com/cdn/img/champion/splash/'+encodeURIComponent(champId(fav))+'_0.jpg" alt="" onerror="this.parentNode.remove()"></div>');
  app.innerHTML='<p><a class="ext" href="players">← Joueurs</a></p>'+
  '<section class="hero"><div class="pic"><img class="ph" src="assets/players/'+encodeURIComponent(name)+'.webp" alt="" onerror="this.onerror=null;this.src=\'assets/player.svg\'"><img class="tl" src="'+TEAM.logo+'" alt="'+TEAM.name+'"></div>'+
  '<div class="hi"><div class="meta">'+(last?'<b>'+last.getFullYear()+'</b>':'')+'<span>'+roleName(role)+'</span><span><img src="'+TEAM.logo+'" alt=""><b>'+TEAM.name+'</b></span><span>'+FR+' France</span></div>'+
  '<h1>'+esc(name)+'</h1><p>'+(fromRanked
    ?'Aucune partie avec '+TEAM.name+' pour l’instant · stats SoloQ / Flex de la saison ('+B.length+' parties)'
    :R.length+' parties avec '+TEAM.name+(first?' depuis '+first.toLocaleDateString('fr-FR',{month:'long',year:'numeric'}):''))+' · '+esc(p.slice(name.length))+'</p>'+
  (others.length?'<p style="margin-top:8px">Autres rôles : '+others.map(r=>'<a class="ext" href="player?p='+encodeURIComponent(p)+'&r='+r+'">'+roleName(r)+'</a>').join(' · ')+'</p>':'')+'</div>'+
  '<div class="hs"><div class="nsw" id="nsw" role="group" aria-label="Note affichée"><button data-n="dpm">Note DPM</button><button data-n="vanilla">Note Vanilla</button></div>'+
  '<div class="stats"><div class="st"><small>'+(fromRanked?'Parties classées':'Parties')+'</small><b>'+B.length+'</b><small>'+w+' V · '+(B.length-w)+' D</small></div>'+
  '<div class="st"><small>Victoires</small><b>'+num(o.wr)+' %</b><small>'+w+' sur '+B.length+'</small></div>'+
  '<div class="st"><small>KDA</small><b>'+num(o.kda,2)+'</b><small>'+av('k')+' / '+av('d')+' / '+av('a')+'</small></div><div id="ntile"></div></div></div></section>'+
  '<nav class="ptabs" role="tablist"><button role="tab" data-t="data">Statistiques</button><button role="tab" data-t="rc">Replays</button><button role="tab" data-t="hist">Historique</button><button role="tab" data-t="pool">Champion pool</button><button role="tab" data-t="build">Construire mon pool</button><button role="tab" data-t="bilan">Bilan</button></nav>'+
  '<div class="tabp" data-t="data">'+
  emeraldBadges(D,p,role,R)+
  playerRecords(D,B,p,qOf)+
  '<div id="radar"></div><div id="scatter"></div><h2 style="margin:24px 0 10px">Champions joués en '+roleName(role)+(fromRanked?' <small>(SoloQ + Flex de la saison)</small>':'')+'</h2><div id="ct"></div>'+
  '<p class="legend">Stats de '+esc(name)+' uniquement en '+roleName(role)+(fromRanked?', sur ses parties SoloQ et Flex de la saison (aucune partie dans le dossier)':'')+'. Clique sur un en-tête pour trier. Couleurs comparées entre ses champions.</p></div>'+
  '<div class="tabp" data-t="hist"><div id="dpmn"></div></div>'+
  '<div class="tabp" data-t="pool">'+championPool(D,p,role)+'</div>'+
  '<div class="tabp" data-t="build"><div id="build"></div></div>'+
  '<div class="tabp" data-t="bilan"><div id="bilan"></div></div>'+
  '<div class="tabp" data-t="rc"><div id="rctab"></div></div>';
  // construction guidée : calculée côté serveur, chargée seulement à la première ouverture de l'onglet
  let built=false,bilan=false,rc=false;
  const tab=t=>{app.querySelectorAll('.ptabs button').forEach(b=>{const on=b.dataset.t===t;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});
    app.querySelectorAll('.tabp').forEach(x=>x.hidden=x.dataset.t!==t);
    if(t==='build'&&!built){built=true;poolBuilder($('#build'),D,p,role)}
    if(t==='bilan'&&!bilan){bilan=true;bilanTab($('#bilan'),D,p,role)}
    if(t==='rc'&&!rc){rc=true;replaysTab($('#rctab'),p,role)}};
  app.querySelectorAll('.ptabs button').forEach(b=>b.onclick=()=>{tab(b.dataset.t);location.hash=b.dataset.t==='data'?'stats':b.dataset.t==='rc'?'replays':b.dataset.t});
  tab({'#pool':'pool','#build':'build','#hist':'hist','#bilan':'bilan','#replays':'rc'}[location.hash]||'data');
  ctable($('#ct'),L,{key:'n',dir:-1},cols);
  noteSwitch(D,p,role,DN,qOf);
  profileBlock($('#radar'),D,p,role);
  chartBlock($('#scatter'),D,p,role,'Champions : winrate et écart d’or @15',scatterRender(p,role));
  adviceBlock($('#advice'),D,p,role);
  blindChart($('#blind'),D,p,role);
}

// lien vers la fiche champion (champion.html) ; role = clé Riot (TOP…UTILITY) ou lane (top…support)
const champHref=(c,role)=>'champion?c='+encodeURIComponent(c)+'&r='+encodeURIComponent(BROLE[role]||role);
const champLink=(c,role,label)=>'<a class="cplink" href="'+champHref(c,role)+'" title="Fiche de '+esc(NAMES[champId(c)]||c)+'">'+label+'</a>';

// ---------- champion pool (méthode B) ----------
// Score = ln(1+n) × (wr_liss / 0.5)^α × Perf, sur toutes les parties du rôle (dossier + SoloQ + Flex de la saison)
// wr_liss = (w + 0.5·m) / (n + m) ; Perf = clip(1 + β·z_perf, 0.85, 1.15), z_perf = écart à la moyenne du joueur sur ce rôle
const POOL={min:3,m:8,alpha:1.5,beta:.1,clip:[.85,1.15],top:5,stats:['kda','kp','dpm','gpm','cspm','gd15','csd15']};
function poolScores(D,p,role){
  const seen=new Set(),G=[];
  ['dossier','soloq','flex'].forEach(k=>srcRows(D,p,role,k).forEach(r=>{if(!seen.has(r.game)){seen.add(r.game);G.push(r)}}));
  if(!G.length)return {G,L:[]};
  const mu={},sd={};
  POOL.stats.forEach(k=>{const v=G.map(r=>r[k]).filter(x=>x!=null);if(v.length<2)return;
    mu[k]=v.reduce((a,b)=>a+b,0)/v.length;sd[k]=Math.sqrt(v.reduce((a,b)=>a+(b-mu[k])**2,0)/(v.length-1))});
  const zg=r=>{const z=POOL.stats.filter(k=>sd[k]&&r[k]!=null).map(k=>(r[k]-mu[k])/sd[k]);return z.length?z.reduce((a,b)=>a+b,0)/z.length:null};
  const m={};G.forEach(r=>(m[r.champ]??=[]).push(r));
  const L=Object.entries(m).filter(([,x])=>x.length>=POOL.min).map(([c,x])=>{
    const n=x.length,w=x.filter(r=>r.win).length,t=k=>x.reduce((a,r)=>a+r[k],0);
    const zs=x.map(zg).filter(v=>v!=null),z=zs.length?zs.reduce((a,b)=>a+b,0)/zs.length:0;
    const liss=(w+.5*POOL.m)/(n+POOL.m),perf=Math.min(POOL.clip[1],Math.max(POOL.clip[0],1+POOL.beta*z));
    return {c,n,w,wr:100*w/n,liss:100*liss,kda:(t('k')+t('a'))/Math.max(1,t('d')),k:t('k')/n,d:t('d')/n,a:t('a')/n,perf,
      score:Math.log(1+n)*Math.pow(liss/.5,POOL.alpha)*perf};
  }).sort((a,b)=>b.score-a.score);
  return {G,L};
}
function championPool(D,p,role){
  const {G,L}=poolScores(D,p,role),top=L.slice(0,POOL.top);
  if(!top.length)return '<p class="empty">Aucun champion joué au moins '+POOL.min+' fois en '+roleName(role)+' cette saison.</p><div id="advice"></div><div id="blind"></div>';
  const max=top[0].score,share=o=>Math.round(100*o.n/G.length);
  const kdc=v=>v>=4?'var(--win)':v>=3?'var(--blue)':v>=2?'var(--gold)':'var(--red)';
  const ring=v=>'<svg class="cp-ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9" pathLength="100"/><circle cx="18" cy="18" r="15.9" pathLength="100" style="stroke:'+wrc(v)+'" stroke-dasharray="'+v.toFixed(1)+' 100"/></svg>';
  return '<section class="pool"><h2>Champion pool en '+roleName(role)+' <small>'+G.length+' parties · dossier + SoloQ + Flex de la saison</small></h2>'+
    '<div class="pool-grid">'+top.map((o,i)=>'<article class="cp'+(i===0?' main':'')+'">'+
      '<div class="cp-art" style="background-image:url(\'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+encodeURIComponent(champId(o.c))+'_0.jpg\')"><span class="cp-rank">#'+(i+1)+'</span>'+(i===0?'<span class="cp-tag">Main</span>':'')+'</div>'+
      '<div class="cp-body"><h3>'+champLink(o.c,role,esc(NAMES[o.c]||o.c))+'</h3>'+
      '<div class="cp-stats">'+
        '<div><b>'+o.n+'</b><small>parties · '+share(o)+' % du rôle</small></div>'+
        '<div class="cp-wr">'+ring(o.wr)+'<span><b style="color:'+wrc(o.wr)+'">'+num(o.wr)+' %</b><small>'+o.w+' V · '+(o.n-o.w)+' D</small></span></div>'+
        '<div><b style="color:'+kdc(o.kda)+'">'+num(o.kda,2)+' KDA</b><small>'+num(o.k,1)+' / '+num(o.d,1)+' / '+num(o.a,1)+'</small></div>'+
      '</div>'+
      '<div class="cp-score" title="Score '+num(o.score,2)+' · WR lissé '+num(o.liss,1)+' % · Perf ×'+num(o.perf,3)+'"><i style="width:'+Math.round(100*o.score/max)+'%"></i></div>'+
      '</div></article>').join('')+'</div>'+
    '<p class="legend">Classement par score : ln(1 + parties) × (WR lissé / 50 %)<sup>1,5</sup> × performance. Le WR lissé ajoute '+POOL.m+' parties fictives à 50 % pour neutraliser les petits échantillons ; la performance (KDA, KP, DPM, or/min, CS/min, écarts @15) est comparée à sa moyenne en '+roleName(role)+' et bornée entre ×0,85 et ×1,15. Minimum '+POOL.min+' parties. La barre dorée indique le score relatif au n°1 (survol pour le détail).</p></section><div id="advice"></div><div id="blind"></div>';
}

// ---------- champion pool conseillé (percentiles/data/pool_advice.json, généré par python pool_advice.py) ----------
let ADVICE;
const getAdvice=()=>ADVICE??=fetch('pool_advice.json').then(r=>r.ok?r.json():null).catch(()=>null);
// courbes de scaling (winrate par durée de partie, dernier patch lolalytics) de tous les champions d'une lane
const SCAL={};const getScaling=l=>SCAL[l]??=fetch('champion_api?scaling='+l).then(r=>r.ok?r.json():null).catch(()=>null);
const LANE_FR={top:'Top',jungle:'Jungle',middle:'Mid',bottom:'ADC',support:'Support'};
const ATERM={lane:'Matchup lane',out:'Matchups hors lane',syn:'Synergie globale',util:'Couverture synergies',mastery:'Maîtrise'};
// échelle divergente orange -> blanc -> vert
function divColor(v,lim){
  const st=[[-1,[211,84,0]],[-.5,[240,178,122]],[0,[247,247,242]],[.5,[127,209,179]],[1,[11,138,100]]];
  const t=Math.max(-1,Math.min(1,v/lim));
  for(let i=1;i<st.length;i++)if(t<=st[i][0]){const [a,ca]=st[i-1],[b,cb]=st[i],f=(t-a)/(b-a);
    return 'rgb('+ca.map((c,k)=>Math.round(c+(cb[k]-c)*f)).join(',')+')'}
  return 'rgb(11,138,100)';
}
// ---------- éléments partagés : champion pool conseillé (adviceBlock) et construction guidée (poolBuilder) ----------
const cname=c=>esc(NAMES[champId(c)]||c);
// couleurs : winrate (%) et chance d’être contré (0-1)
const wrc=v=>v>=55?'var(--win)':v>=50?'var(--blue)':v>=45?'var(--gold)':'var(--red)';
const pcc=v=>v<.3?'var(--win)':v<.5?'var(--gold)':'var(--red)';
const svgIcon=(c,x,y,s,extra)=>'<image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(champId(c))+'.png" x="'+x+'" y="'+y+'" width="'+s+'" height="'+s+'"'+(extra||'')+'><title>'+cname(c)+'</title></image>';
// parties du joueur par champion sur le rôle (dossier + SoloQ + Flex) : {n, w, k, d, a}
function champGames(D,p,role){
  const {G}=poolScores(D,p,role),byC={};
  G.forEach(r=>{const o=byC[champId(r.champ)]??={n:0,w:0,k:0,d:0,a:0};o.n++;o.w+=r.win?1:0;o.k+=r.k;o.d+=r.d;o.a+=r.a});
  return byC;
}
// cartes des champions d'un pool ; o = {role, RD (données du rôle), must, byC, tag?(c) -> [html des étiquettes, classe] }
function poolCards(pool,o){
  const {role,RD,must,byC}=o,o_tag=o.tag||(()=>null),nm=cname;
  return '<div class="pool-grid">'+pool.champs.map(c=>{
  const o=byC[champId(c)],isMain=c===pool.main,isBlind=c===pool.blind,pc=RD.p_counter[c],tg=o_tag(c);
  return '<article class="cp'+(tg?' '+tg[1]:isMain?' main':isBlind?' blindp':'')+'">'+
    '<div class="cp-art" style="background-image:url(\'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+encodeURIComponent(champId(c))+'_0.jpg\')">'+
    (must[c]?'<span class="cp-rank" title="Obligatoire ('+esc(must[c])+')">★</span>':'')+
    '<span class="cp-tags">'+(tg?tg[0]:(isMain?'<span class="cp-tag">Main</span>':'')+(isBlind?'<span class="cp-tag blind">Blind pick</span>':''))+'</span></div>'+
    '<div class="cp-body"><h3>'+champLink(c,role,nm(c))+'</h3><div class="cp-stats">'+
    (o?'<div><b>'+o.n+'</b><small>parties en '+roleName(role)+'</small></div>'+
       '<div><b style="color:'+wrc(100*o.w/o.n)+'">'+num(100*o.w/o.n)+' %</b><small>'+o.w+' V · '+(o.n-o.w)+' D · '+num((o.k+o.a)/Math.max(1,o.d),2)+' KDA</small></div>'
      :'<div><b class="cp-new">À apprendre</b><small>jamais joué en '+roleName(role)+'</small></div>')+
    '<div><b style="color:'+pcc(pc)+'">'+(pc==null?'–':num(100*pc)+' %')+'</b><small>chance d’être contré'+(pc<.3?' · très bon blind':pc<.5?' · blind correct':'')+'</small></div>'+
    (must[c]?'<div><small>Obligatoire : '+esc(must[c])+'</small></div>':'')+
    '</div></div></article>'}).join('')+'</div>';
}
// T = {opps, pr, d2} : adversaires de lane (RD) ou alliés d'une lane (RD.syn[lane]) ; syn = graphe des synergies
function poolGraph(pool,T,syn,opt){
  const {X,RD,must}=opt,nm=cname,icon=svgIcon;T=T||RD;
  const champs=pool.champs.filter(c=>T.d2[c]),k=champs.length,opps=T.opps;
  if(!k||!opps.length)return '<p class="legend">Pas de données Δ2 pour ce pool.</p>';
  const rows=champs.map(c=>T.d2[c]);
  const cover=opps.map((_,j)=>{const v=rows.map(r=>r[j]).filter(x=>x!=null).sort((a,b)=>b-a).slice(0,X);return v.length?v.reduce((a,b)=>a+b,0)/v.length:0});
  const ord=opps.map((_,j)=>j).sort((a,b)=>cover[b]-cover[a]);
  const all=rows.flat().filter(x=>x!=null).map(Math.abs).sort((a,b)=>a-b);
  const lim=Math.max(2.5,all[Math.floor(all.length*.95)]||0);
  const cw=40,L=220,n=ord.length,W=L+n*cw+80,yPR=10,hPR=110,yCV=yPR+hPR+18,hCV=150,yHM=yCV+hCV+18,ch=38,yIC=yHM+k*ch+12,H=yIC+cw+110;
  const maxPR=Math.max(...T.pr),cvMax=Math.max(lim*.6,...cover.map(Math.abs));
  const cy=v=>yCV+hCV/2-(v/cvMax)*(hCV/2);
  let s='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" class="adv-svg" role="img" aria-label="Couverture des '+(syn?'synergies':'matchups')+' du pool">';
  s+='<text x="'+(L-10)+'" y="'+(yPR+hPR/2+4)+'" class="al" text-anchor="end">Pick rate %</text>';
  s+='<text x="'+(L-10)+'" y="'+(yCV+hCV/2+4)+'" class="al" text-anchor="end">Couverture top-'+X+'</text>';
  s+='<line x1="'+L+'" x2="'+(L+n*cw)+'" y1="'+cy(0)+'" y2="'+cy(0)+'" class="ax"/>';
  ord.forEach((j,c)=>{const x=L+c*cw,o=opps[j],pr=T.pr[j],v=cover[j],hp=hPR*pr/maxPR;
    s+='<rect x="'+(x+3)+'" y="'+(yPR+hPR-hp).toFixed(1)+'" width="'+(cw-6)+'" height="'+hp.toFixed(1)+'" class="apr"><title>'+esc(o)+' · '+num(pr,2)+' %</title></rect>';
    s+='<rect x="'+(x+3)+'" y="'+Math.min(cy(v),cy(0)).toFixed(1)+'" width="'+(cw-6)+'" height="'+Math.abs(cy(v)-cy(0)).toFixed(1)+'" fill="'+divColor(v,lim)+'" class="acv"><title>'+esc(o)+' · top-'+X+' '+num(v,2,1)+'</title></rect>';
    champs.forEach((ch_,i)=>{const d=rows[i][j],y=yHM+i*ch;
      s+=d==null?'<rect x="'+(x+1)+'" y="'+(y+1)+'" width="'+(cw-2)+'" height="'+(ch-2)+'" class="ana"><title>'+(!syn&&champId(ch_)===champId(o)?'Même champion : impossible en draft':'Pas de données')+'</title></rect><text x="'+(x+cw/2)+'" y="'+(y+ch/2+4)+'" class="at amute" text-anchor="middle">—</text>'
        :'<rect x="'+(x+1)+'" y="'+(y+1)+'" width="'+(cw-2)+'" height="'+(ch-2)+'" fill="'+divColor(d,lim)+'"><title>'+nm(ch_)+(syn?' avec ':' vs ')+esc(o)+' : '+num(d,1,1)+' pts</title></rect><text x="'+(x+cw/2)+'" y="'+(y+ch/2+4)+'" class="at" text-anchor="middle" fill="'+(Math.abs(d)>lim*.6?'#fff':'#222')+'">'+num(d,1,1)+'</text>'});
    const weak=v<0;
    s+=icon(o,x+2,yIC,cw-4,' clip-path="url(#aclip)"')+(weak?'<rect x="'+(x+1)+'" y="'+(yIC-1)+'" width="'+(cw-2)+'" height="'+(cw-2)+'" class="awk"/>':'');
    s+='<text transform="translate('+(x+cw/2+5)+','+(yIC+cw+6)+') rotate(-90)" text-anchor="end" class="an'+(weak?' aw':'')+'">'+esc(o)+'</text>'});
  champs.forEach((c,i)=>{const y=yHM+i*ch;
    s+=icon(c,L-ch-2,y+1,ch-2);
    s+='<text x="'+(L-ch-10)+'" y="'+(y+ch/2+5)+'" text-anchor="end" class="ar">'+(must[c]?'★ ':'')+nm(c)+' <tspan class="amute">'+(RD.p_counter[c]==null?'–':num(100*RD.p_counter[c])+' %')+'</tspan></text>'});
  // légende de couleur
  const gx=L+n*cw+18;
  [-lim,-lim/2,0,lim/2,lim].forEach((v,i)=>{s+='<rect x="'+gx+'" y="'+(yHM+i*(k*ch/5))+'" width="16" height="'+(k*ch/5)+'" fill="'+divColor(-v,lim)+'"/>'});
  s+='<text x="'+(gx+20)+'" y="'+(yHM+10)+'" class="al">+'+num(lim,1)+'</text><text x="'+(gx+16)+'" y="'+(yHM+k*ch)+'" class="al">−'+num(lim,1)+'</text><text x="'+gx+'" y="'+(yHM-4)+'" class="al">Δ pts</text>';
  return s+'<defs><clipPath id="aclip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx=".12"/></clipPath></defs></svg>';
}
// réponses d'un pool à un adversaire, triées par Δ2 décroissant ; avec prio (ordre du pool), celles à moins de tol pt
// du meilleur Δ2 passent dans l'ordre de prio (main, puis blind / comfort, puis side picks dans leur ordre)
const PRIO_TOL=.3;
function prioOrder(pts,prio,tol=PRIO_TOL){
  pts=[...pts].sort((a,b)=>b.v-a.v);
  if(!prio||!pts.length)return pts;
  const mx=pts[0].v,ix=c=>{const i=prio.indexOf(c);return i<0?1e9:i};
  return [...pts.filter(p=>p.v>=mx-tol).sort((a,b)=>ix(a.c)-ix(b.c)||b.v-a.v),...pts.filter(p=>p.v<mx-tol)];
}
// qui jouer : pour chaque adversaire de lane (trié par pick rate), les champions du pool placés selon leur Δ2 ; le n°1 est la réponse prioritaire
// prio (optionnel) : ordre du pool pour départager les réponses quasi équivalentes (voir prioOrder)
function poolPickGuide(pool,RD,role,prio){
  const nm=cname,icon=svgIcon;
  const champs=pool.champs.filter(c=>RD.d2[c]),opps=RD.opps.map((o,j)=>({o,j,pr:RD.pr[j]})).sort((a,b)=>b.pr-a.pr);
  const vals=champs.flatMap(c=>RD.d2[c]).filter(v=>v!=null).map(Math.abs).sort((a,b)=>a-b);
  // échelle sur le max (et pas un percentile) : sinon les gros Δ2 débordent dans la colonne de droite
  const lim=Math.max(3,Math.ceil(vals[vals.length-1]||3));
  const L=230,AW=560,R=230,W=L+AW+R,rh=40,top=50,H=top+opps.length*rh+10,ic=28;
  const xv=v=>L+AW/2+(v/lim)*(AW/2-ic/2);
  let s='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" class="adv-svg pg-svg" role="img" aria-label="Champion à jouer en priorité contre chaque adversaire">';
  for(let t=-lim;t<=lim;t++){const x=xv(t);s+='<line x1="'+x+'" x2="'+x+'" y1="'+(top-6)+'" y2="'+(H-6)+'" class="'+(t?'pgg':'pg0')+'"/>'+(t%Math.max(1,Math.round(lim/3))===0?'<text x="'+x+'" y="'+(top-12)+'" text-anchor="middle" class="al">'+(t>0?'+':t<0?'−':'')+Math.abs(t)+'</text>':'')}
  s+='<text x="'+(L+AW/2)+'" y="14" text-anchor="middle" class="al">Δ2 en lane (pts de winrate) — à droite = bon matchup pour toi</text>';
  s+='<text x="'+(L+AW+16)+'" y="'+(top-12)+'" class="al">À jouer en priorité</text>';
  opps.forEach(({o,j,pr},r)=>{
    const y=top+r*rh,cy=y+rh/2;
    if(r%2)s+='<rect x="0" y="'+y+'" width="'+W+'" height="'+rh+'" class="pgz"/>';
    s+=icon(o,8,cy-ic/2,ic)+'<text x="'+(8+ic+8)+'" y="'+(cy-1)+'" class="ar"><a href="'+champHref(o,role)+'" class="cplink">'+esc(o)+'</a></text><text x="'+(8+ic+8)+'" y="'+(cy+13)+'" class="al">'+num(pr,1)+' % pick</text>';
    const pts=champs.map(c=>({c,v:RD.d2[c][j]})).filter(p=>p.v!=null).sort((a,b)=>b.v-a.v);
    if(!pts.length)return;
    const rk=prioOrder(pts,prio);
    // icônes : du pire au meilleur, la réponse prioritaire en dernier (au-dessus) ; décalage vertical si elles se chevauchent
    const pos=pts.map(p=>({...p,x:xv(p.v)}));let last=-1e9,flip=1;
    [...pos].reverse().forEach(p=>{p.dy=Math.abs(p.x-last)<ic*.8?(flip=-flip)*6:0;last=p.x});
    const bp=pos.find(p=>p.c===rk[0].c);
    [...pos].reverse().filter(p=>p!==bp).concat([bp]).forEach(p=>{
      const best=p===bp,sz=best?ic+4:ic-4;
      s+='<g class="'+(best?'pgb':'pgo')+'">'+(best?'<rect x="'+(p.x-sz/2-2)+'" y="'+(cy+p.dy-sz/2-2)+'" width="'+(sz+4)+'" height="'+(sz+4)+'" rx="5" class="pgr" style="stroke:'+(p.v>=0?'var(--gold)':'#e67e22')+'"/>':'')+
        icon(p.c,p.x-sz/2,cy+p.dy-sz/2,sz).replace('</title>',' : '+num(p.v,1,1)+' pts contre '+esc(o)+'</title>')+'</g>'});
    const b=rk[0],b2=rk[1];
    s+=icon(b.c,L+AW+16,cy-ic/2,ic)+'<text x="'+(L+AW+16+ic+8)+'" y="'+(cy-1)+'" class="ar"><a href="'+champHref(b.c,role)+'" class="cplink">'+nm(b.c)+'</a> <tspan style="fill:'+(b.v>=0?'var(--win)':'#e67e22')+';font-weight:700">'+num(b.v,1,1)+'</tspan></text>'+
      '<text x="'+(L+AW+16+ic+8)+'" y="'+(cy+13)+'" class="al">'+(b.v<0?'aucune bonne réponse':b2?'puis '+nm(b2.c)+' '+num(b2.v,1,1):'')+'</text>';
  });
  return s+'</svg>';
}

function adviceBlock(host,D,p,role){
  if(!host)return;
  getAdvice().then(A=>{
    let P=A&&A.players&&A.players[p]&&A.players[p][role],RD=A&&A.roles&&A.roles[role];
    if(!P||!RD||!P.pools.length){host.remove();return}
    const P0=P,RD0=RD;
    // bans choisis sur la page : retirés des deux équipes, recalcul côté serveur (/pool_advice_api)
    const byName=(a,b)=>(NAMES[champId(a)]||a).localeCompare(NAMES[champId(b)]||b);
    const allChamps=[...new Set([...RD0.opps,...Object.keys(RD0.p_counter)])].sort(byName);
    // locks : en plus, tout champion des données Δ2 du rôle (hors méta : jamais proposé par la recherche, seulement s'il est imposé)
    const metaSet=new Set(allChamps),lockChamps=[...new Set([...allChamps,...(RD0.lockable||[])])].sort(byName);
    // locks : champions imposés (au départ les obligatoires automatiques, retirables) ; bans : retirés des deux équipes
    const autoLock=P0.must.map(m=>m.c),autoWhy={};P0.must.forEach(m=>autoWhy[m.c]=m.reason);
    // mode du blind pick : chance d'être contré « matchups seuls » ou « + synergies alliées » (défaut = pool_advice.json)
    const bm0=A.params.blind_mode||'matchups_synergies',BMODES=[['matchups_synergies','+ synergies alliées'],['matchups','Matchups seuls']];
    const bmName=m=>(BMODES.find(x=>x[0]===m)||[0,m])[1];
    let ban=[],lock=[...autoLock],appBan=[],appLock=[...autoLock],bm=bm0,appBm=bm0,busy=false,err='',focusK=null;
    const isDefault=(b,l,m)=>!b.length&&String(l)===String(autoLock)&&m===bm0;
    const byC=champGames(D,p,role);
    let must={};const setMust=()=>{must={};P.must.forEach(m=>must[m.c]=m.reason)};setMust();
    const X=A.params.top_x,nm=c=>esc(NAMES[champId(c)]||c);
    // pool détecté (champion pool actuel du joueur) en tête de liste, pour comparer sa couverture : ce n'est pas un conseil
    const LIST=()=>(P.start&&P.start.z?[{...P.start,detected:true}]:[]).concat(P.pools),off=()=>LIST().length-P.pools.length;
    const sel0=()=>off();   // sélection par défaut : le pool conseillé n°1
    const ptitle=(q,i)=>q.detected?'Pool détecté':'Pool conseillé #'+(i+1-off());
    let sel=sel0();
    // synergies : lane alliée affichée sous le graphe des matchups (par défaut la lane la plus liée au rôle)
    const myLane=BROLE[role],synLanes=Object.keys(LANE_FR).filter(l=>l!==myLane);
    let synLane=myLane==='support'?'bottom':myLane==='bottom'?'support':myLane==='jungle'?'middle':'jungle';
    // matchups : lane adverse affichée (par défaut celle du joueur)
    let muLane=myLane;
    const icon=svgIcon;
    const cards=pool=>poolCards(pool,{role,RD,must,byC});
    // T = {opps, pr, d2} : adversaires de lane (RD) ou alliés d'une lane (RD.syn[lane]) ; syn = graphe des synergies
    const graph=(pool,T=RD,syn=false)=>poolGraph(pool,T,syn,{X,RD,must});
    // bans : les 3 adversaires de la même lane qui menacent le plus le pool, pondérés par leur pick rate
    const BREASON={blind:['Counter du blind','rb'],global:['Counter global','rg'],both:['Blind + global','rbg']};
    const banTip=(b,blind)=>'<span class="tip" role="tooltip"><b>'+nm(b.c)+'</b> · '+roleName(role)+' · '+num(b.pr,1)+' % de pick<br>'+
      (b.reason==='global'?'Le pool répond mal à ce champion : même avec ses '+b.best.length+' meilleures réponses, la couverture reste faible.'
        :'Contre ton blind pick <b>'+nm(blind)+'</b>, pické en premier et donc exposé au counter-pick.')+
      '<br><span class="tl">Contre '+nm(blind)+' (blind)</span> '+(b.blind_d2==null?'–':'<b style="color:'+(b.blind_d2<0?'var(--red)':'var(--win)')+'">'+num(b.blind_d2,1,1)+' pts</b>')+
      '<br><span class="tl">Meilleures réponses</span> '+b.best.map(([c,d])=>nm(c)+' <b style="color:'+(d<0?'var(--red)':'var(--win)')+'">'+num(d,1,1)+'</b>').join(' · ')+
      '<br><span class="tl">Couverture top-'+X+'</span> <b>'+num(b.cover,1,1)+' pts</b>'+
      '<br><span class="tl">Menace</span> blind '+(b.t_blind==null?'–':num(b.t_blind,1))+' · globale '+num(b.t_global,1)+' <small>(pick rate × −Δ2)</small></span>';
    // bans : en priorité les counters du blind, puis les counters globaux (adversaires de la même lane)
    const bansBox=(title,champs,B)=>'<div class="adv-ban"><div class="adv-ban-h"><b>'+title+'</b><span>'+champs.map(c=>img(champId(c),20,1)).join('')+'</span></div>'+
      (B&&B.list&&B.list.length?'<small class="adv-ban-b">Blind : '+nm(B.blind)+' '+num(100*(RD.p_counter[B.blind]??1))+' %'+((RD.p_counter[B.blind]??1)>=A.params.blind_max_p?' · aucun vrai blind dans ce pool, c’est son champion le moins contrable':'')+'</small><ol>'+B.list.map(b=>{const [lab,cls]=BREASON[b.reason];
        return '<li tabindex="0" class="'+((b.reason==='global'&&b.t_global<=0)?'low':'')+'">'+img(champId(b.c),38,1)+
        '<span><b>'+champLink(b.c,role,nm(b.c))+' <em class="rs '+cls+'">'+lab+'</em></b><small>'+num(b.pr,1)+' % pick · '+(b.reason==='global'?'couverture <span style="color:'+(b.cover<0?'var(--red)':'var(--win)')+'">'+num(b.cover,1,1)+' pts</span>':'vs '+nm(B.blind)+' <span style="color:var(--red)">'+num(b.blind_d2,1,1)+' pts</span>')+'</small></span>'+banTip(b,B.blind)+'</li>'}).join('')+'</ol>'
        :'<p class="legend">Pas de champion pool actuel (aucun champion joué au moins '+POOL.min+' fois).</p>')+'</div>';
    // qui jouer : pour chaque adversaire de lane (trié par pick rate), les champions du pool placés selon leur Δ2 ; le n°1 est la réponse prioritaire
    const pickGuide=pool=>poolPickGuide(pool,RD,role);
    // scaling : winrate par durée de partie de chaque champion du pool, face à la moyenne du rôle
    const SCOL=['--sc1','--sc2','--sc3','--sc4','--sc5','--sc6'];
    const scaling=(pool,S)=>{
      if(!S||!S.role||!S.role.length)return '<p class="legend">Courbes de scaling momentanément indisponibles.</p>';
      const B=S.role.map(b=>b.game_length),RA=S.role.map(b=>b.winrate);
      const ser=pool.champs.map((c,k)=>({c,col:'var('+SCOL[k%SCOL.length]+')',v:S.champs[c]?B.map(g=>(S.champs[c].find(x=>x.game_length===g)||{}).winrate??null):null})).filter(o=>o.v);
      if(!ser.length)return '<p class="legend">Aucun champion du pool dans les données du patch '+esc(S.patch||'')+'.</p>';
      // indice de scaling : winrate des parties ≥ 30 min − winrate 15-25 min (0-15 exclu : remakes et FF)
      const avg=(v,ks)=>{const a=ks.map(i=>v[i]).filter(x=>x!=null);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
      const early=B.map((g,i)=>/^(15|20)-/.test(g)?i:-1).filter(i=>i>=0),late=B.map((g,i)=>/^(30|35)-|\+$/.test(g)?i:-1).filter(i=>i>=0);
      ser.forEach(o=>{const e=avg(o.v,early),l=avg(o.v,late);o.slope=e==null||l==null?null:l-e});
      const vals=[...RA,...ser.flatMap(o=>o.v)].filter(v=>v!=null);
      const lo=Math.floor(Math.min(...vals)-1),hi=Math.ceil(Math.max(...vals)+1);
      const W=880,H=330,l=50,r=190,t=18,b=46,pw=W-l-r,cw=pw/B.length,X=i=>l+(i+.5)*cw,Y=v=>t+(hi-v)/(hi-lo)*(H-t-b),f=v=>v.toFixed(1);
      let s='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" class="adv-svg sc-svg" role="img" aria-label="Winrate selon la durée de partie des champions du pool">';
      const step=hi-lo>12?4:hi-lo>6?2:1;
      for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step)s+='<line x1="'+l+'" x2="'+(l+pw)+'" y1="'+f(Y(v))+'" y2="'+f(Y(v))+'" class="'+(v===50?'sc0':'scg')+'"/><text x="'+(l-8)+'" y="'+f(Y(v)+4)+'" text-anchor="end" class="al">'+v+' %</text>';
      B.forEach((g,i)=>s+='<text x="'+f(X(i))+'" y="'+(H-b+20)+'" text-anchor="middle" class="al">'+esc(g)+'</text>');
      s+='<text x="'+(l+pw/2)+'" y="'+(H-6)+'" text-anchor="middle" class="al">durée de partie (min)</text>';
      const pts=v=>v.map((y,i)=>y==null?null:f(X(i))+','+f(Y(y))).filter(Boolean).join(' ');
      s+='<polyline points="'+pts(RA)+'" class="scr"/>';
      ser.forEach(o=>{s+='<g class="scs" data-c="'+esc(o.c)+'"><polyline points="'+pts(o.v)+'" style="stroke:'+o.col+'" class="scl"/>'+
        o.v.map((y,i)=>y==null?'':'<circle cx="'+f(X(i))+'" cy="'+f(Y(y))+'" r="4" style="fill:'+o.col+'" class="scp"/>').join('')+'</g>'});
      // étiquettes de fin de ligne (icône + nom), écartées verticalement pour ne pas se chevaucher
      const lab=[...ser.map(o=>({o,y:Y(o.v[o.v.length-1]??RA[RA.length-1])})),{o:null,y:Y(RA[RA.length-1])}].sort((a,b)=>a.y-b.y),gap=24;
      lab.forEach((a,i)=>{a.ly=Math.max(a.y,i?lab[i-1].ly+gap:t+8)});
      for(let i=lab.length-1;i>=0;i--)lab[i].ly=Math.min(lab[i].ly,i<lab.length-1?lab[i+1].ly-gap:H-b-4);
      const xe=X(B.length-1),xl=l+pw+14;
      lab.forEach(a=>{s+='<line x1="'+f(xe+6)+'" y1="'+f(a.y)+'" x2="'+(xl-4)+'" y2="'+f(a.ly)+'" class="scc"/>';
        s+=a.o?'<g class="scs" data-c="'+esc(a.o.c)+'">'+icon(a.o.c,xl,f(a.ly-10),20)+'<text x="'+(xl+26)+'" y="'+f(a.ly+5)+'" class="an">'+nm(a.o.c)+'</text></g>'
          :'<text x="'+xl+'" y="'+f(a.ly+5)+'" class="al">moy. '+roleName(role)+'</text>'});
      // survol : une colonne par tranche de durée, avec toutes les valeurs
      B.forEach((g,i)=>{s+='<rect x="'+f(l+i*cw)+'" y="'+t+'" width="'+f(cw)+'" height="'+(H-t-b)+'" class="sch"><title>'+esc(g)+' min\nmoy. '+roleName(role)+' : '+num(RA[i],2)+' %'+
        ser.map(o=>'\n'+(NAMES[champId(o.c)]||o.c)+' : '+(o.v[i]==null?'–':num(o.v[i],2)+' % ('+num(o.v[i]-RA[i],1,1)+')')).join('')+'</title></rect>'});
      s+='</svg>';
      const lg='<div class="sc-leg">'+ser.map(o=>'<button type="button" data-c="'+esc(o.c)+'" title="Mettre en avant '+nm(o.c)+'"><i style="background:'+o.col+'"></i>'+img(champId(o.c),20,1)+nm(o.c)+
        '<small>'+(o.slope==null?'':'scaling <b style="color:'+(o.slope>=1?'var(--win)':o.slope<=-1?'var(--red)':'var(--mute)')+'">'+num(o.slope,1,1)+' pts</b>')+'</small></button>').join('')+
        '<span class="sc-key"><i></i>moyenne du rôle</span></div>';
      return s+lg;
    };
    const fillScaling=(h,pool)=>{
      getScaling(BROLE[role]).then(S=>{h.innerHTML=scaling(pool,S);const svg=h.querySelector('.sc-svg');if(!svg)return;
        h.querySelectorAll('.sc-leg button').forEach(b=>b.onclick=()=>{const on=!b.classList.contains('on');
          h.querySelectorAll('.sc-leg button').forEach(x=>x.classList.toggle('on',on&&x===b));
          svg.classList.toggle('focus',on);svg.querySelectorAll('.scs').forEach(g=>g.classList.toggle('on',on&&g.dataset.c===b.dataset.c))})});
    };
    const draw=()=>{
      const PL=LIST();if(!PL[sel])sel=sel0();
      const pool=PL[sel];
      BLIND_POOL={champs:pool.champs,label:pool.detected?'pool détecté':'pool conseillé #'+(sel+1-off()),mode:appBm};if(BLIND_REDRAW)BLIND_REDRAW();
      host.innerHTML='<section class="pool adv"><h2>Champion pool conseillé en '+roleName(role)+' <small>'+P.pools.length+' meilleurs pools · top-'+X+' · méta '+(A.params.meta_patches||[]).join(', ')+'</small></h2>'+
        '<div class="adv-banpick">'+
          [['lock','Champions lockés',lock],['ban','Champions bannis',ban]].map(([k,lab,list])=>'<div class="adv-row" data-k="'+k+'"><b>'+lab+'</b>'+
            '<span class="chips">'+(list.length?list.map(c=>'<span class="chip '+k+'"'+(k==='lock'&&autoWhy[c]?' title="Lock automatique : '+esc(autoWhy[c])+'"':'')+'>'+img(champId(c),20,1)+(k==='lock'&&autoWhy[c]?'★ ':'')+nm(c)+
              '<button type="button" data-rm="'+esc(c)+'" data-k="'+k+'" aria-label="Retirer '+nm(c)+'">×</button></span>').join(''):'<small>aucun</small>')+'</span>'+
            '<span class="adv-ac"><input placeholder="'+(k==='lock'?'Locker un champion…':'Bannir un champion…')+'" aria-label="'+lab+'" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="adv-ac-'+k+'" autocomplete="off"'+(busy?' disabled':'')+'>'+
            '<ul id="adv-ac-'+k+'" class="adv-ac-list" role="listbox" hidden></ul></span></div>').join('')+
          '<div class="adv-row adv-mode"><b>Blind pick</b><span class="chips">'+BMODES.map(([k,t])=>'<button type="button" data-bm="'+k+'" class="'+(k===bm?'on':'')+'"'+(busy?' disabled':'')+' title="Blind pick jugé sur la chance d’être contré '+(k==='matchups'?'par les adversaires seulement (alliés choisis ensemble, clash)':'par les adversaires et les anti-synergies alliées (soloQ)')+'">'+t+'</button>').join('')+'</span><span></span></div>'+
          '<div class="adv-actions">'+
            (!isDefault(appBan,appLock,appBm)?'<small class="adv-applied">Top recalculé'+(appBm!==bm0?' · blind : '+bmName(appBm).toLowerCase():'')+(String(appLock)!==String(autoLock)?' · lockés : '+(appLock.map(nm).join(', ')||'aucun'):'')+(appBan.length?' · sans '+appBan.map(nm).join(', '):'')+'</small>':'')+
            (err?'<small class="adv-err">'+esc(err)+'</small>':'')+
            (!isDefault(ban,lock,bm)||!isDefault(appBan,appLock,appBm)?'<button type="button" class="adv-reset"'+(busy?' disabled':'')+'>Réinitialiser</button>':'')+
            '<button type="button" class="adv-go"'+(busy||(String(ban)===String(appBan)&&String(lock)===String(appLock)&&bm===appBm)?' disabled':'')+'>'+(busy?'Calcul…':'Valider')+'</button>'+
          '</div></div>'+
        '<div class="adv-pick" role="tablist">'+PL.map((q,i)=>'<button role="tab" data-i="'+i+'" class="'+(i===sel?'on':'')+(q.detected?' det':'')+'" aria-selected="'+(i===sel)+'" title="'+(q.detected?'Ton champion pool actuel (pas un conseil)':ptitle(q,i))+'"><b>'+(q.detected?'Actuel':'#'+(i+1-off()))+'</b><span>'+q.champs.map(c=>img(champId(c),22,1)).join('')+'</span><small>'+num(q.z.total,2,1)+' σ</small></button>').join('')+'</div>'+
        (pool.detected?'<p class="adv-det"><b>Pool détecté — ce n’est pas un pool conseillé.</b> Ce sont les '+pool.champs.length+' champions que '+esc(p.split('#')[0])+' joue le plus en '+roleName(role)+' (champion pool ci-dessus), notés comme les pools conseillés pour comparer leur couverture.'+(pool.valid===false?' Il ne contient aucun blind correct (chance d’être contré &lt; '+num(100*A.params.blind_max_p)+' %) : un pool conseillé en exige un.':'')+'</p>':'')+
        cards(pool)+
        '<div class="adv-terms">'+Object.keys(ATERM).filter(t=>A.params.weights[role]?.[t]).map(t=>{const v=pool.z[t];return '<span title="poids '+num(A.params.weights[role][t],1)+'"><small>'+ATERM[t]+'</small><b style="color:'+(v>=0?'var(--win)':'var(--red)')+'">'+num(v,2,1)+' σ</b></span>'}).join('')+'<span><small>Total</small><b>'+num(pool.z.total,2,1)+' σ</b></span></div>'+
        '<h3 class="adv-sub">Top 5 bans <small>survole un ban pour le détail</small></h3><div class="adv-bans">'+bansBox(ptitle(pool,sel)+(pool.detected?' (pas un conseil)':''),pool.champs,pool.bans)+'</div>'+
        '<h3 class="adv-sub">Matchups du pool <small>Δ2 face aux adversaires du poste choisi, triés par couverture</small></h3>'+
        '<div class="bar mu-bar">'+Object.keys(LANE_FR).map(l=>'<button type="button" data-mu="'+l+'" class="'+(l===muLane?'on':'')+'">vs '+LANE_FR[l]+'</button>').join('')+'</div>'+
        '<div class="cbody adv-graph"><div class="scroll mu-host"></div></div>'+
        '<h3 class="adv-sub">Synergies du pool <small>Δ2 avec les alliés du poste choisi, triés par couverture</small></h3>'+
        '<div class="bar syn-bar">'+synLanes.map(l=>'<button type="button" data-syn="'+l+'" class="'+(l===synLane?'on':'')+'">avec '+LANE_FR[l]+'</button>').join('')+'</div>'+
        '<div class="cbody adv-graph"><div class="scroll syn-host"></div></div>'+
        '<h3 class="adv-sub">Qui jouer en priorité <small>pour chaque champion adverse en '+roleName(role)+', trié par pick rate</small></h3>'+
        '<div class="cbody adv-graph"><div class="scroll">'+pickGuide(pool)+'</div></div>'+
        '<h3 class="adv-sub">Courbes de scaling <small>winrate selon la durée de partie, dernier patch · clique un champion pour le mettre en avant</small></h3>'+
        '<div class="cbody adv-graph"><div class="scroll sc-host"><p class="legend">Chargement…</p></div></div>'+
        '<p class="legend">Pool calculé sur les données méta (matchups et synergies Δ2) autour des champions obligatoires de '+esc(p.split('#')[0])+' (★ : '+(P.must.map(m=>nm(m.c)+' – '+esc(m.reason)).join(', ')||'aucun')+'). '+
        'Chaque terme est exprimé en écarts-types par rapport à des pools aléatoires ; il faut au moins un blind correct (chance d’être contré &lt; '+num(100*A.params.blind_max_p)+' %). '+
        'Graphe : adversaires de lane triés par couverture (moyenne des '+X+' meilleures réponses du pool), Δ2 en points de winrate ; encadrés en orange, les adversaires mal couverts ; « — » = même champion, impossible en draft. Main = champion du pool le mieux maîtrisé. '+
        'Bans (adversaires de la même lane) : d’abord jusqu’à 3 counters du blind pick (Δ2 ≤ −1 pt contre lui, classés par pick rate × Δ2), puis les counters globaux (pick rate × couverture négative du pool) ; « Actuel » = pool détecté (champion pool classique ci-dessus), montré pour comparaison, pas comme un conseil.</p></section>';
      fillScaling(host.querySelector('.sc-host'),pool);
      const fillSyn=()=>{const T=RD.syn&&RD.syn[synLane];
        host.querySelector('.syn-host').innerHTML=T?graph(pool,T,true):'<p class="legend">Synergies momentanément indisponibles.</p>';
        host.querySelectorAll('[data-syn]').forEach(b=>b.classList.toggle('on',b.dataset.syn===synLane))};
      fillSyn();
      const fillMu=()=>{const T=muLane===myLane?RD:RD.mu&&RD.mu[muLane];
        host.querySelector('.mu-host').innerHTML=T?graph(pool,T):'<p class="legend">Matchups hors lane momentanément indisponibles.</p>';
        host.querySelectorAll('[data-mu]').forEach(b=>b.classList.toggle('on',b.dataset.mu===muLane))};
      fillMu();
      host.querySelectorAll('[data-mu]').forEach(b=>b.onclick=()=>{muLane=b.dataset.mu;fillMu()});
      host.querySelectorAll('[data-syn]').forEach(b=>b.onclick=()=>{synLane=b.dataset.syn;fillSyn()});
      host.querySelectorAll('.adv-pick button').forEach(b=>b.onclick=()=>{sel=+b.dataset.i;draw()});
      // complétion (image + nom, filtrée à la frappe) pour chaque ligne ; un clic ou Entrée ajoute le champion
      const label=c=>NAMES[champId(c)]||c;
      const lists={lock:()=>lock,ban:()=>ban};
      // keep = {hi, top} : la liste reste ouverte après un ajout, au même endroit (pour en ajouter plusieurs d'affilée)
      const addC=(k,c,keep)=>{
        if(!c||lists[k]().includes(c))return;
        if(k==='lock'&&lock.length>=A.params.pool_size){err='Au plus '+A.params.pool_size+' champions lockés.';draw();return}
        if(k==='lock'){lock=[...lock,c];ban=ban.filter(x=>x!==c)}else{ban=[...ban,c];lock=lock.filter(x=>x!==c)}
        err='';focusK={k,...keep};draw();
      };
      host.querySelectorAll('.adv-row[data-k]').forEach(row=>{
        const k=row.dataset.k,inp=row.querySelector('input'),ul=row.querySelector('.adv-ac-list');
        let hits=[],hi=0;
        const render=()=>{
          const q=nz(inp.value);
          hits=(k==='lock'?lockChamps:allChamps).filter(c=>!lists[k]().includes(c)&&(!q||nz(label(c)).includes(q)||nz(c).includes(q)))
            .sort((a,b)=>(q?(nz(label(b)).startsWith(q)-nz(label(a)).startsWith(q)):0)||label(a).localeCompare(label(b)));
          hi=Math.min(hi,Math.max(0,hits.length-1));
          ul.innerHTML=hits.length?hits.map((c,i)=>'<li role="option" data-c="'+esc(c)+'" class="'+(i===hi?'on':'')+'" aria-selected="'+(i===hi)+'">'+img(champId(c),24,1)+'<span>'+esc(label(c))+'</span>'+
            (RD0.opps.includes(c)?'<small>'+num(RD0.pr[RD0.opps.indexOf(c)]??0,1)+' %</small>':!metaSet.has(c)?'<small title="Pas dans la méta du rôle : seulement si tu le lockes">hors méta</small>':'')+'</li>').join(''):'<li class="none">Aucun champion</li>';
          ul.hidden=false;inp.setAttribute('aria-expanded','true');
          const on=ul.querySelector('li.on');if(on)on.scrollIntoView({block:'nearest'});
        };
        const close=()=>{ul.hidden=true;inp.setAttribute('aria-expanded','false')};
        inp.onfocus=()=>{hi=0;render()};
        inp.onclick=()=>{if(ul.hidden){hi=0;render()}};
        inp.oninput=()=>{hi=0;render()};
        inp.onblur=()=>setTimeout(close,120);
        inp.onkeydown=e=>{
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(ul.hidden)return render();hi=(hi+(e.key==='ArrowDown'?1:-1)+hits.length)%Math.max(1,hits.length);render()}
          else if(e.key==='Enter'){e.preventDefault();if(hits[hi])addC(k,hits[hi],{hi,top:ul.scrollTop})}
          else if(e.key==='Escape'){close()}};
        ul.onmousedown=e=>{const li=e.target.closest('li[data-c]');if(li){e.preventDefault();addC(k,li.dataset.c,{hi:hits.indexOf(li.dataset.c),top:ul.scrollTop})}};
        // après un ajout : le champ reprend le focus et la liste se rouvre à la même position
        if(focusK&&focusK.k===k){const f=focusK;focusK=null;inp.focus();hi=f.hi||0;render();ul.scrollTop=f.top||0}
      });
      focusK=null;
      host.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{const c=b.dataset.rm;if(b.dataset.k==='lock')lock=lock.filter(x=>x!==c);else ban=ban.filter(x=>x!==c);err='';draw()});
      // changer le mode du blind pick relance tout de suite le calcul (avec les bans / locks en cours)
      host.querySelectorAll('[data-bm]').forEach(b=>b.onclick=()=>{if(b.dataset.bm===bm)return;bm=b.dataset.bm;err='';draw();host.querySelector('.adv-go').onclick()});
      const reset=host.querySelector('.adv-reset');
      if(reset)reset.onclick=()=>{ban=[];lock=[...autoLock];appBan=[];appLock=[...autoLock];bm=appBm=bm0;P=P0;RD=RD0;setMust();sel=sel0();err='';draw()};
      host.querySelector('.adv-go').onclick=async()=>{
        if(isDefault(ban,lock,bm)){P=P0;RD=RD0;appBan=[];appLock=[...autoLock];appBm=bm0;setMust();sel=sel0();err='';draw();return}
        busy=true;err='';draw();
        try{
          const r=await fetch('pool_advice_api?p='+encodeURIComponent(p)+'&r='+encodeURIComponent(role)+'&ban='+encodeURIComponent(ban.join(','))+'&lock='+encodeURIComponent(lock.join(','))+'&bm='+encodeURIComponent(bm));
          if(r.status===404)throw new Error('service momentanément indisponible');
          const j=await r.json().catch(()=>{throw new Error('réponse invalide du serveur ('+r.status+')')});if(!r.ok||j.error)throw new Error(j.error||r.status);
          if(!j.pools.length)throw new Error('aucun pool possible : il faut au moins un blind pick (chance d’être contré < '+num(100*A.params.blind_max_p)+' %) parmi les places libres ou les lockés');
          P=j;RD=j.role;appBan=[...ban];appLock=[...lock];appBm=bm;setMust();sel=sel0();
          if(j.locks_ignored&&j.locks_ignored.length)err='Lock ignoré (pas de données en '+roleName(role)+') : '+j.locks_ignored.join(', ');
        }catch(e){err='Recalcul impossible : '+(e.message||e)}
        busy=false;draw();
      };
    };
    draw();
  });
}

// ---------- construction guidée du champion pool (onglet « Construire mon pool », /pool_build_api) ----------
// Étape 0 : réglages (taille 3-6, exclusions, hors méta autorisés, mode du blind) ; étape 1-2 : main détecté
// (n°1 du score B, ≥ 20 % des parties et ≥ 15 parties) gardé en blind ou en comfort, sinon blind puis comfort ;
// étape 3 : places restantes. Chaque candidat est noté côté serveur sur le pool final qu'il permet (complété au mieux).
function champAc(row,source,onPick,restore){
  // champ de complétion (image + nom, filtré à la frappe) : clic ou Entrée choisit le champion ;
  // source() -> [{c, note?, rank?}] (rank : les plus hauts d'abord, par ex. le nombre de parties)
  const inp=row.querySelector('input'),ul=row.querySelector('.adv-ac-list'),label=c=>NAMES[champId(c)]||c;
  let hits=[],hi=0;
  const render=()=>{const q=nz(inp.value);
    hits=source().filter(o=>!q||nz(label(o.c)).includes(q)||nz(o.c).includes(q))
      .sort((a,b)=>(q?(nz(label(b.c)).startsWith(q)-nz(label(a.c)).startsWith(q)):0)||((b.rank||0)-(a.rank||0))||label(a.c).localeCompare(label(b.c)));
    hi=Math.min(hi,Math.max(0,hits.length-1));
    ul.innerHTML=hits.length?hits.map((o,i)=>'<li role="option" data-c="'+esc(o.c)+'" class="'+(i===hi?'on':'')+'" aria-selected="'+(i===hi)+'">'+img(champId(o.c),24,1)+'<span>'+esc(label(o.c))+'</span>'+(o.note?'<small>'+o.note+'</small>':'')+'</li>').join(''):'<li class="none">Aucun champion</li>';
    ul.hidden=false;inp.setAttribute('aria-expanded','true');const on=ul.querySelector('li.on');if(on)on.scrollIntoView({block:'nearest'})};
  const close=()=>{ul.hidden=true;inp.setAttribute('aria-expanded','false')};
  inp.onfocus=()=>{hi=0;render()};inp.oninput=()=>{hi=0;render()};inp.onblur=()=>setTimeout(close,120);
  inp.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();hi=(hi+(e.key==='ArrowDown'?1:-1)+hits.length)%Math.max(1,hits.length);render()}
    else if(e.key==='Enter'){e.preventDefault();if(hits[hi])onPick(hits[hi].c,{hi,top:ul.scrollTop})}else if(e.key==='Escape')close()};
  ul.onmousedown=e=>{const li=e.target.closest('li[data-c]');if(li){e.preventDefault();onPick(li.dataset.c,{hi:hits.findIndex(o=>o.c===li.dataset.c),top:ul.scrollTop})}};
  // restore = {hi, top} : après un choix, la liste se rouvre à la même position (pour en choisir plusieurs d'affilée)
  if(restore){inp.focus();hi=restore.hi||0;render();ul.scrollTop=restore.top||0}
}
function poolBuilder(host,D,p,role){
  if(!host)return;
  const name=p.split('#')[0],byC=champGames(D,p,role);
  const BMODES=[['matchups_synergies','+ synergies alliées'],['matchups','Matchups seuls']];
  // picks : [{c, slot: 'blind' | 'comfort' | 'fill'}] dans l'ordre de sélection ; main : champion choisi comme main
  // (undefined = celui détecté, null = aucun) ; phase : type d'emplacement choisi pour le prochain champion (null = auto)
  const S={step:'config',size:5,ex:[],off:null,bm:'matchups_synergies',main:undefined,phase:null,picks:[],cfg:null,data:null,busy:false,err:'',all:false,seq:0,keep:null};
  const call=async extra=>{
    const q=new URLSearchParams({p,r:role,size:S.size,bm:S.bm,ex:S.ex.join(','),...extra});
    if(S.off)q.set('off',S.off.join(','));
    const r=await fetch('pool_build_api?'+q);
    if(r.status===404)throw new Error('service momentanément indisponible');
    const j=await r.json().catch(()=>{throw new Error('réponse invalide du serveur ('+r.status+')')});
    if(!r.ok||j.error)throw new Error(j.error||r.status);
    return j;
  };
  const SLOT={blind:['Blind pick','blind'],comfort:['Comfort pick','comfort'],fill:['Side pick','fill']};
  const slotName=k=>SLOT[k][0];
  // emplacements encore possibles : il faut un blind et un comfort ; les side picks remplissent le reste
  const has=k=>S.picks.some(x=>x.slot===k);
  const phases=()=>{const left=S.size-S.picks.length,need=(has('blind')?0:1)+(has('comfort')?0:1),a=[];
    if(!has('blind'))a.push('blind');if(!has('comfort'))a.push('comfort');if(left>need)a.push('fill');return a};
  const nextPhase=()=>{const a=phases();return a.includes(S.phase)?S.phase:a[0]};
  const pts=v=>v==null?'–':'<b style="color:'+(v>=0?'var(--win)':'var(--red)')+'">'+num(v,2,1)+' pts</b>';
  const sig=v=>'<b style="color:'+(v>=0?'var(--win)':'var(--red)')+'">'+num(v,2,1)+' σ</b>';
  const pcTxt=v=>v==null?'<small>pas de données de blind</small>':'<b style="color:'+pcc(v)+'">'+num(100*v)+' %</b>';
  const exp=o=>o.played?'<span class="pb-tag pl">'+o.n+' parties · '+num(o.wr)+' %</span>':'<span class="pb-tag new">À apprendre</span>';
  // parties du joueur sur un champion (toutes, même sous le minimum du score B)
  const games=c=>byC[champId(c)]||null;
  const gTxt=c=>{const g=games(c);return g?g.n+' partie'+(g.n>1?'s':'')+' · '+num(100*g.w/g.n)+' %':''};
  const allChamps=()=>[...new Set([...S.cfg.meta,...S.cfg.offmeta_all])];
  const metaSet=()=>new Set(S.cfg.meta);
  const mainC=()=>S.main===undefined?(S.cfg.main&&S.cfg.main.c)||null:S.main;
  // charge l'étape courante (réglages, candidats ou récapitulatif) ; seq : ignore une réponse dépassée
  const load=async()=>{
    const seq=++S.seq;S.busy=true;S.err='';draw();
    try{
      const picked=S.picks.map(x=>x.c).join(','),blind=(S.picks.find(x=>x.slot==='blind')||{}).c||'';
      const j=S.step==='pick'?await call({picked,phase:nextPhase()}):S.step==='done'?await call({picked,blind}):await call({});
      if(seq!==S.seq)return;
      if(!S.cfg||S.step==='config'){S.cfg=j;if(!S.off)S.off=[...j.offmeta]}
      S.data=j;
    }catch(e){if(seq!==S.seq)return;S.err=e.message||String(e)}
    S.busy=false;draw();
  };
  const go=step=>{S.step=step;S.all=false;S.data=null;load()};
  const start=()=>{S.picks=[];S.phase=null;const m=mainC();
    if(m){S.ex=S.ex.filter(x=>x!==m);S.step='main';draw()}else go('pick')};
  const choose=c=>{const ph=nextPhase();S.ex=S.ex.filter(x=>x!==c);S.picks.push({c,slot:ph});S.phase=null;go(S.picks.length>=S.size?'done':'pick')};
  const back=()=>{const x=S.picks.pop();if(!x){S.step='config';draw();return}
    if(x.c===mainC()&&!S.picks.length){S.step='main';draw();return}
    S.phase=x.slot;go('pick')};
  // en-tête : réglages en cours, emplacements du pool et retour en arrière
  const stepper=()=>{
    const empty=[];if(S.step==='pick')empty.push(nextPhase());
    ['blind','comfort'].forEach(k=>{if(!has(k)&&!empty.includes(k))empty.push(k)});
    return '<div class="pb-slots">'+Array.from({length:S.size},(_,i)=>{const x=S.picks[i],k=x?x.slot:empty[i-S.picks.length]||'fill';
      return '<div class="pb-slot'+(x?' on '+SLOT[k][1]:'')+(i===S.picks.length&&S.step==='pick'?' cur':'')+'">'+(x?img(champId(x.c),40,1):'<span class="pb-empty">'+(i+1)+'</span>')+
        '<span><small>'+slotName(k)+'</small><b>'+(x?cname(x.c):'—')+'</b></span></div>'}).join('')+'</div>'};
  const navBar=()=>{const last=S.picks[S.picks.length-1],dis=S.busy?' disabled':'';
    return '<div class="pb-nav">'+
      (S.step!=='main'&&last?'<button type="button" data-act="back"'+dis+'>← '+(S.step==='done'?'Changer':'Retirer')+' '+cname(last.c)+'</button>':'<button type="button" data-act="config"'+dis+'>← Réglages</button>')+
      (S.step==='done'?'<button type="button" class="adv-go" data-act="png"'+dis+'>Télécharger en PNG</button><button type="button" class="adv-go" data-act="pngd"'+dis+' title="Image + graphe « Qui jouer en priorité »">PNG détaillé</button><button type="button" data-act="restart"'+dis+'>Recommencer</button>':'')+'</div>'};
  const settingsLine=()=>'<p class="pb-set"><b>'+S.size+' champions</b> · main : '+(mainC()?cname(mainC()):'aucun')+' · blind : '+(BMODES.find(m=>m[0]===S.bm)||[0,''])[1].toLowerCase()+
    ' · '+(S.ex.length?S.ex.length+' exclu'+(S.ex.length>1?'s':'')+' ('+S.ex.map(cname).join(', ')+')':'aucun exclu')+
    ' · hors méta : '+((S.off||[]).map(cname).join(', ')||'aucun')+' <button type="button" class="pb-link" data-act="config">Modifier</button></p>';
  const acBox=(k,lab,ph)=>'<span class="adv-ac"><input placeholder="'+ph+'" aria-label="'+lab+'" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pb-ac-'+k+'" autocomplete="off">'+
    '<ul id="pb-ac-'+k+'" class="adv-ac-list" role="listbox" hidden></ul></span>';
  const chip=(k,c,cls,pre)=>'<span class="chip '+cls+'">'+img(champId(c),20,1)+(pre||'')+cname(c)+'<button type="button" data-rm="'+esc(c)+'" data-k="'+k+'" aria-label="Retirer '+cname(c)+'">×</button></span>';
  const chipRow=(k,lab,list,ph)=>'<div class="adv-row" data-k="'+k+'"><b>'+lab+'</b><span class="chips">'+(list.length?list.map(c=>chip(k,c,k==='off'?'lock':'ban')).join(''):'<small>aucun</small>')+'</span>'+acBox(k,lab,ph)+'</div>';
  const configView=()=>{const C=S.cfg,det=C.main,m=mainC();
    return '<div class="pb-step"><h3>Réglages du pool</h3>'+
      '<div class="adv-banpick">'+
      '<div class="adv-row adv-mode"><b>Taille du pool</b><span class="chips">'+[3,4,5,6].map(n=>'<button type="button" data-size="'+n+'" class="'+(n===S.size?'on':'')+'">'+n+' champions</button>').join('')+'</span><span></span></div>'+
      '<div class="adv-row" data-k="main"><b>Main</b><span class="chips">'+(m?chip('main',m,'lock',det&&det.c===m?'★ ':''):'<small>aucun'+(det?' (détecté : '+cname(det.c)+')':'')+'</small>')+
        (det&&m!==det.c?'<button type="button" class="pb-link" data-act="maindet">Reprendre '+cname(det.c)+'</button>':'')+'</span>'+acBox('main','Main','Choisir un autre main…')+'</div>'+
      chipRow('ex','Champions exclus',S.ex,'Exclure un champion…')+
      chipRow('off','Hors méta autorisés',S.off||[],'Autoriser un pick hors méta…')+
      '<div class="adv-row adv-mode"><b>Blind pick</b><span class="chips">'+BMODES.map(([k,t])=>'<button type="button" data-bm="'+k+'" class="'+(k===S.bm?'on':'')+'" title="Blind jugé sur la chance d’être contré '+(k==='matchups'?'par les adversaires seulement (clash)':'par les adversaires et les anti-synergies alliées (soloQ)')+'">'+t+'</button>').join('')+'</span><span></span></div>'+
      '<div class="adv-actions"><button type="button" class="adv-go" data-act="start">Commencer la construction</button></div></div>'+
      '<p class="legend">Candidats : les '+C.meta.length+' champions méta du rôle (pick rate ≥ seuil des données de blindability), moins les exclus, plus les picks hors méta autorisés (par défaut, ceux que '+esc(name)+' a déjà joués). Un champion exclu reste un adversaire possible. '+
      (det?'Main détecté (★) : <b>'+cname(det.c)+'</b> ('+det.n+' parties, '+num(100*det.share)+' % du poste, n°1 du score B).'
        :'Aucun main détecté (il faut que le n°1 du score B fasse au moins '+num(100*C.main_rule[0])+' % des parties du poste et '+C.main_rule[1]+' parties'+(C.played.length?' ; n°1 actuel : '+cname(C.played[0].c)+', '+C.played[0].n+' parties, '+num(100*C.played[0].share)+' %':'')+').')+
      ' Tu peux choisir un autre main, ou le retirer (×) pour partir d’un blind pick.</p></div>'};
  const mainView=()=>{const c=mainC(),g=games(c),pc=S.cfg.p_counter[c],thr=S.cfg.blind_max_p,bl=pc!=null&&pc<thr,det=S.cfg.main&&S.cfg.main.c===c;
    return '<div class="pb-step"><h3>Champion 1 sur '+S.size+' · Ton main : '+cname(c)+'</h3><div class="pb-main">'+img(champId(c),72,1)+
      '<div><p><b>'+cname(c)+'</b>'+(det?' est ton champion n°1 en '+roleName(role):', le main que tu as choisi')+' : '+(g?g.n+' parties ('+num(100*g.n/Math.max(1,S.cfg.games))+' % du poste), '+num(100*g.w/g.n)+' % de victoires.':'jamais joué en '+roleName(role)+'.')+'</p>'+
      '<p>Chance d’être contré en blind : '+pcTxt(pc)+' → '+(pc==null?'<b class="loss">pas blindable</b> (hors des données de blindability).':bl?'<b class="win">blindable</b> (sous '+num(100*thr)+' %) : il peut être pické en premier.':'<b class="loss">pas blindable</b> (seuil '+num(100*thr)+' %) : pické en premier, il s’expose au counter-pick.')+'</p>'+
      '<p><b>Veux-tu le garder comme Blind Pick de ton pool ?</b> '+(bl?'C’est ce que recommande l’algorithme.':'L’algorithme le placerait plutôt en Comfort Pick, mais c’est ton choix.')+'</p>'+
      '<div class="pb-act"><button type="button" class="'+(bl?'adv-go':'')+'" data-main="1">Oui, '+cname(c)+' est mon blind pick</button><button type="button" class="'+(bl?'':'adv-go')+'" data-main="0">Non, il sera mon comfort pick</button></div></div></div></div>'};
  const pickView=()=>{const J=S.data,ph=nextPhase(),i=S.picks.length,blindC=(S.picks.find(x=>x.slot==='blind')||{}).c,thr=num(100*S.cfg.blind_max_p),av=phases();
    const title='Champion '+(i+1)+' sur '+S.size+' · '+(ph==='blind'?'Choisis ton Blind Pick':ph==='comfort'?'Choisis ton Comfort Pick':'Choisis un Side Pick');
    const why=ph==='blind'?(i?'Champions blindables (chance d’être contré &lt; '+thr+' %) qui complètent le mieux ton pool ; la couverture passe avant l’expérience.'
        :'Champions blindables (chance d’être contré &lt; '+thr+' %) ; tes champions déjà joués sont favorisés (maîtrise ×'+num(S.cfg.comfort_mastery_x)+'), puis la couverture.')
      :ph==='comfort'?'Tous les champions, mais ceux que tu as déjà joués d’abord'+(blindC?', en complément de ton blind '+cname(blindC):'')+'. Ta performance sur le champion pèse lourd : score du pool + '+num(S.cfg.comfort_perf_w,1)+' × score B (nombre de parties et winrate lissé, le même score que pour détecter le main).'
      :'Champions qui comblent le mieux les trous du pool actuel ; le classement change à chaque champion ajouté. <b>L’ordre des side picks compte</b> : en cas de matchup presque équivalent (à '+num(PRIO_TOL,1)+' pt de Δ2 près), le side pick choisi en premier sera conseillé. Tu pourras changer cet ordre à la fin.';
    let h='<div class="pb-step"><h3>'+title+'</h3>'+
      (av.length>1?'<div class="bar pb-phase"><b>Type d’emplacement</b>'+av.map(k=>'<button type="button" data-ph="'+k+'" class="'+(k===ph?'on':'')+'">'+slotName(k)+'</button>').join('')+'<small>par exemple un side pick avant ton comfort pick</small></div>':'')+
      '<p class="legend">'+why+'</p>'+
      '<div class="adv-banpick pb-other"><div class="adv-row" data-k="other"><b>Autre champion</b><span class="chips"><small>n’importe quel champion du rôle, ceux que tu as joués en premier</small></span>'+acBox('other','Autre champion','Choisir un champion hors liste…')+'</div></div>';
    if(!J||!J.candidates)return h+'<p class="legend">'+(S.busy?'Calcul des recommandations…':'')+'</p></div>';
    if(J.weak&&J.weak.length)h+='<div class="pb-weak"><b>Adversaires encore mal couverts</b>'+J.weak.slice(0,8).map(w=>'<span title="'+esc(w.c)+' · '+num(w.pr,1)+' % de pick · couverture top-'+J.top_x+' '+num(w.cover,2,1)+' pts">'+img(champId(w.c),26,1)+'<small style="color:var(--red)">'+num(w.cover,1,1)+'</small></span>').join('')+'</div>';
    const L=S.all?J.candidates:J.candidates.slice(0,12),best=J.candidates[0].score;
    h+='<div class="scroll"><table class="pb-tab"><thead><tr><th>#</th><th class="l">Champion</th><th class="l">Expérience</th><th title="Δ2 moyen en lane, pondéré par le pick rate des adversaires">Couverture du champion</th><th>Chance d’être contré</th><th title="Score (σ) du pool final si tu prends ce champion et que les places restantes sont complétées au mieux">Score du pool</th><th class="l">Pool projeté</th><th></th></tr></thead><tbody>'+
      L.map((o,k)=>'<tr'+(o.played?' class="pb-played"':'')+'><td>'+(k+1)+'</td><td class="l"><span class="cell">'+img(champId(o.c),32,1)+'<span>'+champLink(o.c,role,cname(o.c))+(o.offmeta?' <span class="pb-tag off">hors méta</span>':'')+'</span></span></td>'+
        '<td class="l">'+exp(o)+'</td><td>'+pts(o.cover)+'</td><td>'+pcTxt(o.p_counter)+'</td>'+
        '<td title="'+(o.perf_bonus?'Score du pool '+num(o.pool_score,2,1)+' σ + performance '+num(o.perf_bonus,2,1)+' (score B '+num(o.score_B,2)+')':'Écart au n°1 : '+num(o.score-best,2,1)+' σ')+'">'+sig(o.score)+(o.perf_bonus?'<br><small>dont perf. '+num(o.perf_bonus,2,1)+'</small>':'')+'</td>'+
        '<td class="l"><span class="pb-proj">'+S.picks.map(x=>img(champId(x.c),20,1)).join('')+'<i>+</i>'+img(champId(o.c),24,1)+(o.proj.length?'<i>+</i>'+o.proj.map(c=>img(champId(c),20,1)).join(''):'')+'</span></td>'+
        '<td><button type="button" class="pb-choose" data-pick="'+esc(o.c)+'">Choisir</button></td></tr>').join('')+'</tbody></table></div>'+
      (J.candidates.length>12?'<p><button type="button" class="pb-link" data-act="all">'+(S.all?'Afficher les 12 premiers':'Afficher les '+J.candidates.length+' candidats')+'</button></p>':'')+
      '<p class="legend">Classement : score du pool final (en écarts-types par rapport à des pools aléatoires de '+S.size+' champions) si tu choisis ce champion, les places restantes étant complétées au mieux (« Pool projeté », simple indication). Termes et poids du champion pool conseillé : matchups en lane ×'+num(J.phase_weights.lane,1)+', matchups hors lane ×'+num(J.phase_weights.out,1)+', synergies ×'+num(J.phase_weights.syn,1)+', maîtrise ×'+num(J.phase_weights.mastery,1)+' ; couverture = moyenne des '+J.top_x+' meilleures réponses du pool à chaque adversaire. '+
        '« Couverture du champion » : son Δ2 moyen en lane, seul (pts de winrate, pondéré par pick rate). Lignes surlignées : champions déjà joués (au moins 3 parties).</p></div>';
    return h};
  // ordre final du pool : le main, puis le blind / comfort qui n'est pas le main, puis les side picks dans leur ordre
  const ordered=()=>{const m=mainC(),P=S.picks,mp=P.find(x=>x.c===m&&x.slot!=='fill');
    return [...(mp?[mp]:[]),...['blind','comfort'].map(k=>P.find(x=>x.slot===k)).filter(x=>x&&x!==mp),...P.filter(x=>x.slot==='fill')]};
  // échange un side pick avec son voisin (d = -1 / +1) ; les autres emplacements gardent leur place dans S.picks
  const moveSide=(c,d)=>{const F=S.picks.filter(x=>x.slot==='fill'),i=F.findIndex(x=>x.c===c),j=i+d;if(i<0||j<0||j>=F.length)return;
    [F[i],F[j]]=[F[j],F[i]];let k=0;S.picks=S.picks.map(x=>x.slot==='fill'?F[k++]:x)};
  // réponses de chaque champion (lane), avec la même règle que « Qui jouer en priorité » (Δ2 à moins de PRIO_TOL du
  // max -> ordre du pool) : share = part des adversaires (en nombre) où il est la 1re réponse ; games1 / games2 = part
  // de tes parties face à ces adversaires (pick rate / 2 : le pick rate compte les deux équipes) ; vs = adversaires (1re)
  const contribs=(RD,order)=>{const res={};let n=0;order.forEach(c=>res[c]={share:0,games1:0,games2:0,vs:[]});
    RD.opps.map((o,j)=>({o,j,pr:RD.pr[j]})).sort((a,b)=>b.pr-a.pr).forEach(({o,j,pr})=>{
      const pts=order.filter(c=>RD.d2[c]&&RD.d2[c][j]!=null).map(c=>({c,v:RD.d2[c][j]}));if(!pts.length)return;
      const rk=prioOrder(pts,order);n++;res[rk[0].c].share++;res[rk[0].c].games1+=pr/2;res[rk[0].c].vs.push(o);
      if(rk[1])res[rk[1].c].games2+=pr/2});
    order.forEach(c=>res[c].share/=n||1);
    return res};
  // fonction de chaque champion dans le pool (récapitulatif)
  const roleTxt=(x,o)=>x.slot==='blind'?'Pické en premier : '+(o.p_counter==null?'pas de données de blind':num(100*o.p_counter)+' % de chance d’être contré'+(o.blind?'':' (au-dessus du seuil, gardé par choix)'))+'.'
    :x.slot==='comfort'?(games(x.c)?'Ton champion de confiance : '+gTxt(x.c)+' de victoires.':'Champion de confiance à apprendre.')
    :'Side pick pour la couverture : réponse prioritaire face à '+(o.vs.slice(0,3).map(c=>esc(c)).join(', ')||'aucun adversaire')+'.';
  const doneView=()=>{const J=S.data,Sm=J&&J.summary;
    if(!Sm)return '<div class="pb-step"><h3>Récapitulatif</h3><p class="legend">'+(S.busy?'Calcul du récapitulatif…':'')+'</p></div>';
    const RD=Sm.role,X=J.top_x,O=ordered(),champs=O.map(x=>x.c),slotOf={};O.forEach(x=>slotOf[x.c]=x);
    const pool={champs,blind:(O.find(x=>x.slot==='blind')||{}).c},m=mainC(),sides=O.filter(x=>x.slot==='fill');
    const tag=c=>{const k=slotOf[c].slot;return [(c===m?'<span class="cp-tag">★ Main</span>':'')+'<span class="cp-tag '+(k==='blind'?'blind':k==='comfort'?'':'fill')+'">'+slotName(k)+'</span>',k==='blind'?'blindp':k==='comfort'?'main':'']};
    const C={},B=contribs(RD,champs);Sm.contrib.forEach(o=>C[o.c]={...o,...B[o.c]});
    const weak=Sm.weak||[],bans=(Sm.bans&&Sm.bans.list)||[];
    const ATN={lane:'Matchup lane',out:'Matchups hors lane',syn:'Synergie globale',mastery:'Maîtrise'};
    return '<div class="pb-step"><h3>Ton champion pool en '+roleName(role)+'</h3>'+
      poolCards(pool,{role,RD,must:{},byC,tag})+
      (sides.length>1?'<div class="pb-order"><b>Ordre des side picks</b>'+sides.map((x,i)=>'<span class="pb-ord">'+
        '<button type="button" data-mv="-1" data-c="'+esc(x.c)+'"'+(i?'':' disabled')+' aria-label="Avancer '+cname(x.c)+'">←</button>'+
        '<i>'+(i+1)+'</i>'+img(champId(x.c),24,1)+cname(x.c)+
        '<button type="button" data-mv="1" data-c="'+esc(x.c)+'"'+(i<sides.length-1?'':' disabled')+' aria-label="Reculer '+cname(x.c)+'">→</button></span>').join('')+
        '<small>L’ordre compte : quand deux réponses sont presque équivalentes (Δ2 à moins de '+num(PRIO_TOL,1)+' pt du meilleur), le champion placé avant est conseillé (main, puis blind / comfort, puis side picks dans cet ordre).</small></div>':'')+
      '<div class="adv-terms">'+Object.keys(ATN).map(t=>'<span title="poids '+num(J.weights[t],1)+'"><small>'+ATN[t]+'</small>'+sig(Sm.z[t])+'</span>').join('')+'<span><small>Total</small>'+sig(Sm.z.total)+'</span>'+
        '<span><small>Couverture lane (top-'+X+')</small>'+pts(Sm.raw.lane)+'</span><span><small>Hors lane (top-'+X+')</small>'+pts(Sm.raw.out)+'</span></div>'+
      (Sm.valid?'':'<p class="adv-det"><b>Attention :</b> aucun champion du pool n’est blindable (chance d’être contré &lt; '+num(100*J.blind_max_p)+' %).</p>')+
      '<h3 class="adv-sub">Rôle et contribution de chaque champion <small>réponse prioritaire = champion du pool au meilleur Δ2 contre cet adversaire de lane (à '+num(PRIO_TOL,1)+' pt près : le premier dans l’ordre du pool)</small></h3>'+
      '<div class="scroll"><table class="pb-tab"><thead><tr><th class="l">Champion</th><th class="l">Fonction</th><th title="1re réponse du pool (Δ2 à moins de '+num(PRIO_TOL,1)+' pt du meilleur : ordre du pool). % des games = part de tes parties face aux adversaires concernés (pick rate / 2) ; % des matchups = part des adversaires en nombre">1re réponse</th><th title="2e réponse du pool, même règle : part de tes parties face aux adversaires où ce champion est le 2e choix (pick rate / 2)">2e réponse</th><th class="l">Surtout contre</th><th title="Baisse de la couverture top-'+X+' si on retire ce champion du pool">Perte si retiré (lane)</th><th>Perte si retiré (hors lane)</th><th>Couverture propre</th></tr></thead><tbody>'+
        champs.map(c=>{const o=C[c];return '<tr><td class="l"><span class="cell">'+img(champId(c),32,1)+'<span><b>'+cname(c)+'</b><br><small>'+slotName(slotOf[c].slot)+'</small></span></span></td><td class="l pb-why">'+roleTxt(slotOf[c],o)+'</td>'+
          '<td><b>'+num(o.games1,1)+' %</b><small> des games</small><br><small>'+num(100*o.share)+' % des matchups</small></td><td><b>'+num(o.games2,1)+' %</b><small> des games</small></td><td class="l">'+o.vs.slice(0,6).map(x=>img(champId(x),22,1)).join('')+'</td><td>'+pts(o.loss_lane)+'</td><td>'+pts(o.loss_out)+'</td><td>'+pts(o.cover)+'</td></tr>'}).join('')+'</tbody></table></div>'+
      '<p class="legend">% des games = part de tes parties où ton adversaire de lane est un champion contre lequel celui-ci est la 1re (ou la 2e) réponse, avec la règle des '+num(PRIO_TOL,1)+' pt de Δ2 : somme des pick rates de ces adversaires divisés par 2 (le pick rate compte les deux équipes). Total du rôle : '+num(RD.pr.reduce((a,b)=>a+b,0)/2,1)+' % (les champions sous '+num(.5,1)+' % de pick rate ne sont pas dans les données).</p>'+
      '<h3 class="adv-sub">Faiblesses restantes <small>adversaires de lane mal couverts (couverture top-'+X+' &lt; 0), par menace = pick rate × couverture</small></h3>'+
      (weak.length?'<div class="pb-weak big">'+weak.map(w=>'<span title="Meilleures réponses : '+w.best.map(([c,d])=>esc(c)+' '+num(d,1,1)).join(' · ')+'">'+img(champId(w.c),34,1)+'<b>'+esc(w.c)+'</b><small>'+num(w.pr,1)+' % pick · <span style="color:var(--red)">'+num(w.cover,1,1)+' pts</span></small></span>').join('')+'</div>':'<p class="legend">Aucun adversaire de lane mal couvert : chaque matchup a au moins '+X+' réponses correctes en moyenne.</p>')+
      (bans.length?'<h3 class="adv-sub">Bans conseillés <small>d’abord les counters du blind pick, puis les counters globaux du pool</small></h3><div class="pb-weak big">'+bans.map(b=>'<span>'+img(champId(b.c),34,1)+'<b>'+esc(b.c)+'</b><small>'+(b.reason==='global'?'counter du pool':b.reason==='both'?'counter du blind + du pool':'counter du blind')+' · '+num(b.pr,1)+' %</small></span>').join('')+'</div>':'')+
      '<h3 class="adv-sub">Matchups du pool <small>Δ2 face aux adversaires de lane, triés par couverture</small></h3><div class="cbody adv-graph"><div class="scroll">'+poolGraph(pool,RD,false,{X,RD,must:{}})+'</div></div>'+
      '<h3 class="adv-sub">Qui jouer en priorité <small>pour chaque champion adverse en '+roleName(role)+', trié par pick rate · à '+num(PRIO_TOL,1)+' pt près, l’ordre du pool départage</small></h3><div class="cbody adv-graph"><div class="scroll pb-guide">'+poolPickGuide(pool,RD,role,champs)+'</div></div></div>'};
  // ---------- image PNG du pool (canvas ; images Data Dragon chargées en CORS) ----------
  const loadImg=src=>new Promise(res=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>res(im);im.onerror=()=>res(null);im.src=src});
  // graphe « Qui jouer en priorité » en image : couleurs du thème sombre, styles calculés et icônes intégrés au SVG
  const DARK={'--bg':'#0e1621','--panel':'#152131','--ink':'#e8e4d8','--mute':'#8d9bb0','--line':'#26364b','--gold':'#d2ad5f','--blue':'#5b9bf0','--red':'#ef6b61','--win':'#4cc58a','--hl':'#2a2f2a'};
  const svgImage=async svgHtml=>{
    const box=document.createElement('div');box.style.cssText='position:fixed;left:-99999px;top:0;'+Object.entries(DARK).map(([k,v])=>k+':'+v).join(';');
    box.innerHTML=svgHtml;document.body.appendChild(box);
    try{
      const svg=box.querySelector('svg'),P=['fill','fill-opacity','stroke','stroke-width','stroke-dasharray','stroke-opacity','opacity','font-size','font-weight','font-family','font-style'];
      svg.querySelectorAll('*').forEach(el=>{if(el.tagName==='title')return;const cs=getComputedStyle(el);el.setAttribute('style',P.map(k=>k+':'+cs.getPropertyValue(k)).join(';'))});
      const cache={};
      await Promise.all([...svg.querySelectorAll('image')].map(async im=>{const u=im.getAttribute('href');
        cache[u]??=loadImg(u).then(i=>{if(!i)return null;const c=document.createElement('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);return c.toDataURL('image/png')});
        const d=await cache[u];if(d)im.setAttribute('href',d);else im.remove()}));
      svg.querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
      svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
      const im=await loadImg('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)));
      return im&&{im,w:+svg.getAttribute('width'),h:+svg.getAttribute('height')};
    }finally{box.remove()}
  };
  // detailed : ajoute sous l'image le graphe « Qui jouer en priorité »
  const renderPng=async detailed=>{
    const J=S.data,Sm=J.summary,picks=ordered(),order=picks.map(x=>x.c),B=contribs(Sm.role,order),C={};Sm.contrib.forEach(o=>C[o.c]={...o,...B[o.c]});
    const weak=(Sm.weak||[]).slice(0,6),bans=((Sm.bans&&Sm.bans.list)||[]).slice(0,5);
    const W=1600,H=1000,M=60,G=24,n=picks.length,cw=(W-2*M-(n-1)*G)/n,artH=420,cy=200,ch=H-cy-190;
    const icon=c=>'https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(champId(c))+'.png';
    const [arts,icW,icB]=await Promise.all([
      Promise.all(picks.map(x=>loadImg('https://ddragon.leagueoflegends.com/cdn/img/champion/loading/'+encodeURIComponent(champId(x.c))+'_0.jpg'))),
      Promise.all(weak.map(w=>loadImg(icon(w.c)))),Promise.all(bans.map(b=>loadImg(icon(b.c))))]);
    const guide=detailed?await svgImage(poolPickGuide({champs:order},Sm.role,role,order)):null;
    if(detailed&&!guide)throw new Error('graphe « Qui jouer en priorité » indisponible');
    const gs=guide?Math.min(1.45,(W-2*M-40)/guide.w):0,HT=guide?Math.round(H+120+guide.h*gs+40):H;
    const cv=document.createElement('canvas');cv.width=W;cv.height=HT;const x=cv.getContext('2d');
    const GOLD='#d2ad5f',INK='#e8e4d8',MUTE='#8d9bb0',LINE='#26364b',PANEL='#152131',BLUE='#5b9bf0',RED='#ef6b61',WIN='#4cc58a';
    const SANS=' Barlow, system-ui, sans-serif',SERIF=' Cinzel, Georgia, serif';
    // polices du site : chargées avant de dessiner, sinon le canvas prend la police de secours
    await Promise.all(['400 16px Barlow','600 16px Barlow','700 16px Barlow','800 16px Barlow','700 16px Cinzel'].map(f=>document.fonts.load(f).catch(()=>{})));
    const rr=(X,Y,w,h,r)=>{x.beginPath();x.moveTo(X+r,Y);x.arcTo(X+w,Y,X+w,Y+h,r);x.arcTo(X+w,Y+h,X,Y+h,r);x.arcTo(X,Y+h,X,Y,r);x.arcTo(X,Y,X+w,Y,r);x.closePath()};
    const txt=(t,X,Y,font,col,al)=>{x.font=font;x.fillStyle=col;x.textAlign=al||'left';x.fillText(t,X,Y)};
    const fit=(t,w,font)=>{x.font=font;if(x.measureText(t).width<=w)return t;while(t.length>1&&x.measureText(t+'…').width>w)t=t.slice(0,-1);return t+'…'};
    // fond
    const bg=x.createLinearGradient(0,0,W,HT);bg.addColorStop(0,'#0b121c');bg.addColorStop(1,'#16263a');x.fillStyle=bg;x.fillRect(0,0,W,HT);
    const glow=x.createRadialGradient(W*.85,0,0,W*.85,0,700);glow.addColorStop(0,'rgba(210,173,95,.18)');glow.addColorStop(1,'rgba(210,173,95,0)');x.fillStyle=glow;x.fillRect(0,0,W,H);
    // en-tête
    txt('CHAMPION POOL · '+roleName(role).toUpperCase(),M,78,'700 22px'+SANS,GOLD);
    txt(name,M,140,'800 58px'+SERIF,INK);
    txt(S.size+' champions · '+(S.cfg.games?S.cfg.games+' parties analysées':'aucune partie au poste')+' · '+new Date().toLocaleDateString('fr-FR'),W-M,78,'500 20px'+SANS,MUTE,'right');
    txt('Archives de la Faille',W-M,140,'700 30px'+SERIF,GOLD,'right');
    x.fillStyle=GOLD;x.fillRect(M,162,120,4);
    // cartes : illustration, étiquette, nom, expérience, blind, couverture
    picks.forEach((p_,i)=>{const X=M+i*(cw+G),o=C[p_.c],col=p_.slot==='blind'?BLUE:p_.slot==='comfort'?GOLD:MUTE,im=arts[i];
      x.save();rr(X,cy,cw,ch,18);x.fillStyle=PANEL;x.fill();x.clip();
      if(im){const s=Math.max(cw/im.width,artH/im.height),sw=cw/s,sh=artH/s;x.drawImage(im,(im.width-sw)/2,Math.min(im.height*.06,im.height-sh),sw,sh,X,cy,cw,artH)}
      const fade=x.createLinearGradient(0,cy+artH-200,0,cy+artH);fade.addColorStop(0,'rgba(21,33,49,0)');fade.addColorStop(1,PANEL);x.fillStyle=fade;x.fillRect(X,cy+artH-200,cw,201);
      x.restore();
      x.lineWidth=3;x.strokeStyle=col;rr(X,cy,cw,ch,18);x.stroke();
      const lab=slotName(p_.slot).toUpperCase();x.font='800 15px'+SANS;const tw=x.measureText(lab).width+26;
      rr(X+14,cy+14,tw,30,15);x.fillStyle=col;x.fill();txt(lab,X+14+tw/2,cy+35,'800 15px'+SANS,p_.slot==='fill'?'#0b121c':'#fff','center');
      if(p_.c===mainC()){const ml='★ MAIN',mw=x.measureText(ml).width+26;rr(X+14,cy+50,mw,30,15);x.fillStyle='rgba(11,18,28,.85)';x.fill();x.strokeStyle=GOLD;x.lineWidth=2;x.stroke();txt(ml,X+14+mw/2,cy+71,'800 15px'+SANS,GOLD,'center')}
      const ty=cy+artH-12;txt(fit(NAMES[champId(p_.c)]||p_.c,cw-32,'800 30px'+SERIF),X+16,ty,'800 30px'+SERIF,INK);
      const g=games(p_.c),wr=g?100*g.w/g.n:null,rows=[
        ['Expérience',g?g.n+' parties · '+num(wr)+' %':'à apprendre',g?(wr>=50?WIN:INK):MUTE],
        ['Contré en blind',o.p_counter==null?'–':num(100*o.p_counter)+' %',o.p_counter==null?MUTE:o.p_counter<.3?WIN:o.p_counter<.5?GOLD:RED],
        ['Réponse (% des games)','1re '+num(o.games1,1)+' % · 2e '+num(o.games2,1)+' %',INK]];
      rows.forEach(([k,v,c],j)=>{const yy=ty+36+j*44;txt(k,X+16,yy,'600 14px'+SANS,MUTE);txt(fit(v,cw-32,'700 19px'+SANS),X+16,yy+21,'700 19px'+SANS,c)});
    });
    // pied : score, couverture, faiblesses, bans
    const fy=H-158;x.fillStyle='rgba(21,33,49,.9)';rr(M,fy,W-2*M,112,16);x.fill();x.strokeStyle=LINE;x.lineWidth=1.5;x.stroke();
    const stat=(k,v,c,X)=>{txt(k,X,fy+38,'600 15px'+SANS,MUTE);txt(v,X,fy+80,'800 32px'+SANS,c)};
    stat('Score du pool',num(Sm.z.total,2,1)+' σ',Sm.z.total>=0?WIN:RED,M+28);
    stat('Couverture lane',num(Sm.raw.lane,2,1)+' pts',Sm.raw.lane>=0?WIN:RED,M+250);
    const icons=(lab,L,ims,X,sub)=>{txt(lab,X,fy+34,'600 15px'+SANS,MUTE);
      if(!L.length){txt('aucune',X,fy+80,'700 22px'+SANS,WIN);return}
      L.forEach((o,j)=>{const ix=X+j*62,iy=fy+48;x.save();rr(ix,iy,50,50,10);x.clip();if(ims[j])x.drawImage(ims[j],ix,iy,50,50);else{x.fillStyle=LINE;x.fillRect(ix,iy,50,50)}x.restore();
        if(sub){const s=sub(o);x.font='800 12px'+SANS;const w=x.measureText(s).width+8;rr(ix+50-w,iy+36,w,16,5);x.fillStyle='rgba(11,18,28,.9)';x.fill();txt(s,ix+50-w/2,iy+48,'800 12px'+SANS,RED,'center')}})};
    icons('Faiblesses restantes',weak,icW,M+520,w=>num(w.cover,1,1));
    icons('Bans conseillés',bans,icB,M+520+Math.max(2,weak.length)*62+40,null);
    txt('Blind : '+(BMODES.find(m=>m[0]===S.bm)||[0,''])[1].toLowerCase()+' · couverture = moyenne des '+J.top_x+' meilleures réponses du pool (Δ2, pts de winrate)',W-M,H-16,'500 14px'+SANS,MUTE,'right');
    if(guide){const gy=H+30,gw=guide.w*gs,gh=guide.h*gs;
      txt('QUI JOUER EN PRIORITÉ',M,gy+30,'700 22px'+SANS,GOLD);
      txt('Pour chaque adversaire en '+roleName(role)+' (trié par pick rate) : la réponse du pool à jouer · à '+num(PRIO_TOL,1)+' pt de Δ2 près, l’ordre du pool départage',M,gy+60,'500 17px'+SANS,MUTE);
      x.fillStyle=PANEL;rr(M,gy+80,W-2*M,gh+20,16);x.fill();x.strokeStyle=LINE;x.lineWidth=1.5;x.stroke();
      x.drawImage(guide.im,M+(W-2*M-gw)/2,gy+90,gw,gh)}
    return cv;
  };
  const exportPng=async detailed=>{
    try{
      const cv=await renderPng(detailed);
      const blob=await new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('image vide')),'image/png'));
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='champion-pool-'+nz(name)+'-'+role.toLowerCase()+(detailed?'-detaille':'')+'.png';
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){S.err='Export PNG impossible : '+(e.message||e);draw()}
  };
  const draw=()=>{
    if(!host.isConnected)return;
    let body;
    if(!S.cfg)body='<p class="legend">'+(S.err?'':'Chargement…')+'</p>';
    else body=S.step==='config'?configView():S.step==='main'?mainView():S.step==='pick'?pickView():doneView();
    host.innerHTML='<section class="pool pb"><h2>Construire mon champion pool en '+roleName(role)+' <small>étape par étape, à partir de l’historique de '+esc(name)+(S.cfg?' ('+S.cfg.games+' parties)':'')+'</small></h2>'+
      (S.cfg&&S.step!=='config'?settingsLine()+stepper()+navBar():'')+
      (S.err?'<p class="adv-err">'+esc(S.err)+'</p>':'')+body+'</section>';
    host.classList.toggle('pb-busy',S.busy);
    const on=(sel,fn)=>host.querySelectorAll(sel).forEach(b=>b.onclick=()=>{if(!S.busy)fn(b)});
    on('[data-size]',b=>{S.size=+b.dataset.size;draw()});
    on('[data-bm]',b=>{S.bm=b.dataset.bm;draw()});
    on('[data-rm]',b=>{const c=b.dataset.rm,k=b.dataset.k;if(k==='ex')S.ex=S.ex.filter(x=>x!==c);else if(k==='main')S.main=null;else S.off=S.off.filter(x=>x!==c);draw()});
    on('[data-main]',b=>{S.picks=[{c:mainC(),slot:b.dataset.main==='1'?'blind':'comfort'}];S.phase=null;go('pick')});
    on('[data-ph]',b=>{if(b.dataset.ph!==nextPhase()){S.phase=b.dataset.ph;go('pick')}});
    on('[data-pick]',b=>choose(b.dataset.pick));
    on('[data-mv]',b=>{moveSide(b.dataset.c,+b.dataset.mv);draw()});
    on('[data-act]',b=>{const a=b.dataset.act;
      if(a==='start')start();else if(a==='config'){S.picks=[];S.step='config';draw()}else if(a==='all'){S.all=!S.all;draw()}
      else if(a==='back')back();else if(a==='restart'){S.picks=[];S.step='config';draw()}else if(a==='maindet'){S.main=undefined;draw()}
      else if(a==='png'||a==='pngd'){const t=b.textContent;b.disabled=true;b.textContent='Création de l’image…';exportPng(a==='pngd').finally(()=>{b.disabled=false;b.textContent=t})}});
    // listes de choix (complétion) : champions joués en premier, avec leurs parties
    if(!S.cfg)return;
    const gRank=c=>(games(c)||{n:0}).n;
    const src={
      ex:()=>[...S.cfg.meta,...S.off].filter(c=>!S.ex.includes(c)&&c!==mainC()).map(c=>({c,note:gTxt(c)})),
      off:()=>S.cfg.offmeta_all.filter(c=>!S.off.includes(c)).map(c=>({c,note:gTxt(c)||'hors méta',rank:gRank(c)})),
      main:()=>allChamps().filter(c=>c!==mainC()).map(c=>({c,note:gTxt(c)||(metaSet().has(c)?'':'hors méta'),rank:gRank(c)})),
      other:()=>{const picked=new Set(S.picks.map(x=>x.c)),pc=S.cfg.p_counter,ph=nextPhase();
        return allChamps().filter(c=>!picked.has(c)).map(c=>({c,rank:gRank(c),note:[gTxt(c),metaSet().has(c)?'':'hors méta',ph==='blind'?(pc[c]==null?'pas blindable':'contré '+num(100*pc[c])+' %'):''].filter(Boolean).join(' · ')}))}};
    const add={ex:c=>{S.ex=[...S.ex,c]},off:c=>{S.off=[...S.off,c];S.ex=S.ex.filter(x=>x!==c)},main:c=>{S.main=c;S.ex=S.ex.filter(x=>x!==c)}};
    host.querySelectorAll('.adv-row[data-k]').forEach(row=>{const k=row.dataset.k;if(!src[k])return;
      champAc(row,src[k],(c,keep)=>{if(k==='other'){choose(c);return}add[k](c);S.keep=k==='main'?null:{k,...keep};draw()},S.keep&&S.keep.k===k?S.keep:null)});
    S.keep=null;
  };
  load();
}

// ---------- blindabilité du pool (percentiles/data/blindability_data.json, notebook blindability_roles) ----------
// Beeswarm de tous les champions méta du rôle : P(au moins un counter dans les pools adverses / alliés).
// Les champions du pool du joueur sont mis en avant, les autres restent en transparence à l'arrière-plan.
const BROLE={TOP:'top',JUNGLE:'jungle',MIDDLE:'middle',BOTTOM:'bottom',UTILITY:'support'};
const BCOL={top:'#3b8eea',jungle:'#e8622c',middle:'#d99a0e',bottom:'#1fa774',support:'#e0517d'};
const BLAB={top:'TOP',jungle:'JUNGLE',middle:'MID',bottom:'BOT',support:'SUPPORT'};
let BLIND;
const getBlind=()=>BLIND??=fetch('blindability.json').then(r=>r.ok?r.json():null).catch(()=>null);
// positions x (px) de cercles de diamètre d sans chevauchement, au plus près de 0 (comme beeswarm_x du notebook)
function beeswarm(ys,d){
  const xs=new Array(ys.length).fill(0),placed=[];
  ys.map((y,i)=>[y,i]).sort((a,b)=>a[0]-b[0]).forEach(([y,i])=>{
    const forb=[];
    placed.forEach(([xj,yj])=>{const dy=Math.abs(y-yj);if(dy<d){const h=Math.sqrt(d*d-dy*dy);forb.push([xj-h,xj+h])}});
    const c=[0,...forb.flat()].sort((a,b)=>Math.abs(a)-Math.abs(b));
    xs[i]=c.find(v=>forb.every(([a,b])=>!(a+1e-6<v&&v<b-1e-6)))??0;
    placed.push([xs[i],y]);
  });
  return xs;
}
// pool affiché par le graphe de blindabilité : celui sélectionné dans le champion pool conseillé (adviceBlock),
// sinon le champion pool détecté. BLIND_REDRAW redessine le graphe quand la sélection change.
let BLIND_POOL=null,BLIND_REDRAW=null;
// SVG du beeswarm : R = blindability.roles[rk], rank = {champId: rang} des champions mis en avant.
// opt.single : un seul champion mis en avant (fiche champion) → ni badge, ni moyenne de pool, ni crochet ;
// opt.href(nom) : lien sur chaque icône.
function blindSvg(R,rk,rlabel,mode,rank,opt){
  const col=BCOL[rk],single=!!opt.single;
  const L=Object.entries(R).map(([n,v])=>({n,id:champId(n),v:100*(v['p_counter_'+mode]??0)})).sort((a,b)=>a.v-b.v);
  const mine=L.filter(o=>rank[o.id]).sort((a,b)=>rank[a.id]-rank[b.id]);
  // géométrie (unités du viewBox)
  const W=960,H=540,top=14,bot=H-14,left=56,pw=W-left,yv=v=>top+(1-v/104)*(bot-top);
  const cx=left+pw*.36,half=pw*.29;
  let d=32,xs;
  for(;;){xs=beeswarm(L.map(o=>yv(o.v)),d*1.02);if(Math.max(...xs.map(Math.abs))+d/2<=half||d<12)break;d*=.92}
  const f=v=>v.toFixed(1);
  const icon=(o,x,y,s,cls,badge)=>{const ring=Math.max(1.5,s*.07),inn=s-2*ring,im=inn/.88;
    const g='<g class="'+cls+'"><title>'+esc(NAMES[o.id]||o.n)+' — '+num(o.v)+' %</title>'+
      '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(s/2)+'" fill="'+col+'"/>'+
      '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(inn/2)+'" fill="var(--line)"/>'+
      '<image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(o.id)+'.png" x="'+f(x-im/2)+'" y="'+f(y-im/2)+'" width="'+f(im)+'" height="'+f(im)+'" clip-path="url(#bclip)"/>'+
      (badge?'<circle cx="'+f(x+s*.36)+'" cy="'+f(y+s*.36)+'" r="9" fill="var(--gold)"/><text x="'+f(x+s*.36)+'" y="'+f(y+s*.36+4)+'" text-anchor="middle" class="bb">'+badge+'</text>':'')+'</g>';
    return opt.href?'<a href="'+opt.href(o.n)+'">'+g+'</a>':g};
  let svg='<svg viewBox="0 0 '+W+' '+H+'" class="blind-svg" role="img" aria-label="Probabilité d’être contré par champion en '+rlabel+'"><defs><clipPath id="bclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".44"/></clipPath></defs>';
  [0,25,50,75,100].forEach(t=>svg+='<line x1="'+left+'" x2="'+W+'" y1="'+f(yv(t))+'" y2="'+f(yv(t))+'" class="bg"/><text x="'+(left-8)+'" y="'+f(yv(t)+4)+'" text-anchor="end" class="bt">'+t+' %</text>');
  // champions non retenus en arrière-plan, puis ceux du pool par-dessus
  L.forEach((o,i)=>{if(!rank[o.id])svg+=icon(o,cx+xs[i],yv(o.v),d,'bo')});
  const avg=L.reduce((a,o)=>a+o.v,0)/L.length,hw=Math.max(Math.max(...xs.map(Math.abs))+d*.7,3*d);
  svg+='<line x1="'+f(cx-hw)+'" x2="'+f(cx+hw)+'" y1="'+f(yv(avg))+'" y2="'+f(yv(avg))+'" class="bm"/><text x="'+f(cx-hw-8)+'" y="'+f(yv(avg)+4)+'" text-anchor="end" class="bl">moy. rôle '+num(avg)+' %</text>';
  if(mine.length&&single){
    const o=mine[0],i=L.indexOf(o),x=cx+xs[i],y=yv(o.v),bx=cx+hw+26,big=Math.min(56,d*1.7);
    svg+=icon(o,x,y,d*1.4,'bi')+'<path d="M'+f(x+d*.7+4)+' '+f(y)+'H'+f(bx+70)+'" class="bk" style="stroke:'+col+'"/>';
    const rk_=L.indexOf(o)+1;
    svg+=icon(o,bx+100+big/2,y,big,'bi')+'<text x="'+f(bx+100+big+10)+'" y="'+f(y-2)+'" class="bn">'+esc(NAMES[o.id]||o.n)+'  '+num(o.v)+' %</text>'+
      '<text x="'+f(bx+100+big+10)+'" y="'+f(y+18)+'" class="bl">'+rk_+'<tspan baseline-shift="super" font-size="70%">e</tspan> / '+L.length+' · '+num(o.v-avg,1,1)+' pts vs moy.</text>';
  }else if(mine.length){
    const pavg=mine.reduce((a,o)=>a+o.v,0)/mine.length,close=Math.abs(yv(pavg)-yv(avg))<14;
    svg+='<line x1="'+f(cx-hw)+'" x2="'+f(cx+hw)+'" y1="'+f(yv(pavg))+'" y2="'+f(yv(pavg))+'" class="bp"/><text x="'+f(cx-hw-8)+'" y="'+f(yv(pavg)+(close?(pavg<avg?-8:16):4))+'" text-anchor="end" class="bl bpl">moy. pool '+num(pavg)+' %</text>';
    mine.slice().reverse().forEach(o=>{const i=L.indexOf(o);svg+=icon(o,cx+xs[i],yv(o.v),d*1.3,'bi',rank[o.id])});
    // crochet entre le meilleur et le pire blind du pool
    const lo=mine.reduce((a,o)=>o.v<a.v?o:a),hi=mine.reduce((a,o)=>o.v>a.v?o:a),bx=cx+hw+26,big=Math.min(56,d*1.7);
    let yh=yv(hi.v),yl=yv(lo.v);
    if(yl-yh<big+6){const m=(yh+yl)/2;yh=m-(big+6)/2;yl=m+(big+6)/2}
    svg+='<path d="M'+f(bx-9)+' '+f(yv(hi.v))+'H'+f(bx)+'V'+f(yv(lo.v))+'H'+f(bx-9)+'" class="bk" style="stroke:'+col+'"/>';
    if(lo!==hi)svg+='<text x="'+f(bx+14)+'" y="'+f((yv(lo.v)+yv(hi.v))/2+9)+'" class="bd" style="fill:'+col+'">'+num(hi.v-lo.v)+' %</text>';
    [[hi,yh],[lo,yl]].forEach(([o,y],k)=>{if(k&&lo===hi)return;const x=bx+100+big/2;
      svg+=icon(o,x,y,big,'bi')+'<text x="'+f(x+big/2+10)+'" y="'+f(y+5)+'" class="bn">'+esc(NAMES[o.id]||o.n)+'  '+num(o.v)+' %</text>'});
  }
  return {svg:svg+'</svg>',L,mine};
}
// chance d'une anti-synergie alliée seule : 1 − Π(1 − p_pool) sur les rôles alliés (detail.synergies),
// sinon déduite de p_counter_matchups_synergies = 1 − (1 − matchups)(1 − synergies)
function pSyn(v){
  const S=v.detail&&v.detail.synergies;
  if(S)return 1-Object.values(S).reduce((a,o)=>a*(1-(o.p_pool||0)),1);
  const m=v.p_counter_matchups??0,c=v.p_counter_matchups_synergies??m;
  return m<1?Math.max(0,1-(1-c)/(1-m)):0;
}
// SVG du nuage 2 axes : x = chance d'un counter (matchups), y = chance d'une anti-synergie alliée.
function blindScatterSvg(R,rk,rlabel,rank,opt){
  const col=BCOL[rk],single=!!opt.single,f=v=>v.toFixed(1);
  const L=Object.entries(R).map(([n,v])=>({n,id:champId(n),x:100*(v.p_counter_matchups??0),y:100*pSyn(v),c:100*(v.p_counter_matchups_synergies??0)}));
  const mine=L.filter(o=>rank[o.id]).sort((a,b)=>rank[a.id]-rank[b.id]);
  const W=960,H=540,left=64,right=W-20,top=16,bot=H-50;
  const nice=m=>{const s=m<=10?2:m<=25?5:m<=60?10:20;return {max:Math.min(100,Math.max(s,Math.ceil(m*1.06/s)*s)),step:s}};
  const X=nice(Math.max(...L.map(o=>o.x),1)),Y=nice(Math.max(...L.map(o=>o.y),1));
  const px=v=>left+v/X.max*(right-left),py=v=>bot-v/Y.max*(bot-top);
  const d=Math.max(18,Math.min(30,560/Math.sqrt(L.length)));
  const icon=(o,s,cls,badge)=>{const x=px(o.x),y=py(o.y),ring=Math.max(1.5,s*.07),inn=s-2*ring,im=inn/.88;
    const g='<g class="'+cls+'"><title>'+esc(NAMES[o.id]||o.n)+' — matchups '+num(o.x)+' % · synergies '+num(o.y)+' % · combiné '+num(o.c)+' %</title>'+
      '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(s/2)+'" fill="'+col+'"/>'+
      '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(inn/2)+'" fill="var(--line)"/>'+
      '<image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(o.id)+'.png" x="'+f(x-im/2)+'" y="'+f(y-im/2)+'" width="'+f(im)+'" height="'+f(im)+'" clip-path="url(#bclip2)"/>'+
      (badge?'<circle cx="'+f(x+s*.36)+'" cy="'+f(y+s*.36)+'" r="9" fill="var(--gold)"/><text x="'+f(x+s*.36)+'" y="'+f(y+s*.36+4)+'" text-anchor="middle" class="bb">'+badge+'</text>':'')+'</g>';
    return opt.href?'<a href="'+opt.href(o.n)+'">'+g+'</a>':g};
  let svg='<svg viewBox="0 0 '+W+' '+H+'" class="blind-svg" role="img" aria-label="Chance d’être contré par les matchups et par les synergies alliées en '+rlabel+'"><defs>'+
    '<clipPath id="bclip2" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".44"/></clipPath>'+
    '<clipPath id="bplot"><rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(bot-top)+'"/></clipPath></defs>';
  for(let t=0;t<=X.max+1e-9;t+=X.step)svg+='<line x1="'+f(px(t))+'" x2="'+f(px(t))+'" y1="'+top+'" y2="'+bot+'" class="bg"/><text x="'+f(px(t))+'" y="'+(bot+20)+'" text-anchor="middle" class="bt">'+t+' %</text>';
  for(let t=0;t<=Y.max+1e-9;t+=Y.step)svg+='<line x1="'+left+'" x2="'+right+'" y1="'+f(py(t))+'" y2="'+f(py(t))+'" class="bg"/><text x="'+(left-8)+'" y="'+f(py(t)+4)+'" text-anchor="end" class="bt">'+t+' %</text>';
  svg+='<text x="'+f((left+right)/2)+'" y="'+(H-6)+'" text-anchor="middle" class="bl">Chance d’un counter — matchups (adversaires) →</text>'+
    '<text transform="translate(14 '+f((top+bot)/2)+') rotate(-90)" text-anchor="middle" class="bl">Chance d’une anti-synergie — alliés →</text>';
  // diagonale y = x : au-dessus, plus exposé aux anti-synergies qu'aux counters ; en dessous, l'inverse
  const dm=Math.min(X.max,Y.max);
  svg+='<line x1="'+f(px(0))+'" y1="'+f(py(0))+'" x2="'+f(px(100))+'" y2="'+f(py(100))+'" class="bdiag" clip-path="url(#bplot)"/>'+
    '<text transform="translate('+f(px(dm*.9))+' '+f(py(dm*.9))+') rotate('+f(Math.atan2(py(dm)-py(0),px(dm)-px(0))*180/Math.PI)+')" text-anchor="end" class="bl bdiag-t"><tspan dy="-8">↑ dépend plus des synergies</tspan><tspan x="0" dy="24">↓ dépend plus des matchups</tspan></text>';
  // moyennes du rôle
  const ax=L.reduce((a,o)=>a+o.x,0)/L.length,ay=L.reduce((a,o)=>a+o.y,0)/L.length;
  svg+='<line x1="'+f(px(ax))+'" x2="'+f(px(ax))+'" y1="'+top+'" y2="'+bot+'" class="bavg"/><line x1="'+left+'" x2="'+right+'" y1="'+f(py(ay))+'" y2="'+f(py(ay))+'" class="bavg"/>'+
    '<text x="'+f(px(ax)+6)+'" y="'+(top+12)+'" class="bl">moy. rôle '+num(ax)+' %</text><text x="'+(right-4)+'" y="'+f(py(ay)-6)+'" text-anchor="end" class="bl">moy. rôle '+num(ay)+' %</text>';
  L.forEach(o=>{if(!rank[o.id])svg+=icon(o,d,'bo')});
  mine.slice().reverse().forEach(o=>{svg+=icon(o,single?d*1.6:d*1.35,'bi',single?0:rank[o.id])});
  if(single&&mine.length){const o=mine[0],x=px(o.x),y=py(o.y),toL=x>(left+right)/2,tx=x+(toL?-1:1)*(d*.8+8);
    svg+='<text x="'+f(tx)+'" y="'+f(y-2)+'" text-anchor="'+(toL?'end':'start')+'" class="bn">'+esc(NAMES[o.id]||o.n)+'</text>'+
      '<text x="'+f(tx)+'" y="'+f(y+15)+'" text-anchor="'+(toL?'end':'start')+'" class="bl">'+num(o.x)+' % · '+num(o.y)+' %</text>'}
  return svg+'</svg>';
}
const SCATTER_LEG=thr=>'Les deux composantes de la blindability séparées : en abscisse la chance qu’au moins un adversaire (toutes lanes) ait un counter dans son pool, en ordonnée la chance qu’au moins un allié ait un champion en anti-synergie ('+num(thr,0,1).replace('-','−')+' pts ou pire). '+
  'En bas à gauche, les champions les plus faciles à blind pick. Traits fins : moyennes du rôle. Diagonale dorée : autant de risque côté matchups que côté synergies ; au-dessus, le champion dépend plus de ses alliés, en dessous plus de ses adversaires.';
// graphe de blindabilité de la fiche champion : le champion mis en avant parmi tous les champions méta du rôle
let CB_MODE='matchups_synergies';   // gardé quand la fiche se redessine
function champBlindChart(host,champ,role,href){
  if(!host||!BCOL[role])return;
  getBlind().then(B=>{
    const R=B&&B.roles&&B.roles[role];if(!R||!host.isConnected){host.remove();return}
    const P=B.params||{},col=BCOL[role],thr=P.counter_threshold??-2,id=champId(champ);
    const draw=()=>{
      const {svg,L,mine}=blindSvg(R,role,lname(role),CB_MODE,{[id]:1},{single:true,href});
      const pools=Object.entries(P.pool_sizes||{}).map(([l,n])=>(BLAB[l]||l)+' '+n).join(', ');
      host.innerHTML='<section class="blind"><h2>Blindability</h2><div class="bar"><b>Chance d’un counter <span style="color:var(--blue)">'+num(thr,0,1).replace('-','−')+' %</span> '+(CB_MODE==='matchups'?'(toutes lanes)':'(toutes lanes + alliés)')+' — <span style="color:'+col+'">'+BLAB[role]+'</span></b>'+
        [['matchups_synergies','+ synergies alliées'],['matchups','Matchups seuls']].map(([k,l])=>'<button data-bm="'+k+'" class="'+(k===CB_MODE?'on':'')+'">'+l+'</button>').join('')+'</div>'+
        '<div class="cbody">'+svg+'</div>'+
        '<p class="legend">Probabilité qu’au moins un adversaire'+(CB_MODE==='matchups'?'':' (ou un allié)')+' ait dans son pool un champion qui fait perdre au moins '+Math.abs(thr)+' pts de winrate (sous la moyenne du champion). Plus c’est bas, plus le champion se blind pick facilement. '+
        (mine.length?'En couleur : '+esc(NAMES[id]||champ)+' ; les autres champions du rôle sont en transparence (clic : leur fiche). ':'<b>'+esc(NAMES[id]||champ)+' est hors données</b> (pick rate &lt; '+num(P.min_playrate??.5,1)+' % en '+lname(role)+'). ')+
        L.length+' champions · méta '+(P.meta_patches||[]).join(', ')+' · méthode '+esc(P.method||'')+' · pool : '+pools+'.</p>'+
        '<h3 class="adv-sub">Matchups vs synergies</h3><div class="cbody">'+blindScatterSvg(R,role,lname(role),{[id]:1},{single:true,href})+'</div>'+
        '<p class="legend">'+SCATTER_LEG(thr)+' Clic sur une icône : sa fiche.</p></section>';
      host.querySelectorAll('button[data-bm]').forEach(b=>b.onclick=()=>{CB_MODE=b.dataset.bm;draw()});
    };
    draw();
  });
}
function blindChart(host,D,p,role){
  const rk=BROLE[role];if(!host||!rk)return;
  getBlind().then(B=>{
    const R=B&&B.roles&&B.roles[rk];if(!R){host.remove();return}
    const detected=poolScores(D,p,role).L.slice(0,POOL.top).map(o=>o.c);
    let mode='matchups_synergies',syncMode=null;
    const draw=()=>{
      if(!host.isConnected){BLIND_REDRAW=null;return}
      // suit le mode de blind pick choisi dans le champion pool conseillé (les boutons du graphe restent utilisables)
      if(BLIND_POOL&&BLIND_POOL.mode&&BLIND_POOL.mode!==syncMode){mode=syncMode=BLIND_POOL.mode}
      const cur=BLIND_POOL?BLIND_POOL.champs:detected,plabel=BLIND_POOL?BLIND_POOL.label:'champion pool',rank={};
      cur.forEach((c,i)=>rank[champId(c)]=i+1);
      const P=B.params||{},col=BCOL[rk],thr=P.counter_threshold??-2;
      const {svg,L,mine}=blindSvg(R,rk,roleName(role),mode,rank,{});
      const missing=cur.filter(c=>!L.some(x=>x.id===champId(c))).map(c=>esc(NAMES[champId(c)]||c));
      const pools=Object.entries(P.pool_sizes||{}).map(([l,n])=>(BLAB[l]||l)+' '+n).join(', ');
      host.innerHTML='<section class="blind"><h2>Blindability <small class="blind-of">'+esc(plabel)+' : '+cur.map(c=>img(champId(c),20,1)).join('')+'</small></h2><div class="bar"><b>Chance d’un counter <span style="color:var(--blue)">'+num(thr,0,1).replace('-','−')+' %</span> '+(mode==='matchups'?'(toutes lanes)':'(toutes lanes + alliés)')+' — <span style="color:'+col+'">'+BLAB[rk]+'</span></b>'+
        [['matchups_synergies','+ synergies alliées'],['matchups','Matchups seuls']].map(([k,l])=>'<button data-m="'+k+'" class="'+(k===mode?'on':'')+'">'+l+'</button>').join('')+'</div>'+
        '<div class="cbody">'+svg+'</div>'+
        '<p class="legend">Probabilité qu’au moins un adversaire'+(mode==='matchups'?'':' (ou un allié)')+' ait dans son pool un champion qui fait perdre au moins '+Math.abs(thr)+' pts de winrate (sous la moyenne du champion). Plus c’est bas, plus le champion se blind pick facilement. '+
        'En couleur : les '+mine.length+' champions du '+esc(plabel)+' de '+esc(p.split('#')[0])+(BLIND_POOL?' (sélectionné dans le champion pool conseillé ci-dessus)':'')+' (numéro = rang dans le pool), le crochet relie son meilleur et son pire blind ; les autres champions du rôle sont en transparence. '+
        (missing.length?'Hors données (pick rate &lt; '+num(P.min_playrate??.5,1)+' % en '+roleName(role)+') : '+missing.join(', ')+'. ':'')+
        L.length+' champions · méta '+(P.meta_patches||[]).join(', ')+' · méthode '+esc(P.method||'')+' · pool : '+pools+'.</p>'+
        '<h3 class="adv-sub">Matchups vs synergies</h3><div class="cbody">'+blindScatterSvg(R,rk,roleName(role),rank,{})+'</div>'+
        '<p class="legend">'+SCATTER_LEG(thr)+' Même mise en avant que ci-dessus (numéro = rang dans le pool).</p></section>';
      host.querySelectorAll('button[data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;draw()});
    };
    BLIND_REDRAW=draw;
    draw();
  });
}

// ---------- graphiques de la page joueur ----------
// benchmarks.json : « Kill part. » et « Damage share » peuvent être en fraction (0.44) ou en % (44) ; le site travaille en %
function fixBench(B){
  const map = { kp: 'Kill part.', dmg_share: 'Damage share' };
  for(const role in B){
    const b=B[role]||{};
    Object.entries(map).forEach(([k,lbl])=>{
      const vals=[
        b.max&&b.max[k], b.max&&b.max[lbl],
        ...Object.values(b.ranks||{}).map(r=>r[k])
      ].filter(x=>x!=null);
      if(vals.length&&Math.max(...vals)<=1.5){
        ['min','max'].forEach(t=>{
          if(b[t]){
            if(b[t][k]!=null)b[t][k]*=100;
            if(b[t][lbl]!=null)b[t][lbl]*=100;
          }
        });
        Object.values(b.ranks||{}).forEach(r=>{if(r[k]!=null)r[k]*=100});
      }
    });
  }
  return B;
}
const SRC=[['soloq','SoloQ (saison)'],['flex','Flex (saison)'],['dossier','Parties du dossier']];
const srcRows=(D,p,role,k)=>k==='dossier'?D.rows.filter(r=>r.p===p&&r.pos===role):(((D.ranked||{})[p]||{})[k]?.rows||[]).filter(r=>r.pos===role);
// SoloQ / Flex : proposés seulement à partir de 10 parties de la saison à ce rôle. Dossier : aucun minimum.
function chartBlock(host,D,p,role,title,render){
  let src='dossier';
  const avail={};SRC.forEach(([k])=>{const n=srcRows(D,p,role,k).length;avail[k]={n,ok:k==='dossier'?n>0:n>=10}});
  const draw=()=>{
    const c=src!=='dossier'&&((D.ranked||{})[p]||{})[src];
    host.innerHTML='<div class="cblock"><div class="bar"><b>'+title+'</b>'+SRC.map(([k,l])=>'<button data-s="'+k+'" class="'+(k===src?'on':'')+'"'+(avail[k].ok?'':' disabled title="'+(k==='dossier'?'Aucune partie dans le dossier à ce rôle':'Moins de 10 parties cette saison à ce rôle')+'"')+'>'+l+' ('+avail[k].n+')</button>').join('')+'</div><div class="cbody"></div>'+
      (c&&c.checked?'<small>Parties mises à jour le '+new Date(c.checked*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})+'.</small>':'')+'</div>';
    host.querySelectorAll('button[data-s]').forEach(b=>b.onclick=()=>{src=b.dataset.s;draw()});
    render(host.querySelector('.cbody'),srcRows(D,p,role,src),src);
  };
  if(!avail.dossier.ok){const f=SRC.find(([k])=>avail[k].ok);if(f)src=f[0]}
  draw();
}

const RS13=['kda','kp','fb_pct','solo_kills','dpm','dmg_per_gold','dmg_share','gpm','gold15','cs15','csd15','cspm','vspm'];
const RSTATS={BOTTOM:RS13,MIDDLE:RS13,TOP:RS13,UTILITY:['kda','kp','fb_pct','dpm','dmg_per_gold','dmg_share','gpm','gold15','vspm'],
  JUNGLE:['kda','kp','fb_pct','dpm','dmg_per_gold','dmg_share','gpm','gold15','cs15','csd15','cspm','vspm']};
const RLAB={kda:'KDA',kp:'Kill part.',fb_pct:'First Blood %',solo_kills:'Solo kills',dpm:'DPM',dmg_per_gold:'Dmg/gold',dmg_share:'Damage share',gpm:'Gold/min',gold15:'Gold @15',cs15:'CS @15',csd15:'CS diff @15',cspm:'CS/min',vspm:'Vision/min'};
const rdec=k=>['kda','dmg_per_gold','cspm','vspm','solo_kills'].includes(k)?2:0;
function mean(R,k){
  if(!R.length)return null;
  if(k==='kda'){const t=x=>R.reduce((a,r)=>a+r[x],0);return (t('k')+t('a'))/Math.max(1,t('d'))}
  const v=R.map(r=>r[k]).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b)/v.length:null;
}
// échelle des badges « Profil vs Émeraude » : benchmarks.json si présent, sinon 10e–90e percentile des parties de tous les joueurs suivis
function bounds(D,role,src,k){
  const b=BENCH[role],lbl=RLAB[k];
  if(b&&b.min&&b.max&&b.min[lbl]!=null&&b.max[lbl]!=null)return[b.min[lbl],b.max[lbl],'benchmarks'];
  const v=[];D.tracked.forEach(q=>srcRows(D,q,role,src).forEach(r=>{if(r[k]!=null)v.push(r[k])}));v.sort((a,b)=>a-b);
  if(!v.length)return[0,1,'repli'];
  const lo=v[Math.floor(.1*(v.length-1))],hi=v[Math.ceil(.9*(v.length-1))];return hi>lo?[lo,hi,'repli']:[lo-1,hi+1,'repli'];
}



// ancien radar : seulement pour les parties du dossier, trop peu nombreuses pour des percentiles
function radarRender(D,p,role){
  let cmp=[];
  return (host,R,src)=>{
    const keys=RSTATS[role];
    if(!keys){host.innerHTML='<p class="empty">Radar indisponible pour ce rôle.</p>';return}
    const others=D.tracked.filter(q=>q!==p&&srcRows(D,q,role,src).length);
    cmp=cmp.filter(q=>others.includes(q));
    const draw=()=>{
      const B=BENCH[role]||{},bd=keys.map(k=>bounds(D,role,src,k)),N=keys.length;
      const nm=(v,i)=>v==null||isNaN(v)?0:Math.min(1,Math.max(0,(v-bd[i][0])/(bd[i][1]-bd[i][0])));
      const series=[];
      [['Emerald','#2ecc71'],['Diamond','#3498db'],['Master+','#e67e22']].forEach(([n,c])=>{const v=B.ranks&&B.ranks[n];if(v)series.push({n:n+' average',c,dash:1,vals:keys.map(k=>v[k]??null)})});
      const pal=['#5b9bf0','#ef6b61','#a78bfa','#4cc58a','#e8a33d','#ec6fb0'];
      cmp.forEach((q,i)=>series.push({n:q.split('#')[0],c:pal[i%pal.length],fill:1,vals:keys.map(k=>mean(srcRows(D,q,role,src),k))}));
      series.push({n:p.split('#')[0],c:'var(--gold)',fill:1,main:1,vals:keys.map(k=>mean(R,k))});
      const W=760,H=520,cx=270,cy=265,rad=170,ang=i=>-Math.PI/2+2*Math.PI*i/N,pt=(i,v)=>[cx+rad*v*Math.cos(ang(i)),cy+rad*v*Math.sin(ang(i))];
      let svg='';
      [.2,.4,.6,.8,1].forEach(f=>svg+='<polygon points="'+keys.map((_,i)=>pt(i,f).map(x=>x.toFixed(1)).join(',')).join(' ')+'" fill="none" stroke="var(--line)" stroke-dasharray="3 3"/>');
      keys.forEach((k,i)=>{
        const [x,y]=pt(i,1),c=Math.cos(ang(i)),[lx,ly]=pt(i,1.13),main=series[series.length-1].vals[i];
        svg+='<line x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="var(--line)"/>'+
          '<text text-anchor="'+(c>.2?'start':c<-.2?'end':'middle')+'" font-size="12" fill="var(--ink)"><tspan x="'+lx.toFixed(1)+'" y="'+(ly+4).toFixed(1)+'">'+RLAB[k]+'</tspan><tspan x="'+lx.toFixed(1)+'" dy="14" fill="var(--gold)" font-size="11">'+(main==null?'–':num(main,rdec(k)))+'</tspan></text>';
      });
      series.forEach(s=>{
        const pts=s.vals.map((v,i)=>pt(i,nm(v,i)).map(x=>x.toFixed(1)).join(',')).join(' ');
        svg+='<polygon points="'+pts+'" fill="'+(s.fill?s.c:'none')+'" fill-opacity="'+(s.main?.18:.08)+'" stroke="'+s.c+'" stroke-width="'+(s.main?2.5:2)+'"'+(s.dash?' stroke-dasharray="6 4"':'')+'/>';
        if(!s.dash)s.vals.forEach((v,i)=>{const [x,y]=pt(i,nm(v,i));svg+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="3.5" fill="'+s.c+'"><title>'+esc(s.n)+' · '+RLAB[keys[i]]+' : '+(v==null?'–':num(v,rdec(keys[i])))+'</title></circle>'});
      });
      series.slice().reverse().forEach((s,i)=>svg+='<line x1="560" x2="590" y1="'+(40+i*24)+'" y2="'+(40+i*24)+'" stroke="'+s.c+'" stroke-width="2.5"'+(s.dash?' stroke-dasharray="6 4"':'')+'/><text x="598" y="'+(44+i*24)+'" font-size="12" fill="var(--ink)">'+esc(s.n)+'</text>');
      const nv=(v,i)=>v==null?'–':num(v,Math.abs(v)<10?2:0),rk=series.filter(x=>x.dash),mainS=series[series.length-1];
      const fall=keys.filter((_,i)=>bd[i][2]==='repli').map(k=>RLAB[k]);
      const missing=keys.filter((k,i)=>mainS.vals[i]==null).map(k=>RLAB[k]);
      const warn=(R.length&&R.some(r=>r.fb_pct===undefined)?'<p class="warn">⚠ Certaines stats (Vision/min, First Blood %, Dmg/gold, Damage share, Gold @15) sont momentanément indisponibles.</p>':'')+
        (fall.length?'<p class="warn">⚠ Échelle approximative pour ce rôle : '+fall.join(', ')+'.</p>':'')+
        (missing.length&&!(R.length&&R.some(r=>r.fb_pct===undefined))?'<p class="warn">⚠ Pas de valeur pour : '+missing.join(', ')+' (tracées à 0).</p>':'');
      const det='<details class="dtl"><summary>Détails de l’échelle du radar</summary><div class="scroll"><table><thead><tr><th>Stat</th><th>Min</th><th>Max</th><th>Source</th><th>'+esc(p.split('#')[0])+'</th>'+rk.map(x=>'<th>'+esc(x.n)+'</th>').join('')+'</tr></thead><tbody>'+
        keys.map((k,i)=>'<tr><td>'+RLAB[k]+'</td><td>'+nv(bd[i][0])+'</td><td>'+nv(bd[i][1])+'</td><td>'+bd[i][2]+'</td><td>'+nv(mainS.vals[i])+'</td>'+rk.map(x=>{const v=x.vals[i];return '<td>'+nv(v)+(v!=null&&(v<bd[i][0]||v>bd[i][1])?' ⚠':'')+'</td>'}).join('')+'</tr>').join('')+
        '</tbody></table></div><p class="legend">⚠ = la moyenne du rang sort de l’échelle min–max (point collé au centre ou au bord du radar).</p></details>';
      host.innerHTML=(others.length?'<div class="bar"><span>Comparer avec :</span>'+others.map(q=>'<button data-c="'+esc(q)+'" class="'+(cmp.includes(q)?'on':'')+'">'+esc(q.split('#')[0])+'</button>').join('')+'</div>':'')+
        '<div class="scroll"><svg class="chartsvg" viewBox="0 0 '+W+' '+H+'">'+svg+'</svg></div>'+
        '<p class="legend">'+esc(p.split('#')[0])+' – '+roleName(role)+' : '+R.length+' partie(s). Les chiffres dorés sont ses moyennes.'+(BENCH[role]?'':' Pas de référence Emerald / Diamond / Master+ pour ce rôle : l’échelle du radar vient des parties des joueurs suivis.')+'</p>'+warn+det;
      host.querySelectorAll('button[data-c]').forEach(b=>b.onclick=()=>{const q=b.dataset.c;cmp=cmp.includes(q)?cmp.filter(x=>x!==q):[...cmp,q];draw()});
    };
    draw();
  };
}

// ---------- profil : radar de performance + jauges de style (site/notes/profil.json, généré par profil_site.py) ----------
const PSRC=[['tout','SoloQ + Flex'],['soloq','SoloQ'],['flex','Flex'],['dossier','Parties du dossier']],PCMP=3;
let PROFIL;
const getProfil=()=>PROFIL??=getJson('notes/profil.json').catch(e=>{PROFIL=null;throw e});
// libellé coupé en lignes courtes pour tenir à côté du radar
const wrap=(t,n)=>t.split(' ').reduce((L,w)=>{const l=L[L.length-1];if(l&&(l+' '+w).length<=n)L[L.length-1]=l+' '+w;else L.push(w);return L},[]);
// note v3 question par question (index.json, 9e valeur) : moyenne sur ses parties SoloQ / Flex notées à ce rôle
const V3AX=[['combats','Combats'],['morts','Survie'],['degats','Dégâts'],['farm','Farm'],['lane','Lane'],['duels','Duels'],['vision','Vision'],
  ['objectifs','Objectifs'],['structures','Structures'],['controle','Contrôle'],['soutien','Soutien']],V3MIN=5,V3FEW=20;
const v3Label=(k,role)=>k==='structures'&&role==='JUNGLE'?'Monstres épiques':V3AX.find(x=>x[0]===k)[1];
// onglet Bilan : le professeur (assistant.js) résume ses parties notées SoloQ / Flex à ce rôle
function bilanTab(host,D,p,role){
  if(!window.heimerBilan){host.innerHTML='<p class="empty">Bilan indisponible.</p>';return}
  host.innerHTML='<p class="legend">Chargement…</p>';
  Promise.all([vnIndex(),getProfil().catch(()=>null),getJson('notes/pros.json').catch(()=>null)]).then(([IDX,F,PR])=>{
    const mine=IDX?.joueurs[p]||{},rows=[...srcRows(D,p,role,'soloq'),...srcRows(D,p,role,'flex')],seen=new Set();
    const games=rows.filter(r=>!seen.has(r.game)&&seen.add(r.game)&&mine[r.game]).map(r=>({champ:r.champ,win:r.win,vn:mine[r.game][5],rel:mine[r.game][6],axes:mine[r.game][8]}));
    heimerBilan(host,{nom:p,role,games,poids:F?.poids?.[role],prof:F?.joueurs?.[p]?.[role]?.tout,stats:F?.stats,qmap:F?.v3_question,
      pros:PR?.pros?.[role],proMin:PR?.min,axes:F?.axes?.[role]});
  }).catch(e=>{console.error(e);host.innerHTML='<p class="empty">Bilan indisponible : notes du site introuvables.</p>'});
}
function v3Profile(idx,D,q,role,src){
  const mine=idx?.joueurs[q];if(!mine||src==='dossier')return null;
  const rows=src==='tout'?[...srcRows(D,q,role,'soloq'),...srcRows(D,q,role,'flex')]:srcRows(D,q,role,src);
  const A=[...new Set(rows.map(r=>r.game))].map(g=>mine[g]?.[8]).filter(a=>a&&Object.keys(a).length),s={};
  V3AX.forEach(([k])=>{const v=A.map(a=>a[k]).filter(x=>x!=null);if(v.length>=V3MIN)s[k]=[v.reduce((a,b)=>a+b,0)/v.length,v.length]});
  return Object.keys(s).length>=3?{n:A.length,s}:null;   // moins de 3 axes : pas de radar possible
}
function profileBlock(host,D,p,role){
  Promise.all([getProfil(),vnIndex().catch(e=>{console.error(e);return null})]).then(([F,IDX])=>{
    const mine=F.joueurs[p]?.[role]||{},dos=srcRows(D,p,role,'dossier'),old=radarRender(D,p,role),ax=F.axes[role],name=q=>q.split('#')[0];
    if(!ax||!mine.tout&&!dos.length){host.innerHTML='<div class="cblock"><div class="bar"><b>Performance et style</b></div><div class="cbody"><p class="empty">Moins de 5 parties SoloQ / Flex analysées en '+roleName(role)+' cette saison : pas encore de profil.</p></div></div>';return}
    const tracked=D.tracked.filter(q=>q!==p&&F.joueurs[q]?.[role]?.tout);
    const col=q=>'var(--sc'+(tracked.indexOf(q)%6+1)+')';   // une couleur par joueur, quelle que soit la sélection
    const label=k=>F.stats[k][0],val=(k,v)=>num(v,F.stats[k][2],k==='or15')+(F.stats[k][1]?(F.stats[k][1][0]==='/'?'':' ')+F.stats[k][1]:'');
    const tip=(n,k,s)=>esc(n)+' · '+esc(label(k))+' : '+s[0]+' / 100 ('+val(k,s[1])+')';
    // poids de chaque question dans la Note Vanilla à ce poste : au-dessus de 5 %, libellé en gras
    const wt=q=>F.poids?.[role]?.[q],big=q=>wt(q)>5,qOf3=k=>F.v3_question?.[k];
    const wtip=q=>wt(q)==null?'':' (poids dans la Note Vanilla à ce poste : '+num(wt(q),wt(q)>0&&wt(q)<1?1:0)+' %)';
    let src=mine.tout?'tout':'dossier',cmp=[],pv='cat';   // pv : radar des catégories de la Note Vanilla ou de ses stats
    const radar=(me,others,list)=>{
      const keys=list.filter(k=>me.s[k]),N=keys.length,W=460,H=(N>8?440:400)+28*others.length,cx=230,cy=H/2,R=122;
      const ang=i=>-Math.PI/2+2*Math.PI*i/N,pt=(i,v)=>[cx+R*v/100*Math.cos(ang(i)),cy+R*v/100*Math.sin(ang(i))];
      const pts=f=>keys.map((k,i)=>[f(k),i]).filter(x=>x[0]!=null).map(([v,i])=>pt(i,v).map(x=>x.toFixed(1)).join(',')).join(' ');
      let g='';
      [25,50,75,100].forEach(f=>g+='<polygon points="'+pts(()=>f)+'" class="'+(f===50?'pf-mid':'pf-ring')+'"/>');
      keys.forEach((k,i)=>{
        const [x,y]=pt(i,100),[lx,ly]=pt(i,113),c=Math.cos(ang(i)),sn=Math.sin(ang(i)),L=wrap(label(k),14),V=[[me,'var(--gold)'],...others.map(o=>[o[1],o[2]])].filter(o=>o[0].s[k]),h=(L.length+V.length)*14;
        const y0=ly+(sn<-.9?-h+14:sn>.9?10:-h/2+11);
        const q=list===ax.v3?qOf3(k):null;
        g+='<line x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" class="pf-ring"/><text text-anchor="'+(c>.2?'start':c<-.2?'end':'middle')+'" class="pf-lab'+(q&&big(q)?' pf-big':'')+'">'+(q?'<title>'+esc(label(k))+wtip(q)+'</title>':'')+
          L.map((l,j)=>'<tspan x="'+lx.toFixed(1)+'" y="'+(y0+j*14).toFixed(1)+'">'+esc(l)+'</tspan>').join('')+
          V.map(([o,c],j)=>'<tspan x="'+lx.toFixed(1)+'" y="'+(y0+(L.length+j)*14).toFixed(1)+'" class="pf-val" style="fill:'+c+'"><tspan class="pf-pct">'+o.s[k][0]+'</tspan> · '+val(k,o.s[k][1])+'</tspan>').join('')+'</text>';
      });
      g+='<text x="'+(cx+4)+'" y="'+(cy-R/2-3)+'" class="pf-scale">50</text><polygon points="'+pts(k=>F.autres[role][k])+'" class="pf-around"/>';
      others.concat([[p,me,'var(--gold)']]).forEach(([q,o,c])=>{
        g+='<polygon points="'+pts(k=>o.s[k]?.[0])+'" fill="'+c+'" fill-opacity="'+(q===p?.18:.05)+'" stroke="'+c+'" stroke-width="2" stroke-linejoin="round"/>';
        keys.forEach((k,i)=>{if(!o.s[k])return;const [x,y]=pt(i,o.s[k][0]).map(v=>v.toFixed(1));
          g+='<g><title>'+tip(name(q),k,o.s[k])+'</title><circle cx="'+x+'" cy="'+y+'" r="12" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+c+'" stroke="var(--panel)" stroke-width="2"/></g>'});
      });
      return '<svg class="pf-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Radar de performance de '+esc(name(p))+', valeurs dans le tableau des détails">'+g+'</svg>';
    };
    // radar de la note v3 : échelle fixe de 0 à 100, cercle 50 = attendu pour ce champion, à ce poste, dans cette situation
    const radarV3=(me,others)=>{
      const keys=V3AX.map(x=>x[0]).filter(k=>me.s[k]),N=keys.length,W=460,H=400+28*others.length,cx=230,cy=H/2,R=122,all=[[p,me,'var(--gold)'],...others];
      const ang=i=>-Math.PI/2+2*Math.PI*i/N,pt=(i,v)=>[cx+R*v/100*Math.cos(ang(i)),cy+R*v/100*Math.sin(ang(i))];
      const pts=f=>keys.map((k,i)=>[f(k),i]).filter(x=>x[0]!=null).map(([v,i])=>pt(i,v).map(x=>x.toFixed(1)).join(',')).join(' ');
      const tip3=(q,k,o)=>esc(name(q))+' · '+esc(v3Label(k,role))+' : '+Math.round(o.s[k][0])+' / 100 sur '+plural(o.s[k][1],'partie');
      let g='';
      [25,50,75,100].forEach(f=>g+='<polygon points="'+pts(()=>f)+'" class="'+(f===50?'pf-mid':'pf-ring')+'"/>');
      keys.forEach((k,i)=>{
        const [x,y]=pt(i,100),[lx,ly]=pt(i,113),c=Math.cos(ang(i)),sn=Math.sin(ang(i)),L=wrap(v3Label(k,role),14),V=all.filter(o=>o[1].s[k]),h=(L.length+V.length)*14;
        const y0=ly+(sn<-.9?-h+14:sn>.9?10:-h/2+11);
        g+='<g class="pf-axis"><title>'+V.map(([q,o])=>tip3(q,k,o)).join('\n')+wtip(k)+'</title><line x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" class="pf-ring"/>'+
          '<line x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="transparent" stroke-width="14"/><text text-anchor="'+(c>.2?'start':c<-.2?'end':'middle')+'" class="pf-lab'+(big(k)?' pf-big':'')+'">'+
          L.map((l,j)=>'<tspan x="'+lx.toFixed(1)+'" y="'+(y0+j*14).toFixed(1)+'">'+esc(l)+'</tspan>').join('')+
          V.map(([,o,c],j)=>'<tspan x="'+lx.toFixed(1)+'" y="'+(y0+(L.length+j)*14).toFixed(1)+'" class="pf-val" style="fill:'+c+'"><tspan class="pf-pct">'+Math.round(o.s[k][0])+'</tspan></tspan>').join('')+'</text></g>';
      });
      g+='<text x="'+(cx+4)+'" y="'+(cy-R/2-3)+'" class="pf-attendu">50 · attendu</text>';
      [...others,all[0]].forEach(([q,o,c])=>{
        g+='<polygon points="'+pts(k=>o.s[k]?.[0])+'" fill="'+c+'" fill-opacity="'+(q===p?.18:.05)+'" stroke="'+c+'" stroke-width="2" stroke-linejoin="round" pointer-events="none"/>';
        keys.forEach((k,i)=>{if(!o.s[k])return;const [x,y]=pt(i,o.s[k][0]).map(v=>v.toFixed(1));
          g+='<g><title>'+tip3(q,k,o)+'</title><circle cx="'+x+'" cy="'+y+'" r="12" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+c+'" stroke="var(--panel)" stroke-width="2"/></g>'});
      });
      return '<svg class="pf-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Note Vanilla de '+esc(name(p))+' question par question : '+keys.map(k=>esc(v3Label(k,role))+' '+Math.round(me.s[k][0])).join(', ')+'">'+g+'</svg>'+
        (me.n<V3FEW?'<p class="warn">⚠ Peu de parties : à confirmer ('+plural(me.n,'partie notée')+' en '+roleName(role)+').</p>':'');
    };
    const gauges=(me,others)=>ax.style.filter(k=>me.s[k]).map(k=>{
      const [n,,,lo,hi]=F.stats[k],b=me.b?.[k],dot=(q,o,c)=>o.s[k]?'<i class="pf-dot'+(q===p?' me':'')+'" style="left:'+o.s[k][0]+'%;background:'+c+'" title="'+tip(name(q),k,o.s[k])+'"></i>':'';
      return '<div class="pf-g"><div class="pf-gh"><span>'+esc(n)+'</span><b>'+val(k,me.s[k][1])+'</b></div><div class="pf-track">'+others.map(x=>dot(...x)).join('')+dot(p,me,'var(--gold)')+'</div>'+
        '<div class="pf-poles"><span>'+(b?'<b title="1 % des joueurs Émeraude+ les plus bas, sur ses champions">'+val(k,b[0])+'</b> · ':'')+esc(lo)+'</span>'+
        '<span>'+esc(hi)+(b?' · <b title="1 % des joueurs Émeraude+ les plus hauts, sur ses champions">'+val(k,b[1])+'</b>':'')+'</span></div></div>'}).join('');
    const top=()=>'<div class="bar"><b>Performance et style</b>'+PSRC.map(([k,l])=>{const d=k==='dossier',ok=d?dos.length:mine[k];
      return '<button data-s="'+k+'" class="'+(k===src?'on':'')+'"'+(ok?'':' disabled title="'+(d?'Aucune partie dans le dossier à ce rôle':'Moins de 5 parties analysées à ce rôle')+'"')+'>'+l+' ('+(d?dos.length:mine[k]?.n??'< 5')+')</button>'}).join('')+'</div>';
    const bindSrc=()=>host.querySelectorAll('button[data-s]').forEach(b=>b.onclick=()=>{src=b.dataset.s;if(src!=='dossier')cmp=cmp.filter(q=>F.joueurs[q][role][src]);draw()});
    const draw=()=>{
      if(src==='dossier'){host.innerHTML='<div class="cblock">'+top()+'<div class="cbody"></div></div>';bindSrc();old(host.querySelector('.cbody'),dos,'dossier');return}
      const me=mine[src],others=cmp.filter(q=>F.joueurs[q][role][src]).map(q=>[q,F.joueurs[q][role][src],col(q)]);
      const v3=v3Profile(IDX,D,p,role,src),v3o=v3?others.map(([q,,c])=>[q,v3Profile(IDX,D,q,role,src),c]).filter(x=>x[1]):[];
      const few=[[p,me],...others].filter(x=>x[1].n<F.ref_min),A=F.autres[role];
      const tile=(t,v)=>'<div class="prec-card"><small>'+t+'</small><b style="color:'+vnAvgC(v)+'">'+num(v)+'</b></div>';
      const cat=v3&&pv==='cat',list=v3?ax.v3:ax.perf;   // sans note v3 à ce rôle : ancien radar
      const low=cat?[]:list.filter(k=>A[k]<=35&&me.s[k]).map(k=>label(k)+' ('+A[k]+')');
      const all=[...new Set([...list,...ax.style])].filter(k=>me.s[k]);
      const pvSw=v3?'<div class="nsw pf-sw" role="group" aria-label="Radar affiché">'+[['cat','Catégories'],['stats','Stats']].map(([k,l])=>'<button data-v="'+k+'" class="'+(pv===k?'on':'')+'" aria-pressed="'+(pv===k)+'">'+l+'</button>').join('')+'</div>':'';
      const key=(c,t,d)=>'<span><i style="border-color:'+c+(d?';border-top-style:dashed':'')+'"></i>'+t+'</span>';
      host.innerHTML='<div class="cblock">'+top()+
        (tracked.length?'<div class="bar"><span>Comparer avec :</span>'+tracked.map(q=>{const off=!F.joueurs[q][role][src]||(!cmp.includes(q)&&cmp.length>=PCMP);return '<button data-c="'+esc(q)+'" class="'+(cmp.includes(q)?'on':'')+'"'+(off?' disabled title="'+(F.joueurs[q][role][src]?PCMP+' joueurs au maximum':'Moins de 5 parties analysées')+'"':'')+'>'+esc(name(q))+'</button>'}).join('')+'</div>':'')+
        '<div class="cbody">'+(few.length?'<p class="warn pf-few">⚠ Moins de '+F.ref_min+' parties : '+few.map(([q,o])=>esc(name(q))+' ('+o.n+')').join(', ')+'. Profil encore peu fiable.</p>':'')+
        '<div class="prec-grid pf-tiles">'+tile('Note Vanilla',me.notes[0])+tile('Avant 15 min',me.notes[1])+tile('Après 15 min',me.notes[2])+'</div>'+
        '<div class="pf-key">'+key('var(--gold)',esc(name(p)))+others.map(x=>key(x[2],esc(name(x[0])))).join('')+(cat?'':key('var(--mute)','Autres joueurs de nos parties (radar)',1))+'</div>'+
        '<div class="pf-cols"><section>'+pvSw+(cat
          ?'<h3>Performance <small>catégories de la Note Vanilla</small></h3><small>D’où vient la Note Vanilla, question par question, en moyenne sur '+plural(v3.n,'partie notée')+'. Plus c’est loin du centre, mieux c’est. Cercle 50 : attendu pour ce champion, à ce poste, dans cette situation. Survie : plus c’est haut, moins il meurt.</small>'+radarV3(v3,v3o)
          :'<h3>Performance'+(v3?' <small>stats de la Note Vanilla</small>':'')+'</h3><small>'+(v3?'Les stats qu’utilise la Note Vanilla, en percentile. ':'')+'Plus c’est loin du centre, mieux c’est. Cercle 50 : joueur moyen.</small>'+radar(me,others,list))+'</section>'+
        '<section><h3>Style de jeu</h3><small>Ni bien ni mal. Au milieu : joueur moyen.</small>'+gauges(me,others)+'</section></div>'+
        '<p class="legend">'+(cat?'Radar : moyennes de la Note Vanilla sur 100, un axe n’apparaît qu’à partir de '+V3MIN+' parties où la question le concerne (pas de Farm ni de Structures en support, Soutien seulement pour les champions qui soignent). Jauges et chiffres : le':'Le')+' chiffre en gras est un percentile : 70 = devant 70 % des joueurs Émeraude+ à ce poste, à champions égaux. À côté, sa vraie valeur. Pour les morts, plus le percentile est haut, moins il meurt. '+(v3&&F.poids?.[role]?'Libellés du radar en gras : ce qui pèse plus de 5 % de la Note Vanilla à ce poste (poids au survol). ':'')+'Aux bouts des jauges : la vraie valeur des 1 % de joueurs Émeraude+ les plus bas et les plus hauts, sur ses champions.'+
        (!cat&&list.includes('soins')&&!me.s.soins?' L’axe des soins et boucliers est masqué : il joue surtout des champions qui n’en ont pas.':'')+
        (low.length?' Le niveau et le patch comptent aussi : dans nos parties, les autres joueurs de ce poste sont eux-mêmes bas en '+low.map(esc).join(', ')+'.':'')+
        ' Références : patchs '+F.patchs.map(esc).join(' et ')+'.</p>'+
        '<details class="dtl"><summary>Voir les chiffres</summary><div class="scroll"><table><thead><tr><th>Stat</th><th>'+esc(name(p))+'</th>'+others.map(x=>'<th>'+esc(name(x[0]))+'</th>').join('')+'<th title="Percentile 50 des joueurs Émeraude+ à ce poste, sur les champions de '+esc(name(p))+'">Joueur moyen</th><th>Autres joueurs de nos parties</th></tr></thead><tbody>'+
          all.map(k=>'<tr><td>'+esc(label(k))+'</td>'+[[p,me],...others].map(x=>{const o=x[1].s[k];return '<td>'+(o?o[0]+' <small class="pf-in">('+val(k,o[1])+')</small>':'–')+'</td>'}).join('')+'<td>'+(me.m?.[k]!=null?'50 <small class="pf-in">('+val(k,me.m[k])+')</small>':'–')+'</td><td>'+(A[k]??'–')+'</td></tr>').join('')+'</tbody></table></div></details></div></div>';
      bindSrc();
      host.querySelectorAll('button[data-v]').forEach(b=>b.onclick=()=>{pv=b.dataset.v;draw()});
      host.querySelectorAll('button[data-c]').forEach(b=>b.onclick=()=>{const q=b.dataset.c;cmp=cmp.includes(q)?cmp.filter(x=>x!==q):[...cmp,q];draw()});
    };
    draw();
  }).catch(e=>{console.error(e);host.innerHTML='<p class="empty">Profil momentanément indisponible.</p>'});
}

function scatterRender(p,role){
  let min=1;
  return (host,R,src)=>{
    const tot=R.length,m={};R.forEach(r=>(m[r.champ]??=[]).push(r));
    const all=Object.entries(m).map(([c,x])=>{const g=x.filter(r=>r.gd15!=null);return{c,n:x.length,wr:100*x.filter(r=>r.win).length/x.length,gd:g.length?g.reduce((a,r)=>a+r.gd15,0)/g.length:null,rate:100*x.length/tot}});
    const bind=()=>{const i=host.querySelector('#smin');if(i)i.onchange=()=>{min=Math.max(1,+i.value||1);draw()}};
    const draw=()=>{
      const L=all.filter(o=>o.n>=min&&o.gd!=null).sort((a,b)=>b.rate-a.rate);
      const head='<div class="bar"><label>Parties minimum par champion <input id="smin" type="number" min="1" value="'+min+'" style="width:64px"></label><span>'+tot+' parties</span></div>';
      const badges='<div class="bar" style="flex-wrap:wrap;gap:6px"><small>Champions :</small>'+
        L.map((o,i)=>'<button type="button" class="sc-badge" data-idx="'+i+'">'+esc(o.c)+' <small>('+o.n+')</small></button>').join('')+'</div>';
      
        if(!L.length){host.innerHTML=head+'<p class="empty">Aucun champion avec au moins '+min+' partie(s) et des stats @15.</p>';bind();return}
      const rmax=Math.max(...L.map(o=>o.rate)),size=r=>26+54*Math.sqrt(r/rmax);
      const xh=Math.min(50,Math.max(Math.max(...L.map(o=>Math.abs(o.wr-50)))*1.25,5));
      const yh=Math.max(Math.max(...L.map(o=>Math.abs(o.gd)))*1.25,100);
      const x0=72,x1=640,y0=16,y1=462;
      const X=v=>x0+Math.min(1,Math.max(0,(v-(50-xh))/(2*xh)))*(x1-x0);
      const Y=v=>y1-Math.min(1,Math.max(0,(v+yh)/(2*yh)))*(y1-y0);
      let s='';
      [-1,-.5,0,.5,1].forEach(f=>{
        const wv=Math.min(100,Math.max(0,Math.round(50+f*xh)));
        s+='<text x="'+X(wv).toFixed(1)+'" y="'+(y1+17)+'" text-anchor="middle" font-size="11" fill="var(--mute)">'+wv+' %</text>'+
           '<text x="'+(x0-8)+'" y="'+(Y(f*yh)+4).toFixed(1)+'" text-anchor="end" font-size="11" fill="var(--mute)">'+num(f*yh,0,1)+'</text>';
      });
      s+='<line x1="'+X(50).toFixed(1)+'" x2="'+X(50).toFixed(1)+'" y1="'+y0+'" y2="'+y1+'" stroke="var(--mute)"/><line x1="'+x0+'" x2="'+x1+'" y1="'+Y(0).toFixed(1)+'" y2="'+Y(0).toFixed(1)+'" stroke="var(--mute)" stroke-dasharray="5 4"/>';
      L.forEach((o,i)=>{
        const cx=X(o.wr).toFixed(1),cy=Y(o.gd).toFixed(1),d=size(o.rate),rr=(d/2).toFixed(1);
        s+='<g class="sc-pt" data-idx="'+i+'"><title>'+esc(o.c)+' : '+o.n+' partie(s), winrate '+num(o.wr)+' %, écart d’or @15 '+num(o.gd,0,1)+', playrate '+num(o.rate,1)+' %</title><clipPath id="sc'+i+'"><circle cx="'+cx+'" cy="'+cy+'" r="'+rr+'"/></clipPath>'+
          '<circle cx="'+cx+'" cy="'+cy+'" r="'+rr+'" fill="var(--line)"/><image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(o.c)+'.png" x="'+(cx-d/2).toFixed(1)+'" y="'+(cy-d/2).toFixed(1)+'" width="'+d.toFixed(1)+'" height="'+d.toFixed(1)+'" clip-path="url(#sc'+i+')" preserveAspectRatio="xMidYMid slice"/>'+
          '<circle cx="'+cx+'" cy="'+cy+'" r="'+rr+'" fill="none" stroke="var(--mute)" stroke-width="1.5"/><text x="'+cx+'" y="'+(+cy+d/2+12).toFixed(1)+'" text-anchor="middle" font-size="10" fill="var(--ink)">'+esc(o.c)+'</text></g>';
      });
      s+='<text x="730" y="26" text-anchor="middle" font-size="11" fill="var(--mute)">Playrate</text><text x="730" y="40" text-anchor="middle" font-size="11" fill="var(--mute)">sur le rôle</text>';
      let ly=56;
      [...new Set([1,.5,.2].map(f=>Math.max(1,Math.round(rmax*f))))].sort((a,b)=>b-a).forEach(v=>{
        const d=size(v);s+='<circle cx="730" cy="'+(ly+d/2).toFixed(1)+'" r="'+(d/2).toFixed(1)+'" fill="var(--line)" stroke="var(--mute)" stroke-width="1.5"/><text x="730" y="'+(ly+d+14).toFixed(1)+'" text-anchor="middle" font-size="11" fill="var(--ink)">'+v+' %</text>';ly+=d+34;
      });
      s+='<text x="'+((x0+x1)/2)+'" y="506" text-anchor="middle" font-size="12" fill="var(--mute)">← Perd plus qu’il ne gagne     Winrate du champion (%)     Gagne plus →</text>'+
         '<text transform="translate(16,'+((y0+y1)/2)+') rotate(-90)" text-anchor="middle" font-size="12" fill="var(--mute)">← Perd sa lane     Écart d’or @ 15 min     Gagne sa lane →</text>';
      host.innerHTML=head+badges+'<div class="scroll"><svg class="chartsvg" viewBox="0 0 800 520">'+s+'</svg></div><p class="legend">'+esc(p.split('#')[0])+' – '+roleName(role)+' : '+L.length+' champion(s), minimum '+min+' partie(s). Taille de l’icône = playrate du champion sur ce rôle. Survole une icône pour le détail.</p>';
      const pts=[...host.querySelectorAll('.sc-pt')];
      // Chrome/Brave : déplacer un nœud dans le DOM (appendChild) remet son style à zéro et annule
      // la transition CSS. On ne déplace donc l'élément qu'à l'entrée (pour le passer au premier plan),
      // on force le calcul du style à scale(1) AVANT d'ajouter .is-focus pour que l'agrandissement
      // soit animé, et on ne réordonne plus rien à la sortie pour que le rétrécissement le soit aussi.
      const focusIdx=idx=>{
        const target=pts.find(el=>+el.dataset.idx===idx);
        const parent=target?.parentNode;
        if(!parent)return;
        if(parent.lastElementChild!==target){
          parent.appendChild(target);
          void getComputedStyle(target).transform;
        }
        target.classList.add('is-focus');
      };
      const unfocusIdx=idx=>{
        const target=pts.find(el=>+el.dataset.idx===idx);
        if(target)target.classList.remove('is-focus');
      };
      pts.forEach(g=>{
        const idx=+g.dataset.idx;
        g.addEventListener('mouseenter',()=>focusIdx(idx));
        g.addEventListener('mouseleave',()=>unfocusIdx(idx));
      });
      host.querySelectorAll('.sc-badge').forEach(b=>{
        const idx=+b.dataset.idx;
        b.addEventListener('mouseenter',()=>focusIdx(idx));
        b.addEventListener('mouseleave',()=>unfocusIdx(idx));
      });
      bind();
    };
    draw();
  };
}

// ---------- fiche champion (méta : /champion_api, champion_meta.py) ----------
// Winrate et true winrate du dernier patch lolalytics, blindabilité, Δ2 multi-patchs des matchups et synergies.
const MLANES=['top','jungle','middle','bottom','support'];
const META_PR=.5;   // pick rate minimum (%) d'un adversaire / allié pour le filtre « méta »
const mApi=q=>fetch('champion_api?'+q).then(async r=>{
  if(r.status===404)throw new Error('service momentanément indisponible');
  const j=await r.json().catch(()=>({error:'réponse invalide ('+r.status+')'}));if(!r.ok||j.error)throw new Error(j.error||r.status);return j});
function metaChampion(){
  const q=new URLSearchParams(location.search);
  let LIST=null,C=null,champ=q.get('c')||'',role=MLANES.includes(q.get('r'))?q.get('r'):'',kind='matchups',lane=null,metaOnly=true,sk='d2',sdir=1;
  const nm=c=>esc(NAMES[champId(c)]||c),ic=(c,s)=>img(champId(c),s,1);
  const link=(c,l)=>'champion?c='+encodeURIComponent(c)+'&r='+l;
  const pct=(v,d=1)=>v==null?'–':num(v,d)+' %';
  const d2c=v=>v<=-2?'var(--red)':v<0?'#e67e22':v<2?'var(--blue)':'var(--win)';
  const fail=e=>{app.innerHTML='<h1>Fiche champion</h1><p class="empty">Impossible de charger les données : '+esc(e.message||e)+'</p>'};
  const defLane=k=>k==='matchups'?C.role:C.role==='support'?'bottom':C.role==='bottom'?'support':C.role==='jungle'?'middle':'jungle';
  const load=(c,r)=>mApi('c='+encodeURIComponent(c)+'&r='+r).then(d=>{
    C=d;champ=d.champ;role=d.role;lane=defLane(kind);
    history.replaceState(null,'',link(champ,role));document.title=(NAMES[champId(champ)]||champ)+' – Fiche champion';draw();
  }).catch(fail);
  mApi('').then(L=>{LIST=L;
    if(!role)role='middle';
    if(!champ)champ=(L.roles[role].find(o=>o.d2)||L.roles[role][0]||{}).c||'';
    load(champ,role)}).catch(fail);

  // ---------- blocs ----------
  const tile=(t,v,sub,col)=>'<div class="st"><small>'+t+'</small><b'+(col?' style="color:'+col+'"':'')+'>'+v+'</b><small>'+sub+'</small></div>';
  const hero=()=>{
    const P=C.patch,B=C.blind,tier=P?.tier_wr;
    const wrCol=v=>v==null||tier==null?'':v>=tier+1?'var(--win)':v<=tier-1?'var(--red)':'';
    const pc=B?.p_counter_matchups_synergies,pm=B?.p_counter_matchups;
    const bcol=v=>v==null?'':v<.3?'var(--win)':v<.5?'var(--gold)':'var(--red)';
    const btier=v=>v==null?'':v<.3?'très bon blind':v<.5?'blind correct':'contre-pick';
    return '<section class="hero mhero"><div class="pic">'+ic(champ,112)+'</div><div class="hi"><div class="meta"><b>'+lname(role)+'</b>'+
      (P?'<span>Patch '+esc(P.patch)+'</span>'+(P.note?'<span>Tier '+esc(P.note)+'</span>':'')+(P.role_rank?'<span>Rang '+esc(P.role_rank)+'</span>':''):'<span>Pas de données de patch</span>')+'</div>'+
      '<h1>'+nm(champ)+'</h1>'+
      (C.roles.length>1?'<p>Aussi joué : '+C.roles.filter(l=>l!==role).map(l=>'<a class="ext" href="'+link(champ,l)+'" data-go="'+l+'">'+lname(l)+'</a>').join(' · ')+'</p>':'')+'</div>'+
      '<div class="stats">'+
      tile('Winrate',pct(P?.wr,2),P?num(P.games)+' parties · moy. '+pct(tier,2):'patch indisponible',wrCol(P?.wr))+
      tile('True winrate',pct(P?.true_wr,2),P?'ajusté · '+num(P.true_wr-P.wr,2,1)+' pts vs brut':'patch indisponible',wrCol(P?.true_wr))+
      tile('Pick / ban',P?num(P.pr,1)+' %':'–',P?'ban '+pct(P.br):'')+
      tile('Blindabilité',pc==null?'–':num(100*pc)+' %',pc==null?'hors méta (blindability)':btier(pc)+' · '+B.rank_matchups_synergies+'e / '+B.n_role,bcol(pc))+
      tile('Sans synergies',pm==null?'–':num(100*pm)+' %',pm==null?'':btier(pm)+' · '+B.rank_matchups+'e / '+B.n_role,bcol(pm))+
      '</div></section>';
  };
  const biasBox=()=>{
    const P=C.patch;if(!P)return '<p class="legend">Aucune donnée pour '+nm(champ)+' en '+lname(role)+' dans le fichier lolalytics du dernier patch : winrate et true winrate indisponibles.</p>';
    const chips=[...MLANES.map(l=>['vs '+lname(l),P.bias.matchups[l]]),...MLANES.filter(l=>l!==role).map(l=>['avec '+lname(l),P.bias.synergies[l]])];
    return '<details class="dtl mbias"><summary>Du winrate au true winrate : biais de sélection retirés ('+num(P.wr-P.true_wr,2,1)+' pts au total)</summary><div class="adv-terms">'+
      chips.map(([t,v])=>'<span><small>'+t+'</small><b style="color:'+(v>.05?'var(--red)':v<-.05?'var(--win)':'var(--mute)')+'">'+num(v,2,1)+'</b></span>').join('')+'</div>'+
      '<p class="legend">Biais d’un rôle = winrate brut − winrate repondéré par les pick rates du patch dans ce rôle. Positif : '+nm(champ)+' est plus souvent pris face à (ou avec) des champions qui l’arrangent qu’au hasard du méta. True winrate = brut − somme des biais.</p></details>';
  };
  const rows=k=>MLANES.flatMap(l=>(C[k][l]||[]).map(r=>({l,o:r[0],d:r[1],ci:r[2],pr:r[3],wr:r[4],g:r[5]})));
  const keep=r=>!metaOnly||(r.pr!=null&&r.pr>=META_PR);
  const topBox=(title,k,sign)=>{
    const L=rows(k).filter(keep).sort((a,b)=>sign*(a.d-b.d)).slice(0,5);
    return '<div class="adv-ban mtop"><div class="adv-ban-h"><b>'+title+'</b><small>'+(k==='matchups'?'tous rôles adverses':'tous rôles alliés')+'</small></div>'+
      (L.length?'<ol>'+L.map(r=>'<li>'+ic(r.o,38)+'<span><b><a class="pl" href="'+link(r.o,r.l)+'">'+nm(r.o)+'</a> <em class="rs mlane">'+lname(r.l)+'</em></b><small>'+
        (r.pr==null?'hors patch':num(r.pr,1)+' % pick')+(r.wr!=null?' · '+num(r.wr,1)+' % sur '+num(r.g)+' parties (patch)':'')+'</small></span><b class="mval" style="color:'+d2c(r.d)+'">'+num(r.d,1,1)+'<small>±'+num(r.ci,1)+'</small></b></li>').join('')+'</ol>'
        :'<p class="legend">Aucune donnée.</p>')+'</div>';
  };
  // nuage : icônes placées selon le Δ2, empilées sans chevauchement
  const strip=L=>{
    if(!L.length)return '<p class="empty">Aucun champion pour ce filtre.</p>';
    const abs=L.map(r=>Math.abs(r.d)).sort((a,b)=>a-b),lim=Math.max(4,Math.ceil(abs[Math.floor(.97*(abs.length-1))]));
    const W=960,pl=24,pr_=24,X=v=>pl+(Math.max(-lim,Math.min(lim,v))+lim)/(2*lim)*(W-pl-pr_);
    let d=34,off;for(;;){off=beeswarm(L.map(r=>X(r.d)),d*1.04);if(Math.max(...off.map(Math.abs))+d/2<=150||d<16)break;d*=.9}
    const half=Math.max(...off.map(Math.abs))+d/2+6,top=34,mid=top+half,H=mid+half+34,f=v=>v.toFixed(1);
    const w=L.reduce((a,r)=>a+(r.pr||0),0),mean=w?L.reduce((a,r)=>a+r.d*(r.pr||0),0)/w:null,thr=C.blind?.params?.counter_threshold??-2;
    let s='<svg viewBox="0 0 '+W+' '+H+'" class="mstrip" role="img" aria-label="Δ2 de '+nm(champ)+' '+(kind==='matchups'?'face aux':'avec les')+' '+lname(lane)+'">'+
      '<defs><clipPath id="mclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>'+
      '<rect x="'+pl+'" y="'+(top-6)+'" width="'+f(X(thr)-pl)+'" height="'+f(2*half+12)+'" class="mbad"/>';
    for(let t=-lim;t<=lim;t++){const x=X(t);s+='<line x1="'+f(x)+'" x2="'+f(x)+'" y1="'+(top-6)+'" y2="'+f(H-28)+'" class="'+(t?'mg':'m0')+'"/>'+
      (t%(lim>6?2:1)===0?'<text x="'+f(x)+'" y="'+f(H-10)+'" text-anchor="middle" class="ml">'+(t>0?'+':t<0?'−':'')+Math.abs(t)+'</text>':'')}
    s+='<text x="'+f(X(thr))+'" y="'+(top-12)+'" text-anchor="middle" class="ml mthr">seuil '+num(thr,0,1).replace('-','−')+'</text>';
    if(mean!=null)s+='<line x1="'+f(X(mean))+'" x2="'+f(X(mean))+'" y1="'+(top-6)+'" y2="'+f(H-28)+'" class="mmean"/><text x="'+f(X(mean))+'" y="16" text-anchor="middle" class="ml mmt">moy. pondérée '+num(mean,2,1)+'</text>';
    L.forEach((r,i)=>{const x=X(r.d),y=mid+off[i];
      s+='<a href="'+link(r.o,lane)+'"><g class="mpt"><title>'+nm(r.o)+' : '+num(r.d,2,1)+' ± '+num(r.ci,2)+' pts'+(r.pr!=null?' · '+num(r.pr,1)+' % pick':'')+(r.wr!=null?' · '+num(r.wr,1)+' % ('+num(r.g)+' parties, patch)':'')+'</title>'+
        '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(d/2)+'" fill="'+d2c(r.d)+'"/>'+
        '<image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(champId(r.o))+'.png" x="'+f(x-d/2+2.5)+'" y="'+f(y-d/2+2.5)+'" width="'+f(d-5)+'" height="'+f(d-5)+'" clip-path="url(#mclip)"'+(r.pr!=null&&r.pr>=META_PR?'':' opacity=".45"')+'/></g></a>'});
    return s+'</svg>';
  };
  const table=L=>{
    if(!L.length)return '';
    const lim=Math.max(...L.map(r=>Math.abs(r.d)+r.ci),1),pos=v=>50+50*Math.max(-1,Math.min(1,v/lim));
    const S=[...L].sort((a,b)=>sk==='o'?sdir*nm(a.o).localeCompare(nm(b.o)):sdir*((a[sk]??-1e9)-(b[sk]??-1e9)));
    const th=(k,t)=>'<th class="s'+(k===sk?' cur':'')+'" data-k="'+k+'">'+t+(k===sk?(sdir>0?' ▴':' ▾'):'')+'</th>';
    return '<div class="scroll"><table class="mtab"><thead><tr>'+th('o',kind==='matchups'?'Adversaire':'Allié')+th('pr','Pick rate')+'<th class="mbarh">Δ2 (pts de winrate, multi-patchs)</th>'+th('d','Δ2')+th('wr','Winrate patch')+'</tr></thead><tbody>'+
      S.map(r=>{const a=pos(Math.min(0,r.d)),b=pos(Math.max(0,r.d));
        return '<tr class="'+(r.pr!=null&&r.pr>=META_PR?'':'moff')+'"><td><a class="cell pl" href="'+link(r.o,lane)+'">'+ic(r.o,26)+'<span>'+nm(r.o)+'</span></a></td><td>'+(r.pr==null?'–':num(r.pr,2)+' %')+'</td>'+
        '<td class="mbarc"><div class="mbar"><i style="left:'+a.toFixed(1)+'%;width:'+(b-a).toFixed(1)+'%;background:'+d2c(r.d)+'"></i><u style="left:'+pos(r.d-r.ci).toFixed(1)+'%;width:'+(pos(r.d+r.ci)-pos(r.d-r.ci)).toFixed(1)+'%"></u></div></td>'+
        '<td style="color:'+d2c(r.d)+';font-weight:700">'+num(r.d,2,1)+' <small>±'+num(r.ci,2)+'</small></td><td>'+(r.wr==null?'–':num(r.wr,1)+' % <small>'+num(r.g)+'</small>')+'</td></tr>'}).join('')+'</tbody></table></div>';
  };
  const explorer=()=>{
    const lanes=MLANES.filter(l=>kind==='matchups'||l!==role);
    if(!lanes.includes(lane))lane=defLane(kind);
    const all=(C[kind][lane]||[]).map(r=>({o:r[0],d:r[1],ci:r[2],pr:r[3],wr:r[4],g:r[5]})),L=all.filter(keep);
    return '<section class="mexp"><h2>Δ2 '+(kind==='matchups'?'des matchups':'des synergies')+'</h2><div class="bar">'+
      [['matchups','Matchups'],['synergies','Synergies']].map(([k,t])=>'<button data-kind="'+k+'" class="'+(k===kind?'on':'')+'">'+t+'</button>').join('')+
      '<span class="msep"></span>'+lanes.map(l=>'<button data-lane="'+l+'" class="'+(l===lane?'on':'')+'">'+(kind==='matchups'?'vs ':'avec ')+lname(l)+'</button>').join('')+
      '<label class="mchk"><input type="checkbox" id="mmeta"'+(metaOnly?' checked':'')+'> Méta uniquement (pick ≥ '+num(META_PR,1)+' %)</label><span>'+L.length+' / '+all.length+'</span></div>'+
      '<div class="cbody">'+strip(L)+'</div>'+table(L)+
      '<p class="legend">Δ2 = winrate réel de la paire − winrate attendu d’après les true winrates des deux champions, moyenné sur les patchs (± = intervalle à 95 %). '+
      (kind==='matchups'?'À droite : bon matchup pour '+nm(champ)+'. ':'À droite : bonne synergie. ')+'Zone rouge : sous le seuil de counter. Taille du méta : pick rate du patch '+esc(C.patch?.patch||'–')+' (icônes pâles = hors méta). Clic sur un champion : sa fiche.</p></section>';
  };

  // ---------- profil du patch : stats brutes, winrate par durée, base de joueurs ----------
  const RAW_FR={'Kills':'Kills','Deaths':'Morts','Assists':'Assists','Max Kill Spree':'Meilleure série','Gold':'Or','Minions Killed':'Sbires tués',
    'Jungle CS':'CS jungle','Total Damage':'Dégâts totaux','Physical Damage':'Dégâts physiques','Magic Damage':'Dégâts magiques','True Damage':'Dégâts bruts',
    'Damage Taken':'Dégâts subis','Healing':'Soins'};
  const rawBox=P=>{
    const R=P.raw_stats;if(!R)return '';const N=P.raw_n||1;
    const keys=Object.keys(RAW_FR).filter(k=>R[k]).concat(Object.keys(R).filter(k=>!RAW_FR[k]));
    return '<div class="mraw">'+keys.map(k=>{const [v,rk]=R[k],p=N>1?100*(N-rk)/(N-1):50;
      return '<div class="mrs" title="'+esc(k)+' : rang '+rk+' sur '+N+' en '+lname(role)+' (1 = valeur la plus élevée)"><small>'+esc(RAW_FR[k]||k)+'</small><b>'+num(v,v>=100?0:2)+'</b>'+
        '<span class="mrk"><i style="width:'+p.toFixed(0)+'%"></i></span><small>'+rk+'<sup>e</sup> / '+N+'</small></div>'}).join('')+'</div>';
  };
  const lengthBox=P=>{
    const L=P.wr_length||[];if(!L.length)return '<p class="legend">Pas de winrate par durée de partie.</p>';
    const RA={};(P.role_wr_length||[]).forEach(b=>RA[b.game_length]=b.winrate);
    const vals=[...L.map(b=>b.winrate),...Object.values(RA),P.wr].filter(v=>v!=null);
    const lo=Math.floor(Math.min(...vals)-1),hi=Math.ceil(Math.max(...vals)+1);
    const W=480,H=250,l=42,r=12,t=16,b=36,X=i=>l+(i+.5)*(W-l-r)/L.length,Y=v=>t+(hi-v)/(hi-lo)*(H-t-b),f=v=>v.toFixed(1);
    let s='<svg viewBox="0 0 '+W+' '+H+'" class="mlen" role="img" aria-label="Winrate selon la durée de partie">';
    const step=hi-lo>12?4:hi-lo>6?2:1;
    for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step)s+='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+f(Y(v))+'" y2="'+f(Y(v))+'" class="'+(v===50?'m0':'mg')+'"/><text x="'+(l-6)+'" y="'+f(Y(v)+4)+'" text-anchor="end" class="ml">'+v+' %</text>';
    const line=(pts,cls)=>'<polyline points="'+pts.map(([x,y])=>f(x)+','+f(y)).join(' ')+'" class="'+cls+'"/>';
    const ra=L.map((b,i)=>RA[b.game_length]==null?null:[X(i),Y(RA[b.game_length])]).filter(Boolean);
    if(ra.length)s+=line(ra,'mlr');
    s+=line(L.map((b,i)=>[X(i),Y(b.winrate)]),'mlc');
    L.forEach((b,i)=>{const d=RA[b.game_length];
      s+='<g><title>'+esc(b.game_length)+' min : '+num(b.winrate,2)+' %'+(d!=null?' (moy. du rôle '+num(d,2)+' %)':'')+'</title><circle cx="'+f(X(i))+'" cy="'+f(Y(b.winrate))+'" r="5" class="mlp" style="fill:'+(d==null?'var(--gold)':b.winrate>=d+1?'var(--win)':b.winrate<=d-1?'var(--red)':'var(--gold)')+'"/>'+
        '<text x="'+f(X(i))+'" y="'+f(Y(b.winrate)-10)+'" text-anchor="middle" class="mlv">'+num(b.winrate,1)+'</text>'+
        '<text x="'+f(X(i))+'" y="'+(H-14)+'" text-anchor="middle" class="ml">'+esc(b.game_length)+'</text></g>'});
    s+='<text x="'+((l+W-r)/2)+'" y="'+(H-1)+'" text-anchor="middle" class="ml">durée de partie (min)</text>';
    return s+'</svg><p class="legend"><span class="mkey mkc"></span>'+nm(champ)+' <span class="mkey mkr"></span>moyenne du rôle (pondérée par les parties). Point vert / rouge : au moins 1 pt au-dessus / en dessous de la moyenne du rôle.</p>';
  };
  const PBQ=(b,d)=>b>=1?(d>=1?['Populaire','beaucoup de joueurs, qui le jouent beaucoup']:['Large','beaucoup de joueurs, qui le jouent peu']):(d>=1?['Niche','peu de joueurs, mais fidèles']:['Impopulaire','peu de joueurs, qui le jouent peu']);
  const baseBox=P=>{
    const pb=P.playerbase,A=P.role_playerbase||[];if(!pb||!A.length)return '<p class="legend">Pas de données de base de joueurs.</p>';
    const bs=A.map(a=>a[1]).concat(pb.breadth),ds=A.map(a=>a[2]).concat(pb.depth),lg=Math.log;
    const span=(v,m)=>Math.max(Math.abs(lg(Math.min(...v))),Math.abs(lg(Math.max(...v))))*1.1||m;
    const sb=span(bs,1),sd=span(ds,.3),W=480,H=320,l=14,r=14,t=14,b=30;
    const X=v=>l+(lg(v)/sb+1)/2*(W-l-r),Y=v=>t+(1-lg(v)/sd)/2*(H-t-b),f=v=>v.toFixed(1);
    let s='<svg viewBox="0 0 '+W+' '+H+'" class="mpb" role="img" aria-label="Base de joueurs normalisée">';
    [['Niche',l+8,t+16,'start'],['Populaire',W-r-8,t+16,'end'],['Impopulaire',l+8,H-b-8,'start'],['Large',W-r-8,H-b-8,'end']].forEach(([q,x,y,a])=>
      s+='<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" class="mq'+(q===PBQ(pb.breadth,pb.depth)[0]?' on':'')+'">'+q+'</text>');
    s+='<line x1="'+f(X(1))+'" x2="'+f(X(1))+'" y1="'+t+'" y2="'+(H-b)+'" class="m0"/><line x1="'+l+'" x2="'+(W-r)+'" y1="'+f(Y(1))+'" y2="'+f(Y(1))+'" class="m0"/>';
    A.filter(a=>a[0]!==champ).forEach(a=>s+='<a href="'+link(a[0],role)+'"><circle cx="'+f(X(a[1]))+'" cy="'+f(Y(a[2]))+'" r="'+f(3+Math.sqrt(a[3]||0)*1.6)+'" class="mpo"><title>'+nm(a[0])+' · breadth '+num(a[1],2)+' · depth '+num(a[2],2)+(a[3]!=null?' · '+num(a[3],1)+' % pick':'')+'</title></circle></a>');
    const x=X(pb.breadth),y=Y(pb.depth),d=34;
    s+='<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+(d/2+2)+'" fill="var(--gold)"/><image href="https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/champion/'+encodeURIComponent(champId(champ))+'.png" x="'+f(x-d/2)+'" y="'+f(y-d/2)+'" width="'+d+'" height="'+d+'" clip-path="url(#mpclip)"><title>'+nm(champ)+'</title></image>';
    s+='<text x="'+((l+W-r)/2)+'" y="'+(H-8)+'" text-anchor="middle" class="ml">breadth (nombre de joueurs) →</text>'+
      '<text x="'+f(X(1)+6)+'" y="'+(t+36)+'" class="ml">↑ depth (parties par joueur)</text>';
    return s+'<defs><clipPath id="mpclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs></svg>';
  };
  const profile=()=>{
    const P=C.patch;if(!P||!(P.raw_stats||P.wr_length||P.playerbase))return '';
    const q=P.playerbase?PBQ(P.playerbase.breadth,P.playerbase.depth):null;
    return '<section class="mprof"><h2>Profil du patch '+esc(P.patch)+' <small>données lolalytics, '+lname(role)+'</small></h2>'+
      (P.raw_stats?'<h3 class="adv-sub">Stats moyennes par partie <small>barre = position dans le rôle, du plus bas au plus haut</small></h3>'+rawBox(P):'')+
      '<div class="mcols"><div class="cbody"><h3 class="adv-sub">Winrate selon la durée de partie</h3>'+lengthBox(P)+'</div>'+
      '<div class="cbody"><h3 class="adv-sub">Base de joueurs normalisée'+(q?' <small>'+q[0]+'</small>':'')+'</h3>'+baseBox(P)+
      (q?'<p class="legend"><b>'+q[0]+'</b> : '+q[1]+' (breadth '+num(P.playerbase.breadth,2)+' · depth '+num(P.playerbase.depth,2)+'). Breadth = nombre de joueurs différents qui le jouent, depth = parties jouées par joueur ; 1 = moyenne, échelles logarithmiques. Points : les autres champions du rôle (taille = pick rate).</p>':'')+'</div></div></section>';
  };

  // ---------- rendu ----------
  const draw=()=>{
    document.querySelectorAll('.splash').forEach(e=>e.remove());
    document.body.insertAdjacentHTML('beforeend','<div class="splash"><img src="https://ddragon.leagueoflegends.com/cdn/img/champion/splash/'+encodeURIComponent(champId(champ))+'_0.jpg" alt="" onerror="this.parentNode.remove()"></div>');
    const opts=(LIST?.roles[role]||[]);
    app.innerHTML='<h1>Fiche champion</h1><div class="bar mpick"><label>Rôle <select id="mrole">'+MLANES.map(l=>'<option value="'+l+'"'+(l===role?' selected':'')+'>'+lname(l)+'</option>').join('')+'</select></label>'+
      '<span class="adv-ac"><input id="msearch" placeholder="Chercher un champion…" aria-label="Champion" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="mlist" autocomplete="off"><ul id="mlist" class="adv-ac-list" role="listbox" hidden></ul></span>'+
      '<small>'+opts.length+' champions en '+lname(role)+(LIST?.patch?' · patch '+esc(LIST.patch):'')+'</small></div>'+
      hero()+biasBox()+profile()+'<div id="mblind"></div>'+
      '<div class="adv-bans mtops">'+topBox('5 plus gros counters','matchups',1)+topBox('5 meilleures synergies','synergies',-1)+'</div>'+
      explorer();
    champBlindChart($('#mblind'),champ,role,c=>link(c,role));
    // navigation
    $('#mrole').onchange=e=>{const r=e.target.value,o=LIST.roles[r];load(o.some(x=>x.c===champ)?champ:(o.find(x=>x.d2)||o[0]).c,r)};
    app.querySelectorAll('[data-go]').forEach(a=>a.onclick=e=>{e.preventDefault();load(champ,a.dataset.go)});
    app.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;lane=defLane(kind);draw()});
    app.querySelectorAll('[data-lane]').forEach(b=>b.onclick=()=>{lane=b.dataset.lane;draw()});
    $('#mmeta').onchange=e=>{metaOnly=e.target.checked;draw()};
    app.querySelectorAll('.mtab th.s').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(k===sk)sdir=-sdir;else{sk=k;sdir=k==='pr'||k==='wr'?-1:1}draw()});
    // recherche : champions du rôle choisi (triés par pick rate), Entrée ou clic pour ouvrir
    const inp=$('#msearch'),ul=$('#mlist');let hits=[],hi=0;
    const render=()=>{const s=nz(inp.value);
      hits=opts.filter(o=>!s||nz(NAMES[champId(o.c)]||o.c).includes(s)||nz(o.c).includes(s)).slice(0,40);hi=Math.min(hi,Math.max(0,hits.length-1));
      ul.innerHTML=hits.length?hits.map((o,i)=>'<li role="option" data-c="'+esc(o.c)+'" class="'+(i===hi?'on':'')+'" aria-selected="'+(i===hi)+'">'+ic(o.c,24)+'<span>'+nm(o.c)+'</span><small>'+(o.pr==null?'–':num(o.pr,1)+' %')+'</small></li>').join(''):'<li class="none">Aucun champion</li>';
      ul.hidden=false;inp.setAttribute('aria-expanded','true');const on=ul.querySelector('li.on');if(on)on.scrollIntoView({block:'nearest'})};
    const close=()=>{ul.hidden=true;inp.setAttribute('aria-expanded','false')};
    inp.onfocus=()=>{hi=0;render()};inp.oninput=()=>{hi=0;render()};inp.onblur=()=>setTimeout(close,120);
    inp.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();hi=(hi+(e.key==='ArrowDown'?1:-1)+hits.length)%Math.max(1,hits.length);render()}
      else if(e.key==='Enter'){e.preventDefault();if(hits[hi])load(hits[hi].c,role)}else if(e.key==='Escape')close()};
    ul.onmousedown=e=>{const li=e.target.closest('li[data-c]');if(li){e.preventDefault();load(li.dataset.c,role)}};
  };
}
const lname=l=>LANE_FR[l]||l;

// ---------- onglet Replays : heatmaps, jungle et récaps tirés des replays du client (replays_site.py → rc/) ----------
const RC={S:360,min:-120,mx:14870,my:14980,
  px:x=>(x+120)/(14870+120)*360,py:y=>360-(y+120)/(14980+120)*360,
  P:[['0-15 min',0],['15-30 min',1],['30 min +',2]],
  camp:{Bleu:'Bleu',Gromp:'Gromp',Loups:'Loups',Raptors:'Raptors',Rouge:'Rouge',Krugs:'Krugs'}};
// fond des cartes : photo de la carte actuelle (bushs compris, python replays_client.py --carte), même cadre que les positions ;
// à défaut, l'ancienne carte de Data Dragon (sans bushs)
const rcMap=()=>'https://ddragon.leagueoflegends.com/cdn/'+VER+'/img/map/map11.png';
const rcImg=()=>'<img src="assets/carte.webp" alt="" onerror="this.onerror=null;this.src=\''+rcMap()+'\'">';
const rcChamp=c=>esc(NAMES[c]||c);
// dessine une heatmap (cellules [x,y,n] de la grille G) sur un canvas posé sur la carte
function rcHeat(cv,cells,G,blur=7){
  const S=RC.S,sm=document.createElement('canvas');sm.width=sm.height=G;
  const d=new Float32Array(G*G);cells.forEach(([x,y,n])=>d[(G-1-y)*G+x]+=n);
  const mx=Math.max(...d,0);const c=cv.getContext('2d');c.clearRect(0,0,S,S);if(!mx)return 0;
  const sc=sm.getContext('2d'),im=sc.createImageData(G,G);
  d.forEach((v,i)=>{const t=Math.sqrt(v/mx);im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=Math.round(t*255);im.data[i*4+3]=255});
  sc.putImageData(im,0,0);c.filter='blur('+blur+'px)';c.imageSmoothingEnabled=true;c.drawImage(sm,0,0,S,S);c.filter='none';
  const o=c.getImageData(0,0,S,S),D=o.data;let top=1;for(let i=0;i<D.length;i+=4)if(D[i]>top)top=D[i];  // le flou dilue les points isolés : on renormalise
  const ramp=[[40,90,255],[40,220,120],[255,230,40],[255,60,40]];
  for(let i=0;i<D.length;i+=4){const t=D[i]/top;if(t<.08){D[i+3]=0;continue}
    const f=Math.min(.999,t)*(ramp.length-1),k=Math.floor(f),u=f-k,a=ramp[k],b=ramp[k+1];
    D[i]=a[0]+(b[0]-a[0])*u;D[i+1]=a[1]+(b[1]-a[1])*u;D[i+2]=a[2]+(b[2]-a[2])*u;D[i+3]=Math.round(Math.min(.85,t*1.3)*255)}
  c.putImageData(o,0,0);return d.reduce((a,b)=>a+b,0)}
const rcBox=(title,inner)=>'<figure class="rcbox"><figcaption>'+title+'</figcaption><div class="rcmap">'+rcImg()+''+inner+'</div></figure>';
function replaysTab(host,p,role){
  host.innerHTML='<p class="empty">Chargement…</p>';
  rcIndex().then(X=>{
    const E=X&&X.players[p]&&X.players[p][role];
    if(!E||!E.games.length){host.innerHTML='<p class="empty">Aucun replay enregistré pour '+esc(p.split('#')[0])+' en '+roleName(role)+'. Les replays sont enregistrés depuis le client LoL avec replays_client.py.</p>';return}
    const G=X.grid,cnt={};E.games.forEach(g=>cnt[g.champ]=(cnt[g.champ]||0)+1);
    const champs=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]);
    const nSide=sd=>E.games.filter(g=>g.side===sd).length;
    host.innerHTML='<div class="bar"><label>Champion <select id="rcc"><option value="">Tous ('+E.games.length+' parties)</option>'+
      champs.map(c=>'<option value="'+esc(c)+'">'+rcChamp(c)+' ('+cnt[c]+')</option>').join('')+'</select></label>'+
      '<label>Côté <select id="rcs"><option value="">Les deux</option><option value="100">Côté bleu ('+nSide(100)+')</option><option value="200">Côté rouge ('+nSide(200)+')</option></select></label></div>'+
      '<h2>Warding</h2><div class="rcrow" id="rcw"></div><p class="legend">Wards posées par '+esc(p.split('#')[0])+' : heure, poseur et type d’après la timeline Riot, position relevée dans le replay (environ 9 wards sur 10 retrouvées ; les autres, souvent détruites aussitôt posées, manquent). Rouge = zones les plus wardées.</p>'+
      '<h2>Positions</h2><div class="rcrow" id="rcp"></div><p class="legend">Temps passé à chaque endroit de la carte (hors temps mort), un relevé par seconde environ.</p>'+
      (role==='JUNGLE'?'<div id="rcj"></div>':'')+
      '<h2>Parties enregistrées</h2><div id="rcg"></div>';
    const draw=()=>{const ch=$('#rcc').value,sd=+$('#rcs').value||0;
      const f=L=>L.filter(c=>(!ch||c[0]===ch)&&(!sd||c[1]===sd)).map(c=>c.slice(2));
      const GS=E.games.filter(g=>(!ch||g.champ===ch)&&(!sd||g.side===sd)),n=GS.length||1;
      ['wards','pos'].forEach(k=>{const h=$(k==='wards'?'#rcw':'#rcp');
        h.innerHTML=RC.P.map(([t])=>rcBox(t,'<canvas width="360" height="360"></canvas>')).join('');
        h.querySelectorAll('canvas').forEach((cv,i)=>{const tot=rcHeat(cv,f(E[k][i]),G,k==='wards'?5:7);
          cv.closest('figure').querySelector('figcaption').innerHTML=RC.P[i][0]+' <small>'+(k==='wards'?num(tot)+' wards · '+num(tot/n,1)+' / partie':'')+'</small>'})});
      if(role==='JUNGLE')rcJungle($('#rcj'),E.jungle.filter(j=>!ch||j.champ===ch),p);
      rcGames($('#rcg'),GS)};
    $('#rcc').onchange=$('#rcs').onchange=draw;draw()})}
let RCX=null;const rcIndex=()=>RCX||(RCX=fetch('rc/index.json').then(r=>r.ok?r.json():null).catch(()=>null));
// camps vus du côté bleu (le côté rouge est le reflet par rapport au centre de la carte), mêmes valeurs que replays_site.py
const RCAMPS={Bleu:[3540,8097],Gromp:[2552,8320],Loups:[3740,6395],Raptors:[7024,5034],Rouge:[7530,3737],Krugs:[8173,2453]};
const rcCampXY=(c,sd)=>{const q=RCAMPS[c];return q?(sd===100?q:[14870-q[0],14870-q[1]]):null};
const rcAgo=d=>{const n=Math.floor((Date.now()-new Date(d))/864e5);return n<1?'aujourd’hui':n<2?'hier':'il y a '+n+' j'};
function rcBars(L){const c={};L.forEach(x=>c[x]=(c[x]||0)+1);const T=L.length;
  return Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,n])=>'<div class="rcb"><span>'+esc(k)+'</span><i><b style="width:'+(n/T*100)+'%"></b></i><em>'+num(n/T*100)+' %</em><small>'+n+'</small></div>').join('')}
function rcJungle(host,J,p){
  const name=esc(p.split('#')[0]);
  if(!J.length){host.innerHTML='<h2>Début de partie en jungle</h2><p class="empty">Aucune partie en jungle avec ce champion.</p>';return}
  const t=s=>mmss(Math.round(s)),avg=L=>L.length?L.reduce((a,b)=>a+b,0)/L.length:null;
  const firstCamp=j=>(j.path.find(x=>!x.end)||{}).n;
  const S=J.filter(firstCamp),starts=S.map(firstCamp);
  const side=sd=>{const L=S.filter(j=>j.side===sd);if(!L.length)return'';const c={};L.forEach(j=>c[firstCamp(j)]=(c[firstCamp(j)]||0)+1);
    return '<div class="rcsd"><span class="rcbadge '+(sd===100?'b':'r')+'">Côté '+(sd===100?'bleu':'rouge')+' · '+L.length+' p.</span> '+Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,n])=>esc(k)+' <b>'+n+'</b>').join(' · ')+'</div>'};
  const gk=J.filter(j=>j.gank),lanes={top:'Top',mid:'Mid',bot:'Bot'};
  const endOf=j=>{const e=j.path.find(x=>x.end);return e?e:null},ends=J.map(endOf).filter(Boolean);
  const endName={gank:'Gank',base:'Retour à la base',mort:'Mort'};
  const paths=J.filter(j=>j.seq.length>=3).map(j=>j.seq.slice(0,4).join(' → '));
  const clear=J.map(j=>j.path.filter(x=>!x.end&&!x.n.startsWith('Crabe')&&!x.n.endsWith('adverse')).length);
  // carte : où il commence (cercle = camp de départ, taille = nombre de parties, couleur = côté)
  const spots={};S.forEach(j=>{const k=firstCamp(j)+'|'+j.side;spots[k]=(spots[k]||0)+1});
  const mx=Math.max(...Object.values(spots),1);
  const dots=Object.entries(spots).map(([k,n])=>{const [c,sd]=k.split('|'),q=rcCampXY(c,+sd);if(!q)return'';const r=9+16*Math.sqrt(n/mx);
    return '<circle cx="'+RC.px(q[0]).toFixed(1)+'" cy="'+RC.py(q[1]).toFixed(1)+'" r="'+r.toFixed(1)+'" fill="'+(+sd===100?'#4a9be8':'#e0605a')+'" fill-opacity=".85" stroke="#fff" stroke-opacity=".7"/><text x="'+RC.px(q[0]).toFixed(1)+'" y="'+(RC.py(q[1])+4).toFixed(1)+'" text-anchor="middle">'+n+'</text>'}).join('');
  const chip=x=>{const cls=x.end?'e-'+x.end:(x.n.startsWith('Rouge')?'buff-r ':x.n.startsWith('Bleu')?'buff-b ':'')+(x.n.endsWith('adverse')?'adv':x.n.startsWith('Crabe')?'crab':'');
    return '<span class="rcchip '+cls+'" title="'+t(x.t)+'">'+esc(x.end==='gank'?x.n.replace(/top|mid|bot/,l=>lanes[l].toLowerCase()):x.n)+'<small>'+t(x.t)+'</small></span>'};
  host.innerHTML='<h2>Début de partie en jungle · '+name+'</h2>'+
    '<p class="legend">Sur ses '+J.length+' partie(s) enregistrée(s) en jungle : chaque camp n’apparaît qu’une fois (premier passage), jusqu’à son premier gank, son premier retour à la base ou sa première mort. Positions relevées environ chaque seconde : les camps et les heures sont précis à la seconde près.</p>'+
    '<div class="rcjcards">'+
      '<div class="rccard"><h4>Camp de départ</h4>'+rcBars(starts)+side(100)+side(200)+'</div>'+
      '<div class="rccard"><h4>Premier gank</h4>'+(gk.length?rcBars(gk.map(j=>lanes[j.gank.lane]))+'<p class="rcnote">'+gk.length+' gank(s) repéré(s) sur '+J.length+' partie(s) · en moyenne à <b>'+t(avg(gk.map(j=>j.gank.t)))+'</b> · le plus tôt à <b>'+t(Math.min(...gk.map(j=>j.gank.t)))+'</b></p>':'<p class="rcnote">Aucun gank repéré.</p>')+'</div>'+
      '<div class="rccard"><h4>Fin du début de partie</h4>'+rcBars(ends.map(e=>endName[e.end]))+
        '<p class="rcnote">'+['gank','base','mort'].map(k=>{const L=ends.filter(e=>e.end===k);return L.length?endName[k]+' en moyenne à <b>'+t(avg(L.map(e=>e.t)))+'</b>':''}).filter(Boolean).join(' · ')+
        (clear.length?'<br>'+num(avg(clear),1)+' camp(s) de son côté en moyenne avant':'')+'</p></div>'+
      '<div class="rccard"><h4>Pathings les plus fréquents <small>(4 premiers camps)</small></h4>'+(paths.length?rcBars(paths):'<p class="rcnote">Pas assez de camps relevés.</p>')+'</div>'+
      '<div class="rccard rcstart"><h4>Où il commence</h4><div class="rcmap">'+rcImg()+'<svg viewBox="0 0 360 360">'+dots+'</svg></div><p class="rcnote"><span class="rcbadge b">côté bleu</span> <span class="rcbadge r">côté rouge</span></p></div>'+
    '</div>'+
    '<div class="rccard rcjlist">'+J.slice().sort((a,b)=>new Date(b.date)-new Date(a.date)).map(j=>
      '<div class="rcjrow"><b class="'+(j.win?'win':'loss')+'">'+(j.win?'V':'D')+'</b>'+img(j.champ,30,1)+'<span class="rcbadge '+(j.side===100?'b':'r')+'">'+(j.side===100?'Bleu':'Rouge')+'</span>'+
      '<span class="rcpath">'+(j.path.length?j.path.map(chip).join('<i>→</i>'):'<span class="rcnote">aucun camp relevé</span>')+'</span>'+
      '<a class="rcago" href="replay#EUW1_'+esc(j.id)+'" title="Voir la partie et son récap">'+rcAgo(j.date)+' ↗</a></div>').join('')+'</div>'}
function rcGames(host,L){
  host.innerHTML=L.length?'<table class="rcgt"><tbody>'+L.map(g=>'<tr><td>'+dt(g.date)+'</td><td>'+(QN[g.queue]||g.queue)+'</td><td>'+img(g.champ,26,1)+' '+rcChamp(g.champ)+'</td><td><span class="rcbadge '+(g.side===100?'b':'r')+'">'+(g.side===100?'Bleu':'Rouge')+'</span></td><td class="'+(g.win?'win':'loss')+'">'+(g.win?'Victoire':'Défaite')+'</td><td>'+mmss(g.len)+'</td><td><a class="ext" href="replay#EUW1_'+esc(g.id)+'">Voir le récap ↗</a></td></tr>').join('')+'</tbody></table>':'<p class="empty">Aucune partie avec ces filtres.</p>'}
// récap d'une partie (page Replay), vu par le joueur p (nom sans #TAG)
function rcRecap(host,id,p){
  host.innerHTML='<p class="empty">Chargement du récap…</p>';
  fetch('rc/'+id+'.json').then(r=>r.json()).then(R=>{
    const me=R.players.find(x=>x.name.toLowerCase()===p.toLowerCase());if(!me){host.innerHTML='<p class="empty">Joueur absent de cette partie.</p>';return}
    const X=RC.px,Y=RC.py,col=t=>t===100?'#3fb6ff':'#ff6a55',nm=me.name,ch=rcChamp(me.champ);
    const svg=s=>'<svg viewBox="0 0 360 360">'+s+'</svg>';
    const star=(x,y)=>'<polygon points="'+[0,1,2,3,4,5,6,7,8,9].map(i=>{const r=i%2?3.2:8,a=Math.PI/5*i-Math.PI/2;return (X(x)+r*Math.cos(a)).toFixed(1)+','+(Y(y)+r*Math.sin(a)).toFixed(1)}).join(' ')+'" fill="gold" stroke="#000" stroke-width=".8"/>';
    const cross=(x,y)=>'<path d="M'+(X(x)-5)+' '+(Y(y)-5)+'l10 10m0-10l-10 10" stroke="#000" stroke-width="5"/><path d="M'+(X(x)-5)+' '+(Y(y)-5)+'l10 10m0-10l-10 10" stroke="#ff2a2a" stroke-width="3"/>';
    const wm=(w,r)=>{const c=col(w.team),x=X(w.x),y=Y(w.y);return w.type==='control'?'<rect x="'+(x-r)+'" y="'+(y-r)+'" width="'+2*r+'" height="'+2*r+'" fill="'+c+'" stroke="#000"/>':
      w.type==='farsight'?'<polygon points="'+x+','+(y-r-1)+' '+(x+r)+','+(y+r)+' '+(x-r)+','+(y+r)+'" fill="'+c+'" stroke="#000"/>':'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" stroke="#000"/>'};
    const T=R.track[nm]||[];
    const p1=T.map(([t,x,y])=>'<circle cx="'+X(x).toFixed(1)+'" cy="'+Y(y).toFixed(1)+'" r="1.6" fill="hsl('+(270-t/600*230)+',90%,60%)"/>').join('')+
      R.kills.filter(k=>k.k===nm).map(k=>star(...k.pos)).join('')+R.kills.filter(k=>k.v===nm).map(k=>cross(...k.pos)).join('');
    const p2=R.wards.map(w=>wm(w,3.5)).join('');
    const mine=R.wards.filter(w=>w.o===nm);
    const p3=mine.map(w=>wm(w,5)+'<text x="'+(X(w.x)+6)+'" y="'+(Y(w.y)-5)+'">'+Math.floor(w.t/60)+'’</text>').join('');
    const p4=R.players.filter(x=>x.pos==='JUNGLE').map(j=>{const P=(R.track[j.name]||[]).filter(q=>q[0]<=240);let d='',lab='';
      P.forEach((q,i)=>{const jump=i&&Math.hypot(q[1]-P[i-1][1],q[2]-P[i-1][2])/Math.max(q[0]-P[i-1][0],1)>1200;d+=(i&&!jump?'L':'M')+X(q[1]).toFixed(1)+' '+Y(q[2]).toFixed(1)});
      [60,90,120,150,180,210,240].forEach(t=>{const q=P.find(q=>q[0]>=t);if(q)lab+='<text x="'+(X(q[1])+3)+'" y="'+(Y(q[2])-3)+'">'+mmss(t)+'</text>'});
      return '<path d="'+d+'" fill="none" stroke="'+col(j.team)+'" stroke-width="2"/>'+lab}).join('');
    const jl=R.players.filter(x=>x.pos==='JUNGLE').map(j=>'<span style="color:'+col(j.team)+'">■</span> '+rcChamp(j.champ)+' ('+esc(j.name)+')').join(' · ');
    host.innerHTML='<div class="rcrecap">'+
      rcBox(ch+' : trajet 0–10 min <small>(violet → jaune)</small>, kills ★ et morts ✕',svg(p1))+
      rcBox('Toutes les wards <small>(bleu / rouge = équipe ; ■ control, ● normale, ▲ farsight)</small>',svg(p2))+
      rcBox('Wards posées par '+ch+' <small>('+mine.length+', minute de pose)</small>',svg(p3))+
      rcBox('Pathing jungle 0–4 min <small>'+jl+'</small>',svg(p4))+'</div>'})}
