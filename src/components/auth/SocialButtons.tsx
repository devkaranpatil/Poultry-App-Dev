import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/auth/GoogleMark";
import { useI18n } from "@/context/I18nContext";
import { authErrorKey } from "@/lib/authErrors";
import { rememberPostAuthRedirect, signInWithProvider, type SocialProvider } from "@/services/auth.service";

/** Facebook's round f, in the colours its sign-in guidelines ask for. */
const FacebookMark = () => (
  <svg viewBox="0 0 24 24" className="mr-2 h-5 w-5" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#fff" />
    <path fill="#0866FF" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const BUTTONS: Record<SocialProvider, { Mark: () => JSX.Element; label: string }> = {
  google: { Mark: GoogleMark, label: "auth.continueGoogle" },
  facebook: { Mark: FacebookMark, label: "auth.continueFacebook" },
};

/** The buttons shown. Facebook works, but stays out until Meta approves the app for the public; add it back here. */
const SHOWN: SocialProvider[] = ["google"];

interface SocialButtonsProps {
  redirectTo: string;
  onError: (message: string | null) => void;
  disabled?: boolean;
  /** Opens the popup that signs in with an emailed code. Sign-up leaves it out: it needs a name. */
  onEmailCode?: () => void;
}

/** The sign-in providers, under an "or", and an emailed code for signing in. A provider that isn't switched on yet says so when pressed. */
export const SocialButtons = ({ redirectTo, onError, disabled, onEmailCode }: SocialButtonsProps) => {
  const { t } = useI18n();

  const start = async (provider: SocialProvider) => {
    onError(null);
    try {
      rememberPostAuthRedirect(redirectTo);
      await signInWithProvider(provider);
    } catch (err) {
      onError(t(authErrorKey(err, "errors.providerUnavailable")));
    }
  };

  return (
    <>
      <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{t("auth.or")}</p>
      {SHOWN.map((provider) => {
        const { Mark, label } = BUTTONS[provider];
        return (
          <Button key={provider} type="button" variant="outline" className="w-full" disabled={disabled} onClick={() => void start(provider)}>
            <Mark />
            {t(label)}
          </Button>
        );
      })}
      {onEmailCode ? (
        <Button type="button" variant="outline" className="w-full" disabled={disabled} onClick={onEmailCode}>
          <Mail className="mr-2 h-5 w-5" aria-hidden="true" />
          {t("auth.emailCode")}
        </Button>
      ) : null}
    </>
  );
};
