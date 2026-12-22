import { ContentPage } from "@/components/layout/SiteChrome";
import { useI18n } from "@/context/I18nContext";

const SECTIONS = ["collect", "use", "share", "retention", "cookies", "security", "choices", "rights", "contact"] as const;

export default function PrivacyPolicyPage() {
  const { t } = useI18n();
  return (
    <ContentPage title={t("privacy.title")} intro={t("legal.lastUpdated")} sections={SECTIONS.map((id) => ({ id, title: t(`privacy.${id}Title`) }))}>
      {SECTIONS.map((section) => (
        <section key={section}>
          <h2 id={section}>{t(`privacy.${section}Title`)}</h2>
          <p className="mt-2 text-muted-foreground">{t(`privacy.${section}Body`)}</p>
        </section>
      ))}
    </ContentPage>
  );
}
