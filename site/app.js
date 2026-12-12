'use strict';
const CLE='patrimoine-v1';
const vide=()=>({comptes:{depot:0,livretA:0,lep:0,jeune:0},pea:{especes:0,versements:0,ouverture:'',lignes:[]},or:{grammes:0,napoleons:0,achat:0},budget:{},recus:[],annonces:{},historique:{},investi:'',masque:false});
let S=vide(), M={maj:null,titres:{},or_eur_g:null,actus:[]}, vue='accueil', edit=null;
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

const ECRANS={
accueil(){
  const x=totaux(), parts=[['Placé en bourse',x.titres,'--c1'],['Sur livrets',x.livrets,'--c2'],['Qui dort (dépôt + espèces PEA)',x.dort,'--c3'],['Or',x.or,'--c4']];
  const h=Object.entries(S.historique).sort().slice(-12);
  let courbe='';
  if(h.length>1){const v=h.map(e=>e[1]),min=Math.min(...v),max=Math.max(...v);
    const pts=v.map((y,i)=>`${i/(v.length-1)*296+2},${82-(max===min?.5:(y-min)/(max-min))*74}`).join(' ');
    courbe=`<div class="card"><h2>Évolution (${h.length} mois)</h2><svg viewBox="0 0 300 90" preserveAspectRatio="none" class="m"><polyline points="${pts}" fill="none" stroke="#4cc2a0" stroke-width="2.5"/></svg></div>`}
  const rappel=new Date().getDate()>=5&&S.investi!==mois()?`<div class="card">📅 <b>C'est le moment d'investir sur ton PEA.</b><br><br><button class="ok" data-a="investi">C'est fait ce mois-ci</button></div>`:'';
  const b=S.budget[mois()];
  return rappel+`<div class="card"><h2>Mon patrimoine</h2><div class="big">${eur(x.total)}</div>
  <div class="bar">${parts.map(p=>`<i style="width:${x.total?p[1]/x.total*100:0}%;background:var(${p[2]})"></i>`).join('')}</div>
  ${parts.map(p=>rang(`<span class="dot" style="background:var(${p[2]})"></span>${p[0]}`,`${eur(p[1])}<div class="mut">${x.total?Math.round(p[1]/x.total*100):0} %</div>`)).join('')}</div>
  ${b?`<div class="card"><h2>Ce mois-ci</h2>${rang('Entrées',eur(b.entrees))}${rang('Dépenses',eur(b.depenses))}${rang('<b>Reste</b>',gain(b.entrees-b.depenses))}</div>`:''}
  ${courbe}
  ${x.total?'':'<div class="card">Pour commencer : remplis <b>Comptes</b>, puis ajoute tes lignes dans <b>PEA</b>.</div>'}
  <p class="mut">${M.maj?'Cours du '+esc(M.maj):'Cours pas encore disponibles'}</p>`;
},
pea(){
  const x=totaux(), cout=x.L.reduce((a,l)=>a+l.cout,0), pv=x.titres-cout, j=x.L.reduce((a,l)=>a+l.jourEur,0);
  const perf=S.pea.versements?x.pea-S.pea.versements:null;
  let cinq='';
  if(S.pea.ouverture){const d=(+S.pea.ouverture.slice(0,4)+5)+S.pea.ouverture.slice(4);cinq=rang('Cap des 5 ans',d<=jour()?'Atteint ✅':fdate(d))}
  const e=edit!==null?S.pea.lignes[edit]||{}:null;
  return `<div class="card"><h2>Valeur du PEA</h2><div class="big">${eur(x.pea)}</div>
   ${rang('Titres',eur(x.titres))}${rang('Espèces non investies',eur(S.pea.especes))}
   ${rang('Plus-value latente',gain(pv,cout?pv/cout*100:0))}${rang('Variation de la dernière séance',gain(j))}
   ${perf===null?'':rang('Gain depuis mes versements',gain(perf,perf/S.pea.versements*100))}
   ${S.pea.versements?rang('Plafond de 150 000 € utilisé','<span class="m">'+Math.round(S.pea.versements/1500)+' %</span>'):''}${cinq}</div>
  <div class="card"><h2>Mes lignes</h2>${x.L.map((l,i)=>rang(
     `<b>${esc(l.nom)}</b><div class="mut"><span class="m">${l.qte}</span> × ${l.cours.toFixed(2)} € · PRU ${l.pru.toFixed(2)} €${l.sansCours?' · pas de cours auto':''}</div><button class="lien" data-a="modif" data-i="${i}">Modifier</button>`,
     `${eur(l.valeur)}<div>${gain(l.pv,l.pvp)}</div><div class="mut">${x.titres?Math.round(l.valeur/x.titres*100):0} % des titres</div>`)).join('')||'<p class="mut">Aucune ligne.</p>'}
   <button class="ok" data-a="nouveau">+ Ajouter une ligne</button></div>
  ${e?`<div class="card" id="form"><h2>${e.sym?'Modifier':'Nouvelle ligne'}</h2>
   <label for="l-sym">Action ou ETF</label><select id="l-sym"><option value="">Autre (saisie libre)</option>${Object.entries(M.titres).sort((a,b)=>a[1].nom.localeCompare(b[1].nom)).map(([s,t])=>`<option value="${esc(s)}"${s===e.sym?' selected':''}>${esc(t.nom)} (${esc(s)})</option>`).join('')}</select>
   ${champ('l-nom','Nom (si saisie libre)',e.sym&&M.titres[e.sym]?'':e.nom)}${champ('l-qte','Quantité',e.qte,'num')}${champ('l-pru','Prix de revient unitaire (PRU) en €',e.pru,'num')}${champ('l-cours','Cours à la main (seulement sans cours auto)',e.coursManuel,'num')}
   <button class="ok" data-a="ligne">Enregistrer</button> <button data-a="annuler">Annuler</button>${e.sym?' <button data-a="suppr">Supprimer</button>':''}</div>`:''}
  <div class="card"><h2>Mon compte PEA</h2>${champ('p-esp','Espèces disponibles (€)',S.pea.especes,'num')}${champ('p-vers','Total versé depuis l\'ouverture (€)',S.pea.versements,'num')}${champ('p-ouv','Date d\'ouverture',S.pea.ouverture,'date')}<button class="ok" data-a="pea">Enregistrer</button></div>`;
},
divs(){
  const av=aVenir(), lim=(+jour().slice(0,4)+1)+jour().slice(4), an=jour().slice(0,4);
  const douze=av.filter(d=>d.date<lim).reduce((a,d)=>a+d.total,0);
  const recu=S.recus.filter(r=>r.date.startsWith(an)).reduce((a,r)=>a+r.montant,0);
  return `<div class="card"><h2>Attendu sur 12 mois (estimation)</h2><div class="big">${eur(douze)}</div>${rang('Reçu en '+an,eur(recu))}</div>
  <div class="card"><h2>À venir (dates de détachement)</h2>${av.slice(0,20).map(d=>rang(`<b>${esc(d.nom)}</b><div class="mut">${fdate(d.date)} · ${esc(d.statut)}</div>`,`${eur(d.total)}<div class="mut">${d.montant.toFixed(2)} € / titre</div>`)).join('')||'<p class="mut">Rien à afficher : ajoute des lignes au PEA. Les ETF capitalisants ne versent pas de dividendes.</p>'}</div>
  ${S.pea.lignes.length?`<div class="card"><h2>Corriger avec une annonce officielle</h2><label for="a-sym">Titre</label><select id="a-sym">${S.pea.lignes.map(l=>`<option value="${esc(l.sym)}">${esc(l.nom)}</option>`).join('')}</select>${champ('a-date','Date de détachement','','date')}${champ('a-m','Montant par titre (€)','','num')}<button class="ok" data-a="annonce">Enregistrer</button></div>`:''}
  <div class="card"><h2>Dividendes reçus</h2>${champ('r-nom','Titre','')}${champ('r-date','Date',jour(),'date')}${champ('r-m','Montant reçu (€)','','num')}<button class="ok" data-a="recu">Ajouter</button>
  ${S.recus.map((r,i)=>rang(`${esc(r.nom)}<div class="mut">${fdate(r.date)}</div>`,`${eur(r.montant)} <button class="lien" data-a="delrecu" data-i="${i}">✕</button>`)).join('')}</div>`;
},
comptes(){
  const c=S.comptes, b=S.budget[mois()]||{}, x=totaux();
  const jauge=(v,max)=>`<div class="bar"><i style="width:${Math.min(100,v/max*100)}%;background:var(--c2)"></i></div><div class="mut">Plafond de versement : ${max.toLocaleString('fr-FR')} €</div>`;
  return `<div class="card"><h2>Mes soldes</h2>${champ('c-depot','Compte de dépôt (€)',c.depot,'num')}${champ('c-livretA','Livret A (€)',c.livretA,'num')}${jauge(c.livretA,22950)}<br>${champ('c-lep','LEP (€)',c.lep,'num')}${jauge(c.lep,10000)}<br>${champ('c-jeune','Livret Jeune (€)',c.jeune,'num')}${jauge(c.jeune,1600)}<br><button class="ok" data-a="comptes">Enregistrer</button></div>
  <div class="card"><h2>Entrées et dépenses du mois</h2>${champ('b-e','Entrées (€)',b.entrees,'num')}${champ('b-d','Dépenses (€)',b.depenses,'num')}<button class="ok" data-a="budget">Enregistrer</button></div>
  <div class="card"><h2>Or</h2>${champ('o-g','Or fin (grammes)',S.or.grammes,'num')}${champ('o-n','Napoléons 20 F (nombre)',S.or.napoleons,'num')}${champ('o-a','Prix d\'achat total (€)',S.or.achat,'num')}
  ${x.grammes?rang(M.or_eur_g?'Valeur du métal':'Prix d\'achat (cours indisponible)',eur(x.or))+(S.or.achat&&M.or_eur_g?rang('Plus-value',gain(x.or-S.or.achat,(x.or/S.or.achat-1)*100)):''):''}<p class="mut">Valeur au cours de l'or, hors prime des pièces.</p><button class="ok" data-a="or">Enregistrer</button></div>`;
},
actus(){
  return `<div class="card"><h2>Actualité économique</h2>${M.actus.filter(a=>/^https:\/\//.test(a.lien)).map(a=>`<div class="row"><a href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">${esc(a.titre)}<div class="mut">${esc(a.source)}</div></a></div>`).join('')||'<p class="mut">Disponible après la première mise à jour en ligne.</p>'}</div>`;
},
reglages(){
  return `<div class="card"><h2>Rappel du 5 du mois</h2><p>Ajoute un rappel mensuel à l'agenda de ton téléphone.</p><button class="ok" data-a="ics">Créer le rappel</button></div>
  <div class="card"><h2>Sauvegarde</h2><p class="mut">Tes données ne sont que sur ce téléphone. Exporte une sauvegarde de temps en temps et garde-la pour toi : elle contient tes montants.</p><button class="ok" data-a="export">Exporter</button><p><label for="imp">Restaurer une sauvegarde</label><input type="file" id="imp" accept=".json,application/json"></p></div>
  <div class="card"><button data-a="effacer">Effacer toutes mes données</button></div>`;
}};
const TITRES={accueil:"Vue d'ensemble",pea:'Mon PEA',divs:'Dividendes',comptes:'Mes comptes',actus:'Actus',reglages:'Réglages'};

