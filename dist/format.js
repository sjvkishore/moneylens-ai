const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Indian Rupee formatting with lakh/crore grouping, e.g. ₹1,45,000. */
export function formatINR(amount        )         {
  return inr.format(amount);
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2026-12-03" -> "3 Dec" */
export function formatDay(date        )         {
  const [, m, d] = date.split("-");
  return `${Number(d)} ${MONTH_SHORT[Number(m) - 1] ?? ""}`;
}

/** "2026-12" -> "December 2026" */
export function formatMonth(month        )         {
  const [y, m] = month.split("-");
  return `${MONTH_LONG[Number(m) - 1] ?? ""} ${y ?? ""}`;
}

/** "2026-12" -> "Dec" */
export function formatMonthShort(month        )         {
  const [, m] = month.split("-");
  return MONTH_SHORT[Number(m) - 1] ?? "";
}
