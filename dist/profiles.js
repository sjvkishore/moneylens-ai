export const presets={
 Retired:['Retirement overview','Pension, support & withdrawals',['Groceries','Medicines','Utilities','Domestic help','Shopping','Transport','Housing','Other','Medical visits','Insurance','Family gifts'],[12000,5000,3000,5000,6000,4000,0,0,0,0,0]],
 Student:['Campus budget','Allowance & earnings',['Meals','Travel','Books & courses','Room & rent','Subscriptions','Data & phone','Social','Other'],[3000,1500,2000,4000,500,500,500,0]],
 Homemaker:['Home essentials','Household contributions',['Groceries','Vegetables','Milk & dairy','Utilities','Domestic help','School','Home supplies','Transport','Other'],[9000,2500,2000,3500,5000,6000,3500,2000,1500]],
 Family:['Family overview','Combined family receipts',['Groceries','Medicines','Utilities','Domestic help','Shopping','Transport','Housing','Other','School','Parent care','Family outings'],[12000,5000,3000,5000,6000,4000,0,0,8000,3000,2000]],
 'Self-employed':['Business cash flow','Client receipts',['Supplies','Software','Workspace','Travel','Contractors','Advertising','Phone & internet','Other'],[9000,3500,10000,4000,8000,4000,2000,0]],
 Salaried:['Spending overview','Salary & other receipts',['Groceries','Medicines','Utilities','Domestic help','Shopping','Transport','Housing','Other','Dining','Subscriptions','EMI','Investments'],[12000,5000,3000,5000,6000,4000,0,0,0,0,0,0]]
}
export const labels=r=>presets[r][2]
const patterns=[
 ['Medical visits',/clinic|hospital|doctor|diagnostic/],['Insurance',/insurance|mediclaim/],['Medicines',/pharmacy|medicin|chemist|health/],['Vegetables',/vegetable|produce|sabzi/],['Milk & dairy',/milk|dairy|nandini/],['Groceries',/grocer|bigbasket|blinkit|supermarket|market/],['Domestic help',/domestic help|housekeeping/],['School',/school|tuition/],['Home supplies',/cleaning|household supplies/],['Utilities',/electricity|bescom|utilities|water bill|gas bill/],['Books & courses',/book|course|tuition|education/],['Subscriptions',/netflix|spotify|subscription/],['Software',/software|cloud hosting|adobe/],['Workspace',/cowork|workspace|office rent/],['Supplies',/inventory|supplies|stationery/],['Advertising',/advertising|ads campaign/],['Contractors',/freelance|contractor/],['Phone & internet',/broadband|internet|mobile|jio|airtel/],['Data & phone',/data pack|mobile|jio|airtel/],['Travel',/taxi|uber|metro|bus pass|transport|train/],['Transport',/transport|taxi|uber|metro|cab|petrol/],['Meals',/food|café|cafe|swiggy|zomato|canteen|dining/],['Dining',/food|dining|swiggy|zomato/],['Room & rent',/rent|hostel|housing/],['Housing',/rent|housing/],['Social',/movie|cinema|outing/],['EMI',/\bemi\b/],['Investments',/mutual fund|\bsip\b/],['Shopping',/shopping|myntra|amazon/]]
