import {predict} from './categories.js'

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
const DATE_HEADER_RE = /^(date|transactiondate|txndate|trandate|transdate|postingdate|valuedate|valuedt|txndatetime|dateoftransaction|bookingdate)$/
const DESC_HEADER_RE = /^(merchant|merchantname|description|transactiondescription|narration|particulars|payee|details|transactiondetails|remarks|transactionremarks|memo|chqremarks)$/
const REF_HEADER_RE = /^(reference|referenceno|referencenumber|ref|refno|utr|utrno|rrn|transactionid|txnid|transactionref|chqrefno|chqno|chequeno|chequenumber|docref|instrumentid)$/
const DEBIT_HEADER_RE = /^(debit|withdrawalamt|withdrawalamount|withdrawaldr|withdrawalsdr|withdrawals|withdrawal|debitamt|debitamount|debitinr|debitrs|outflow|dr|paidout|spent)$/
const CREDIT_HEADER_RE = /^(credit|depositamt|depositamount|depositcr|depositscr|deposits|deposit|creditamt|creditamount|creditinr|creditrs|inflow|cr|paidin|received)$/
const AMOUNT_HEADER_RE = /^(amount|amountinr|amountinrs|amountrs|amountind|amountwithdrcr|amt|value|txnamount|transactionamount|billingamount)$/
const DIR_HEADER_RE = /^(direction|type|drcr|crdr|drcrflag|crdrindicator|debitcredit|debitcreditindicator|indicator|transactiontype|txntype|entrytype)$/
const BAL_HEADER_RE = /^(balance|closingbalance|closingbal|runningbalance|availablebalance|balanceinr|bal)$/
const PDF_NOISE_RE = /^(page\s+\d+|opening\s+balance|closing\s+balance|brought\s+forward|carried\s+forward|total\b|statement\s+summary|account\s+summary|generated\s+on|this\s+is\s+a\s+computer)/i

function normHeader(v){
  return String(v||'').replace(/^\uFEFF/,'').toLowerCase().replace(/[^a-z0-9]/g,'')
}

function dateOf(value){
  if(!value)return null
  const clean=String(value).replace(/^\uFEFF/,'').trim().replace(/,/g,' ')
  // Handle "02 Dec 2026" / "2-Dec-2026" / "02/12/2026" / "2026-12-02" / "02/12/26 14:23"
  let d,m,y
  let textMatch=clean.match(/^(\d{1,2})[\s./-]+([a-zA-Z]{3,9})[\s./-]+(\d{2,4})/)
  if(textMatch){
    d=textMatch[1]
    const idx=MONTHS.indexOf(textMatch[2].toLowerCase().slice(0,3))
    if(idx<0)return null
    m=String(idx+1)
    y=textMatch[3]
  }else{
    const token=clean.split(/\s+/)[0]
    const parts=token.split(/[./-]/)
    if(parts.length!==3)return null
    ;[d,m,y]=parts[0].length===4?parts.reverse():parts
    if(/[a-z]/i.test(m)){
      const idx=MONTHS.indexOf(m.toLowerCase().slice(0,3))
      if(idx<0)return null
      m=String(idx+1)
    }
  }
  if(y.length===2)y='20'+y
  if(!/^\d{4}$/.test(y)||!/^\d{1,2}$/.test(d)||!/^\d{1,2}$/.test(m)||+y<1900)return null
  const iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  const t=new Date(iso+'T00:00Z')
  return isFinite(+t)&&t.toISOString().startsWith(iso)?iso:null
}

