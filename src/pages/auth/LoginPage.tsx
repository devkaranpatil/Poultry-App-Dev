import { FormEvent, useState } from "react";
import { authErrorKey } from '@/lib/authErrors';
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/auth/GoogleMark";
import { AuthField } from "@/components/auth/AuthField";
import { AUTH_FIELD_ORDER, validateAuthFields, type AuthFieldErrors } from "@/lib/authValidation";
import { AuthLayout } from "./AuthLayout";
import { useAuth } from "@/context/AuthContext";
import { rememberPostAuthRedirect, signInWithGoogle } from "@/services/auth.service";
import { useI18n } from "@/context/I18nContext";
import { safeRedirectPath } from "@/lib/utils";

export default function LoginPage() {
  const { t } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [loading, setLoading] = useState(false);
  const redirectTo = safeRedirectPath((location.state as { from?: string } | null)?.from);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const found = validateAuthFields({ email, password }, { email: true, password: 'existing' });
    setFieldErrors(found);
    const firstInvalid = AUTH_FIELD_ORDER.find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    setLoading(true);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(t(authErrorKey(err, "errors.unableLogin")));
    } finally {
      setLoading(false);
    }
  };

  const onGoogleLogin = async () => {
    setError(null);
    try {
      rememberPostAuthRedirect(redirectTo);
      await signInWithGoogle();
    } catch (err) {
      setError(t(authErrorKey(err, "errors.googleUnavailable")));
    }
  };

  return (
    <AuthLayout title={t("auth.login")} subtitle={t(redirectTo === "/start" ? "auth.planFirst" : "auth.accessSaved")}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <AuthField id="email" label={t("auth.email")} type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setFieldErrors((prev) => ({ ...prev, email: undefined })); }} error={fieldErrors.email ? t(fieldErrors.email) : null} />
        <AuthField id="password" label={t("auth.password")} type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setFieldErrors((prev) => ({ ...prev, password: undefined })); }} error={fieldErrors.password ? t(fieldErrors.password) : null} />

        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? t("auth.signingIn") : t("auth.signIn")}
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={onGoogleLogin}>
          <GoogleMark />
          {t("auth.continueGoogle")}
        </Button>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border pt-5 text-copy-16">
          <Link to="/signup" state={location.state} className="inline-flex min-h-12 items-center rounded-full bg-accent px-5 font-semibold text-accent-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t("auth.createAccount")}
          </Link>
          <Link to="/forgot-password" className="inline-flex min-h-12 items-center font-semibold text-primary underline-offset-4 hover:underline">
            {t("auth.forgot")}
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
