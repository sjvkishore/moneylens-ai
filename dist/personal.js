import {roles,objectives} from './household.js'
export function preferences(){return {name:profile.name||'',role:roles.includes(profile.role)?profile.role:roles[0],people:profile.people||'',focus:profile.focus||[]}}
export function savedGoals(){return (profile.goals||[]).map(g=>({...g}))}
export function switchRole(role){profile.role=role;store()}
const kinds=['Build savings','Monthly spending limit','Preserve balance','Reduce debt']
import {parseLines,pdfLines} from './statements.js'
import {clientId,initGoogle,connect,findMail,configure,clearGoogle} from './google.js'
import {changePlan} from './journey.js'
const $=id=>document.getElementById(id)
const safe=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2})
const key='ml-profile-1'
let profile={name:'',gender:'Prefer not to say',people:'',age:'',avatar:'Woman',goals:[]},remember=false
try{const saved=JSON.parse(localStorage.getItem(key));if(saved){profile=saved;remember=true}}catch{}
let selected='all',getMail,firstPage,serial=0,imports=[],active=false
function store(){
 try{if(remember)localStorage.setItem(key,JSON.stringify(profile));else localStorage.removeItem(key)}
 catch{alert('Browser storage unavailable. Changes apply to this tab only.')}
}
const options=(values,chosen)=>values.map(v=>`<option ${v===chosen?'selected':''}>${safe(v)}</option>`).join('')
export function setup(render,activate){
 initGoogle()
 const modal=$('workspace'),content=$('inner')
 const open=tab=>{
   if(!modal.open)modal.showModal()
   getMail=null;firstPage=null
   modal.querySelectorAll('[data-pane]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pane===tab))
   if(tab==='profile'){
    content.innerHTML=`<h2>Your profile</h2><p>Personalise this browser. Use a nickname and leave optional fields blank.</p>
    <form id="profileForm" class="entry">
    <label class="wide">Financial profile<select id="role">${options(roles,preferences().role)}</select></label>
    <fieldset class="wide focus"><legend>What do you want to track?</legend>${objectives.map((v,i)=>`<label><input type="checkbox" value="${i}" ${preferences().focus.includes(v)?'checked':''}>${v}</label>`).join('')}</fieldset>
    <label>Name (optional)<input id="nick" maxlength="36" value="${safe(profile.name)}" placeholder="Your name"></label>
    <label>Age (optional)<input id="age" type="number" min="1" max="120" value="${safe(profile.age)}"></label>
    <label>Gender (optional)<select id="gender">${options(['Prefer not to say','Female','Male','Other'],profile.gender)}</select></label>
    <label>Journey character<select id="character">${options(['Woman','Man','Family'],profile.avatar)}</select></label>
    <label class="wide">Household names (optional)<input id="people" maxlength="100" value="${safe(profile.people)}" placeholder="Separate nicknames with commas"></label>
    <small class="wide">One shared view on this device. Adding names doesn’t invite anyone or connect their accounts.</small>
    <label class="wide"><span><input type="checkbox" id="remember" ${remember?'checked':''}> Remember profile and goal amounts on this device</span></label>
    <small class="wide">Stored unencrypted in this browser if checked. Leave off on shared devices. Statement data is never saved here.</small>
    <button class="primary">Save profile</button><button id="forget" type="button">Clear profile & goals</button></form>`
    $('gender').onchange=()=>{if(!$('people').value.trim()&&['Female','Male'].includes($('gender').value))$('character').value=$('gender').value==='Male'?'Man':'Woman'}
    $('people').oninput=()=>{if($('people').value.trim())$('character').value='Family'}
    $('profileForm').onsubmit=e=>{e.preventDefault();profile={...profile,role:$('role').value,focus:Array.from(content.querySelectorAll('.focus input:checked'),c=>objectives[+c.value]),name:$('nick').value.trim(),age:$('age').value,gender:$('gender').value,avatar:$('character').value,people:$('people').value.trim()};remember=$('remember').checked;store();changePlan('avatar',profile.avatar);render();open('goals')}
    $('forget').onclick=()=>{if(confirm('Remove this profile and all saved goals?')){remember=false;profile={name:'',goals:[],people:'',avatar:'Family'};selected='all';store();changePlan('avatar','Family');render();open(tab)}}
   }else if(tab==='goals'){
    content.innerHTML=`<h2>Your goals</h2>${preferences().role==='Family'?'<p>For shared goals, close this panel and use Add a member goal on the family overview. Personal goals remain separate.</p>':''}<p>Use a monthly limit for the shared household budget or track a personal balance manually.</p>
    ${profile.goals.map((g,i)=>`<div class="goalEdit"><b>${safe(g.name)}</b><button data-update="${i}">Edit</button><button data-remove="${i}">Remove</button></div>`).join('')}
    <form class="entry" id="newGoal">
    <label class="wide">Goal type<select id="goalType">${options(kinds,kinds[0])}</select></label>
    <label>Goal name<input required maxlength="40" id="goalName" placeholder="Home deposit"></label>
    <label>Goal priority<select id="goalPriority"><option>Normal</option><option>High</option><option>Low</option></select></label>
    <label><span id="dueText">Target month</span><input type="month" id="due" required></label>
    <label><span id="targetText">Target (₹)</span><input required type="number" id="target" min="1" max="99999999999"></label>
    <label><span id="balanceText">Saved (₹)</span><input required type="number" id="done" min="0" max="99999999999" value="0"></label>
    <label><span id="rateText">Monthly addition (₹)</span><input required type="number" id="rate" min="0" max="99999999999" value="0"></label>
    <button class="primary" id="goalAction">Add goal</button></form>
    <button id="toData">Continue to import →</button>`
    function adjustGoal(){
     const n=$('goalType').selectedIndex
     $('goalName').placeholder=['Home deposit','Household expenses','Retirement corpus','Home loan'][n]
     $('targetText').textContent=['Target (₹)','Monthly limit (₹)','Minimum balance (₹)','Starting debt (₹)'][n]
     $('balanceText').textContent=['Saved (₹)','','Current balance (₹)','Outstanding debt (₹)'][n]
     $('rateText').textContent=['Monthly addition (₹)','','Monthly draw (₹)','Monthly principal (₹)'][n]
     $('dueText').textContent=n===2?'Review month':'Target month'
     for(const id of ['done','rate','due']){$(id).disabled=n===1;$(id).parentElement.style.display=n===1?'none':''}
    }
    $('goalType').onchange=adjustGoal
    let editing=-1
    content.querySelectorAll('[data-update]').forEach(b=>b.onclick=()=>{editing=+b.dataset.update;const g=profile.goals[editing];$('goalType').value=g.kind||kinds[0];adjustGoal();$('goalName').value=g.name;$('goalPriority').value=g.priority||'Normal';for(const k of ['due','target','done','rate'])$(k).value=g[k];$('goalAction').textContent='Save changes'})
    content.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{if(confirm('Remove this goal?')){profile.goals.splice(+b.dataset.remove,1);selected='all';store();render();open(tab)}})
    $('newGoal').onsubmit=e=>{e.preventDefault();const g={kind:$('goalType').value,name:$('goalName').value.trim(),due:$('due').value,target:+$('target').value,done:+$('done').value,rate:+$('rate').value,priority:$('goalPriority').value};profile.goals[editing<0?profile.goals.length:editing]=g;selected='all';store();render();open(tab)}
    if(preferences().focus.length){
     const presets=document.createElement('div')
     presets.className='personalbar'
     for(const focus of preferences().focus){
      const b=document.createElement('button');b.textContent=focus
      b.onclick=()=>{editing=-1;$('newGoal').reset();$('goalAction').textContent='Add goal';$('goalType').selectedIndex=({'Household budget':1,'Retirement corpus':2,'Debt reduction':3})[focus]||0;adjustGoal();$('goalName').value=focus==='Custom goal'?'':focus}
      presets.append(b)
     }
     $('newGoal').before(presets)
    }
    $('toData').onclick=()=>open('import')
   }else if(tab==='google'){
    content.innerHTML=`<h2>Google & Gmail</h2>${clientId?`<small>Test client loaded · ${safe(clientId.slice(0,6))}…</small> <button id="disconnect">Clear test setup</button><p>Use Google to fill your profile name. This does not create a cloud account.</p><button id="signin">Use Google profile</button>
     <p>Gmail requires separate read-only access to your mailbox. Search matching messages, then choose one PDF at a time. Closing this window clears search results. Manage existing permissions in your Google Account. Test with synthetic PDFs only.</p>
     <div class="entry"><label>History<select id="months">${[3,6,12,24,36,72].map(m=>'<option value="'+m+'">'+m+' months</option>').join('')}</select></label><label>Gmail search<input id="query" value="subject:statement"></label></div>
     <button id="mail">Authorise & find PDFs</button><div id="googleResult" role="status"></div>`:`<p>Set up a test connection using your own Google Cloud project. This is separate from an AI API key. You can also import downloaded statements directly.</p><button id="manual">Import a statement</button>
     <div class="gsetup"><h3>Connect a test account</h3>
     <ol>
     <li><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Create a project</a> named MoneyLens AI. Keep it selected in the following screens.</li>
     <li>Enable the <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener noreferrer">Gmail API</a>.</li>
     <li>Open <a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noopener noreferrer">Google Auth Platform</a>. Use MoneyLens AI for the name, your email for support and contact, and External for audience. Keep the app in Testing.</li>
     <li>Under <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Audience</a>, add your own test email. In <a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noopener noreferrer">Data Access</a>, select Gmail read-only (gmail.readonly), openid, email and profile.</li>
     <li>In <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Clients</a>, create a Web application. Add this exact authorised JavaScript origin and save.</li></ol>
     <code>${safe(location.origin)}</code><button id="copyOrigin">Copy origin</button>
     <label>Public OAuth client ID<input id="testId" type="text" maxlength="190" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
     <small>Use only your own client ID. Never enter passwords, client secrets or API keys. Loading Google’s sign-in library does not authorise inbox access. This setup lasts until refresh.</small>
     <button class="primary" id="configure">Load Google sign-in</button><p id="setupStatus" role="status"></p></div>`}`
    if(!clientId){
     $('manual').onclick=()=>open('import')
     $('copyOrigin').onclick=async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText(location.origin);b.textContent='Copied'}catch{b.textContent='Select the address above to copy'}}
     $('configure').onclick=async e=>{
      const b=e.currentTarget,status=$('setupStatus'),input=$('testId')
      b.disabled=true;status.textContent='Checking setup…'
      try{await configure(input.value.trim());if(b.isConnected)open('google')}
      catch(err){status.textContent=err.message;input.value='';b.disabled=false}
     }
     return
    }
    $('disconnect').onclick=()=>{clearGoogle();open('google')}
    const error=e=>{if($('googleResult'))$('googleResult').textContent=e.message}
    $('signin').onclick=async()=>{try{const g=await connect(),info=await g('');if(!$('signin'))return;open('profile');$('nick').value=info.name||''}catch(e){error(e)}}
    async function list(page){
     const box=$('googleResult');box.textContent='Looking for PDF attachments…'
     try{
      const {items,next}=await findMail(getMail,firstPage.months,firstPage.query,page)
      box.textContent=items.length?'Choose a PDF to preview.':'No supported PDF found on this page.'
      for(const item of items){const b=document.createElement('button');b.textContent=item.date+' · '+item.name;b.onclick=async()=>{try{const bytes=await item.load();if(!box.isConnected)return;open('import');await read(bytes,true,'Gmail PDF')}catch(e){error(e)}};box.append(b)}
      if(next){const b=document.createElement('button');b.textContent='Next results';b.onclick=()=>list(next);box.append(b)}
     }catch(e){error(e)}
    }
    $('mail').onclick=async()=>{try{const get=await connect(true);if(!$('mail'))return;getMail=get;firstPage={months:$('months').value,query:$('query').value};await list()}catch(e){error(e)}}
   }else{
    content.innerHTML=`<h2>Import statements</h2><p>Files are read in this tab. Refreshing or clearing the session removes imported transactions and corrections.</p>
    <div class="entry"><label>Account nickname<input id="bankName" placeholder="Salary account" maxlength="42"></label><label>Account type<select id="bankKind"><option>Savings</option><option>Credit card</option></select></label></div>
    <label class="drop">Choose a CSV or text PDF<input id="file" type="file" accept=".csv,.pdf"></label>
    <div class="actions"><button id="example">Try sample statement</button><a href="./sample.csv" download>CSV template</a></div>
    <details><summary>Supported formats</summary><p>INR only. CSV with Date, Description, Debit and Credit, or a signed Amount (negative for payments, positive for receipts). Optional Direction, Category, Reference, Account, Account Type and Time. CSV account fields override the labels above.</p>
    <p>PDF example — 12/12/2026 Metro 180.00 DR. One transaction per line with DR/CR or signed amounts. Scans and complex tables may require a CSV export. Check all totals against the original.</p></details>
    <div id="preview" role="status"></div>`
    $('example').onclick=async()=>{try{await read(await (await fetch('./sample.csv')).text(),false,'Sample CSV')}catch{if($('preview'))$('preview').textContent='Sample unavailable.'}}
    $('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>10485760){$('preview').textContent='Please select a file below 10 MB.';return}const pdf=/\.pdf$/i.test(f.name);try{await read(pdf?new Uint8Array(await f.arrayBuffer()):await f.text(),pdf,pdf?'PDF':'CSV')}catch{if($('preview'))$('preview').textContent='File could not be opened.'}}
   }
 }
 async function read(data,pdf,source){
  const box=$('preview');if(!box)return
  const id=++serial;box.onchange=null;box.textContent='Reading statement…'
  try{
   const result=parseLines(pdf?await pdfLines(data,askPassword):data.split(/\r?\n/),pdf)
   if(id!==serial||!box.isConnected)return
   const {rows,miss}=result
   if(!rows.length)throw Error('No supported transactions found. Try a CSV export or the sample template.')
   if(rows.length>2500)throw Error('Please split the file into batches of up to 2,500 rows.')
   box.innerHTML=`<h3>${source} · ${rows.length} recognised</h3><p>Check amounts, direction and suggested categories. Uncheck incorrect entries. A preview may omit rows. Missing categories are suggested by a local merchant classifier; uncertain matches remain uncategorised.</p>
   ${miss.length?`<details><summary>${miss.length} unmatched lines · inspect</summary>${miss.map(v=>'<p>'+safe(v)+'</p>').join('')}</details>`:''}
   <div class="checkRows">${rows.map((t,i)=>`<label><input type="checkbox" checked value="${i}"><span>${safe(t.merchant)}<small>${t.date} · ${safe(t.account||'Default account')}</small><small>${safe(t.category)}${t.categoryHint?' · Local ML suggestion: '+safe(t.categoryHint.example)+' ('+t.categoryHint.similarity+'% text similarity)':''}</small></span><b>${t.direction==='credit'?'+':'−'}${money(t.amount)}</b></label>`).join('')}</div>
   <p id="sums"></p><button class="primary" id="accept">Use selected transactions</button>`
   const chosen=()=>Array.from(box.querySelectorAll('input:checked'),c=>rows[+c.value])
   box.onchange=()=>{const a=chosen();$('sums').textContent=a.length+' selected · '+['debit','credit'].map(d=>d+' '+money(a.reduce((n,r)=>n+(r.direction===d?r.amount:0),0))).join(' · ');$('accept').disabled=!a.length}
   box.onchange()
   $('accept').onclick=()=>{
    const list=chosen()
    if(imports.length+list.length>5000)return alert('Limit this session to 5,000 rows.')
    if(imports.length&&imports.some(t=>(t.source==='Sample CSV')!==(source==='Sample CSV')))return alert('Clear the current session before switching between sample and personal statements.')
    for(const t of list){
     const name=t.account||$('bankName').value.trim()||'Main account',type=/credit.card|card/i.test(t.type||$('bankKind').value)?'credit_card':'savings'
     imports.push({...t,source,account:name,type,accountId:type+'-'+name,id:'p'+String(imports.length).padStart(6,'0')})
    }
    const accounts=[...new Map(imports.map(t=>[t.accountId,{id:t.accountId,name:t.account,type:t.type,bank:t.account,last4:'—'}])).values()]
    active=true;activate(imports,accounts);modal.close();scrollTo(0,0)
   }
  }catch(e){if(id===serial)box.textContent=pdf?'Unable to read this PDF. Check the password or use CSV. '+(e.message||''):e.message}
 }
 $('workspace').onclose=()=>{serial++;content.replaceChildren();getMail=firstPage=null}
 $('closeWork').onclick=()=>modal.close()
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pane]');if(b)open(b.dataset.pane)
  if(e.target.id==='clearData'&&active&&confirm('Remove all imported transactions and return to the demo?')){imports=[];active=false;activate(null);scrollTo(0,0)}
 })
 document.addEventListener('change',e=>{if(e.target.id==='goalList'){selected=e.target.value;render()}})
 if(profile.avatar&&profile.role||profile.name)changePlan('avatar',profile.avatar)
}
function askPassword(reason){
 const dlg=$('passwordBox');$('pwHint').textContent=reason===2?'Incorrect password. Try again.':'This document needs a password.'
 dlg.returnValue='';dlg.showModal()
 return new Promise(resolve=>{dlg.onclose=()=>{const v=$('pw').value;$('pw').value='';resolve(dlg.returnValue==='ok'?v:'')}})
}
export function personal(demo,spent,month,space="Overview"){
 const goals=preferences().role==='Family'?[]:profile.goals
 return (space==="Profile"?`<div class="profileActions"><button data-pane="profile">${safe(profile.name||'My profile')}</button><button data-pane="goals">Manage goals</button><button data-pane="google">Google & Gmail</button><button class="primary" data-pane="import">${demo?'Import statement':'+ Add statement'}</button>${demo?'':'<button id="clearData">Clear session</button>'}</div>`:space==="Goals"?"":`<div class="personalbar compact"><select id="roleQuick" aria-label="Financial profile">${options(roles,preferences().role)}</select><button data-pane="import">Import statement</button></div>`)+
 (space!=="Goals"?"":!goals.length?'<article class="mine"><h2>Your goals</h2><p>Add a goal to see your progress.</p><button data-pane="goals">Add goal</button></article>':`<article class="mine"><div class="bar"><h2>${safe(profile.name||'My')} · Latest goals</h2><select id="goalList" aria-label="Choose your goal"><option value="all">All goals</option>${goals.map((g,i)=>`<option value="${i}" ${selected===String(i)?'selected':''}>${safe(g.name)}</option>`).join('')}</select></div>
 <small>Monthly limits use shared spending for ${month}. Other balances are manual.${profile.people?' · Household '+safe(profile.people):''}</small>
 ${goals.map((g,i)=>{
 if(selected!=='all'&&selected!==String(i))return ''
 const n=kinds.indexOf(g.kind)
 if(n===1){
  const left=g.target-spent
  return `<div class="goalEdit"><b>🏠 ${safe(g.name)}</b><span>${money(spent)} / ${money(g.target)}</span></div><progress max="${g.target}" value="${Math.max(0,spent)}"></progress><small>${demo?'Demo':'Imported'} household · ${money(Math.abs(left))} ${left<0?'over limit':'left'} · ${month}</small>`
 }
 if(n===2){
  const margin=g.done-g.target
  return `<div class="goalEdit"><b>🛡️ ${safe(g.name)}</b><span>${money(g.done)} remaining</span></div><progress max="${g.target}" value="${g.done}"></progress><small>${money(Math.abs(margin))} ${margin<0?'below':'above'} minimum · Review ${safe(g.due)} · ${money(g.rate)} monthly draw</small>`
 }
 const rem=n===3?g.done:Math.max(0,g.target-g.done),pct=Math.min(100,Math.max(0,Math.floor(100*(n===3?g.target-g.done:g.done)/g.target))),date=new Date()
 date.setDate(1);if(g.rate)date.setMonth(date.getMonth()+Math.ceil(rem/g.rate))
 const eta=!rem?'Achieved':!g.rate?'No monthly change':isFinite(+date)?date.toLocaleDateString('en-IN',{month:'short',year:'numeric'}):'Beyond forecast range'
 return `<div class="goalEdit"><b>${profile.avatar==='Family'?'👨‍👩‍👧':profile.avatar==='Woman'?'👩':'👨'} ${safe(g.name)}</b><span>${pct}% · ${money(rem)} left</span></div><progress max="100" value="${pct}"></progress><small>Target ${safe(g.due)} · Forecast ${eta} at ${money(g.rate)}/month</small>`
 }).join('')}</article>`)
}
