import {roles,objectives} from './household.js'
import {parseLines,pdfLines,statementCheckStatus,computeImportHealth} from './statements.js'
import {clientId,initGoogle,connect,findMail,configure,clearGoogle,gmailStatus,disconnectGmail} from './google.js'
import {changePlan} from './journey.js'
import {loadAccountJson,saveAccountJson,removeAccountJson,loadGuestProfile,saveGuestProfile,escHtml as safe} from './auth.js'
import {markAlreadyImported,lookupMerchantRule,importAccount} from './insights.js'
import {createLedgerState,commitStatementImport,deleteStatement,getActiveAccounts} from './ledger-store.js'

const PDF_PASSWORD_HINTS=[
 ['','Select bank to see common password format'],
 ['HDFC Bank','Savings: usually Customer ID. Credit Card: first 4 letters of name (CAPS or lowercase) + DDMM of DOB, or first 4 letters + last 4 digits of card.'],
 ['ICICI Bank','Savings: first 4 letters of name (lowercase) + DDMM of DOB. Credit Card: first 4 letters of name (lowercase) + DDMM of DOB.'],
 ['SBI','Savings/YONO: last 5 digits of mobile + DDMMYY of DOB, or Account Number (check email). SBI Card: DOB (DDMMYYYY) + last 4 digits of card.'],
 ['Axis Bank','Savings: first 4 letters of name (CAPS) + DDMM of DOB, or Customer ID. Credit Card: first 4 letters of name (CAPS) + DDMM of DOB.'],
 ['Kotak Mahindra Bank','Savings/811: CRN (Customer Relationship Number) or DDMMYY. Credit Card: first 4 letters + DDMM of DOB (check email).'],
 ['HSBC','Credit Card / Savings: often DDMMYY + last 4 digits of card/account, or DOB (DDMMYYYY) — verify in your HSBC eStatement email.'],
 ['IndusInd Bank','Savings: first 4 letters of name + DDMM of DOB. Credit Card: first 4 letters + DDMM of DOB (check email).'],
 ['IDFC FIRST Bank','Savings: Customer ID or DDMMYYYY. Credit Card: DDMM + last 4 digits of card (check email).'],
 ['Yes Bank','Savings: Customer ID or DDMMYYYY. Credit Card: first 4 letters of name (CAPS) + DDMM of DOB.'],
 ['Standard Chartered','Often first 4 letters of name + DOB/DDMM, or check your statement email.'],
 ['RBL Bank','Credit Card: DOB (DDMMYYYY) or first 4 letters + DDMM (check email).'],
 ['Federal Bank','Savings: first 4 letters of name (CAPS) + DDMM or Customer ID (check email).'],
 ['Canara Bank','Savings: Customer ID or Account Number (check email).'],
 ['OneCard','First 4 letters of name (CAPS) + DDMM of DOB (check OneCard app/email).'],
 ['American Express','Often DOB or card-specific pattern shown in your Amex eStatement email.'],
 ['Other / Generic','Often DOB (DDMMYYYY), first 4 letters of name + DDMM, PAN (CAPS), or Customer ID. Check your statement email if unsure.']
]
function detectBankHint(fileName=''){
 const s=String(fileName||'').toLowerCase()
 if(s.includes('hdfc'))return 'HDFC Bank'
 if(s.includes('icici'))return 'ICICI Bank'
 if(s.includes('sbi'))return 'SBI'
 if(s.includes('axis'))return 'Axis Bank'
 if(s.includes('kotak'))return 'Kotak Mahindra Bank'
 if(s.includes('hsbc'))return 'HSBC'
 if(s.includes('indusind'))return 'IndusInd Bank'
 if(s.includes('idfc'))return 'IDFC FIRST Bank'
 if(s.includes('yesbank')||s.includes('yes_bank')||s.includes('yes bank'))return 'Yes Bank'
 if(s.includes('stanchart')||s.includes('chartered'))return 'Standard Chartered'
 if(s.includes('rbl'))return 'RBL Bank'
 if(s.includes('federal'))return 'Federal Bank'
 if(s.includes('canara'))return 'Canara Bank'
 if(s.includes('onecard'))return 'OneCard'
 if(s.includes('amex')||s.includes('american'))return 'American Express'
 return ''
}
function pwHintText(bank){
 const row=PDF_PASSWORD_HINTS.find(([k])=>k===bank)
 return row&&bank?`${row[1]} (Formats vary by account/card type — check your bank email if this does not match.)`:'Select your bank above to see common statement password patterns. Passwords stay in memory only.'
}
function pwReferenceHtml(){
 return `<details><summary>Common PDF password formats (Indian banks)</summary><div class="pwRefList">${PDF_PASSWORD_HINTS.filter(([k])=>k&&k!=='Other / Generic').map(([k,v])=>`<div><b>${safe(k)}:</b> ${safe(v)}</div>`).join('')}</div><small>Formats are common examples only and can vary by card/account variant or bank updates. Check your statement email if unsure.</small></details>`
}
const kinds=['Build savings','Monthly spending limit','Preserve balance','Reduce debt']
const $=id=>document.getElementById(id)
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2})
const defaultProfile=()=>({name:'',gender:'Prefer not to say',people:'',age:'',avatar:'Woman',role:roles[0],focus:[],goals:[],onboardingDone:false})

let authMode='gate',currentUser=null
let profile=defaultProfile(),remember=false
let selected='all',getMail=null,firstPage=null,serial=0,ledgerState=createLedgerState(),imports=ledgerState.transactions,active=false,lastImportNotice=''
let notifyActivate=null
export function getLedgerState(){return ledgerState}
export function consumeImportNotice(){const msg=lastImportNotice;lastImportNotice='';return msg}
export function removeStatementById(statementId){
 const res=deleteStatement(ledgerState,statementId)
 if(!res.removed)return res
 imports=ledgerState.transactions
 active=imports.length>0
 if(notifyActivate){
  notifyActivate(active?imports:null,active?res.accounts:null,{removedIds:res.removedIds,latestBatchId:ledgerState.latestBatchId,action:'delete'})
 }
 return res
}
// In-memory only password cache for multi-PDF batch imports (never persisted).
let cachedPdfPassword='',cachePdfAllowed=false,activePdfName='',batchPasswordScope=false
function clearPdfPassword(){cachedPdfPassword='';cachePdfAllowed=false;activePdfName='';batchPasswordScope=false}

export function preferences(){
 return {name:profile.name||'',role:roles.includes(profile.role)?profile.role:roles[0],people:profile.people||'',focus:Array.isArray(profile.focus)?profile.focus:[]}
}
export function savedGoals(){return Array.isArray(profile.goals)?profile.goals.map(g=>({...g})):[]}
export function switchRole(role){profile.role=role;store()}
export function hasCompletedOnboarding(){return !!profile.onboardingDone}

function store(){
 try{
  if(authMode==='authenticated'&&currentUser?.sub){
   if(remember)saveAccountJson(currentUser.sub,'profile',profile)
   else removeAccountJson(currentUser.sub,'profile')
  }else if(authMode==='guest'){
   saveGuestProfile(remember?profile:null)
  }
 }catch{alert('Browser storage unavailable. Changes apply to this tab only.')}
}

