import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';
import config from '../../tailwind.config';

/** Every file under src that can carry Tailwind classes. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'test' ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe('named type scale (audit F14)', () => {
  it('uses the named sizes from tailwind.config.ts, not one-off pixel or rem sizes', () => {
    const offenders = sourceFiles('src').flatMap((file) =>
      (readFileSync(file, 'utf8').match(/\btext-\[[0-9.]+(px|rem)\]/g) ?? []).map((cls) => `${file}: ${cls}`)
    );
    expect(offenders).toEqual([]);
  });

  it('has no size below 11 px', () => {
    const sizes = Object.values(config.theme?.extend?.fontSize ?? {}) as string[];
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      const px = size.endsWith('rem') ? parseFloat(size) * 16 : parseFloat(size);
      expect(px, size).toBeGreaterThanOrEqual(11);
    }
  });

  it('keeps a named size next to a text colour when classes are merged', () => {
    expect(cn('text-label-12 text-muted-foreground')).toBe('text-label-12 text-muted-foreground');
    expect(cn('text-copy-14', 'text-label-12')).toBe('text-label-12');
    expect(cn('text-sm', 'text-copy-15')).toBe('text-copy-15');
  });
});
