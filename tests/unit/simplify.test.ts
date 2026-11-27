import { describe, expect, it } from "vitest";
import { debtsInExpense, type Debt } from "../../src/lib/balances";
import { fewestPayments, totalsOf, type Payment } from "../../src/lib/simplify";
import { splitEqually } from "../../src/lib/split";
import type { Expense } from "../../src/lib/types";

function expense(overrides: Partial<Expense> & Pick<Expense, "id" | "paidBy" | "shares">): Expense {
  return {
    description: overrides.id,
    amount: Object.values(overrides.shares).reduce((a, b) => a + b, 0),
    splitType: "equal",
    participantIds: Object.keys(overrides.shares),
    date: "2026-10-17",
    createdAt: null,
    updatedAt: null,
    paidMarks: {},
    settled: {},
    ...overrides,
  };
}

function owes(from: string, to: string, amount: number): Debt {
  return { expenseId: `${from}>${to}`, description: "", date: "2026-11-01", from, to, amount, status: "unpaid" };
}

// Some debts that leave each person with the given total. The plan only
// depends on the totals, so any debts that add up to them will do.
function debtsWithTotals(totals: Record<string, number>): Debt[] {
  const owing = Object.entries(totals).filter(([, total]) => total < 0).map(([id, total]) => ({ id, left: -total }));
  const owed = Object.entries(totals).filter(([, total]) => total > 0).map(([id, total]) => ({ id, left: total }));
  const debts: Debt[] = [];
  for (const debtor of owing) {
    for (const creditor of owed) {
      const amount = Math.min(debtor.left, creditor.left);
      if (amount === 0) continue;
      debts.push(owes(debtor.id, creditor.id, amount));
      debtor.left -= amount;
      creditor.left -= amount;
    }
  }
  return debts;
}

// Everyone's total once the plan's payments are made.
function totalsAfter(debts: Debt[], payments: Payment[]): number[] {
  const totals = totalsOf(debts);
  for (const payment of payments) {
    totals.set(payment.from, (totals.get(payment.from) ?? 0) + payment.amount);
    totals.set(payment.to, (totals.get(payment.to) ?? 0) - payment.amount);
  }
  return [...totals.values()];
}

// Slow but simple. Payments link people into groups whose totals add up to
// zero, and a group of k people needs at least k − 1 payments, so the fewest
// possible is the number of people minus the most such groups.
function minimumPayments(debts: Debt[]): number {
  const values = [...totalsOf(debts).values()].filter((total) => total !== 0);
  return values.length - mostZeroSumGroups(values);
}

function mostZeroSumGroups(values: number[]): number {
  if (values.length === 0) return 0;
  const [first, ...rest] = values;
  let most = 0;
  for (let mask = 0; mask < 1 << rest.length; mask++) {
    let total = first;
    const others: number[] = [];
    rest.forEach((value, i) => {
      if (mask & (1 << i)) total += value;
      else others.push(value);
    });
    if (total === 0) most = Math.max(most, 1 + mostZeroSumGroups(others));
  }
  return most;
}

// Seeded, so a failure can be reproduced (mulberry32).
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Few distinct amounts, so subsets that cancel out are common.
function randomDebts(next: () => number, people: number, count: number): Debt[] {
  const pick = () => `p${Math.floor(next() * people)}`;
  const debts: Debt[] = [];
  while (debts.length < count) {
    const from = pick();
    const to = pick();
    if (from !== to) debts.push(owes(from, to, 100 * (1 + Math.floor(next() * 5))));
  }
  return debts;
}

