import Link from "next/link";

import { BackLink } from "@/components/panels";
import { PageHeader, secondaryButton } from "@/components/ui";
import { requireWmsAccess } from "@/lib/require-wms-access";
import { listStaff } from "@/lib/staff";
import { buildStaffDirectory } from "@/lib/staff-names";

import { FormSettingsDesk } from "./forms-desk";

export default async function FormSettingsPage() {
  const actor = await requireWmsAccess();
  const staff = buildStaffDirectory(await listStaff(actor), actor.userId);

  return (
    <div className="space-y-8">
      <div>
        <BackLink href="/settings">Settings</BackLink>
        <div className="mt-2">
          <PageHeader
            title="Form settings"
            actions={
              <Link href="/intake" className={secondaryButton}>
                Form submissions
              </Link>
            }
          >
            Choose who receives email notifications for each public form and
            whether submitters receive a confirmation email.
          </PageHeader>
        </div>
      </div>
      <FormSettingsDesk staff={staff} />
    </div>
  );
}
