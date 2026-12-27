import assert from 'node:assert/strict'
import {scenario,roles,classify,finances,panel} from './dist/household.js'
import {reconcile,summarize} from './dist/reconcile.js'
import {DEMO_ALERTS,DEMO_ACCOUNTS as accounts} from './dist/demo-data.js'
for(const role of roles){
 const rows=classify(reconcile(scenario(role)||DEMO_ALERTS,accounts),{},role)
 for(let i=1;i<=12;i++){
  const month='2026-'+String(i).padStart(2,'0')
  const current=rows.filter(t=>t.date.startsWith(month))
  const s=summarize(current),x=finances(rows,month,accounts,role,true)
  assert.equal(x.spent+x.other,s.actualSpending)
  assert.equal(x.total,s.income)
  assert(!/NaN|undefined/.test(panel(x,role,true,month,'',[])))
  if(role==='Retired'&&i===12){
   assert.deepEqual([x.total,x.spent,x.other,x.cardNet,x.drawn,x.remaining,s.repayments],[53000,34600,7400,10700,36000,1764000,18100])
   const grocery=current.find(t=>t.merchant==='BigBasket')
   const y=finances(classify(rows,{[grocery.id]:{owner:'Personal'}},role),month,accounts,role,true)
   assert.equal(y.spent,30100);assert.equal(y.other,11900);assert.equal(y.cardNet,6200)
  }
 }
}
const pair=[{id:'a',date:'2026-01-01',category:'Shopping',kind:'spend',amount:500},{id:'b',kind:'refund',amount:200,date:'2026-01-08',linkedIds:['a'],category:'Other'}]
const r=finances(classify(pair,{a:{owner:'Personal'}}),'2026-01',accounts,'Family',false)
assert.equal(r.other,300);assert.equal(r.spent,0);assert.equal(r.cap,0)
console.log('72 profile/month combinations, card repayments, assignments and linked refunds passed')
import {circle,newBook,move,totals} from './dist/circle.js'
import {highlights,category} from './dist/profiles.js'
const book=newBook(true),m='2026-12',prefs={name:'',people:''}
const data=role=>finances(classify(reconcile(scenario(role),accounts),{},role),m,accounts,role,true)
const retire=data('Retired'),family=data('Family')
assert.equal(family.total,118000)
assert.equal(family.transfers.length,1)
assert.equal(move(book,m,retire,3,500,'Reserved'),'')
assert.equal(totals(book,m).paid,0)
assert.equal(totals(book,m).held,500)
assert.equal(move(book,m,retire,3,500,'Paid'),'')
assert.equal(totals(book,'2026-11').paid,0)
assert.ok(move(book,m,retire,3,200000,'Paid'))
assert.match(circle(retire,'Retired',m,book,prefs,true,family),/17,63,500/)
assert.match(circle(family,'Family',m,book,prefs,true),/80,200/)
assert.doesNotMatch(circle(family,'Family',m,book,prefs,true),/17,63,500/)
book.show=true;book.month=m
circle(retire,'Retired',m,book,prefs,true,family)
assert.match(circle(family,'Family',m,book,prefs,true),/17,63,500/)
assert.equal(category({merchant:'Apollo pharmacy',category:'Health'},'Retired'),'Medicines')
assert.equal(category({merchant:'Campus café',category:'Uncategorised'},'Student'),'Meals')
for(const r of ['Student','Self-employed','Homemaker'])assert(!/NaN|undefined/.test(highlights(r,data(r),m,scenario(r))))
console.log('Family support, privacy, category suggestions and goal limits passed')
