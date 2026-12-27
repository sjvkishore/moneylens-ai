import {cashReport} from './flow.js'
import {money,monthName,total,signed} from './profiles.js'
const round=n=>Math.round(n*100)/100
const sum=items=>total(items,t=>t.amount)
const short=m=>monthName(m).split(' ')[0].slice(0,3)
export function historyFor(all,accounts,end,sample,count=12){
 const [year,month]=end.split('-').map(Number)
 return Array.from({length:count},(_,i)=>{
  const m=new Date(Date.UTC(year,month+i-count,1)).toISOString().slice(0,7)
  const rows=all.filter(t=>t.date.startsWith(m))
  if(!rows.length)return {m,empty:true}
  if(sample){
   const r=cashReport(all,accounts,m,false)
   const part=name=>sum(r.groups.find(([k])=>k===name)[1])
   const invest=part('Investments'),save=part('Savings')
   return {m,spend:round(r.allocated-invest-save),invest,save,left:round(r.netCash),salary:r.base,remaining:round(r.remaining),credits:round(r.netCash-r.remaining),funds:round(r.netCash+r.allocated)}
  }
  const funds=sum(rows.filter(t=>t.kind==='income'))
  const expenses=rows.filter(t=>t.kind==='spend'||t.kind==='refund')
  const tagged=(t,k)=>t.budgetCategory===k||(!['Investments','Savings'].includes(t.budgetCategory)&&t.originalCategory===k)
  const invest=total(expenses.filter(t=>tagged(t,'Investments')),signed)
  const save=total(expenses.filter(t=>tagged(t,'Savings')),signed)
  const spend=round(total(expenses,signed)-save-invest)
  return {m,funds,spend,invest,save,left:round(funds-spend-invest-save)}
 })
}

