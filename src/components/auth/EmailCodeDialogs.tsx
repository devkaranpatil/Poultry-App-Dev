import { useState, type FormEvent, type ReactNode } from "react";
import { AuthField } from "@/components/auth/AuthField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/context/I18nContext";
import { authErrorKey } from "@/lib/authErrors";
import { validateAuthFields } from "@/lib/authValidation";
import { confirmEmailCode, requestPasswordReset, requestSignInCode, resendConfirmation, startPasswordReset } from "@/services/auth.service";

/** One step at a time: what went wrong, what went right, and whether something is under way. */
function useStep() {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (step: () => Promise<string | null>, fallbackKey: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      setNotice(await step());
    } catch (err) {
      setError(t(authErrorKey(err, fallbackKey)));
    } finally {
      setBusy(false);
    }
  };
  return { error, notice, busy, setError, run };
}

interface BoxProps {
  title: string;
  note: ReactNode;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}

const Box = ({ title, note, busy, onClose, children }: BoxProps) => (
  <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
    <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="font-display text-2xl font-extrabold">{title}</DialogTitle>
        <DialogDescription className="break-words text-copy-15">{note}</DialogDescription>
      </DialogHeader>
      {children}
    </DialogContent>
  </Dialog>
);

const Messages = ({ error, notice }: { error: string | null; notice: string | null }) => (
  <>
    {notice ? <p role="status" className="text-sm text-success">{notice}</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </>
);

/** The code from the email. Phones offer to fill it in, and pasted spaces are dropped. */
const CodeField = ({ value, onChange }: { value: string; onChange: (code: string) => void }) => {
  const { t } = useI18n();
  return (
    <AuthField
      id="email-code"
      label={t("auth.code")}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      className="h-14 text-center text-xl tracking-[0.3em]"
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 10))}
    />
  );
};
const isCode = (code: string) => code.length >= 6;

/** Asks for the code sent to a new address. The right one also signs the person in. */
export function ConfirmEmailDialog({ email, onConfirmed, onClose }: { email: string; onConfirmed: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { error, notice, busy, setError, run } = useStep();
  const [code, setCode] = useState("");

  const confirm = (event: FormEvent) => {
    event.preventDefault();
    if (!isCode(code)) return setError(t("auth.error.codeInvalid"));
    void run(async () => {
      await confirmEmailCode(email, code);
      onConfirmed();
      return null;
    }, "auth.error.codeInvalid");
  };

  return (
    <Box title={t("auth.codeTitle")} note={t("auth.codeNote", { email })} busy={busy} onClose={onClose}>
      <form onSubmit={confirm} noValidate className="space-y-4">
        <CodeField value={code} onChange={setCode} />
        <Messages error={error} notice={notice} />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? t("auth.pleaseWait") : t("auth.codeConfirm")}</Button>
        <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => void run(async () => { await resendConfirmation(email); return t("auth.codeSentAgain"); }, "errors.sendCode")}>
          {t("auth.codeResend")}
        </Button>
      </form>
    </Box>
  );
}

/** Sign-in without a password: the address, then the emailed code. */
export function SignInCodeDialog({ initialEmail, onSignedIn, onClose }: { initialEmail: string; onSignedIn: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { error, notice, busy, setError, run } = useStep();
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");

  const sendCode = async () => {
    await requestSignInCode(email);
    setSent(true);
    setCode("");
    // Same answer whether or not the address has an account, so the form cannot be used to probe.
    return t("auth.resetSent");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!sent) {
      const found = validateAuthFields({ email }, { email: true });
      if (found.email) return setError(t(found.email));
      return void run(sendCode, "errors.sendCode");
    }
    if (!isCode(code)) return setError(t("auth.error.codeInvalid"));
    void run(async () => {
      await confirmEmailCode(email, code);
      onSignedIn();
      return null;
    }, "auth.error.codeInvalid");
  };

  return (
    <Box title={t("auth.signInCodeTitle")} note={t(sent ? "auth.signInCodeNote" : "auth.signInCodeSubtitle")} busy={busy} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {sent ? (
          <CodeField value={code} onChange={setCode} />
        ) : (
          <AuthField id="code-email" label={t("auth.email")} type="email" autoComplete="email" autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
        )}
        <Messages error={error} notice={notice} />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? t("auth.pleaseWait") : t(sent ? "auth.signIn" : "auth.sendReset")}</Button>
        {sent ? (
          <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => void run(sendCode, "errors.sendCode")}>{t("auth.codeResend")}</Button>
        ) : null}
      </form>
    </Box>
  );
}

/** Forgotten password: the address, then the emailed code with a new password. */
export function ResetPasswordDialog({ initialEmail, onDone, onClose }: { initialEmail: string; onDone: (email: string, password: string) => Promise<void>; onClose: () => void }) {
  const { t } = useI18n();
  const { error, notice, busy, setError, run } = useStep();
  const [email, setEmail] = useState(initialEmail);
  const [reset, setReset] = useState<{ finish: ReturnType<typeof startPasswordReset> } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");

  const sendCode = async () => {
    await requestPasswordReset(email);
    setReset({ finish: startPasswordReset(email) });
    setCode("");
    // Same answer whether or not the address has an account, so the form cannot be used to probe.
    return t("auth.resetSent");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!reset) {
      const found = validateAuthFields({ email }, { email: true });
      if (found.email) return setError(t(found.email));
      return void run(sendCode, "errors.sendCode");
    }
    if (!isCode(code)) return setError(t("auth.error.codeInvalid"));
    const found = validateAuthFields({ password }, { password: "new" });
    if (found.password) return setError(t(found.password));
    void run(async () => {
      await reset.finish(code, password);
      await onDone(email, password);
      return null;
    }, "errors.resetFailed");
  };

  return (
    <Box title={t("auth.resetTitle")} note={t(reset ? "auth.resetCodeNote" : "auth.resetSubtitle")} busy={busy} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {reset ? (
          <>
            <CodeField value={code} onChange={setCode} />
            <AuthField id="reset-password" label={t("auth.newPassword")} type="password" autoComplete="new-password" hint={t("auth.use8")} value={password} onChange={(event) => setPassword(event.target.value)} />
          </>
        ) : (
          <AuthField id="reset-email" label={t("auth.email")} type="email" autoComplete="email" autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
        )}
        <Messages error={error} notice={notice} />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? t("auth.pleaseWait") : t(reset ? "auth.resetSave" : "auth.sendReset")}</Button>
        {reset ? (
          <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => void run(sendCode, "errors.sendCode")}>{t("auth.codeResend")}</Button>
        ) : null}
      </form>
    </Box>
  );
}
