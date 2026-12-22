import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "@/components/ui/sonner";
import { ArrowRight, FileSpreadsheet, FileText, Landmark, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AuthModal } from "@/components/auth/AuthModal";
import { SiteFooter, SiteHeader } from "@/components/layout/SiteChrome";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DawnStory } from "@/components/landing/DawnStory";
import { ExampleEstimate } from "@/components/landing/ExampleEstimate";
import { Photo, type PhotoName } from "@/components/media/Photo";
import { ReportSheet } from "@/components/landing/ReportSheet";
import { SectionIndex } from "@/components/landing/SectionIndex";
import { Reveal } from "@/components/motion/Reveal";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/context/I18nContext";
import { optionKey } from "@/types/farm";

/** Where the demo farm works out the answer to each question a bank asks. */
const ANSWERED_AT = ["cost", "earnings", "loan", "risk"];

const BIRDS: Array<{ id: "broiler" | "layer-cage" | "desi"; photo: PhotoName; alt: string; text: string }> = [
  { id: "broiler", photo: "broilers-close", alt: "home.broilersAlt", text: "home.birdBroiler" },
  { id: "layer-cage", photo: "layer-cages", alt: "home.layerAlt", text: "home.birdLayer" },
  { id: "desi", photo: "desi-yard", alt: "home.desiAlt", text: "home.birdDesi" },
];

const HEADING = "font-display text-3xl font-extrabold leading-tight sm:text-heading-40";