function afficher(){
  document.body.classList.toggle('cache',S.masque);
  $('#titre').textContent=TITRES[vue];
  $('#vue').innerHTML=ECRANS[vue]();
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===vue));
}
function photo(){const t=totaux().total;if(t>0){S.historique[mois()]=Math.round(t*100)/100}}
function telecharger(nom,texte,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([texte],{type}));a.download=nom;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
const v=id=>$('#'+id).value.trim();

const ACTIONS={
 investi(){S.investi=mois()},
 nouveau(){edit=S.pea.lignes.length},
 modif(i){edit=+i},
 annuler(){edit=null},
 ligne(){
   const ancien=S.pea.lignes[edit];
   const sym=v('l-sym')||(ancien?.sym?.startsWith('libre:')?ancien.sym:'libre:'+Date.now());
   const nom=M.titres[sym]?.nom||v('l-nom')||ancien?.nom, qte=num(v('l-qte')), pru=num(v('l-pru'));
   if(!nom||qte<=0||pru<=0){alert('Indique le titre, la quantité et le PRU.');return false}
   if(S.pea.lignes.some((l,i)=>i!==edit&&l.sym===sym)){alert('Ce titre est déjà dans la liste : modifie sa ligne.');return false}
   S.pea.lignes[edit]={sym,nom,qte,pru,coursManuel:num(v('l-cours'))||undefined};edit=null},
 suppr(){if(!confirm('Supprimer cette ligne ?'))return false;S.pea.lignes.splice(edit,1);edit=null},
 pea(){Object.assign(S.pea,{especes:num(v('p-esp')),versements:num(v('p-vers')),ouverture:v('p-ouv')})},
 annonce(){const d=v('a-date'),m=num(v('a-m'));if(!d||m<=0){alert('Indique la date et le montant.');return false}S.annonces[v('a-sym')]={date:d,montant:m}},
 recu(){const n=v('r-nom'),d=v('r-date'),m=num(v('r-m'));if(!n||!d||m<=0){alert('Remplis les trois champs.');return false}S.recus.unshift({nom:n,date:d,montant:m})},
 delrecu(i){S.recus.splice(+i,1)},
 comptes(){for(const k of Object.keys(S.comptes))S.comptes[k]=num(v('c-'+k))},
 budget(){S.budget[mois()]={entrees:num(v('b-e')),depenses:num(v('b-d'))}},
 or(){S.or={grammes:num(v('o-g')),napoleons:num(v('o-n')),achat:num(v('o-a'))}},
 ics(){const d=new Date();if(d.getDate()>5)d.setMonth(d.getMonth()+1,5);else d.setDate(5);
   const j=''+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+'05';
   telecharger('rappel-pea.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//monpatrimoine//FR','BEGIN:VEVENT','UID:rappel-pea@monpatrimoine','DTSTAMP:'+j+'T000000Z','DTSTART:'+j+'T090000','DURATION:PT30M','RRULE:FREQ=MONTHLY;BYMONTHDAY=5','SUMMARY:Investir sur mon PEA','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Investir sur mon PEA','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n'),'text/calendar');return false},
 export(){telecharger('sauvegarde-patrimoine-'+jour()+'.json',JSON.stringify(S),'application/json');return false},
 effacer(){if(!confirm('Tout effacer définitivement ?'))return false;S=vide()}
};

