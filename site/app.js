'use strict';
const CLE='patrimoine-v1';
const vide=()=>({comptes:{depot:0,livretA:0,lep:0,jeune:0},pea:{especes:0,versements:0,ouverture:'',lignes:[]},or:{grammes:0,napoleons:0,achat:0},budget:{},recus:[],annonces:{},historique:{},investi:'',masque:false,config:false,ops:[],annul:null});
let S=vide(), M={maj:null,titres:{},or_eur_g:null,actus:[]}, vue='accueil', etape=0, brouillon=null, op=null;
try{const x=JSON.parse(localStorage.getItem(CLE));if(x)S=Object.assign(vide(),x)}catch(e){}

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{const n=parseFloat(String(v??'').replace(/\s/g,'').replace(',','.'));return isFinite(n)?n:0};
const eur=n=>`<span class="m">${n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'})}</span>`;
const pct=n=>(n>=0?'+':'')+n.toLocaleString('fr-FR',{maximumFractionDigits:2})+' %';
const gain=(n,p)=>`<span class="${n>=0?'pos':'neg'}">${n>=0?'+':''}${eur(n)}${p===undefined?'':' ('+pct(p)+')'}</span>`;
const jour=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const mois=()=>jour().slice(0,7);
const fdate=d=>d?new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'';
const sauver=()=>{try{localStorage.setItem(CLE,JSON.stringify(S))}catch(e){alert("Impossible d'enregistrer sur ce téléphone.")}};

/* ---------- calculs ---------- */
function ligne(l){
  const t=M.titres[l.sym]||{};
  const cours=t.cours||l.coursManuel||l.pru, valeur=cours*l.qte, cout=l.pru*l.qte;
  return {...l,t,cours,valeur,cout,pv:valeur-cout,pvp:cout?(valeur/cout-1)*100:0,
          jourEur:t.cours&&t.veille?(t.cours-t.veille)*l.qte:0,sansCours:!t.cours};
}
function totaux(){
  const L=S.pea.lignes.map(ligne), titres=L.reduce((a,l)=>a+l.valeur,0);
  const c=S.comptes, livrets=c.livretA+c.lep+c.jeune;
  const grammes=S.or.grammes+S.or.napoleons*5.806;
  const or=M.or_eur_g?grammes*M.or_eur_g:S.or.achat;
  const pea=titres+S.pea.especes, dort=c.depot+S.pea.especes;
  return {L,titres,pea,livrets,or,dort,grammes,total:titres+livrets+or+dort};
}
/* Dividendes à venir : saisie manuelle > date annoncée > estimation d'après l'an dernier */
function aVenir(){
  const auj=jour(), out=[];
  const plusUnAn=d=>(+d.slice(0,4)+1)+d.slice(4);
  const proche=(a,b)=>Math.abs(new Date(a)-new Date(b))<60*864e5;
  for(const l of S.pea.lignes){
    const t=M.titres[l.sym]||{}, man=S.annonces[l.sym];
    const est=(t.dividendes||[]).map(d=>({date:plusUnAn(d.date),montant:d.montant})).filter(d=>d.date>=auj).sort((a,b)=>a.date.localeCompare(b.date));
    if(t.prochain&&t.prochain>=auj){
      const i=est.findIndex(d=>proche(d.date,t.prochain));
      const m=i>=0?est.splice(i,1)[0].montant:(t.dividendes||[]).slice(-1)[0]?.montant;
      if(m)est.push({date:t.prochain,montant:m,statut:'date annoncée, montant estimé'});
    }
    if(man&&man.date>=auj){
      const i=est.findIndex(d=>proche(d.date,man.date));
      if(i>=0)est.splice(i,1);
      est.push({date:man.date,montant:man.montant,statut:'saisi par toi'});
    }
    for(const d of est)out.push({...d,statut:d.statut||'estimation',sym:l.sym,nom:l.nom,total:d.montant*l.qte});
  }
  return out.sort((a,b)=>a.date.localeCompare(b.date));
}

/* ---------- écrans ---------- */
const rang=(g,d)=>`<div class="row"><div>${g}</div><div>${d}</div></div>`;
const champ=(id,lib,val,type='text')=>`<label for="${id}">${lib}</label><input id="${id}" ${type==='date'?'type="date"':'type="text"'+(type==='num'?' inputmode="decimal"':'')} value="${esc(val||'')}">`;

