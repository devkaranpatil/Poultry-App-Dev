import type { Workbook } from 'exceljs';

/**
 * Works out a workbook's formulas the way a spreadsheet would (only the functions the report uses: IF, MIN, PMT, SUM,
 * ROUND and arithmetic), so a test can check the live formulas give the app's own figures.
 */
export function evaluator(workbook: Workbook) {
  const cache = new Map<string, number | string | null>();
  // An empty cell is null: it adds up as nothing and COUNT does not count it.
  const valueOf = (sheetName: string, ref: string): number | string | null => {
    const key = `${sheetName}!${ref}`;
    if (cache.has(key)) return cache.get(key) as number | string | null;
    const cell = workbook.getWorksheet(sheetName)!.getCell(ref.replace(/\$/g, ''));
    const raw = cell.value as unknown;
    const value = raw && typeof raw === 'object' && 'formula' in (raw as object) ? run(sheetName, (raw as { formula: string }).formula) : (raw as number | string | null) ?? null;
    cache.set(key, value);
    return value;
  };
  const range = (sheetName: string, from: string, to: string) => {
    const [, col, start] = from.match(/([A-Z]+)(\d+)/)!;
    const end = Number(to.match(/\d+/)![0]);
    const values: number[] = [];
    for (let row = Number(start); row <= end; row += 1) values.push(Number(valueOf(sheetName, `${col}${row}`)) || 0);
    return values;
  };
  const run = (sheetName: string, formula: string): number | string => {
    let js = formula.replace(/(?:'([^']+)'|([A-Za-z]+))?!?\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)/g, (_, quoted, plain, c1, r1, c2, r2) =>
      `[${range(quoted ?? plain ?? sheetName, `${c1}${r1}`, `${c2}${r2}`).join(',')}]`
    );
    js = js.replace(/(?:'([^']+)'|\b([A-Za-z][A-Za-z ]*?))!\$?([A-Z]+)\$?(\d+)/g, (_, quoted, plain, col, row) => JSON.stringify(valueOf(quoted ?? plain, `${col}${row}`)));
    js = js.replace(/\$?\b([A-Z]{1,2})\$?(\d+)\b/g, (match, col, row) => (/^(IF|MIN|MAX|PMT|SUM|ROUND|AND|COUNT)$/.test(col) ? match : JSON.stringify(valueOf(sheetName, `${col}${row}`))));
    js = js.replace(/(?<![<>!=])=(?!=)/g, '==').replace(/<>/g, '!=');
    const IF = (c: unknown, a: unknown, b: unknown) => (c ? a : b);
    const MIN = (...xs: number[]) => Math.min(...xs);
    const MAX = (...xs: number[]) => Math.max(...xs);
    // As a spreadsheet sums: ranges and single cells alike, text counting for nothing.
    const SUM = (...xs: unknown[]) => xs.flat().reduce<number>((s, x) => s + (Number(x) || 0), 0);
    const COUNT = (...xs: unknown[]) => xs.filter((x) => typeof x === 'number').length;
    const ROUND = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
    const AND = (...xs: unknown[]) => xs.every(Boolean);
    const PMT = (rate: number, n: number, pv: number) => (rate === 0 ? -pv / n : (-pv * rate) / (1 - (1 + rate) ** -n));
    return new Function('IF', 'MIN', 'MAX', 'SUM', 'ROUND', 'AND', 'PMT', 'COUNT', `return (${js});`)(IF, MIN, MAX, SUM, ROUND, AND, PMT, COUNT) as number | string;
  };
  return { value: valueOf };
}
