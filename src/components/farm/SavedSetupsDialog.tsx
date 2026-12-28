import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Columns3, FolderOpen, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/sonner';
import { useI18n } from '@/context/I18nContext';
import { LandMissingNote } from '@/app/ui/LandMissingNote';
import {
  addFarm,
  deleteConfiguration,
  listConfigurations,
  type SavedConfiguration,
} from '@/services/configuration.service';
import { calculateFarm } from '@/services/calculation.service';
import type { LoanTerms } from '@/lib/loan';
import { newId, ownLoan, ownPrices } from '@/lib/openFarm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import { farmTotals } from '@/lib/farmTotals';
import { birdNames, birdsOnFarm } from '@/lib/shedGroups';
import { normalizeFarmConfig, optionKey, type CalculationResult, type FarmConfig } from '@/types/farm';

const MAX_COMPARE = 3;

interface SavedSetupsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string | null;
  currentConfig: FarmConfig;
  currentLoan: LoanTerms;
  /** The current assumptions; only the subsidy counted carries over to compared setups (each keeps its own prices). */
  financeAssumptions: PoultryAssumptions;
}

interface CompareRow {
  item: SavedConfiguration;
  config: FarmConfig;
  result: CalculationResult | null;
}

const totalsOf = (row: CompareRow) => (row.result ? farmTotals(row.result) : null);

