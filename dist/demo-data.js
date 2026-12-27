                                                         

// Synthetic demonstration data. No real person, account or transaction.
// Totals shown in the app are always calculated from these rows, never typed in.

export const DEMO_ACCOUNTS                     = [
  { id: "hdfc", name: "HDFC Salary", bank: "HDFC Bank", type: "savings", last4: "4521" },
  { id: "icici", name: "ICICI Savings", bank: "ICICI Bank", type: "savings", last4: "8830" },
  { id: "axis", name: "Axis Savings", bank: "Axis Bank", type: "savings", last4: "1107" },
  { id: "regalia", name: "HDFC Regalia Card", bank: "HDFC Bank", type: "credit_card", last4: "9012" },
  { id: "axiscard", name: "Axis ACE Card", bank: "Axis Bank", type: "credit_card", last4: "3344" },
];

            
              
               
                    
                       
                 
                   
                   
                  
                 
                     
  

// Independent monthly histories. Only recurring commitments repeat.
function november()        {
  return [
    [1, "08:35", "hdfc", "credit", 120000, "Acme Technologies Pvt Ltd", "Salary", "NEFT", "HDFC Bank email"],
    [1, "11:20", "hdfc", "debit", 18000, "Rent - S. Sharma", "Housing", "UPI", "HDFC Bank email", "RNT"],
    [2, "17:05", "axiscard", "debit", 4999, "Amazon", "Shopping", "Card", "Axis Card email"],
    [3, "07:55", "icici", "debit", 120, "Namma Metro", "Transport", "UPI", "ICICI Bank email", "MET81"],
    [3, "07:56", "icici", "debit", 120, "Namma Metro", "Transport", "UPI", "Google Pay email", "MET81"],
    [3, "07:58", "icici", "debit", 120, "Namma Metro", "Transport", "UPI", "ICICI Bank email", "MET82"],
    [4, "20:15", "axis", "debit", 1250, "Airtel Broadband", "Bills & utilities", "UPI", "Axis Bank email", "FBR"],
    [5, "14:08", "regalia", "debit", 1986, "More Supermarket", "Groceries", "Card", "HDFC Card email"],
    [6, "09:18", "regalia", "debit", 3480, "MakeMyTrip", "Travel", "Card", "HDFC Card email"],
    [7, "13:50", "hdfc", "debit", 2000, "ATM cash withdrawal", "Cash", "ATM", "HDFC Bank email"],
    [9, "23:58", "hdfc", "debit", 7500, "Transfer to Axis ••1107", "Transfers", "IMPS", "HDFC Bank email"],
    [10, "00:03", "axis", "credit", 7500, "Transfer from HDFC ••4521", "Transfers", "IMPS", "Axis Bank email"],
    [11, "18:09", "icici", "debit", 899, "BookMyShow", "Entertainment", "UPI", "ICICI Bank email", "BMS"],
    [12, "10:30", "hdfc", "debit", 12480, "HDFC Regalia bill payment", "Card payments", "NetBanking", "HDFC Bank email"],
    [14, "08:40", "regalia", "credit", 12480, "Payment received", "Card payments", "NetBanking", "HDFC Card email"],
    [15, "16:39", "hdfc", "debit", 375, "Chai Point", "Food & dining", "UPI", "HDFC Bank email", "CHAI"],
    [18, "06:00", "axiscard", "debit", 649, "Netflix", "Entertainment", "Card", "Axis Card email"],
    [20, "12:22", "axiscard", "debit", 2180, "Indian Oil", "Transport", "Card", "Axis Card email"],
    [21, "11:45", "axis", "debit", 1380, "Dental clinic", "Health", "UPI", "Axis Bank email", "DNT"],
    [23, "19:41", "hdfc", "debit", 756, "Blinkit", "Groceries", "UPI", "HDFC Bank email", "BLK"],
    [24, "21:03", "regalia", "debit", 840, "Udupi Kitchen", "Food & dining", "Card", "HDFC Card email"],
    [25, "02:00", "axis", "credit", 201, "Axis savings interest", "Interest", "Bank", "Axis Bank email"],
    [28, "15:12", "icici", "debit", 1620, "BESCOM Electricity", "Bills & utilities", "UPI", "ICICI Bank email", "ELEC"],
  ];
}