document.addEventListener('click',e=>{
  const n=e.target.closest('#nav button');if(n){vue=n.dataset.v;edit=null;afficher();scrollTo(0,0);return}
  if(e.target.closest('#masquer')){S.masque=!S.masque;sauver();afficher();return}
  const b=e.target.closest('[data-a]');if(!b)return;
  const a=b.dataset.a;
  if(ACTIONS[a](b.dataset.i)===false)return;
  if(!['effacer','nouveau','modif','annuler'].includes(a))photo();
  sauver();afficher();
  if(a==='nouveau'||a==='modif')$('#form').scrollIntoView();
});
document.addEventListener('change',async e=>{
  if(e.target.id!=='imp')return;
  try{const x=JSON.parse(await e.target.files[0].text());
    if(!x.comptes||!x.pea||!Array.isArray(x.pea.lignes))throw 0;
    if(confirm('Remplacer les données actuelles ?')){S=Object.assign(vide(),x);sauver();afficher()}
  }catch(err){alert('Fichier de sauvegarde non reconnu.')}
});

afficher();
/* Seul accès réseau : un fichier public identique pour tout le monde. Rien n'est envoyé. */
fetch('data/market.json',{cache:'no-store',credentials:'omit'}).then(r=>r.json()).then(d=>{M=d;photo();sauver();if(edit===null&&!document.activeElement.matches('input,select'))afficher()}).catch(()=>{});
navigator.storage?.persist?.();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