const tuile=(a,icone,titre,sous)=>`<button class="tuile" data-a="${a}"><b>${icone}</b><span>${titre}<small>${sous}</small></span></button>`;
const listeTitres=sel=>Object.entries(M.titres).sort((a,b)=>a[1].nom.localeCompare(b[1].nom)).map(([k,t])=>`<option value="${esc(k)}"${k===sel?' selected':''}>${esc(t.nom)}</option>`).join('');
const mesTitres=()=>S.pea.lignes.map(l=>`<option value="${esc(l.sym)}">${esc(l.nom)} (${l.qte})</option>`).join('');
const choixTitre=()=>`<label for="f-sym">Action ou ETF</label><select id="f-sym"><option value="">Autre (écrire le nom)</option>${listeTitres()}</select>${champ('f-nom','Nom, si « Autre »','')}`;

/* ---------- configuration de départ (une seule fois) ---------- */
function config(){
  const d=brouillon, c=d.comptes;
  const pages=[
   ['Tes comptes','Le solde actuel de chacun. Laisse vide si tu n\'en as pas.',champ('c-depot','Compte de dépôt (€)',c.depot,'num')+champ('c-livretA','Livret A (€)',c.livretA,'num')+champ('c-lep','LEP (€)',c.lep,'num')+champ('c-jeune','Livret Jeune (€)',c.jeune,'num')],
   ['Ton PEA','Recopie ce que Fortuneo affiche aujourd\'hui.',champ('p-esp','Espèces disponibles (€)',d.pea.especes,'num')+champ('p-vers','Total versé depuis l\'ouverture (€)',d.pea.versements,'num')+champ('p-ouv','Date d\'ouverture',d.pea.ouverture,'date')],
   ['Tes actions et ETF','Ajoute chaque ligne avec son PRU (prix de revient unitaire).',d.pea.lignes.map((l,i)=>rang(`<b>${esc(l.nom)}</b><div class="mut">${l.qte} × PRU ${l.pru.toFixed(2)} €</div>`,`<button class="lien" data-a="retirer" data-i="${i}">Retirer</button>`)).join('')+`<div class="bloc">${choixTitre()}${champ('f-qte','Quantité détenue','','num')}${champ('f-pru','PRU (€)','','num')}<button data-a="ajoutLigne">+ Ajouter cette ligne</button></div>`],
   ['Ton or','Laisse vide si tu n\'en as pas.',champ('o-g','Or fin (grammes)',d.or.grammes,'num')+champ('o-n','Napoléons 20 F (nombre)',d.or.napoleons,'num')+champ('o-a','Prix d\'achat total (€)',d.or.achat,'num')]];
  const [titre,aide,corps]=pages[etape];
  return `<div class="etapes">${pages.map((p,i)=>`<i class="${i<=etape?'on':''}"></i>`).join('')}</div><div class="card"><h3>${titre}</h3><p class="mut">${aide}</p>${corps}</div>
  <button class="ok large" data-a="suivant">${etape<3?'Continuer':'Terminer'}</button>${etape?'<button class="lien large" data-a="retour">Retour</button>':''}`;
}
/* ---------- opérations du quotidien ---------- */
const FORMS={
 achat:['Achat',()=>choixTitre()+champ('f-qte','Quantité achetée','','num')+champ('f-prix','Prix unitaire payé (€)','','num')+champ('f-frais','Frais (€)','','num')+champ('f-date','Date',jour(),'date')],
 vente:['Vente',()=>`<label for="f-sym">Titre vendu</label><select id="f-sym">${mesTitres()}</select>`+champ('f-qte','Quantité vendue','','num')+champ('f-prix','Prix unitaire (€)','','num')+champ('f-frais','Frais (€)','','num')+champ('f-date','Date',jour(),'date')],
 versement:['Versement sur le PEA',()=>champ('f-m','Montant (€)','','num')+champ('f-date','Date',jour(),'date')+'<p class="mut">Retiré du compte de dépôt et ajouté aux espèces du PEA.</p>'],
 dividende:['Dividende reçu',()=>`<label for="f-sym">Titre</label><select id="f-sym">${mesTitres()}</select>`+champ('f-m','Montant reçu (€)','','num')+champ('f-date','Date',jour(),'date')],
 soldes:['Mettre à jour mes soldes',()=>champ('c-depot','Compte de dépôt (€)',S.comptes.depot,'num')+champ('c-livretA','Livret A (€)',S.comptes.livretA,'num')+champ('c-lep','LEP (€)',S.comptes.lep,'num')+champ('c-jeune','Livret Jeune (€)',S.comptes.jeune,'num')+S.pea.lignes.map((l,i)=>M.titres[l.sym]?'':champ('k-'+i,'Cours actuel de '+esc(l.nom)+' (€)',l.coursManuel,'num')).join('')],
 budget:['Entrées et dépenses du mois',()=>{const b=S.budget[mois()]||{};return champ('b-e','Entrées (€)',b.entrees,'num')+champ('b-d','Dépenses (€)',b.depenses,'num')}],
 or:['Mon or',()=>champ('o-g','Or fin (grammes)',S.or.grammes,'num')+champ('o-n','Napoléons 20 F (nombre)',S.or.napoleons,'num')+champ('o-a','Prix d\'achat total (€)',S.or.achat,'num')]
};

