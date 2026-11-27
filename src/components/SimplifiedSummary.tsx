"use client";

import { debtsInExpense, type Debt } from "@/lib/balances";
import { formatDate } from "@/lib/dates";
import { memberName } from "@/lib/groups";
import { formatMoney } from "@/lib/money";
import { fewestPayments, totalsOf, type Payment } from "@/lib/simplify";
import { sum } from "@/lib/split";
import type { Expense, Group } from "@/lib/types";
import { Collapse } from "./Collapse";
import { Chevron, ErrorText, Loading, MemberAvatar, errorMessage } from "./ui";
import { useRememberedOpen } from "./useRememberedOpen";

const OWE = "text-red-700 dark:text-red-400";
const GET_BACK = "text-emerald-700 dark:text-emerald-400";
const NEUTRAL = "text-zinc-700 dark:text-zinc-300";

type Props = {
  group: Group;
  // undefined while loading.
  expenses?: Expense[];
  error?: unknown;
  me: string;
};

// The fewest payments that would settle everything still unpaid in the group,
// for anyone who'd rather pay that way than person by person. Read-only: shares
// are still settled in Your balances, and this follows along. Shares marked
// "I've paid" are left out, so nobody is told to pay them again.
export function SimplifiedSummary({ group, expenses, error, me }: Props) {
  const [open, toggle] = useRememberedOpen("simplified");
  const debts = expenses?.flatMap(debtsInExpense) ?? [];
  const unpaid = debts.filter((debt) => debt.status === "unpaid");
  const pending = sum(debts.filter((debt) => debt.status === "pending").map((debt) => debt.amount));
  const payments = fewestPayments(unpaid);

  let summary: string | null = null;
  if (expenses) {
    if (payments.length > 0) summary = `${payments.length} ${payments.length === 1 ? "payment" : "payments"}`;
    else if (unpaid.length > 0) summary = "No payments needed";
    else if (pending > 0) summary = "Nothing unpaid";
    else summary = "All settled";
  }

  return (
    <>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="simplified-summary"
          onClick={toggle}
          className="-mx-2 -my-1 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
        >
          <span className="flex-1 text-sm font-medium text-zinc-500">Simplified summary</span>
          {summary && <span className="shrink-0 text-xs text-zinc-500">{summary}</span>}
          <Chevron className={open ? "rotate-90" : ""} />
        </button>
      </h2>

      <Collapse open={open} id="simplified-summary" className="pt-3">
        {error ? (
          <ErrorText>{errorMessage(error)}</ErrorText>
        ) : !expenses ? (
          <Loading />
        ) : (
          <Plan group={group} unpaid={unpaid} payments={payments} pending={pending} me={me} />
        )}
      </Collapse>
    </>
  );
}

function Plan({
  group,
  unpaid,
  payments,
  pending,
  me,
}: {
  group: Group;
  unpaid: Debt[];
  payments: Payment[];
  pending: number;
  me: string;
}) {
  // Your own payments first, then the biggest.
  const involvesMe = (payment: Payment) => payment.from === me || payment.to === me;
  const ordered = [...payments].sort((a, b) => Number(involvesMe(b)) - Number(involvesMe(a)) || b.amount - a.amount);
  // You first, then whoever has the most to pay or get back.
  const totals = [...totalsOf(unpaid)].sort(
    ([a, totalA], [b, totalB]) =>
      Number(b === me) - Number(a === me) || Math.abs(totalB) - Math.abs(totalA) || (a < b ? -1 : 1),
  );

  return (
    <>
      {unpaid.length === 0 ? (
        <p className="text-sm text-zinc-500">
          {pending > 0 ? "Nothing unpaid." : "Nothing unpaid. Everyone's settled up."}
        </p>
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            {payments.length > 0
              ? "The fewest payments that settle everything still unpaid in this group."
              : "No payments needed: what people owe each other cancels out."}
          </p>
          {ordered.length > 0 && (
            <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
              {ordered.map((payment) => (
                <PaymentRow key={`${payment.from}>${payment.to}`} group={group} payment={payment} me={me} />
              ))}
            </ul>
          )}

          <h3 className="mt-4 text-xs font-medium text-zinc-500">Everyone&apos;s total</h3>
          <ul className="mt-1 space-y-1">
            {totals.map(([person, total]) => (
              <TotalItem
                key={person}
                group={group}
                person={person}
                total={total}
                debts={unpaid.filter((debt) => debt.from === person || debt.to === person)}
                me={me}
              />
            ))}
          </ul>
        </>
      )}

      {pending > 0 && (
        <p className="mt-3 text-xs text-amber-800 dark:text-amber-300">
          Not counted: {formatMoney(pending, group.currency)} marked as paid, waiting for confirmation.
        </p>
      )}
    </>
  );
}