// Parse INR/bank amount cell with optional currency prefix, commas, parenthesized negative, or trailing DR/CR.
function parseAmountCell(raw){
  if(raw===null||raw===undefined)return {empty:true,value:0,dir:''}
  let s=String(raw).replace(/^\uFEFF/,'').replace(/\u00a0/g,' ').trim()
  if(!s||/^(-|--|nil|n\/a|na)$/i.test(s))return {empty:true,value:0,dir:''}
  let dir='',neg=false
  const trail=s.match(/\s*(?:\(?\s*(dr|cr|debit|credit)\s*\)?)$/i)
  if(trail){dir=trail[1].toLowerCase();s=s.slice(0,trail.index).trim()}
  const lead=s.match(/^(?:(dr|cr|debit|credit)\s+)/i)
  if(lead&&!dir){dir=lead[1].toLowerCase();s=s.slice(lead[0].length).trim()}
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1).trim()}
  s=s.replace(/^(?:INR|Rs\.?|₹)\s*/i,'').replace(/,/g,'').replace(/\s+/g,'').trim()
  if(!/^[+-]?\d{1,12}(?:\.\d{1,2})?$/.test(s))return {empty:false,value:NaN,dir:''}
  const num=Number(s)*(neg?-1:1)
  if(!Number.isFinite(num))return {empty:false,value:NaN,dir:''}
  if(num===0)return {empty:true,value:0,dir:''}
  return {empty:false,value:num,dir}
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

function detectSep(line){
  const tabs=(line.match(/\t/g)||[]).length
  const semis=(line.match(/;/g)||[]).length
  const commas=(line.match(/,/g)||[]).length
  if(tabs>commas&&tabs>=semis)return '\t'
  if(semis>commas&&semis>0)return ';'
  return ','
}

const KNOWN_BANKS=['HDFC Bank','ICICI Bank','SBI','Axis Bank','Kotak Mahindra Bank','HSBC','IndusInd Bank','IDFC FIRST Bank','Yes Bank','Standard Chartered','RBL Bank','Federal Bank','Canara Bank','OneCard','American Express']
function detectBankFormat(rawHeaders,preamble,pdf,isCard){
  const h=rawHeaders.map(normHeader).join('|')
  const meta=preamble.join(' ').toLowerCase()
  if(meta.includes('hdfc')||(h.includes('narration')&&h.includes('valuedt')&&h.includes('withdrawalamt')))return 'HDFC Bank'
  if(meta.includes('icici')||(h.includes('transactionremarks')&&h.includes('withdrawal')))return 'ICICI Bank'
  if(meta.includes('state bank')||meta.includes('sbi')||(h.includes('txndate')&&h.includes('refnochequeno')))return 'SBI'
  if(meta.includes('axis')||(h.includes('trandate')&&h.includes('initbr')))return 'Axis Bank'
  if(meta.includes('kotak'))return 'Kotak Mahindra Bank'
  if(meta.includes('hsbc'))return 'HSBC'
  if(meta.includes('indusind'))return 'IndusInd Bank'
  if(meta.includes('idfc'))return 'IDFC FIRST Bank'
  if(meta.includes('yes bank')||meta.includes('yesbank'))return 'Yes Bank'
  if(meta.includes('standard chartered')||meta.includes('stanchart'))return 'Standard Chartered'
  if(meta.includes('rbl bank')||meta.includes('rblcard'))return 'RBL Bank'
  if(meta.includes('federal bank'))return 'Federal Bank'
  if(meta.includes('canara'))return 'Canara Bank'
  if(meta.includes('onecard')||meta.includes('one card'))return 'OneCard'
  if(meta.includes('amex')||meta.includes('american express'))return 'American Express'
  if(pdf)return isCard?'Credit card PDF':'Bank/card PDF'
  return 'Generic CSV'
}

const CREDIT_HINT_RE=/\b(payment\s+received|online\s+payment|upi\s+payment\s+received|bbps\s+payment|neft\s+payment|imps\s+payment|refund|cashback|reversal|credit\s+note|reward\s+credit|waiver)\b/i
const BARE_UTR_RE=/^\d{9,20}$/
const AXIS_CARD_CAT_RE=/\s+(DEPT\s+STORES|DEPARTMENT\s+STORES|RESTAURANTS?|UTILITIES|FUEL|PETROL|TRAVEL|ENTERTAINMENT|GROCERY|GROCERIES|SUPERMARKET|ELECTRONICS|TELECOM|HEALTH|PHARMACY|MEDICAL|EDUCATION|INSURANCE|APPAREL|CLOTHING|JEWELLERY|MISCELLANEOUS|MISC|OTHERS?|AIRLINES?|HOTELS?|RETAIL)$/i

