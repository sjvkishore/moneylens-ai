import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseLines, detectHeaders } from './dist/statements.js'

// 1. Regression: built-in sample.csv (11 rows, December debit total = ₹7,380)
const sample = await readFile(new URL('./dist/sample.csv', import.meta.url), 'utf8')
const sRes = parseLines(sample.split(/\r?\n/), false)
assert.equal(sRes.rows.length, 11)
assert.equal(sRes.miss.length, 0)
const decDebit = sRes.rows.filter(r => r.date.startsWith('2026-12') && r.direction === 'debit').reduce((s, r) => s + r.amount, 0)
assert.equal(decDebit, 7380)

// 2. HDFC Bank CSV with metadata preamble + UTF-8 BOM + running balance
const hdfc = [
  '\uFEFFHDFC Bank Ltd.,Savings Account Statement',
  'Account No: XXXX1234',
  '',
  'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
  '01/12/26,SALARY CREDIT,REF001,01/12/26,,50000.00,70000.00',
  '02/12/26,UPI-SWIGGY-BANGALORE,REF002,02/12/26,450.50,,69549.50',
  '05/12/26,POS MYNTRA,REF003,05/12/26,2000.00,,67549.50'
]
const hRes = parseLines(hdfc, false)
assert.equal(hRes.detectedFormat, 'HDFC Bank')
assert.equal(hRes.rows.length, 3)
assert.equal(hRes.rows[0].direction, 'credit')
assert.equal(hRes.rows[1].direction, 'debit')
assert.equal(hRes.rows[1].category, 'Food & dining')
assert.equal(hRes.balanceCheck.mismatches, 0)
assert.equal(hRes.balanceCheck.matched, 2)

// 3. ICICI Bank CSV (Transaction Remarks, Deposits before Withdrawals)
const icici = [
  'ICICI Bank Savings Statement',
  'Value Date,Transaction Date,Cheque Number,Transaction Remarks,Deposits (Cr),Withdrawals (Dr),Balance',
  '01-Dec-2026,01-Dec-2026,-,NEFT PAYROLL,80000.00,0.00,85000.00',
  '03-Dec-2026,03-Dec-2026,UPI99,UPI/ZEPTO GROCERIES,0.00,620.00,84380.00'
]
const iRes = parseLines(icici, false)
assert.equal(iRes.detectedFormat, 'ICICI Bank')
assert.equal(iRes.rows.length, 2)
assert.equal(iRes.rows[0].direction, 'credit')
assert.equal(iRes.rows[1].direction, 'debit')
assert.equal(iRes.rows[1].amount, 620)
assert.equal(iRes.balanceCheck.mismatches, 0)

// 4. SBI CSV (Txn Date, Ref No./Cheque No.)
const sbi = [
  'State Bank of India',
  'Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance',
  '10 Dec 2026,10 Dec 2026,WDL TFR UPI/IRCTC,UTR123,1250.00,-,18750.00',
  '11 Dec 2026,11 Dec 2026,DEP TFR INTEREST,INT01,Nil,320.00,19070.00'
]
const sbiRes = parseLines(sbi, false)
assert.equal(sbiRes.detectedFormat, 'SBI')
assert.equal(sbiRes.rows.length, 2)
assert.equal(sbiRes.rows[0].category, 'Transport')
assert.equal(sbiRes.balanceCheck.mismatches, 0)

// 5. Axis Bank CSV with Init. Br + Kotak inline Cr/Dr + flipSigns (Actual Budget pattern)
const axis = [
  'Tran Date,Chq No,Particulars,Debit,Credit,Balance,Init. Br',
  '12-12-2026,123,APOLLO PHARMACY,850.00,,9150.00,001'
]
const aRes = parseLines(axis, false)
assert.equal(aRes.detectedFormat, 'Axis Bank')
assert.equal(aRes.rows[0].category, 'Health')

const card = [
  'Date,Merchant Name,Amount',
  '05/12/2026,AMAZON PAY INDIA,"1,299.00 Dr"',
  '07/12/2026,PAYMENT RECEIVED,"1,299.00 Cr"',
  '08/12/2026,REFUND MYNTRA,(500.00)'
]
const cRes = parseLines(card, false)
assert.equal(cRes.rows.length, 3)
assert.deepEqual(cRes.rows.map(r => r.direction), ['debit', 'credit', 'debit'])
assert.deepEqual(cRes.rows.map(r => r.amount), [1299, 1299, 500])

const flipped = parseLines([
  'Date,Description,Amount',
  '05/12/2026,SWIGGY,450.00',
  '07/12/2026,PAYMENT THANK YOU,-450.00'
], false, { flipSigns: true })
assert.deepEqual(flipped.rows.map(r => r.direction), ['debit', 'credit'])

// 6. Manual CSV column mapping override (Actual Budget pattern)
const custom = [
  'ColA,ColB,ColC,ColD',
  '15/12/2026,DMART READY,1200.00,DR'
]
assert.equal(detectHeaders(custom), null) // custom headers need mapping
const mapped = parseLines([
  'Date,Details,Value,Flag',
  '15/12/2026,DMART READY,1200.00,DR'
], false, { mapping: { date: 0, merchant: 1, amount: 2, direction: 3 } })
assert.equal(mapped.rows.length, 1)
assert.equal(mapped.rows[0].direction, 'debit')
assert.equal(mapped.rows[0].category, 'Shopping')