const ECRANS={
accueil(){
  const x=totaux(), parts=[['Bourse (PEA)',x.titres,'--c1'],['Livrets',x.livrets,'--c2'],['Argent qui dort',x.dort,'--c3'],['Or',x.or,'--c4']];
  let acc=0;const tranches=parts.map(p=>{const d=acc;acc+=x.total?p[1]/x.total*100:0;return `var(${p[2]}) ${d}% ${acc}%`}).join(',');
  const h=Object.entries(S.historique).sort(), avant=h.filter(e=>e[0]<mois()).pop();
  const rappel=new Date().getDate()>=5&&S.investi!==mois()?`<div class="card alerte"><span>📅 Pense à investir sur ton PEA</span><button class="ok" data-a="investi">Fait</button></div>`:'';
  const b=S.budget[mois()], prochain=aVenir()[0], c=S.comptes;
  return rappel+`<div class="card centre"><div class="mut">Mon patrimoine</div><div class="big">${eur(x.total)}</div>${avant?`<div>${gain(x.total-avant[1])} <span class="mut">depuis le mois dernier</span></div>`:''}
  <div class="donut" style="background:${x.total?`conic-gradient(${tranches})`:'var(--line)'}"></div>
  ${parts.map(p=>rang(`<span class="dot" style="background:var(${p[2]})"></span>${p[0]}`,`${eur(p[1])} <span class="mut">${x.total?Math.round(p[1]/x.total*100):0} %</span>`)).join('')}</div>
  <div class="card"><h2>Mes comptes</h2>${rang('Compte de dépôt',eur(c.depot))}${rang('Livret A',eur(c.livretA))}${rang('LEP',eur(c.lep))}${rang('Livret Jeune',eur(c.jeune))}${rang('Espèces PEA',eur(S.pea.especes))}</div>
  ${b?`<div class="card"><h2>Ce mois-ci</h2>${rang('Entrées',eur(b.entrees))}${rang('Dépenses',eur(b.depenses))}${rang('<b>Reste</b>',gain(b.entrees-b.depenses))}</div>`:''}
  ${prochain?`<div class="card"><h2>Prochain dividende (${esc(prochain.statut)})</h2>${rang(`${esc(prochain.nom)}<div class="mut">${fdate(prochain.date)}</div>`,eur(prochain.total))}</div>`:''}
  <p class="mut centre">${M.maj?'Cours du '+esc(M.maj):'Cours pas encore disponibles'}</p>`;
},
pea(){
  const x=totaux(), cout=x.L.reduce((a,l)=>a+l.cout,0), pv=x.titres-cout, j=x.L.reduce((a,l)=>a+l.jourEur,0);
  return `<div class="card centre"><div class="mut">Valeur du PEA</div><div class="big">${eur(x.pea)}</div><div>${gain(pv,cout?pv/cout*100:0)} <span class="mut">plus-value</span></div><div class="mut">Dernière séance : ${gain(j)}</div></div>
  <div class="card">${x.L.map(l=>rang(`<b>${esc(l.nom)}</b><div class="mut"><span class="m">${l.qte}</span> × ${l.cours.toFixed(2)} €<br>PRU ${l.pru.toFixed(2)} €${l.sansCours?' · pas de cours auto':''}</div>`,`${eur(l.valeur)}<div>${gain(l.pv,l.pvp)}</div>`)).join('')||'<p class="mut">Aucune ligne. Utilise le bouton +.</p>'}
  ${rang('Espèces non investies',eur(S.pea.especes))}${S.pea.versements?rang('Total versé',eur(S.pea.versements)):''}</div>`;
},
divs(){
  const av=aVenir(), lim=(+jour().slice(0,4)+1)+jour().slice(4), an=jour().slice(0,4);
  const douze=av.filter(d=>d.date<lim).reduce((a,d)=>a+d.total,0), recu=S.recus.filter(r=>r.date.startsWith(an)).reduce((a,r)=>a+r.montant,0);
  return `<div class="card centre"><div class="mut">Attendu sur 12 mois (estimation)</div><div class="big">${eur(douze)}</div><div class="mut">Déjà reçu en ${an} : ${eur(recu)}</div></div>
  <div class="card"><h2>À venir</h2>${av.slice(0,20).map(d=>rang(`<b>${esc(d.nom)}</b><div class="mut">${fdate(d.date)} · ${esc(d.statut)}</div>`,`${eur(d.total)}<div class="mut">${d.montant.toFixed(2)} € / titre</div>`)).join('')||'<p class="mut">Rien à afficher pour l\'instant.</p>'}</div>
  ${S.recus.length?`<div class="card"><h2>Reçus</h2>${S.recus.map(r=>rang(`${esc(r.nom)}<div class="mut">${fdate(r.date)}</div>`,eur(r.montant))).join('')}</div>`:''}`;
},
plus(){
  if(op)return `<div class="card"><h3>${FORMS[op][0]}</h3>${FORMS[op][1]()}</div><button class="ok large" data-a="valider">Valider</button><button class="lien large" data-a="fermer">Annuler</button>`;
  return `<div class="tuiles">${tuile('op-achat','🛒','Achat','recalcule le PRU')}${tuile('op-vente','💸','Vente','')}${tuile('op-versement','➡️','Versement PEA','')}${tuile('op-dividende','💶','Dividende reçu','')}${tuile('op-soldes','🏦','Soldes','comptes et livrets')}${tuile('op-budget','🧾','Budget','du mois')}${tuile('op-or','🥇','Or','')}</div>
  <div class="card"><h2>Dernières opérations</h2>${S.ops.slice(0,15).map(o=>rang(`${esc(o.txt)}<div class="mut">${fdate(o.date)}</div>`,'')).join('')||'<p class="mut">Aucune pour l\'instant.</p>'}${S.annul?'<button class="lien" data-a="defaire">↩ Annuler la dernière opération</button>':''}</div>`;
},
actus(){
  return `<div class="card"><h2>Actualité économique</h2>${M.actus.filter(a=>/^https:\/\//.test(a.lien)).map(a=>`<div class="row"><a href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">${esc(a.titre)}<div class="mut">${esc(a.source)}</div></a></div>`).join('')||'<p class="mut">Disponible après la première mise à jour en ligne.</p>'}</div>`;
},
reglages(){
  return `<div class="card"><h2>Corriger ma situation</h2><p class="mut">Reprend la configuration avec tes chiffres actuels.</p><button data-a="reconfig">Modifier</button></div><div class="card"><h2>Rappel du 5 du mois</h2><p>Ajoute un rappel mensuel à l'agenda de ton téléphone.</p><button class="ok" data-a="ics">Créer le rappel</button></div>
  <div class="card"><h2>Sauvegarde</h2><p class="mut">Tes données ne sont que sur ce téléphone. Exporte une sauvegarde de temps en temps et garde-la pour toi : elle contient tes montants.</p><button class="ok" data-a="export">Exporter</button><p><label for="imp">Restaurer une sauvegarde</label><input type="file" id="imp" accept=".json,application/json"></p></div>
  <div class="card"><button data-a="effacer">Effacer toutes mes données</button></div>`;
}};
const TITRES={accueil:"Vue d'ensemble",pea:'Mon PEA',divs:'Dividendes',plus:'Ajouter',actus:'Actus',reglages:'Réglages'};