export default function Landing() {
  const { t } = useI18n();
  const { isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // "Delete my account" comes here first and the session ends here: ended on /account, its sign-in guard would
  // send the person to /login before this page had loaded.
  useEffect(() => {
    if (!(location.state as { accountDeleted?: boolean } | null)?.accountDeleted) return;
    logout();
    toast.success(t("account.deletedDone"));
    navigate("/", { replace: true, state: null });
  }, [location.state, logout, navigate, t]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");

  const openSignup = () => {
    setAuthMode("signup");
    setAuthModalOpen(true);
  };

  const navLinks = [
    { href: "#how-it-works", label: t("home.howItWorks") },
    { href: "#bank", label: t("home.navBank") },
    { href: "#faq", label: t("landing.faq") },
  ];

  const questions = [1, 2, 3, 4].map((n) => ({ q: t(`home.q${n}`), a: t(`home.a${n}`), to: `/demo/money/${ANSWERED_AT[n - 1]}` }));
  const flow = [1, 2, 3].map((n) => ({ title: t(`home.flow${n}Title`), desc: t(`home.flow${n}Desc`) }));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader links={navLinks} onSignup={openSignup} />
      <AuthModal open={authModalOpen} mode={authMode} onOpenChange={setAuthModalOpen} onModeChange={setAuthMode} />

      <main>
        <DawnStory
          title={t("home.flowTitle")}
          steps={flow}
          hero={
            <div className="max-w-[40rem]">
              {/* The heading is shown at once: on a phone a fade would hold back the first paint. */}
              <h1 className="font-display text-heading-35 font-extrabold leading-[1.14] sm:text-heading-45 xl:text-heading-49">{t("landing.heroTitle")}</h1>
              <p className="mt-5 max-w-[32rem] text-lg leading-relaxed text-white/90">{t("home.heroDesc")}</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="bg-straw text-straw-foreground hover:bg-straw/90">
                  <Link to="/start">
                    {t("landing.tryEstimate")}
                    <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="border-white/50 bg-black/20 text-white hover:bg-white/15 hover:text-white">
                  {isAuthenticated ? <Link to="/farm">{t("home.openWorkspace")}</Link> : <Link to="/demo/money/cost">{t("landing.tryDemo")}</Link>}
                </Button>
              </div>
            </div>
          }
        />

        {/* The questions a bank asks, each with the demo screen that answers it, beside one worked example. */}
        <section id="questions" className="scroll-mt-16 bg-card">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:px-8 lg:py-28">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className={HEADING}>{t("home.questionsTitle")}</h2>
              <p className="mt-4 max-w-md text-copy-17 leading-relaxed text-muted-foreground">{t("home.questionsDesc")}</p>
              <ExampleEstimate className="mt-8" />
            </div>
            <Accordion type="single" collapsible defaultValue="question-0" className="w-full">
              {questions.map(({ q, a, to }, index) => (
                <AccordionItem key={q} value={`question-${index}`}>
                  <AccordionTrigger className="gap-6 py-7 text-left font-display text-2xl font-extrabold leading-snug hover:text-primary hover:no-underline data-[state=open]:text-primary sm:text-heading-32">{q}</AccordionTrigger>
                  <AccordionContent className="pb-8">
                    <p className="max-w-[54ch] text-copy-17 leading-relaxed text-muted-foreground">{a}</p>
                    <Link to={to} className="group mt-4 inline-flex min-h-11 items-center gap-1.5 text-copy-15 font-bold text-primary hover:underline">
                      {t("home.seeWorked")}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* What a plan covers: the seven parts of the farm. */}
        <section id="parts" className="scroll-mt-16">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <h2 className={`max-w-xl ${HEADING}`}>{t("home.partsTitle")}</h2>
              <p className="max-w-sm text-copy-17 leading-relaxed text-muted-foreground">{t("home.partsDesc")}</p>
            </div>
            <div className="mt-10">
              <SectionIndex />
            </div>
          </div>
        </section>

        {/* For the bank: the report itself over the papers it replaces. */}
        <section id="bank" className="scroll-mt-16 border-y border-border/70 bg-card">
          <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:px-8 lg:py-28">
            <Reveal className="relative pb-24 pr-4 sm:pb-16 sm:pr-24">
              <Photo name="project-papers" alt={t("home.papersAlt")} sizes="(min-width: 1024px) 45vw, 100vw" className="aspect-[4/3] w-full rounded-card" />
              <div className="absolute bottom-0 right-0 w-56 rotate-2 sm:w-64">
                <ReportSheet />
              </div>
            </Reveal>
            <div>
              <h2 className={HEADING}>{t("home.bankTitle")}</h2>
              <p className="mt-4 max-w-[52ch] text-copy-17 leading-relaxed text-muted-foreground">{t("home.bankDesc")}</p>
              <ul className="mt-8 divide-y divide-border border-y border-border">
                {[
                  { icon: FileText, title: t("landing.exportPdfTitle"), desc: t("landing.exportPdfDesc") },
                  { icon: FileSpreadsheet, title: t("landing.exportXlsxTitle"), desc: t("landing.exportXlsxDesc") },
                  { icon: Landmark, title: t("home.bankNabardTitle"), desc: t("home.bankNabardDesc") },
                ].map(({ icon: Icon, title, desc }) => (
                  <li key={title} className="flex gap-4 py-5">
                    <Icon className="mt-0.5 h-6 w-6 shrink-0 text-primary" strokeWidth={1.75} />
                    <div>
                      <h3 className="text-lg font-bold leading-snug text-foreground">{title}</h3>
                      <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Kinds of bird: one at a time, large. */}
        <section id="birds" className="scroll-mt-16">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
            <h2 className={`max-w-2xl ${HEADING}`}>{t("home.birdsTitle")}</h2>
            <p className="mt-4 max-w-xl text-copy-17 leading-relaxed text-muted-foreground">{t("home.birdsDesc")}</p>
            <Tabs defaultValue="broiler" className="mt-8">
              <TabsList className="h-auto w-full flex-wrap justify-start gap-1 sm:w-auto">
                {BIRDS.map(({ id }) => (
                  <TabsTrigger key={id} value={id} className="min-h-11 flex-1 px-5 text-copy-15 sm:flex-none">
                    {t(optionKey("bird", id))}
                  </TabsTrigger>
                ))}
              </TabsList>
              {BIRDS.map(({ id, photo, alt, text }) => (
                <TabsContent key={id} value={id} className="mt-4 overflow-hidden rounded-card motion-safe:animate-fade-in">
                  <div className="grid bg-primary text-primary-foreground lg:grid-cols-[1.7fr_1fr]">
                    <Photo name={photo} alt={t(alt)} sizes="(min-width: 1024px) 65vw, 100vw" className="aspect-[4/3] h-full w-full sm:aspect-[16/9]" />
                    <div className="flex flex-col justify-end p-7 lg:p-10">
                      <h3 className="font-display text-heading-32 font-extrabold leading-tight">{t(optionKey("bird", id))}</h3>
                      <p className="mt-3 text-copy-17 leading-relaxed text-primary-foreground/90">{t(text)}</p>
                    </div>
                  </div>
                </TabsContent>
              ))}
            </Tabs>
            <div className="mt-12 grid gap-4 border-t border-border pt-10 md:grid-cols-[1.4fr_1fr] md:items-end">
              <p className="font-display text-4xl font-extrabold leading-tight text-primary sm:text-6xl">{t("landing.trust1")}</p>
              <p className="max-w-md text-copy-17 leading-relaxed text-muted-foreground">{t("home.coverageDesc")}</p>
            </div>
          </div>
        </section>

        {/* The assistant: ask, and see what it does with the question; then plainly where the data goes. */}
        <section id="ai" className="scroll-mt-16 bg-[hsl(165_40%_9%)] text-white">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-20 lg:px-8 lg:py-28">
            <div>
              <h2 className={HEADING}>{t("landing.aiTitle")}</h2>
              <p className="mt-4 max-w-[48ch] text-copy-17 leading-relaxed text-white/85">{t("landing.aiDesc")}</p>
              <div className="mt-10 flex gap-4 border-t border-white/20 pt-6">
                <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-straw" strokeWidth={1.75} />
                <div>
                  <h3 className="text-copy-17 font-bold leading-snug">{t("landing.faq4Q")}</h3>
                  <p className="mt-1 max-w-[48ch] text-copy-15 leading-relaxed text-white/85">{t("landing.faq4A")}</p>
                </div>
              </div>
            </div>
            <Tabs defaultValue="1" orientation="vertical">
              <TabsList aria-label={t("landing.aiTitle")} className="flex h-auto flex-col items-stretch gap-3 bg-transparent p-0">
                {[1, 2, 3].map((n) => (
                  <TabsTrigger
                    key={n}
                    value={String(n)}
                    className="min-h-14 w-fit max-w-full justify-start whitespace-normal rounded-2xl rounded-bl-sm border border-white/25 bg-transparent px-5 py-3 text-left font-display text-lg font-bold text-white hover:border-straw data-[state=active]:border-straw data-[state=active]:bg-straw data-[state=active]:text-straw-foreground"
                  >
                    {t(`home.ask${n}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
              {[1, 2, 3].map((n) => (
                <TabsContent key={n} value={String(n)} className="mt-6 rounded-2xl rounded-tl-sm bg-white/[0.08] p-6 motion-safe:animate-fade-in sm:ml-10">
                  <h3 className="text-copy-17 font-bold">{t(`landing.aiPoint${n}Title`)}</h3>
                  <p className="mt-1.5 text-copy-16 leading-relaxed text-white/85">{t(`landing.aiPoint${n}Desc`)}</p>
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </section>

        {/* Questions people ask. */}
        <section id="faq" className="scroll-mt-16">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:px-8 lg:py-28">
            <h2 className={HEADING}>{t("landing.commonQuestions")}</h2>
            <Accordion type="single" collapsible className="w-full">
              {[1, 2, 3].map((index) => (
                <AccordionItem key={index} value={`faq-${index}`}>
                  <AccordionTrigger className="text-left text-lg">{t(`landing.faq${index}Q`)}</AccordionTrigger>
                  <AccordionContent className="text-copy-16 leading-relaxed text-muted-foreground">{t(`landing.faq${index}A`)}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* Closing action over the land it would stand on, the same label as the hero. */}
        <section className="relative isolate overflow-hidden bg-[hsl(165_45%_6%)] text-white">
          <Photo name="land-above" alt={t("home.landAlt")} sizes="100vw" className="absolute inset-0 -z-10 h-full w-full" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[hsl(165_45%_6%/0.92)] via-[hsl(165_45%_6%/0.72)] to-[hsl(165_45%_6%/0.35)]" />
          <div className="mx-auto flex min-h-[32rem] max-w-7xl flex-col items-start justify-end px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="max-w-2xl font-display text-heading-35 font-extrabold leading-tight sm:text-heading-49">{t("home.ctaTitle")}</h2>
            <p className="mt-4 text-lg text-white/90">{t("home.ctaDesc")}</p>
            <Button asChild size="lg" className="mt-8 bg-straw text-straw-foreground hover:bg-straw/90">
              <Link to="/start">
                {t("landing.tryEstimate")}
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
