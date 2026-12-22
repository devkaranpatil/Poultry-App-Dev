import { Link, useLocation } from "react-router-dom";
import { Check } from "lucide-react";
import { Art, type ArtName } from "@/app/art/Art";
import { Rise, RiseText } from "@/app/motion/Reveal";
import { MainMenu } from "@/app/shell/MainMenu";
import { useNewLook } from "@/app/theme/useNewLook";
import { Logo } from "@/components/brand/Logo";
import { useI18n } from "@/context/I18nContext";
import { APP_NAME } from "@/config/app";

/** Sign-in, sign-up and password pages: what an account gives on the green side, the form on the other. */
export function AuthLayout({
  title,
  subtitle,
  children,
  art = "hen-layer",
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  art?: ArtName;
}) {
  useNewLook();
  const { t } = useI18n();
  const { pathname } = useLocation();
  const benefits = [t("auth.benefit1"), t("auth.benefit2"), t("auth.benefit3")];

  return (
    <div className="grid min-h-dvh bg-background text-copy-17 text-foreground max-lg:grid-rows-[auto_1fr] lg:grid-cols-2">
      <aside className="on-field flex flex-col lg:p-10">
        <div className="flex min-h-16 items-center justify-between px-4 sm:px-8 lg:px-0">
          <Link to="/" className="inline-flex min-h-12 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t("app.goHome", { app: APP_NAME })}>
            <Logo />
          </Link>
          <MainMenu />
        </div>
        <div className="hidden flex-1 flex-col justify-center lg:flex">
          <Rise className="max-w-sm">
            <Art name={art} sizes="384px" eager />
          </Rise>
          <RiseText text={t("auth.panelTitle")} className="display-text mt-4 max-w-[16ch] font-display text-5xl" />
          <ul className="mt-6 space-y-3 text-lg">
            {benefits.map((benefit) => (
              <li key={benefit} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="flex justify-center px-4 pb-16 pt-10 sm:px-8 lg:items-center lg:pt-16">
        {/* The key replays the small entrance between logging in and signing up. */}
        <Rise key={pathname} className="w-full max-w-md">
          <h1 className="display-text font-display text-5xl">{title}</h1>
          {subtitle ? <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{subtitle}</p> : null}
          {/* The forms use the older fields; here they get the new look's sizes. */}
          <div className="mt-8 [&_form>button]:h-14 [&_form>button]:rounded-full [&_form>button]:text-lg [&_form>button]:font-semibold [&_input]:h-14 [&_input]:rounded-xl [&_input]:text-copy-17 [&_label]:text-copy-16">{children}</div>
        </Rise>
      </main>
    </div>
  );
}
