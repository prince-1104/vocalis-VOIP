import test from "node:test";
import assert from "node:assert/strict";
import { applyMigrations } from "@workspace/db/migrations";
import { configured, directory, withDatabase } from "./pg-databases";
import { messagingConfig, rateBucket } from "../src/messaging/config";
import { assertTransition, eligible, usPhone } from "../src/messaging/domain";
import { MockProvider } from "../src/messaging/provider";
import express from "express";
import { once } from "node:events";
import { messagingRouter } from "../src/messaging/router";
import {
  resolveUser,
  generateSessionId,
  signToken,
} from "../src/middleware/auth";
import { rows, resetDatabase } from "./fake-db";

test("authenticated API scopes campaigns and protects sender approval", async (t) => {
  resetDatabase();
  const previous = process.env.MESSAGING_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.MESSAGING_ENABLED;
    else process.env.MESSAGING_ENABLED = previous;
  });
  rows.users = [{ id: 10, isSuperadmin: false }];
  rows.tenants = [{ id: 1, ownerId: 10, status: "active" }];
  rows.tenant_users = [
    { id: 100, tenantId: 1, userId: 10, role: "manager", isActive: true },
  ];
  const jti = generateSessionId();
  rows.tenant_sessions = [
    {
      token: jti,
      tenantUserId: 100,
      tenantId: 1,
      expiresAt: new Date(Date.now() + 60000),
      revokedAt: null,
    },
  ];
  rows.messaging_campaigns = [
    { id: 11, tenantId: 1 },
    { id: 22, tenantId: 2 },
  ];
  const app = express();
  app.use(resolveUser, messagingRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base =
    "http://127.0.0.1:" +
    (server.address() as import("node:net").AddressInfo).port;
  const headers = {
    authorization: "Bearer " + signToken({ tenantUserId: 100, jti }),
  };
  process.env.MESSAGING_ENABLED = "false";
  assert.equal((await fetch(base + "/campaigns", { headers })).status, 404);
  process.env.MESSAGING_ENABLED = "true";
  assert.equal((await fetch(base + "/campaigns")).status, 401);
  const response = await fetch(base + "/campaigns?tenantId=2", { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [{ id: 11, tenantId: 1 }]);
  assert.equal(
    (await fetch(base + "/accounts", { method: "POST", headers })).status,
    403,
  );
});

test("configuration defaults closed and rejects live providers or invalid limits", () => {
  assert.equal(messagingConfig({}).enabled, false);
  assert.equal(messagingConfig({}).hourlyLimit, 500);
  for (const env of [
    { SMS_LIVE_SENDING_ENABLED: "true" },
    { MESSAGING_PROVIDER: "twilio" },
    { SMS_RATE_LIMIT_PER_HOUR: "0" },
    { MESSAGING_ENABLED: "yes" },
    { MESSAGING_DEFAULT_REGION: "CA" },
  ])
    assert.throws(() => messagingConfig(env));
  assert.equal(rateBucket("global"), "dialog:messaging:v1:rate:global:all");
});
test("US numbers normalize and non-US NANP destinations are refused", () => {
  assert.equal(usPhone("(202) 555-0123"), "+12025550123");
  for (const phone of ["+14165550123", "123", "2025550123 ext 12"])
    assert.throws(() => usPhone(phone));
});
test("documented consent and sender approval are both required", () => {
  const yes = {
    optedOut: false,
    source: "signed form",
    recordedAt: new Date(0),
  };
  assert.ok(eligible(yes, true));
  for (const consent of [
    { ...yes, optedOut: true },
    { ...yes, source: " " },
    { ...yes, recordedAt: new Date(Date.now() + 100000) },
  ])
    assert.equal(eligible(consent, true), false);
  assert.equal(eligible(yes, false), false);
});
test("campaign and message transitions reject skipping and terminal reopening", () => {
  assertTransition("campaign", "draft", "scheduled");
  assertTransition("message", "processing", "accepted");
  assert.throws(() => assertTransition("campaign", "draft", "running"));
  assert.throws(() => assertTransition("message", "opted_out", "queued"));
});
test("mock success is deterministic and errors are classified", async () => {
  const input = {
    to: "+12025550123",
    body: "fixture",
    idempotencyKey: "fixture",
  };
  const mock = new MockProvider();
  assert.deepEqual(await mock.send(input), await mock.send(input));
  assert.equal((await mock.send(input)).ok, true);
  for (const scenario of ["permanent", "transient"] as const)
    assert.deepEqual(await new MockProvider(scenario).send(input), {
      ok: false,
      classification: scenario,
      code: "mock_" + scenario,
    });
  assert.equal(mock.normalizeDelivery("unknown"), "requires_review");
});
test(
  "database enforces same-tenant relationships, unique destinations and valid transitions",
  { skip: !configured },
  async (t) => {
    await withDatabase(t, async (connect) => {
      const c = await connect();
      await applyMigrations(c, directory);
      await c.query(`insert into users(id) values(10),(20);
      insert into tenants(id,name,slug,owner_id) values(1,'a','a',10),(2,'b','b',20);
      insert into contacts(id,user_id,phone) values(1,10,'+12025550123');
      insert into messaging_accounts(tenant_id,sender,approved) values(1,'mock',true);
      insert into message_templates(tenant_id,body) values(1,'test');
      insert into messaging_campaigns(tenant_id,name,account_id,template_id) values(1,'test',1,1);
      insert into contact_consents(tenant_id,owner_id,contact_id,phone,source,recorded_at,opted_out) values(1,10,1,'+12025550123','form',now(),false);`);
      const insert =
        "insert into messaging_recipients(tenant_id,campaign_id,consent_id,phone) values($1,1,1,'+12025550123')";
      await c.query(insert, [1]);
      await assert.rejects(c.query(insert, [1]), { code: "23505" });
      await assert.rejects(c.query(insert, [2]), { code: "23503" });
      await assert.rejects(
        c.query("update messaging_recipients set status='delivered'"),
        { code: "23514" },
      );
      await assert.rejects(
        c.query("update messaging_campaigns set status='running'"),
        { code: "23514" },
      );
      await c.query("update contact_consents set opted_out=true where id=1");
      assert.equal(
        (await c.query("select status from messaging_recipients")).rows[0]
          .status,
        "opted_out",
      );
    });
  },
);
