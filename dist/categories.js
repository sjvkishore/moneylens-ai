// Nearest-neighbour classifier. Labels come only from synthetic merchant examples.
// Character trigrams handle small changes in Indian bank & credit-card descriptors.
import {DEMO_ALERTS} from './demo-data.js'
function features(text){
  const s=' '+text.toLowerCase().replace(/[^a-z]+/g,' ').trim()+' '
  return new Set(Array.from({length:Math.max(0,s.length-2)},(_,i)=>s.slice(i,i+3)))
}
const extraExamples=[
  ['Ola Cabs','Transport'],['Uber India','Transport'],['Rapido','Transport'],
  ['Bangalore Metro','Transport'],['Namma Metro','Transport'],['DMRC Metro','Transport'],
  ['IRCTC','Transport'],['IndiGo Airlines','Transport'],['MakeMyTrip','Transport'],
  ['HPCL Petrol','Transport'],['BPCL Fuel','Transport'],['IndianOil','Transport'],
  ['Blinkit','Groceries'],['Zepto','Groceries'],['BigBasket','Groceries'],
  ['DMart','Groceries'],['Reliance Smart','Groceries'],['Instamart','Groceries'],
  ['Swiggy','Food & dining'],['Zomato','Food & dining'],['Dominos Pizza','Food & dining'],
  ['Starbucks','Food & dining'],['McDonalds','Food & dining'],
  ['Amazon Pay','Shopping'],['Flipkart','Shopping'],['Myntra','Shopping'],
  ['Meesho','Shopping'],['Ajio','Shopping'],['Nykaa','Shopping'],
  ['Airtel Broadband','Bills & utilities'],['Jio Fiber','Bills & utilities'],['Vi Postpaid','Bills & utilities'],
  ['BESCOM Electricity','Bills & utilities'],['Tata Power','Bills & utilities'],['Indane Gas','Bills & utilities'],
  ['Apollo Pharmacy','Health'],['PharmEasy','Health'],['Tata 1mg','Health'],['Practo','Health'],
  ['Netflix','Subscriptions'],['Spotify','Subscriptions'],['Disney Hotstar','Subscriptions'],
  ['YouTube Premium','Subscriptions'],['BookMyShow','Entertainment'],
  ['Zerodha','Investments'],['Groww','Investments'],['Kuvera','Investments'],
  ['LIC Premium','Insurance'],['HDFC Life','Insurance']
]
const examples=[...new Map(DEMO_ALERTS.map(a=>[a.merchant,a.category])).entries()]
  .concat(extraExamples)
  .map(([name,label])=>{
    const norm=name.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
    return {name,label,norm,x:features(name)}
  })
export function predict(text){
  const norm=' '+String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '
  const y=features(text)
  let best={score:0,label:'Uncategorised',name:''}
  for(const {x,label,name,norm:key} of examples){
    // Exact word-boundary match handles noisy Indian UPI/NEFT/POS narrations (e.g., "UPI-SWIGGY-BLR").
    if(key.length>=4&&norm.includes(' '+key+' ')){
      const s=Math.min(0.99,0.9+key.length*0.002)
      if(s>best.score)best={score:s,label,name}
      continue
    }
    const overlap=[...y].filter(v=>x.has(v)).length
    const score=overlap/Math.sqrt(x.size*y.size||1)
    if(score>best.score)best={score,label,name}
  }
  return best.score>=0.55?best:{score:0,label:'Uncategorised',name:''}
}