function afficher(){
  document.body.classList.toggle('cache',S.masque);
  document.body.classList.toggle('setup',!S.config);
  if(!S.config&&!brouillon)brouillon=JSON.parse(JSON.stringify(S));
  $('#titre').textContent=S.config?TITRES[vue]:'Configuration';
  $('#vue').innerHTML=S.config?ECRANS[vue]():config();
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===vue));
}
function photo(){const t=totaux().total;if(t>0){S.historique[mois()]=Math.round(t*100)/100}}
function telecharger(nom,texte,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([texte],{type}));a.download=nom;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
const v=id=>$('#'+id).value.trim();

/* Lit le titre choisi dans un formulaire */
function titreChoisi(lignes){
  const sym=v('f-sym'), nom=$('#f-nom')?v('f-nom'):'';
  if(sym)return {sym,nom:M.titres[sym]?.nom||lignes.find(l=>l.sym===sym)?.nom||sym};
  if(!nom)return null;
  return {sym:lignes.find(l=>l.nom.toLowerCase()===nom.toLowerCase())?.sym||'libre:'+nom.toLowerCase(),nom};
}
/* Achat : nouveau PRU = (ancien coût + achat + frais) / nouvelle quantité */
function acheter(lignes,t,qte,prix,frais){
  let l=lignes.find(l=>l.sym===t.sym);
  if(!l){l={sym:t.sym,nom:t.nom,qte:0,pru:0};lignes.push(l)}
  l.pru=(l.qte*l.pru+qte*prix+frais)/(l.qte+qte);
  l.qte=+(l.qte+qte).toFixed(6);
  return l;
}
function garder(){ /* lit la page de configuration affichée */
  const d=brouillon;
  if(etape===0)for(const k of Object.keys(d.comptes))d.comptes[k]=num(v('c-'+k));
  if(etape===1)Object.assign(d.pea,{especes:num(v('p-esp')),versements:num(v('p-vers')),ouverture:v('p-ouv')});
  if(etape===3)d.or={grammes:num(v('o-g')),napoleons:num(v('o-n')),achat:num(v('o-a'))};
}
function ajouterLigne(){
  const t=titreChoisi(brouillon.pea.lignes), qte=num(v('f-qte')), pru=num(v('f-pru'));
  if(!t||qte<=0||pru<=0){alert('Indique le titre, la quantité et le PRU.');return false}
  if(brouillon.pea.lignes.some(l=>l.sym===t.sym)){alert('Ce titre est déjà ajouté.');return false}
  brouillon.pea.lignes.push({...t,qte,pru});
}
function appliquer(){
  const date=$('#f-date')?v('f-date')||jour():jour(), m=$('#f-m')?num(v('f-m')):0;
  const e2=n=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
  const refus=t=>{alert(t);return null};
  if(op==='achat'||op==='vente'){
    const t=titreChoisi(S.pea.lignes), qte=num(v('f-qte')), prix=num(v('f-prix')), frais=num(v('f-frais'));
    if(!t||qte<=0||prix<=0)return refus('Indique le titre, la quantité et le prix.');
    if(op==='achat'){
      const cout=qte*prix+frais, manque=+(cout-S.pea.especes).toFixed(2);
      if(manque>0){
        if(!confirm('Il manque '+e2(manque)+' d\'espèces sur le PEA. Les compter comme un versement depuis le compte de dépôt ?'))return null;
        S.pea.versements+=manque;S.comptes.depot-=manque;S.pea.especes+=manque;
      }
      S.pea.especes-=cout;
      const l=acheter(S.pea.lignes,t,qte,prix,frais);
      return {date,txt:`Achat ${qte} × ${t.nom} à ${e2(prix)} · PRU ${e2(l.pru)}`};
    }
    const i=S.pea.lignes.findIndex(l=>l.sym===t.sym), l=S.pea.lignes[i];
    if(!l||qte>l.qte)return refus('Tu ne détiens pas cette quantité.');
    const res=(prix-l.pru)*qte-frais;
    S.pea.especes+=qte*prix-frais;l.qte=+(l.qte-qte).toFixed(6);if(!l.qte)S.pea.lignes.splice(i,1);
    return {date,txt:`Vente ${qte} × ${t.nom} à ${e2(prix)} · résultat ${e2(res)}`};
  }
  if(op==='versement'){
    if(m<=0)return refus('Indique le montant.');
    S.comptes.depot-=m;S.pea.especes+=m;S.pea.versements+=m;S.investi=date.slice(0,7);
    return {date,txt:'Versement PEA '+e2(m)};
  }
  if(op==='dividende'){
    const t=titreChoisi(S.pea.lignes);
    if(!t||m<=0)return refus('Indique le titre et le montant.');
    S.recus.unshift({nom:t.nom,date,montant:m});S.pea.especes+=m;
    return {date,txt:`Dividende ${t.nom} ${e2(m)}`};
  }
  if(op==='soldes'){for(const k of Object.keys(S.comptes))S.comptes[k]=num(v('c-'+k));S.pea.lignes.forEach((l,i)=>{if($('#k-'+i))l.coursManuel=num(v('k-'+i))||undefined});return {date,txt:'Soldes mis à jour'}}
  if(op==='budget'){S.budget[mois()]={entrees:num(v('b-e')),depenses:num(v('b-d'))};return {date,txt:'Budget du mois mis à jour'}}
  if(op==='or'){S.or={grammes:num(v('o-g')),napoleons:num(v('o-n')),achat:num(v('o-a'))};return {date,txt:'Or mis à jour'}}
}

