import { formatDay, formatINR } from "./format.js";
                                                                

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const DUPLICATE_WINDOW = 10 * MINUTE;
export const TRANSFER_WINDOW = DAY;
export const REPAYMENT_WINDOW = 3 * DAY;
export const REFUND_WINDOW = 30 * DAY;

function timestamp(a       )         {
  const [y, m, d] = a.date.split("-").map(Number);
  const [hh, mm] = a.time.split(":").map(Number);
  return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0);
}

                    
             
                 
                      
 

/**
 * Classifies every alert and explains why. Pure: same input, same output.
 * Order matters: duplicates first, then card bill payments, own-account
 * transfers, refunds; whatever is left is real spending or income.
 */
export function reconcile(
  alerts                  ,
  accounts                    ,
  overrides                                 = {},
)               {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const label = (id        ) => {
    const acc = accountById.get(id);
    return acc ? `${acc.name} ••${acc.last4}` : "another account";
  };
  const isCard = (id        ) => accountById.get(id)?.type === "credit_card";
  const isOwnBank = (id        ) => accountById.get(id)?.type === "savings";

  const sorted = [...alerts].sort((a, b) => timestamp(a) - timestamp(b) || a.id.localeCompare(b.id));
  const decided = new Map                  ();

  // 1. Duplicate alerts: the same movement reported more than once.
  const kept          = [];
  for (const a of sorted) {
    const original = kept.find((o) => {
      if (o.accountId !== a.accountId || o.direction !== a.direction || o.amount !== a.amount) {
        return false;
      }
      if (a.reference && o.reference) return a.reference === o.reference;
      return o.merchant === a.merchant && timestamp(a) - timestamp(o) <= DUPLICATE_WINDOW;
    });
    if (original) {
      const why =
        a.reference && original.reference
          ? `with the same reference (${a.reference})`
          : "within a few minutes";
      decided.set(a.id, {
        kind: "duplicate",
        reason: `${original.source} already reported this ${formatINR(a.amount)} ${a.direction} on ${label(a.accountId)} ${why}. It is counted once, not twice.`,
        linkedIds: [original.id],
      });
    } else {
      kept.push(a);
    }
  }

  const open = () => kept.filter((a) => !decided.has(a.id));

  // 2. Credit card bill payments: bank debit matched to a payment on the card.
  for (const credit of open()) {
    if (credit.direction !== "credit" || !isCard(credit.accountId) || credit.category === "Rewards") continue;
    const debit = open().find(
      (d) =>
        d.direction === "debit" &&
        isOwnBank(d.accountId) &&
        d.amount === credit.amount &&
        Math.abs(timestamp(d) - timestamp(credit)) <= REPAYMENT_WINDOW,
    );
    if (!debit) continue;
    const reason = `${formatINR(debit.amount)} paid from ${label(debit.accountId)} on ${formatDay(debit.date)} matches a payment received on ${label(credit.accountId)}. Your card purchases are already counted one by one, so the bill payment is not counted again.`;
    decided.set(debit.id, { kind: "card_repayment", reason, linkedIds: [credit.id] });
    decided.set(credit.id, { kind: "card_repayment", reason, linkedIds: [debit.id] });
  }

  // 3. Transfers between the user's own bank accounts.
  for (const debit of open()) {
    if (debit.direction !== "debit" || !isOwnBank(debit.accountId)) continue;
    const credit = open().find(
      (c) =>
        c.direction === "credit" &&
        isOwnBank(c.accountId) &&
        c.accountId !== debit.accountId &&
        c.amount === debit.amount &&
        Math.abs(timestamp(c) - timestamp(debit)) <= TRANSFER_WINDOW,
    );
    if (!credit) continue;
    const reason = `${formatINR(debit.amount)} left ${label(debit.accountId)} and the same amount arrived in ${label(credit.accountId)} on ${formatDay(credit.date)}. The money moved between your own accounts, so it is neither spending nor income.`;
    decided.set(debit.id, { kind: "internal_transfer", reason, linkedIds: [credit.id] });
    decided.set(credit.id, { kind: "internal_transfer", reason, linkedIds: [debit.id] });
  }

  // 4. Refunds: money back from a merchant the user paid earlier.
  const returned = new Map               ();
  for (const credit of open()) {
    if (credit.direction !== "credit") continue;
    const purchase = [...open()].reverse().find(
      (d) =>
        d.direction === "debit" &&
        d.accountId === credit.accountId &&
        d.merchant === credit.merchant &&
        Math.round(d.amount*100) - (returned.get(d.id) ?? 0) >= Math.round(credit.amount*100) &&
        timestamp(d) < timestamp(credit) &&
        timestamp(credit) - timestamp(d) <= REFUND_WINDOW,
    );
    if (!purchase) continue;
    returned.set(purchase.id,(returned.get(purchase.id) ?? 0)+Math.round(credit.amount*100));
    decided.set(credit.id, {
      kind: "refund",
      reason: `${credit.merchant} sent ${formatINR(credit.amount)} back to ${label(credit.accountId)} after your ${formatINR(purchase.amount)} purchase on ${formatDay(purchase.date)}. It is subtracted from your spending.`,
      linkedIds: [purchase.id],
    });
  }

  // 5. Everything else is real money in or out.
  for (const a of open()) {
    decided.set(
      a.id,
      a.direction === "debit"
        ? {
            kind: "spend",
            reason: `A payment to ${a.merchant} from ${label(a.accountId)} with no matching transfer, card bill payment or duplicate alert. It counts towards your spending.`,
            linkedIds: [],
          }
        : {
            kind: "income",
            reason: `Money received from ${a.merchant} in ${label(a.accountId)} with no matching purchase or transfer. It counts as income.`,
            linkedIds: [],
          },
    );
  }

  return sorted.map((a) => {
    const auto = decided.get(a.id) ?? { kind: "spend"        , reason: "", linkedIds: [] };
    const override = overrides[a.id];
    const corrected = override !== undefined && override !== auto.kind;
    return {
      ...a,
      kind: corrected ? override : auto.kind,
      autoKind: auto.kind,
      reason: auto.reason,
      linkedIds: auto.linkedIds,
      corrected,
      reviewed: override !== undefined,
    };
  });
}

                          
                                                               
                   
                        
                     
                          
                    
                         
                     
                          
                  
                       
                                                                 
                         
                     
                 
 

