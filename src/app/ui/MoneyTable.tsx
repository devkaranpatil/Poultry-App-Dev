import type { ReactNode } from 'react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MoneyLine {
  key: string;
  label: ReactNode;
  amount: number;
}

/** Rupees in a column, lined up, with a total that says in words whether it is a gain or a loss. */
export function MoneyTable({ caption, lines, total }: { caption: string; lines: MoneyLine[]; total: MoneyLine & { tone?: 'good' | 'bad' } }) {
  return (
    <table className="w-full text-copy-17">
      <caption className="pb-2 text-left font-display text-2xl font-bold">{caption}</caption>
      <tbody>
        {lines.map((line) => (
          <tr key={line.key} className="border-t border-border">
            <th scope="row" className="py-3 pr-4 text-left font-normal text-muted-foreground">
              {line.label}
            </th>
            <td className="whitespace-nowrap py-3 text-right font-semibold tabular-nums">{formatINR(line.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t-2 border-foreground">
          <th scope="row" className="py-3 pr-4 text-left font-bold">
            {total.label}
          </th>
          <td
            className={cn(
              'whitespace-nowrap py-3 text-right font-display text-2xl font-bold tabular-nums',
              total.tone === 'bad' && 'text-destructive',
              total.tone === 'good' && 'text-success'
            )}
          >
            {formatINR(total.amount)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