export function SavedSetupsDialog({
  open,
  onOpenChange,
  token,
  currentConfig,
  currentLoan,
  financeAssumptions,
}: SavedSetupsDialogProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [items, setItems] = useState<SavedConfiguration[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDescription, setSaveDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareRows, setCompareRows] = useState<CompareRow[] | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  const refresh = useCallback(async () => {
    if (!token) return;
    setIsLoadingList(true);
    setError(null);
    try {
      setItems(await listConfigurations(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.failedLoad'));
    } finally {
      setIsLoadingList(false);
    }
  }, [token, t]);

  useEffect(() => {
    if (!open) {
      setCompareRows(null);
      setSelectedIds([]);
      return;
    }
    void refresh();
  }, [open, refresh]);

  const handleSave = async () => {
    if (!token) return;
    const name =
      saveName.trim() ||
      `${t(optionKey('bird', currentConfig.birdType))} ${currentConfig.length}x${currentConfig.width}`;
    setIsSaving(true);
    setError(null);
    try {
      const copy = await addFarm(token, {
        id: newId(),
        name,
        config: currentConfig,
        assumptions: ownPrices(currentConfig, financeAssumptions),
        loanTerms: ownLoan(currentConfig, currentLoan),
        description: saveDescription,
      });
      setSaveName('');
      setSaveDescription('');
      toast.success(t('app.saveSuccess', { name: copy.name }));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.failedSave'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    setError(null);
    try {
      await deleteConfiguration(token, id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setSelectedIds((prev) => prev.filter((selected) => selected !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.failedDelete'));
    }
  };

  const toggleSelected = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? (prev.length >= MAX_COMPARE ? prev : [...prev, id]) : prev.filter((selected) => selected !== id)
    );
  };

  const runCompare = async () => {
    const chosen = items.filter((item) => selectedIds.includes(item.id));
    setIsComparing(true);
    // Each farm keeps its own prices, or its bird's usual ones; the subsidy counted follows the current settings.
    const settled = await Promise.allSettled(
      chosen.map((item) => calculateFarm(normalizeFarmConfig(item.config as FarmConfig), { ...item.assumptions, subsidyInr: financeAssumptions.subsidyInr }))
    );
    setCompareRows(
      chosen.map((item, index) => {
        const config = normalizeFarmConfig(item.config as FarmConfig);
        const outcome = settled[index];
        return { item, config, result: outcome.status === 'fulfilled' ? outcome.value : null };
      })
    );
    setIsComparing(false);
  };

  const renderCompare = (rows: CompareRow[]) => {
    const calculated = rows.filter((row) => row.result);
    const costs = calculated.map((row) => totalsOf(row)?.capitalCost ?? Infinity);
    const paybacks = calculated.map((row) => totalsOf(row)?.returns.paybackYears ?? Infinity);
    const lowestCost = Math.min(...costs);
    const fastestPayback = Math.min(...paybacks);
    // Only crown a winner when the setups actually differ on that metric.
    const costsDiffer = new Set(costs).size > 1;
    const paybacksDiffer = new Set(paybacks).size > 1;

    const metrics: Array<{ label: string; render: (row: CompareRow) => ReactNode; isBest?: (row: CompareRow) => boolean }> = [
      { label: t('compare.birds'), render: (row) => `${birdNames(row.config, t)}: ${formatNumber(totalsOf(row)?.birds ?? 0)}` },
      { label: t('compare.area'), render: (row) => `${formatNumber(row.config.length * row.config.width)} m²` },
      { label: t('compare.housing'), render: (row) => t(optionKey('housing', row.config.housingSystem)) },
      { label: t('compare.farming'), render: (row) => t(optionKey('farming', row.config.farmingModel)) },
      {
        label: t('compare.location'),
        render: (row) => [row.config.district, row.config.state].filter(Boolean).join(', ') || '—',
      },
      {
        label: t('compare.totalCost'),
        render: (row) => (row.result ? formatINR(farmTotals(row.result).capitalCost) : t('compare.failed')),
        isBest: (row) => costsDiffer && totalsOf(row)?.capitalCost === lowestCost,
      },
      { label: t('compare.costPerBird'), render: (row) => (row.result && !row.result.farm?.kinds.length ? formatINR(row.result.cost.costPerBird) : '—') },
      {
        label: t('compare.netInvestment'),
        render: (row) => (row.result ? formatINRCompact(farmTotals(row.result).returns.netInvestment) : '—'),
      },
      {
        label: t('compare.profit'),
        render: (row) => (row.result ? formatINRCompact(farmTotals(row.result).returns.annualProfit) : '—'),
      },
      {
        label: t('compare.payback'),
        render: (row) => {
          const years = totalsOf(row)?.returns.paybackYears;
          return years === undefined ? '—' : years === null ? t('returns.noPayback') : t('returns.paybackYears', { years: formatNumber(years) });
        },
        isBest: (row) =>
          paybacksDiffer && Number.isFinite(fastestPayback) && totalsOf(row)?.returns.paybackYears === fastestPayback,
      },
    ];

    return (
      <div className="space-y-3">
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setCompareRows(null)}>
          <ArrowLeft className="mr-1 h-4 w-4" />
          {t('compare.back')}
        </Button>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th scope="col" className="p-2.5 text-left text-xs font-medium text-muted-foreground">
                  {t('compare.metric')}
                </th>
                {rows.map((row) => (
                  <th key={row.item.id} scope="col" className="p-2.5 text-left font-semibold text-foreground">
                    {row.item.name}
                    <LandMissingNote land={row.config.land} className="mt-1" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => (
                <tr key={metric.label} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="p-2.5 text-left text-xs font-normal text-muted-foreground">
                    {metric.label}
                  </th>
                  {rows.map((row) => {
                    const best = metric.isBest?.(row) ?? false;
                    return (
                      <td
                        key={row.item.id}
                        className={`p-2.5 tabular-nums ${best ? 'font-semibold text-primary' : 'text-foreground'}`}
                      >
                        {metric.render(row)}
                        {best ? (
                          <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-label-12 font-medium">
                            {t('compare.best')}
                          </span>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-label-12 text-muted-foreground">
          {t('compare.note', { subsidy: formatINRCompact(financeAssumptions.subsidyInr) })}
        </p>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-elevated max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{compareRows ? t('compare.title') : t('app.savedConfigurations')}</DialogTitle>
          <DialogDescription>{compareRows ? t('compare.subtitle') : t('app.savedHelper')}</DialogDescription>
        </DialogHeader>

        {compareRows ? (
          renderCompare(compareRows)
        ) : (
          <div className="space-y-4">
            <div className="glass-card rounded-card p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <FolderOpen className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">{t('app.saveToCloud')}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t('app.savedDialogHint')}</p>
                  </div>
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleSave();
                    }}
                  >
                    <Input
                      value={saveName}
                      onChange={(event) => setSaveName(event.target.value)}
                      placeholder={t('app.configName')}
                      maxLength={120}
                      aria-label={t('app.configName')}
                    />
                    <Textarea
                      value={saveDescription}
                      onChange={(event) => setSaveDescription(event.target.value)}
                      placeholder={t('farms.descriptionExample')}
                      maxLength={500}
                      rows={2}
                      aria-label={t('farms.description')}
                    />
                    <Button type="submit" disabled={isSaving || !token} className="self-start sm:min-w-36">
                      {isSaving ? t('app.saving') : t('app.saveToCloud')}
                    </Button>
                  </form>
                </div>
              </div>
            </div>

            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{t('compare.select', { max: MAX_COMPARE })}</p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={selectedIds.length < 2 || isComparing}
                onClick={() => void runCompare()}
              >
                {isComparing ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Columns3 className="mr-1.5 h-4 w-4" />
                )}
                {isComparing ? t('compare.loading') : t('compare.button', { count: selectedIds.length })}
              </Button>
            </div>

            <div className="max-h-80 space-y-2 overflow-auto pr-1">
              {isLoadingList ? <p className="text-sm text-muted-foreground">{t('common.loading')}</p> : null}
              {!isLoadingList && items.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{t('app.noSaved')}</p>
              ) : null}
              {items.map((item) => {
                const checked = selectedIds.includes(item.id);
                const itemConfig = normalizeFarmConfig(item.config as FarmConfig);
                return (
                  <div key={item.id} className="glass-card flex items-center gap-3 rounded-xl p-3">
                    <Checkbox
                      checked={checked}
                      disabled={!checked && selectedIds.length >= MAX_COMPARE}
                      onCheckedChange={(value) => toggleSelected(item.id, value === true)}
                      aria-label={t('compare.selectItem', { name: item.name })}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {itemConfig.length}×{itemConfig.width} m · {birdNames(itemConfig, t)}{' '}
                        {formatNumber(birdsOnFarm(itemConfig))}
                        {itemConfig.district ? ` · ${itemConfig.district}` : ''} ·{' '}
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </p>
                      {item.description ? <p className="mt-1 line-clamp-2 text-xs text-foreground">{item.description}</p> : null}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        onClick={() => {
                          // Opened as itself: loading it over the open farm would save it in that farm's place.
                          onOpenChange(false);
                          navigate(`/farm/open/${item.id}`);
                        }}
                      >
                        {t('common.load')}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDelete(item.id)}
                        aria-label={`${t('common.delete')} ${item.name}`}
                        title={t('common.delete')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
