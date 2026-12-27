import {labels,presets,category,suggestIncome,monthName,bar} from './profiles.js'
export const roles=['Salaried','Retired','Homemaker','Family','Self-employed','Student']
export const objectives=['Household budget','Retirement corpus','Family support','Healthcare','Credit cards','Debt reduction','Savings & investments','Education','Travel','Custom goal']
const sources=['Pension','Interest','Family support','Corpus withdrawal','Salary','Business income','Allowance','Other receipts']
export const buckets=['Groceries','Medicines','Utilities','Domestic help','Shopping','Transport','Housing','Other']
const example=[12000,5000,3000,5000,6000,4000,0,0]
const sum=a=>Math.round(a.reduce((n,x)=>n+x,0)*100)/100
const clean=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=n=>'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2})
const list=(a,v)=>[...new Set([...a,v])].map(x=>`<option value="${clean(x)}" ${x===v?'selected':''}>${clean(x)}</option>`).join('')
export function scenario(role){
 if(role==='Salaried')return null
 const a=[]
 for(let m=1;m<=12;m++){
  let i=0
  function add(day,name,amount,category,accountId='icici',who='Me',forWhom='Household',owner='Household'){
   if(!amount)return
   const id='hh-'+role+'-'+m+'-'+(++i)
   a.push({id,date:'2026-'+String(m).padStart(2,'0')+'-'+String(day).padStart(2,'0'),time:'10:00',merchant:name,amount:Math.abs(amount),direction:amount>0?'credit':'debit',accountId,category,channel:accountId==='regalia'?'Card':'Bank',source:'Sample statement',reference:id,who,forWhom,owner})
  }
  const d=m===12?0:(m%5-2)*350
  if(role==='Retired'){
   add(1,'Monthly pension',25000,'Pension')
   add(3,'Deposit interest',8000,'Interest')
   add(5,'Family contribution',15000,'Family support')
   add(9,'Retirement savings draw',m%3===0?5000:2000,'Corpus withdrawal')
  }else if(role==='Family'){
   add(1,'Monthly payroll',62000,'Salary')
   add(3,'Salary credit',38000+d,'Salary','axis','Spouse')
   add(4,'Consulting receipts',18000,'Business income','axis','Sibling')
   add(6,'Support for parent',-3000,'Family support','axis','Sibling','Parent')
   a.at(-1).purpose='Gift'
   add(6,'Support received',3000,'Family support','icici','Parent','Parent')
   add(7,'School fees',-6500,'School','axis','Spouse','Child')
   add(13,'Parent care visit',-2400,'Parent care','icici','Sibling','Parent')
   a.at(-1).purpose='Gift'
   add(21,'Family outing',-1850-d,'Family outings','axis','Spouse')

  }else if(role==='Homemaker'){
   add(1,'Household contribution',45000,'Family support')
   add(2,'Nandini dairy',-1480,'Milk & dairy')
   add(4,'Vegetable market',-1150-d,'Vegetables')
   add(6,'School bus',-3200,'School')
   add(8,'Housekeeping',-4800,'Domestic help')
   add(10,'BigBasket staples',-4500,'Groceries','regalia')
   add(14,'Electricity',-2100-d,'Utilities')
   add(17,'Home supplies',-2400,'Home supplies')
   add(20,'Fresh produce',-960,'Vegetables')
   add(23,'Groceries',-3670+d,'Groceries')
   add(25,'Card bill',-4500,'Card payments')
   add(26,'Payment received',4500,'Card payments','regalia')
   continue
  }else if(role==='Self-employed'){
   add(1,'Lotus Design',35000+d*6,'Business income')
   add(3,'Studio rent',-9000,'Workspace')
   add(5,'Software subscription',-1800,'Software')
   add(10,'Print supplies',-6100-d,'Supplies')
   add(13,'Client travel',-1800+d,'Travel')
   add(15,'River Studio',23000+d,'Business income')
   add(17,'Design contractor',-7200,'Contractors')
   add(23,'Internet service',-1250,'Phone & internet')
   add(26,'Campaign',-2400,'Advertising')
   continue
  }else{
   add(1,'Monthly allowance',12000,'Allowance')
   add(2,'Hostel room',-4000,'Room & rent')
   add(4,'Campus café',-720-d,'Meals')
   add(8,'Metro pass',-1300,'Travel')
   add(10,'Course books',-1100,'Books & courses')
   add(12,'Music subscription',-119,'Subscriptions')
   add(15,'Canteen',-1180,'Meals')
   add(21,'Mobile data',-349,'Data & phone')
   add(24,'Movie night',-380,'Social')
   add(27,'Café with friends',-480,'Meals')
   continue
  }
  add(5,'BigBasket',-4500-d,'Groceries','regalia','Family member')
  add(7,'Local market',-6000,'Groceries')
  add(9,'Pharmacy',-6200+d,'Medicines','regalia','Family member','Parent')
  add(10,'Electricity',-2400-d,'Utilities')
  add(12,'Domestic help',-5000,'Domestic help')
  add(14,'Household supplies',-7500-d,'Shopping')
  add(16,'Cabs & metro',-3000,'Transport')
  add(17,'Personal purchases',-7400,'Shopping','regalia','Me','Me','Personal')
  add(25,'Card bill',-18100,'Card payments')
  add(26,'Payment received',18100,'Card payments','regalia')
  if(role==='Family')for(const t of a.slice(-10)){
   if(t.who==='Family member')t.who='Spouse'
   if(t.merchant==='Pharmacy'){t.who='Me';t.purpose='Gift'}
  }
 }
 return a
}
function source(t){
 return t.funding||sources.find(s=>s.toLowerCase()===t.category.toLowerCase())||suggestIncome(t)
}
function bucket(t){
 return t.budgetCategory||({'Health':'Medicines','Bills & utilities':'Utilities',__proto__:null}[t.category])||(buckets.includes(t.category)?t.category:'Other')
}
export function classify(rows,edits,r="Salaried"){
 const byId=new Map(rows.map(t=>[t.id,t]))
 return rows.map(t=>{
  const parent=t.kind==='refund'?byId.get(t.linkedIds?.[0]):null
  const base=parent?{...parent,...edits[parent.id]}:t
  const budgetCategory=category({...base,budgetCategory:edits[t.id]?.budgetCategory||base.budgetCategory},r)
  return {...t,profile:r,originalCategory:t.category,category:['spend','refund'].includes(t.kind)?budgetCategory:t.category,funding:source(t),purpose:base.purpose||'Shared expense',who:base.who||'Me',owner:base.owner||'Household',forWhom:base.forWhom||'Household',...edits[t.id],budgetCategory}
 })
}
export function fields(t,people){
 const choices=['Me','Spouse','Sibling','Child','Grandchild',...people.split(',').map(v=>v.trim()).filter(Boolean),'Family member','Parent']
 const field=(title,k,values,val)=>`<label>${title}<select data-assign="${k}" data-row="${clean(t.id)}">${t.profile==='Self-employed'&&k==='owner'?list(values,val).replace('>Household</option>','>Operating costs</option>'):list(values,val)}</select></label>`
 if(t.kind==='internal_transfer'&&t.direction==='debit'&&['Family','Retired'].includes(t.profile))return field('Sent by','who',choices,t.who)+field('Recipient','forWhom',['Household',...choices],t.forWhom)+field('Purpose','purpose',['Own transfer','Gift','Reimbursable'],t.purpose)
 if(t.kind==='income')return field('Source of funds','funding',sources,source(t))+field('Received by','who',choices,t.who)
 if(!['spend','refund'].includes(t.kind))return ''
 return '<div class="entry">'+field('Paid by','who',choices,t.who)+field('For','forWhom',['Household',...choices],t.forWhom)+field(t.profile==='Self-employed'?'Business or personal':'Budget','owner',['Household','Personal',...choices],t.owner)+field('Budget category','budgetCategory',labels(t.profile),t.budgetCategory)+field('Purpose','purpose',['Shared expense','Personal expense','Gift','Reimbursable'],t.purpose)+'</div>'
}
export function finances(all,month,accounts,role,demo,settings={}){
 const buckets=labels(role)
 const current=all.filter(t=>t.date.startsWith(month))
 const income=current.filter(t=>t.kind==='income')
 const funds=sources.map(s=>sum(income.filter(t=>source(t)===s).map(t=>t.amount)))
 const signed=t=>t.kind==='spend'?t.amount:-t.amount
 const net=current.filter(t=>['spend','refund'].includes(t.kind))
 const shared=net.filter(t=>t.owner==='Household')
 const card=shared.filter(t=>accounts.find(a=>a.id===t.accountId)?.type==='credit_card')
 const used=buckets.map(k=>sum(shared.filter(t=>bucket(t)===k).map(signed)))
 const limits=settings.limits||(!demo?buckets.map(()=>0):presets[role][3])
 const cap=sum(limits),spent=sum(used),total=sum(funds)
 const opening=settings.opening??(demo&&role==='Retired'?1800000:null)
 const draws=all.filter(t=>t.date.slice(0,7)<=month&&t.kind==='income'&&source(t)==='Corpus withdrawal')
 const drawn=sum(draws.map(t=>t.amount))
 const periods=[...new Set(all.map(t=>t.date.slice(0,7)).filter(k=>k<=month))].sort()
 const amounts=new Map()
 for(const t of draws){const k=t.date.slice(0,7);amounts.set(k,(amounts.get(k)||0)+t.amount)}
 let running=opening
 const history=periods.map(k=>{const draw=amounts.get(k)||0;running-=draw;return {month:k,value:running,draw}})
 return {transfers:current.filter(t=>t.kind==='internal_transfer'&&t.direction==='debit'),history,receipts:income,funds,total,spent,cap,limits,used,card,cardNet:sum(card.map(signed)),net,other:sum(net.filter(t=>t.owner!=='Household').map(signed)),opening,drawn,remaining:opening===null?null:opening-drawn,draws}
}
export function panel(x,role,demo,month,people,objectivesChosen,settingsOnly=false){
 const buckets=labels(role)
 const {funds,total,spent,cap,limits,used,cardNet,net,other,opening,drawn,remaining,draws}=x
 const difference=Math.round((cap-spent)*100)/100
 const line=(a,b)=>`<div class="hline"><span>${a}</span><b>${b}</b></div>`
 const meter=(v,l)=>`<div class="hbar"><i style="width:${Math.max(0,Math.min(100,l?100*v/l:0))}%;background:${v>l?'var(--hot)':'var(--accent)'}"></i></div>`
 const input=(title,id,n)=>`<label>${title}<input type="number" min="0" step="0.01" max="999999999999" name="${id}" value="${n??''}" placeholder="Not set"></label>`
 const priority=objectivesChosen.includes('Healthcare')
 const subject=({'Self-employed':'Operating costs',Student:'Campus budget',Retired:'Living expenses',Homemaker:'Home budget'})[role]||'Household'
 const h=`<div><small>${subject.toUpperCase()} · ${month}</small><h2>${fmt(spent)} ${cap?'of '+fmt(cap):'spent'}</h2>
 ${cap?meter(spent,cap)+'<b class="'+(difference<0?'excess':'')+'">'+fmt(Math.abs(difference))+(difference<0?' over budget':' left')+'</b>':'<small>Set category limits to track a monthly budget.</small>'}
 ${buckets.map((k,i)=>({k,i})).sort((a,b)=>priority?Number(b.i===1)-Number(a.i===1):0).map(({k,i})=>limits[i]||used[i]?`<div class="${limits[i]&&used[i]>limits[i]?'excess':''}">${line(k,fmt(used[i])+' / '+(limits[i]?fmt(limits[i]):'No limit'))}${limits[i]?meter(used[i],limits[i]):''}</div>`:'').join('')}
 <small>Zero means no category limit. All shared expenses still count toward the combined limit.</small></div>`
 const cash=`<div><small>AVAILABLE MONTHLY FUNDS</small><h2>${fmt(total)}</h2>
 ${funds.map((v,i)=>v?line(sources[i],fmt(v)):'').join('')}
 ${line(subject,fmt(spent))}${line('Other budgets',fmt(other))}
 ${line('After recorded spending',fmt(total-spent-other))}
 <small>Includes any corpus draw. This comparison uses purchases, not bank or card balances.</small>
</div>`
 return `<article class="family"><div class="bar"><h2>${settingsOnly?'Budget limits & assignments':role==='Retired'?'Retirement & household':role==='Student'?'Student budget':role==='Self-employed'?'Business receipts & household':'Household budget'}</h2><small>${demo?'Sample plan':'Statement session'} · ${role}</small></div>
 <details class="editplan" ${settingsOnly?'open':''}><summary>${role==='Retired'?'Set limits & starting corpus':'Set category limits'}</summary>
 <form class="entry" id="budgetForm">${buckets.map((k,i)=>input(k,'b'+i,limits[i])).join('')}${role==='Retired'?input('Corpus before first record','opening',opening):''}<button class="primary">Apply plan</button>
 <small class="wide">Monthly limits apply to every month in this view. Plan and assignments reset on refresh. Amounts in INR.</small></form></details>
 ${settingsOnly?'':'<div class="housegrid">'+(role==='Retired'?cash+h:h+cash)+'</div>'}
 ${byPayer(net)}<details class="assignments" ${objectivesChosen.includes('Credit cards')?'open':''}><summary>Assign expenses & income <b>${role==='Student'?'Card spend':role==='Self-employed'?'Business card spend':'Shared card spend'} · ${fmt(cardNet)}</b></summary>
 <p>Set who paid, who benefited and which budget to charge. ${role==='Self-employed'?'Unassigned purchases start in operating costs. Move personal purchases out.':'Unassigned expenses start in Household.'} Confirm matches in Review to exclude card payments and duplicates. Refunds inherit linked purchase details.</p>
 ${net.concat(x.receipts||[],['Family','Retired'].includes(role)?x.transfers:[]).map(t=>`<details><summary><span>${clean(t.merchant)}<small>${clean(t.date)} · ${clean(t.kind==='income'?source(t)+' · '+t.who:t.who+' → '+t.forWhom+' · '+t.owner)} · ${clean(t.channel)}</small></span><b>${t.direction==='debit'?'−':'+'}${fmt(t.amount)}</b></summary>${fields(t,people)}</details>`).join('')||'No entries'}</details></article>`
}

function byPayer(net){
 const totals=new Map()
 for(const t of net){
  const p=totals.get(t.who)||[0,0]
  p[t.owner==='Household'?0:1]+=t.kind==='refund'?-t.amount:t.amount
  totals.set(t.who,p)
 }
 if(!totals.size)return ''
 return `<details class="payGroup"><summary>Who paid? · ${totals.size} payer${totals.size===1?'':'s'}</summary>
 <div class="payRow"><small>Payer</small><small>Household</small><small>Other budgets</small></div>
 ${[...totals].map(([who,[shared,other]])=>`<div class="payRow"><b>${clean(who)}</b><span>${fmt(shared)}</span><span>${fmt(other)}</span></div>`).join('')}
 <small>Net purchases after refunds. Unassigned payers default to Me.</small></details>`
}
