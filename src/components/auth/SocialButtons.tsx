import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/auth/GoogleMark";
import { useI18n } from "@/context/I18nContext";
import { authErrorKey } from "@/lib/authErrors";
import { enabledProviders, rememberPostAuthRedirect, signInWithProvider, type SocialProvider } from "@/services/auth.service";

/** Facebook's round f and Apple's logo, in the colours their sign-in guidelines ask for. */
const FacebookMark = () => (
  <svg viewBox="0 0 24 24" className="mr-2 h-5 w-5" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#fff" />
    <path fill="#0866FF" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);
const AppleMark = () => (
  <svg viewBox="0 0 24 24" className="mr-2 h-5 w-5" aria-hidden="true">
    <path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
  </svg>
);

const BUTTONS: Record<SocialProvider, { Mark: () => JSX.Element; label: string }> = {
  google: { Mark: GoogleMark, label: "auth.continueGoogle" },
  facebook: { Mark: FacebookMark, label: "auth.continueFacebook" },
  apple: { Mark: AppleMark, label: "auth.continueApple" },
};

interface SocialButtonsProps {
  redirectTo: string;
  onError: (message: string | null) => void;
  disabled?: boolean;
}

/** Sign-in with Google, and with Facebook and Apple once they are switched on in Supabase. */
export const SocialButtons = ({ redirectTo, onError, disabled }: SocialButtonsProps) => {
  const { t } = useI18n();
  const [providers, setProviders] = useState<SocialProvider[]>(["google"]);

  useEffect(() => {
    let active = true;
    void enabledProviders().then((found) => active && setProviders(found));
    return () => {
      active = false;
    };
  }, []);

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
      {providers.map((provider) => {
        const { Mark, label } = BUTTONS[provider];
        return (
          <Button key={provider} type="button" variant="outline" className="w-full" disabled={disabled} onClick={() => void start(provider)}>
            <Mark />
            {t(label)}
          </Button>
        );
      })}
    </>
  );
};
