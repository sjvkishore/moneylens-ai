// Extra synthetic cash movements, kept separate from merchant purchases.
export function cashReport(all,accounts,month,cycle){
 const sum=a=>a.reduce((n,t)=>n+t.amount,0)
 const salary=all.filter(t=>t.category==='Salary'&&t.kind==='income').sort((a,b)=>a.date.localeCompare(b.date))
 const i=salary.findIndex(t=>t.date.startsWith(month))
 const start=cycle&&i>=0?salary[i].date:month+'-01'
 const end=cycle&&i>=0?salary[i+1]?.date:null
 const within=t=>cycle&&i>=0?t.date>=start&&t.date<(end||'2027-01-01'):t.date.startsWith(month)
 const period=all.filter(within)
 const cards=accounts.filter(a=>a.type==='credit_card')
 const bank=t=>!cards.some(a=>a.id===t.accountId)
 const pay=period.filter(t=>bank(t)&&t.direction==='debit'&&t.kind==='card_repayment')
 const direct=period.filter(t=>bank(t)&&t.direction==='debit'&&t.kind==='spend')
 const extra=[]
 const add=(day,merchant,amount,category)=>extra.push({date:month+'-'+day,amount,merchant,category,source:'Sample cash record'})
 const m=Number(month.slice(-2))
 add('05','Family support',8000+500*(m%4),'Family')
 add('08','Monthly EMI',7200,'EMI')
 add('16','Investment contribution',6500+500*(m%3),'Investments')
 add('22','Savings deposit',5000,'Savings')
 if(m===3||m===12)add('18','Performance bonus',12000,'Bonus')
 if(m%2===0)add('13','Travel reimbursement',850,'Reimbursements')
 if(m>=7)add('11','Rental receipt',4500,'Rent received')
 const income=period.filter(t=>t.kind==='income'&&bank(t)&&t.category!=='Rewards').concat(extra.slice(4))
 const other=period.filter(t=>bank(t)&&t.direction==='credit'&&(t.kind==='refund'||t.kind==='income'&&t.category==='Rewards'))
 const groups=[['Card repayments',pay],['Direct bank debits',direct],...extra.slice(0,4).map(t=>[t.category,[t]])]
 const allocated=groups.reduce((n,[k,a])=>n+sum(a),0)
 const base=sum(income.filter(t=>t.category==='Salary'))
 return {period,cards,groups,allocated,base,income,other,start,end,remaining:base-allocated,netCash:sum(income)+sum(other)-allocated,sum}
}
export function salaryPanel(report,cycle,fmt,esc){
 const {period,cards,groups,base,income,other,start,end,remaining,netCash,sum}=report
 const pct=(n,b)=>b?(100*n/b).toFixed(1)+'%':'—'
 const list=rows=>rows.map(t=>`<div class="proof"><span>${esc(t.merchant)}<small>${t.date} · ${esc(t.source)}</small></span><b>${fmt(t.amount)}</b></div>`).join('')||'<p>No entries in this period.</p>'
 const expand=(title,value,body)=>`<details><summary><span>${title}</span><b>${value}</b></summary>${body}</details>`
 const detail=cards.map(card=>{
  const bills=groups[0][1].filter(t=>t.linkedIds?.some(id=>period.some(x=>x.id===id&&x.accountId===card.id)))
  const entries=period.filter(t=>t.accountId===card.id)
  const buys=entries.filter(t=>t.kind==='spend'&&t.direction==='debit')
  const refunds=entries.filter(t=>t.kind==='refund'&&t.direction==='credit')
  const gross=sum(buys)
  const cats=[...new Set(buys.map(t=>t.category))].map(c=>[c,buys.filter(t=>t.category===c)]).sort((a,b)=>sum(b[1])-sum(a[1]))
  const rewards=entries.filter(t=>t.category==='Rewards')
  const history=card.id==='regalia'?'Points issued · '+(112+Number(start.slice(5,7))*7):'Cashback posted · '+fmt(65+Number(start.slice(5,7))*4)
  const statement=cycle?'Switch to calendar month for statement rewards.':history+' · synthetic monthly statement snapshot. Separate from bank cash flow.'
  return expand(esc(card.name)+'<small>Bill paid '+fmt(sum(bills))+' · '+pct(sum(bills),base)+' of salary</small>',fmt(gross),
   list(bills)+'<p>Purchases by category · share of gross purchases</p>'+cats.map(([c,rows])=>expand(esc(c)+' · '+pct(sum(rows),gross),fmt(sum(rows)),list(rows))).join('')+
   (refunds.length?expand('Refunds',fmt(sum(refunds)),list(refunds)):'')+
   '<p>Net after refunds <b>'+fmt(gross-sum(refunds))+'</b></p>'+ (rewards.length?list(rewards):'')+expand('Statement rewards','View','<p>'+statement+'</p><small>Transaction MCC and reward rules unavailable. Individual rewards cannot be verified.</small>'))
 }).join('')
 const bands=['#37bb97','#799fea','#ecab58','#b696e4','#54c4cb','#df8195','#889b9f']
 const rows=[...groups,[remaining<0?'Above salary':'Unallocated salary',[]]]
 const values=rows.map(([k,a],i)=>i===6?Math.abs(remaining):sum(a))
 const line=(k,i)=>`<span><i style="background:${bands[i]}"></i>${k}</span><b>${fmt(values[i])} <em>${pct(values[i],base)}</em></b>`
 return `<article class="cash"><div class="bar"><h2>Where did my salary go?</h2><select id="cycle" aria-label="Cash flow period"><option value="month">Calendar month</option><option value="pay" ${cycle?'selected':''}>Payday to payday</option></select></div>
 <p>${cycle?start+' to '+(end?'before '+end:'31 Dec · partial cycle'):start.slice(0,7)+' · calendar month'} · Salary benchmark ${fmt(base)}. Other dashboard sections use calendar months.</p>
 <div class="bands">${values.map((v,i)=>i===6&&remaining<0?'':`<div style="flex:${v};background:${bands[i]}"></div>`).join('')}</div>
 <div class="flowcols"><div>${rows.map(([k,a],i)=>i===6?'<div class="proof">'+line(k,i)+'</div>':'<details><summary>'+line(k,i)+'</summary>'+list(a)+(i===0?detail:i===3?'<small>Principal, interest and balance unavailable.</small>':'')+'</details>').join('')}</div>
 <div><h3>Card purchases</h3><p>Tap a card for categories. Bills can cover earlier purchases.</p>${detail}
 <h3>Cash movement</h3>${expand('Income & reimbursements',fmt(sum(income)),list(income))}${other.length?expand('Refunds & rewards',fmt(sum(other)),list(other)):''}
 <div class="proof">After allocations <b>${fmt(netCash)}</b></div></div></div>
 <small>Outflows compared with salary across bank accounts. Savings deposits and investments are separate from spending. This estimate excludes opening balances and own-account transfers. Sample cash records supplement the alert log.</small></article>`
}