function parsePdfAmountTail(rest,isCard){
  const amtTok=`(?:₹|INR|Rs\\.?)?\\s*(\\(?[+-]?[\\d,]+(?:\\.\\d{1,2})?\\)?)`
  const dirTok=`(dr|cr|debit|credit)`
  let merchant='',amount=NaN,dir='',balance=undefined,reference='',hintedCategory=''

  // Case A: <merchant> <amount> <Dr|Cr> <balance> [Dr|Cr]
  let m=rest.match(new RegExp(`^(.+?)\\s+${amtTok}\\s*${dirTok}\\s+${amtTok}\\s*${dirTok}?$`,'i'))
  if(m){
    const p=parseAmountCell(m[2]+' '+m[3]),b=parseAmountCell(m[4]+(m[5]?' '+m[5]:''))
    if(!p.empty&&Number.isFinite(p.value)&&Number.isFinite(b.value)){
      merchant=m[1];amount=Math.abs(p.value);dir=p.dir
      balance=b.dir==='dr'?-Math.abs(b.value):b.value
    }
  }
  // Case B: <merchant> <amount><Dr|Cr> (optional space handles Axis "1,250.00Dr" / "8,221.90Cr")
  if(!Number.isFinite(amount)){
    m=rest.match(new RegExp(`^(.+?)\\s+${amtTok}\\s*${dirTok}$`,'i'))
    if(m){
      const p=parseAmountCell(m[2]+' '+m[3])
      if(!p.empty&&Number.isFinite(p.value)){merchant=m[1];amount=Math.abs(p.value);dir=p.dir}
    }
  }
  // Case C: <merchant> <Dr|Cr> <amount>
  if(!Number.isFinite(amount)){
    m=rest.match(new RegExp(`^(.+?)\\s+${dirTok}\\s+${amtTok}$`,'i'))
    if(m){
      const p=parseAmountCell(m[2]+' '+m[3])
      if(!p.empty&&Number.isFinite(p.value)){merchant=m[1];amount=Math.abs(p.value);dir=p.dir}
    }
  }
  // Case D: <merchant> <+|-amount>
  if(!Number.isFinite(amount)){
    m=rest.match(/^(.+?)\s+(?:₹|INR|Rs\.?)?\s*([+-][\d,]+(?:\.\d{1,2})?)$/i)
    if(m){
      const p=parseAmountCell(m[2])
      if(!p.empty&&Number.isFinite(p.value)){merchant=m[1];amount=Math.abs(p.value);dir=p.value<0?'dr':'cr'}
    }
  }
  // Case E: Credit-card PDF line with trailing decimal/comma amount (never a bare 9+ digit UTR!)
  if(!Number.isFinite(amount)&&isCard){
    m=rest.match(/^(.+?)\s+(?:₹|INR|Rs\.?)?\s*([\d,]+\.\d{1,2}|\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?)$/i)
    if(m&&!BARE_UTR_RE.test(m[2].replace(/[,\s]/g,''))){
      const p=parseAmountCell(m[2])
      if(!p.empty&&Number.isFinite(p.value)){
        merchant=m[1];amount=Math.abs(p.value)
        dir=CREDIT_HINT_RE.test(merchant)?'cr':'dr'
      }
    }
  }
  if(!Number.isFinite(amount))return null
  merchant=merchant.trim()
  // Extract trailing UPI/RRN/reference number (e.g., "UPI PAYMENT RECEIVED - 334943762184")
  const refMatch=merchant.match(/^(.*?)\s*[-–/]*\s*\b(\d{10,20})\b\s*$/)
  if(refMatch&&refMatch[1].trim()){
    merchant=refMatch[1].trim().replace(/[\s\-–]+$/,'').trim()
    reference=refMatch[2]
  }
  // Map Axis-style trailing merchant category label cleanly when present
  if(isCard){
    const catMatch=merchant.match(AXIS_CARD_CAT_RE)
    if(catMatch&&merchant.slice(0,catMatch.index).trim().length>=3){
      const rawCat=catMatch[1].toUpperCase()
      if(/RESTAURANT/.test(rawCat))hintedCategory='Food & dining'
      else if(/GROCER|SUPERMARKET/.test(rawCat))hintedCategory='Groceries'
      else if(/UTILIT|TELECOM/.test(rawCat))hintedCategory='Bills & utilities'
      else if(/FUEL|PETROL|TRAVEL|AIRLINE|HOTEL/.test(rawCat))hintedCategory='Transport'
      else if(/HEALTH|PHARMACY|MEDICAL/.test(rawCat))hintedCategory='Health'
      else if(/ENTERTAINMENT/.test(rawCat))hintedCategory='Entertainment'
      else if(/DEPT|DEPARTMENT|APPAREL|CLOTHING|ELECTRONIC|JEWELLERY|RETAIL/.test(rawCat))hintedCategory='Shopping'
      else if(/EDUCATION/.test(rawCat))hintedCategory='Education'
      else if(/INSURANCE/.test(rawCat))hintedCategory='Insurance'
      if(hintedCategory)merchant=merchant.slice(0,catMatch.index).trim()
    }
  }
  return {merchant:merchant||'Transaction',amount,dir,balance,reference,hintedCategory}
}

