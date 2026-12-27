import assert from 'node:assert/strict'
import {scenario,roles,classify} from './dist/household.js'
import {reconcile} from './dist/reconcile.js'
import {DEMO_ALERTS,DEMO_ACCOUNTS as accounts} from './dist/demo-data.js'
import {newBook} from './dist/circle.js'
import {goalEntries,planner,buildPlan,changePlanner} from './dist/goal-planner.js'
import {sortBudgetRows,exhaustedBudgets,budgetProgress} from './dist/budget-display.js'
const book=newBook(true),month='2026-12'
for(const role of roles){
 const all=classify(reconcile(scenario(role)||DEMO_ALERTS,accounts),{},role)
 const input={all,accounts,month,role,demo:true,personal:[],book}
 const goals=goalEntries(input)
 assert(goals.length>0,role)
 const home=planner({...input,screen:'Overview'})
 const page=planner({...input,screen:'Goals'})
 assert.match(home,/data-view="Goals">View goals/)
 assert.match(page,/Goal progress & planning/)
 for(const g of goals){
  const name=g.name.replaceAll('&','&amp;')
  assert(home.includes(name),role+': home '+name)
  assert(page.includes(name),role+': goals '+name)
 }
 assert.equal((page.match(/class="gp-goal"/g)||[]).length,goals.length)
 const plan=buildPlan(goals,1000,month,12)
 for(const r of plan.rows)assert.equal(r.parts.reduce((a,b)=>a+b,0)+r.left,1000)
 assert.equal(goalEntries({...input,demo:false,book:newBook(false)}).length,0)
 console.log(role+': '+goals.length+' matching goal cards; allocation and empty real-data mode passed')
}
const rows=[{key:'Over',amount:120,limit:100},{key:'Unlimited',amount:30,limit:0},{key:'Remaining A',amount:10,limit:100},{key:'Exact',amount:100,limit:100},{key:'Remaining B',amount:30,limit:150}]
const keys=(mode,order)=>sortBudgetRows([...rows],mode,order).map(x=>x.key)
assert.deepEqual(keys('status'),['Remaining A','Remaining B','Unlimited','Exact','Over'])
assert.deepEqual(keys('remaining'),['Remaining B','Remaining A','Unlimited','Exact','Over'])
assert.deepEqual(keys('remaining','reverse'),keys('remaining').reverse())
assert.deepEqual(keys('spent'),['Over','Exact','Remaining B','Unlimited','Remaining A'])
assert.equal(exhaustedBudgets(rows).length,2)
assert.match(budgetProgress('Over',120,100),/aria-valuenow="100"/)
assert.match(budgetProgress('Over',120,100),/₹20 over budget/)
assert.match(budgetProgress('Exact',100,100),/Budget exhausted/)
assert.equal(budgetProgress('Unlimited',30,0),'aria-hidden="true"')
console.log('Budget status, remaining, reverse, spent and ARIA checks passed')
