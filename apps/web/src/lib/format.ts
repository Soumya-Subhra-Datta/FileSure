export function formatPaidUpCapital(value: number): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `₹${value.toLocaleString('en-IN')}`;
  }
}

export function formatIncorporatedDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) return isoDate;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function formatCount(value: number): string {
  try {
    return new Intl.NumberFormat('en-IN').format(value);
  } catch {
    return String(value);
  }
}

export function formatResultRange(start: number, end: number, total: number): string {
  const noun = total === 1 ? 'company' : 'companies';
  if (total === 0) return `0 ${noun}`;
  return `Showing ${formatCount(start)}–${formatCount(end)} of ${formatCount(total)} ${noun}`;
}
