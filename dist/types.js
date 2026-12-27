                  
           
            
               
                    
                       
             

                                           

                          
             
               
               
                                  
                
 

/** One transaction alert as it arrived (bank email, UPI app notice, card alert). */
                        
             
                               
               
                          
               
                    
                       
               
                 
                   
                   
                  
                 
                     
 

                                           
             
                                                                             
                 
                                                                  
                 
                                                
                      
                     
                                                                        
                    
 

export const KINDS                  = [
  "spend",
  "income",
  "duplicate",
  "card_repayment",
  "internal_transfer",
  "refund",
];

export function isKind(value         )                {
  return typeof value === "string" && (KINDS                     ).includes(value);
}

export const KIND_LABEL                       = {
  spend: "Spending",
  income: "Income",
  duplicate: "Duplicate alert",
  card_repayment: "Card bill payment",
  internal_transfer: "Own-account transfer",
  refund: "Refund",
};

/** Kinds a user may choose when correcting a transaction, by direction. */
export const ALLOWED_KINDS                                     = {
  debit: ["spend", "duplicate", "internal_transfer", "card_repayment"],
  credit: ["income", "refund", "duplicate", "internal_transfer", "card_repayment"],
};
