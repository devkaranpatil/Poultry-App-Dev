import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/app/shell/SiteShell";
import { Art } from "@/app/art/Art";
import { useI18n } from "@/context/I18nContext";

const NotFound = () => {
  const { t } = useI18n();
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="grid flex-1 lg:grid-cols-2">
        <div className="on-sky flex items-center justify-center p-8">
          <Art name="hen-desi" eager sizes="(min-width: 1024px) 448px, 256px" className="w-64 lg:w-[28rem]" />
        </div>
        <div className="flex flex-col justify-center px-4 py-14 sm:px-10 lg:px-16 lg:py-24">
          {/* Decoration (the heading below says what happened) in the text-safe brand gold (audit F06). */}
          <p className="font-display text-7xl font-extrabold leading-none text-straw-ink sm:text-8xl" aria-hidden="true">404</p>
          <h1 className="display-text mt-5 font-display text-4xl sm:text-5xl">{t("notFound.title")}</h1>
          <p className="mt-3 max-w-md text-copy-17 leading-relaxed text-muted-foreground">{t("notFound.desc")}</p>
          <ul className="mt-8 max-w-md divide-y divide-border border-y border-border">
            {[
              { to: "/", label: t("notFound.return") },
              { to: "/start", label: t("home3.start") },
              { to: "/demo", label: t("landing.tryDemo") },
            ].map(({ to, label }) => (
              <li key={to}>
                <Link to={to} className="group flex min-h-14 items-center justify-between gap-4 font-display text-xl font-extrabold hover:text-primary">
                  {label}
                  <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
};

export default NotFound;
