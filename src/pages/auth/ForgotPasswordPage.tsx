import { FormEvent, useState } from "react";
import { authErrorKey } from '@/lib/authErrors';
import { Button } from "@/components/ui/button";
import { AuthField } from "@/components/auth/AuthField";
import { AUTH_FIELD_ORDER, validateAuthFields, type AuthFieldErrors } from "@/lib/authValidation";
import { AuthLayout } from "./AuthLayout";
import { requestPasswordReset } from "@/services/auth.service";
import { useI18n } from "@/context/I18nContext";

export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const found = validateAuthFields({ email }, { email: true });
    setFieldErrors(found);
    const firstInvalid = AUTH_FIELD_ORDER.find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    setLoading(true);

    try {
      await requestPasswordReset(email);
      // Same answer whether or not the address has an account, so the form cannot be used to probe.
      setMessage(t("auth.resetSent"));
    } catch (err) {
      setError(t(authErrorKey(err, "errors.sendReset")));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title={t("auth.resetTitle")} subtitle={t("auth.resetSubtitle")}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <AuthField id="email" label={t("auth.email")} type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setFieldErrors((prev) => ({ ...prev, email: undefined })); }} error={fieldErrors.email ? t(fieldErrors.email) : null} />

        {message ? <p role="status" className="text-sm text-success">{message}</p> : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? t("auth.sending") : t("auth.sendReset")}
        </Button>
      </form>
    </AuthLayout>
  );
}