export function resetPersonalState(){
 disconnectGmail()
 clearPdfPassword()
 authMode='gate';currentUser=null
 serial++;getMail=null;firstPage=null;ledgerState=createLedgerState();imports=ledgerState.transactions;active=false;selected='all';lastImportNotice=''
 profile=defaultProfile();remember=false
 const ws=$('workspace');if(ws?.open)ws.close()
 const ob=$('onboarding');if(ob?.open)ob.close()
 const pw=$('passwordBox');if(pw?.open){pw.returnValue='';$('pw').value='';pw.close()}
}

export function setAuthContext(mode,user=null){
 resetPersonalState()
 authMode=mode
 currentUser=mode==='authenticated'&&user?.sub?user:null
 if(authMode==='authenticated'&&currentUser){
  const saved=loadAccountJson(currentUser.sub,'profile')
  if(saved&&typeof saved==='object'){
   profile={...defaultProfile(),...saved,goals:Array.isArray(saved.goals)?saved.goals:[],focus:Array.isArray(saved.focus)?saved.focus:[]}
   remember=true
   changePlan('avatar',profile.avatar||'Woman')
   return {returning:true,onboardingDone:!!profile.onboardingDone}
  }
  profile={...defaultProfile(),name:(currentUser.name||'').slice(0,36)}
  remember=false
  changePlan('avatar',profile.avatar||'Woman')
  return {returning:false,onboardingDone:false}
 }
 if(authMode==='guest'){
  const saved=loadGuestProfile()
  if(saved&&typeof saved==='object'){
   profile={...defaultProfile(),...saved,goals:Array.isArray(saved.goals)?saved.goals:[],focus:Array.isArray(saved.focus)?saved.focus:[]}
   remember=true
  }
  changePlan('avatar',profile.avatar||'Woman')
  return {returning:!!saved,onboardingDone:true}
 }
 return {returning:false,onboardingDone:false}
}

const ROLE_DEFAULTS={
 Salaried:['Household budget','Credit cards','Savings & investments'],
 Retired:['Retirement corpus','Healthcare','Family support'],
 Homemaker:['Household budget','Family support','Education'],
 Family:['Household budget','Family support','Education','Savings & investments'],
 'Self-employed':['Household budget','Credit cards','Savings & investments','Debt reduction'],
 Student:['Education','Household budget','Savings & investments']
}
function focusFieldset(chosen,roleName){
 return `<fieldset class="wide focus"><legend>What goals or areas do you want to track?</legend><div class="focusTools"><small>Recommended defaults for ${safe(roleName)} — these appear on your Goals screen as quick trackers.</small><div class="focusBtns"><button type="button" data-focus-preset="recommended">Use defaults</button><button type="button" data-focus-preset="clear">Clear</button></div></div>${objectives.map((v,i)=>`<label><input type="checkbox" value="${i}" ${chosen.includes(v)?'checked':''}><span>${v}</span></label>`).join('')}</fieldset>`
}
function bindFocusPresets(root,getRole){
 const apply=list=>root.querySelectorAll('.focus input[type=checkbox]').forEach(c=>{c.checked=list.includes(objectives[+c.value])})
 root.querySelectorAll('[data-focus-preset]').forEach(b=>b.onclick=()=>{
  apply(b.dataset.focusPreset==='recommended'?(ROLE_DEFAULTS[getRole()]||ROLE_DEFAULTS.Salaried):[])
 })
}
const options=(values,chosen)=>values.map(v=>`<option ${v===chosen?'selected':''}>${safe(v)}</option>`).join('')

export function openOnboarding(user,onComplete){
 const dlg=$('onboarding')
 if(!dlg||!user)return
 const p={...defaultProfile(),...profile,name:profile.name||user.name||''}
 const initRole=preferences().role
 const initFocus=preferences().focus.length?preferences().focus:(ROLE_DEFAULTS[initRole]||ROLE_DEFAULTS.Salaried)
 dlg.innerHTML=`<div class="bar"><strong>Welcome to MoneyLens AI</strong><button type="button" id="obSkipTop" aria-label="Skip onboarding">Skip</button></div>
 <div class="obIdentity"><span class="obBadge" aria-hidden="true">${safe((user.name||user.email||'G').slice(0,1).toUpperCase())}</span><div><b>${safe(user.name||user.email)}</b><small>${safe(user.email)} · Verified with Google</small></div></div>
 <p>Optional setup — tailor your MoneyLens dashboard. Leave any field blank or skip and change it later under Profile.</p>
 <form id="obForm" class="entry onboardingForm">
  <label>Display name (optional)<input id="obName" maxlength="36" value="${safe(p.name)}" placeholder="Your name"></label>
  <label>Age (optional)<input id="obAge" type="number" min="1" max="120" value="${safe(p.age)}" placeholder="e.g. 28"></label>
  <label>Gender (optional)<select id="obGender">${options(['Prefer not to say','Female','Male','Other'],p.gender)}</select></label>
  <label>Journey character<select id="obAvatar">${options(['Woman','Man','Family'],p.avatar)}</select></label>
  <label class="wide">Financial profile<select id="obRole">${options(roles,initRole)}</select></label>
  ${focusFieldset(initFocus,initRole)}
  <label class="wide">Starter goal name (optional)<input id="obGoalName" maxlength="40" placeholder="e.g. Emergency fund"></label>
  <label>Target amount ₹ (optional)<input id="obGoalTarget" type="number" min="1" max="99999999999" placeholder="150000"></label>
  <label>Target month (optional)<input id="obGoalDue" type="month"></label>
  <label class="wide obRemember"><span><input type="checkbox" id="obRemember" ${remember?'checked':''}> Remember my profile &amp; goals on this device (scoped to this Google account)</span></label>
  <small class="wide">Stored unencrypted in this browser only if checked. Leave off on shared devices. Statements and tokens are never stored.</small>
  <div class="wide obActions"><button type="button" id="obSkip">Skip for now</button><button class="primary" type="submit">Save &amp; continue</button></div>
 </form>`
 if(!dlg.open)dlg.showModal()
 bindFocusPresets(dlg,()=>$('obRole').value)
 $('obRole').onchange=()=>{const hint=dlg.querySelector('.focusTools small');if(hint)hint.textContent='Recommended defaults for '+$('obRole').value+' — keep them or pick only what you want.'}
 $('obGender').onchange=()=>{if(['Female','Male'].includes($('obGender').value))$('obAvatar').value=$('obGender').value==='Male'?'Man':'Woman'}
 const skip=()=>{
  profile={...profile,onboardingDone:true}
  remember=false
  store()
  dlg.close()
  onComplete?.({skipped:true})
 }
 $('obSkip').onclick=skip
 $('obSkipTop').onclick=skip
 $('obForm').onsubmit=e=>{
  e.preventDefault()
  const focus=Array.from(dlg.querySelectorAll('.focus input:checked'),c=>objectives[+c.value])
  const goals=Array.isArray(profile.goals)?[...profile.goals]:[]
  const gName=$('obGoalName').value.trim(),gTarget=Number($('obGoalTarget').value)
  if(gName&&gTarget>0){
   const d=new Date();d.setMonth(d.getMonth()+12)
   const fallbackDue=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
   goals.push({kind:'Build savings',name:gName,due:$('obGoalDue').value||fallbackDue,target:gTarget,done:0,rate:0,priority:'Normal'})
  }
  profile={
   ...profile,
   name:$('obName').value.trim(),
   age:$('obAge').value,
   gender:$('obGender').value,
   avatar:$('obAvatar').value,
   role:$('obRole').value,
   focus,
   goals,
   onboardingDone:true
  }
  remember=$('obRemember').checked
  store()
  changePlan('avatar',profile.avatar)
  dlg.close()
  onComplete?.({skipped:false})
 }
}

