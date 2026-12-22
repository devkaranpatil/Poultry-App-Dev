import { ContentPage } from "@/components/layout/SiteChrome";
import { useI18n } from "@/context/I18nContext";

// Kukkut sets no cookies (checked 2026-11-29: no document.cookie writes in use; sign-in and preferences live in
// localStorage under the farm.* keys). Keep this page in step if that ever changes.
const ITEMS = ["session", "prefs", "draft"] as const;
const AFTER = ["offline", "analytics", "choices"] as const;

export default function CookiePolicyPage() {
  const { t } = useI18n();
  return (
    <ContentPage title={t("cookies.title")} intro={t("legal.lastUpdated")} sections={["none", "storage", ...AFTER].map((id) => ({ id, title: t(`cookies.${id}Title`) }))}>
      <section>
        <h2 id="none">{t("cookies.noneTitle")}</h2>
        <p className="mt-2 text-muted-foreground">{t("cookies.noneBody")}</p>
      </section>
      <section>
        <h2 id="storage">{t("cookies.storageTitle")}</h2>
        <p className="mt-2 text-muted-foreground">{t("cookies.storageBody")}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {ITEMS.map((item) => (
            <li key={item}>{t(`cookies.item.${item}`)}</li>
          ))}
        </ul>
      </section>
      {AFTER.map((section) => (
        <section key={section}>
          <h2 id={section}>{t(`cookies.${section}Title`)}</h2>
          <p className="mt-2 text-muted-foreground">{t(`cookies.${section}Body`)}</p>
        </section>
      ))}
    </ContentPage>
  );
}