function parseSummaryAmount(tok){
  const p=parseAmountCell(tok)
  if(p.empty)return 0
  if(!Number.isFinite(p.value))return null
  return p.dir==='cr'?-Math.abs(p.value):Math.abs(p.value)
}

function extractStatementSummary(lines,rows){
  const grab=re=>{
    for(const raw of lines||[]){
      const line=String(raw||'').trim()
      const m=line.match(re)
      if(m){
        const p=parseAmountCell(m[1]+(m[2]?' '+m[2]:''))
        if(!Number.isFinite(p.value))continue
        return p.empty?0:Math.abs(p.value)
      }
    }
    return null
  }
  let totalDue=grab(/(?:total\s+(?:payment|amount)\s+due|total\s+dues?)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)
  let previousBalance=grab(/(?:previous\s+(?:balance|due|statement\s+balance)|opening\s+(?:balance|due)|last\s+statement\s+balance)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)
  let reportedDebits=grab(/(?:total\s+(?:purchases?(?:\s*\/\s*debits?)?|debits?|charges?)|purchases?\s*(?:[,/&]|and)\s*(?:other\s+charges|debits?|cash\s*adv\.?|charges?|instalments?)|new\s+purchases?|current\s+(?:debits?|charges?)|retail\s+purchases?)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)
  let reportedCredits=grab(/(?:total\s+(?:payments?(?:\s*\/\s*credits?)?|credits?)|payments?\s*(?:[,/&]|and)\s*(?:credits?(?:\s*&\s*adjustments?)?|refunds?|adjustments?)|payments?\s+received|credits?\s*&\s*refunds?)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)
  const cashAdvance=grab(/(?:cash\s+advances?)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)
  const feesAndTaxes=grab(/(?:fees?\s*(?:&|and)\s*taxes|finance\s+charges?)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)\s*(dr|cr)?/i)

  // Handle Axis Bank tabular multi-column summary row: header line followed by amount row.
  for(let i=0;i<(lines||[]).length-1;i++){
    const h=String(lines[i]||'').toLowerCase()
    if(!/previous\s+balance/.test(h)||!/payment|credit|purchase|debit/.test(h))continue
    const nextLine=String(lines[i+1]||'').trim()
    const tokens=[...nextLine.matchAll(/(?:₹|INR|Rs\.?)?\s*([\d,]+\.\d{1,2})\s*(dr|cr)?/gi)].map(m=>parseSummaryAmount(m[1]+(m[2]?' '+m[2]:''))).filter(v=>v!==null)
    if(tokens.length<3)continue
    // Common Axis order: Previous Balance | Payments/Credits | Purchases/Charges | (Cash Adv) | Total Payment Due
    const colOrder=[
      ['previous',h.search(/previous\s+balance/)],
      ['credits',h.search(/payments?(?:\s*[,/&]\s*credits?|\s*received)?/)],
      ['debits',h.search(/purchases?|charges?|debits?/)],
      ['due',h.search(/total\s+(?:payment|amount)\s+due/)],
      ['minDue',h.search(/minimum\s+(?:payment|amount)\s+due/)]
    ].filter(([,pos])=>pos>=0).sort((a,b)=>a[1]-b[1])
    if(colOrder.length>=3&&colOrder.length<=tokens.length){
      colOrder.forEach(([key],idx)=>{
        const val=Math.abs(tokens[idx])
        if(key==='previous'&&previousBalance===null)previousBalance=val
        else if(key==='credits'&&reportedCredits===null)reportedCredits=val
        else if(key==='debits'&&reportedDebits===null)reportedDebits=val
        else if(key==='due'&&totalDue===null)totalDue=val
      })
      break
    }
  }

  const parsedDebits=Math.round((rows||[]).filter(r=>r.direction==='debit').reduce((s,r)=>s+r.amount,0)*100)/100
  const parsedCredits=Math.round((rows||[]).filter(r=>r.direction==='credit').reduce((s,r)=>s+r.amount,0)*100)/100
  if(totalDue===null&&reportedDebits===null&&reportedCredits===null&&previousBalance===null)return null

  const near=(a,b)=>Math.abs(a-b)<=1
  // Include itemized cash advance / fees only if reported separately and helps reconcile cleanly
  let debitMatch=reportedDebits!==null?near(parsedDebits,reportedDebits):null
  let adjustedDebits=reportedDebits
  if(debitMatch===false&&(cashAdvance||feesAndTaxes)){
    const combo=Math.round((reportedDebits+(cashAdvance||0)+(feesAndTaxes||0))*100)/100
    if(near(parsedDebits,combo)){debitMatch=true;adjustedDebits=combo}
  }
  const creditMatch=reportedCredits!==null?near(parsedCredits,reportedCredits):null

  // Check card accounting identity when available: Prev Balance - Credits + Debits == Total Due
  let equationCheck=null
  if(previousBalance!==null&&totalDue!==null){
    const expectedDue=Math.round((previousBalance-parsedCredits+parsedDebits)*100)/100
    equationCheck={previousBalance,expectedDue,actualDue:totalDue,matches:near(expectedDue,totalDue)}
  }

  const warnings=[]
  if(debitMatch===false)warnings.push(`Parsed debits (₹${parsedDebits.toLocaleString('en-IN')}) differ from statement debits (₹${reportedDebits.toLocaleString('en-IN')}).`)
  if(creditMatch===false)warnings.push(`Parsed credits (₹${parsedCredits.toLocaleString('en-IN')}) differ from statement credits (₹${reportedCredits.toLocaleString('en-IN')}).`)
  if(debitMatch===null&&creditMatch===null&&totalDue!==null){
    warnings.push(`Statement shows ₹${totalDue.toLocaleString('en-IN')} Total Due, but separate debit/credit transaction totals were not found — amount due alone cannot verify parsed transactions.`)
  }
  if(equationCheck&&!equationCheck.matches&&debitMatch===null&&creditMatch===null){
    warnings.push(`Opening balance − credits + debits = ₹${equationCheck.expectedDue.toLocaleString('en-IN')}, which differs from Total Due (₹${totalDue.toLocaleString('en-IN')}).`)
  }
  return {
    totalDue,
    previousBalance,
    reportedDebits:adjustedDebits,
    reportedCredits,
    parsedDebits,
    parsedCredits,
    debitMatch,
    creditMatch,
    equationCheck,
    warnings
  }
}