export function setup(render,activate,hooks={}){
 initGoogle()
 notifyActivate=activate
 const modal=$('workspace'),content=$('inner')
 const open=(tab,presetFocus='')=>{
   if(authMode==='gate')return
   if(!modal.open)modal.showModal()
   serial++;clearPdfPassword();getMail=null;firstPage=null
   modal.querySelectorAll('[data-pane]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pane===tab))
   if(tab==='profile'){
    const isAuth=authMode==='authenticated'&&currentUser
    content.innerHTML=`<h2>Your profile</h2><p>${isAuth?'Signed in as <b>'+safe(currentUser.email)+'</b>. Changes apply only to this Google account.':'Guest demo mode. Use a nickname and leave optional fields blank.'}</p>
    <form id="profileForm" class="entry">
    <label class="wide">Financial profile<select id="role">${options(roles,preferences().role)}</select></label>
    ${focusFieldset(preferences().focus,preferences().role)}
    <label>Name (optional)<input id="nick" maxlength="36" value="${safe(profile.name)}" placeholder="Your name"></label>
    <label>Age (optional)<input id="age" type="number" min="1" max="120" value="${safe(profile.age)}"></label>
    <label>Gender (optional)<select id="gender">${options(['Prefer not to say','Female','Male','Other'],profile.gender)}</select></label>
    <label>Journey character<select id="character">${options(['Woman','Man','Family'],profile.avatar)}</select></label>
    <label class="wide">Household names (optional)<input id="people" maxlength="100" value="${safe(profile.people)}" placeholder="Separate nicknames with commas"></label>
    <small class="wide">One shared view on this device. Adding names doesn’t invite anyone or connect their accounts.</small>
    <label class="wide"><span><input type="checkbox" id="remember" ${remember?'checked':''}> Remember profile and goal amounts on this device${isAuth?' (isolated to this Google account)':''}</span></label>
    <small class="wide">Stored unencrypted in this browser if checked. Leave off on shared devices. Statement data and OAuth tokens are never saved here.</small>
    <small class="wide">Currently supports India (INR ₹). Multi-country &amp; currency selection coming soon.</small>
    <button class="primary">Save profile</button><button id="forget" type="button">Clear profile & goals</button></form>`
    bindFocusPresets(content,()=>$('role').value)
    $('role').onchange=()=>{const hint=content.querySelector('.focusTools small');if(hint)hint.textContent='Recommended defaults for '+$('role').value+' — keep them or pick only what you want.'}
    $('gender').onchange=()=>{if(!$('people').value.trim()&&['Female','Male'].includes($('gender').value))$('character').value=$('gender').value==='Male'?'Man':'Woman'}
    $('people').oninput=()=>{if($('people').value.trim())$('character').value='Family'}
    $('profileForm').onsubmit=e=>{e.preventDefault();profile={...profile,role:$('role').value,focus:Array.from(content.querySelectorAll('.focus input:checked'),c=>objectives[+c.value]),name:$('nick').value.trim(),age:$('age').value,gender:$('gender').value,avatar:$('character').value,people:$('people').value.trim(),onboardingDone:true};remember=$('remember').checked;store();changePlan('avatar',profile.avatar);render();open('goals')}
    $('forget').onclick=()=>{if(confirm('Remove this profile and all saved goals?')){remember=false;profile={...defaultProfile(),avatar:'Family'};selected='all';store();changePlan('avatar','Family');render();open(tab)}}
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
    if(presetFocus){
     editing=-1;$('newGoal').reset();$('goalAction').textContent='Add goal'
     $('goalType').selectedIndex=({'Household budget':1,'Retirement corpus':2,'Debt reduction':3})[presetFocus]||0
     adjustGoal();$('goalName').value=presetFocus==='Custom goal'?'':presetFocus
     $('goalName').focus({preventScroll:true})
    }
    $('toData').onclick=()=>open('import')
   }else if(tab==='google'){
    if(authMode!=='authenticated'||!currentUser){
     content.innerHTML='<h2>Google &amp; Gmail</h2><p>Sign in to connect Gmail. Guest mode uses synthetic data only.</p><button class="primary" id="guestLogin">Sign in with Google</button>'
     $('guestLogin').onclick=()=>{modal.close();hooks.onOpenLogin?.()};return
    }
    const isAuth=authMode==='authenticated'&&currentUser
    const gm=gmailStatus()
    content.innerHTML=`<h2>Google &amp; Gmail</h2>
     <div class="authIdentityBox">
      <b>Identity:</b> ${isAuth?`${safe(currentUser.email)} · Verified with Google (<code>openid email profile</code>)`:'Guest demo mode · Not signed in'}
      ${isAuth?`<div class="actions"><button type="button" id="switchFromPane">Switch account</button><button type="button" id="logoutFromPane">Log out</button></div>`:`<div class="actions"><button type="button" class="primary" id="gotoSignIn">Sign in with Google</button></div>`}
     </div>
     <hr class="paneDivider">
     <h3>Optional Gmail read-only PDF import</h3>
     <p>Gmail access (<code>gmail.readonly</code>) is <b>optional and separate</b> from Google sign-in. Tokens stay in memory only and are revoked when you disconnect, switch accounts, log out, ; closing the tab clears local references.</p>
     ${clientId?`<small>Test client loaded · ${safe(clientId.slice(0,10))}…</small> ${isAuth?'':'<button id="disconnect">Clear test setup</button>'}
     <p role="status"><b>Gmail status:</b> ${gm.connected?'Connected (read-only, in-memory) · '+safe(gm.email||'active'):'Not connected'}</p>
     ${gm.connected?'<button type="button" id="disconnectMail">Disconnect Gmail</button>':''}
     <div class="entry"><label>History<select id="months">${[3,6,12,24,36,72].map(m=>'<option value="'+m+'">'+m+' months</option>').join('')}</select></label><label>Gmail search<input id="query" value="subject:statement"></label></div>
     <div class="actions"><button id="mail" class="primary">Authorise &amp; find PDFs</button><button type="button" id="useImportInstead">Others: use Import tab</button></div><small>Gmail access is limited to allowlisted test users while in Testing mode. Others can upload CSV or PDF statements directly in the Import tab.</small><div id="googleResult" role="status"></div>`:`<p>Set up a test connection using your own Google Cloud project. This is separate from any AI API key. You can also import downloaded statements directly.</p><button id="manual">Import a statement</button>
     <div class="gsetup"><h3>Connect a test account</h3>
     <ol>
     <li><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Create a project</a> named MoneyLens AI. Keep it selected in the following screens.</li>
     <li>Enable the <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener noreferrer">Gmail API</a>.</li>
     <li>Open <a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noopener noreferrer">Google Auth Platform</a>. Use MoneyLens AI for the name, your email for support and contact, and External for audience. Keep the app in Testing.</li>
     <li>Under <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Audience</a>, add your own test email. In <a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noopener noreferrer">Data Access</a>, select Gmail read-only (gmail.readonly), openid, email and profile.</li>
     <li>In <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Clients</a>, create a Web application. Add this exact authorised JavaScript origin and save.</li></ol>
     <code>${safe(location.origin)}</code><button id="copyOrigin">Copy origin</button>
     <label>Public OAuth client ID<input id="testId" type="text" maxlength="190" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
     <small>Use only your own client ID. Never enter passwords, client secrets or API keys. Loading Google’s sign-in library does not authorise inbox access.</small>
     <button class="primary" id="configure">Load Google sign-in</button><p id="setupStatus" role="status"></p></div>`}`
    if($('switchFromPane'))$('switchFromPane').onclick=()=>{modal.close();hooks.onSwitchAccount?.()}
    if($('logoutFromPane'))$('logoutFromPane').onclick=()=>{modal.close();hooks.onLogout?.()}
    if($('gotoSignIn'))$('gotoSignIn').onclick=()=>{modal.close();hooks.onOpenLogin?.()}
    if($('disconnectMail'))$('disconnectMail').onclick=()=>{disconnectGmail();getMail=null;firstPage=null;open('google')}
    if($('useImportInstead'))$('useImportInstead').onclick=()=>open('import')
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
    if($('disconnect'))$('disconnect').onclick=()=>{clearGoogle();open('google')}
    const error=e=>{if($('googleResult'))$('googleResult').textContent=e.message}
    async function list(page){
     const box=$('googleResult');box.textContent='Looking for PDF attachments…'
     try{
      const {items,next}=await findMail(getMail,firstPage.months,firstPage.query,page)
      box.textContent=items.length?'Choose a PDF to preview.':'No supported PDF found on this page.'
      for(const item of items){const b=document.createElement('button');b.textContent=item.date+' · '+item.name;b.onclick=async()=>{try{const bytes=await item.load();if(!box.isConnected)return;open('import');await read(bytes,true,'Gmail PDF')}catch(e){error(e)}};box.append(b)}
      if(next){const b=document.createElement('button');b.textContent='Next results';b.onclick=()=>list(next);box.append(b)}
     }catch(e){error(e)}
    }
    $('mail').onclick=async()=>{
     const requestUser=currentUser,button=$('mail')
     if(authMode!=='authenticated'||!requestUser)return
     if(hooks.isExpired?.()){modal.close();hooks.onExpired?.();return}
     try{
      const get=await connect(true,{expectedSub:currentUser?.sub||'',loginHint:currentUser?.email||''})
      if(!button.isConnected||currentUser!==requestUser||authMode!=='authenticated'){disconnectGmail();return}
      getMail=get;firstPage={months:$('months').value,query:$('query').value};await list()
     }catch(e){error(e)}
    }
   }else{
    content.innerHTML=`<h2>Import statements</h2><p>Files are read in this tab. Refreshing or clearing the session removes imported transactions and corrections.</p>
    <small>Designed for Indian INR bank and credit-card statements (15 named banks/cards + generic CSV &amp; text PDF). Recognition is best-effort; verify the preview before importing. Multi-currency is not supported.</small>
    <div class="entry"><label>Account nickname (single file)<input id="bankName" placeholder="Salary account" maxlength="42"></label><label>Account type (single file)<select id="bankKind"><option>Savings</option><option>Credit card</option></select></label></div>
    ${authMode==='authenticated'?'<label class="drop">Choose one or more CSV / text PDF files<input id="file" type="file" accept=".csv,.pdf" multiple></label><small>Multiple PDFs with the same password? Check “Reuse for remaining PDFs” once when prompted. Passwords stay in memory only and clear after the batch is read.</small>':'<p>Guest mode uses the built-in synthetic statement only. Sign in to upload personal files.</p><button id="guestImportLogin" type="button">Sign in to upload</button>'}
    <div class="actions"><button id="example">Try sample statement</button><a href="./sample.csv" download>CSV template</a></div>
    <details><summary>Supported formats</summary><p>INR only. Recognises common HDFC, ICICI, SBI, Axis, Kotak and generic bank/credit-card CSV layouts (including metadata header rows, UTF-8 BOM, separate Withdrawal/Deposit or signed Amount with Cr/Dr, parentheses, and Balance checks).</p>
    <p>PDF statements with one or two dates (Txn/Value Date), description, amount + DR/CR or sign, and optional running balance are extracted locally. Select multiple files together to reuse one in-memory PDF password across statements from the same bank. Use <b>Adjust CSV columns</b> or <b>Flip debit/credit signs</b> in the preview for non-standard exports.</p></details>
    ${pwReferenceHtml()}
    <div id="preview" role="status"></div>`
    $('example').onclick=async()=>{try{await read(await (await fetch('./sample.csv')).text(),false,'Sample CSV',{fileName:'sample.csv'})}catch{if($('preview'))$('preview').textContent='Sample unavailable.'}}
    if($('guestImportLogin'))$('guestImportLogin').onclick=()=>{modal.close();hooks.onOpenLogin?.()}
    if($('file'))$('file').onchange=async e=>{
     const user=currentUser;if(authMode!=='authenticated'||!user)return
     const files=Array.from(e.target.files||[]);if(!files.length)return
     clearPdfPassword()
     const selectionId=++serial
     $('preview').textContent='Opening selected files…'
     if(files.length>20||files.reduce((n,f)=>n+f.size,0)>50*1048576){$('preview').textContent='Select up to 20 files, at most 50 MB in total.';return}
     if(files.length===1){
      const f=files[0]
      if(f.size>10485760){$('preview').textContent='Please select a file below 10 MB.';return}
      const pdf=/\.pdf$/i.test(f.name)
      activePdfName=pdf?f.name:''
      try{
       const data=pdf?new Uint8Array(await f.arrayBuffer()):await f.text()
       if(selectionId!==serial||currentUser!==user||authMode!=='authenticated'||!e.target.isConnected)return
       await read(data,pdf,pdf?'PDF':'CSV',{fileName:f.name})
      }catch(err){
       commitStatementImport(ledgerState,{fileName:f.name,source:pdf?'PDF':'CSV',bank:detectBankHint(f.name)||$('bankName')?.value.trim()||'Main account',account:$('bankName')?.value.trim()||f.name,accountType:$('bankKind')?.value||'Savings',rows:[],errors:[err?.message||'File could not be opened.']})
       if(selectionId===serial&&$('preview'))$('preview').textContent='File could not be opened.'
      }
      finally{if(selectionId===serial||selectionId+1===serial)activePdfName=''}
      return
     }
     await readBatch(files,user,e.target)
    }
   }
 }
 async function read(data,pdf,source,options={}){
  const box=$('preview');if(!box||authMode==='gate'||(authMode==='guest'&&source!=='Sample CSV'))return
  const id=++serial;box.onchange=null;box.textContent='Reading statement…'
  try{
   const rawLines=pdf?(options._lines||await pdfLines(data,reason=>id===serial&&box.isConnected?askPassword(reason,id):'')):data.split(/\r?\n/)
   const result=parseLines(rawLines,pdf,options)
   if(id!==serial||!box.isConnected)return
   const {rows:rawRows,miss,headers=[],detectedFormat='',detectedBank='',detectedAccountType='',suggestedNickname='',balanceCheck=null,statementCheck=null}=result
   if(!rawRows.length&&(pdf||!headers.length))throw Error('No supported transactions found. Try the CSV template.')
   if(rawRows.length>2500)throw Error('Please split the file into batches of up to 2,500 rows.')
   const autoBank=detectedBank||detectBankHint(options.fileName||'')
   const autoType=detectedAccountType||'Savings'
   const autoNick=suggestedNickname||(autoBank?`${autoBank} ${autoType}`:(autoType==='Credit card'?'Credit card':''))
   // Auto-fill Account nickname & Account type from detected bank/card statement unless user edited them
   if(source!=='Sample CSV'&&!options._userEditedAccount){
    if($('bankKind')&&autoType)$('bankKind').value=autoType
    if($('bankName')&&!$('bankName').value.trim()&&autoNick)$('bankName').value=autoNick
   }
   const resolvedName=$('bankName')?.value.trim()||autoNick||''
   const resolvedType=$('bankKind')?.value||autoType||'Savings'
   const ruled=rawRows.map(t=>{const r=lookupMerchantRule(t.merchant);return importAccount({...t,...(autoBank?{bank:autoBank}:{}),...(r?{category:r,savedRule:true}:{})},t.account?'':resolvedName,t.type?'':resolvedType)})
   const {rows,duplicateCount}=markAlreadyImported(ruled,imports)
   const balHtml=balanceCheck?(balanceCheck.mismatches===0?`<span class="balOk">Balance check: ${balanceCheck.matched}/${balanceCheck.checked} rows match</span>`:`<span class="balWarn">Balance check: ${balanceCheck.mismatches} of ${balanceCheck.checked} rows differ — verify order &amp; signs</span>`):''
   const checkStatus=statementCheckStatus(statementCheck)
   const stmtCheckHtml=statementCheck?`<span class="${checkStatus==='passed'?'balOk':'balWarn'}">${checkStatus==='passed'?'Statement totals match':checkStatus==='partial'?'Partial statement check: only one total verified':checkStatus==='mismatch'?'Statement check: '+safe(statementCheck.warnings.join(' ')):'Transaction totals not verified'}${statementCheck.totalDue!==null?' · Statement due '+money(statementCheck.totalDue)+' (separate from totals)':''}</span>`:''
   const previewHealth=computeImportHealth({statementCheck,balanceCheck,unmatchedCount:miss.length,duplicateCount,importedCount:rawRows.length})
   const healthClass=previewHealth.code==='verified'?'stOk':previewHealth.code==='failed'?'stBad':'stWarn'
   const healthHtml=`<span class="stmtStatus ${healthClass}" title="${safe(previewHealth.reason)}">Health: ${safe(previewHealth.level)}</span>`

   const colOpts=(sel='')=>'<option value="auto">Auto-detect</option><option value="-1" '+(String(sel)==='-1'?'selected':'')+'>None</option>'+headers.map((h,i)=>`<option value="${i}" ${String(i)===String(sel)?'selected':''}>${safe(h)}</option>`).join('')
   const curMap=options.mapping||{}
   const mapperHtml=!pdf&&headers.length?`<details class="mapBox" ${rows.length?'':'open'}><summary>Adjust CSV columns (optional)</summary><div class="mapGrid">
    <label>Date<select data-map="date">${colOpts(curMap.date)}</select></label>
    <label>Description<select data-map="merchant">${colOpts(curMap.merchant)}</select></label>
    <label>Debit / Withdrawal<select data-map="debit">${colOpts(curMap.debit)}</select></label>
    <label>Credit / Deposit<select data-map="credit">${colOpts(curMap.credit)}</select></label>
    <label>Single Amount<select data-map="amount">${colOpts(curMap.amount)}</select></label>
    <label>Dr/Cr Direction<select data-map="direction">${colOpts(curMap.direction)}</select></label>
    <label>Reference / UTR<select data-map="reference">${colOpts(curMap.reference)}</select></label>
    <label>Balance<select data-map="balance">${colOpts(curMap.balance)}</select></label>
   </div><button type="button" id="applyMap">Re-read with mapping</button></details>`:''
   box.innerHTML=`<h3>${source} · ${rows.length} recognised</h3>
   <div class="importMeta">${detectedFormat?`<span class="formatBadge">${safe(detectedFormat)}</span>`:''}${autoType&&source!=='Sample CSV'?`<span class="formatBadge">${safe(autoType)}</span>`:''}${healthHtml}${balHtml}${stmtCheckHtml}${duplicateCount?`<span class="dupBadge">${duplicateCount} already imported · unchecked</span>`:''}</div>
   <small class="${previewHealth.code==='failed'?'stmtErr':previewHealth.code==='verified'?'balOk':'stmtWarn'}">${safe(previewHealth.reason)}</small>
   <p>Check amounts, direction and suggested categories. Tap Dr/Cr to flip any row before importing. Saved rules take priority over the Indian merchant classifier.</p>
   <label class="flipRow"><input type="checkbox" id="flipSigns" ${options.flipSigns?'checked':''}> Flip debit/credit signs (for inverted credit card exports)</label>
   ${mapperHtml}
   ${miss.length?`<details><summary>${miss.length} unmatched lines · inspect</summary>${miss.slice(0,50).map(v=>'<p>'+safe(v)+'</p>').join('')}${miss.length>50?'<small>Showing first 50 unmatched lines.</small>':''}</details>`:''}
   <div class="checkRows">${rows.map((t,i)=>`<label><input type="checkbox" data-row-idx="${i}" ${t.alreadyImported?'':'checked'} value="${i}"><span>${safe(t.merchant)}${t.alreadyImported?' <span class="dupBadge">Already imported</span>':''}${t.savedRule?' <span class="ruleBadge">Saved rule</span>':''}<small>${t.date} · ${safe(t.account||'Default account')}${t.reference?' · Ref '+safe(t.reference):''}</small><small>${safe(t.category)}${!t.savedRule&&t.categoryHint?' · Local ML suggestion: '+safe(t.categoryHint.example)+' ('+t.categoryHint.similarity+'% text similarity)':''}</small></span><span class="previewAmtCol"><b>${t.direction==='credit'?'+':'−'}${money(t.amount)}</b><button type="button" class="dirToggleBtn" data-toggle-dir="${i}" aria-label="Flip debit or credit for ${safe(t.merchant)}">${t.direction==='credit'?'Cr':'Dr'}</button></span></label>`).join('')}</div>
   <p id="sums"></p><button class="primary" id="accept">Use selected transactions</button>`
   const chosen=()=>Array.from(box.querySelectorAll('input[data-row-idx]:checked'),c=>rows[+c.value])
   const updateSums=()=>{const a=chosen();$('sums').textContent=a.length+' selected · '+['debit','credit'].map(d=>d+' '+money(a.reduce((n,r)=>n+(r.direction===d?r.amount:0),0))).join(' · ');$('accept').disabled=!a.length}
   box.onchange=e=>{if(e.target.matches('input[data-row-idx]'))updateSums()}
   box.querySelectorAll('[data-toggle-dir]').forEach(btn=>btn.onclick=e=>{
    e.preventDefault();e.stopPropagation()
    const i=+btn.dataset.toggleDir,r=rows[i]
    if(!r)return
    r.direction=r.direction==='debit'?'credit':'debit'
    btn.textContent=r.direction==='credit'?'Cr':'Dr'
    const bold=btn.parentElement.querySelector('b')
    if(bold)bold.textContent=(r.direction==='credit'?'+':'−')+money(r.amount)
    updateSums()
   })
   updateSums()
   for(const field of [$('bankName'),$('bankKind')])field.onchange=()=>read(data,pdf,source,{...options,_userEditedAccount:true,_lines:rawLines})
   $('flipSigns').onchange=e=>read(data,pdf,source,{...options,_userEditedAccount:true,flipSigns:e.target.checked,_lines:rawLines})
   if($('applyMap'))$('applyMap').onclick=()=>{
    const mapping={}
    box.querySelectorAll('[data-map]').forEach(s=>{if(s.value!=='auto')mapping[s.dataset.map]=Number(s.value)})
    read(data,pdf,source,{...options,mapping,flipSigns:$('flipSigns').checked,_lines:rawLines})
   }
   $('accept').onclick=()=>{
    if(id!==serial||!box.isConnected||authMode==='gate'||(authMode==='guest'&&source!=='Sample CSV'))return
    const list=chosen()
    if(list.some(t=>t.alreadyImported)&&!confirm('Include selected previously imported transactions? Confirm only if these are genuinely separate transactions.'))return
    if(imports.length+list.length>5000)return alert('Limit this session to 5,000 rows.')
    if(imports.length&&imports.some(t=>(t.source==='Sample CSV')!==(source==='Sample CSV')))return alert('Clear the current session before switching between sample and personal statements.')
    const bankLabel=(detectedFormat&&detectedFormat!=='Generic CSV'&&detectedFormat!=='Bank/card PDF')?detectedFormat:($('bankName')?.value.trim()||list[0]?.account||'Main account')
    const acctLabel=$('bankName')?.value.trim()||list[0]?.account||'Main account'
    const acctKind=$('bankKind')?.value||list[0]?.type||'Savings'
    const res=commitStatementImport(ledgerState,{
     fileName:options.fileName||source,
     source,
     bank:bankLabel,
     account:acctLabel,
     accountType:acctKind,
     rows:list.map(t=>({...t,source,allowDuplicate:t.alreadyImported===true})),
     unmatchedCount:miss.length,
     statementCheck,
     balanceCheck
    })
    imports=ledgerState.transactions
    lastImportNotice=`${res.statement.fileName}: ${res.status} · +${res.added.length} added${res.duplicateRows.length?`, ${res.duplicateRows.length} duplicate skipped`:''}${miss.length?`, ${miss.length} unmatched`:''}.`
    if(res.added.length){
     active=true
     activate(imports,res.accounts,{latestBatchId:ledgerState.latestBatchId,action:'import',status:res.status})
     modal.close();scrollTo(0,0)
    }else{
     box.innerHTML=`<div class="batchWarn"><b>${safe(res.status)}</b><p>${safe(lastImportNotice)}</p></div>`
     render()
    }
   }
  }catch(e){
   if(id===serial){
    if(authMode==='authenticated'&&source!=='Sample CSV'){
     commitStatementImport(ledgerState,{fileName:options.fileName||source,source,bank:detectBankHint(options.fileName||'')||'Unknown',account:$('bankName')?.value.trim()||options.fileName||source,accountType:$('bankKind')?.value||'Savings',rows:[],errors:[e.message||'Parse failed']})
    }
    box.textContent=pdf?'Unable to read this PDF. Check the password or use CSV. '+(e.message||''):e.message
   }
  }
 }
 async function readBatch(files,user,inputEl,options={}){
  const box=$('preview');if(!box||authMode!=='authenticated'||currentUser!==user)return
  const id=++serial;box.onchange=null
  let parsedFiles=options._parsedFiles||null
  const readErrors=options._readErrors||[]
  const settings=options._settings||{}
  try{
   if(!parsedFiles){
    clearPdfPassword();batchPasswordScope=true
    parsedFiles=[]
    for(let i=0;i<files.length;i++){
     const f=files[i]
     if(id!==serial||!box.isConnected||currentUser!==user||authMode!=='authenticated')return
     box.textContent=`Reading file ${i+1} of ${files.length}: ${f.name}…`
     if(f.size>10485760){readErrors.push({name:f.name,msg:'File exceeds 10 MB limit.'});continue}
     const pdf=/\.pdf$/i.test(f.name)
     activePdfName=pdf?f.name:''
     try{
      const raw=pdf?await pdfLines(new Uint8Array(await f.arrayBuffer()),reason=>id===serial&&currentUser===user&&box.isConnected?askPassword(reason,id):''):(await f.text()).split(/\r?\n/)
      if(id!==serial||!box.isConnected||currentUser!==user||authMode!=='authenticated')return
      parsedFiles.push({key:String(i),name:f.name,pdf,source:pdf?'PDF':'CSV',rawLines:raw})
     }catch(err){
      readErrors.push({name:f.name,msg:pdf?'Unable to unlock/read PDF. '+(err?.message||''):(err?.message||'File could not be opened.')})
     }finally{if(id===serial)activePdfName=''}
    }
    if(id===serial)clearPdfPassword()
   }
   if(id!==serial||!box.isConnected)return
   const errors=[...readErrors],rawBatchRows=[],miss=[],formats=new Set(),balSummary=[],fileMeta=new Map()
   let successfulFiles=0,hasMismatch=false
   for(const pf of parsedFiles){
    try{
     const cfg=settings[pf.key]||{}
     const res=parseLines(pf.rawLines,pf.pdf,{flipSigns:!!cfg.flip})
     fileMeta.set(pf.key,{statementCheck:res.statementCheck,balanceCheck:res.balanceCheck,detectedBank:res.detectedBank})
     if(res.detectedFormat)formats.add(res.detectedFormat)
     if(res.balanceCheck?.mismatches)hasMismatch=true
     if(res.statementCheck){const state=statementCheckStatus(res.statementCheck);if(state!=='passed')hasMismatch=true;balSummary.push(pf.name+': '+(state==='passed'?'statement totals match':state==='mismatch'?'statement totals differ':state==='partial'?'partial statement check':'transaction totals not verified'))}
     if(res.balanceCheck)balSummary.push(`${pf.name}: ${res.balanceCheck.mismatches===0?`${res.balanceCheck.matched}/${res.balanceCheck.checked} match`:`${res.balanceCheck.mismatches} differ`}`)
     for(const r of res.rows){
      const savedCat=lookupMerchantRule(r.merchant)
      const typed=importAccount({...r,...(res.detectedBank?{bank:res.detectedBank}:{}),...(savedCat?{category:savedCat,savedRule:true}:{})},cfg.account||'',cfg.type||r.type||(/credit card/i.test(res.detectedFormat)?'Credit card':''),cfg.account||res.suggestedNickname||pf.name.slice(0,100))
      rawBatchRows.push({...typed,_source:pf.source,_file:pf.name,_fileKey:pf.key})
     }
     for(const m of res.miss)miss.push(`${pf.name}: ${m}`)
     if(!res.rows.length)errors.push({name:pf.name,msg:'No supported transactions recognised.'});else successfulFiles++
    }catch(err){errors.push({name:pf.name,msg:err?.message||'Could not parse file.'})}
   }
   const {rows,duplicateCount}=markAlreadyImported(rawBatchRows,imports)
   if(!rows.length)throw Error('No supported transactions found across selected files.'+(errors.length?' '+errors.map(e=>`${e.name} (${e.msg})`).join('; '):''))
   if(rows.length>2500)throw Error(`Combined batch has ${rows.length} rows (limit 2,500 per import). Import in smaller batches.`)
   const errHtml=errors.length?`<div class="batchWarn"><b>${errors.length} file${errors.length===1?'':'s'} skipped:</b>${errors.map(e=>`<p>${safe(e.name)} · ${safe(e.msg)}</p>`).join('')}</div>`:''
   const balHtml=balSummary.length?`<span class="${hasMismatch?'balWarn':'balOk'}">Balance checks: ${safe(balSummary.join(' · '))}</span>`:''
   const fileSettings=parsedFiles.map(pf=>{const cfg=settings[pf.key]||{};return `<fieldset class="batchWarn" data-batch-file="${pf.key}"><legend>${safe(pf.name)}</legend><div class="mapGrid"><label>Account nickname<input data-batch-account maxlength="100" placeholder="Auto / file name" value="${safe(cfg.account||'')}"></label><label>Account type<select data-batch-type><option value="">Auto-detect</option><option ${cfg.type==='Savings'?'selected':''}>Savings</option><option ${cfg.type==='Credit card'?'selected':''}>Credit card</option></select></label></div><label class="flipRow"><input type="checkbox" data-batch-flip ${cfg.flip?'checked':''}> Flip debit/credit signs for this file</label></fieldset>`}).join('')
   box.innerHTML=`<h3>Batch · ${successfulFiles} of ${files.length} files · ${rows.length} recognised</h3>
   <div class="importMeta">${[...formats].map(fm=>`<span class="formatBadge">${safe(fm)}</span>`).join('')}${balHtml}${duplicateCount?`<span class="dupBadge">${duplicateCount} already imported · unchecked</span>`:''}</div>
   ${errHtml}
   <p>Assign each file to its account. Use the same nickname and account type for statements from the same account. Apply settings before selecting transactions.</p>
   ${fileSettings}<button type="button" id="applyBatch">Apply file settings</button>
   <p>Check amounts, direction and suggested categories. Uncheck incorrect entries before adding.</p>
   ${miss.length?`<details><summary>${miss.length} unmatched lines · inspect</summary>${miss.slice(0,50).map(v=>'<p>'+safe(v)+'</p>').join('')}${miss.length>50?'<small>Showing first 50 unmatched lines.</small>':''}</details>`:''}
   <div class="checkRows">${rows.map((t,i)=>`<label><input type="checkbox" data-row-idx="${i}" ${t.alreadyImported?'':'checked'} value="${i}"><span>${safe(t.merchant)}${t.alreadyImported?' <span class="dupBadge">Already imported</span>':''}${t.savedRule?' <span class="ruleBadge">Saved rule</span>':''}<small>${t.date} · ${safe(t.account||'Default account')} · ${safe(t._file)}</small><small>${safe(t.category)}${!t.savedRule&&t.categoryHint?' · Local ML suggestion: '+safe(t.categoryHint.example)+' ('+t.categoryHint.similarity+'% text similarity)':''}</small></span><b>${t.direction==='credit'?'+':'−'}${money(t.amount)}</b></label>`).join('')}</div>
   <p id="sums"></p><button class="primary" id="accept">Use selected transactions</button>`
   const chosen=()=>Array.from(box.querySelectorAll('input[data-row-idx]:checked'),c=>rows[+c.value])
   const updateSums=()=>{const a=chosen();$('sums').textContent=a.length+' selected · '+['debit','credit'].map(d=>d+' '+money(a.reduce((n,r)=>n+(r.direction===d?r.amount:0),0))).join(' · ');$('accept').disabled=!a.length}
   box.onchange=e=>{if(e.target.matches('input[data-row-idx]')){updateSums();if(pendingSettings)$('accept').disabled=true}}
   updateSums()
   const editFields=box.querySelectorAll('[data-batch-file] input,[data-batch-file] select')
   let pendingSettings=false
   for(const field of editFields)field.addEventListener('input',()=>{pendingSettings=true;$('accept').disabled=true})
   $('applyBatch').onclick=()=>{
    const next={}
    box.querySelectorAll('[data-batch-file]').forEach(el=>{next[el.dataset.batchFile]={account:el.querySelector('[data-batch-account]').value.trim(),type:el.querySelector('[data-batch-type]').value,flip:el.querySelector('[data-batch-flip]').checked}})
    readBatch(files,user,inputEl,{_parsedFiles:parsedFiles,_readErrors:readErrors,_settings:next})
   }
   $('accept').onclick=()=>{
    if(id!==serial||!box.isConnected||authMode!=='authenticated'||currentUser!==user||pendingSettings)return
    const list=chosen()
    if(list.some(t=>t.alreadyImported)&&!confirm('Include selected previously imported transactions? Confirm only if these are genuinely separate transactions.'))return
    if(imports.length+list.length>5000)return alert('Limit this session to 5,000 rows.')
    if(imports.length&&imports.some(t=>t.source==='Sample CSV'))return alert('Clear the current session before switching between sample and personal statements.')
    const byFile=new Map()
    for(const t of list){
     const key=t._fileKey||t._file||'batch-file'
     if(!byFile.has(key))byFile.set(key,[])
     byFile.get(key).push(t)
    }
    let totalAdded=0,totalDup=0
    for(const e of errors){
     commitStatementImport(ledgerState,{fileName:e.name,source:/\.pdf$/i.test(e.name)?'PDF':'CSV',bank:detectBankHint(e.name)||'Unknown',account:e.name,rows:[],errors:[e.msg]})
    }
    for(const [key,fileRows] of byFile){
     const fname=fileRows[0]?._file||key
     const src=fileRows[0]?._source||'Statement'
     const fileMiss=miss.filter(m=>m.startsWith(fname+': ')).length
     const bankLabel=detectBankHint(fname)||fileRows[0]?.account||fname
     const cleanRows=fileRows.map(({_source,_file,_fileKey,...clean})=>({...clean,source:src,bank:clean.bank||bankLabel,allowDuplicate:clean.alreadyImported===true}))
     const meta=fileMeta.get(key)||{}
     const res=commitStatementImport(ledgerState,{
      fileName:fname,
      source:src,
      bank:bankLabel,
      account:cleanRows[0]?.account||fname,
      accountType:cleanRows[0]?.type||'savings',
      rows:cleanRows,
      unmatchedCount:fileMiss,
      statementCheck:meta.statementCheck||null,
      balanceCheck:meta.balanceCheck||null
     })
     totalAdded+=res.added.length
     totalDup+=res.duplicateRows.length
    }
    imports=ledgerState.transactions
    lastImportNotice=`Batch complete: ${byFile.size} statement${byFile.size===1?'':'s'} processed · +${totalAdded} added${totalDup?`, ${totalDup} duplicate skipped`:''}${errors.length?`, ${errors.length} failed`:''}.`
    clearPdfPassword()
    if(imports.length){
     active=true
     activate(imports,getActiveAccounts(ledgerState),{latestBatchId:ledgerState.latestBatchId,action:'import'})
     modal.close();scrollTo(0,0)
    }else{
     render()
    }
   }
  }catch(e){
   if(id===serial)box.textContent=e.message||'Files could not be opened.'
  }finally{
   if(id===serial)clearPdfPassword()
   if(id===serial&&inputEl&&inputEl.isConnected&&!options._parsedFiles)inputEl.value=''
  }
 }
 $('workspace').onclose=()=>{serial++;clearPdfPassword();content.replaceChildren();getMail=firstPage=null}
 $('closeWork').onclick=()=>modal.close()
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pane]');if(b)open(b.dataset.pane,b.dataset.presetGoal||'')
  if(e.target.id==='clearData'&&active&&confirm('Remove all imported transactions and return to the demo?')){ledgerState=createLedgerState();imports=ledgerState.transactions;active=false;lastImportNotice='';activate(null);scrollTo(0,0)}
 })
 document.addEventListener('change',e=>{if(e.target.id==='goalList'){selected=e.target.value;render()}})
 if(profile.avatar&&profile.role||profile.name)changePlan('avatar',profile.avatar)
}

