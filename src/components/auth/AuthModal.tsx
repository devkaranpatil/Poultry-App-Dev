import { FormEvent, useMemo, useState } from "react";
import { AuthFailure, authErrorKey } from '@/lib/authErrors';
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { ConfirmEmailDialog, ResetPasswordDialog, SignInCodeDialog } from "@/components/auth/EmailCodeDialogs";
import { SocialButtons } from "@/components/auth/SocialButtons";
import { useI18n } from "@/context/I18nContext";

type AuthMode = "login" | "signup";

interface AuthModalProps {
  open: boolean;
  mode: AuthMode;
  onOpenChange: (open: boolean) => void;
  onModeChange: (mode: AuthMode) => void;
  /** Where to go once signed in; the estimate sends people on to the workspace with their farm. */
  redirectTo?: string;
}

export function AuthModal({ open, mode, onOpenChange, onModeChange, redirectTo = "/dashboard" }: AuthModalProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { login, signup } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The popup for the emailed code takes this one's place, and closing it comes back here. */
  const [asking, setAsking] = useState<"confirm" | "reset" | "code" | null>(null);
  const [loading, setLoading] = useState(false);

  const title = useMemo(
    () => (mode === "login" ? t("auth.welcomeBack") : t("auth.createAccount")),
    [mode, t]
  );

  const resetFormState = () => {
    setError(null);
    setLoading(false);
  };

  const onSubmitLogin = async (event: FormEvent) => {
    event.preventDefault();
    resetFormState();
    setLoading(true);
    try {
      await login(email, password);
      onOpenChange(false);
      navigate(redirectTo);
    } catch (err) {
      if (err instanceof AuthFailure && err.code === "email_not_confirmed") setAsking("confirm");
      setError(t(authErrorKey(err, "errors.unableLogin")));
    } finally {
      setLoading(false);
    }
  };

  const onSubmitSignup = async (event: FormEvent) => {
    event.preventDefault();
    resetFormState();
    setLoading(true);
    try {
      const { needsConfirmation } = await signup(name, email, password);
      if (needsConfirmation) {
        setAsking("confirm");
        return;
      }
      onOpenChange(false);
      navigate(redirectTo);
    } catch (err) {
      setError(t(authErrorKey(err, "errors.unableCreate")));
    } finally {
      setLoading(false);
    }
  };

  const finish = () => {
    setAsking(null);
    onOpenChange(false);
    navigate(redirectTo);
  };

  if (open && asking === "confirm") return <ConfirmEmailDialog email={email} onConfirmed={finish} onClose={() => setAsking(null)} />;
  if (open && asking === "code") return <SignInCodeDialog initialEmail={email} onSignedIn={finish} onClose={() => setAsking(null)} />;
  if (open && asking === "reset") {
    return (
      <ResetPasswordDialog
        initialEmail={email}
        onDone={async (address, next) => {
          await login(address, next);
          finish();
        }}
        onClose={() => setAsking(null)}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-hidden p-0">
        <div className="border-b border-border bg-accent/50 p-6 pb-5">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-extrabold">{title}</DialogTitle>
            <DialogDescription className="text-copy-15">{t("auth.accessSaved")}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="px-6 pb-6">
        <Tabs
          value={mode}
          onValueChange={(value) => {
            onModeChange(value as AuthMode);
            setError(null);
          }}
          className="w-full"
        >
          <TabsList className="mt-5 grid w-full grid-cols-2">
            <TabsTrigger value="login">{t("auth.login")}</TabsTrigger>
            <TabsTrigger value="signup">{t("landing.signup")}</TabsTrigger>
          </TabsList>

          <TabsContent value="login">
            <form onSubmit={onSubmitLogin} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="auth-login-email">{t("auth.email")}</Label>
                <Input
                  id="auth-login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="auth-login-password">{t("auth.password")}</Label>
                <Input
                  id="auth-login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {error ? <p className="text-sm text-destructive">{error}</p> : null}

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? t("auth.signingIn") : t("auth.signIn")}
              </Button>
              <SocialButtons redirectTo={redirectTo} onError={setError} disabled={loading} onEmailCode={() => setAsking("code")} />
              <div className="text-right">
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => setAsking("reset")}>
                  {t("auth.forgot")}
                </button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="signup">
            <form onSubmit={onSubmitSignup} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="auth-signup-name">{t("auth.name")}</Label>
                <Input
                  id="auth-signup-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={2}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="auth-signup-email">{t("auth.email")}</Label>
                <Input
                  id="auth-signup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="auth-signup-password">{t("auth.password")}</Label>
                <Input
                  id="auth-signup-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
                <p className="text-xs text-muted-foreground">{t("auth.use8")}</p>
              </div>

              {error ? <p className="text-sm text-destructive">{error}</p> : null}

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? t("auth.creating") : t("auth.createAccount")}
              </Button>
              <SocialButtons redirectTo={redirectTo} onError={setError} disabled={loading} />
            </form>
          </TabsContent>
        </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
