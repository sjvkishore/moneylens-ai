import {predict} from './categories.js'
function dateOf(value){
 let v=value.trim().split(/\s+/)[0].split(/[./-]/)
 if(v.length!==3)return
 let [d,m,y]=v[0].length===4?v.reverse():v
 if(y.length===2)y='20'+y
 if(/[a-z]/i.test(m))m=String(1+'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m.toLowerCase().slice(0,3)))
 if(!/^\d{4}$/.test(y)||!/^\d{1,2}$/.test(d)||!/^\d{1,2}$/.test(m)||+y<1900)return
 let iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
 const t=new Date(iso+'T00:00Z')
 return isFinite(+t)&&t.toISOString().startsWith(iso)?iso:null
}
function cash(v){
 const s=(v||'').replace(/^(?:INR|Rs\.?|₹)\s*/i,'').replace(/,/g,'').trim()
 return /^[+-]?\d{1,11}(?:\.\d{1,2})?$/.test(s)?Number(s):NaN
}
function cells(s,sep){
 const a=[];let q=false,v=''
 for(let i=0;i<s.length;i++){
  if(s[i]==='"'){if(q&&s[i+1]==='"'){i++;v+='"'}else q=!q}
  else if(!q&&s[i]===sep){a.push(v.trim());v=''}
  else v+=s[i]
 }
 return q?[]:a.concat(v.trim())
}
export function parseLines(lines,pdf=false){
 const rows=[],miss=[];let header,sep
 for(const raw of lines){
  let line=raw.trim()
  if(!line)continue
  let date,merchant,amount,dir,category,reference,time,account,type
  if(pdf){
   const m=line.match(/^(\S+)\s+(.+?)\s+(?:(debit|credit|dr|cr)\s+)?(?:₹|INR|Rs\.?)?\s*([+-]?[\d,]+(?:\.\d{1,2})?)\s*(dr|cr|debit|credit)?(?:\s+[\d,]+(?:\.\d{1,2})?)?$/i)
   if(!m||!(m[3]||m[5]||/^[+-]/.test(m[4]))){if(/^\d/.test(line))miss.push(line);continue}
   date=dateOf(m[1]);merchant=m[2];amount=cash(m[4]);dir=m[3]||m[5]||(amount<0?'dr':'cr')
  }else{
   if(!header){
    sep=line.includes('\t')?'\t':line.includes(';')?';':','
    const h=cells(line,sep).map(v=>v.toLowerCase().replace(/[^a-z]/g,''))
    if(h.some(v=>/^(date|transactiondate|txndate|postingdate)$/.test(v)))header=h
    continue
   }
   const c=cells(line,sep)
   if(c.length!==header.length){miss.push(line);continue}
   const get=re=>c[header.findIndex(v=>re.test(v))]||''
   date=dateOf(get(/^(date|transactiondate|txndate|postingdate)$/))
   merchant=get(/^(merchant|description|narration|particulars|payee|details|transactiondetails|remarks)$/)
   category=get(/^category$/);reference=get(/^(reference|ref|utr|transactionid|refno|chqrefno)$/)
   account=get(/^(account|bank)$/);type=get(/^accounttype$/);time=get(/^time$/)
   const debit=get(/^(debit|withdrawal)(amt|amount|inr)?$/),credit=get(/^(credit|deposit)(amt|amount|inr)?$/)
   if(debit||credit){
    const d=debit?cash(debit):0,b=credit?cash(credit):0
    if(!isFinite(d+b)||!!d===!!b){miss.push(line);continue}
    amount=d||b;dir=d?'dr':'cr'
   }else{
    const val=get(/^(amount|amountinr|transactionamount)$/)
    amount=cash(val);dir=get(/^(direction|type|drcr|crdr|debitcredit)$/)||(amount<0?'dr':'cr')
   }
  }
  const direction=/^(debit|dr|d|expense)$/i.test(dir)?'debit':/^(credit|cr|c|income)$/i.test(dir)?'credit':''
  if(!date||!merchant||!amount||!direction){miss.push(line);continue}
  const inferred=category?null:predict(merchant)
  rows.push({date,merchant:merchant.slice(0,180),amount:Math.abs(amount),direction,category:category||inferred.label,categoryHint:inferred?.name?{label:inferred.label,example:inferred.name,similarity:Math.round(inferred.score*100)}:null,reference,time:/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?time:'00:00',account,type,channel:'Statement'})
 }
 if(!pdf&&!header)throw Error('Missing Date column. Check the CSV example.')
 return {rows,miss}
}
export async function pdfLines(bytes,pass){
 const pdf=await import('./pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',import.meta.url).href
 const job=pdf.getDocument({data:bytes,isEvalSupported:false,stopAtErrors:true})
 let rejectCancel;const cancelled=new Promise((_,reject)=>{rejectCancel=reject})
 job.onPassword=async(update,reason)=>{const pw=await pass(reason);if(pw)update(pw);else {rejectCancel(Error('Unlock cancelled.'));job.destroy()}}
 const doc=await Promise.race([job.promise,cancelled]),lines=[]
 try{
 if(doc.numPages>100)throw Error('Limit each PDF to 100 pages.')
 for(let i=1;i<=doc.numPages;i++){
  const page=await doc.getPage(i),groups=[]
  for(const item of (await page.getTextContent()).items){
   if(!item.str?.trim())continue
   let [x,y]=item.transform.slice(4)
   let g=groups.find(g=>Math.abs(g.y-y)<2)
   if(!g){g={y,items:[]};groups.push(g)}
   g.items.push({x,str:item.str.trim()})
  }
  for(const g of groups.sort((a,b)=>b.y-a.y))lines.push(g.items.sort((a,b)=>a.x-b.x).map(i=>i.str).join(' '))
 }
 return lines
 }finally{await doc.destroy()}
}
