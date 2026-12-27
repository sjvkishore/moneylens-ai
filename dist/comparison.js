import {summarize} from './reconcile.js'

export function compareSpend(rows,month,amount,requested){
  const [year,m]=month.split('-').map(Number)
  const groups=new Map()
  for(const row of rows){
    const key=row.date.slice(0,7)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(row)
  }
  const history=[]
  for(let i=1;i<=72;i++){
    const key=new Date(Date.UTC(year,m-1-i,1)).toISOString().slice(0,7)
    if(!groups.has(key))break
    history.push(key)
  }
  const options=[1,3,6,12,18,24,36,72].filter(n=>n<=history.length)
  if(!options.length)return {options}
  const count=options.includes(requested)?requested:1
  const total=history.slice(0,count).reduce((n,key)=>n+Math.round(summarize(groups.get(key)).actualSpending*100),0)
  const mean=Math.round(total/count)
  return {options,count,first:history[count-1],last:history[0],average:mean/100,delta:(Math.round(amount*100)-mean)/100}
}

export function comparisonText(result,label,rupees){
  const {count,last,delta}=result
  if(!count)return 'No previous month on file'
  const target=count===1?label(last):'the previous '+count+'-month average'
  return delta===0?'Same as '+target:rupees(Math.abs(delta))+(delta<0?' less than ':' more than ')+target
}
