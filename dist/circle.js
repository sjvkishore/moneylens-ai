import {esc,money,total,signed,monthName,bar} from './profiles.js'
export function newBook(demo){
 return {show:false,events:[],goals:demo?[
  {who:'Me',name:'Emergency fund',target:100000,saved:68700},
  {who:'Spouse',name:'Home improvements',target:65000,saved:43500},
  {who:'Sibling',name:'Professional course',target:30000,saved:11000},
  {who:'Child',name:'College fund',target:150000,saved:79700},
  {who:'Grandchild',name:'School supplies',target:10000,saved:4200}
 ]:[]}
}
const opt=(v,i)=>`<option value="${i}">${esc(v)}</option>`
const sum=(arr)=>total(arr,t=>t.amount)
export function totals(book,m){
 const events=book.events.filter(t=>t.month<=m)
 return {paid:sum(events.filter(t=>t.type==='Paid')),held:sum(events.filter(t=>t.type==='Reserved')),events}
}
export function move(book,m,x,id,v,type){
 const g=book.goals[id]
 if(!g||!Number.isSafeInteger(v)||v<=0||!['Reserved','Paid'].includes(type))return 'Choose a goal and a positive whole rupee amount.'
 const existing=book.events.filter(t=>t.id===id)
 if(sum(existing)+g.saved+v>g.target)return 'Amount exceeds the remaining goal. Use Mark as given to convert an existing reservation.'
 if(x.remaining===null||v+sum(book.events)>x.remaining)return 'Set a sufficient opening corpus first. This check includes other reservations and payments.'
 book.events.push({month:m,id,type,amount:v})
 return ''
}
function progress(book,m,id,retired){
 const g=book.goals[id],events=totals(book,m).events.filter(t=>t.id===id)
 const paid=sum(events.filter(t=>t.type==='Paid')),held=sum(events)-paid
 const amount=g.saved+paid
 return `<div class="goalStrip"><b>${esc(g.name)} · ${Math.round(100*amount/g.target)}%</b><progress max="${g.target}" value="${amount}"></progress><small>${money(amount)} of ${money(g.target)}${paid?' · '+money(paid)+' gifts included':''}${retired&&held?' · '+money(held)+' reserved':''}</small></div>`
}
function addGoal(names){
 return `<details><summary>Add a member goal</summary><form id="memberGoal" class="entry">
 <label>Goal owner<select name="who">${names.map(n=>`<option>${esc(n)}</option>`).join('')}</select></label>
 <label>Goal name<input name="goal" required maxlength="50" placeholder="Education"></label>
 <label>Target (₹)<input type="number" name="target" required min="1" max="999999999"></label>
 <label>Already saved (₹)<input type="number" name="saved" min="0" value="0" required></label>
 <label>Priority<select name="priority"><option>Normal</option><option>High</option><option>Low</option></select></label><label>Target month (optional)<input type="month" name="due"></label>
 <button class="primary">Add goal</button></form></details>`
}
function members(x,book,m,names,creator,retired){
 const people=[...new Set(['Me',...names,...x.receipts.map(t=>t.who),...x.net.flatMap(t=>[t.who,t.forWhom]),...book.goals.map(g=>g.who)])].filter(n=>n!=='Household')
 const memberName=k=>k==='Me'?creator||'Me':k
 const cards=people.map((n,i)=>{
  const paid=x.net.filter(t=>t.who===n)
  const received=x.net.concat(x.transfers).filter(t=>t.forWhom===n&&t.purpose==='Gift'&&t.who!==n)
  const income=sum(x.receipts.filter(t=>t.who===n))
  const purchases=total(paid,signed)
  const sent=x.transfers.filter(t=>t.who===n&&t.purpose==='Gift')
  const goals=book.goals.map((g,id)=>g.who===n?progress(book,m,id,false):'').join('')
  return `<section><h3><span class="badgeIcon">${esc(memberName(n).slice(0,1).toUpperCase())}</span> ${esc(memberName(n))}${!i?' · Creator':''}</h3>
  <div class="hline">Funds in <b>${money(income)}</b></div><div class="hline">Paid <b>${money(purchases)}</b></div>
  ${sent.length?'<div class="hline">Support sent <b>'+money(sum(sent))+'</b></div>':''}
  <div class="hline">Gifts received <b>${money(total(received,signed)+sum(book.events.filter(t=>t.month===m&&t.type==='Paid'&&book.goals[t.id]?.who===n)))}</b></div>
  ${goals||'<small>No goal added yet</small>'}
  ${!retired&&(paid.length||income||received.length||sent.length)?`<button data-person="${esc(n)}">View transactions</button>`:''}</section>`
 }).join('')
 const gifts=x.net.concat(x.transfers).filter(t=>t.purpose==='Gift'&&t.who!==t.forWhom)
 return `<article class="circle"><div class="bar"><h2>Family members</h2><button data-pane="profile">Edit members</button></div>
 <p>One combined total. Gifts appear for the recipient without adding income a second time.</p>
 <div class="memberGrid">${cards}</div>
 ${gifts.map(t=>`<div class="hline">${esc(memberName(t.who))} → ${esc(memberName(t.forWhom))} · ${esc(t.merchant)}<b>${money(signed(t))}</b></div>`).join('')}
 ${book.show&&book.shared&&book.shared.month===m&&!retired?`<p>Shared retirement balance · ${money(book.shared.amount)}</p>`:''}
 ${tax}
 <small>Local view only. Members and statements are entered on this device. No linked logins or invitations.</small></article>`
}
const tax=`<details><summary>Gifts and Indian tax rules</summary><p>Mark a gift only when no repayment is expected. Sharing a bill or reimbursing an expense can be different. Gifts from specified relatives such as spouses, siblings, parents, children and grandchildren generally qualify for the relative exception. A profile label alone cannot determine tax liability.</p><a href="https://www.incometaxindia.gov.in/documents/d/guest/income_tax_act_2025_as_amended_by_fa_act_2026-pdf#page=161" target="_blank" rel="noopener noreferrer">Income-tax Act, 2025 · Section 92(3)(a)</a></details>`
export function circle(x,r,m,book,prefs,demo,combined=x){
 const names=[...new Set([...prefs.people.split(',').map(s=>s.trim()).filter(Boolean),...(demo?['Spouse','Sibling','Parent']:[]),'Child','Grandchild'])]
 if(r==='Family')return members(x,book,m,names,prefs.name,false)+`<article class="circle">${addGoal(['Me',...names])}<small>Member goals and gifts are session-only. Switch to Retired to record direct corpus support.</small></article>`
 if(r!=='Retired')return ''
 const {paid,held,events}=totals(book,m)
 const balance=x.remaining===null?null:x.remaining-paid
 if(book.show&&balance!==null&&book.month===m)book.shared={month:m,amount:balance}
 else book.shared=null
 const targets=book.goals.map((g,i)=>({...g,i})).filter(g=>!['Me','Spouse','Sibling','Parent'].includes(g.who))
 const h=x.history.slice(-3)
 const highest=Math.max(...h.map(t=>t.draw),1)
 const history=h.map(t=>bar(monthName(t.month),t.draw,highest,'Balance '+money(t.value-totals(book,t.month).paid))).join('')
 return `<article class="retire"><h2>Retirement savings</h2>
 ${balance===null?'<p>Enter your opening balance under Set limits & starting corpus below to begin tracking.</p>':`
 <div class="retGrid"><div><small>Balance at the end of ${monthName(m)}</small><strong>${money(balance)}</strong>
 <p>Started with ${money(x.opening)}. Withdrawals total ${money(x.drawn)} and direct gifts total ${money(paid)}.</p>
 <b>${money(held)} reserved · ${money(balance-held)} unreserved</b></div>
 <div><h3>Monthly withdrawals</h3>${history}</div></div>
 <small>Recorded months only. Balances exclude investment growth. Direct gifts reduce savings separately from monthly withdrawals.</small>`}
 <details class="support"><summary>🎁 Support a child or grandchild</summary>
 ${targets.map(g=>`<h3>${esc(g.who)}</h3>${progress(book,m,g.i,true)}`).join('')}
 ${addGoal(names.filter(n=>!['Me','Parent','Spouse','Sibling'].includes(n)))}
 ${targets.length&&balance!==null?`<form id="boost" class="entry">
 <label>Existing goal<select name="goal">${targets.map(g=>opt(g.who+' · '+g.name,g.i)).join('')}</select></label>
 <label>Amount (₹)<input type="number" name="value" min="1" required value="500"></label>
 <label>Record as<select name="mode"><option value="Reserved">Reserve only</option><option value="Paid">Already given from corpus</option></select></label>
 <button class="primary">Record for ${monthName(m)}</button></form>`:''}
 <p>Reservations leave the balance intact. Use Mark as given when a reserved amount has been paid. Record only gifts paid directly from savings that are absent from imported transactions and withdrawals. No money is transferred.</p>
 ${events.map(t=>`<div class="hline">${esc(book.goals[t.id].who)} · ${monthName(t.month)} · ${t.type} ${money(t.amount)}<span>${t.type==='Reserved'?`<button data-give="${book.events.indexOf(t)}">Mark as given</button>`:''} <button data-undo-gift="${book.events.indexOf(t)}">Remove</button></span></div>`).join('')}
 ${tax}</details>
 <label class="visibility"><input type="checkbox" id="shareCorpus" ${book.show?'checked':''}> Show this month’s retirement balance in Family</label>
 <small>Off by default. Only the latest shared month appears. This display setting does not restrict access on a shared device. Goals and contributions reset on refresh.</small>
 <details><summary>View family members</summary>${members(combined,book,m,names,prefs.name,true)}</details></article>`
}
