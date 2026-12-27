// Nearest-neighbour classifier. Labels come only from synthetic examples.
// Character trigrams handle small changes in bank merchant descriptors.
import {DEMO_ALERTS} from './demo-data.js'
function features(text){
  const s=' '+text.toLowerCase().replace(/[^a-z]+/g,' ').trim()+' '
  return new Set(Array.from({length:Math.max(0,s.length-2)},(_,i)=>s.slice(i,i+3)))
}
const examples=[...new Map(DEMO_ALERTS.map(a=>[a.merchant,a.category])).entries()]
  .concat([['Ola Cabs','Transport'],['Bangalore Metro','Transport'],['Blinkit','Groceries'],
    ['Zepto','Groceries'],['Airtel Broadband','Bills & utilities'],['Dominos Pizza','Food & dining']])
  .map(([name,label])=>({name,label,x:features(name)}))
export function predict(text){
  const y=features(text)
  let best={score:0,label:'Uncategorised',name:''}
  for(const {x,label,name} of examples){
    const overlap=[...y].filter(v=>x.has(v)).length
    const score=overlap/Math.sqrt(x.size*y.size||1)
    if(score>best.score)best={score,label,name}
  }
  return best.score>=0.55?best:{score:0,label:'Uncategorised',name:''}
}
