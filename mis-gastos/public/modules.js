const style=document.createElement('style');
style.textContent='body{max-width:1100px}nav{display:flex;flex-wrap:wrap;gap:4px;margin:10px 0}.on{font-weight:700;outline:2px solid #3b82f6}.bar{height:12px;background:#3b82f6;border-radius:4px;min-width:2px}@media print{nav,form,button,input,select{display:none}}';
document.head.append(style);
const TABS={resumen:'Resumen',quincenas:'Quincenas',deudas:'Deudas',abonos:'Abonos',metas:'Metas',ahorros:'Ahorros',liam:'Plan para Liam Sael',inversiones:'Marty Solutions',cobros:'Cobros',reportes:'Reportes',ajustes:'Ajustes',importar:'Importar Excel'};
const main=$('#main'), quin=document.createElement('section'), view=document.createElement('section'), nav=document.createElement('nav');
quin.append(...main.childNodes); main.append(nav,view,quin); quin.prepend($('#out'));
nav.innerHTML=Object.entries(TABS).map(([k,v])=>`<button data-tab="${k}">${v}</button>`).join('')+'<button id="theme">Claro / oscuro</button>';
let M, tab='resumen', edit=null;
const add=(a,f)=>a.reduce((s,x)=>s+Math.round((+f(x)||0)*100),0)/100;
const cards=l=>'<div class="cards">'+l.map(([k,v])=>`<div class="card">${k}<b>${v}</b></div>`).join('')+'</div>';
const table=(h,rows)=>`<div class="wrap"><table><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const bars=(title,l)=>{const max=Math.max(1,...l.map(x=>x[1]));return `<h3>${title}</h3>`+table(['','RD$',''],l.map(([k,v])=>[esc(k),money(v),`<div class="bar" style="width:${v/max*100}%"></div>`]))};
const group=(a,key,val)=>Object.entries(a.reduce((o,x)=>(o[key(x)]=add([o[key(x)]||0,val(x)],Number),o),{}));
const label=(mod,id)=>{const r=M.data[mod].find(x=>x.id===id);return r?r.nombre||`${r.cliente} (${r.fecha})`:''};
const today=()=>new Date().toLocaleDateString('en-CA');
const balance=d=>add([d['monto original'],-add(M.data.abonos.filter(a=>a.deuda===d.id),a=>a.monto)],Number);

function extra(){
  const D=M.data;
  if(tab==='deudas') return [['saldo','pagado','estado'],r=>{const b=balance(r);const p=Math.max(0,Math.min(100,(1-b/r['monto original'])*100||0)),st=b<=0?['ok','Saldada']:(r.vencimiento&&r.vencimiento<today())||r['pagos atrasados']>0?['bad','Atrasada']:['info','Activa'];return[money(b),`${p.toFixed(0)}%<div class="meter"><i style="width:${p}%"></i></div>`,`<span class="badge ${st[0]}">${st[1]}</span>`]}];
  if(tab==='metas') return [['ahorrado','falta','meses estimados'],r=>{const s=D.ahorros.filter(a=>a.meta===r.id),got=add(s,a=>a.realizado),left=Math.max(0,r.objetivo-got),n=new Set(s.filter(a=>a.realizado>0).map(a=>a.fecha.slice(0,7))).size;const plan=add(D.ahorros,a=>a.planificado)/(new Set(D.ahorros.map(a=>a.fecha.slice(0,7))).size||1),pace=got?got/n:plan;return[money(got),money(left),left?(pace?Math.ceil(left/pace):'—'):0]}];
  if(tab==='inversiones') return [['interés generado','total a recibir','cobrado'],r=>{const i=r.inversion*r['interes %']/100;return[money(i),money(r.inversion+i),money(add(D.cobros.filter(c=>c.inversion===r.id),c=>c.capital+c.ganancia))]}];
  return [[],()=>[]];
}
function summary(){
  const D=M.data, E=M.entries, inc=E.filter(e=>e.kind==='income'), exp=E.filter(e=>e.kind==='tx');
  const soon=new Date(Date.now()+7*864e5).toLocaleDateString('en-CA');
  const due=D.deudas.filter(d=>balance(d)>0&&d.vencimiento&&d.vencimiento<=soon);
  return cards([['Deudas actuales',money(add(D.deudas,balance))],['Ahorro planificado',money(add(D.ahorros,a=>a.planificado))],['Ahorro realizado',money(add(D.ahorros,a=>a.realizado))],['Capital invertido',money(add(D.inversiones,i=>i.inversion))],['Ganancia cobrada',money(add(D.cobros,c=>c.ganancia))]])
  +'<h3>Próximos pagos y atrasos</h3>'+table(['Concepto','Fecha','Monto'],[...due.map(d=>[esc(d.nombre),d.vencimiento,money(balance(d))]),...exp.filter(e=>e.status!=='PAGADO').map(e=>[esc(e.description),e.date,money(e.amount)])])
  +bars('Ingresos por mes',group(inc,e=>e.date.slice(0,7),e=>e.amount))+bars('Gastos por mes',group(exp,e=>e.date.slice(0,7),e=>e.amount))
  +bars('Gastos por categoría',group(exp,e=>e.categoryId,e=>e.amount))+bars('Fijos y variables',group(exp,e=>e.type,e=>e.amount))
  +bars('Evolución del ahorro',group([...D.ahorros].sort((a,b)=>a.fecha.localeCompare(b.fecha)),a=>a.fecha.slice(0,7),a=>a.realizado));
}
function form(){
  const row=M.data[tab].find(r=>r.id===edit)||{};
  return '<form id="mf">'+M.fields[tab].map(([n,k])=>{const req=k.endsWith('?')?'':'required';k=k.replace('?','');const v=esc(row[n]??'');
    let c;
    if(k[0]==='@'||k.includes('|')){const o=k[0]==='@'?M.data[k.slice(1)].map(r=>[r.id,label(k.slice(1),r.id)]):k.split('|').map(x=>[x,x]);
      c=`<select name="${n}" ${req}><option value="">—</option>${o.map(([i,t])=>`<option value="${esc(i)}" ${row[n]===i?'selected':''}>${esc(t)}</option>`).join('')}</select>`}
    else c=`<input name="${n}" type="${k==='money'?'number':k}" ${k==='money'?'step="0.01" min="0"':''} value="${v}" ${req}>`;
    return `<label>${n} ${c}</label> `}).join('')+'<button>Guardar</button><button type="button" data-cancel>Cancelar</button></form>';
}
function reports(){
  return '<p>Desde <input type="date" id="from"> Hasta <input type="date" id="to"> <button data-csv="entries">Ingresos y gastos (CSV)</button> <button data-print>Imprimir / PDF</button></p>'
  +Object.keys(M.data).filter(m=>m!=='ajustes').map(m=>`<button data-csv="${m}">${TABS[m]} (CSV)</button>`).join('');
}
function draw(){
  quin.hidden=tab!=='quincenas'; view.hidden=!quin.hidden;
  nav.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  if(view.hidden) return;
  let h=`<h2>${TABS[tab]}</h2>`;
  if(tab==='resumen') h+=summary();
  else if(tab==='reportes') h+=reports();
  else if(tab==='importar') h+='<p>Elige tu Excel y el mes al que corresponde.</p><form id="imp"><input type="file" name="archivo" accept=".xlsx" required> <input type="month" name="mes" required> <button>Importar</button></form>';
  else{
    const D=M.data, [cols,calc]=extra(), names=M.fields[tab].map(f=>f[0]);
    if(tab==='liam'){const total=add(D.liam,x=>x.precio),got=add(D.liam.filter(x=>x.estado==='Comprado'),x=>x.precio),budget=+D.ajustes[0]?.['presupuesto Liam']||0;
      h+=cards([['Presupuesto',money(budget)],['Total lista',money(total)],['Comprado',money(got)],['Disponible',money(budget-got)],['Pendiente',money(total-got)],['Completado',total?(got/total*100).toFixed(0)+'%':'—']])}
    if(tab==='ahorros'){const rate=D.ajustes[0]?.['porcentaje de ahorro']??15;h+=`<p>Meta por quincena: ${rate}% de tus ingresos.</p>`}
    if(tab!=='ajustes'||!D.ajustes.length||edit) h+=form();
    h+=table([...names,...cols,''],D[tab].map(r=>[...M.fields[tab].map(([n,k])=>k[0]==='@'?esc(label(k.slice(1).replace('?',''),r[n])):esc(r[n])),...calc(r),`<button data-edit="${r.id}">Editar</button><button data-del="${r.id}">Eliminar</button>`]));
  }
  view.innerHTML=h;
}
async function refresh(){M=await api('mod');draw()}
function csv(name){
  let rows=name==='entries'?M.entries.filter(e=>e.date>=($('#from').value||'0')&&e.date<=($('#to').value||'9')).map(e=>({fecha:e.date,tipo:e.kind==='tx'?'gasto':'ingreso',descripcion:e.description,monto:e.amount,categoria:e.categoryId,estado:e.status})):M.data[name].map(({id,...r})=>{for(const [n,k] of M.fields[name]) if(k[0]==='@') r[n]=label(k.slice(1).replace('?',''),r[n]);return r});
  if(!rows.length) return alert('No hay datos');
  const cell=v=>'"'+String(v??'').replace(/^([=+\-@])/,"'$1").replace(/"/g,'""')+'"';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+[Object.keys(rows[0]),...rows.map(Object.values)].map(r=>r.map(cell).join(',')).join('\n')],{type:'text/csv'}));a.download=name+'.csv';a.click();
}
main.addEventListener('click',async e=>{
  const d=e.target.dataset;
  if(d.tab){tab=d.tab;edit=null;await refresh()}
  if(e.target.id==='theme'){const r=document.documentElement.style;r.colorScheme=r.colorScheme==='dark'?'light':'dark'}
  if(d.edit){edit=d.edit;draw()}
  if('cancel' in d){edit=null;draw()}
  if(d.del&&confirm('¿Eliminar este registro?')){await api(`mod/${tab}/${d.del}`,'DELETE');await refresh()}
  if(d.csv) csv(d.csv);
  if('print' in d) print();
});
view.addEventListener('submit',async e=>{e.preventDefault();
  if(e.target.id==='imp'){const r=await fetch('/api/import',{method:'POST',body:new FormData(e.target)}),x=await r.json();
    alert(r.ok?'Importado: '+(x.imported.join(', ')||'nada nuevo'):x.error);if(r.ok){$('#ym').value=e.target.mes.value;tab='quincenas';$('#ym').onchange();await refresh()}return}await api('mod/'+tab+(edit?'/'+edit:''),edit?'PUT':'POST',Object.fromEntries(new FormData(e.target)));edit=null;await refresh()});
new MutationObserver(()=>{if(!main.hidden&&!M) refresh()}).observe(main,{attributes:true});
if(!main.hidden) refresh();

// ---- Estilo ----
const look=document.createElement('style');
look.textContent=`
:root{color-scheme:dark;--bg:#0c0c0c;--card:#181818;--soft:#232323;--text:#f4f4f2;--muted:#94948f;--line:#2b2b2b;--accent:#f1fca6;--on:#15160c;--ok:#8fe388;--warn:#f0b840;--bad:#ff7b72;--info:#7cc4f5}
:root[data-theme=light]{color-scheme:light;--bg:#eeeeea;--card:#fff;--soft:#f3f3ef;--text:#161616;--muted:#666661;--line:#e0e0da;--accent:#e4f56b;--ok:#23762c;--warn:#8a5d00;--bad:#c0362c;--info:#1767a8}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--text);max-width:1320px;margin:0 auto;padding:20px;font:14px/1.5 Inter,-apple-system,system-ui,sans-serif}
h1{font-size:30px;letter-spacing:-.5px;color:var(--text)}
h2{font-size:28px;letter-spacing:-.5px;margin:4px 0 16px}
h3{font-size:17px;margin:24px 0 10px}
#main:not([hidden]){display:grid;grid-template-columns:230px minmax(0,1fr);gap:24px;align-items:start}
nav{display:flex;flex-direction:column;flex-wrap:nowrap;gap:6px;margin:0;background:var(--card);border-radius:28px;padding:14px 10px;position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}
nav button{display:flex;align-items:center;gap:10px;flex-shrink:0;background:none;border-color:transparent;color:var(--muted);text-align:left;padding:5px 12px 5px 5px}
nav button svg{width:32px;height:32px;padding:8px;border-radius:50%;background:var(--soft);fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
nav button.on{background:var(--soft);color:var(--text);outline:0}
nav button.on svg{background:var(--text);color:var(--bg)}
button{font:inherit;background:var(--soft);color:var(--text);border:1px solid var(--line);border-radius:999px;padding:8px 16px;margin:2px;cursor:pointer}
button:hover{border-color:var(--muted)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
form button:not([type]),[data-print]{background:var(--accent);color:var(--on);border-color:var(--accent);font-weight:600}
[data-del],[data-a=d],[data-a=di]{color:var(--bad)}
input,select,textarea{font:inherit;background:var(--soft);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:8px 12px;max-width:100%}
form{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:16px;margin-bottom:16px}
label{display:inline-block;margin:4px 8px 4px 0;color:var(--muted)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:16px 18px;color:var(--muted)}
.card b{display:block;color:var(--text);font-size:23px;margin-top:8px;font-variant-numeric:tabular-nums}
.wrap{background:var(--card);border:1px solid var(--line);border-radius:22px;margin-bottom:16px;padding:6px 10px;overflow-x:auto}
.wrap:has(table:empty){display:none}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th{color:var(--muted);font-size:13px;font-weight:500;text-align:left}
td,th{padding:11px 10px;border:0;border-bottom:1px solid var(--line)}
tr:last-child td{border-bottom:0}
tr:hover td{background:var(--soft)}
.bar,.meter{height:6px;border-radius:99px}
.bar{background:var(--warn)}
.meter{width:90px;background:var(--line);overflow:hidden}
.meter i{display:block;height:100%;background:var(--ok)}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;white-space:nowrap}
.badge.ok{color:var(--ok);background:#8fe3881f}.badge.bad{color:var(--bad);background:#ff7b721f}.badge.info{color:var(--info);background:#7cc4f51f}
@media (max-width:700px){body{padding:10px}#main:not([hidden]){display:block}nav{flex-direction:row;overflow-x:auto;position:static;margin-bottom:12px}nav button{white-space:nowrap}}
@media print{:root{--bg:#fff;--card:#fff;--soft:#fff;--text:#000;--muted:#444;--line:#ccc}#main:not([hidden]){display:block}nav,form,button,input,select{display:none}}`;
document.head.append(look);
nav.append($('#out'));
const ICONS={resumen:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',quincenas:'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',deudas:'M3 6h18v12H3zM3 10h18',abonos:'M12 4v12M7 11l5 5 5-5M5 20h14',metas:'M12 3a9 9 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0',ahorros:'M4 7h16v12H4zM4 7l11-3v3M16 13h.01',liam:'M12 20s-8-5-8-11a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 6-8 11-8 11z',inversiones:'M4 17l6-6 4 4 6-8M15 7h5v5',cobros:'M12 3v18M17 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H6',reportes:'M6 3h9l4 4v14H6zM9 12h7M9 16h7',ajustes:'M4 7h16M4 17h16M9 4v6M15 14v6',importar:'M12 16V4M7 9l5-5 5 5M5 20h14'};
const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
nav.querySelectorAll('[data-tab]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(ICONS[b.dataset.tab])));
$('#theme').insertAdjacentHTML('afterbegin',icon('M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16'));
document.documentElement.dataset.theme='dark';
$('#theme').onclick=e=>{e.stopPropagation();const r=document.documentElement;r.dataset.theme=r.dataset.theme==='dark'?'light':'dark'};

// ---- Sin campo "Descripción" en Ingreso y Gasto ----
// Se oculta y, al guardar, se rellena con la categoría para que las listas no queden en blanco.
quin.querySelectorAll('input[placeholder^="Descripci"]').forEach(i=>{
  i.required=false; i.style.display='none';
  let auto='';
  i.form?.parentNode.addEventListener('submit',e=>{
    if(e.target!==i.form) return;
    const s=i.form.querySelectorAll('select')[1];
    if(!i.value||i.value===auto) i.value=auto=s?.selectedOptions[0]?.text||'Sin descripción';
  },true);
});

// ---- Título animado corporativo ----
(()=>{
  const h=document.querySelector('h1'); if(!h) return;
  const text=h.textContent.trim(), css=document.createElement('style');
  css.textContent=`
h1.brand{position:relative;width:fit-content;max-width:100%;margin:0 0 18px;padding:0 0 10px;color:var(--text);font:600 clamp(20px,2.6vw,28px)/1.25 Inter,-apple-system,system-ui,sans-serif;letter-spacing:-.3px}
h1.brand .w{display:inline-block;overflow:hidden;vertical-align:bottom;padding-bottom:2px}
h1.brand .w span{display:inline-block;animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
h1.brand::after{content:'';position:absolute;left:0;bottom:0;width:100%;height:3px;border-radius:3px;background:var(--accent);transform-origin:left;animation:line .8s .6s cubic-bezier(.7,0,.2,1) both}
@keyframes rise{from{transform:translateY(105%);opacity:0}to{transform:none;opacity:1}}
@keyframes line{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media (prefers-reduced-motion:reduce){h1.brand .w span,h1.brand::after{animation:none}}
@media print{h1.brand .w span,h1.brand::after{animation:none}}`;
  document.head.append(css);
  h.innerHTML=text.split(/\s+/).map((w,i)=>`<span class="w"><span style="animation-delay:${i*.09}s">${esc(w)}</span></span>`).join(' ');
  h.classList.add('brand');
})();

// ---- Acabado neón (como la imagen de referencia) ----
(()=>{
  const h=document.querySelector('h1.brand'); if(!h) return;
  const font=document.createElement('link'), css=document.createElement('style');
  font.rel='stylesheet'; font.href='https://fonts.googleapis.com/css2?family=Comfortaa:wght@400&display=swap';
  const brick="url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='28'%3E%3Crect width='48' height='28' fill='%23140909'/%3E%3Cg fill='%234a1d1b'%3E%3Crect x='1' y='1' width='46' height='12' rx='1.5'/%3E%3Crect y='15' width='23' height='12' rx='1.5'/%3E%3Crect x='25' y='15' width='23' height='12' rx='1.5'/%3E%3C/g%3E%3C/svg%3E\")";
  css.textContent=`
h1.brand{isolation:isolate;overflow:hidden;padding:18px 28px;border-radius:18px;background:${brick};font:400 clamp(19px,2.4vw,27px)/1.5 Comfortaa,ui-rounded,system-ui,sans-serif;letter-spacing:.3px}
h1.brand::after{display:none}
h1.brand::before{content:'';position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse at 12% 50%,#27d8ff59,transparent 50%),radial-gradient(ellipse at 70% 50%,#ff2d7a73,transparent 65%),linear-gradient(#0003,#0008);animation:glow 4s ease-in-out infinite}
h1.brand .w{overflow:visible}
h1.brand .w>span{--c:#ff2d7a;color:#ffe6f0;text-shadow:0 0 3px #fff,0 0 9px var(--c),0 0 20px var(--c),0 0 36px var(--c)}
h1.brand .w:first-child>span{--c:#27d8ff;color:#e4fbff}
@keyframes rise{from{transform:translateY(12px);opacity:0;filter:blur(8px)}to{transform:none;opacity:1;filter:none}}
@keyframes glow{50%{opacity:.7}}
@media (prefers-reduced-motion:reduce){h1.brand::before{animation:none}}
@media print{h1.brand{background:none;padding:0}h1.brand::before{display:none}h1.brand .w>span{color:#000!important;text-shadow:none}}`;
  document.head.append(font,css);
})();

// ---- Movimiento continuo del título ----
(()=>{
  const h=document.querySelector('h1.brand'); if(!h) return;
  let n=0;
  h.querySelectorAll('.w>span').forEach(w=>{
    w.innerHTML=[...w.textContent].map(c=>`<i style="animation-delay:${(n++*.09).toFixed(2)}s">${esc(c)}</i>`).join('');
  });
  const css=document.createElement('style');
  css.textContent=`
h1.brand i{display:inline-block;font-style:normal;animation:wave 3.2s ease-in-out infinite}
h1.brand::after{display:block;content:'';position:absolute;top:0;bottom:0;left:0;width:35%;height:auto;border-radius:0;pointer-events:none;background:linear-gradient(105deg,transparent,#ffffff30,transparent);animation:sweep 4s ease-in-out infinite}
@keyframes wave{0%,40%,100%{transform:none;filter:none}20%{transform:translateY(-4px);filter:brightness(1.35)}}
@keyframes sweep{from{transform:translateX(-120%)}60%,to{transform:translateX(320%)}}
@media (prefers-reduced-motion:reduce){h1.brand i,h1.brand::after{animation:none}h1.brand::after{display:none}}
@media print{h1.brand::after{display:none}h1.brand i{animation:none}}`;
  document.head.append(css);
})();

// ---- Diseño profesional y adaptado al celular ----
(()=>{
  if(!document.querySelector('meta[name=viewport]')){
    const m=document.createElement('meta');m.name='viewport';m.content='width=device-width,initial-scale=1,viewport-fit=cover';document.head.append(m);
  }
  const css=document.createElement('style');
  css.textContent=`
body{-webkit-tap-highlight-color:transparent}
#main h2{font-weight:700}
.card{position:relative;transition:border-color .2s}
.card:hover{border-color:var(--accent)}
.cards .card:first-child{background:var(--accent);border-color:var(--accent);color:var(--on)}
.cards .card:first-child b{color:var(--on);font-size:30px}
.card b{letter-spacing:-.5px;overflow-wrap:anywhere}
form{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end}
form label{display:flex;flex-direction:column;gap:4px;margin:0;font-size:13px;flex:1 1 180px}
input,select,textarea{min-height:42px}
input:focus,select:focus,textarea:focus{border-color:var(--accent)}
td:has(.bar){width:45%}
.bar{max-width:100%}

@media screen and (max-width:700px){
  body{padding:12px 12px calc(92px + env(safe-area-inset-bottom,0px));font-size:15px}
  body h1.brand{width:100%;padding:14px 16px;font-size:18px;text-align:center;border-radius:16px;margin-bottom:14px}
  #main h2{font-size:24px}

  /* Menú inferior, como una app */
  #main nav{position:fixed;z-index:50;left:0;right:0;bottom:0;top:auto;flex-direction:row;gap:2px;margin:0;max-height:none;overflow-x:auto;border-radius:22px 22px 0 0;border-top:1px solid var(--line);padding:8px 6px calc(8px + env(safe-area-inset-bottom,0px));box-shadow:0 -8px 24px #0005;scrollbar-width:none}
  #main nav::-webkit-scrollbar{display:none}
  #main nav button{flex:0 0 76px;flex-direction:column;justify-content:flex-start;gap:4px;margin:0;padding:4px 2px;border-radius:14px;font-size:11px;line-height:1.2;text-align:center;white-space:normal}
  #main nav button.on svg{background:var(--accent);color:var(--on)}

  .cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .card{padding:14px;border-radius:18px;font-size:13px}
  .card b{font-size:18px}
  .cards .card:first-child{grid-column:1/-1}

  /* Formularios en una columna; 16px evita el zoom en iPhone */
  form{flex-direction:column;align-items:stretch;padding:14px}
  form label{flex:none}
  input,select,textarea{font-size:16px;width:100%;min-height:46px}
  button{min-height:44px}
  form button{width:100%;margin:0}

  /* Tablas convertidas en tarjetas */
  .wrap{background:none;border:0;padding:0;overflow:visible}
  table.stack,table.stack tbody,table.stack tr,table.stack td{display:block;width:100%}
  table.stack tr:not(:has(td)){display:none}
  table.stack tr{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:6px 14px;margin-bottom:10px}
  table.stack td{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 12px;padding:9px 0;text-align:right;overflow-wrap:anywhere}
  table.stack td::before{content:attr(data-label);color:var(--muted);font-size:13px;text-align:left;text-transform:capitalize}
  table.stack td:last-child{border-bottom:0}
  table.stack tr:hover td{background:none}
  table.stack td:has(.bar){display:block}
  table.stack td:has(.bar)::before{display:none}
  table.stack .meter{width:100%}
}
@media (prefers-reduced-motion:reduce){.card{transition:none}}`;
  document.head.append(css);

  const main=document.querySelector('#main'); if(!main) return;
  const mejorar=()=>{
    main.querySelectorAll('table').forEach(t=>{
      const heads=[...t.querySelectorAll('th')].map(th=>th.textContent.trim());
      if(!heads.length) return;
      t.classList.add('stack');
      t.querySelectorAll('tr').forEach(r=>[...r.querySelectorAll(':scope>td')].forEach((td,i)=>td.dataset.label=heads[i]||''));
    });
    main.querySelectorAll('#mf label').forEach(l=>{
      const n=l.firstChild;
      if(n?.nodeType===3&&n.nodeValue) n.nodeValue=n.nodeValue[0].toUpperCase()+n.nodeValue.slice(1);
    });
  };
  new MutationObserver(mejorar).observe(main,{childList:true,subtree:true});
  mejorar();
  // Mantiene visible la sección activa en el menú del celular
  main.addEventListener('click',e=>{
    e.target.closest('[data-tab]')?.scrollIntoView({inline:'center',block:'nearest'});
  });
})();
