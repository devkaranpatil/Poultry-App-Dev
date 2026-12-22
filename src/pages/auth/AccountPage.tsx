import { FormEvent, useState } from "react";
import { authErrorKey } from '@/lib/authErrors';
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import { linkGoogleAccount, rememberPostAuthRedirect, unlinkGoogleAccount, updatePassword } from "@/services/auth.service";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/context/I18nContext";
import { TopRightMenu } from "@/components/TopRightMenu";
import { BadgeCheck, KeyRound, Link2, LogOut, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/config/app";
import { YourDataCard } from "@/components/account/YourDataCard";

export default function AccountPage() {
  const { t } = useI18n();
  const { user, logout, refreshUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "U";

  const handleGoogleLink = async () => {
    setError(null);
    try {
      rememberPostAuthRedirect("/account");
      await linkGoogleAccount();
    } catch (err) {
      setError(t(authErrorKey(err, "errors.unableStartLink")));
    }
  };

  const handleGoogleUnlink = async () => {
    setLoading(true);
    setError(null);
    try {
      await unlinkGoogleAccount();
      await refreshUser();
    } catch (err) {
      setError(t(authErrorKey(err, "errors.unableUnlink")));
    } finally {
      setLoading(false);
    }
  };

  const handleSetPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError(t("errors.passMin"));
      return;
    }
    setLoading(true);
    try {
      await updatePassword(newPassword);
      await refreshUser();
      setNewPassword("");
      setNotice(t("auth.passwordUpdated"));
    } catch (err) {
      setError(t(authErrorKey(err, "errors.resetFailed")));
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <main className="min-h-screen bg-background px-4 py-10">
        <div className="mx-auto max-w-lg">
          <Card className="rounded-card p-6">
            <p className="text-sm text-muted-foreground">{t("auth.pleaseLoginSettings")}</p>
            <Link to="/login" className="mt-3 inline-block text-primary hover:underline">
              {t("auth.goLogin")}
            </Link>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-card shadow-soft">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label={APP_NAME}>
            <Logo compact />
          </Link>
          <TopRightMenu />
        </div>
      </header>

      <main className="px-4 py-10 lg:py-14">
        <div className="mx-auto max-w-4xl space-y-5">

          <Card className="overflow-hidden p-0">
            <div className="bg-accent/60 p-6 sm:p-8">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-card bg-primary text-xl font-bold text-primary-foreground shadow-lg">
                    {initials}
                  </div>
                  <div>
                    <h1 className="font-display text-3xl font-extrabold leading-tight">{t("auth.account")}</h1>
                    <p className="mt-1 text-copy-15 text-muted-foreground">{user.name}</p>
                    <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-label-13 text-muted-foreground">
                      <Mail className="h-3.5 w-3.5" />
                      {user.email}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" asChild className="rounded-full">
                    <Link to="/farm">{t("auth.backVisualizer")}</Link>
                  </Button>
                  {/* Logging out loses nothing, so it is a plain action, not the red style kept for deleting (audit F18). */}
                  <Button variant="outline" onClick={logout} className="rounded-full">
                    <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("auth.logout")}
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              { label: t("auth.emailVerified"), ok: user.emailVerified, icon: BadgeCheck },
              { label: t("auth.googleLinked"), ok: user.googleLinked, icon: Link2 },
              { label: t("auth.passwordSet"), ok: user.hasPassword, icon: KeyRound },
            ].map((item) => (
              <Card key={item.label} className="rounded-card p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-label-13 text-muted-foreground">{item.label}</p>
                    <p className="mt-1 font-display text-xl font-extrabold">{item.ok ? t("common.yes") : t("common.no")}</p>
                  </div>
                  <item.icon className={cn("h-5 w-5", item.ok ? "text-primary" : "text-muted-foreground")} />
                </div>
          </Card>
            ))}
          </div>

          <Card className="rounded-card p-6">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold">
                <ShieldCheck className="h-5 w-5 text-primary" />
                {t("auth.loginMethods")}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                <Sparkles className="mr-1 inline h-4 w-4 text-primary" />
                {t("auth.manageMethods")}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={handleGoogleLink}>{t("auth.linkGoogle")}</Button>
                <Button
                  variant="outline"
                  onClick={handleGoogleUnlink}
                  disabled={loading || !user.googleLinked || !user.hasPassword}
                  title={user.googleLinked && !user.hasPassword ? t("auth.unlinkNeedsPassword") : undefined}
                >
                  {t("auth.unlinkGoogle")}
                </Button>
              </div>
              <form onSubmit={handleSetPassword} className="mt-4 flex max-w-xl flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <label htmlFor="account-password" className="text-xs text-muted-foreground">
                    {user.hasPassword ? t("auth.updatePassword") : t("auth.setPassword")}
                  </label>
                  <Input
                    id="account-password"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                  />
                </div>
                <Button type="submit" variant="secondary" disabled={loading || newPassword.length === 0}>
                  {user.hasPassword ? t("auth.updatePassword") : t("auth.setPassword")}
                </Button>
              </form>
              {notice ? <p role="status" className="mt-3 text-sm text-success">{notice}</p> : null}
              {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          </Card>

          <YourDataCard />

          <Card className="rounded-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {t("auth.securityNote")}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link to="/privacy">{t("landing.privacy")}</Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/terms">{t("landing.terms")}</Link>
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
