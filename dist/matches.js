                                                

                                                                                        
                                                               

/** A suggested adjustment the user can confirm, reject or correct. */
                        
             
                  
                                                   
                        
                                                                          
                        
                 
                                                               
                 
                      
               
 

const MATCH_TYPES                  = ["duplicate", "card_repayment", "internal_transfer", "refund"];

export function buildMatches(transactions                       )          {
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const seen = new Set        ();
  const matches          = [];

  for (const t of transactions) {
    if (!MATCH_TYPES.includes(t.autoKind) || seen.has(t.id)) continue;
    const linked = t.linkedIds.map((id) => byId.get(id)).filter((x)                  => !!x);
    const paired = t.autoKind === "card_repayment" || t.autoKind === "internal_transfer";
    const members = paired ? [t, ...linked] : [t];
    const context = paired ? [] : linked;
    members.forEach((m) => seen.add(m.id));

    const debit = members.find((m) => m.direction === "debit");
    const impact = paired ? (debit?.amount ?? 0) : t.amount;
    const status              = members.some((m) => m.corrected)
      ? "rejected"
      : members.every((m) => m.reviewed)
        ? "confirmed"
        : "pending";

    matches.push({
      id: members.map((m) => m.id).sort().join("+"),
      type: t.autoKind             ,
      members,
      context,
      reason: t.reason,
      impact,
      status,
      date: (debit ?? t).date,
    });
  }
  return matches;
}

/** What each member becomes when the user rejects the suggested match. */
export function rejectionKind(t            )       {
  return t.direction === "debit" ? "spend" : "income";
}

/** Editorial order for the synthetic walkthrough. Never promote a merchant in a private inbox. */
export function isFeaturedRefund(match       )          {
  return match.type === "refund" && match.members[0]?.merchant === "Myntra";
}

export function demoReviewOrder(a       , b       )         {
  const priority = (m       ) => isFeaturedRefund(m) ? 2 :
    m.type === "duplicate" && m.members[0]?.merchant === "Namma Metro" ? 1 : 0;
  return priority(b) - priority(a) || b.impact - a.impact;
}