function december()        {
  return [
    [1, "09:12", "hdfc", "credit", 120000, "Acme Technologies Pvt Ltd", "Salary", "NEFT", "HDFC Bank email"],
    [1, "10:05", "hdfc", "debit", 18000, "Rent - S. Sharma", "Housing", "UPI", "HDFC Bank email", "UPI601"],
    [2, "08:40", "hdfc", "debit", 10000, "Transfer to ICICI ••8830", "Transfers", "IMPS", "HDFC Bank email"],
    [2, "08:41", "icici", "credit", 10000, "Transfer from HDFC ••4521", "Transfers", "IMPS", "ICICI Bank email"],
    [3, "13:42", "hdfc", "debit", 486, "Swiggy", "Food & dining", "UPI", "HDFC Bank email", "UPI603"],
    [4, "19:20", "regalia", "debit", 2340, "BigBasket", "Groceries", "Card", "HDFC Card email"],
    [5, "19:05", "hdfc", "debit", 3000, "ATM cash withdrawal", "Cash", "ATM", "HDFC Bank email"],
    [6, "09:31", "icici", "debit", 312, "Uber", "Transport", "UPI", "ICICI Bank email", "UPI606"],
    [7, "21:15", "axiscard", "debit", 1500, "IRCTC", "Transport", "Card", "Axis Card email"],
    [7, "16:47", "regalia", "debit", 3499, "Croma", "Shopping", "Card", "HDFC Card email"],
    [8, "11:02", "hdfc", "debit", 1860, "BESCOM Electricity", "Bills & utilities", "UPI", "HDFC Bank email", "UPI608"],
    [8, "11:04", "hdfc", "debit", 1860, "BESCOM Electricity", "Bills & utilities", "UPI", "PhonePe email", "UPI608"],
    [9, "20:48", "regalia", "debit", 742, "Zomato", "Food & dining", "Card", "HDFC Card email"],
    [10, "10:30", "hdfc", "debit", 16500, "HDFC Regalia bill payment", "Card payments", "NetBanking", "HDFC Bank email"],
    [10, "18:10", "regalia", "credit", 16500, "Payment received", "Card payments", "NetBanking", "HDFC Card email"],
    [11, "15:22", "axiscard", "credit", 1500, "IRCTC", "Transport", "Card", "Axis Card email"],
    [12, "08:15", "hdfc", "debit", 666, "Jio Prepaid", "Bills & utilities", "UPI", "HDFC Bank email", "UPI612"],
    [13, "14:05", "regalia", "debit", 6298, "Myntra", "Shopping", "Card", "HDFC Card email"],
    [14, "18:30", "icici", "debit", 840, "PVR INOX", "Entertainment", "UPI", "ICICI Bank email", "UPI614"],
    [14, "18:31", "icici", "debit", 840, "PVR INOX", "Entertainment", "UPI", "Google Pay email", "UPI614"],
    [15, "09:00", "icici", "debit", 5000, "Transfer to Axis ••1107", "Transfers", "IMPS", "ICICI Bank email"],
    [15, "09:02", "axis", "credit", 5000, "Transfer from ICICI ••8830", "Transfers", "IMPS", "Axis Bank email"],
    [16, "08:22", "regalia", "debit", 2500, "HP Petrol Pump", "Transport", "Card", "HDFC Card email"],
    [17, "12:40", "axis", "debit", 1120, "Apollo Pharmacy", "Health", "UPI", "Axis Bank email", "UPI617"],
    [18, "06:00", "axiscard", "debit", 649, "Netflix", "Entertainment", "Card", "Axis Card email"],
    [19, "21:10", "hdfc", "debit", 615, "Swiggy", "Food & dining", "UPI", "HDFC Bank email", "UPI619"],
    [20, "10:12", "axis", "debit", 8500, "Axis ACE bill payment", "Card payments", "NetBanking", "Axis Bank email"],
    [21, "09:45", "axiscard", "credit", 8500, "Payment received", "Card payments", "NetBanking", "Axis Card email"],
    [21, "16:30", "regalia", "credit", 3000, "Myntra", "Shopping", "Card", "HDFC Card email"],
    [22, "17:55", "regalia", "debit", 2199, "Decathlon", "Shopping", "Card", "HDFC Card email"],
    [23, "11:35", "hdfc", "debit", 2300, "DMart", "Groceries", "UPI", "HDFC Bank email", "UPI623"],
    [23, "11:36", "hdfc", "debit", 2300, "DMart", "Groceries", "UPI", "Google Pay email", "UPI623"],
    [25, "02:00", "axis", "credit", 214, "Axis savings interest", "Interest", "Bank", "Axis Bank email"],
    [26, "20:20", "icici", "debit", 574, "Zomato", "Food & dining", "UPI", "ICICI Bank email", "UPI626"],
  ];
}

