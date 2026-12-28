import {localModelHint} from './ai-insights.js'
let character='Family',extra=0,loanScenarioType='home',loanScenarioYears=25,loanScenarioPace=100
export function resetJourney(){character='Family';extra=0;loanScenarioType='home';loanScenarioYears=25;loanScenarioPace=100}
export function getLoanScenarioState(){return {type:loanScenarioType,years:loanScenarioYears,pace:loanScenarioPace}}
export function changePlan(field,value){
 if(field==='avatar')character=value
 if(field==='extraEmi')extra=Number(value)
 if(field==='loanScenarioType'){loanScenarioType=value==='other'?'other':'home';loanScenarioYears=loanScenarioType==='home'?25:5}
 if(field==='loanScenarioYears')loanScenarioYears=Number(value)
 if(field==='loanScenarioPace')loanScenarioPace=Number(value)
}
function sampleBalances(report,month){
 const m=+month.slice(-2), date=i=>new Date(2026,i-1,1).toLocaleDateString('en-IN',{month:'short',year:'numeric'})
 const amount=k=>report.sum(report.groups.find(([name])=>name===k)[1])
 const emi=amount('EMI'), invest=amount('Investments'), deposit=amount('Savings')
 const debt=[240000],home=[80000],reserve=[44000]
 for(let i=1;i<=m;i++){
   debt.push(debt.at(-1)-(i===m?emi:7200)+1600-i*25+(i===9?15000:0))
   home.push(home.at(-1)+(i===m?invest:6500+500*(i%3)))
   reserve.push(reserve.at(-1)+(i===m?deposit:5000)-(i===12?12000:0))
 }
 return {debt,home,reserve,emi,invest,deposit}
}
export function sampleJourneyGoals(report,month){
 const m=+month.slice(-2), {debt,home,reserve}=sampleBalances(report,month)
 return [
  {name:'Emergency fund',kind:'Build savings',target:150000,done:reserve[m],due:'2027-12',priority:'High'},
  {name:'Debt-free',kind:'Reduce debt',target:240000,done:debt[m],due:'2029-06',priority:'Normal'},
  {name:'Home deposit',kind:'Build savings',target:300000,done:home[m],due:'2028-09',priority:'Normal'}
 ]
}
export function journey(report,month,f){
 const m=+month.slice(-2), date=i=>new Date(2026,i-1,1).toLocaleDateString('en-IN',{month:'short',year:'numeric'})
 const {debt,home,reserve,emi,invest,deposit}=sampleBalances(report,month)
 const net=(a,i)=> (a[i]-a[Math.max(0,i-3)])/Math.min(3,i)
 const payoff=Math.ceil(debt[m]/(-net(debt,m)+extra))
 function track(name,a,total,target,color,details,loan=false){
  const value=a[m], done=loan?total-value:value, gap=total-done
  const pace=(loan?-1:1)*(value-a[m-1]), span=Math.min(3,m)
  const avg=(loan?-1:1)*(value-a[m-span])/span
  const pct=Math.round(done/total*100)
  const opening=loan?0:a[0]
  const project=amount=>{
    const left=amount-done
    if(loan)return m+Math.ceil(left/(avg+extra))
    if(a!==home||!extra)return m+Math.ceil(left/avg)
    const reduced=avg-extra
    return m+(left<=reduced*payoff?Math.ceil(left/reduced):payoff+Math.ceil((left-reduced*payoff)/avg))
  }
  const eta=project(total),base=m+Math.ceil(gap/avg)
  const prior=m>1?m-1+Math.ceil((loan?a[m-1]:total-a[m-1])/((loan?-1:1)*net(a,m-1))):null
  const rows=[25,50,75,100].map(percent=>{
    const n=total*percent/100
    const due=Math.max(1,Math.ceil(target*(n-opening)/(total-opening)))
    const hit=a.findIndex(v=>(loan?total-v:v)>=n)
    const reached=hit>=0
    const when=reached?Math.max(1,hit):project(n)
    const label=hit===0?'At start':reached?'Reached':'Expected'
    return `<li class="${reached?'reached':''}"><b>${percent}%</b><span>${date(due)}</span><span>${date(when)}<small>${label}${hit>0&&done<n?' · since dipped':''}</small></span></li>`
  }).join('')
  const timeline=`<div class="schedule">
   <div class="bar"><b>Tracking began</b><b>Jan 2026</b></div>
   <small>Starting progress · ${f(opening)}</small>
   <div class="bar today"><b>${date(m)}</b><b>${pct}% complete</b></div>
   <div class="columns"><span>Goal</span><span>Original plan</span><span>Actual / ETA</span></div>
   <ol>${rows}</ol>
   ${prior?'<div class="bar"><span>Last month’s forecast</span><b>'+date(prior)+'</b></div>':''}
   ${extra&&a!==reserve?'<div class="bar"><span>At current EMI</span><b>'+date(base)+'</b></div><b class="shift">With extra EMI · '+Math.abs(eta-base)+' mo '+(eta>base?'later':eta<base?'earlier':'change')+'</b>':''}
  </div>`
  const planned=100*(1-(loan?total:total-a[0])*(1-m/target)/total)
  const history=a.slice(-6),low=Math.min(...history),high=Math.max(...history)
  const points=history.map((v,i)=>[5+i*146/(history.length-1),38-31*(v-low)/(high-low||1)])
  const ink=pace<0?'var(--backward)':color
  return `<section style="--tone:${color}"><div class="bar"><strong>${name}</strong><b style="color:var(--tone)">${pct}% ${loan?'paid off':'funded'}</b></div>
  <div class="pathrow"><div><strong>${f(gap)}</strong><small>${loan?'debt outstanding':'still needed'}</small></div>
  <svg viewBox="0 0 156 44" role="img" aria-label="${loan?'Debt':'Savings'} balance history"><polyline fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round" points="${points.join(' ')}"/>${points.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" fill="${ink}" r="4"><title>${date(m-history.length+i+1)} · ${f(history[i])}</title></circle>`).join('')}</svg></div>
  <b style="color:${ink}">${loan?(pace>0?'↓ Debt fell':'↑ Debt rose'):(pace>0?'↑ Closer by':'↓ Further away by')} ${f(Math.abs(pace))}</b> <small>vs ${date(m-1)}</small>
  ${goalPath(name,pct,Math.round((done-pace)/total*100),planned)}
  <small>${f(done)} of ${f(total)} · Plan ${Math.round(planned)}%</small>
  <div class="arrival">Target <b>${date(target)}</b> <br>Forecast <b>${eta?date(eta):'No progress'}</b> · ${!eta?'Paused':eta===target?'On time':Math.abs(eta-target)+' mo '+(eta>target?'late':'early')}</div>
  ${timeline}
  <details><summary>Monthly changes</summary><p>${details}</p>${history.map((v,i)=>`<div class="bar">${date(m-history.length+i+1)}<b>${f(v)}</b></div>`).join('')}</details></section>`
 }
 return `<article class="journey"><div class="bar"><h2>Debt & goals</h2><small>${date(m)} · Sample plan</small></div>
 <p>Of ${f(report.base)} in salary, ${f(invest)} went to investments, ${f(deposit)} to savings and ${f(emi)} to the loan.</p>
 <div class="planOptions"><label>Show my journey as <select id="avatar">${['Woman','Man','Family'].map(v=>`<option ${character===v?'selected':''}>${v}</option>`).join('')}</select></label>
 <label>Monthly EMI scenario <select id="extraEmi">${[0,1000,2000,3000].map(v=>`<option value="${v}" ${extra===v?'selected':''}>${f(emi+v)} ${v?'(+'+f(v)+')':'(current)'}</option>`).join('')}</select></label>
 <small>${extra?'From '+date(m+1)+', '+f(extra)+' per month moves from home savings to loan principal until payoff.':'Try a higher EMI to see how redirecting home savings affects both dates.'} Emergency savings stay separate.</small></div>
 <div class="paths">${track('Debt-free',debt,240000,42,'var(--accent)',f(emi)+' EMI includes '+f(1600-m*25)+' interest and '+f(emi-1600+m*25)+' principal.'+(m===9?' New borrowing of ₹15,000 increased debt.':''),true)}
 ${track('Home deposit',home,300000,33,'var(--house)',f(invest)+' invested this month. This tracks contributions only.')}
 ${track('Emergency fund',reserve,150000,24,'var(--reserve)',f(deposit)+' deposited.'+(m===12?' A ₹12,000 withdrawal reduced the balance.':''))}</div>
 <small>Filled dots show milestones reached. Original dates assume steady progress from January. The character shows your progress. Each coin represents 5% of the goal. Lines show up to six monthly balances. The vertical mark shows planned progress. Forecasts use the average net change over the last ${Math.min(m,3)} month${m===1?'':'s'} with no future returns assumed. Loan splits, withdrawals and targets are illustrative.</small></article>`
}

const destinations={
 'Home deposit':`<path fill="#ffc977" d="M5 20 23 5l18 15v23H5Z"/><path fill="#ff8962" d="M32 11V4h6v13M1 21 23 2l22 19-4 4L23 10 5 25Z"/><path fill="#fff7de" d="M11 43V28h10v15M27 26h8v9h-8Z"/>`,
 'Emergency fund':`<path fill="#75ded2" d="M23 2Q32 8 42 9C42 29 38 36 23 44 8 36 4 29 4 9Q14 8 23 2Z"/><path stroke="white" stroke-width="6" d="M23 14v17M15 22h16"/>`,
 'Debt-free':`<path stroke="#153947" stroke-width="8" d="M12 24V14a11 11 0 0 1 22 0"/><path stroke="#b0e8de" stroke-width="4" d="M12 24V14a11 11 0 0 1 22 0"/><rect x="5" y="19" width="36" height="24" rx="6" fill="#63d7a6"/><path stroke-width="3.5" d="m15 31 6 5 10-11"/>`
}
destinations['Home loan']=destinations['Home deposit']
destinations['Other loan']=destinations['Debt-free']

// Independent synthetic principal-only loan illustration. No real loan values are altered.
export function loanScenario(type='home',years=25,pace=100){
 const home=type!=='other',min=home?20:1,max=home?30:10
 const term=Math.max(min,Math.min(max,Math.round(Number(years)|| (home?25:5))))
 const speed=[80,100,120].includes(Number(pace))?Number(pace):100
 const months=term*12,principal=home?5000000:240000
 const elapsed=12,principalPerMonth=principal/months
 const paid=Math.min(principal,principalPerMonth*elapsed)
 const remain=Math.max(0,principal-paid),projected=elapsed+Math.ceil(Math.max(0,remain/(principalPerMonth*speed/100))-1e-9)
 const monthLabel=n=>new Date(Date.UTC(2026,n,1)).toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'})
 return {type:home?'home':'other',term,min,max,speed,months,principal,elapsed,paid,remain,progress:paid/principal*100,principalPerMonth,projected,
  start:monthLabel(0),snapshot:monthLabel(elapsed),originalDue:monthLabel(months),
  projectedDue:projected>max*12?'Beyond '+max+'-year model':projected<min*12?'Before '+min+'-year model':monthLabel(projected),
  milestones:[25,50,75,100].map(pct=>({pct,date:monthLabel(Math.ceil(months*pct/100)),reached:paid>=principal*pct/100}))}
}
export function loanTimeline(f){
 const s=loanScenario(loanScenarioType,loanScenarioYears,loanScenarioPace)
 const name=s.type==='home'?'Home loan':'Other loan'
 const delta=s.projected-s.months
 const opts=(values,selected)=>values.map(v=>`<option value="${v}" ${v===selected?'selected':''}>${v}</option>`).join('')
 const pct=Math.min(100,Math.round(s.progress))
 return `<article class="journey loanScenario"><div class="bar"><h2>Long-term loan journey</h2><small>Illustrative · not linked to transactions</small></div>
 <p>Explore a fictional principal-only loan with milestone dates, without changing any of your actual loans.</p>
 <div class="planOptions"><label>Loan type<select id="loanScenarioType"><option value="home" ${s.type==='home'?'selected':''}>Home loan</option><option value="other" ${s.type==='other'?'selected':''}>Other loan</option></select></label>
 <label>Original term (years)<select id="loanScenarioYears">${opts(Array.from({length:s.max-s.min+1},(_,i)=>s.min+i),s.term)}</select></label>
 <label>Future principal pace (%)<select id="loanScenarioPace">${opts([80,100,120],s.speed)}</select></label></div>
 <div class="paths"><section style="--tone:var(--accent)"><div class="bar"><strong>${name}</strong><b>${pct}% principal repaid</b></div>
 <div class="pathrow"><div><strong>${f(Math.round(s.remain))}</strong><small>Illustrative outstanding principal of ${f(s.principal)}</small></div></div>
 ${goalPath(name,pct,Math.round(s.progress*(s.elapsed-1)/s.elapsed),pct)}
 <div class="arrival">Original completion <b>${s.originalDue}</b><br>Scenario completion <b>${s.projectedDue}</b><small> ${delta===0?'On original schedule':Math.abs(delta)+' months '+(delta>0?'later':'earlier')}</small></div>
 <div class="schedule"><div class="bar"><b>Tracking started</b><b>${s.start}</b></div><div class="bar today"><b>Illustration snapshot</b><b>${s.snapshot}</b></div>
 <div class="columns"><span>Paid</span><span>Planned milestone</span><span>Status</span></div><ol>${s.milestones.map(m=>`<li class="${m.reached?'reached':''}"><b>${m.pct}%</b><span>${m.date}</span><span>${m.reached?'Reached':'Planned'}</span></li>`).join('')}</ol>
 </div><small>Illustrative monthly principal: ${f(Math.round(s.principalPerMonth))}. No interest, fees, taxes, lender rules or real payments are modeled. Home-loan terms: 20–30 years; other loan terms: 1–10 years. Projections outside the range are labelled, never silently capped.</small></section></div><div class="gp-ai"><div class="gp-aiRow"><button type="button" id="loanAI" class="aiActionBtn">Generate AI Insights</button><small class="aiHint">${localModelHint()}</small></div><div id="loanAIResult" class="aiOutput" role="status" aria-live="polite"></div></div></article>`
}
function goalPath(name,pct,previous,planned){
 const x=n=>34+1.85*n
 const coins=Array.from({length:Math.floor(pct/5)},(_,i)=>{
   const col=[1,0,1,2,1][i%5]
   const height=Math.floor(i/5)*(col===1?3:1)+(col===1?i%5/2:0)
   return `<g transform="translate(${10+col*13} ${73-height*4})"><rect width="15" height="5" rx="2" fill="#f4a926" stroke="#99570b"/><ellipse cx="7.5" cy="1" rx="7" ry="1.8" fill="#ffe892" stroke="#b87716" stroke-width=".7"/></g>`
 }).join('')
 return `<svg class="goalPath" viewBox="0 0 300 99" role="img" aria-label="${name} progress from ${previous}% to ${pct}%, planned ${Math.round(planned)}%"><title>${name} · ${pct}% complete · Each coin represents five percentage points</title>
 <path d="M0 79Q36 48 99 69T207 61Q269 29 300 65V84H0Z" fill="var(--tone)" opacity=".09"/>
 <path d="M34 83H219" stroke="var(--tone)" stroke-opacity=".27" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 10"/>
 <path d="M34 83H${x(pct)}" stroke="var(--tone)" stroke-width="6" stroke-linecap="round"/>
 <path d="M${x(planned)} 77v14" stroke="var(--ink)" stroke-width="2.4"/>
 <g stroke="#163949" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none" transform="translate(252 38)">${destinations[name]}</g>
 ${[25,50,75,100].map(n=>`<circle cx="${x(n)}" cy="83" r="4" stroke="var(--tone)" stroke-width="2" fill="${n<=pct?'var(--tone)':'var(--card)'}"/>`).join('')}
 ${coins}
 <g transform="translate(${x(pct)} 0)"><g class="walker" style="--step:${x(previous)-x(pct)}px">
 <circle cy="83" r="5" stroke="var(--card)" stroke-width="2" fill="var(--tone)"/>
 <g transform="translate(0 74) scale(${previous>pct?-1:1} 1)" stroke-linejoin="round" stroke-linecap="round">
 ${character==='Family'?person(-17,1,true)+person(17,1,false)+person(0,.65,false,true):person(0,1.18,character==='Woman')}
 </g></g></g></svg>`
}
function person(x,size,woman,child=false){
 return `<g transform="translate(${x} 0) scale(${size})" stroke="#17374a" stroke-width="1.6">
 <path d="M-3-17 -5-3h4M3-17 5-3h4" stroke-width="4" fill="none"/>
 ${woman?'<path fill="#432d42" d="M-10-24Q-14-50 0-50T10-24Z"/>':''}
 <path d="M-5-28 -10-18M5-28 10-18" fill="none" stroke="#bc724c" stroke-width="4"/>
 <path d="${woman?'M-5-31H5L9-12H-9Z':'M-6-31H6L7-15H-7Z'}" fill="${child?'#ffc447':woman?'#f97b77':'#43bcbb'}"/>
 <circle cy="-39" r="8.3" fill="#f5b782"/>
 <path d="M-8-40Q-8-51 3-48Q11-47 8-38L3-44Q0-40-8-40" fill="#432d42"/>
 <path d="M-3-38v.5M3-38v.5M-2-35q2 2 4 0" fill="none" stroke-width="1.1"/>
 </g>`
}
