import { redirect } from "next/navigation";

import { PracticeForm } from "@/components/welcome/practice-form";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { welcomeRedirect } from "@/lib/members/onboarding";
import { getMemberStatus, getSalespeople } from "@/lib/members/queries";

type PageProps = { searchParams: Promise<{ edit?: string }> };

export default async function WelcomePracticePage({ searchParams }: PageProps) {
  const [{ edit }, status] = await Promise.all([searchParams, getMemberStatus()]);
  const to = welcomeRedirect("practice", status, { edit: edit === "1" });
  if (to) redirect(to);

  const salespeople = await getSalespeople();
  const editing = status.kind === "member" ? { name: status.client.name } : null;

  return (
    <WelcomeShell
      step="practice"
      title={editing ? "Edit practice details" : "Tell us about your practice"}
      description={
        editing
          ? "Update what you told us when you joined."
          : "Membership is free. These details set up your practice so you can save products and request your pricing."
      }
    >
      <PracticeForm salespeople={salespeople} editing={editing} />
    </WelcomeShell>
  );
}