// 7. Indian PDF lines: 2 dates (Txn/Value), time, Cr/Dr, trailing balance, noise skipping
const pdfSample = [
  'Page 1 of 2',
  'Credit Card Statement Summary',
  '01/12/2026 01/12/2026 UPI/ZOMATO ORDER 499.00 DR 14,501.00',
  '03 Dec 2026 14:22:10 AMAZON PAY INDIA 1,299.00 DR',
  '05/12/2026 PAYMENT RECEIVED 1,798.00 CR',
  'Opening Balance 15,000.00',
  'Closing Balance 15,000.00'
]
const pRes = parseLines(pdfSample, true)
assert.equal(pRes.rows.length, 3)
assert.equal(pRes.miss.length, 0)
assert.equal(pRes.rows[0].direction, 'debit')
assert.equal(pRes.rows[0].amount, 499)
assert.equal(pRes.rows[1].time, '14:22')
assert.equal(pRes.rows[2].direction, 'credit')

// 8. Balance mismatch detection catches corrupted running balance
const badBal = [
  'Date,Description,Debit,Credit,Balance',
  '01/12/2026,A,100,,900',
  '02/12/2026,B,200,,500' // expected 700, got 500
]
const bRes = parseLines(badBal, false)
assert.equal(bRes.balanceCheck.mismatches, 1)
assert.equal(bRes.rows[0].category, 'Uncategorised')

console.log('PASS statements: sample.csv, HDFC, ICICI, SBI, Axis, Card Cr/Dr, flipSigns, manual mapping, PDF 2-date, balance check')

// Review regression: custom headers, transaction-date priority, PDF sign and balance.
const customMapped = parseLines(custom, false, {mapping:{date:0,merchant:1,amount:2,direction:3}})
assert.equal(customMapped.rows.length, 1)
assert.equal(customMapped.rows[0].direction, 'debit')
assert.equal(parseLines(custom, false).headers.length, 4)
assert.equal(parseLines(['Value Date,Transaction Date,Details,Debit','06/12/2026,05/12/2026,Test,10']).rows[0].date,'2026-12-05')
assert.equal(parseLines(['01/12/2026 TEST +100.00'], true, {flipSigns:true}).rows[0].direction,'debit')
const pdfBalance=parseLines(['01/12/2026 TEST 100.00 DR 900.00','02/12/2026 TEST 100.00 DR 800.00'],true)
assert.equal(pdfBalance.rows[0].balance,900)
assert.equal(pdfBalance.balanceCheck.matched,1)
console.log('PASS review: custom headers, transaction date, PDF sign override and balance')

// Regression: Axis Bank Credit Card PDF with 12-digit UPI UTR before real amount + summary check + auto-fill metadata
const axisCardPdf = [
  'Axis Bank Credit Card Statement',
  'Total Payment Due: 0.00',
  'Total Purchases / Debits: 49,000.00',
  'Total Payments / Credits: 98,999.00',
  '01/12/2023 ONLINE PAYMENT(HGABP09CDB0464231880) 49,999.00 Cr',
  '03/12/2023 RAZ*BSPLGAUTAM BUDDHAIN UTILITIES 49,000.00 Dr',
  '15/12/2023 UPI PAYMENT RECEIVED - 334943762184 25,000.00 Cr',
  '15/12/2023 UPI PAYMENT RECEIVED - 334943738111 24,000.00 Cr'
]
const axisRes = parseLines(axisCardPdf, true)
assert.equal(axisRes.detectedBank, 'Axis Bank')
assert.equal(axisRes.detectedAccountType, 'Credit card')
assert.equal(axisRes.suggestedNickname, 'Axis Bank Credit card')
assert.equal(axisRes.rows.length, 4)
assert.equal(axisRes.rows[2].amount, 25000)
assert.equal(axisRes.rows[2].direction, 'credit')
assert.equal(axisRes.rows[2].reference, '334943762184')
assert.equal(axisRes.rows[3].amount, 24000)
assert.equal(axisRes.rows[3].direction, 'credit')
assert.equal(axisRes.rows[3].reference, '334943738111')
assert.equal(axisRes.statementCheck.debitMatch, true)
assert.equal(axisRes.statementCheck.creditMatch, true)
assert.equal(axisRes.statementCheck.totalDue, 0)

// Mismatch warning caught when parsed debits don't match statement summary
const axisMismatch = parseLines([
  'Axis Bank Credit Card Statement',
  'Total Purchases / Debits: 50,000.00',
  '03/12/2023 STORE PURCHASE 1,000.00 Dr'
], true)
assert.equal(axisMismatch.statementCheck.debitMatch, false)
assert.ok(axisMismatch.statementCheck.warnings.length === 1)
console.log('PASS axis credit card PDF: UTR extracted to ref, real amounts & Cr/Dr preserved, summary check & auto-fill verified')