// An amount due is not a transaction-total check. Explicitly distinguish absent and partial evidence.
export function statementCheckStatus(check){
 if(!check)return 'unavailable'
 if(check.debitMatch===false||check.creditMatch===false)return 'mismatch'
 if(check.debitMatch===true&&check.creditMatch===true)return 'passed'
 if(check.equationCheck?.matches===true&&check.debitMatch===null&&check.creditMatch===null)return 'passed'
 if(check.debitMatch===true||check.creditMatch===true)return 'partial'
 return 'unavailable'
}

// Unified Import Health Indicator for every statement: Verified | Needs Review | Reconciliation Failed
export function computeImportHealth({statementCheck=null,balanceCheck=null,unmatchedCount=0,duplicateCount=0,importedCount=0,failed=false}={}){
  if(failed||(importedCount===0&&!duplicateCount)){
    return {level:'Reconciliation Failed',code:'failed',reason:'No valid transactions could be imported from this statement.'}
  }
  const st=statementCheckStatus(statementCheck)
  if(st==='mismatch'){
    return {level:'Reconciliation Failed',code:'failed',reason:statementCheck?.warnings?.join(' ')||'Parsed transaction totals differ from the statement summary.'}
  }
  if(balanceCheck&&balanceCheck.mismatches>0){
    return {level:'Reconciliation Failed',code:'failed',reason:`Running balance check failed on ${balanceCheck.mismatches} of ${balanceCheck.checked} rows — check row order or debit/credit signs.`}
  }
  const balOk=!!(balanceCheck&&balanceCheck.mismatches===0&&balanceCheck.checked>0)
  if((st==='passed'||balOk)&&unmatchedCount===0&&duplicateCount===0){
    const how=st==='passed'?'Parsed totals match the statement summary.':'Running balance verified across all rows.'
    return {level:'Verified',code:'verified',reason:how}
  }
  const reasons=[]
  if(st==='unavailable'){
    reasons.push(statementCheck?.totalDue!==null&&statementCheck?.totalDue!==undefined
      ?`Statement due (₹${statementCheck.totalDue.toLocaleString('en-IN')}) is separate from transaction totals — verify debits and credits manually.`
      :'Statement summary totals were not found in this file; review transactions manually.')
  }else if(st==='partial'){
    reasons.push('Only one of debit/credit summary totals matched — verify the remaining side.')
  }
  if(unmatchedCount>0)reasons.push(`${unmatchedCount} unmatched line${unmatchedCount===1?'':'s'} skipped.`)
  if(duplicateCount>0)reasons.push(`${duplicateCount} overlapping/duplicate row${duplicateCount===1?'':'s'} skipped.`)
  return {level:'Needs Review',code:'review',reason:reasons.join(' ')||'Review recognised amounts and categories before relying on totals.'}
}

