import {esc,money} from './profiles.js'
const rank=g=>!g.limit?1:g.amount>=g.limit?2:0
// User-requested order: budget remaining, no limit, exhausted. Reverse flips it explicitly.
export function sortBudgetRows(rows,mode='status',order='default'){
 const compare=(a,b)=>{
  if(mode==='name')return a.key.localeCompare(b.key)
  if(mode==='spent')return b.amount-a.amount||a.key.localeCompare(b.key)
  const group=rank(a)-rank(b)
  if(group)return group
  if(mode==='remaining'&&a.limit&&b.limit)return (b.limit-b.amount)-(a.limit-a.amount)||a.key.localeCompare(b.key)
  return a.key.localeCompare(b.key)
 }
 return rows.sort((a,b)=>(order==='reverse'?-1:1)*compare(a,b))
}
export const exhaustedBudgets=rows=>rows.filter(g=>rank(g)===2)
export function budgetProgress(name,spent,limit){
 if(!(limit>0))return 'aria-hidden="true"'
 const percent=Math.round(Math.max(0,Math.min(100,100*spent/limit)))
 const value=money(spent)+' spent of '+money(limit)+(spent>limit?' · '+money(spent-limit)+' over budget':spent===limit?' · Budget exhausted':'')
 return 'role="progressbar" aria-label="'+esc(name)+' budget used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'" aria-valuetext="'+esc(value)+'"'
}