function askPassword(reason,requestId=serial){
 if(requestId!==serial||authMode!=='authenticated')return Promise.resolve('')
 // Reuse the in-memory batch password once on NeedPassword (reason 1). On IncorrectPassword (reason 2), clear it and re-prompt.
 if(reason===1&&batchPasswordScope&&cachePdfAllowed&&cachedPdfPassword)return Promise.resolve(cachedPdfPassword)
 if(reason===2){cachedPdfPassword=''}
 const dlg=$('passwordBox')
 const label=activePdfName?` (${activePdfName})`:''
 $('pwHint').textContent=reason===2?`Incorrect password${label}. Try again.`:`This PDF${label} needs a password.`
 const bankSel=$('pwBank'),fmtEl=$('pwFormatHint')
 if(bankSel&&fmtEl){
  bankSel.innerHTML=PDF_PASSWORD_HINTS.map(([k,v])=>`<option value="${safe(k)}">${safe(k?k:v)}</option>`).join('')
  const auto=detectBankHint(activePdfName)
  bankSel.value=auto
  fmtEl.textContent=pwHintText(auto)
  bankSel.onchange=()=>{fmtEl.textContent=pwHintText(bankSel.value)}
 }
 const reuseBox=$('pwReuse')
 if(reuseBox){reuseBox.checked=false;reuseBox.disabled=!batchPasswordScope}
 dlg.returnValue='';dlg.showModal()
 return new Promise(resolve=>{dlg.onclose=()=>{
  const v=$('pw').value;$('pw').value=''
  const ok=requestId===serial&&authMode==='authenticated'&&dlg.returnValue==='ok'&&!!v
  if(ok&&batchPasswordScope&&reuseBox?.checked){cachedPdfPassword=v;cachePdfAllowed=true}
  else if(requestId===serial){cachedPdfPassword='';cachePdfAllowed=false}
  resolve(ok?v:'')
 }})
}

