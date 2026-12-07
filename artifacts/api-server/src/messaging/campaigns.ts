import { and, eq } from "drizzle-orm";
import {
  db,
  messagingCampaigns,
  campaignRecipients,
  contactConsents,
  messagingAccounts,
} from "@workspace/db";
import { eligible } from "./domain";

export async function addRecipient(
  tenantId: number,
  campaignId: number,
  consentId: number,
) {
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .select()
      .from(messagingCampaigns)
      .where(
        and(
          eq(messagingCampaigns.tenantId, tenantId),
          eq(messagingCampaigns.id, campaignId),
        ),
      )
      .for("update");
    if (campaign?.status !== "draft") return false;
    const [account] = await tx
      .select()
      .from(messagingAccounts)
      .where(
        and(
          eq(messagingAccounts.tenantId, tenantId),
          eq(messagingAccounts.id, campaign.accountId),
        ),
      )
      .for("share");
    const [consent] = await tx
      .select()
      .from(contactConsents)
      .where(
        and(
          eq(contactConsents.tenantId, tenantId),
          eq(contactConsents.id, consentId),
        ),
      )
      .for("share");
    if (!consent || !eligible(consent, account.approved)) return false;
    await tx
      .insert(campaignRecipients)
      .values({ tenantId, campaignId, consentId, phone: consent.phone })
      .onConflictDoNothing();
    return true;
  });
}