const ACTIONS={
 investi(){S.investi=mois()},
 ajoutLigne(){return ajouterLigne()},
 retirer(i){brouillon.pea.lignes.splice(+i,1)},
 retour(){garder();etape--},
 suivant(){
   garder();
   /* une ligne remplie mais pas encore ajoutée n'est pas perdue */
   if(etape===2&&(v('f-qte')||v('f-pru'))&&ajouterLigne()===false)return false;
   if(etape<3){etape++;return}
   S={...brouillon,config:true,annul:null};brouillon=null;etape=0;vue='accueil'},
 ...Object.fromEntries(Object.keys(FORMS).map(k=>['op-'+k,()=>{
   if((k==='vente'||k==='dividende')&&!S.pea.lignes.length){alert('Ajoute d\'abord un titre avec « Achat ».');return false}
   op=k}])),
 fermer(){op=null},
 valider(){
   const avant=JSON.stringify({...S,annul:null});
   const r=appliquer();if(!r)return false;
   S.ops.unshift(r);S.annul=avant;op=null},
 defaire(){if(!confirm('Annuler la dernière opération ?'))return false;S=JSON.parse(S.annul)},
 reconfig(){S.config=false;brouillon=null;etape=0},
 ics(){const d=new Date();if(d.getDate()>5)d.setMonth(d.getMonth()+1,5);else d.setDate(5);
   const j=''+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+'05';
   telecharger('rappel-pea.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//monpatrimoine//FR','BEGIN:VEVENT','UID:rappel-pea@monpatrimoine','DTSTAMP:'+j+'T000000Z','DTSTART:'+j+'T090000','DURATION:PT30M','RRULE:FREQ=MONTHLY;BYMONTHDAY=5','SUMMARY:Investir sur mon PEA','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Investir sur mon PEA','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n'),'text/calendar');return false},
 export(){telecharger('sauvegarde-patrimoine-'+jour()+'.json',JSON.stringify(S),'application/json');return false},
 effacer(){if(!confirm('Tout effacer définitivement ?'))return false;S=vide();brouillon=null;etape=0;vue='accueil'}
};