function PaymentRow({ group, payment, me }: { group: Group; payment: Payment; me: string }) {
  const amount = <strong className="font-semibold">{formatMoney(payment.amount, group.currency)}</strong>;
  const from = memberName(group, payment.from, me);
  const to = memberName(group, payment.to, me);

  let text: React.ReactNode;
  let tone = NEUTRAL;
  if (payment.from === me) {
    text = (
      <>
        You pay {to} {amount}
      </>
    );
    tone = OWE;
  } else if (payment.to === me) {
    text = (
      <>
        {from} pays you {amount}
      </>
    );
    tone = GET_BACK;
  } else {
    text = (
      <>
        {from} pays {to} {amount}
      </>
    );
  }

  return (
    <li className="flex items-center gap-3 py-2">
      <span className="flex shrink-0 items-center gap-1">
        <MemberAvatar group={group} uid={payment.from} />
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3.5 w-3.5 text-zinc-400"
        >
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
        <MemberAvatar group={group} uid={payment.to} />
      </span>
      <span className={`min-w-0 text-sm ${tone}`}>{text}</span>
    </li>
  );
}

// One person's total, opening to the unpaid shares it's made of.
function TotalItem({
  group,
  person,
  total,
  debts,
  me,
}: {
  group: Group;
  person: string;
  total: number;
  debts: Debt[];
  me: string;
}) {
  const [open, toggle] = useRememberedOpen(`simplified:${person}`);
  const money = (minor: number) => formatMoney(minor, group.currency);
  const name = memberName(group, person, me);
  const isMe = person === me;
  const contentId = `simplified-${person}`;

  let headline: React.ReactNode;
  let tone = NEUTRAL;
  if (total > 0) {
    headline = (
      <>
        {name} {isMe ? "get" : "gets"} back <strong className="font-semibold">{money(total)}</strong>
      </>
    );
    if (isMe) tone = GET_BACK;
  } else if (total < 0) {
    headline = (
      <>
        {name} {isMe ? "owe" : "owes"} <strong className="font-semibold">{money(-total)}</strong>
      </>
    );
    if (isMe) tone = OWE;
  } else {
    headline = `${name} ${isMe ? "are" : "is"} even`;
  }

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={toggle}
        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
      >
        <MemberAvatar group={group} uid={person} />
        <span className={`min-w-0 flex-1 text-sm ${tone}`}>{headline}</span>
        <span className="shrink-0 text-xs text-zinc-500">
          {debts.length} {debts.length === 1 ? "share" : "shares"}
        </span>
        <Chevron className={open ? "rotate-90" : ""} />
      </button>

      <Collapse open={open} id={contentId}>
        <ul className="mb-2 ml-9 divide-y divide-zinc-100 dark:divide-zinc-800">
          {[...debts]
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((debt) => {
              const incoming = debt.to === person;
              const other = incoming ? debt.from : debt.to;
              const otherName = other === me ? "you" : memberName(group, other, me);
              return (
                <li key={`${debt.expenseId}-${debt.from}`} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{debt.description}</span>
                    <span className="block text-xs text-zinc-500">
                      {formatDate(debt.date)} · {incoming ? `from ${otherName}` : `to ${otherName}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-zinc-700 tabular-nums dark:text-zinc-300">
                    {incoming ? "+" : "−"}
                    {money(debt.amount)}
                  </span>
                </li>
              );
            })}
        </ul>
      </Collapse>
    </li>
  );
}