describe("a Goa trip: Rahul paid the hotel, Priya the dinner, Aman the cab", () => {
  const people = ["rahul", "priya", "aman", "neha"];
  const debts = [
    expense({ id: "Hotel", paidBy: "rahul", shares: splitEqually(800000, people) }),
    expense({ id: "Dinner", paidBy: "priya", shares: splitEqually(240000, people) }),
    expense({ id: "Cab", paidBy: "aman", shares: splitEqually(90000, ["aman", "priya", "neha"]) }),
  ].flatMap(debtsInExpense);

  it("adds up what everyone gets back or owes", () => {
    expect(Object.fromEntries(totalsOf(debts))).toEqual({
      rahul: 540000,
      priya: -50000,
      aman: -200000,
      neha: -290000,
    });
  });

  it("settles in 3 payments instead of 6 pair by pair", () => {
    expect(fewestPayments(debts)).toEqual([
      { from: "neha", to: "rahul", amount: 290000 },
      { from: "aman", to: "rahul", amount: 200000 },
      { from: "priya", to: "rahul", amount: 50000 },
    ]);
  });
});

describe("fewestPayments", () => {
  it("skips the middle of a chain", () => {
    expect(fewestPayments([owes("a", "b", 500), owes("b", "c", 500)])).toEqual([{ from: "a", to: "c", amount: 500 }]);
  });

  it("needs nothing when two people owe each other the same", () => {
    expect(fewestPayments([owes("a", "b", 300), owes("b", "a", 300)])).toEqual([]);
  });

  it("finds pairs that cancel out, where biggest-pays-biggest would take 4 payments", () => {
    const payments = fewestPayments(debtsWithTotals({ a: -400, b: -300, c: -300, d: 600, e: 400 }));
    expect(payments).toHaveLength(3);
    expect(payments).toContainEqual({ from: "a", to: "e", amount: 400 });
  });

  it("settles two separate triangles in 2 payments each", () => {
    const debts = debtsWithTotals({ a: -500, b: -200, c: 700, d: -400, e: -400, f: 800 });
    expect(fewestPayments(debts)).toHaveLength(4);
  });

  it("always settles everyone, in the fewest payments possible", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const next = random(seed);
      const debts = randomDebts(next, 2 + Math.floor(next() * 7), 1 + Math.floor(next() * 12));
      const payments = fewestPayments(debts);

      expect(totalsAfter(debts, payments).every((total) => total === 0), `seed ${seed}`).toBe(true);
      for (const payment of payments) {
        expect(Number.isInteger(payment.amount) && payment.amount > 0, `seed ${seed}`).toBe(true);
        expect(payment.from, `seed ${seed}`).not.toBe(payment.to);
      }
      expect(payments.length, `seed ${seed}`).toBe(minimumPayments(debts));
    }
  });

  it("handles any amounts, like the odd paise left over from uneven splits", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const next = random(seed);
      const people = 2 + Math.floor(next() * 7);
      const debts = randomDebts(next, people, 1 + Math.floor(next() * 12)).map((debt) => ({
        ...debt,
        amount: 1 + Math.floor(next() * 100000),
      }));
      const payments = fewestPayments(debts);

      expect(totalsAfter(debts, payments).every((total) => total === 0), `seed ${seed}`).toBe(true);
      expect(payments.length, `seed ${seed}`).toBe(minimumPayments(debts));
    }
  });

  it("has nothing to do when nobody owes anything", () => {
    expect(fewestPayments([])).toEqual([]);
    expect(totalsOf([]).size).toBe(0);
  });

  it("gives everyone the same plan, whatever order the debts arrive in", () => {
    const debts = randomDebts(random(42), 8, 20);
    expect(fewestPayments([...debts].reverse())).toEqual(fewestPayments(debts));
  });

  it("handles the largest group it checks exactly, and bigger ones quickly", () => {
    for (const people of [16, 30]) {
      const debts = randomDebts(random(people), people, 60);
      const payments = fewestPayments(debts);
      const owing = [...totalsOf(debts).values()].filter((total) => total !== 0).length;
      expect(totalsAfter(debts, payments).every((total) => total === 0)).toBe(true);
      expect(payments.length).toBeLessThanOrEqual(owing - 1);
    }
  });
});