const colors={balance:'#48b9eb',idealBalance:'#2ab89a',spend:'#e99b53',idealSpend:'#79b3f3',left:'#79b3f3',invest:'#2ab89a',save:'#a99af4',retained:'#48b9eb',allocated:'#a99af4'}
const labels={balance:'Actual carry-forward',idealBalance:'Ideal carry-forward before allocation',left:'Monthly net surplus',spend:'Actual spending',idealSpend:'Ideal spending',invest:'Investments',save:'Savings',retained:'Cash retained after allocation',allocated:'Scenario goal contributions'}
const signedMoney=n=>n<0?'−'+money(-n):money(n)
const changeMoney=n=>(n>0?'+':'')+signedMoney(n)
const monthIndex=m=>Number(m.slice(0,4))*12+Number(m.slice(5,7))-1
export function rollingHistory(all,accounts,end,sample){
 const months=[...new Set(all.map(t=>t.date.slice(0,7)))].filter(m=>m<=end).sort()
 if(!months.length)return []
 const count=monthIndex(end)-monthIndex(months[0])+1
 let running=0,missing=0
 return historyFor(all,accounts,end,sample,count).map(d=>{
  if(d.empty){missing++;return {...d,missing}}
  const opening=running
  running=round(running+d.left)
  return {...d,opening,balance:running,missing}
 })
}
const avg=(rows,k)=>rows.length?round(rows.reduce((n,d)=>n+d[k],0)/rows.length):0
const delta=(a,b,k)=>round(avg(b,k)-avg(a,k))
const period=rows=>rows.length===1?monthName(rows[0].m):monthName(rows[0].m)+' – '+monthName(rows.at(-1).m)
function trendText(ds,k){
 const half=Math.min(3,Math.floor(ds.length/2))
 if(!half)return 'More history is needed to compare periods.'
 const a=ds.slice(-half*2,-half),b=ds.slice(-half)
 if([...a,...b].some(d=>d.empty))return 'Comparison unavailable because records are missing.'
 const d=delta(a,b,k)
 return (half===1?'Latest month vs previous month':'Latest '+half+'-month average vs prior '+half)+' · '+(d===0?'No change':(d>0?'Up ':'Down ')+money(Math.abs(d)))
}
function chart(ds,series,selected,kind){
 const vals=ds.flatMap(d=>d.empty?[]:series.map(k=>d[k]))
 const max=Math.max(0,...vals),min=Math.min(0,...vals)
 const unit=Math.pow(10,Math.floor(Math.log10(Math.max(1,max-min)))-1)
 const high=Math.ceil(max/unit)*unit||unit,low=Math.floor(min/unit)*unit,spread=high-low
 const W=640,H=230,L=76,R=18,T=18,B=34
 const x=i=>L+(W-L-R)*(ds.length===1?.5:i/(ds.length-1))
 const y=v=>T+(high-v)*(H-T-B)/spread
 const axisLabel=v=>Math.abs(v)>=100000?(v/100000).toLocaleString('en-IN',{maximumFractionDigits:1})+'L':Math.abs(v)>=1000?(v/1000).toLocaleString('en-IN',{maximumFractionDigits:1})+'k':String(Math.round(v))
 const sel=ds.findIndex(d=>d.m===selected)
 const ticks=Array.from({length:5},(_,i)=>high-spread*i/4)
 const grid=ticks.map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${axisLabel(v)}</text>`).join('')
 const paths=series.map(k=>{
  let drawing=false
  const path=ds.map((d,i)=>{if(d.empty){drawing=false;return ''}const cmd=drawing?'L':'M';drawing=true;return cmd+x(i)+' '+y(d[k])}).join(' ')
  const dots=ds.map((d,i)=>d.empty?'':`<circle cx="${x(i)}" cy="${y(d[k])}" r="${i===sel?6:3.5}" fill="${colors[k]}" stroke="var(--card)" stroke-width="1.5"><title>${monthName(d.m)} · ${labels[k]} · ${signedMoney(d[k])}</title></circle>`).join('')
  return `<path d="${path}" fill="none" stroke="${colors[k]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" ${['left','idealBalance','idealSpend'].includes(k)?'stroke-dasharray="5 4"':''}/>${dots}`
 }).join('')
 return `<div class="rt-chart" aria-label="${kind}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${kind}, rupees by month"><g class="rt-label">${grid}${ds.map((d,i)=>`<text x="${x(i)}" y="${H-8}" text-anchor="middle">${short(d.m)}</text>`).join('')}</g>${sel>=0?`<line x1="${x(sel)}" x2="${x(sel)}" y1="${T}" y2="${H-B}" stroke="var(--muted)" stroke-dasharray="3 4"/>`:''}${low<0?`<line x1="${L}" x2="${W-R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)"/>`:''}${paths}</svg></div>`
}
let selected='',context='',range=12,review='balance',reduction=10,share=50,priority='none'
export function resetCorpus(){selected='';context='';range=12;review='balance';reduction=10;share=50;priority='none'}
const priorities={none:'Choose a priority',emergency:'Emergency fund',debt:'Debt reduction',goal:'Goal corpus'}
export function idealHistory(data,reducePercent,allocatePercent){
 let extra=0,allocated=0
 return data.map(d=>{
  if(d.empty)return {...d}
  const saving=round(Math.max(0,d.spend)*reducePercent/100)
  const idealSpend=round(d.spend-saving)
  extra=round(extra+saving)
  const idealBalance=round(d.balance+extra)
  const idealFlow=round(d.left+saving)
  const available=Math.max(0,Math.min(idealFlow,idealBalance-allocated))
  const contribution=round(available*allocatePercent/100)
  allocated=round(allocated+contribution)
  return {...d,idealSpend,idealBalance,idealFlow,extra,allocated,contribution,retained:round(idealBalance-allocated)}
 })
}
function menu(id,label,options,value){
 return '<label>'+label+' <select id="'+id+'" aria-label="'+label+'">'+options.map(([v,k])=>'<option value="'+v+'" '+(String(v)===String(value)?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'
}

const choices={balance:'Review accumulated surplus',spend:'Review spending patterns',goal:'Review goal contributions'}
export function corpus(all,accounts,end,role,demo){
 const id=[end,role,demo].join('/')
 if(context!==id){selected=end;context=id}
 const sample=demo&&role==='Salaried'
 const history=rollingHistory(all,accounts,end,sample)
 if(!history.length)return '<article class="corpusTrendCard"><h2>Rolling Corpus & Allocation Trends</h2><p>No transactions recorded for this period.</p></article>'
 const available=Math.min(history.length,12)
 const options=[...new Set([3,6,9,12].filter(n=>n<=available).concat(available))].sort((a,b)=>a-b)
 const window=options.includes(range)?range:available
 const data=idealHistory(history.slice(-window),reduction,share)
 const known=data.filter(d=>!d.empty)
 if(!known.length)return '<article class="corpusTrendCard"><h2>Rolling Corpus & Allocation Trends</h2><p>No transactions recorded in the last 12 months.</p></article>'
 const d=known.find(v=>v.m===selected)||known.at(-1)
 selected=d.m
 const latest=known.at(-1),earliest=known[0],draw=known.filter(v=>v.left<0),net=round(known.reduce((n,v)=>n+v.left,0))
 const rangeText=period(data)
 const last=latest
 const potential=idealHistory(history.slice(-window),reduction,share).filter(v=>!v.empty).at(-1)?.allocated||0
 const stats=keys=>keys.map(k=>`<div><small><i style="background:${colors[k]}"></i>${labels[k]}</small><b>${signedMoney(d[k])}</b></div>`).join('')
 const legend=keys=>`<div class="rt-legend">${keys.map(k=>`<span><i style="background:${colors[k]}"></i>${labels[k]}</span>`).join('')}</div>`
 const spendHigh=known.reduce((a,b)=>a.spend>b.spend?a:b)
 const details={
  balance:`<p>${changeMoney(net)} net cash flow during this window. ${draw.length?draw.length+' month'+(draw.length===1?' had':'s had')+' a shortfall, reducing the recorded carry-forward balance.':'Every recorded month in this window had non-negative net cash flow.'} Reconcile the carry-forward amount with your statement balance and any missing entries.</p><button data-view="Transactions">Check transaction records</button>`,
  spend:`<p>${trendText(data,'spend')}. Peak spending was ${money(spendHigh.spend)} in ${monthName(spendHigh.m)}. Open spending to inspect the categories and compare actuals with budgets.</p><button data-view="Spending">Review spending breakdown</button>`,
  goal:`<p>${trendText(data,'invest')}. Savings: ${trendText(data,'save')}. The chart shows recorded contributions. A contribution counts toward a particular goal only if confirmed in goal tracking.</p><button data-view="Goals">Review goal progress</button>`
 }
 return `<article class="corpusTrendCard rt-card"><div class="bar"><div><h2>Rolling Corpus & Allocation Trends</h2><small>${rangeText} · ${known.length} of ${window} months recorded</small></div><label class="rt-range">Period <select id="corpusRange" aria-label="Rolling period">${options.map(n=>`<option value="${n}" ${window===n?'selected':''}>Last ${n} ${n===1?'month':'months'}</option>`).join('')}</select></label></div>
 <section class="rt-scenario">
 <div class="bar"><div><h3>Set your ideal scenario</h3><small>Illustrative comparison using recorded income and contributions</small></div><button type="button" id="corpusScenarioReset">Reset example</button></div>
 <div class="rt-scenario-grid">
 ${menu('corpusReduction','Spending reduction',[0,5,10,15,20,25,30].map(n=>[n,n+'%'+(n===10?' (example)':'')]),reduction)}
 ${menu('corpusPriority','Goal priority',Object.entries(priorities),priority)}
 ${menu('corpusShare','Surplus share',[0,10,25,50,75,100].map(n=>[n,n+'%'+(n===50?' (example)':'')]),share)}
 </div>
 <small>Choose the priority yourself. Percentages are adjustable examples. The surplus share applies to positive monthly ideal surplus. Keep essential expenses in mind. No money or goal balances are changed.</small></section>
 <div class="rt-charts rt-three"><section class="rt-panel"><div class="bar"><h3>Surplus carried forward</h3><small>Actual vs ideal</small></div><div class="rt-compare"><div><small>Actual recorded</small><strong>${signedMoney(last.balance)}</strong></div><div><small>Ideal before extra allocation</small><strong class="green">${signedMoney(last.idealBalance)}</strong></div></div><span class="green">+${money(last.extra)} difference over selected period</span>${legend(['balance','idealBalance'])}${chart(data,['balance','idealBalance'],d.m,'Surplus actual versus ideal')}<small>The ideal line adds hypothetical spending reductions to recorded carry-forward. Both start from the same opening balance.</small></section>
 <section class="rt-panel"><div class="bar"><h3>Spending trends</h3><small>Actual vs ideal</small></div><div class="rt-compare"><div><small>Actual monthly average</small><strong>${signedMoney(avg(known,'spend'))}</strong></div><div><small>Ideal monthly average</small><strong class="green">${signedMoney(avg(known,'idealSpend'))}</strong></div></div>${legend(['spend','idealSpend'])}${chart(data,['spend','idealSpend'],d.m,'Spending actual versus ideal')}<small>${trendText(data,'spend')}. Scenario difference ${money(last.extra)} over the selected period.</small>${sample?'<p class="ct-insight">Cash-flow spending includes bank debits, credit card repayments, EMI and family support. The Home spending figure measures reconciled purchases, so the two totals use different definitions.</p>':''}<small>Use Inspect a month below for exact monthly values.</small></section>
 <section class="rt-panel rt-goal-chart"><div class="bar"><h3>Combined surplus & goal opportunity</h3><small>Ideal scenario · no transfer</small></div><div class="rt-compare"><div><small>Cash retained if allocated</small><strong>${signedMoney(last.retained)}</strong></div><div><small>${priority==='none'?'Unassigned potential':priorities[priority]+' contributions'}</small><strong class="green">${money(priority==='none'?potential:last.allocated)}</strong></div></div>${legend(['idealBalance','retained','allocated'])}${chart(data,['idealBalance','retained','allocated'],d.m,'Ideal surplus and hypothetical goal contributions')}<small>${priority==='none'?'The unassigned line shows potential contributions under this scenario. Select a priority to label that amount for a goal.':'Scenario earmarks '+share+'% of positive monthly ideal surplus for '+priorities[priority]+'. It is deducted from retained cash to avoid double counting.'} No investment growth or interest is assumed.</small><details><summary>Recorded investments and savings history</summary>${legend(['invest','save'])}${chart(data,['invest','save'],d.m,'Recorded contributions')}<small>These amounts are recorded separately from the hypothetical extra allocation.</small></details></section></div>
 <label class="rt-month-label">Inspect a month <select id="corpusMonth" aria-label="Inspect month">${known.map(v=>`<option value="${v.m}" ${v.m===d.m?'selected':''}>${monthName(v.m)}</option>`).join('')}</select></label>
 <section class="ct-detail"><div class="bar"><b>${monthName(d.m)} cash flow</b><span>Recorded funds ${money(d.funds)}</span></div><div class="ct-values">${stats(['spend','invest','save','left'])}</div>
 <div class="rt-scenario-month"><small>Ideal spending ${signedMoney(d.idealSpend)} · Hypothetical saving ${money(d.spend-d.idealSpend)} · Potential goal allocation ${money(d.contribution)}</small></div><div class="rt-equation"><div><small>Opening carry-forward</small><b>${signedMoney(d.opening)}</b></div><span>+</span><div><small>Monthly net cash</small><b>${signedMoney(d.left)}</b></div><span>=</span><div><small>Closing carry-forward</small><b>${signedMoney(d.balance)}</b></div></div>
 ${sample?`<small>Unallocated salary ${signedMoney(d.remaining)} + other credits ${signedMoney(d.credits)} = monthly net cash ${signedMoney(d.left)}.</small>`:''}</section>
 <section class="rt-review"><h3>Suggested review</h3><p>Choose what you want to understand. Review the figures before making changes to your budget or goals.</p><label>Review focus <select id="corpusReview" aria-label="Review focus">${Object.entries(choices).map(([v,k])=>`<option value="${v}" ${v===review?'selected':''}>${k}</option>`).join('')}</select></label><div class="rt-review-result">${details[review]}</div></section>
 ${latest.missing?'<p class="ct-insight">Some months are missing. The carry-forward total includes only recorded months and may differ from actual cash held.</p>':''}
 <details><summary>How the trends are calculated</summary><p>Recorded surplus equals incoming funds minus spending, investment contributions and savings deposits. The carry-forward figure is the sum of the recorded monthly surplus or shortfall since the first available month; it is an estimate, not a confirmed bank balance. ${sample?'The demo uses synthetic salary cash allocations, with card repayments counted instead of card purchases.':'Imported records use identified income and purchase/refund categories, so contributions or cash movements may be missing.'} Missing months are shown as gaps. Investments and savings are recorded contributions, not market values or verified goal allocations.</p></details></article>`
}
export function selectCorpus({cmonth,crange,creview,creduction,cshare,cpriority,reset}){
 if(reset){reduction=10;share=50;priority='none'}
 if(creduction!==undefined&&[0,5,10,15,20,25,30].includes(Number(creduction)))reduction=Number(creduction)
 if(cshare!==undefined&&[0,10,25,50,75,100].includes(Number(cshare)))share=Number(cshare)
 if(cpriority&&priorities[cpriority])priority=cpriority
 if(cmonth)selected=cmonth
 if(crange)range=Number(crange)
 if(creview&&choices[creview])review=creview
}