export function summarize(transactions                       )          {
  const s          = {
    moneyOut: 0, moneyOutCount: 0,
    duplicates: 0, duplicatesCount: 0,
    transfers: 0, transfersCount: 0,
    repayments: 0, repaymentsCount: 0,
    refunds: 0, refundsCount: 0,
    actualSpending: 0, spendCount: 0,
    income: 0,
  };
  for (const t of transactions) {
    if (t.direction === "debit") {
      s.moneyOut += t.amount;
      s.moneyOutCount += 1;
      if (t.kind === "duplicate") { s.duplicates += t.amount; s.duplicatesCount += 1; }
      else if (t.kind === "internal_transfer") { s.transfers += t.amount; s.transfersCount += 1; }
      else if (t.kind === "card_repayment") { s.repayments += t.amount; s.repaymentsCount += 1; }
      else if (t.kind === "spend") { s.spendCount += 1; }
    } else if (t.kind === "refund") {
      s.refunds += t.amount;
      s.refundsCount += 1;
    } else if (t.kind === "income") {
      s.income += t.amount;
    }
  }
  s.actualSpending = s.moneyOut - s.duplicates - s.transfers - s.repayments - s.refunds;
  return s;
}

/** Net spending (purchases minus refunds) grouped by a key, largest first. */
export function spendingBy(
  transactions                       ,
  key                           ,
)                                                   {
  const totals = new Map                                           ();
  for (const t of transactions) {
    const signed =
      t.direction === "debit" && t.kind === "spend" ? t.amount
      : t.direction === "credit" && t.kind === "refund" ? -t.amount
      : null;
    if (signed === null) continue;
    const entry = totals.get(key(t)) ?? { amount: 0, count: 0 };
    entry.amount += signed;
    entry.count += 1;
    totals.set(key(t), entry);
  }
  return [...totals.entries()]
    .map(([k, v]) => ({ key: k, ...v }))
    .sort((a, b) => b.amount - a.amount);
}