export function category(t,r){
 const a=labels(r)
 if(a.includes(t.budgetCategory))return t.budgetCategory
 if(a.includes(t.category)&&t.category!=='Other')return t.category
 return patterns.find(([name,re])=>a.includes(name)&&re.test((t.merchant+' '+t.category).toLowerCase()))?.[0]||'Other'
}
export function suggestIncome(t){
 const v=String(t.merchant||'').toLowerCase()
 return /pension/.test(v)?'Pension':/interest/.test(v)?'Interest':/allowance|pocket money/.test(v)?'Allowance':/payroll|salary/.test(v)?'Salary':/family support|family contribution/.test(v)?'Family support':/client payment|client receipt/.test(v)?'Business income':'Other receipts'
}
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const money=n=>'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2})
export const total=(a,fn)=>Math.round(a.reduce((n,t)=>n+fn(t),0)*100)/100
export const signed=t=>t.kind==='refund'?-t.amount:t.amount
export const monthName=m=>new Date(m+'-01T12:00').toLocaleDateString('en-IN',{month:'short',year:'numeric'})
export function bar(name,v,max,caption='',attr=''){
 const tag=attr?'button':'div'
 return `<${tag} class="trackLine" ${attr}><span>${esc(name)}</span><b>${money(v)}</b><i><em style="width:${Math.min(100,Math.max(0,100*v/(max||1)))}%"></em></i><small>${esc(caption)}</small></${tag}>`
}
export function tilesFor(role,x,amount){
 const left=x.total-amount
 return ({
 Retired:[['Available this month',x.total],['Spent',amount],['Left this month',left]],
 Student:[['Money in',x.total],['Spent',amount],['Still available',left]],
 Family:[['Family funds',x.total],['All spending',amount],['Family balance',left]],
 Homemaker:[['Household funds',x.total],['Shared spending',x.spent],['After all spending',left]],
 'Self-employed':[['Client receipts',x.funds[5]],['Operating costs',x.spent],['Net from clients',x.funds[5]-x.spent]]
 })[role]
}
export function highlights(r,x,month,rows){
 const v=x.net
 const top=(arr,title)=>`<h3>${title}</h3>`+arr.map(([name,a,b])=>bar(name,a,b,b?money(b)+' limit':'No limit',`data-topic="${esc(name)}"`)).join('')
 const a=labels(r).map((name,i)=>[name,x.used[i],x.limits[i]]).filter(row=>row[1])
 if(r==='Student'){
  const spent=total(v,signed),pct=x.total?Math.round(100*spent/x.total):null
  const weeks=[1,8,15,22,29].filter(d=>d<=new Date(+month.slice(0,4),+month.slice(5),0).getDate()).map(d=>total(v.filter(t=>+t.date.slice(-2)>=d&&+t.date.slice(-2)<d+7),signed))
  return `<article class="feature campus weekly"><div><h2>🎒 Campus spending by week</h2><small>${pct===null?'No allowance recorded':pct+'% of money in spent'}</small>${weeks.map((v,i)=>bar('From day '+(7*i+1),v,Math.max(...weeks),'',`data-week="${i}"`)).join('')}</div></article>`
 }
 if(r==='Homemaker'){
  const food=a.filter(([n])=>['Groceries','Vegetables','Milk & dairy'].includes(n))
  return `<article class="feature"><div><h2>🧺 Kitchen basket</h2>${top(food,'Food at home')||''}${food.length?'':'No kitchen expenses yet.'}</div><div><h2>🏡 Home & school</h2>${top(a.filter(t=>!food.includes(t)),'Bills and essentials')} </div></article>`
 }
 if(r==='Self-employed'){
  const clients=[...new Set(x.receipts.filter(t=>t.funding==='Business income').map(t=>t.merchant))]
  const periods=[...new Set(rows.map(t=>t.date.slice(0,7)))].filter(k=>k<=month).sort().slice(-4)
  return `<article class="feature"><div><h2>💼 Paid by client</h2>${clients.map(n=>bar(n,total(x.receipts.filter(t=>t.merchant===n&&t.funding==='Business income'),t=>t.amount),x.funds[5],'','data-client="'+esc(n)+'"')).join('')||'Tag incoming payments as business income.'}</div><div><h2>Clients vs costs</h2>${periods.map(k=>{
   const period=rows.filter(t=>t.date.startsWith(k))
   const inc=total(period.filter(t=>t.kind==='income'&&t.funding==='Business income'),t=>t.amount)
   const costs=total(period.filter(t=>['spend','refund'].includes(t.kind)&&t.owner==='Household'),signed)
   return bar(monthName(k),inc-costs,Math.max(inc,costs),money(inc)+' in · '+money(costs)+' costs')
  }).join('')}<small>Cash comparison only. Personal purchases are excluded.</small></div></article>`
 }
 return ''
}
