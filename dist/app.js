import {planner,changePlanner,goalFacts,resetPlanner,goalEntries} from './goal-planner.js'
import {sortBudgetRows,exhaustedBudgets,budgetProgress} from './budget-display.js'
import {corpus,selectCorpus,resetCorpus} from './corpus.js'
import {labels,presets,highlights,tilesFor} from './profiles.js'
import {circle,newBook,move} from './circle.js'
let book=newBook(true),perRole={},topic='',person=''
import {finances,fields,scenario,classify,panel,buckets} from './household.js'
import {setup,personal,preferences,switchRole,savedGoals,setAuthContext,resetPersonalState,openOnboarding,getLedgerState,removeStatementById,consumeImportNotice} from './personal.js'
import {journey,changePlan,resetJourney,loanTimeline} from "./journey.js"
import {compareSpend,comparisonText} from './comparison.js'
import {renderRecurringCard,loadMerchantRules,saveMerchantRule,resetMerchantRules,listMerchantRules,deleteMerchantRule,buildReconciledCsv} from './insights.js'
import {estimateIncomeContext,suggestScaledLimits,analyzeCashflowImpact,renderAdaptiveCard} from './adaptive.js'
import {renderImportActivityCard,renderStatementHistoryCard,renderPeriodAnalyticsCard} from './ledger-store.js'
import {clientId as googleClientId,configure as configureGoogle,clearGoogle,renderGoogleSignInButton,signOutGoogle,disconnectGmail,gmailStatus} from './google.js'
import {restoreAuthState,saveAuthSession,clearAuthSession,setGuestMode,isSessionExpired,remainingMinutes,renderLoginScreen,loadAccountJson,saveAccountJson,escHtml} from './auth.js'
let compareMonths=1
function spendingWidget(){
  const result=compareSpend(all,month,summary.actualSpending,compareMonths)
  const {options,count,first,last,average}=result
  compareMonths=count||1
  const menu=count?'<label class="compare">Compare with <select id="compareMonths">'+options.map(n=>'<option value="'+n+'" '+(n===count?'selected':'')+'>'+(n===1?'Previous month':n+'-month average')+'</option>').join('')+'</select></label>':''
  const range=count>1?'<span class="periodMean">'+label(first)+' – '+label(last)+' · '+rupees(average)+'/month</span>':''
  return '<small>'+(month===new Date().toISOString().slice(0,7)?'ESTIMATED SPENDING':'RECORDED SPENDING')+' · '+label(month).toUpperCase()+'</small><h1>'+rupees(summary.actualSpending)+'</h1><span role="status">'+comparisonText(result,label,rupees)+'</span>'+range+menu
}
import {cashReport,salaryPanel} from "./flow.js"
let cycle=false
import {DEMO_ALERTS,DEMO_ACCOUNTS} from './demo-data.js'
import {reconcile,summarize,spendingBy} from './reconcile.js'
import {buildMatches,rejectionKind,demoReviewOrder,isFeaturedRefund} from './matches.js'
import {KIND_LABEL,ALLOWED_KINDS} from './types.js'
import {predict} from './categories.js'

