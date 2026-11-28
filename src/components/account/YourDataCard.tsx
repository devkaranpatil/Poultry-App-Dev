import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { deleteMyAccount, fetchMyData, saveFile } from '@/services/account.service';

/** "Your data" on the Account page: download everything Kukkut keeps, or delete the account (India's DPDP Act). */
export function YourDataCard() {
  const { t } = useI18n();
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const download = async () => {
    if (!token) return;
    setDownloading(true);
    setError(null);
    try {
      saveFile(await fetchMyData(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  };

  const remove = async () => {
    if (!token || typed !== 'DELETE') return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteMyAccount(token);
      setDialogOpen(false);
      if (result.profileDeleted) {
        // Leave the account page first: signed out while still on it, its sign-in guard sends the person to /login.
        // React batches a navigation and a sign-out made together, so sign out once the home page has rendered.
        navigate('/', { replace: true, state: { accountDeleted: true } });
        window.setTimeout(logout, 0);
      } else {
        setNotice(t('account.deletedShared'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="rounded-card p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <ShieldAlert className="h-5 w-5 text-primary" aria-hidden="true" />
        {t('account.yourData')}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('account.yourDataNote')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={download} disabled={downloading}>
          {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
          {t('account.download')}
        </Button>
        <Button
          variant="outline"
          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => {
            setTyped('');
            setError(null);
            setDialogOpen(true);
          }}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          {t('account.delete')}
        </Button>
      </div>
      {notice ? (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}
      {error && !dialogOpen ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <Dialog open={dialogOpen} onOpenChange={(open) => !deleting && setDialogOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('account.deleteTitle')}</DialogTitle>
            <DialogDescription>{t('account.deleteNote')}</DialogDescription>
          </DialogHeader>
          <label className="block text-sm font-medium" htmlFor="confirm-delete">
            {t('account.deleteConfirmLabel')}
          </label>
          <Input
            id="confirm-delete"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={deleting}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" onClick={remove} disabled={typed !== 'DELETE' || deleting}>
              {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              {t('account.deleteForever')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