// Deterministic synthetic histories with varied daily purchases and one-off events.
function history(m        )        {
  let seed = m * 15731;
  const next = (n        ) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pad = (n        ) => String(n).padStart(2,'0');
  const recurring = m===11 ? november() : m===12 ? december() : [];
  const sources                        = {hdfc:'HDFC Bank email',icici:'ICICI Bank email',axis:'Axis Bank email',regalia:'HDFC Card email',axiscard:'Axis Card email'};
  function add(day       , account       , amount       , merchant       , category       , time       , channel='UPI', ref        ){
    recurring.push([day,time,account,amount<0?'credit':'debit',Math.abs(amount),merchant,category,channel,sources[account] ,ref]);
  }
  let budget=0;
  if(m>=11){
    // Replace a few large discretionary expenses with many smaller purchases.
    const replace=m===11?['MakeMyTrip','Indian Oil','More Supermarket','Udupi Kitchen','Blinkit']:['Croma','BigBasket','HP Petrol Pump','Decathlon'];
    for(let i=recurring.length-1;i>=0;i--)if(replace.includes(recurring[i] [5])) budget+=recurring.splice(i,1)[0] [4];
  } else {
    const day=4+next(18), bill=8000+next(18000), shift=3000+next(9000);
    add(1,'hdfc',-120000,'Acme Technologies Pvt Ltd','Salary','09:00','NEFT');
    add(1,'hdfc',18000,'Rent - S. Sharma','Housing','11:00');
    add(18,'axiscard',m<6?499:649,'Netflix','Entertainment','06:00','Card');
    add(7,'axis',950+next(1250),'BESCOM Electricity','Bills & utilities','17:22');
    add(day,'hdfc',bill,'Axis ACE bill payment','Card payments','14:20','NetBanking');
    add(day+next(3),'axiscard',-bill,'Payment received','Card payments','19:35','NetBanking');
    add(3,'hdfc',shift,'Transfer to ICICI ••8830','Transfers','08:41','IMPS');
    add(3,'icici',-shift,'Transfer from HDFC ••4521','Transfers','08:43','IMPS');
    const events                          =[
      ['Running shoes',2890,'Shopping'],['Coorg homestay',5200,'Travel'],['Laptop repair',4600,'Electronics'],
      ['Air cooler',6890,'Home'],['Intercity coach',1800,'Travel'],['Book fair',1750,'Education'],
      ['Dental checkup',2100,'Health'],['Furniture store',9200,'Home'],['Photography class',3200,'Education'],['Festival gifts',5750,'Shopping']];
    const [name,n,cat]=events[m-1] ;
    add(12+next(9),'regalia',n,name,cat,'13:24','Card');
    if(m===2)add(27,'axiscard',3400,'Hillview Hotel','Travel','15:25','Card');
    if(m===3)add(3,'axiscard',-3400,'Hillview Hotel','Travel','10:42','Card');
    if(m===4){add(23,'regalia',-1100,name,cat,'11:32','Card');add(26,'regalia',-520,name,cat,'16:40','Card')}
    if(m===5)add(22,'regalia',-1550,name,cat,'12:11','Card');
    if(m===6)add(25,'axis',-275,'Reward cashback','Rewards','08:30','Bank');
    if(m===7){add(6,'icici',720,'City Taxi','Transport','12:26','UPI','CAB');recurring.push([6,'12:30','icici','debit',720,'City Taxi','Transport','UPI','PhonePe email','CAB'])}
    if(m===8){add(9,'axis',950,'Event ticket','Entertainment','12:00');add(9,'axis',-950,'Event ticket','Entertainment','12:09')}
    if(m===9)add(11,'icici',3000,'ATM cash withdrawal','Cash','19:20','ATM');
    if(m===10)add(29,'axiscard',-350,'Festival rewards','Rewards','09:00','Card');
  }
  const pool=[
    ['Food & dining','Filter coffee','Chai Point','Udupi Cafe','MTR','Swiggy','Darshini','Dosa Corner','Zomato'],
    ['Transport','BMTC','Rapido','Metro recharge','Auto fare','Ola Cabs','Parking'],
    ['Groceries','Milk delivery','Fresh vegetables','Zepto','Fruit market','More Supermarket','Blinkit','BigBasket'],
    ['Household','Laundry','Stationery','Hardware store','Water delivery','Local market'],
    ['Health','Medical store','Pharmacy'],['Shopping','Bookshop','DMart','IKEA','Decathlon']];
  const daily      =[];
  const count=[82,87,91,89,102,86,95,98,90,101,82,91][m-1] -recurring.filter(r=>r[3]==='debit'&&!['Transfers','Card payments'].includes(r[6])&&!['Google Pay email','PhonePe email'].includes(r[8])).length;
  for(let i=0;i<count;i++){
    const group=pool[[0,1,2,3,4,5,0,1,2,0,1,2][next(12)] ] ;
    const day=1+Math.floor(i*new Date(2026,m,0).getDate()/count);
    const acct=['hdfc','icici','axis','regalia','axiscard'][next(5)] ;
    daily.push([day,pad(7+next(15))+':'+pad(next(60)),acct,'debit',30+next(170)+next(4)*next(135),group[1+next(group.length-1)] ,group[0] ,acct==='regalia'||acct==='axiscard'?'Card':'UPI',sources[acct] ,'TX'+pad(m)+'X'+i+'D']);
  }
  if(budget){
    let remaining=daily.reduce((a,r)=>a+r[4],0);
    for(const r of daily){const value=Math.round(budget*r[4]/remaining);remaining-=r[4];budget-=value;r[4]=value}
  }
  return [...recurring,...daily];
}

function build(month        )          {
  const mm = month.slice(5);
  return history(Number(mm)).map((row, index)        => {
    const [day, time, accountId, direction, amount, merchant, category, channel, source, reference] = row;
    const dd = String(day).padStart(2, "0");
    const alert        = {
      id: `v3-${month}-${String(index + 1).padStart(2, "0")}`,
      date: `${month}-${category==="Salary" && Number(mm)%2===0?"02":dd}`,
      time,
      accountId,
      direction,
      amount,
      merchant,
      category,
      channel,
      source,
    };
    if (reference) alert.reference = `${reference}${mm}${dd}`;
    return alert;
  });
}

export const DEMO_ALERTS                   = Array.from({length:12},(_,i)=>build("2026-"+String(i+1).padStart(2,"0"))).flat();
