/* Analyse, projection, budget, actus perso, dossier pour Claude.
   Tout est calculé sur le téléphone : aucun montant n'est envoyé nulle part. */
const AN=(()=>{
let sous='patrimoine', actusT=null, actusMs=0, chargeActus=false, csvMsg='', copie='';
const HYP0={versement:200,rdt:6,infl:2,tA:1.7,tLEP:2.5,tJ:1.7,obj:100000,reel:true,horizon:20};
const hyp=()=>({...HYP0,...(S.hyp||{})});
const pcs=(n,d=1)=>(n*100).toLocaleString('fr-FR',{maximumFractionDigits:d})+' %';
const pcv=(n,d=1)=>(n>=0?'+':'')+pcs(n,d);
const eurT=n=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:0});
const eurM=n=>`<span class="m">${eurT(n)}</span>`;
const nom_=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const fm=m=>new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'short',year:'2-digit'});
const estEtf=l=>l.type==='ETF'||/\b(etf|ucits)\b|msci|s&p ?500|nasdaq|ishares|lyxor|xtrackers|pea (monde|world|s&p)/i.test(l.nom||'');

/* ---------- graphiques (SVG maison, sans bibliothèque) ---------- */
function courbes(series,o={}){
  const W=320,H=150,P=6;
  const vals=series.flatMap(s=>s.y).concat(o.lo||[],o.hi||[]).filter(Number.isFinite);
  if(vals.length<2)return '';
  let mn=Math.min(...vals),mx=Math.max(...vals);if(mn===mx){mn-=1;mx+=1}
  const n=Math.max(...series.map(s=>s.y.length),(o.lo||[]).length);
  const X=i=>P+(n<2?0:i/(n-1))*(W-2*P), Y=v=>H-P-(v-mn)/(mx-mn)*(H-2*P);
  const path=y=>y.map((v,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1)).join(' ');
  let s=`<svg class="gr m" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.label||'graphique')}">`;
  if(o.lo&&o.hi){
    const up=o.hi.map((v,i)=>X(i).toFixed(1)+' '+Y(v).toFixed(1)), dn=o.lo.map((v,i)=>X(i).toFixed(1)+' '+Y(v).toFixed(1)).reverse();
    s+=`<polygon points="${up.concat(dn).join(' ')}" fill="var(--c1)" opacity=".2"/>`;
  }
  for(const l of series)s+=`<path d="${path(l.y)}" fill="none" stroke="${l.c}" stroke-width="${l.w||2}" ${l.d?'stroke-dasharray="5 4"':''} vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  return s+'</svg>';
}
function barres(items){
  const mx=Math.max(...items.map(i=>Math.abs(i.v)))||1;
  return items.map(i=>`<div class="br"><div class="brl">${i.l}</div><div class="brp"><i style="width:${Math.max(2,Math.abs(i.v)/mx*100)}%;background:${i.c||(i.v<0?'var(--neg)':'var(--c1)')}"></i></div><div class="brt">${i.t}</div></div>`).join('');
}
const axe=(a,b)=>`<div class="axe"><span>${a}</span><span>${b}</span></div>`;
const puce=(c,t)=>`<span class="mut"><span class="dot" style="background:${c}"></span>${t}</span> `;

/* ---------- statistiques ---------- */
function statsSerie(pts){
  const v=pts.map(p=>p[1]);if(v.length<30)return null;
  const r=[];for(let i=1;i<v.length;i++)if(v[i-1]>0&&v[i]>0)r.push(Math.log(v[i]/v[i-1]));
  if(r.length<20)return null;
  const m=r.reduce((a,b)=>a+b,0)/r.length, sd=Math.sqrt(r.reduce((a,b)=>a+(b-m)**2,0)/(r.length-1));
  let pic=v[0],dd=0;for(const x of v){pic=Math.max(pic,x);dd=Math.min(dd,x/pic-1)}
  return {perf:v[v.length-1]/v[0]-1,vol:sd*Math.sqrt(252),dd};
}
/* valeur, avec tes quantités d'aujourd'hui, des titres sur l'année écoulée */
function seriePortefeuille(){
  const L=S.pea.lignes.filter(l=>(M.titres[l.sym]?.serie||[]).length>20);
  if(!L.length)return null;
  const maps=L.map(l=>new Map(M.titres[l.sym].serie));
  const dates=[...new Set(L.flatMap(l=>M.titres[l.sym].serie.map(p=>p[0])))].sort();
  const der=L.map(()=>null), pts=[];
  for(const d of dates){let tot=0,ok=true;maps.forEach((m,i)=>{if(m.has(d))der[i]=m.get(d);if(der[i]==null)ok=false;else tot+=der[i]*L[i].qte});if(ok)pts.push([d,tot])}
  return {pts,manq:S.pea.lignes.length-L.length};
}

/* ---------- projection (Monte-Carlo, graine fixe : les chiffres ne bougent pas à chaque affichage) ---------- */
const rng=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const gauss=r=>{let u=0;while(!u)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r())};
const memo={};
function simuler(depart,h,sig){
  const k=[Math.round(depart),h.rdt,h.versement,sig.toFixed(3)].join('|');if(memo[k])return memo[k];
  const N=360,K=1500,r=rng(20261229),mu=Math.log(1+h.rdt/100)/12,s=sig/Math.sqrt(12);
  const v=new Float64Array(K).fill(Math.max(depart,0));
  const p10=[v[0]],p50=[v[0]],p90=[v[0]];
  for(let m=1;m<=N;m++){
    for(let i=0;i<K;i++)v[i]=v[i]*Math.exp(mu+s*gauss(r))+h.versement;
    const t=Float64Array.from(v).sort();p10.push(t[Math.floor(K*.1)]);p50.push(t[Math.floor(K*.5)]);p90.push(t[Math.floor(K*.9)]);
  }
  return memo[k]={p10,p50,p90};
}
function projection_(){
  const h=hyp(), x=totaux(), c=S.comptes, st=statsSerie(seriePortefeuille()?.pts||[]);
  const sig=Math.min(.35,Math.max(.10,st?st.vol:.15)), sim=simuler(x.pea,h,sig);
  const autres=m=>c.livretA*(1+h.tA/100)**(m/12)+c.lep*(1+h.tLEP/100)**(m/12)+c.jeune*(1+h.tJ/100)**(m/12)+x.or+c.depot;
  const def=m=>h.reel?(1+h.infl/100)**(m/12):1;
  const tot=(q,m)=>(sim[q][m]+autres(m))/def(m);
  return {h,x,sig,tot,def,autres};
}

/* ---------- vues ---------- */
function patrimoine(){
  const x=totaux(), h=hyp(), L=x.L.slice().sort((a,b)=>b.valeur-a.valeur), al=[];
  if(L.length){
    const top=L[0], w=x.titres?top.valeur/x.titres:0;
    if(!estEtf(top)&&w>.35)al.push(['⚠️',`<b>${esc(top.nom)}</b> pèse ${Math.round(w*100)} % de tes titres : une mauvaise nouvelle sur cette seule société se verrait beaucoup.`]);
    else al.push(['✅',`Aucune ligne ne domine : la plus grosse (${esc(top.nom)}) pèse ${Math.round(w*100)} % de tes titres.`]);
    if(L.length<5&&!L.some(estEtf))al.push(['ℹ️',`Tu détiens ${L.length} ligne(s) seulement. Un ETF large (monde, Europe) diversifie d'un coup.`]);
  }
  if(x.dort>0&&x.total&&x.dort/x.total>.05)al.push(['💤',`${eurM(x.dort)} dorment sans rapporter. Avec ${h.infl} % d'inflation, ils perdent environ ${eurM(x.dort*h.infl/100)} de pouvoir d'achat par an.`]);
  if(S.pea.especes>0&&x.pea&&S.pea.especes/x.pea>.05)al.push(['💶',`${Math.round(S.pea.especes/x.pea*100)} % de ton PEA est en espèces, non investi.`]);
  if(!al.length)al.push(['ℹ️','Ajoute tes lignes et tes soldes pour voir les alertes.']);
  const sp=seriePortefeuille(), st=sp&&statsSerie(sp.pts);
  const perfCard=sp&&st?`<div class="card"><h2>Tes titres sur 1 an</h2>${courbes([{y:sp.pts.map(p=>p[1]),c:'var(--c1)'}],{label:'Valeur des titres sur un an'})}${axe(fdate(sp.pts[0][0]),fdate(sp.pts[sp.pts.length-1][0]))}
    <div class="stats"><div><b class="${st.perf>=0?'pos':'neg'}">${pcv(st.perf)}</b><span>Performance</span></div><div><b>${pcs(st.vol,0)}</b><span>Volatilité / an</span></div><div><b class="neg">${pcs(st.dd,0)}</b><span>Pire baisse</span></div></div>
    <p class="mut">Calcul avec les quantités que tu détiens aujourd'hui, comme si tu les avais eues toute l'année.${sp.manq?` ${sp.manq} ligne(s) sans historique ignorée(s).`:''}</p></div>`
    :`<div class="card"><h2>Tes titres sur 1 an</h2><p class="mut">Pas encore d'historique : ouvre l'appli avec une connexion internet pour charger les cours.</p></div>`;
  const poids=L.length?`<div class="card"><h2>Poids des lignes</h2>${barres(L.map(l=>({l:esc(l.nom),v:l.valeur,t:Math.round(x.titres?l.valeur/x.titres*100:0)+' %'})))}</div>`:'';
  const perfL=L.length?`<div class="card"><h2>Gain ou perte depuis l'achat</h2>${barres(L.map(l=>({l:esc(l.nom),v:l.pvp,t:`<span class="${l.pv>=0?'pos':'neg'}">${l.pvp>=0?'+':''}${l.pvp.toLocaleString('fr-FR',{maximumFractionDigits:1})} %</span>`})))}</div>`:'';
  const risque=L.map(l=>{const s=(M.titres[l.sym]?.serie)&&statsSerie(M.titres[l.sym].serie);return s?rang(`<b>${esc(l.nom)}</b><div class="mut">volatilité ${pcs(s.vol,0)} · pire baisse ${pcs(s.dd,0)}</div>`,`<span class="m">${(l.cours*Math.exp(-s.vol)).toFixed(2)} – ${(l.cours*Math.exp(s.vol)).toFixed(2)} €</span><div class="mut">fourchette 1 an</div>`):''}).join('');
  const comptes=[['Livret A',S.comptes.livretA,h.tA],['LEP',S.comptes.lep,h.tLEP],['Livret Jeune',S.comptes.jeune,h.tJ],['Compte de dépôt',S.comptes.depot,0]].filter(a=>a[1]>0);
  let reel=0;
  const pa=comptes.map(([n,s,t])=>{const r=(1+t/100)/(1+h.infl/100)-1;reel+=s*r;return {l:`${n} (${t.toLocaleString('fr-FR')} %)`,v:r,t:`<span class="${r>=0?'pos':'neg'}">${pcv(r)}</span>`}});
  const paCard=pa.length?`<div class="card"><h2>Épargne contre inflation</h2><p class="mut">Rendement réel = taux du compte moins ${h.infl} % d'inflation.</p>${barres(pa)}${rang('<b>Gain réel total par an</b>',`<span class="${reel>=0?'pos':'neg'}"><span class="m">${reel>=0?'+':''}${eurT(reel)}</span></span>`)}<p class="mut">Les taux et l'inflation se règlent dans l'onglet Projection.</p></div>`:'';
  return `<div class="card"><h2>Ce que je remarque</h2>${al.map(a=>`<div class="alerte2"><span>${a[0]}</span><span>${a[1]}</span></div>`).join('')}</div>${perfCard}${poids}${perfL}${risque?`<div class="card"><h2>Risque par ligne</h2>${risque}<p class="mut">Fourchette = là où le cours se trouverait dans un an avec environ 2 chances sur 3, d'après les variations passées. Ce n'est pas une prévision.</p></div>`:''}${paCard}`;
}
const hy=(k,lib)=>`<div><label>${lib}</label><input data-hyp="${k}" inputmode="decimal" value="${String(hyp()[k]).replace('.',',')}"></div>`;
const segm=(k,opts)=>`<div class="seg">${opts.map(([v,l])=>`<button class="${String(hyp()[k])===String(v)?'on':''}" data-x="hyp:${k}:${v}">${l}</button>`).join('')}</div>`;
function projection(){
  const {h,x,sig,tot,def,autres}=projection_();
  const H=Math.min(30,Math.max(1,h.horizon)), N=H*12;
  const idx=[...Array(N+1).keys()];
  const y10=idx.map(m=>tot('p10',m)), y50=idx.map(m=>tot('p50',m)), y90=idx.map(m=>tot('p90',m));
  const rien=idx.map(m=>x.total/def(m));
  const lignes=[...new Set([5,10,H].filter(a=>a<=H))].sort((a,b)=>a-b);
  const tab=`<div class="tab"><div class="h l">Dans</div><div class="h">Prudent</div><div class="h">Central</div><div class="h">Optimiste</div>${lignes.map(a=>`<div class="l">${a} ans</div>`+['p10','p50','p90'].map(q=>`<div class="m">${eurT(tot(q,a*12))}</div>`).join('')).join('')}</div>`;
  let but='';
  if(h.obj>0){
    let m=0;while(m<=360&&tot('p50',m)<h.obj)m++;
    but=m===0?'Objectif déjà atteint.':m>360?'Au-delà de 30 ans dans le scénario central.':`≈ ${Math.floor(m/12)} an(s) et ${m%12} mois dans le scénario central.`;
  }
  const verses=h.versement*12*H;
  return `<div class="card"><h2>Ton patrimoine dans ${H} ans</h2>
   ${courbes([{y:rien,c:'var(--mut)',d:true,w:1.5},{y:y50,c:'var(--c1)',w:2.5}],{lo:y10,hi:y90,label:'Projection du patrimoine'})}
   ${axe('Aujourd\'hui',`dans ${H} ans`)}
   <div>${puce('var(--c1)','Scénario central')}${puce('rgba(76,194,160,.4)','Fourchette prudent / optimiste')}${puce('var(--mut)','Si tu ne fais rien')}</div>
   ${tab}
   <p>${h.reel?'En euros d\'aujourd\'hui':'En euros futurs'}, le scénario central donne <b>${eurM(y50[N])}</b>${h.versement?`, dont ${eurM(verses)} que tu auras versés (euros futurs)`:''}.</p>
   ${h.obj>0?`<p>🎯 Pour atteindre ${eurM(h.obj)} : ${but}</p>`:''}
   <p class="mut">Simulation de 1 500 scénarios : rendement ${h.rdt} %/an et volatilité ${pcs(sig,0)} (calculée sur tes titres, au minimum 10 %). Les livrets rapportent leur taux, l'or et le dépôt ne bougent pas, et les versements vont sur le PEA. Avant impôts et prélèvements sociaux. Ce sont des hypothèses, pas une promesse.</p></div>
  <div class="card"><h2>Hypothèses (modifiables)</h2>
   <div class="grille2">${hy('versement','Versement mensuel PEA (€)')}${hy('rdt','Rendement actions (%/an)')}${hy('infl','Inflation (%/an)')}${hy('obj','Objectif de patrimoine (€)')}${hy('tA','Livret A (%)')}${hy('tLEP','LEP (%)')}${hy('tJ','Livret Jeune (%)')}</div>
   <label>Horizon</label>${segm('horizon',[[10,'10 ans'],[20,'20 ans'],[30,'30 ans']])}
   <label>Montants affichés en</label>${segm('reel',[[true,'Euros d\'aujourd\'hui'],[false,'Euros futurs']])}
   <p class="mut">Repères : Livret A 1,7 % et LEP 2,5 % depuis août 2026 ; inflation sur un an 2,9 % en novembre 2026 (Insee).</p></div>`;
}
/* ---------- budget : import des opérations téléchargées sur le site de la banque ---------- */
const CATS=[[/carrefour|leclerc|auchan|lidl|intermarche|monoprix|franprix|casino|picard|aldi|supermarche/,'Courses'],[/restaurant|resto|mcdo|mc donald|burger|uber eats|deliveroo|boulangerie|cafe|bar /,'Restaurants'],[/sncf|ratp|navigo|uber|blablacar|total|esso|bp |carburant|peage|vinci autoroutes|parking/,'Transport'],[/netflix|spotify|disney|canal|amazon prime|abonnement|apple.com|google/,'Abonnements'],[/edf|engie|free|orange|sfr|bouygues|loyer|assurance|mutuelle|eau/,'Logement et factures'],[/pharmacie|docteur|medecin|dentiste|optique/,'Santé'],[/amazon|fnac|zara|decathlon|ikea|h&m|cdiscount/,'Achats']];
const cut=(l,sep)=>{const o=[];let c='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===sep&&!q){o.push(c);c=''}else c+=ch}o.push(c);return o.map(s=>s.trim())};
const mnt=s=>{s=String(s??'').replace(/[\s\u00a0€+]/g,'');if(s.includes(',')&&s.includes('.'))s=s.replace(/\./g,'');s=s.replace(',','.');const n=parseFloat(s);return isFinite(n)?n:0};
const moisDe=s=>{let m=String(s).match(/(\d{4})-(\d{2})-\d{2}/);if(m)return m[1]+'-'+m[2];m=String(s).match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);if(!m)return null;let y=+m[3];if(y<100)y+=2000;return y+'-'+String(m[2]).padStart(2,'0')};
function analyserCSV(txt){
  const lignes=txt.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  const hi=lignes.findIndex(l=>/date/.test(nom_(l))&&/(debit|credit|montant)/.test(nom_(l)));
  if(hi<0)return null;
  const sep=[';',',','\t'].map(s=>[s,lignes[hi].split(s).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const tete=cut(lignes[hi],sep).map(nom_);
  const col=(...ns)=>{for(const n of ns){const i=tete.findIndex(h=>h.includes(n));if(i>=0)return i}return -1};
  const cD=col('date operation','date de comptabilisation','date'), cL=col('libelle simplifie','libelle operation','libelle'), cL2=col('libelle operation'), cDeb=col('debit'), cCre=col('credit'), cM=col('montant'), cC=col('categorie');
  if(cD<0||(cDeb<0&&cCre<0&&cM<0))return null;
  const mois={};let nb=0,ign=0;
  for(const l of lignes.slice(hi+1)){
    const c=cut(l,sep), mk=moisDe(c[cD]);if(!mk)continue;
    let dep=0,ent=0;
    if(cDeb>=0||cCre>=0){dep=Math.abs(mnt(c[cDeb]));ent=Math.abs(mnt(c[cCre]))}else{const v=mnt(c[cM]);if(v<0)dep=-v;else ent=v}
    if(!dep&&!ent)continue;
    const lib=nom_((c[cL]||'')+' '+(c[cL2]||''));
    if(/\b(livret|pea|lep|fortuneo|ldds)\b/.test(lib)){ign++;continue}
    const m=mois[mk]||(mois[mk]={e:0,d:0,cat:{}});nb++;
    m.e+=ent;m.d+=dep;
    if(dep){let cat=cC>=0?(c[cC]||'').trim():'';if(!cat||/^(non|autre)/i.test(nom_(cat)))cat=(CATS.find(([re])=>re.test(lib))||[0,'Autres'])[1];m.cat[cat]=(m.cat[cat]||0)+dep}
  }
  return nb?{mois,nb,ign}:null;
}
function importer(f){
  if(!f)return;
  f.arrayBuffer().then(buf=>{
    let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){t=new TextDecoder('windows-1252').decode(buf)}
    const r=analyserCSV(t);
    if(!r)csvMsg='Fichier non reconnu : télécharge les opérations au format Excel (.csv).';
    else{
      S.cat=S.cat||{};
      for(const [k,m] of Object.entries(r.mois)){S.budget[k]={entrees:Math.round(m.e*100)/100,depenses:Math.round(m.d*100)/100};S.cat[k]=Object.fromEntries(Object.entries(m.cat).map(([a,b])=>[a,Math.round(b*100)/100]))}
      sauver();csvMsg=`${r.nb} opérations lues sur ${Object.keys(r.mois).length} mois${r.ign?` (${r.ign} virements vers ton épargne ignorés)`:''}. Le premier et le dernier mois peuvent être incomplets.`;
    }
    afficher();
  }).catch(()=>{csvMsg='Lecture du fichier impossible.';afficher()});
}
function budget(){
  const ks=Object.keys(S.budget).sort().slice(-12), auj=jour().slice(0,7);
  const pleins=ks.filter(k=>k<auj).slice(-3), base=pleins.length?pleins:ks.slice(-3);
  const moy=f=>base.length?base.reduce((a,k)=>a+(S.budget[k][f]||0),0)/base.length:0;
  const d=moy('depenses'), e=moy('entrees'), taux=e>0?(e-d)/e:null;
  const last=[...ks].reverse().find(k=>S.cat&&S.cat[k]&&Object.keys(S.cat[k]).length), cats=last?Object.entries(S.cat[last]).sort((a,b)=>b[1]-a[1]).slice(0,8):[];
  const imp=`<div class="card"><h2>Importer mes opérations</h2>
   <p class="mut">1. Sur le site Caisse d'Epargne : Comptes, ton compte dépôt, <b>Gérer</b>, <b>Télécharger les opérations</b>.<br>2. Choisis le format <b>Excel (.csv)</b>, le séparateur « ; » et la période.<br>3. Sélectionne le fichier ici. Il est lu sur ton téléphone, seuls les totaux par mois et par catégorie sont gardés.</p>
   <input type="file" id="csv" accept=".csv,.txt,text/csv,text/plain">${csvMsg?`<p>${esc(csvMsg)}</p>`:''}</div>`;
  if(!ks.length)return imp+`<div class="card"><p class="mut">Pas encore de données. Tu peux aussi saisir entrées et dépenses du mois via + puis Budget.</p></div>`;
  const mat=d*3;
  return imp+`<div class="card"><h2>Entrées et dépenses</h2>
   ${courbes([{y:ks.map(k=>S.budget[k].entrees||0),c:'var(--pos)'},{y:ks.map(k=>S.budget[k].depenses||0),c:'var(--neg)'}],{label:'Entrées et dépenses par mois',zero:true})}
   ${axe(fm(ks[0]),fm(ks[ks.length-1]))}<div>${puce('var(--pos)','Entrées')}${puce('var(--neg)','Dépenses')}</div>
   <div class="stats"><div><b>${eurM(d)}</b><span>Dépenses / mois</span></div><div><b>${eurM(e)}</b><span>Entrées / mois</span></div><div><b class="${taux>=0?'pos':'neg'}">${taux===null?'–':pcs(taux,0)}</b><span>Épargné</span></div></div>
   <p class="mut">Moyenne sur ${base.length} mois${pleins.length?' complets':''}.</p></div>
  ${d>0?`<div class="card"><h2>Matelas de sécurité</h2><p>3 mois de dépenses = <b>${eurM(mat)}</b>. Ce que tu laisses au-delà sur le compte dépôt peut travailler (livret, PEA).</p><button class="ok" data-x="mat:${Math.round(mat)}">Utiliser ce matelas</button></div>`:''}
  ${cats.length?`<div class="card"><h2>Dépenses de ${fm(last)} par catégorie</h2>${barres(cats.map(([c,v])=>({l:esc(c),v,c:'var(--c3)',t:eurM(v)})))}</div>`:''}`;
}
/* ---------- actus sur tes titres + dossier pour Claude ---------- */
async function chargerActus(force){
  if(chargeActus)return;
  if(!actusT){try{const c=JSON.parse(localStorage.getItem('actus-v1'));if(c){actusT=c.items;actusMs=c.ms}}catch(e){}}
  if(!force&&actusMs&&Date.now()-actusMs<30*60*1000)return;
  const L=totaux().L.filter(l=>!l.sym.startsWith('libre:')).sort((a,b)=>b.valeur-a.valeur).slice(0,6);
  if(!L.length)return;
  chargeActus=true;
  const parTitre=await Promise.all(L.map(async l=>{
    for(const q of [l.sym,l.nom]){
      try{const d=await yget(`${YH}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=4&listsCount=0`);
        const n=(d.news||[]).filter(a=>/^https:\/\//.test(a.link||''));
        if(n.length)return n.map(a=>({sym:l.sym,nom:l.nom,titre:a.title,lien:a.link,source:a.publisher||'',t:(a.providerPublishTime||0)*1000}))}catch(e){}
    }return [];
  }));
  const vus=new Set(), items=parTitre.flat().filter(a=>a.titre&&!vus.has(a.lien)&&vus.add(a.lien)).sort((a,b)=>b.t-a.t).slice(0,20);
  actusT=items;actusMs=Date.now();chargeActus=false;
  try{localStorage.setItem('actus-v1',JSON.stringify({ms:actusMs,items}))}catch(e){}
  reaffiche();
}
function dossier(){
  const x=totaux(), h=hyp(), L=x.L.slice().sort((a,b)=>b.valeur-a.valeur), sp=seriePortefeuille(), st=sp&&statsSerie(sp.pts);
  const p=(n,d=0)=>(n*100).toLocaleString('fr-FR',{maximumFractionDigits:d})+' %';
  const rep=[['Bourse (PEA)',x.titres],['Livrets',x.livrets],['Compte de dépôt et espèces',x.mat+x.dort],['Or',x.or]].filter(a=>a[1]>0).map(a=>`${a[0]} ${p(x.total?a[1]/x.total:0)}`).join(' | ');
  const lig=L.map(l=>{const s=M.titres[l.sym]?.serie&&statsSerie(M.titres[l.sym].serie);return `- ${l.nom} (${l.sym}) : ${p(x.titres?l.valeur/x.titres:0)} des titres | depuis l'achat ${pcv(l.pvp/100)} | sur 1 an ${s?pcv(s.perf):'n.d.'} | volatilité ${s?p(s.vol):'n.d.'} | dividende ${l.divAn?p(l.rdtM,1):'aucun'}`}).join('\n');
  return `Analyse mon portefeuille. Je ne te donne volontairement aucun montant en euros, seulement des pourcentages.

Date : ${new Date().toLocaleDateString('fr-FR')}
Profil : investisseur particulier français, PEA chez Fortuneo, versements réguliers, horizon long terme.

Répartition du patrimoine : ${rep||'n.d.'}

Lignes du PEA :
${lig||'(aucune)'}

Ensemble des titres : ${st?`performance sur 1 an ${pcv(st.perf)} (avec les quantités actuelles), volatilité ${p(st.vol)}, pire baisse ${p(st.dd)}`:'historique indisponible'}${L[0]?`, première ligne = ${p(x.titres?L[0].valeur/x.titres:0)}`:''}.
Hypothèses utilisées dans l'appli : rendement actions ${h.rdt} %/an, inflation ${h.infl} %.

Questions :
1. Que penses-tu de ma diversification (secteurs, zones géographiques, devises, ETF contre actions) ?
2. Quels sont mes principaux risques, notamment de concentration ?
3. Est-ce cohérent avec un horizon de 20 ans ?
4. Pour chaque ligne, que surveiller dans l'actualité récente et à venir ?
5. Quelles pistes d'arbitrage ou de renforcement étudier, avec les arguments pour et contre ?

Réponds en français, de façon claire et nuancée, et rappelle les limites d'une analyse qui n'est pas un conseil en investissement personnalisé.`;
}
function actus(){
  chargerActus(false);
  const t=(actusT||[]);
  const perso=t.length?t.map(a=>`<div class="row"><a href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer"><span class="mut">${esc(a.nom)}</span><br>${esc(a.titre)}<div class="mut">${esc(a.source)}${a.t?' · '+new Date(a.t).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}):''}</div></a></div>`).join(''):`<p class="mut">${chargeActus?'Chargement…':'Aucune actualité trouvée pour tes titres pour l\'instant.'}</p>`;
  const une=M.actus.filter(a=>/^https:\/\//.test(a.lien)).slice(0,8).map(a=>`<div class="row"><a href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">${esc(a.titre)}<div class="mut">${esc(a.source)}</div></a></div>`).join('');
  return `<div class="card"><h2>Analyse par Claude</h2>
   <p>Copie ce dossier (que des pourcentages, aucun montant) et colle-le dans une conversation avec Claude pour obtenir une analyse de tes titres, leurs risques et des pistes à étudier.</p>
   <button class="ok" data-x="copier">${copie||'Copier le dossier'}</button> <a class="bouton" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Ouvrir Claude</a>
   <textarea readonly rows="8" aria-label="Dossier à copier">${esc(dossier())}</textarea>
   <p class="mut">Ce texte quitte ton téléphone seulement si tu le colles toi-même. L'analyse reste informative : ce n'est pas un conseil en investissement.</p></div>
  <div class="card"><h2>Actus sur tes titres</h2>${perso}<button class="lien" data-x="actus">↻ Actualiser</button></div>
  ${une?`<div class="card"><h2>À la une de l'économie</h2>${une}</div>`:''}`;
}
function vue(){
  const chips=[['patrimoine','Patrimoine'],['projection','Projection'],['budget','Budget'],['actus','Actus & IA']].map(([k,l])=>`<button class="chip${sous===k?' on':''}" data-x="sous:${k}">${l}</button>`).join('');
  return `<div class="chips">${chips}</div>`+({patrimoine,projection,budget,actus}[sous])();
}
/* ---------- valorisation d'un titre dans les formulaires ---------- */
function majValo(){
  const el=document.getElementById('f-valo');if(!el)return;
  const t=choix&&M.titres[choix.sym], q=num(document.getElementById('f-qte')?.value);
  if(!choix){el.innerHTML='<span class="mut">Choisis un titre pour voir son cours.</span>';return}
  if(!t||!t.cours){el.innerHTML='<span class="mut">Pas de cours automatique pour ce titre.</span>';return}
  const d=t.dateCours?new Date(t.dateCours).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  el.innerHTML=`<div>${esc(t.nomLong||choix.nom)}${t.place?` <span class="mut">· ${esc(t.place)}</span>`:''}</div><div>Cours : <b>${t.cours.toFixed(2)} €</b> <span class="mut">${d?'(au '+d+')':''}</span></div>${q>0?`<div>Ta ligne : ${q} × ${t.cours.toFixed(2)} € = <b class="m">${(q*t.cours).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})}</b></div><div class="mut">Compare avec la valeur de cette ligne sur Fortuneo pour vérifier que c'est le bon titre.</div>`:''}`;
}
/* ---------- événements ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-x]');if(!b)return;
  const [k,a,c]=b.dataset.x.split(':');
  if(k==='sous'){sous=a;afficher();scrollTo(0,0)}
  else if(k==='hyp'){S.hyp={...(S.hyp||{}),[a]:a==='reel'?c==='true':num(c)};sauver();afficher()}
  else if(k==='mat'){S.matelas=num(a);sauver();afficher()}
  else if(k==='actus'){chargerActus(true)}
  else if(k==='copier'){
    navigator.clipboard.writeText(dossier()).then(()=>{copie='Copié ✅ colle-le dans Claude';afficher()}).catch(()=>{const t=document.querySelector('textarea');if(t){t.select();copie='Texte sélectionné : copie-le'};afficher()});
  }
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset&&t.dataset.cpt){
    const k=t.dataset.cpt, val=num(t.value);
    if(k==='especes')S.pea.especes=val;else if(k==='matelas')S.matelas=Math.max(0,val);else S.comptes[k]=val;
    photo();sauver();setTimeout(reaffiche,250);
  }else if(t.dataset&&t.dataset.hyp){
    S.hyp={...(S.hyp||{}),[t.dataset.hyp]:num(t.value)};sauver();setTimeout(reaffiche,250);
  }else if(t.id==='csv'){importer(t.files[0])}
});
return {vue,pcs,pcv,majValo,courbes,barres,eurT,analyserCSV,dossier,statsSerie,simuler,projection_,estEtf};
})();