// Inspect CSV lines to find the header row (skipping HDFC/SBI/ICICI metadata preamble rows).
export function detectHeaders(lines){
  const cleaned=(lines||[]).map(l=>String(l||'').replace(/^\uFEFF/,'').trim()).filter(Boolean)
  for(let i=0;i<Math.min(cleaned.length,30);i++){
    const line=cleaned[i]
    const sep=detectSep(line)
    const raw=cells(line,sep)
    if(raw.length<3)continue
    const norm=raw.map(normHeader)
    if(norm.some(v=>DATE_HEADER_RE.test(v))&&norm.some(v=>DESC_HEADER_RE.test(v)||AMOUNT_HEADER_RE.test(v)||DEBIT_HEADER_RE.test(v)||CREDIT_HEADER_RE.test(v))){
      return {index:i,sep,headers:raw,norm,preamble:cleaned.slice(0,i)}
    }
  }
  return null
}

function normDirection(raw){
  if(/^(debit|dr|d|expense|withdrawal|outflow|spent)$/i.test(raw))return 'debit'
  if(/^(credit|cr|c|income|deposit|inflow|received|refund)$/i.test(raw))return 'credit'
  return ''
}

function flipDirection(dir){
  return dir==='debit'?'credit':dir==='credit'?'debit':dir
}

