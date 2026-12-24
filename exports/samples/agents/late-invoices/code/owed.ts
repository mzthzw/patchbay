// The invoices that are late enough, longest first, and what they come to.
interface Invoice { InvoiceNumber?: string; AmountDue?: number; CurrencyCode?: string; DueDate?: string; Contact?: { Name?: string } }
interface Given { input: { days: number }; steps: { late: { Invoices?: Invoice[] } }; today: string }

const day = (v: string) => Date.parse((/^\/Date\((\d+)/.exec(v) ? new Date(Number(/^\/Date\((\d+)/.exec(v)![1])).toISOString() : v).slice(0, 10));

export default function owed({ input, steps, today }: Given) {
  const late = (steps.late.Invoices ?? []).flatMap((i) => {
    const days = i.DueDate ? Math.round((day(today) - day(i.DueDate)) / 864e5) : 0;
    return days >= input.days ? [{ number: i.InvoiceNumber, customer: i.Contact?.Name, owed: i.AmountDue ?? 0, currency: i.CurrencyCode, days }] : [];
  });
  return { invoices: late.sort((a, b) => b.days - a.days), total: Math.round(late.reduce((t, i) => t + i.owed, 0) * 100) / 100 };
}
