import { draftMode } from "next/headers";
import { stegaClean } from "next-sanity";

import { AnnouncementBar } from "@/components/home/announcement-bar";
import { MarketingVisualEditing } from "@/components/sanity/draft-visual-editing";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SkipToContent } from "@/components/skip-to-content";
import { publicPracticeLinks } from "@/lib/cms/directory";
import { publicIndexEntries } from "@/lib/cms/index-model";
import { readPublishedIndex } from "@/lib/cms/readers";
import { navFromIndex } from "@/lib/nav-data";
import { getAnnouncement } from "@/lib/public-catalog";

export async function MarketingShell({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [index, draft] = await Promise.all([readPublishedIndex(), draftMode()]);
  const navItems = navFromIndex(index);
  const entries = publicIndexEntries(index);
  const settings = index.settings;
  const announcement = await getAnnouncement(settings);

  return (
    <>
      <SkipToContent />
      <SiteHeader items={navItems} />
      {announcement ? <AnnouncementBar announcement={announcement} /> : null}
      <main id="main-content" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter
        careLinks={publicPracticeLinks(index).map((link) => ({
          label: link.label,
          href: link.href,
        }))}
        legalLinks={entries
          .filter((entry) => entry.kind === "policy")
          .map((entry) => ({ label: entry.title, href: entry.path }))}
        contactEmail={stegaClean(settings?.contactEmail ?? "")}
        contactPhone={stegaClean(settings?.contactPhone ?? "")}
      />
      {draft.isEnabled ? <MarketingVisualEditing /> : null}
    </>
  );
}
