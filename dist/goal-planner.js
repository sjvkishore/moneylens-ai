import {rollingHistory} from './corpus.js'
import {sampleJourneyGoals} from './journey.js'
import {cashReport} from './flow.js'
import {money,monthName,esc} from './profiles.js'
import {renderSlider,renderBeforeAfter} from './sliders.js'
const round=n=>Math.round(n*100)/100
const idx=m=>Number(m.slice(0,4))*12+Number(m.slice(5,7))-1
const add=(m,n)=>{const a=idx(m)+n;return String(Math.floor(a/12)).padStart(4,'0')+'-'+String(a%12+1).padStart(2,'0')}
const validMonth=m=>typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)
const order={High:0,Normal:1,Low:2}
const examples={
 Student:[['Course fees',12000,3500,6,'High'],['Laptop savings',45000,12000,18,'Normal'],['Emergency savings',10000,4000,12,'Normal']],
 Homemaker:[['School expenses',50000,18000,6,'High'],['Household emergency reserve',75000,30000,12,'Normal'],['Family trip',60000,15000,18,'Low']],
 Retired:[['Healthcare reserve',120000,72000,12,'High'],['Grandchild education',100000,35000,24,'Normal']],
 'Self-employed':[['Business reserve',150000,60000,12,'High'],['Equipment savings',80000,20000,12,'Normal'],['Emergency fund',100000,45000,18,'Normal']]
}
const glyph=g=>g.kind==='Reduce debt'?'🔓':/emergency|reserve|health/i.test(g.name)?'🛡️':/home|house/i.test(g.name)?'🏠':/school|education|college|course/i.test(g.name)?'🎓':/laptop|equipment/i.test(g.name)?'💻':'🎯'
export function goalEntries({all,accounts,month,role,demo,personal,book}){
 const family=role==='Family'||role==='Retired'
 const members=family?(book?.goals||[]).flatMap((g,i)=>{
  if(role==='Retired'&&!['Child','Grandchild'].includes(g.who))return []
  const events=(book.events||[]).filter(e=>e.id===i&&e.month<=month)
  const paid=events.filter(e=>e.type==='Paid').reduce((a,e)=>a+e.amount,0)
  const reserved=events.filter(e=>e.type==='Reserved').reduce((a,e)=>a+e.amount,0)
  return [{...g,kind:'Build savings',name:g.who+' · '+g.name,done:g.saved+paid,reserved,id:'family-'+i,source:demo?'Sample family goal':'Family goal'}]
 }):[]
 let own=role==='Family'?[]:(personal||[]).map((g,i)=>({...g,id:'personal-'+i,source:'Saved goal'}))
 if(!own.length&&demo&&role==='Salaried'){
  own=sampleJourneyGoals(cashReport(all,accounts,month,false),month).map((g,i)=>({...g,id:'sample-'+i,source:'Sample journey'}))
 }else if(!own.length&&demo&&examples[role]){
  own=examples[role].map(([name,target,done,n,priority],i)=>({name,target,done,kind:'Build savings',due:add(month,n),priority,id:'sample-'+i,source:'Illustrative profile goal'}))
 }
 return own.concat(members).filter(g=>['Build savings','Reduce debt','Preserve balance'].includes(g.kind)).map(g=>{
  const target=Math.max(0,Number(g.target)||0),done=Math.max(0,Number(g.done)||0),reserved=Math.max(0,Number(g.reserved)||0)
  const gap=Math.max(0,Math.ceil(g.kind==='Reduce debt'?done:target-done-reserved))
  return {...g,target,done,reserved,gap,due:validMonth(g.due)?g.due:'',priority:Object.hasOwn(order,g.priority)?g.priority:'Normal'}
 }).filter(g=>g.target>0)
}
export function cashBasis(all,accounts,month,role,demo){
 const data=rollingHistory(all,accounts,month,demo&&role==='Salaried').slice(-3)
 return data.map(d=>{
  if(d.empty)return d
  const withdrawals=all.filter(t=>t.date.startsWith(d.m)&&t.kind==='income'&&t.funding==='Corpus withdrawal').reduce((n,t)=>n+t.amount,0)
  return {...d,free:round(d.left-withdrawals),withdrawals}
 })
}
export function buildPlan(goals,monthly,base,horizon=12){
 const budget=Math.max(0,Math.floor(monthly)),remaining=goals.map(g=>Math.max(0,Math.ceil(g.gap)))
 const completion=goals.map(g=>g.gap===0?'Complete':null),rows=[]
 for(let n=1;n<=horizon;n++){
  const month=add(base,n),parts=goals.map(()=>0),rank=goals.map((g,i)=>i).sort((a,b)=>order[goals[a].priority]-order[goals[b].priority]||(goals[a].due||'9999-12').localeCompare(goals[b].due||'9999-12')||a-b)
  let left=budget
  const give=(i,amount)=>{const v=Math.min(Math.max(0,amount),remaining[i],left);parts[i]+=v;remaining[i]-=v;left-=v;if(!remaining[i]&&!completion[i])completion[i]=month}
  // First cover each deadline's estimated monthly requirement in priority order.
  for(const i of rank){
   const due=goals[i].due||add(base,12)
   give(i,Math.ceil(remaining[i]/Math.max(1,idx(due)-idx(month)+1)))
  }
  // Any remainder can close gaps sooner, by the same user-selected priority.
  for(const i of rank)give(i,remaining[i])
  rows.push({month,parts,left,remaining:[...remaining]})
 }
 return {budget,rows,completion}
}
let ctx='',share=50,overrides={},periods=12,scenarioFacts=''
export function resetPlanner(){ctx='';share=50;overrides={};periods=12;scenarioFacts=''}
export function goalFacts(){return scenarioFacts}
const options=(list,value)=>list.map(v=>'<option value="'+esc(v)+'" '+(String(v)===String(value)?'selected':'')+'>'+esc(v)+'</option>').join('')
export function planner(input){
 const {all,accounts,month,role,demo,screen}=input
 const key=role+'|'+demo+'|'+month
 if(ctx!==key){ctx=key;overrides={};share=demo?50:50}
 const entries=goalEntries(input)
 const goals=entries.map(g=>({...g,priority:overrides[g.id]||g.priority}))
 const recent=cashBasis(all,accounts,month,role,demo),known=recent.filter(d=>!d.empty)
 const continuous=known.length===recent.length&&known.length>0
 const latest=known.at(-1),avg=known.length?round(known.reduce((n,d)=>n+d.free,0)/known.length):0
 const conservative=continuous?Math.max(0,Math.min(latest.free,avg)):0
 const monthly=Math.floor(conservative*share/100)
 const p=buildPlan(goals,monthly,month,periods),first=p.rows[0]
 // Baseline comparison (default 50% share, 12-month horizon)
 const baseShare=50,basePeriods=12
 const baseMonthly=Math.floor(conservative*baseShare/100)
 const basePlan=buildPlan(goals,baseMonthly,month,basePeriods)
 const baseCovered=basePlan.completion.filter(Boolean).length
 const totalGoalGap=goals.reduce((s,g)=>s+g.gap,0)
 // Smart suggestion: affordable share that covers open gaps over horizon without exceeding 60% of surplus
 const neededMonthly=totalGoalGap>0?Math.ceil(totalGoalGap/Math.max(1,periods)):0
 const suggestedShare=conservative>0&&neededMonthly>0?Math.min(60,Math.max(10,Math.round((neededMonthly/conservative)*20)*5)):(conservative>0?30:null)
 const actualGoals=goals.filter(g=>g.source==='Saved goal'||g.source==='Family goal').length
 const previous=recent.at(-2)
 const delta=latest&&!previous?.empty&&previous?round(latest.free-previous.free):null
 const trend=delta===null?'More consecutive history is needed for a direction.':delta===0?'Monthly surplus held steady.':'Monthly surplus '+(delta>0?'rose':'fell')+' by '+money(Math.abs(delta))+' versus the preceding month.'
 const assigned=first.parts.reduce((a,b)=>a+b,0)
 const horizonCovered=p.completion.filter(Boolean).length
 const dueMissed=goals.filter((g,i)=>g.due&&g.due<=p.rows.at(-1).month&&p.completion[i]!=='Complete'&&(!p.completion[i]||p.completion[i]>g.due)).length
 const colors=['#43c9aa','#7db8f9','#c1a6f6','#edb96d','#f596a6']
 const segments=goals.map((g,i)=>({name:g.name,value:first.parts[i],color:colors[i%colors.length]})).concat({name:'Unassigned',value:first.left,color:'#69798b'}).filter(g=>g.value>0)
 const allocation=monthly&&segments.length?'<div class="gp-allocation" role="img" aria-label="Next month scenario allocation">'+segments.map(g=>'<i style="width:'+100*g.value/monthly+'%;background:'+g.color+'"></i>').join('')+'</div><div class="gp-legend">'+segments.map(g=>'<span><i style="background:'+g.color+'"></i>'+esc(g.name)+' · '+money(g.value)+'</span>').join('')+'</div>':''
 scenarioFacts='Illustrative scenario, not a recommendation. '+trend+' Recorded average surplus INR '+avg+'. Scenario monthly allocation INR '+monthly+'. Next month assigned INR '+assigned+', unassigned INR '+first.left+'. '+horizonCovered+' of '+goals.length+' tracked goals covered within '+periods+' months. '+dueMissed+' goals with deadlines within the horizon are not covered by their deadlines.'
 const sourceText=actualGoals?'Uses saved goals and any explicitly labelled examples.':demo?'Illustrative goals from the current demo profile.':'No saved eligible goals yet.'
 const row=(r)=>'<tr><th>'+monthName(r.month)+'</th>'+r.parts.map(v=>'<td>'+money(v)+'</td>').join('')+'<td>'+money(r.left)+'</td></tr>'
 let endText=known.length?'Average recorded surplus '+money(avg)+' across '+known.length+' month'+(known.length===1?'':'s')+'. Latest month '+money(latest.free)+'.':'No recorded surplus history.'
 if(!continuous)endText+=' Incomplete months prevent a usable planning estimate.'
 if(known.some(d=>d.withdrawals))endText+=' Retirement corpus withdrawals are excluded from the planning amount.'
 const goalCard=(g,i)=>{
  const due=g.due?monthName(g.due):'Not set'
  const eta=p.completion[i]==='Complete'?'Already covered':p.completion[i]?monthName(p.completion[i]):'Beyond '+periods+'-month scenario'
  const remaining=p.rows.at(-1).remaining[i]
  const progress=g.gap===0?100:Math.max(0,Math.min(100,Math.round((1-g.gap/Math.max(g.target,g.gap))*100)))
  return '<section class="gp-goal"><div class="bar"><b>'+glyph(g)+' '+esc(g.name)+'</b><small>'+esc(g.source)+'</small></div><div class="gp-progress" role="progressbar" aria-label="'+esc(g.name)+' progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+progress+'"><i style="width:'+progress+'%"></i></div><div class="bar"><small>'+progress+'% complete</small><small>Target amount '+money(g.target)+'</small></div><div class="bar"><small>'+money(g.gap)+' left'+(g.reserved?' · '+money(g.reserved)+' already reserved':'')+'</small><small>Target '+esc(due)+'</small></div><div class="gp-split"><div><small>Next month scenario</small><strong>'+money(first.parts[i])+'</strong></div><div><small>Estimated completion</small><b>'+esc(eta)+'</b></div></div><label>Priority <select data-gp-priority="'+esc(g.id)+'" aria-label="Priority for '+esc(g.name)+'">'+options(['High','Normal','Low'],g.priority)+'</select></label><small>'+(remaining?money(remaining)+' still to cover at scenario end.':'Gap fully covered in this scenario.')+'</small></section>'
 }
 return '<article class="goalPlanner"><div class="bar"><div><h2>'+(screen==='Goals'?'Goal progress & planning':'Goal planning insights')+'</h2><small>Budget-based allocation scenario · '+esc(sourceText)+'</small></div>'+(screen==='Goals'?(role==='Family'?'<button data-view="Family">Manage family goals</button>':'<button data-pane="goals">Manage personal goals</button>'+(role==='Retired'?'<button data-view="Family">Family &amp; support</button>':'')):'<button data-view="Goals">View goals</button>')+'</div>'+
 '<div class="gp-stats"><div><small>Recent surplus estimate</small><strong>'+money(avg)+'</strong></div><div><small>Scenario amount available per month</small><strong class="green">'+money(monthly)+'</strong></div><div><small>Unallocated next month</small><strong>'+money(first.left)+'</strong></div></div><p>'+esc(endText)+'</p>'+
 '<div class="gp-trend"><b>Surplus & goal outlook</b><p>'+esc(trend)+' '+(goals.length?esc(horizonCovered+' of '+goals.length+' goals covered within '+periods+' months. '+dueMissed+' projected to miss a target date within this horizon.'):'Add a goal to estimate its timeline.')+'</p></div>'+
 '<div class="gp-controls">'+
 renderSlider({
  id:'gpShare',
  label:'Share of surplus estimate',
  value:share,min:0,max:100,step:5,
  valueText:share+'% ('+money(monthly)+'/mo)',
  minLabel:'0%',maxLabel:'100%',
  hint:'Adjust how much of your conservative monthly surplus to model toward goals.',
  suggestedValue:suggestedShare,
  suggestedLabel:suggestedShare!==null?suggestedShare+'% ('+money(Math.floor(conservative*suggestedShare/100))+'/mo · keeps buffer)':'',
  ariaLabel:'Goal planning share'
 })+
 renderSlider({
  id:'gpHorizon',
  label:'Scenario horizon',
  value:periods,min:1,max:12,step:1,
  valueText:periods+' month'+(periods===1?'':'s'),
  minLabel:'1 mo',maxLabel:'12 mo',
  hint:'Projection window starting next month.',
  ariaLabel:'Goal planning horizon'
 })+
 '</div>'+
 renderBeforeAfter({
  title:'Live before vs. after comparison',
  subtitle:'Compared with 50% share · 12-month default',
  items:[
   {label:'Monthly allocation',before:money(baseMonthly),after:money(monthly),delta:monthly===baseMonthly?'Same as default':(monthly>baseMonthly?'+':'−')+money(Math.abs(monthly-baseMonthly))+'/mo',deltaTone:monthly>baseMonthly?'good':monthly<baseMonthly?'bad':''},
   {label:'Goals covered in window',before:baseCovered+'/'+goals.length,after:horizonCovered+'/'+goals.length,delta:horizonCovered===baseCovered?'No change':(horizonCovered>baseCovered?'+':'')+(horizonCovered-baseCovered)+' goal'+(Math.abs(horizonCovered-baseCovered)===1?'':'s'),deltaTone:horizonCovered>baseCovered?'good':horizonCovered<baseCovered?'bad':''},
   {label:'Unallocated buffer',before:money(basePlan.rows[0]?.left||0),after:money(first.left),delta:first.left===(basePlan.rows[0]?.left||0)?'Same buffer':(first.left>(basePlan.rows[0]?.left||0)?'+':'−')+money(Math.abs(first.left-(basePlan.rows[0]?.left||0)))+'/mo buffer'}
  ]
 })+
 (!goals.length?'<p>Add a savings, reserve or debt reduction tracking goal with a target amount and current balance to see a budget scenario.</p>'+(role==='Family'?'<button data-view="Family">Add family goals</button>':'<button data-pane="goals">Add goal</button>')+'':allocation+'<div class="gp-goals">'+goals.map(goalCard).join('')+'</div><details><summary>Monthly allocation breakdown · '+monthName(first.month)+' – '+monthName(p.rows.at(-1).month)+'</summary><div class="gp-table"><table><thead><tr><th>Month</th>'+goals.map(g=>'<th>'+esc(g.name)+'</th>').join('')+'<th>Unassigned</th></tr></thead><tbody>'+p.rows.map(row).join('')+'</tbody></table></div></details>')+
 '<details><summary>How this scenario works</summary><p>The estimate uses the smaller of latest and average recorded surplus over up to three months, excluding corpus withdrawals. It is based on available records, not a verified bank balance; check incomplete statements, essential bills and irregular expenses before choosing your share. Choose the share you wish to model. High priority comes before normal and low. Within each priority, earlier deadlines come first. Remaining money is allocated in the same order and no goal receives more than its gap. Amounts are rounded down to whole rupees for planning. The schedule starts after the selected month and uses current saved balances. Goals without a deadline use a 12-month illustration. Existing savings contributions are not added again. Debt tracking assumes hypothetical reductions only, with no interest, fees or lender rules. This is a planning illustration and does not change any goal or move funds.</p></details><small>Calculated locally from goal priorities and recorded data. No paid AI calls. I’m not a financial advisor.</small><div class="gp-ai"><button id="goalAI">Explain this scenario on device</button><small id="goalAIResult" role="status">Optional, if your browser has an available local language model.</small></div></article>'
}
export function changePlanner(t){
 const v=Math.round(Number(t.value))
 if(t.id==='gpShare'&&Number.isFinite(v)&&v>=0&&v<=100)share=v
 if(t.id==='gpHorizon'&&Number.isFinite(v)&&v>=1&&v<=12)periods=v
 if(t.dataset?.gpPriority&&Object.hasOwn(order,t.value))overrides[t.dataset.gpPriority]=t.value
}