const $=id=>document.getElementById(id)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const rupees=n=>'₹'+Number(n.toFixed(2)).toLocaleString('en-IN',{maximumFractionDigits:2})
const label=m=>new Date(m+'-01T12:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'})
const offline=document.body.hasAttribute('data-offline')
const storage='moneylens-demo-v3'
let gateVersion=0,authMode='gate',authSession=null,expiryTimer=null,welcomeMsg='',authBusy=false,authNotice='',authError='',incomeOverride=null
let latestBatchId='',txAccountFilter='',txStartDate='',txEndDate='',paMode='monthly',paAccount='',paStart='',paEnd=''
let overrides={}
let demo=true, rows=DEMO_ALERTS, accounts=DEMO_ACCOUNTS, month='2026-12', view='Overview', filter='', search='', narrative='', busy=false, saved=true
let all=[],matches=[],current=[],summary,revision=0
const adjustments=[['repayments','card_repayment'],['transfers','internal_transfer'],['duplicates','duplicate'],['refunds','refund']]
const demoClassified=reconcile(DEMO_ALERTS,DEMO_ACCOUNTS)
let role='Salaried',plan={},assignments={},funds
function calculate(){
  if(role!==preferences().role){
    perRole[role]={plan,assignments}
    role=preferences().role
    plan=perRole[role]?.plan||{}
    assignments=perRole[role]?.assignments||{}
    topic=person=filter=search=receipt='';drill=undo=null
    document.body.dataset.profile=role
    if(demo){
     rows=scenario(role)||DEMO_ALERTS

    }
  }
  if(role==='Retired'&&month!==book.month)book.show=false
  const suggestions=rows===DEMO_ALERTS?demoClassified:reconcile(rows,accounts)
  // In private mode never silently deduct an unreviewed match.
  const baseline=demo?{}:Object.fromEntries(suggestions.filter(t=>adjustments.some(([,k])=>t.autoKind===k)).map(t=>[t.id,rejectionKind(t)]))
  all=suggestions.map(t=>{
    const k=overrides[t.id]??baseline[t.id]
    return k?{...t,kind:k,corrected:k!==t.autoKind,reviewed:!!overrides[t.id]}:t
  })
  all=classify(all,assignments,role)
  funds=finances(all,month,accounts,role,demo,plan)
  matches=buildMatches(suggestions).filter(m=>m.date.startsWith(month))
  if(demo)matches.sort(demoReviewOrder)
  current=all.filter(t=>t.date.startsWith(month))
  summary=summarize(current)
}
function status(m){
  return m.members.some(t=>overrides[t.id] && overrides[t.id]!==t.autoKind)?'Changed':
    m.members.every(t=>overrides[t.id]===t.autoKind)?'Confirmed':'Pending'
}
function save(){
  // Only persist demo overrides in guest synthetic demo mode; authenticated edits stay in memory.
  if(demo&&authMode==='guest')try{localStorage.setItem(storage,JSON.stringify(overrides));saved=true}catch{saved=false}
  narrative='';revision++;render()
}
function row(t,edit=false){
  const a=accounts.find(a=>a.id===t.accountId)
  const isNew=!!latestBatchId&&t.importBatchId===latestBatchId
  return '<details><summary><span><b>'+(demo&&t.merchant==='Myntra'&&t.autoKind==='refund'?'★ ':'')+esc(t.merchant)+(isNew?' <span class="newBadge">NEW</span>':'')+'</b><small>'+esc(t.date+' · '+t.time+' · '+KIND_LABEL[t.kind]+(edit&&['refund','spend'].includes(t.kind)?' · '+t.owner:''))+'</small></span><b class="'+(t.direction==='credit'?'green':'')+'">'+(t.direction==='credit'?'+':'−')+rupees(t.amount)+'</b></summary>'+
    '<p>'+esc((t.bank?t.bank+' · ':'')+(a?.name||t.accountId))+' · '+esc(t.source)+(t.statementId?' · '+esc(t.statementId):'')+' · '+esc(t.category)+(t.originalCategory!==t.category?' · Original '+esc(t.originalCategory):'')+(t.reference?' · Ref '+esc(t.reference):'')+'</p>'+
    '<p>Rule suggestion · '+esc(t.reason)+'</p>'+
    (edit?fields(t,preferences().people)+'<div class="actions"><label>Count as <select data-edit="'+esc(t.id)+'">'+ALLOWED_KINDS[t.direction].map(k=>'<option value="'+k+'" '+(t.kind===k?'selected':'')+'>'+KIND_LABEL[k]+'</option>').join('')+'</select></label>'+(['spend','refund'].includes(t.kind)?'<button type="button" class="rememberRuleBtn" data-remember-rule="'+esc(t.id)+'">Remember category</button>':'')+'</div>':'')+'</details>'
}
function activity(){
  const recent=current.slice().reverse()
  if(!demo)return recent
  const featured=matches.find(isFeaturedRefund)
  if(!featured){
    const metro=current.filter(t=>t.merchant==='Namma Metro')
    return [...metro,...recent.filter(t=>!metro.includes(t))]
  }
  const pair=[...featured.members,...featured.context].map(t=>t.id)
  return [...pair.map(id=>recent.find(t=>t.id===id)).filter(Boolean),...recent.filter(t=>!pair.includes(t.id))]
}
function txFilters(){
 const menu=(id,name,items,v)=>'<select id="'+id+'" aria-label="'+name+'"><option value="">'+name+'</option>'+[...new Set(items)].map(n=>'<option '+(v===n?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>'
 const opts=current.filter(t=>t.kind==='income').map(t=>t.funding).concat(labels(role))
 const acctOpts='<select id="txAccountFilter" aria-label="Filter by bank account"><option value="">All banks &amp; accounts</option>'+accounts.map(a=>'<option value="'+esc(a.id)+'" '+(a.id===txAccountFilter?'selected':'')+'>'+esc((a.bank&&a.bank!==a.name?a.bank+' · ':'')+a.name)+'</option>').join('')+'</select>'
 const dateRange='<div class="txDateRow"><label>From <input type="date" id="txStartDate" value="'+esc(txStartDate)+'" aria-label="Filter start date"></label><label>To <input type="date" id="txEndDate" value="'+esc(txEndDate)+'" aria-label="Filter end date"></label></div>'
 return '<div class="personalbar">'+acctOpts+menu('topic',role+' categories',opts,topic)+(['Family','Retired','Homemaker'].includes(role)?menu('person','All members',current.flatMap(t=>[t.who,t.forWhom]),person):'')+'<button id="clearAllFilters">Clear filters</button></div>'+dateRange
}
function ledger(){
  const pool=(txStartDate||txEndDate)?all.slice().reverse():activity()
  const items=pool.filter(t=>included(t)&&(!txAccountFilter||t.accountId===txAccountFilter)&&(!txStartDate||t.date>=txStartDate)&&(!txEndDate||t.date<=txEndDate)&&(!topic||(t.kind==="income"?t.funding:t.budgetCategory)===topic&&(net(t)||t.kind==="income"))&&(!person||t.who===person||t.forWhom===person)&&(!filter||t.kind===filter)&&[t.merchant,t.category,t.originalCategory,t.source,t.date,t.amount,t.who,t.forWhom,t.purpose,t.funding,t.bank,t.statementId].join(' ').toLowerCase().includes(search.toLowerCase()))
  return items.map(t=>row(t,true)).join('')||'<p>No alerts match these filters.</p>'
}
function review(){
  return matches.map((m,i)=>'<article><div class="bar"><b>'+KIND_LABEL[m.type]+'</b><small>'+status(m)+'</small></div><p>'+esc(m.reason)+(demo&&m.members[0].merchant==='Namma Metro'?' The 07:58 payment has a different reference and stays separate.':'')+'</p>'+
    [...m.members,...m.context].map(t=>row(all.find(a=>a.id===t.id))).join('')+
    '<div class="actions"><button class="primary" data-confirm="'+i+'">Confirm match</button><button data-reject="'+i+'">Keep separate</button></div></article>').join('')||'<article>No matches to review this month.</article>'
}
const glyphs={
  Overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Transactions:'M3 7h18l-4-4 M21 17H3l4 4',
  Review:'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 14l3 3 5-6',
  moon:'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  star:'M10 3 Q10 12 2 13 Q10 13 10 22 Q10 13 18 13 Q10 12 10 3Z M19 2v6 M16 5h6',
  arrow:'M5 12h14m-6-6 6 6-6 6'
}
function icon(id){
  return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[id]+'"/></svg>'
}
function theme(dark){
  document.documentElement.dataset.theme=dark?'dark':'light'
  $('theme').innerHTML=icon(dark?'sun':'moon')
  $('theme').setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode')
}
let night=true
try{night=localStorage.getItem('ml-theme')!=='light'}catch{}
theme(night)
$('theme').onclick=()=>{
  night=!night;theme(night)
  try{localStorage.setItem('ml-theme',night?'dark':'light')}catch{}
}
let dimension='Category', drill=null, undo=null, budgetScope='Household', budgetSort='status', budgetOrder='default', budgetGroups=[]
try{budgetSort=localStorage.getItem('ml-budget-sort')||'status';budgetOrder=localStorage.getItem('ml-budget-order')||'default'}catch{}
const axes={
  Category:t=>t.category,
  Merchant:t=>t.merchant,
  Bank:t=>accounts.find(a=>a.id===t.accountId)?.bank||'Other',
  Method:t=>t.channel
}
const palette=['#0c967b','#80d1a6','#7986df','#f5b25c','#5bbadb','#df7b83','#a38eda','#a3b570','#7993a5']
function allocation(){
 const categories=labels(role), category=dimension==='Category', shared=budgetScope==='Household'
 const useLimits=category&&shared, scope=shared?current.filter(t=>t.owner==='Household'):current
 const name=({'Student':'Campus','Self-employed':'Operating costs','Retired':'Living expenses','Homemaker':'Household'})[role]||'Household'
 const limitLabel=(limit,spent)=>!limit?'No limit':spent>=limit?'Budget Exhausted'+(spent>limit?' · '+rupees(spent-limit)+' over':''):rupees(limit-spent)+' left'
 const groups=spendingBy(scope,axes[dimension])
 if(useLimits)categories.forEach(k=>{if(!groups.some(g=>g.key===k))groups.push({key:k,amount:0,count:0})})
 budgetGroups=groups.map((g,i)=>({...g,id:i,color:palette[(category?Math.max(0,categories.indexOf(g.key)):i)%palette.length],amount:Math.round(g.amount*100)/100,limit:useLimits?(funds.limits[categories.indexOf(g.key)]||0):0}))
 const total=budgetGroups.reduce((sum,g)=>sum+Math.max(0,g.amount),0),spent=shared?funds.spent:summary.actualSpending
 const cap=shared?funds.cap:0
 const rows=useLimits?[...budgetGroups,{id:'total',key:name,amount:funds.spent,limit:funds.cap,color:'var(--muted)'}]:budgetGroups.slice()
 const mode=useLimits?budgetSort:(budgetSort==='name'?'name':'spent')
 sortBudgetRows(rows,mode,budgetOrder)
 const exhausted=useLimits?exhaustedBudgets(rows):[]
 let offset=0
 const rings=budgetGroups.map(g=>{const fraction=total?Math.max(0,g.amount)*100/total:0,start=offset;offset+=fraction;return fraction?`<circle data-part="${g.id}" cx="100" cy="100" r="82" fill="none" pathLength="100" stroke="${g.color}" stroke-width="25" stroke-dasharray="${Math.max(fraction-.45,fraction*.8)} 100" stroke-dashoffset="${-start}" transform="rotate(-90 100 100)"><title>${esc(g.key)} · ${rupees(g.amount)}</title></circle>`:''}).join('')
 const choices=(id,items,value)=>`<select id="${id}" aria-label="${id==='budgetSort'?'Sort budgets':id==='budgetOrder'?'Sort order':id==='budgetScope'?'Spending scope':'Group spending by'}">${items.map(([v,k])=>`<option value="${v}" ${v===value?'selected':''}>${k}</option>`).join('')}</select>`
 return `<article class="budgetCard"><div class="bar"><h2>Where my spend went</h2><button data-view="BudgetSettings">Edit limits</button></div>
 <div class="budgetControls">${choices('budgetScope',[['Household',name+' budget'],['All','All spending']],budgetScope)}${choices('dimension',Object.keys(axes).map(k=>[k,k]),dimension)}</div>
 <div class="budgetLayout"><div class="budgetChart"><div class="ring"><svg viewBox="0 0 200 200" role="img" aria-label="Spending by ${dimension}">${rings}</svg><div><small>${esc(shared?name+' spend':'Net spend')}</small><b>${rupees(spent)}</b></div></div>
 ${shared?`<div class="hline"><span>Monthly budget</span><b>${cap?rupees(cap):'Not set'}</b></div><div class="hbar" ${cap?budgetProgress(name,spent,cap):'aria-hidden="true"'}><i style="width:${cap?Math.min(100,Math.max(0,spent/cap*100)):0}%;background:${cap&&spent>=cap?'#ee9170':'var(--accent)'}"></i></div><b class="${cap&&spent>=cap?'budgetBad':'green'}">${esc(limitLabel(cap,spent))}</b>`:''}</div>
 <div class="budgetList"><div class="budgetControls">${choices('budgetSort',(useLimits?[['status','Budget status'],['remaining','Remaining balance']]:[]).concat([['spent','Most spent'],['name','Name']]),mode)}${choices('budgetOrder',[['default','Default order'],['reverse','Reverse order']],budgetOrder)}</div>
 ${exhausted.length?'<div class="budgetNotice" role="status"><b class="budgetBad">'+exhausted.length+' exhausted '+(exhausted.length===1?'budget':'budgets')+'</b><small>'+exhausted.map(g=>esc(g.key)+(g.amount>g.limit?' · '+rupees(g.amount-g.limit)+' over':' · limit reached')).join(' · ')+'</small></div>':''}
 <div class="budgetRow budgetHead"><span>${dimension}</span><span>Spent</span><span>${useLimits?'Limit & balance':'Share'}</span></div>
 <div class="budgetScroll">${rows.map(g=>`<button class="budgetRow ${g.id==='total'?'budgetTotal':''}" data-part="${g.id}"><span><i style="background:${g.color}"></i><span>${esc(g.key)}${g.id==='total'?'<small>All shared spending</small>':''}</span></span><b>${rupees(g.amount)}</b><span>${useLimits?g.limit?rupees(g.limit):'No limit':(total?Math.max(0,g.amount)*100/total:0).toFixed(1)+'%'}${useLimits&&g.limit?`<small class="${g.amount>=g.limit?'budgetBad':'green'}">${esc(limitLabel(g.limit,g.amount))}</small><div class="hbar" ${budgetProgress(g.key,g.amount,g.limit)}><i style="width:${Math.min(100,Math.max(0,g.amount/g.limit*100))}%;background:${g.amount>=g.limit?'#ee9170':g.color}"></i></div>`:''}</span></button>`).join('')}</div></div></div>
 ${shared&&useLimits?'<small>The household total includes all shared spending, even in categories without individual limits. Select any row to inspect its transactions.</small>':'<small>Select a row to inspect its transactions.</small>'}</article>`
}
let dayPoints=[]
function trend(prev){
  function series(period){
    const items=all.filter(t=>t.date.startsWith(period))
    const days=new Date(+period.slice(0,4),+period.slice(5),0).getDate()
    return Array.from({length:days},(_,i)=>summarize(items.filter(t=>Number(t.date.slice(-2))<=i+1)).actualSpending)
  }
  const a=series(month),comparison=compareSpend(all,month,summary.actualSpending,compareMonths)
  const count=comparison.count||0
  const [year,number]=month.split('-').map(Number)
  const history=Array.from({length:count},(_,i)=>series(new Date(Date.UTC(year,number-2-i,1)).toISOString().slice(0,7)))
  const b=history.length?Array.from({length:Math.max(...history.map(h=>h.length))},(_,i)=>history.reduce((sum,h)=>sum+h[Math.min(i,h.length-1)],0)/history.length):[]
  const baseline=count>1?count+'-month average':comparison.last?label(comparison.last):''
  const top=Math.max(...a,...b,1),bottom=Math.min(0,...a,...b),days=Math.max(a.length,b.length)
  const x=i=>8+i*404/(days-1)
  const y=n=>150-135*(n-bottom)/(top-bottom)
  dayPoints=a.map((v,i)=>[x(i),y(v),v])
  const line=v=>v.map((n,i)=>(i?'L':'M')+x(i)+' '+y(n)).join(' ')
  return '<article><div class="bar"><h2>Spending trends</h2><small>Cumulative</small></div><p class="keys"><span><em class="dot d0"></em>'+label(month)+'</span>'+(count?'<span><em class="dot d8"></em>'+baseline+'</span>':'')+'</p><div class="trendCompare" id="spendWidget">'+spendingWidget()+'</div>'+
    '<svg class="chart" viewBox="0 0 420 166" aria-label="Daily cumulative spending" role="img"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#12b48b" stop-opacity=".26"/><stop offset="1" stop-color="#12b48b" stop-opacity="0"/></linearGradient></defs>'+
    [15,60,105,150].map(n=>'<path d="M8 '+n+'H412" stroke="var(--line)"/>').join('')+
    '<path fill="url(#shade)" d="'+line(a)+' L'+x(a.length-1)+' 150H8Z"/>'+
    (count?'<path d="'+line(b)+'" stroke="#8293a8" stroke-dasharray="5 4" stroke-width="2" fill="none"/>':'')+
    '<path d="'+line(a)+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>'+
    '<circle id="cursor" cx="'+x(a.length-1)+'" cy="'+y(a.at(-1))+'" r="5" fill="var(--accent)"/></svg>'+
    '<input type="range" aria-label="Day of month" id="day" min="1" max="'+a.length+'" value="'+a.length+'"><div class="bar"><small>Day 1</small><small>Day '+a.length+'</small></div><div class="bar pace" id="pace"></div></article>'
}
function updateDay(){
  const day=+$('day').value
  const p=dayPoints[day-1]
  $('pace').innerHTML='<span>Through '+day+' '+label(month)+'</span><b>'+rupees(p[2])+'</b>'
  $('cursor').setAttribute('cx',p[0]);$('cursor').setAttribute('cy',p[1])
}

function waterfall(){
  const s=summary
  const parts=[['All debit alerts',s.moneyOut,'debit'],...adjustments.map(([key,k])=>[KIND_LABEL[k],s[key],k]),['True spending',s.actualSpending,'net']]
  let running=s.moneyOut
  const low=Math.min(0,s.actualSpending),span=(s.moneyOut-low)||1
  return '<article><div class="bar"><h2>How it adds up</h2><small>INR</small></div><div class="flow">'+parts.map(([name,value,k],i)=>{
    const full=i===0||i===5
    if(!full)running-=value
    const x=100*((full?Math.min(value,0):running)-low)/span
    return '<button data-scope="'+k+'"><span>'+name+'</span><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="8" fill="var(--line)" rx="2"/><rect x="'+x+'" width="'+100*Math.abs(value)/span+'" height="8" rx="2" fill="'+(full?'var(--accent)':'#d6a153')+'"/></svg><b>'+(full?'':'−')+rupees(value)+'</b></button>'
  }).join('')+'</div><small>Select any amount to inspect the alerts behind it.</small></article>'
}
// Rank by the change a review decision makes to this month's net, not by alert count.
function reviewImpact(m){
  const effect=kind=>kind==='spend'?1:kind==='refund'?-1:0
  const effectFor=choice=>m.members.reduce((sum,t)=>{
    const actual=current.find(a=>a.id===t.id)
    if(!actual)return sum
    return sum+Math.round(t.amount*100)*(effect(choice(t))-effect(actual.kind))
  },0)/100
  return {yes:summary.actualSpending+effectFor(t=>t.autoKind),
          no:summary.actualSpending+effectFor(rejectionKind)}
}
function evidence(m){
  return [...m.members,...m.context].map(t=>{
    const item=all.find(a=>a.id===t.id)
    const bank=accounts.find(a=>a.id===t.accountId)
    return '<div class="proof"><div><b>'+esc(item.merchant)+'</b><small>'+esc(item.date+' · '+item.time+' · '+item.source)+'</small><small>'+esc(bank?.name||t.accountId)+(item.reference?' · Ref '+esc(item.reference):'')+'</small></div><b>'+(item.direction==='credit'?'+':'−')+rupees(item.amount)+'</b></div>'
  }).join('')
}
let receipt=''
function decision(){
  if(receipt)return '<div role="status"><small>REVIEW UPDATED</small><h2>'+esc(receipt)+'</h2><p>Estimated spending for '+label(month)+' is now <b>'+rupees(summary.actualSpending)+'</b>.</p><div class="choices"><button id="next">Next match</button><button id="back">Undo decision</button></div></div>'

  const candidates=matches.map((m,i)=>({m,i,...reviewImpact(m)}))
    .filter(({m})=>status(m)==='Pending')
    .sort((a,b)=>demo?demoReviewOrder(a.m,b.m):Math.abs(b.no-b.yes)-Math.abs(a.no-a.yes))
  const first=candidates[0]
  if(!first)return '<div><small>REVIEW COMPLETE</small><h2>No pending matches</h2><p>Open Review to revisit any decision.</p><button data-view="Review">Review history</button></div>'
  const {m,i,yes,no}=first
  const featured=demo&&isFeaturedRefund(m)&&m.context.length
  const refund=m.members[0],purchase=m.context[0]
  const metro=demo&&m.type==='duplicate'&&refund.merchant==='Namma Metro'
  const full=m.type==='refund'&&purchase&&purchase.amount===refund.amount
  const prompts={
    card_repayment:'Was this your credit card payment?',
    internal_transfer:'Did you move money between your accounts?',
    duplicate:metro?'Three metro alerts. How many payments?':'Did these alerts describe one payment?',
    refund:featured?'Did Myntra refund '+rupees(refund.amount)+'?':full?'Did '+esc(refund.merchant)+' return the full amount?':'Was this a refund for the purchase below?'
  }
  const clues={
    card_repayment:'The bank debit and card credit have the same amount. Check that they settled the same bill.',
    internal_transfer:'A debit and a credit appear in different accounts. Check that both belong to you.',
    duplicate:metro?'The first two ₹120 alerts share a reference. The 07:58 payment has a different reference and stays separate. Confirm the first pair to count ₹240 in total.':'Compare the time, merchant and payment reference before removing a second alert.',
    refund:featured?'If matched, the '+rupees(purchase.amount)+' purchase costs '+rupees(purchase.amount-refund.amount)+' after the partial refund.':full?'Matching this credit brings the net cost to ₹0 across both entries. Credits reduce spending in the month received.':'Check the earlier purchase and the credit from the same merchant.'
  }
  return '<div><small>'+(featured?'PARTIAL REFUND':metro?'DUPLICATE CHECK':full?'FULL REFUND':'HIGHEST IMPACT')+' · '+candidates.length+' PENDING</small><h2>'+prompts[m.type]+'</h2><p>'+clues[m.type]+'</p>'+
   (metro?evidence({members:current.filter(t=>t.merchant==='Namma Metro'),context:[]}):evidence(m))+'<small>Spending after your decision</small><div class="choices"><button data-confirm="'+i+'">'+(metro?'Count first pair once':'Confirm match')+'<b>'+rupees(yes)+'</b></button><button data-reject="'+i+'">'+(metro?'Count all three':'Keep separate')+'<b>'+rupees(no)+'</b></button></div></div>'
}
function changes(prev){
  const other=prev||[...new Set(all.map(t=>t.date.slice(0,7)))].sort().find(k=>k>month)
  if(!other)return '<div><small>ONE MONTH AVAILABLE</small><h2>What counts as spending?</h2><p>Check the included purchases and refunds. A second month unlocks the comparison.</p><button data-scope="net">Inspect net spending</button></div>'
  const [before,after]=[other,month].sort()
  const list=k=>all.filter(t=>t.date.startsWith(k)&&net(t))
  const a=list(before),b=list(after)
  const diff=(x,y)=>Math.round(100*(summarize(y).actualSpending-summarize(x).actualSpending))/100
  const delta=diff(a,b)
  const differences=[...new Set([...a,...b].map(t=>t.category))].map(name=>{
    const prior=a.filter(t=>t.category===name),later=b.filter(t=>t.category===name)
    return {name,prior,later,change:diff(prior,later)}
  }).filter(d=>d.change).sort((x,y)=>(delta<0?-1:1)*(y.change-x.change))
  const main=differences[0]
  const direction=n=>n>0?'rose by ':n<0?'fell by ':'changed by '
  const signed=n=>(n>0?'+':'−')+rupees(Math.abs(n))
  const story=main?esc(main.name)+' '+direction(main.change)+rupees(Math.abs(main.change))+'. '+(delta!==main.change?'All other categories combined '+direction(delta-main.change)+rupees(Math.abs(delta-main.change))+'.':''):'No net category changes.'
  return '<div><small>'+label(before).toUpperCase()+' → '+label(after).toUpperCase()+'</small><h2>Spending '+direction(delta)+rupees(Math.abs(delta))+'</h2><p>'+story+'</p>'+
    '<div class="drivers">'+differences.map(({name,change,prior,later})=>{
      const merchants=[...new Set([...prior,...later].map(t=>t.merchant))]
      return '<details><summary><span>'+esc(name)+'</span><b class="'+(change<0?'green':'')+'">'+signed(change)+'</b></summary>'+
        merchants.map(merchant=>{
          const previous=prior.filter(t=>t.merchant===merchant),recent=later.filter(t=>t.merchant===merchant)
          const d=diff(previous,recent)
          return d?'<div class="proof"><div><b>'+esc(merchant)+'</b><small>'+rupees(summarize(previous).actualSpending)+' → '+rupees(summarize(recent).actualSpending)+'</small></div><b>'+signed(d)+'</b></div>':''
        }).join('')+[...prior,...later].map(t=>row(t)).join('')+'</details>'
    }).join('')+'</div><small>Expand a category to see the merchants and alerts.</small></div>'
}
function lens(prev){
  return '<article class="lens"><div class="bar"><h2>'+icon('star')+' Spending detective</h2><button data-view="Review">All matches</button></div>'+
    '<div class="findings">'+decision()+changes(prev)+'</div>'+
    '</article>'
}

function combinedFamily(){
 if(role!=='Retired')return funds
 const family=demo?reconcile(scenario('Family'),accounts).map(t=>({...t,kind:overrides[t.id]||t.kind})):all.map(t=>({...t,category:t.originalCategory}))
 return finances(classify(family,perRole.Family?.assignments||{},'Family'),month,accounts,'Family',demo,perRole.Family?.plan)
}
function plannerInput(){return {all,accounts,month,role,demo,personal:savedGoals(),book,screen:view}}
function adaptiveSection(context){
  const actualIncome=funds?.total||0
  const incomeCtx=estimateIncomeContext({all,current,accounts,actualIncome,actualSpending:summary.actualSpending,incomeOverride})
  const scaling=suggestScaledLimits({labels:labels(role),used:funds.used,incomeMid:incomeCtx.mid,spending:summary.actualSpending})
  const activeGoals=savedGoals().length?savedGoals():goalEntries(plannerInput())
  const impact=analyzeCashflowImpact({incomeCtx,actualSpending:summary.actualSpending,goals:activeGoals,month})
  return renderAdaptiveCard({incomeCtx,scaling,impact,incomeOverride,showScaleBtn:!demo||!funds.cap||context==='spending',context})
}
function overview(months){
  const s=summary
  const prev=months[months.indexOf(month)+1]
  const salary=current.filter(t=>t.kind==='income'&&t.category==='Salary').reduce((a,t)=>a+t.amount,0)
  const income=demo?salary:s.income
  const report=cashReport(all,accounts,month,false)
  const available=demo?report.remaining:income-s.actualSpending
  const pct=income?(available/income*100).toLocaleString('en-IN',{maximumFractionDigits:1})+'%':'—'
  const tiles=role!=='Salaried'||!demo?[
   ['Available monthly funds',rupees(funds.total)],
   ['After spending',rupees(funds.total-s.actualSpending)],
   [funds.cap?'Household limit left':'Shared expenses',rupees(funds.cap?funds.cap-funds.spent:funds.spent)]
  ]:[[demo?'Monthly salary':'Income recorded',income?rupees(income):'—'],[demo?'Unallocated ('+pct+')':'Income remaining',income?rupees(available):'—'],[demo?'Invested':'Savings rate',demo?rupees(report.sum(report.groups.find(g=>g[0]==='Investments')[1])):pct]]
  const contours=Array.from({length:22},(_,i)=>'<ellipse cx="360" cy="90" rx="'+(63+i*9)+'" ry="'+(30+i*5)+'" transform="rotate(-32 360 90)"/>').join('')
  const tiles2=tilesFor(role,funds,s.actualSpending)
  const lead=tiles2?'<div class="roleLead">'+tiles2.map(([title,value],i)=>'<div><span>'+title+'</span><b>'+rupees(value)+'</b></div>').join('')+'</div>':''
  return (lead||('<div class="hero"><svg class="art" viewBox="0 0 500 220" aria-hidden="true" stroke="white" fill="none">'+contours+'</svg><div id="spendWidget">'+spendingWidget()+'</div><div class="metrics">'+tiles.map(([name,n])=>'<div><small>'+name+'</small><b>'+n+'</b></div>').join('')+'</div></div>'))+
    '<article class="homeBudget"><div class="bar"><h2>'+esc(({'Student':'Campus budget','Self-employed':'Operating costs','Retired':'Living expenses'})[role]||'Household budget')+'</h2><button data-view="Spending">View breakdown</button></div><div class="hline"><b>'+rupees(funds.spent)+' spent</b><span>'+(funds.cap?rupees(funds.cap)+' limit':'No limit set')+'</span></div>'+(funds.cap?'<div class="hbar" '+budgetProgress('Overall budget',funds.spent,funds.cap)+'><i style="width:'+Math.max(0,Math.min(100,100*funds.spent/funds.cap))+'%;background:'+(funds.spent>=funds.cap?'#ee9170':'var(--accent)')+'"></i></div><b class="'+(funds.spent>=funds.cap?'budgetBad':'green')+'">'+(funds.spent>=funds.cap?'Budget Exhausted'+(funds.spent>funds.cap?' · '+rupees(funds.spent-funds.cap)+' over':''):rupees(funds.cap-funds.spent)+' left')+'</b>':'')+'</article>'+
    '<div class="homeActions"><button data-view="Spending">Spending & budgets</button><button data-view="Goals">Goal journeys</button><button data-view="Family">Family & support</button></div>'+
    (role==='Salaried'&&demo?salaryPanel(cashReport(all,accounts,month,cycle),cycle,rupees,esc):role==='Self-employed'?highlights(role,funds,month,all):role==='Retired'?'<article><div class="bar"><h2>Retirement savings</h2><button data-view="Family">View savings & family support</button></div><p>Track recorded withdrawals and support for children or grandchildren.</p></article>':'')+
    (!demo?renderImportActivityCard(getLedgerState())+adaptiveSection('overview'):'')+
    planner(plannerInput())+corpus(all,accounts,month,role,demo)+localBrief()

}
function net(t){
  return t.kind==='spend'&&t.direction==='debit'||t.kind==='refund'&&t.direction==='credit'
}
function included(t){
  if(!drill)return true
  if(drill.week!==undefined)return net(t)&&Math.floor((+t.date.slice(-2)-1)/7)===+drill.week
  if(drill.client)return t.kind==='income'&&t.funding==='Business income'&&t.merchant===drill.client
  if(drill.group)return net(t)&&(!drill.shared||t.owner==='Household')&&(drill.total||axes[drill.dimension](t)===drill.name)
  if(drill.key==='net')return net(t)
  if(drill.key==='debit')return t.direction==='debit'
  return t.kind===drill.key&&t.direction===(drill.key==='refund'?'credit':'debit')
}
function yearView(){
  const periods=[...new Set(all.map(t=>t.date.slice(0,7)))].sort()
  if(!periods.length)return '<article class="year"><h2>Period summary</h2><p>No transactions available yet.</p></article>'
  const stats=periods.map(k=>summarize(all.filter(t=>t.date.startsWith(k))))
  const total=summarize(all),peak=Math.max(...stats.map(s=>s.actualSpending)),low=Math.min(...stats.map(s=>s.actualSpending))
  const highest=periods[stats.findIndex(s=>s.actualSpending===peak)]
  const lowest=periods[stats.findIndex(s=>s.actualSpending===low)]
  const spanLabel=periods.length===1?label(periods[0]).toUpperCase():(label(periods[0])+' – '+label(periods.at(-1))).toUpperCase()
  return renderPeriodAnalyticsCard(all,accounts,{mode:paMode,startDate:paStart,endDate:paEnd,accountFilter:paAccount},rupees)+
    '<article class="year"><small>'+esc(spanLabel)+'</small><h1>'+rupees(total.actualSpending)+'</h1><p>Net spending across '+total.spendCount.toLocaleString('en-IN')+' purchases and withdrawals over '+periods.length+' month'+(periods.length===1?'':'s')+'. Refunds reduce spending in the month they arrive.</p><div class="yrstats">'+[['Monthly average',rupees(total.actualSpending/periods.length)],['Highest · '+label(highest).split(' ')[0],rupees(peak)],['Lowest · '+label(lowest).split(' ')[0],rupees(low)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div><h2>Spending by month</h2><p>Choose a month to review its transactions.</p>'+stats.map((s,i)=>'<button class="yrrow" data-period="'+periods[i]+'"><b>'+label(periods[i]).slice(0,3)+'</b><span><i style="width:'+Math.max(0,100*s.actualSpending/Math.max(1,peak))+'%"></i></span><small>'+s.spendCount+' debits</small><b>'+rupees(s.actualSpending)+'</b></button>').join('')+'</article>'
}
function render(){
 calculate()
 const months=[...new Set(rows.map(t=>t.date.slice(0,7)))].sort().reverse()
 const prev=months[months.indexOf(month)+1]
 const pending=matches.filter(m=>status(m)==='Pending').length
 const isSample=!demo&&rows.length>0&&rows.every(t=>t.source==='Sample CSV')
 const navs=[['Overview','Home','🏠'],['Spending','Spending','📊'],['Goals','Goals','🎯'],['Family','Family','👪'],['Profile','Profile','👤']]
 const active=['Transactions','Review','Year','BudgetSettings'].includes(view)?'Spending':view
 const subnav=active==='Spending'?'<div class="subnav">'+[['Spending','Overview'],['Transactions','Transactions'],['Review','Review '+pending],['Year','Analytics']].map(([v,n])=>`<button data-view="${v}" aria-pressed="${view===v}">${n}</button>`).join('')+'</div>':''
 const settings=()=>panel(funds,role,demo,month,preferences().people,preferences().focus,true)
 const family=()=>['Family','Retired'].includes(role)?(role==='Family'?'<article><h2>Combined family finances</h2><div class="roleLead">'+tilesFor(role,funds,summary.actualSpending).map(([name,value])=>'<div><span>'+esc(name)+'</span><b>'+rupees(value)+'</b></div>').join('')+'</div></article>':'<div class="homeActions"><button data-view="BudgetSettings">Set limits & starting corpus</button></div>')+circle(funds,role,month,book,preferences(),demo,combinedFamily()):'<article><h2>Family overview</h2><p>Choose Family in your financial profile to see consolidated member tracking and shared goals.</p><button id="familySwitch">Open family profile</button></article>'
 const sources=()=>{const rs=listMerchantRules();return '<article class="sources"><div><h2>Alert sources &amp; export</h2><p>'+esc([...new Set(current.map(t=>t.source))].join(' · '))+'</p><div class="actions"><button data-pane="import">Add statement</button><button type="button" id="exportCsv">Export reconciled CSV</button></div>'+(rs.length?'<div class="ruleList"><small>Saved merchant rules ('+rs.length+')</small>'+rs.map(r=>'<span class="ruleChip">'+esc(r.merchant)+' → '+esc(r.category)+' <button type="button" data-del-rule="'+esc(r.merchant)+'" aria-label="Remove rule">×</button></span>').join('')+'</div>':'')+'</div><div><h2>Merchant classifier</h2><div class="samples"><button data-example="UPI SWIGGY BLR">Swiggy</button><button data-example="POS MYNTRA">Myntra</button></div><input id="merchant" aria-label="Merchant description" placeholder="Try UPI SWIGGY BLR"><p id="prediction" aria-live="polite"></p></div></article>'}
 const ledgerView=()=>'<article>'+(drill?'<button id="clear">'+esc(drill.name)+' ×</button>':'')+txFilters()+'<div class="actions"><input id="search" aria-label="Search" placeholder="Search alerts" value="'+esc(search)+'"><select id="filter" aria-label="Type"><option value="">All types</option>'+Object.entries(KIND_LABEL).map(([k,v])=>'<option value="'+k+'" '+(k===filter?'selected':'')+'>'+v+'</option>').join('')+'</select><button type="button" id="exportCsv">Export CSV</button></div><div id="ledger">'+ledger()+'</div></article>'
 const availableSurplus=Math.max(0,(funds?.total||0)-(summary?.actualSpending||0))
 const content=view==='Overview'?overview(months):view==='Spending'?allocation()+(!demo?adaptiveSection('spending'):'')+trend(prev)+renderRecurringCard(all,rupees)+(role==='Student'?highlights(role,funds,month,all):'')+lens(prev)+waterfall().replace('<article','<article id="breakdown"'):view==='Goals'?(demo&&role==='Salaried'?journey(cashReport(all,accounts,month,false),month,rupees):'')+planner(plannerInput())+loanTimeline(rupees,availableSurplus)+adaptiveSection('goals')+(role!=='Family'&&(!demo||savedGoals().length)?personal(demo,funds.spent,month,'Goals'):''):view==='Family'?family():view==='Profile'?personal(demo,funds.spent,month,'Profile')+renderStatementHistoryCard(getLedgerState())+sources()+'<article><button id="reset">Reset edits</button>'+(undo?'<button id="undo">Undo last match</button>':'')+'</article>':view==='BudgetSettings'?'<button data-view="Spending">Back to spending</button>'+settings():view==='Year'?yearView():view==='Review'?review():ledgerView()
 let headingTag=demo?'SYNTHETIC DEMO':isSample?'SYNTHETIC · SAMPLE CSV':'LOCAL STATEMENTS'
 if(authMode==='guest')headingTag='GUEST · '+headingTag+(demo?' (UNAUTHENTICATED)':'')
 const welcomeBar=welcomeMsg&&authMode==='authenticated'?`<div class="welcomeBanner" role="status"><span>${esc(welcomeMsg)}</span><button type="button" id="dismissWelcome" class="authLinkBtn">Dismiss</button></div>`:''
 $('screen').innerHTML=welcomeBar+personal(demo,funds.spent,month,'Overview')+'<div class="bar heading"><div><small>'+headingTag+'</small><h2>'+esc(view==='Overview'?presets[role][0]:view==='BudgetSettings'?'Budget settings':view==='Year'?'Year in review':view)+'</h2></div><select id="month" aria-label="Month">'+months.map(m=>'<option value="'+m+'" '+(m===month?'selected':'')+'>'+label(m)+'</option>').join('')+'</select></div>'+
 '<nav class="appNav" aria-label="Main navigation">'+navs.map(([v,n,i])=>`<button aria-pressed="${active===v}" data-view="${v}"><span aria-hidden="true">${i}</span>${n}</button>`).join('')+'</nav>'+subnav+content
 document.querySelector('footer').textContent=authMode==='guest'?(demo?'Guest synthetic demo (not signed in) · No bank accounts connected.':isSample?'Guest · Synthetic sample CSV · No bank accounts connected. Review all matches before using totals.':'Guest · Synthetic sample only.'):(demo?'Synthetic demo · Signed in as '+authSession.email+' · No bank accounts connected.':isSample?'Synthetic sample CSV · Signed in · No bank accounts connected. Review all matches before relying on them.':'Local statements · Signed in · INR · Check recognised totals before relying on them.')
 $('month').hidden=view==='Year'
  if($('day'))updateDay()
  updateScrollNav()

}
$('screen').onsubmit=e=>{
  if(['boost','memberGoal'].includes(e.target.id)){
   e.preventDefault()
   const input=Object.fromEntries(new FormData(e.target))
   if(e.target.id==='boost'){
    const error=move(book,month,funds,+input.goal,+input.value,input.mode)
    if(error)return alert(error)
   }else{
    if(!input.goal.trim()||+input.saved>+input.target)return alert('Enter a name and a saved amount no greater than the target.')
    book.goals.push({who:input.who,name:input.goal.trim(),saved:+input.saved,target:+input.target,priority:input.priority||'Normal',due:input.due||''})
   }
   render()
   const node=document.querySelector('.support')||document.querySelector('.circle')
   if(node){node.open=true;node.scrollIntoView({block:'nearest'})}
   return
  }
  if(e.target.id!=='budgetForm')return
  e.preventDefault()
  const values=new FormData(e.target)
  plan={limits:labels(role).map((_,i)=>Number(values.get('b'+i))),opening:!values.get('opening')?null:Number(values.get('opening'))}
  render()
}
$('screen').oninput=e=>{
  const t=e.target
  if(t.id==='day')updateDay()
  if(t.id==='gpShare'||t.id==='gpHorizon'){
    const id=t.id
    changePlanner(t)
    const card=t.closest('.goalPlanner')
    if(card)card.outerHTML=planner(plannerInput())
    document.getElementById(id)?.focus({preventScroll:true})
    return
  }
  if(t.id==='extraEmi'||t.id==='loanScenarioExtra'||t.id==='loanScenarioRate'){
    const id=t.id
    changePlan(id,t.value)
    if(id==='extraEmi'){
      const box=t.closest('.journey')
      if(box&&demo&&role==='Salaried')box.outerHTML=journey(cashReport(all,accounts,month,false),month,rupees)
    }else{
      const box=t.closest('.loanScenario')
      const avail=Math.max(0,(funds?.total||0)-(summary?.actualSpending||0))
      if(box)box.outerHTML=loanTimeline(rupees,avail)
    }
    document.getElementById(id)?.focus({preventScroll:true})
    return
  }
  if(t.id==='search'){search=t.value;$('ledger').innerHTML=ledger()}
  if(t.id==='merchant'){
    const p=predict(t.value)
    $('prediction').textContent=p.name?p.label+' · closest example: '+p.name:'No close match. Review manually.'
  }
}
$('screen').onchange=e=>{
  receipt=""
  const t=e.target
  if(t.id==='gpShare'||t.id==='gpHorizon'||t.dataset.gpPriority){
   const id=t.id,key=t.dataset.gpPriority
   changePlanner(t);t.closest('.goalPlanner').outerHTML=planner(plannerInput())
   if(id)document.getElementById(id)?.focus({preventScroll:true})
   else [...document.querySelectorAll('[data-gp-priority]')].find(n=>n.dataset.gpPriority===key)?.focus({preventScroll:true})
   return
  }
  if(['corpusRange','corpusMonth','corpusReview','corpusReduction','corpusShare','corpusPriority'].includes(t.id)){
   const id=t.id
   selectCorpus({[({corpusRange:'crange',corpusMonth:'cmonth',corpusReview:'creview',corpusReduction:'creduction',corpusShare:'cshare',corpusPriority:'cpriority'})[id]]:t.value})
   t.closest('.corpusTrendCard').outerHTML=corpus(all,accounts,month,role,demo)
   document.getElementById(id)?.focus({preventScroll:true})
   return
  }
  if(["avatar","extraEmi","loanScenarioType","loanScenarioYears","loanScenarioPace","loanScenarioExtra","loanScenarioRate"].includes(t.id)){changePlan(t.id,t.value);render();$(t.id).focus({preventScroll:true});return}
  if(t.id==='shareCorpus'){book.show=t.checked;book.month=month;render();return}
  if(t.id==='paMode'||t.id==='paAccount'||t.id==='paStart'||t.id==='paEnd'){
   if(t.id==='paMode')paMode=t.value
   else if(t.id==='paAccount')paAccount=t.value
   else if(t.id==='paStart')paStart=t.value
   else paEnd=t.value
   render();return
  }
  if(t.id==='txAccountFilter'||t.id==='txStartDate'||t.id==='txEndDate'){
   if(t.id==='txAccountFilter')txAccountFilter=t.value
   else if(t.id==='txStartDate')txStartDate=t.value
   else txEndDate=t.value
   drill=null;render();return
  }
  if(t.id==='topic'||t.id==='person'){
   if(t.id==='topic')topic=t.value;else person=t.value
   drill=null;render();return
  }
  if(t.id==='roleQuick'){switchRole(t.value);render();return}
  if(t.dataset.assign){
   const id=t.dataset.row
   const old=document.querySelector('.assignments')?.open
   const y=window.scrollY
   assignments[id]={...assignments[id],[t.dataset.assign]:t.value}
   render()
   if(old&&document.querySelector('.assignments'))document.querySelector('.assignments').open=true
   const field=Array.from(document.querySelectorAll('[data-row]')).find(f=>f.dataset.row===id&&f.dataset.assign===t.dataset.assign)
   if(field){field.closest('details').open=true;field.focus({preventScroll:true});window.scrollTo(0,y)}
   return
  }
  if(t.id==='compareMonths'){
    compareMonths=Number(t.value)
    if(view==='Spending')render();else $('spendWidget').innerHTML=spendingWidget()
    $('compareMonths').focus({preventScroll:true})
    return
  }
  if(t.id==='cycle'){cycle=t.value==='pay';render();document.getElementById('cycle').focus({preventScroll:true})}
  if(t.id==='budgetScope'){budgetScope=t.value;render();return}
  if(t.id==='budgetSort'||t.id==='budgetOrder'){
    if(t.id==='budgetSort')budgetSort=t.value;else budgetOrder=t.value
    try{
      if(authMode==='authenticated'&&authSession?.sub)saveAccountJson(authSession.sub,'budget-prefs',{budgetSort,budgetOrder})
      else{localStorage.setItem('ml-budget-sort',budgetSort);localStorage.setItem('ml-budget-order',budgetOrder)}
    }catch{}
    render();return
  }
  if(t.id==='dimension'){dimension=t.value;render()}
  if(t.id==='filter'){drill=null;filter=t.value;render()}
  if(t.id==='month'){if(role==='Retired'&&t.value!==month)book.show=false;topic=person='';month=t.value;undo=null;drill=null;search=filter=narrative='';revision++;render()}
  if(t.dataset.edit){
    undo=null
    const m=matches.find(m=>m.members.some(x=>x.id===t.dataset.edit))
    if(m)for(const a of m.members) overrides[a.id]=t.value===m.type?m.type:rejectionKind(a)
    overrides[t.dataset.edit]=t.value;save()
  }
}
$('screen').onclick=async e=>{
  const button=e.target.closest('button,[data-part]')
  if(!button)return
  const d=button.dataset
  if(d.sliderTarget&&d.sliderValue!==undefined){
    const targetId=d.sliderTarget,val=d.sliderValue
    if(targetId==='gpShare'||targetId==='gpHorizon'){changePlanner({id:targetId,value:val});render()}
    else{changePlan(targetId,val);render()}
    document.getElementById(targetId)?.focus({preventScroll:true})
    return
  }
  if(button.id==='corpusScenarioReset'){selectCorpus({reset:true});button.closest('.corpusTrendCard').outerHTML=corpus(all,accounts,month,role,demo);document.getElementById('corpusScenarioReset')?.focus({preventScroll:true});return}
  if(d.cmonth||d.cfocus){
   selectCorpus(d)
   button.closest('.corpusTrendCard').outerHTML=corpus(all,accounts,month,role,demo)
   document.querySelector(d.cmonth?'[data-cmonth][aria-pressed=true]':'[data-cfocus][aria-pressed=true]').focus({preventScroll:true})
   return
  }
  if(button.id==='applyScaledBudgets'){
    const incomeCtx=estimateIncomeContext({all,current,accounts,actualIncome:funds?.total||0,actualSpending:summary.actualSpending,incomeOverride})
    if(incomeCtx.isEstimate)return
    const scaling=suggestScaledLimits({labels:labels(role),used:funds.used,incomeMid:incomeCtx.mid,spending:summary.actualSpending})
    plan={...plan,limits:scaling.limits}
    render();return
  }
  if(button.id==='adpApplyIncome'){
    const val=Number($('adpIncomeInput')?.value)
    if(Number.isFinite(val)&&val>0){incomeOverride=Math.round(val);render()}
    return
  }
  if(button.id==='adpClearIncome'){incomeOverride=null;render();return}
  if(button.id==='exportCsv'){
    const csv=buildReconciledCsv(current,accounts,KIND_LABEL)
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'})
    const url=URL.createObjectURL(blob)
    const a=document.createElement('a');a.href=url;a.download=`moneylens-${month}.csv`;a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    return
  }
  if(d.rememberRule){
    const item=all.find(t=>t.id===d.rememberRule)
    if(item&&saveMerchantRule(item.merchant,item.budgetCategory||item.category)){
      button.textContent='Saved ✓'
      button.disabled=true
    }
    return
  }
  if(d.delRule){deleteMerchantRule(d.delRule);render();return}
  if(button.id==='dismissWelcome'){welcomeMsg='';render();return}
  if(button.id==='familySwitch'){switchRole('Family');view='Family';render();return}
  if(button.id==='paClear'){paAccount=paStart=paEnd='';render();return}
  if(d.delStmt){
   if(confirm('Remove this statement and all transactions imported from it? Other statements remain untouched.')){
    removeStatementById(d.delStmt)
   }
   return
  }
  if(button.id==='clearAllFilters'){topic=person=search=filter=txAccountFilter=txStartDate=txEndDate='';drill=null;render();return}
  if(d.give!==undefined){
   const event=book.events[+d.give]
   if(event?.type==='Reserved'&&confirm('Record this reservation as already given in '+label(month)+'? No money will be sent.')){
    event.type='Paid';event.month=month;render();document.querySelector('.support').open=true
   }
   return
  }
  if(d.undoGift!==undefined){book.events.splice(+d.undoGift,1);render();document.querySelector('.support').open=true;return}
  if(d.person||d.topic||d.week!==undefined||d.client){
   topic=d.topic||'';person=d.person||'';filter=search='';view='Transactions'
   drill=d.client?{client:d.client,name:d.client}:d.week!==undefined?{week:d.week,name:'Week '+(+d.week+1)}:null
   render();window.scrollTo(0,0);return
  }
  if(d.view||d.period||d.part!==undefined||d.scope||button.id==='clear')topic=person=''
  if(d.period){if(role==='Retired'&&month!==d.period)book.show=false;month=d.period;undo=null;receipt=filter=search=narrative='';view='Overview';drill=null;revision++;render();window.scrollTo(0,0);return}
  if(button.id==='why'){view='Spending';render();document.getElementById('breakdown')?.scrollIntoView({block:'center'});return}
  receipt=''
  if(button.id==='next'){render();return}
  if(button.id==='back'&&undo){overrides=undo;undo=null;save();return}
  if(button.dataset.example){const field=$('merchant');field.value=d.example;field.dispatchEvent(new Event('input',{bubbles:true}));return}
  if(d.part!==undefined||d.scope||button.id==='clear'){
    if(d.scope)drill={key:d.scope,name:KIND_LABEL[d.scope]||(d.scope==='net'?'True spending':'All debit alerts')}
    else if(d.part!==undefined){const g=budgetGroups.find(g=>String(g.id)===d.part);drill={group:true,name:g?.key||'Combined budget',shared:budgetScope==='Household',total:d.part==='total',dimension}}
    else drill=null
    filter=search='';view='Transactions';render();window.scrollTo(0,0);return
  }
  if(d.view||d.filter){drill=null;view=d.view||'Transactions';filter=d.filter||'';search='';render();window.scrollTo(0,0)}
  if(button.id==='reset'&&confirm('Reset all corrections for this dataset?')){overrides={};undo=null;save()}
  if(button.id==='undo'&&undo){overrides=undo;undo=null;save();return}
  if(d.confirm!==undefined||d.reject!==undefined){
    undo={...overrides}
    const m=matches[d.confirm??d.reject]
    if(view==='Overview'||view==='Spending')receipt=m.members[0].merchant+(d.confirm!==undefined?' · Match confirmed':' · Kept separate')
    for(const t of m.members)overrides[t.id]=d.confirm!==undefined?t.autoKind:rejectionKind(t)
    save()
  }
}

function briefText(){
 const s=summary
 return label(month)+' · '+current.length+' records. Receipts excluding corpus draws '+rupees(funds.total-funds.funds[3])+', corpus withdrawals '+rupees(funds.funds[3])+', spending '+rupees(s.actualSpending)+', refunds counted '+rupees(s.refunds)+'. '+matches.filter(m=>status(m)==='Pending').length+' matches awaiting review. '+comparisonText(compareSpend(all,month,s.actualSpending,1),label,rupees)+'.'
}
function localBrief(){
 return '<article class="brief"><div class="bar"><h2>Monthly summary</h2><button id="localAI">Summarise on device</button></div><p>'+esc(briefText())+'</p><small id="localResult" role="status">Calculated locally · No cloud AI calls</small></article>'
}
document.addEventListener('click',async e=>{
 if(!['localAI','goalAI'].includes(e.target.id))return
 const b=e.target,goal=b.id==='goalAI',box=$(goal?'goalAIResult':'localResult')
 b.disabled=true
 let session
 try{
  if(!globalThis.LanguageModel||await LanguageModel.availability()!=='available'){
    box.textContent='No ready browser model. The calculated summary above stays available without any model downloads.';return
  }
  box.textContent='Drafting on this device…'
  session=await LanguageModel.create()
  const result=await session.prompt(goal?'Rewrite these calculated budgeting scenario facts in up to three short English sentences. Preserve numbers, explicitly say this is an illustration, and add no advice, transactions, investment recommendations, debt actions, predictions or facts. '+goalFacts():'Rewrite the following monthly facts in two short English sentences. Preserve INR amounts, add no advice, predictions or facts. '+briefText())
  box.textContent='On-device draft · Verify against the totals. '+result
 }catch{box.textContent='On-device model unavailable. Use the calculated summary above.'}
 finally{session?.destroy();b.disabled=false}
})
function clearExpiryTimer(){if(expiryTimer){clearTimeout(expiryTimer);expiryTimer=null}}
function scheduleExpiryTimer(){
 clearExpiryTimer()
 if(authMode!=='authenticated'||!authSession)return
 const ms=Math.max(1000,(authSession.exp-Math.floor(Date.now()/1000))*1000)
 expiryTimer=setTimeout(()=>checkSessionExpiry(),Math.min(ms,2147483000))
}
function checkSessionExpiry(){
 if(authMode==='authenticated'&&isSessionExpired(authSession)){
  logout('Your Google session expired. Sign in again to continue.')
  return true
 }
 return false
}
function resetAllState(){
 overrides={};demo=true;rows=DEMO_ALERTS;accounts=DEMO_ACCOUNTS;month='2026-12';view='Overview'
 filter=search=narrative=receipt=topic=person='';busy=false;saved=true
 all=[];matches=[];current=[];summary=undefined;revision=0
 role='Salaried';plan={};assignments={};perRole={};funds=undefined;book=newBook(true)
 dimension='Category';drill=null;undo=null;budgetScope='Household';budgetSort='status';budgetOrder='default';budgetGroups=[]
 compareMonths=1;cycle=false;welcomeMsg='';incomeOverride=null
 latestBatchId='';txAccountFilter='';txStartDate='';txEndDate='';paMode='monthly';paAccount='';paStart='';paEnd=''
 resetPlanner();resetCorpus();resetJourney();resetMerchantRules()
 $('screen').replaceChildren()
}
function renderAccountHeader(){
 const area=$('accountArea');if(!area)return
 if(authMode==='gate'){area.replaceChildren();return}
 if(authMode==='guest'){
  area.innerHTML='<button type="button" id="headerSignIn" class="accountSignInBtn" title="Guest demo · not signed in">Guest · Sign in</button>'
  $('headerSignIn').onclick=()=>{openLoginGate()}
  return
 }
 const u=authSession,gm=gmailStatus(),mins=remainingMinutes(u)
 const init=escHtml((u.name||u.email||'G').slice(0,1).toUpperCase())
 const avatar=u.picture?`<img src="${escHtml(u.picture)}" alt="" referrerpolicy="no-referrer">`:init
 area.innerHTML=`<details class="accountMenu" id="accountMenu"><summary aria-label="Account menu"><span class="accountAvatar">${avatar}</span><span class="accountLabel">${escHtml((u.name||u.email).split(' ')[0])}</span></summary>
 <div class="accountPopover">
  <strong>${escHtml(u.name||'Google user')}</strong>
  <small>${escHtml(u.email)}</small>
  <div class="accountStatusRow"><span>Verified · Google</span><b>${mins}m left</b></div>
  <div class="accountStatusRow"><span>Gmail (optional)</span><b>${gm.connected?'Connected':'Off'}</b></div>
  <button type="button" id="acctProfile" data-pane="profile">Edit profile &amp; goals</button>
  <button type="button" id="acctGmail" data-pane="google">Google &amp; Gmail</button>
  <button type="button" id="acctSwitch">Switch account</button>
  <button type="button" id="acctLogout">Log out</button>
 </div></details>`
 $('acctSwitch').onclick=()=>switchAccount()
 $('acctLogout').onclick=()=>logout()
 $('acctProfile').addEventListener('click',()=>{$('accountMenu')?.removeAttribute('open')})
 $('acctGmail').addEventListener('click',()=>{$('accountMenu')?.removeAttribute('open')})
}
function showAuthGate({notice='',error=''}={}){
 const version=++gateVersion
 authNotice=notice;authError=error;authMode='gate';authSession=null
 document.querySelector('main').hidden=true
 const gate=$('authScreen');gate.hidden=false
 gate.innerHTML=renderLoginScreen({clientId:googleClientId,notice:authNotice,error:authError,origin:location.origin,busy:authBusy})
 renderAccountHeader()
 updateScrollNav()
 const copy=$('authCopyOrigin')
 if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(location.origin);copy.textContent='Copied'}catch{copy.textContent='Select above'}}
 const loadBtn=$('authLoadClient')
 if(loadBtn)loadBtn.onclick=async()=>{
  const st=$('authSetupStatus'),inp=$('authClientId')
  loadBtn.disabled=true;st.textContent='Loading Google Identity Services…'
  try{await configureGoogle(inp.value.trim());showAuthGate({notice:'Google Sign-In loaded. Choose your Google account below.'})}
  catch(err){st.textContent=err.message;inp.value='';loadBtn.disabled=false}
 }
 const clearBtn=$('authClearClient')
 if(clearBtn)clearBtn.onclick=()=>{clearGoogle();showAuthGate({notice:'OAuth client ID cleared.'})}
 const slot=$('gisButtonSlot')
 if(slot&&googleClientId){
  const id=googleClientId
  const load=async()=>{
   const status=$('gisStatus'),retry=$('googleRetry')
   if(retry)retry.hidden=true
   if(status)status.textContent='Loading Google Sign-In…'
   try{
    await configureGoogle(id)
    if(version!==gateVersion||authMode!=='gate')return
    const w=Math.max(220,Math.min(340,(slot.parentElement?.clientWidth||320)-2))
    if(!renderGoogleSignInButton(slot,{
     theme:'outline',
     width:w,
     onCredential:session=>{if(version===gateVersion&&authMode==='gate'){authBusy=false;enterAuthenticated(session)}},
     onError:err=>{if(version===gateVersion&&authMode==='gate'){authBusy=false;showAuthGate({error:err?.message||'Google sign-in failed or was denied.'})}}
    }))throw Error('Google sign-in button unavailable. Retry loading.')
    if(status)status.textContent=''
    if(retry)retry.hidden=true
   }catch(err){
    if(version===gateVersion){
     if(status)status.textContent=err.message
     if(retry)retry.hidden=false
    }
   }
  }
  $('googleRetry').onclick=load
  load()
 }
 const guest=$('enterGuestDemo')
 if(guest)guest.onclick=()=>enterGuest()
}
function openLoginGate(){
 if(authMode==='guest')resetPersonalState()
 resetAllState()
 showAuthGate({notice:'Sign in with Google for an isolated personal workspace, or return to the synthetic demo.'})
}
function enterAuthenticated(session,{isResume=false}={}){
 gateVersion++;resetAllState();clearExpiryTimer();saveAuthSession(session)
 authMode='authenticated';authSession=session;authNotice='';authError=''
 const savedPrefs=loadAccountJson(session.sub,'budget-prefs')
 if(savedPrefs){budgetSort=savedPrefs.budgetSort||'status';budgetOrder=savedPrefs.budgetOrder||'default'}
 loadMerchantRules('authenticated',session.sub)
 const ctx=setAuthContext('authenticated',session)
 role=preferences().role;rows=scenario(role)||DEMO_ALERTS;document.body.dataset.profile=role
 $('authScreen').hidden=true;document.querySelector('main').hidden=false
 scheduleExpiryTimer()
 welcomeMsg=ctx.returning?('Welcome back, '+(preferences().name||session.name||session.email)+'. Your saved profile and goals were restored.'):('Signed in as '+session.email+'. Gmail access remains optional.')
 renderAccountHeader();render();window.scrollTo(0,0)
 if(!ctx.onboardingDone&&!isResume){
  openOnboarding(session,()=>{
   role=preferences().role
   if(demo)rows=scenario(role)||DEMO_ALERTS
   document.body.dataset.profile=role
   welcomeMsg='Profile preferences saved for '+(preferences().name||session.email)+'.'
   renderAccountHeader();render()
  })
 }
}
function enterGuest(){
 gateVersion++;resetAllState();clearExpiryTimer();disconnectGmail();setGuestMode()
 authMode='guest';authSession=null;authNotice='';authError=''
 try{overrides=JSON.parse(localStorage.getItem(storage)||'{}')||{}}catch{}
 try{budgetSort=localStorage.getItem('ml-budget-sort')||'status';budgetOrder=localStorage.getItem('ml-budget-order')||'default'}catch{}
 loadMerchantRules('guest')
 setAuthContext('guest')
 role=preferences().role;rows=scenario(role)||DEMO_ALERTS;document.body.dataset.profile=role
 $('authScreen').hidden=true;document.querySelector('main').hidden=false
 renderAccountHeader();render();window.scrollTo(0,0)
}
function logout(reason='You have been signed out. In-memory statements and tokens were cleared.'){
 signOutGoogle();clearExpiryTimer();clearAuthSession();resetPersonalState();resetAllState()
 showAuthGate({notice:reason})
}
function switchAccount(){
 signOutGoogle();clearExpiryTimer();clearAuthSession();resetPersonalState();resetAllState()
 showAuthGate({notice:'Choose a different Google account to sign in. Previous account data was cleared.'})

}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSessionExpiry()})
window.addEventListener('focus',()=>checkSessionExpiry())
function updateScrollNav(){
  const nav=$('scrollNav'),topBtn=$('scrollTopBtn'),botBtn=$('scrollBottomBtn')
  if(!nav||!topBtn||!botBtn)return
  const doc=document.documentElement
  const maxScroll=Math.max(0,doc.scrollHeight-window.innerHeight)
  const show=authMode!=='gate'&&maxScroll>240
  nav.hidden=!show
  if(!show)return
  const y=window.scrollY||doc.scrollTop||0
  topBtn.disabled=y<80
  botBtn.disabled=y>=maxScroll-80
}
const smoothBehavior=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'
$('scrollTopBtn')?.addEventListener('click',()=>window.scrollTo({top:0,behavior:smoothBehavior()}))
$('scrollBottomBtn')?.addEventListener('click',()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:smoothBehavior()}))
window.addEventListener('scroll',()=>updateScrollNav(),{passive:true})
window.addEventListener('resize',()=>updateScrollNav(),{passive:true})
setup(render,(data,bankList,meta={})=>{
 if(checkSessionExpiry()||authMode==='gate')return
 if(authMode==='guest'&&data&&!data.every(t=>t.source==='Sample CSV'))return
 const wasDemo=demo
 if(meta.removedIds?.length){
  for(const rid of meta.removedIds){delete overrides[rid];delete assignments[rid]}
 }
 if(!data||demo){assignments={};plan={};perRole={};book=newBook(!data)}
 topic=person=''
 demo=!data;rows=data||scenario(role)||DEMO_ALERTS;accounts=bankList||DEMO_ACCOUNTS
 latestBatchId=meta.latestBatchId||''
 const validMonths=[...new Set(rows.map(t=>t.date.slice(0,7)))].sort()
 if(meta.action==='delete'&&validMonths.includes(month)){/* keep selected month when possible */}
 else month=validMonths.at(-1)||'2026-12'
 if(demo||wasDemo)overrides={}
 if(demo&&authMode==='guest')try{overrides=JSON.parse(localStorage.getItem(storage)||'{}')||{}}catch{}
 const notice=consumeImportNotice()
 if(notice)welcomeMsg=notice
 filter=search=receipt=narrative='';undo=drill=null;compareMonths=1;revision++
 if(meta.action!=='delete')view='Overview'
 render()
},{
 onSwitchAccount:switchAccount,
 onLogout:()=>logout(),
 onOpenLogin:openLoginGate,
 isExpired:()=>checkSessionExpiry(),
 onExpired:()=>logout('Your Google session expired. Sign in again to continue.')
})
const initialAuth=restoreAuthState()
if(initialAuth.mode==='authenticated'&&initialAuth.session)enterAuthenticated(initialAuth.session,{isResume:true})
else if(initialAuth.mode==='guest')enterGuest()
else showAuthGate({notice:initialAuth.reason})