// Expanded bank coverage: HSBC, IndusInd, IDFC FIRST, OneCard, Amex
const hsbcRes = parseLines([
  'HSBC Credit Card Statement',
  '15/12/2023 UPI PAYMENT RECEIVED - 334943762184 12,500.00 Cr',
  '16/12/2023 SWIGGY BANGALORE 840.00 Dr'
], true)
assert.equal(hsbcRes.detectedBank, 'HSBC')
assert.equal(hsbcRes.detectedAccountType, 'Credit card')
assert.equal(hsbcRes.suggestedNickname, 'HSBC Credit card')
assert.equal(hsbcRes.rows[0].amount, 12500)
assert.equal(hsbcRes.rows[0].reference, '334943762184')
assert.equal(parseLines(['IDFC FIRST Bank Statement', 'Date,Description,Debit,Credit', '01/12/2026,Test,500,']).detectedBank, 'IDFC FIRST Bank')
assert.equal(parseLines(['IndusInd Bank Statement', 'Date,Description,Debit,Credit', '01/12/2026,Test,500,']).detectedBank, 'IndusInd Bank')
assert.equal(parseLines(['OneCard Statement', 'Date,Description,Amount', '01/12/2026,Test,500 Dr']).detectedAccountType, 'Credit card')
assert.equal(parseLines(['American Express Statement', 'Date,Description,Amount', '01/12/2026,Test,500 Dr']).detectedBank, 'American Express')
console.log('PASS expanded banks: HSBC, IDFC FIRST, IndusInd, OneCard, American Express verified')

import {statementCheckStatus} from './dist/statements.js'

const dueOnly=parseLines(['Credit Card Statement','Total Amount Due 50000','01/12/2026 Grocery 100 DR'],true)
assert.equal(statementCheckStatus(dueOnly.statementCheck),'unavailable')
assert.equal(statementCheckStatus({debitMatch:true,creditMatch:null}),'partial')
assert.equal(statementCheckStatus({debitMatch:true,creditMatch:true}),'passed')
assert.equal(statementCheckStatus({debitMatch:false,creditMatch:true}),'mismatch')
console.log('PASS V24 statement verification status distinguishes unavailable, partial, passed and mismatched checks')

import {computeImportHealth} from './dist/statements.js'

// Axis credit card PDF showing ₹8,221.90 due ONLY (no debit/credit totals) -> honestly Needs Review
const axisDueOnly = parseLines([
  'Axis Bank Credit Card Statement',
  'Total Payment Due: 8,221.90 Dr',
  '12/12/2026 SWIGGY BANGALORE RESTAURANTS 1,250.00Dr',
  '15/12/2026 BESCOM POWER UTILITIES 6,971.90Dr'
], true)
assert.equal(axisDueOnly.rows.length, 2)
assert.equal(axisDueOnly.rows[0].amount, 1250)
assert.equal(axisDueOnly.rows[0].category, 'Food & dining')
assert.equal(axisDueOnly.rows[1].amount, 6971.9)
assert.equal(axisDueOnly.rows[1].category, 'Bills & utilities')
assert.equal(axisDueOnly.statementCheck.totalDue, 8221.9)
assert.equal(statementCheckStatus(axisDueOnly.statementCheck), 'unavailable')
const dueHealth = computeImportHealth({ statementCheck: axisDueOnly.statementCheck, importedCount: 2 })
assert.equal(dueHealth.level, 'Needs Review')
assert.match(dueHealth.reason, /8,221\.9/)

// Axis credit card PDF with multi-column summary row -> Verified!
const axisTabular = parseLines([
  'Axis Bank Credit Card Statement',
  'Previous Balance Payments/Credits Purchases/Charges Total Payment Due Minimum Payment Due',
  '0.00 0.00 8,221.90 8,221.90 Dr 411.10 Dr',
  '12/12/2026 SWIGGY BANGALORE RESTAURANTS 1,250.00Dr',
  '15/12/2026 BESCOM POWER UTILITIES 6,971.90Dr'
], true)
assert.equal(axisTabular.statementCheck.previousBalance, 0)
assert.equal(axisTabular.statementCheck.reportedCredits, 0)
assert.equal(axisTabular.statementCheck.reportedDebits, 8221.9)
assert.equal(axisTabular.statementCheck.debitMatch, true)
assert.equal(axisTabular.statementCheck.creditMatch, true)
assert.equal(axisTabular.statementCheck.equationCheck.matches, true)
assert.equal(statementCheckStatus(axisTabular.statementCheck), 'passed')
assert.equal(computeImportHealth({ statementCheck: axisTabular.statementCheck, importedCount: 2 }).level, 'Verified')

// Mismatch -> Reconciliation Failed
const failHealth = computeImportHealth({ statementCheck: axisMismatch.statementCheck, importedCount: 1 })
assert.equal(failHealth.level, 'Reconciliation Failed')
console.log('PASS Axis ₹8,221.90 tabular summary, no-space Dr/Cr, category tags & Import Health Indicator verified')