function extractTime(str){
  const m=String(str||'').match(/\b([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/)
  return m?m[1]+':'+m[2]:'00:00'
}

function checkRunningBalances(rows){
  const withBal=rows.filter(r=>typeof r.balance==='number'&&Number.isFinite(r.balance))
  if(withBal.length<2||withBal.length!==rows.length)return null
  let checked=0,mismatches=0
  // Detect ascending vs descending chronological order by comparing endpoints
  const checkSeq=seq=>{
    let ok=0,bad=0
    for(let i=1;i<seq.length;i++){
      const prev=seq[i-1],curr=seq[i]
      const delta=curr.direction==='credit'?curr.amount:-curr.amount
      const expected=Math.round((prev.balance+delta)*100)/100
      if(Math.abs(expected-curr.balance)<=0.05)ok++;else bad++
    }
    return {ok,bad}
  }
  const fwd=checkSeq(withBal),rev=checkSeq([...withBal].reverse())
  const best=rev.ok>fwd.ok?rev:fwd
  checked=best.ok+best.bad;mismatches=best.bad
  return {checked,matched:best.ok,mismatches}
}

export function parseLines(lines,pdf=false,options={}){
  const rows=[],miss=[]
  const flipSigns=!!options.flipSigns
  const map=options.mapping||null
  let header=null,sep=',',rawHeaders=[],preamble=[],detectedFormat='',startIndex=0

  const headSample=(lines||[]).slice(0,40).join(' ')
  const isCardPdf=pdf&&/credit\s*card|card\s+statement|total\s+(?:amount|payment)\s+due|payment\s+due\s+date/i.test(headSample)
  if(!pdf){
    const detected=detectHeaders(lines)
    if(detected){
      header=detected.norm;rawHeaders=detected.headers;sep=detected.sep;preamble=detected.preamble
      detectedFormat=detectBankFormat(rawHeaders,preamble,false,false)
      startIndex=detected.index+1
    }else{
      const first=(lines||[]).map(l=>String(l||'').replace(/^\uFEFF/,'').trim()).find(Boolean)||''
      sep=detectSep(first);rawHeaders=cells(first,sep);header=rawHeaders.map(normHeader)
      if(rawHeaders.length<3)throw Error('Missing CSV headers. Check the CSV template.')
      detectedFormat='Custom CSV';startIndex=1
    }
  }else{
    detectedFormat=detectBankFormat([],lines.slice(0,30),true,isCardPdf)
  }
  const detectedAccountType=(isCardPdf||/credit\s*card|onecard|american express/i.test(detectedFormat)||/credit\s*card/i.test(headSample))?'Credit card':'Savings'
  const specificBank=KNOWN_BANKS.includes(detectedFormat)?detectedFormat:''
  const suggestedNickname=specificBank?`${specificBank} ${detectedAccountType}`:(detectedAccountType==='Credit card'?'Credit card':'')

  const nonEmpty=(lines||[]).map(l=>String(l||'').replace(/^\uFEFF/,'').trim()).filter(Boolean)
  const iterLines=pdf?nonEmpty:nonEmpty.slice(startIndex)

  const colIndex=(key,re)=>{
    if(map&&Object.hasOwn(map,key)){
      const v=map[key]
      if(v===''||v===null||v===undefined||Number(v)<0)return -1
      return Number(v)
    }
    return header.findIndex(v=>re.test(v))
  }

  const idxDate=pdf?-1:colIndex('date',header.some(v=>DATE_HEADER_RE.test(v)&&!/^valued(?:ate|t)$/.test(v))?/^(date|transactiondate|txndate|trandate|transdate|postingdate|txndatetime|dateoftransaction|bookingdate)$/:DATE_HEADER_RE)
  const idxDesc=pdf?-1:colIndex('merchant',DESC_HEADER_RE)
  const idxCat=pdf?-1:colIndex('category',/^category$/)
  const idxRef=pdf?-1:colIndex('reference',REF_HEADER_RE)
  const idxAcct=pdf?-1:colIndex('account',/^(account|bank|accountname)$/)
  const idxType=pdf?-1:colIndex('type',/^accounttype$/)
  const idxTime=pdf?-1:colIndex('time',/^time$/)
  const idxDebit=pdf?-1:colIndex('debit',DEBIT_HEADER_RE)
  const idxCredit=pdf?-1:colIndex('credit',CREDIT_HEADER_RE)
  const idxAmt=pdf?-1:colIndex('amount',AMOUNT_HEADER_RE)
  const idxDir=pdf?-1:colIndex('direction',DIR_HEADER_RE)
  const idxBal=pdf?-1:colIndex('balance',BAL_HEADER_RE)

  for(const line of iterLines){
    let date,merchant,amount,dir,category='',reference='',time='00:00',account='',type='',balance=undefined
    if(pdf){
      if(PDF_NOISE_RE.test(line))continue
      // Strip optional second date (Value Date) used by SBI/Axis/ICICI PDFs, plus optional HH:MM(:SS)
      let rest=line
      const d1=rest.match(/^(\d{1,2}[\s./-]+(?:[a-zA-Z]{3,9}|\d{1,2})[\s./-]+\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})\s+(.*)$/)
      if(!d1)continue
      date=dateOf(d1[1])
      rest=d1[2].trim()
      const d2=rest.match(/^(\d{1,2}[./-](?:[a-zA-Z]{3,9}|\d{1,2})[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})\s+(.*)$/)
      if(d2&&dateOf(d2[1]))rest=d2[2].trim()
      const tMatch=rest.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s+(.*)$/)
      if(tMatch){time=tMatch[1]+':'+tMatch[2];rest=tMatch[3].trim()}
      // Right-to-left PDF amount parsing (prevents 12-digit UPI UTR/RRN from being parsed as rupees!)
      const parsedTail=parsePdfAmountTail(rest,isCardPdf||detectedAccountType==='Credit card')
      if(!parsedTail){if(/\d/.test(rest))miss.push(line);continue}
      merchant=parsedTail.merchant
      amount=parsedTail.amount
      dir=parsedTail.dir
      if(parsedTail.reference)reference=parsedTail.reference
      if(parsedTail.hintedCategory)category=parsedTail.hintedCategory
      if(parsedTail.balance!==undefined)balance=parsedTail.balance
    }else{
      const c=cells(line,sep)
      if(!c.length||c.every(v=>!v))continue
      // Skip repeated headers or footer summary lines cleanly
      if(c.length===header.length&&DATE_HEADER_RE.test(normHeader(c[idxDate]??'')))continue
      if(c.length<Math.max(idxDate,idxDesc)+1){miss.push(line);continue}
      const at=i=>(i>=0&&i<c.length?c[i]:'')
      date=dateOf(at(idxDate))
      merchant=at(idxDesc)
      if(!date){if(PDF_NOISE_RE.test(line))continue;miss.push(line);continue}
      category=at(idxCat);reference=at(idxRef);account=at(idxAcct);type=at(idxType)
      time=extractTime(at(idxTime)||at(idxDate))
      const rawBal=at(idxBal)
      if(rawBal){
        const b=parseAmountCell(rawBal)
        if(Number.isFinite(b.value)&&!/^(-|--|nil|n\/a|na)$/i.test(rawBal))balance=b.dir==='dr'?-Math.abs(b.value):b.dir==='cr'?Math.abs(b.value):b.value
      }
      const debitRaw=at(idxDebit),creditRaw=at(idxCredit)
      if(idxDebit>=0||idxCredit>=0){
        const d=parseAmountCell(debitRaw),b=parseAmountCell(creditRaw)
        if(!Number.isFinite(d.value)||!Number.isFinite(b.value)||(!d.empty&&!b.empty)||(d.empty&&b.empty)){miss.push(line);continue}
        amount=Math.abs(!d.empty?d.value:b.value)
        dir=!d.empty?'dr':'cr'
      }else{
        const val=parseAmountCell(at(idxAmt))
        if(val.empty||!Number.isFinite(val.value)){miss.push(line);continue}
        amount=Math.abs(val.value)
        const dirCell=at(idxDir)
        dir=normDirection(dirCell)||val.dir||(val.value<0?'dr':'cr')
      }
    }
    let direction=normDirection(dir)
    if(flipSigns)direction=flipDirection(direction)
    if(!date||!merchant||!amount||!direction){miss.push(line);continue}
    const inferred=category?null:predict(merchant)
    rows.push({
      date,
      merchant:merchant.slice(0,180),
      amount:Math.round(Math.abs(amount)*100)/100,
      direction,
      category:category||inferred.label,
      categoryHint:inferred?.name?{label:inferred.label,example:inferred.name,similarity:Math.round(inferred.score*100)}:null,
      reference,
      time,
      account,
      type,
      channel:pdf?'PDF':'Statement',
      ...(balance!==undefined?{balance}:{})
    })
  }
  const balanceCheck=checkRunningBalances(rows)
  const statementCheck=pdf?extractStatementSummary(nonEmpty,rows):null
  return {rows,miss,headers:rawHeaders,detectedFormat,detectedBank:specificBank,detectedAccountType,suggestedNickname,balanceCheck,statementCheck}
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
        let g=groups.find(g=>Math.abs(g.y-y)<2.5)
        if(!g){g={y,items:[]};groups.push(g)}
        g.items.push({x,str:item.str.trim()})
      }
      for(const g of groups.sort((a,b)=>b.y-a.y))lines.push(g.items.sort((a,b)=>a.x-b.x).map(i=>i.str).join(' '))
    }
    return lines
  }finally{await doc.destroy()}
}