document.addEventListener('click',e=>{
  const n=e.target.closest('#nav button, #reg');if(n){if(!S.config)return;vue=n.dataset.v;op=null;afficher();scrollTo(0,0);return}
  if(e.target.closest('#masquer')){S.masque=!S.masque;sauver();afficher();return}
  const b=e.target.closest('[data-a]');if(!b)return;
  const a=b.dataset.a;
  if(ACTIONS[a](b.dataset.i)===false)return;
  if(S.config)photo();
  sauver();afficher();
  if(a!=='ajoutLigne'&&a!=='retirer')scrollTo(0,0);
});
document.addEventListener('change',async e=>{
  if(e.target.id!=='imp')return;
  try{const x=JSON.parse(await e.target.files[0].text());
    if(!x.comptes||!x.pea||!Array.isArray(x.pea.lignes))throw 0;
    if(confirm('Remplacer les données actuelles ?')){S=Object.assign(vide(),x,{config:true});brouillon=null;sauver();afficher()}
  }catch(err){alert('Fichier de sauvegarde non reconnu.')}
});

afficher();
/* Seul accès réseau : un fichier public identique pour tout le monde. Rien n'est envoyé. */
fetch('data/market.json',{cache:'no-store',credentials:'omit'}).then(r=>r.json()).then(d=>{M=d;photo();sauver();if(S.config&&!op)afficher();else if(!S.config&&etape===2&&!document.querySelector('input:focus,select:focus')&&!document.querySelector('#f-qte')?.value)afficher()}).catch(()=>{});
navigator.storage?.persist?.();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
