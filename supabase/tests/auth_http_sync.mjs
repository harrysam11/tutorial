import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const serviceRoleKey = process.env.SERVICE_ROLE_KEY;

assert.ok(apiUrl, "supabase status did not export API_URL");
assert.ok(anonKey, "supabase status did not export ANON_KEY");
assert.ok(serviceRoleKey, "supabase status did not export SERVICE_ROLE_KEY");

async function request(path, {
  method = "GET",
  token = anonKey,
  apiKey = anonKey,
  body,
  prefer
} = {}) {
  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${token}`,
    Accept: "application/json"
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const raw = await response.text();
  let parsed = null;
  if (raw) {
    try { parsed = JSON.parse(raw); } catch { parsed = raw; }
  }
  return { status: response.status, body: parsed };
}

function expectOk(result, label) {
  assert.ok(
    result.status >= 200 && result.status < 300,
    `${label} failed with HTTP ${result.status}: ${JSON.stringify(result.body)}`
  );
  return result.body;
}

async function createUser(label) {
  const email = `samfx-${label}-${randomUUID()}@example.invalid`;
  const password = `Aa1!${randomUUID()}-Zz`;
  const created = expectOk(await request("/auth/v1/admin/users", {
    method: "POST",
    token: serviceRoleKey,
    apiKey: serviceRoleKey,
    body: { email, password, email_confirm: true }
  }), `create Auth user ${label}`);
  const user = created.user ?? created;
  assert.ok(user.id, `Auth admin response omitted user ID for ${label}`);

  const session = expectOk(await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password }
  }), `password sign-in ${label}`);
  assert.ok(session.access_token, `Auth sign-in omitted access token for ${label}`);
  return { id: user.id, accessToken: session.access_token };
}

async function createWorkspace(user, name) {
  const value = expectOk(await request("/rest/v1/rpc/create_personal_workspace", {
    method: "POST",
    token: user.accessToken,
    body: { workspace_name: name }
  }), `create workspace ${name}`);
  const workspaceId = typeof value === "string" ? value : value?.id;
  assert.ok(workspaceId, `workspace RPC returned no ID for ${name}`);

  const visible = expectOk(await request(
    `/rest/v1/workspaces?id=eq.${workspaceId}&select=id,created_by`,
    { token: user.accessToken }
  ), `creator read workspace ${name}`);
  assert.equal(visible.length, 1, `creator cannot read workspace ${name}`);
  return workspaceId;
}

async function insertRow(table, select, row, user) {
  const result = expectOk(await request(
    `/rest/v1/${table}?select=${encodeURIComponent(select)}`,
    {
      method: "POST",
      token: user.accessToken,
      body: row,
      prefer: "return=representation"
    }
  ), `insert ${table}`);
  const inserted = Array.isArray(result) ? result[0] : result;
  assert.ok(inserted?.id || inserted?.workspace_id, `insert ${table} returned no row`);
  return inserted;
}

async function selectRows(table, query, user) {
  return expectOk(await request(`/rest/v1/${table}?${query}`, {
    token: user.accessToken
  }), `select ${table}`);
}

async function createAccount(user, workspaceId, name) {
  return insertRow("trading_accounts", "id,workspace_id,name", {
    workspace_id: workspaceId,
    name,
    base_currency: "USD"
  }, user);
}

async function createInstrument(user, workspaceId, symbol) {
  return insertRow("instruments", "id,workspace_id,symbol", {
    workspace_id: workspaceId,
    symbol,
    asset_class: "forex",
    quote_currency: "USD",
    calculation_adapter: "manual"
  }, user);
}

async function syncEvent(user, event) {
  return request("/rest/v1/rpc/apply_trade_sync_event", {
    method: "POST",
    token: user.accessToken,
    body: { p_event: event }
  });
}

const owner = await createUser("owner");
const member = await createUser("member");
const viewer = await createUser("viewer");

const ownerWorkspace = await createWorkspace(owner, "HTTP owner workspace");
const memberWorkspace = await createWorkspace(member, "HTTP member workspace");

expectOk(await request("/rest/v1/workspace_members?select=workspace_id,user_id,role", {
  method: "POST",
  token: owner.accessToken,
  body: { workspace_id: ownerWorkspace, user_id: viewer.id, role: "viewer" },
  prefer: "return=representation"
}), "add viewer membership");

const ownerAccount = await createAccount(owner, ownerWorkspace, "Owner manual account");
const ownerInstrument = await createInstrument(owner, ownerWorkspace, "EURUSD");
const memberAccount = await createAccount(member, memberWorkspace, "Member manual account");
const memberInstrument = await createInstrument(member, memberWorkspace, "GBPUSD");

const tradeId = `auth-http-trade-${randomUUID()}`;
const event = {
  event_id: randomUUID(),
  workspace_id: ownerWorkspace,
  entity_id: tradeId,
  operation: "upsert",
  expected_version: 0,
  payload: {
    account_id: ownerAccount.id,
    instrument_id: ownerInstrument.id,
    side: "long",
    status: "open",
    opened_at: "2026-12-24T00:00:00.000Z",
    review_metadata: { setup: "auth-http-e2e" }
  }
};

const first = expectOk(await syncEvent(owner, event), "owner HTTP trade sync");
assert.equal(first.status, "accepted");
assert.equal(first.version, 1);

const retry = expectOk(await syncEvent(owner, event), "idempotent HTTP retry");
assert.deepEqual(retry, first, "same event retry changed its acknowledgement");

const stale = expectOk(await syncEvent(owner, {
  ...event,
  event_id: randomUUID(),
  expected_version: 0
}), "stale-version HTTP sync");
assert.equal(stale.status, "conflict");
assert.equal(stale.server_version, 1);

const crossWorkspace = await syncEvent(owner, {
  ...event,
  event_id: randomUUID(),
  entity_id: `auth-http-cross-${randomUUID()}`,
  payload: {
    ...event.payload,
    account_id: memberAccount.id,
    instrument_id: memberInstrument.id
  }
});
assert.equal(crossWorkspace.status, 409, "cross-workspace account/instrument reference was not rejected");
assert.equal(crossWorkspace.body?.code, "23503");

const memberWorkspaces = await selectRows(
  "workspaces",
  `id=eq.${ownerWorkspace}&select=id`,
  member
);
assert.equal(memberWorkspaces.length, 0, "second user can read owner's workspace");

const ownWorkspace = await selectRows(
  "workspaces",
  `id=eq.${memberWorkspace}&select=id`,
  member
);
assert.equal(ownWorkspace.length, 1, "user cannot read their own workspace");

const hiddenTrade = await selectRows(
  "journal_trades",
  `id=eq.${encodeURIComponent(tradeId)}&select=id`,
  member
);
assert.equal(hiddenTrade.length, 0, "second user can read owner's trade");

for (const [table, id] of [
  ["workspaces", ownerWorkspace],
  ["trading_accounts", ownerAccount.id],
  ["instruments", ownerInstrument.id],
  ["journal_trades", tradeId]
]) {
  const rows = await selectRows(table, `id=eq.${encodeURIComponent(id)}&select=id`, viewer);
  assert.equal(rows.length, 1, `viewer cannot read shared ${table} row`);
}

const viewerWrite = await request("/rest/v1/trading_accounts", {
  method: "POST",
  token: viewer.accessToken,
  body: { workspace_id: ownerWorkspace, name: "Viewer must not create", base_currency: "USD" },
  prefer: "return=representation"
});
assert.equal(viewerWrite.status, 403, "viewer was allowed to insert an account");

const viewerSync = await syncEvent(viewer, {
  ...event,
  event_id: randomUUID(),
  entity_id: `auth-http-viewer-${randomUUID()}`
});
assert.equal(viewerSync.status, 403, "viewer was allowed to sync a trade");


const telegramToken = `12345:${"A".repeat(32)}`;
const telegramChatId = "123456789";
const telegramSave = expectOk(await request("/rest/v1/rpc/save_telegram_connection", {
  method: "POST",
  token: serviceRoleKey,
  apiKey: serviceRoleKey,
  body: {
    p_workspace_id: ownerWorkspace,
    p_user_id: owner.id,
    p_bot_token: telegramToken,
    p_chat_id: telegramChatId
  }
}), "save encrypted Telegram credential");
assert.equal(telegramSave, true);

const telegramStored = expectOk(await request("/rest/v1/rpc/get_telegram_connection", {
  method: "POST",
  token: serviceRoleKey,
  apiKey: serviceRoleKey,
  body: { p_workspace_id: ownerWorkspace, p_user_id: owner.id }
}), "read Telegram credential from Vault");
assert.equal(telegramStored.length, 1);
assert.equal(telegramStored[0].bot_token, telegramToken);
assert.equal(telegramStored[0].chat_id, telegramChatId);

const telegramStatus = expectOk(await request("/rest/v1/rpc/get_telegram_connection_status", {
  method: "POST",
  token: serviceRoleKey,
  apiKey: serviceRoleKey,
  body: { p_workspace_id: ownerWorkspace, p_user_id: owner.id }
}), "read Telegram connection status");
assert.equal(telegramStatus[0].connected, true);
assert.equal(telegramStatus[0].chat_id, telegramChatId);

const clientTelegramRead = await request(
  `/rest/v1/telegram_connections?workspace_id=eq.${ownerWorkspace}&select=workspace_id,user_id`,
  { token: owner.accessToken }
);
assert.ok(clientTelegramRead.status >= 400, "authenticated client can read Telegram credential metadata");

const clientTelegramRpc = await request("/rest/v1/rpc/get_telegram_connection", {
  method: "POST",
  token: owner.accessToken,
  body: { p_workspace_id: ownerWorkspace, p_user_id: owner.id }
});
assert.ok(clientTelegramRpc.status >= 400, "authenticated client can invoke the Vault read RPC");

const telegramDelete = expectOk(await request("/rest/v1/rpc/delete_telegram_connection", {
  method: "POST",
  token: serviceRoleKey,
  apiKey: serviceRoleKey,
  body: { p_workspace_id: ownerWorkspace, p_user_id: owner.id }
}), "delete Telegram Vault credential");
assert.equal(telegramDelete, true);
const telegramAfterDelete = expectOk(await request("/rest/v1/rpc/get_telegram_connection", {
  method: "POST",
  token: serviceRoleKey,
  apiKey: serviceRoleKey,
  body: { p_workspace_id: ownerWorkspace, p_user_id: owner.id }
}), "confirm Telegram credential deletion");
assert.equal(telegramAfterDelete.length, 0, "deleted Telegram credential is still readable");

console.log("PASS: real Auth password sign-in, creator workspace creation, owner membership,");
console.log("      cross-workspace isolation, viewer restrictions, sync, idempotency and version conflict.");