export function personal(demo,spent,month,space="Overview"){
 const goals=preferences().role==='Family'?[]:profile.goals
 const focus=preferences().focus||[]
 const isTracked=area=>{
  const a=area.toLowerCase()
  return goals.some(g=>{
   const gn=String(g.name||'').toLowerCase()
   if(gn===a||gn.includes(a))return true
   if(a==='debt reduction'&&(g.kind==='Reduce debt'||/loan|debt|emi/.test(gn)))return true
   if(a==='household budget'&&g.kind==='Monthly spending limit')return true
   if(a==='retirement corpus'&&(g.kind==='Preserve balance'||/retire/.test(gn)))return true
   if(a==='savings & investments'&&/saving|invest|emergency|deposit|fund/.test(gn))return true
   if(a==='education'&&/educat|course|college|school|tuition|fees/.test(gn))return true
   if(a==='healthcare'&&/health|medic|hospital/.test(gn))return true
   if(a==='travel'&&/travel|trip|holiday|vacation/.test(gn))return true
   if(a==='credit cards'&&/card|credit/.test(gn))return true
   return false
  })
 }
 const focusCard=space==='Goals'&&focus.length?`<article class="focusCard"><div class="bar"><div><h2>Your selected focus areas</h2><small>${focus.length} area${focus.length===1?'':'s'} picked in Profile — click any area to set a rupee target</small></div><button type="button" data-pane="profile">Edit areas</button></div><div class="focusChipGrid">${focus.map(area=>{const done=isTracked(area);return `<button type="button" class="focusAreaItem ${done?'isTracked':''}" data-pane="goals" data-preset-goal="${safe(area)}"><span><b>${safe(area)}</b><small>${done?'Tracked in your goals':'+ Set target'}</small></span></button>`}).join('')}</div></article>`:''
 return (space==="Profile"?`<div class="profileActions"><button data-pane="profile">${safe(profile.name||'My profile')}</button><button data-pane="goals">Manage goals</button><button data-pane="google">Google &amp; Gmail</button><button class="primary" data-pane="import">${demo?'Import statement':'+ Add statement'}</button>${demo?'':'<button id="clearData">Clear session</button>'}</div>`:space==="Goals"?"":`<div class="personalbar compact"><select id="roleQuick" aria-label="Financial profile">${options(roles,preferences().role)}</select><button data-pane="import">Import statement</button></div>`)+
 focusCard+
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
