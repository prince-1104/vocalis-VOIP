import { Router, type ErrorRequestHandler } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  messagingCampaigns,
  contactConsents,
  contactsTable,
  messagingAccounts,
  messageTemplates,
} from "@workspace/db";
import { requireRole } from "../middleware/auth";
import { messagingConfig } from "./config";
import { usPhone } from "./domain";
import { addRecipient } from "./campaigns";

export const messagingRouter = Router();
messagingRouter.use(requireRole("admin", "manager"), (req, res, next) => {
  if (!messagingConfig().enabled || !req.tenantId) {
    res.sendStatus(404);
    return;
  }
  next();
});
messagingRouter.post("/accounts", requireRole("admin"), async (req, res) => {
  const { sender, approved } = req.body ?? {};
  if (typeof sender !== "string" || typeof approved !== "boolean") {
    res.sendStatus(400);
    return;
  }
  let normalized: string;
  try {
    normalized = usPhone(sender);
  } catch {
    res.sendStatus(422);
    return;
  }
  const [row] = await db
    .insert(messagingAccounts)
    .values({ tenantId: req.tenantId!, sender: normalized, approved })
    .returning({ id: messagingAccounts.id });
  res.status(201).json(row);
});
messagingRouter.post("/templates", async (req, res) => {
  const body = req.body?.body;
  if (typeof body !== "string" || !body.trim()) {
    res.sendStatus(400);
    return;
  }
  const [row] = await db
    .insert(messageTemplates)
    .values({ tenantId: req.tenantId!, body })
    .returning({ id: messageTemplates.id });
  res.status(201).json(row);
});
messagingRouter.get("/campaigns", async (req, res) => {
  res.json(
    await db
      .select()
      .from(messagingCampaigns)
      .where(eq(messagingCampaigns.tenantId, req.tenantId!)),
  );
});
messagingRouter.post("/campaigns", async (req, res) => {
  const { name, accountId, templateId } = req.body ?? {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    !Number.isSafeInteger(accountId) ||
    !Number.isSafeInteger(templateId)
  ) {
    res.sendStatus(400);
    return;
  }
  const tenantId = req.tenantId!;
  const [accounts, templates] = await Promise.all([
    db
      .select({ id: messagingAccounts.id })
      .from(messagingAccounts)
      .where(
        and(
          eq(messagingAccounts.tenantId, tenantId),
          eq(messagingAccounts.id, accountId),
        ),
      ),
    db
      .select({ id: messageTemplates.id })
      .from(messageTemplates)
      .where(
        and(
          eq(messageTemplates.tenantId, tenantId),
          eq(messageTemplates.id, templateId),
        ),
      ),
  ]);
  if (!accounts.length || !templates.length) {
    res.sendStatus(404);
    return;
  }
  const [row] = await db
    .insert(messagingCampaigns)
    .values({ tenantId: req.tenantId!, name, accountId, templateId })
    .returning({ id: messagingCampaigns.id });
  res.status(201).json(row);
});
messagingRouter.post("/consents", requireRole("admin"), async (req, res) => {
  const { contactId, source, optedOut } = req.body ?? {};
  if (
    !Number.isSafeInteger(contactId) ||
    typeof source !== "string" ||
    !source.trim() ||
    typeof optedOut !== "boolean"
  ) {
    res.sendStatus(400);
    return;
  }
  const [contact] = await db
    .select()
    .from(contactsTable)
    .where(
      and(
        eq(contactsTable.id, contactId),
        eq(contactsTable.userId, req.tenantOwnerId!),
      ),
    );
  if (!contact) {
    res.sendStatus(404);
    return;
  }
  let phone: string;
  try {
    phone = usPhone(contact.phone);
  } catch {
    res.sendStatus(422);
    return;
  }
  const values = {
    tenantId: req.tenantId!,
    ownerId: req.tenantOwnerId!,
    contactId,
    source,
    optedOut,
    phone,
    recordedAt: new Date(),
  };
  const [row] = await db
    .insert(contactConsents)
    .values(values)
    .onConflictDoUpdate({
      target: [contactConsents.tenantId, contactConsents.phone],
      set: { contactId, source, optedOut, recordedAt: values.recordedAt },
    })
    .returning({ id: contactConsents.id });
  res.json(row);
});
messagingRouter.post("/campaigns/:id/recipients", async (req, res) => {
  const campaignId = Number(req.params.id),
    consentId = req.body?.consentId;
  if (!Number.isSafeInteger(campaignId) || !Number.isSafeInteger(consentId)) {
    res.sendStatus(400);
    return;
  }
  res.sendStatus(
    (await addRecipient(req.tenantId!, campaignId, consentId)) ? 204 : 409,
  );
});

// Drizzle errors can embed bound values, including a full template or consent source.
const sanitizeMessagingError: ErrorRequestHandler = (_error, _req, _res, next) => {
  next(new Error("Messaging operation failed"));
};
messagingRouter.use(sanitizeMessagingError);
