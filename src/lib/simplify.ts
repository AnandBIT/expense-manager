import type { Debt } from "./balances";

// One transfer in the simplified plan.
export type Payment = { from: string; to: string; amount: number };

type Total = [person: string, total: number];

// The exact search looks at every subset of the people with something to
// settle, so above this it would get slow; bigger groups use the quick method.
const EXACT_LIMIT = 16;

// Each person's overall position across these debts: positive means they get
// money back, negative means they owe. The totals always add up to zero.
export function totalsOf(debts: Debt[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const debt of debts) {
    totals.set(debt.from, (totals.get(debt.from) ?? 0) - debt.amount);
    totals.set(debt.to, (totals.get(debt.to) ?? 0) + debt.amount);
  }
  return totals;
}

// The fewest payments that bring everyone's total to zero. A set of k people
// whose totals cancel out settles in k − 1 payments, so the plan splits people
// into as many such sets as possible and settles each set on its own.
// Sorting by id first means every member works out the same plan.
export function fewestPayments(debts: Debt[]): Payment[] {
  const people: Total[] = [...totalsOf(debts)]
    .filter(([, total]) => total !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const sets = people.length <= EXACT_LIMIT ? zeroSumSets(people) : [people];
  return sets.flatMap(settle);
}

// Splits people into the most sets whose totals add up to zero ("optimal
// account balancing"). Think of adding people one at a time: best[s] is the
// most times the running total can hit zero while building up the subset s.
function zeroSumSets(people: Total[]): Total[][] {
  const n = people.length;
  const sums = new Float64Array(1 << n);
  const best = new Uint8Array(1 << n);
  for (let s = 1; s < 1 << n; s++) {
    const lowest = s & -s;
    sums[s] = sums[s ^ lowest] + people[31 - Math.clz32(lowest)][1];
    let most = 0;
    for (let i = 0; i < n; i++) {
      if (s & (1 << i)) most = Math.max(most, best[s ^ (1 << i)]);
    }
    best[s] = most + (sums[s] === 0 ? 1 : 0);
  }

  // Take people back out along a best order. Each time the people still in
  // add up to zero, the ones taken out since the last time form a set.
  const sets: Total[][] = [];
  let taken: number[] = [];
  for (let s = (1 << n) - 1; s; ) {
    const target = best[s] - (sums[s] === 0 ? 1 : 0);
    let i = 0;
    while (!(s & (1 << i)) || best[s ^ (1 << i)] !== target) i++;
    taken.push(i);
    s ^= 1 << i;
    if (sums[s] === 0) {
      sets.push(taken.sort((a, b) => a - b).map((index) => people[index]));
      taken = [];
    }
  }
  return sets;
}

// Whoever owes the most pays whoever is owed the most; each payment clears at
// least one of them, so a set of k people takes at most k − 1 payments.
function settle(set: Total[]): Payment[] {
  const biggestFirst = (a: { left: number }, b: { left: number }) => b.left - a.left;
  const debtors = set
    .filter(([, total]) => total < 0)
    .map(([person, total]) => ({ person, left: -total }))
    .sort(biggestFirst);
  const creditors = set
    .filter(([, total]) => total > 0)
    .map(([person, total]) => ({ person, left: total }))
    .sort(biggestFirst);

  const payments: Payment[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].left, creditors[c].left);
    payments.push({ from: debtors[d].person, to: creditors[c].person, amount });
    debtors[d].left -= amount;
    creditors[c].left -= amount;
    if (debtors[d].left === 0) d++;
    if (creditors[c].left === 0) c++;
  }
  return payments;
}
