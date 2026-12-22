import { FormEvent, useState } from "react";
import { authErrorKey } from '@/lib/authErrors';
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/auth/GoogleMark";
import { AuthField } from "@/components/auth/AuthField";
import { AUTH_FIELD_ORDER, validateAuthFields, type AuthFieldErrors } from "@/lib/authValidation";
import { AuthLayout } from "./AuthLayout";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/context/I18nContext";
import { safeRedirectPath } from "@/lib/utils";
import { rememberPostAuthRedirect, signInWithGoogle } from "@/services/auth.service";

export default function SignupPage() {
  const { t } = useI18n();
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const redirectTo = safeRedirectPath((location.state as { from?: string } | null)?.from);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const found = validateAuthFields({ name, email, password }, { name: true, email: true, password: 'new' });
    setFieldErrors(found);
    const firstInvalid = AUTH_FIELD_ORDER.find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    setLoading(true);

    try {
      const { needsConfirmation } = await signup(name, email, password);
      if (needsConfirmation) {
        setNotice(t("auth.confirmEmail"));
        return;
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(t(authErrorKey(err, "errors.unableCreate")));
    } finally {
      setLoading(false);
    }
  };

  const onGoogleSignup = async () => {
    setError(null);
    try {
      rememberPostAuthRedirect(redirectTo);
      await signInWithGoogle();
    } catch (err) {
      setError(t(authErrorKey(err, "errors.googleUnavailable")));
    }
  };

  return (
    <AuthLayout title={t("auth.signupTitle")} subtitle={t(redirectTo === "/start" ? "auth.planFirstSignup" : "auth.signupSubtitle")} art="eggs">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <AuthField id="name" label={t("auth.name")} autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); setFieldErrors((prev) => ({ ...prev, name: undefined })); }} error={fieldErrors.name ? t(fieldErrors.name) : null} />
        <AuthField id="email" label={t("auth.email")} type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setFieldErrors((prev) => ({ ...prev, email: undefined })); }} error={fieldErrors.email ? t(fieldErrors.email) : null} />
        <AuthField
          id="password"
          label={t("auth.password")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); setFieldErrors((prev) => ({ ...prev, password: undefined })); }}
          hint={t("auth.use8")}
          error={fieldErrors.password ? t(fieldErrors.password) : null}
        />

        {notice ? <p role="status" className="text-sm text-success">{notice}</p> : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? t("auth.creating") : t("auth.createAccount")}
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={onGoogleSignup}>
          <GoogleMark />
          {t("auth.continueGoogle")}
        </Button>

        <p className="text-sm text-muted-foreground">
          {t("auth.already")}{" "}
          {/* Underlined at rest: inside a sentence, colour alone does not mark a link (WCAG 1.4.1). */}
          <Link to="/login" state={location.state} className="font-semibold text-primary underline underline-offset-2 hover:decoration-2">
            {t("auth.login")}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
