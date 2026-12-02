import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
export async function verifyMembers({ request, create, admin, base, state }) {
  const sql = (command) => {
    const r = spawnSync(
      process.execPath,
      [
        resolve("node_modules/wrangler/bin/wrangler.js"),
        "d1",
        "execute",
        "DB",
        "--local",
        "--persist-to",
        state,
        "--json",
        "--command",
        command,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return JSON.parse(r.stdout)[0].results;
  };
  const list = async (cookie = admin) =>
    (await request("/members", { cookie })).data;
  const post = (body, expected = 201, cookie = admin) =>
    request("/members", { method: "POST", cookie, body, expected });
  const patch = (id, body, expected = 200) =>
    request("/members/" + id, {
      method: "PATCH",
      cookie: admin,
      body,
      expected,
    });
  const preview = async (body, cookie = admin) =>
    (await request("/members/import/preview", { method: "POST", cookie, body }))
      .data;
  const commit = (
    body,
    token,
    key = randomUUID(),
    expected = 201,
    cookie = admin,
  ) =>
    request("/members/import/commit", {
      method: "POST",
      cookie,
      body: { ...body, preview_token: token, idempotency_key: key },
      expected,
    });
  const counts = () =>
    sql(
      "SELECT (SELECT COUNT(*) FROM members) AS members,(SELECT COUNT(*) FROM member_imports) AS imports,(SELECT COUNT(*) FROM audit) AS audits",
    )[0];
  let rawChecks = 0;
  await request("/members", { expected: 401 });
  const first = (await post({ id: "P01", name: "Ana de Teste" })).data;
  await post({ id: "p01", name: "Outra" }, 409);
  await post({ id: 10, name: "ID numérico" }, 400);
  await post({ id: "12345", name: "Muito longo" }, 400);
  await post({ id: "P02", name: "" }, 400);
  let edited = (
    await patch("P01", { version: first.version, name: "Ana Revisada" })
  ).data;
  assert.equal(edited.version, 1);
  await patch("P01", { version: 0, name: "Concorrente" }, 409);
  await patch("P01", { version: 1, id: "P02", name: "Outro ID" }, 400);
  const inactive = (await patch("P01", { version: 1, active: false })).data;
  assert.equal(inactive.active, 0);
  const bank = await create("/accounts", {
      name: "Banco membros",
      type: "bank",
    }),
    ministry = await create("/boxes", { name: "Ministério membros" }),
    cat = await create("/categories", {
      name: "Oferta membros",
      movement_type: "income",
    });
  const row = (member) => ({
    date: "02/12/2026",
    ministry: ministry.id,
    category: cat.id,
    subcategory: "",
    value: "1,00",
    method: "pix",
    member,
    details: "",
  });
  const donation = (member) => ({
    bank_account_id: bank.id,
    cash_account_id: "",
    rows: [row(member)],
  });
  const wp = async (body) =>
    (await request("/worship/preview", { method: "POST", cookie: admin, body }))
      .data;
  const wc = (body, p, expected = 201) =>
    request("/worship/commit", {
      method: "POST",
      cookie: admin,
      body: {
        ...body,
        preview_token: p.preview_token,
        idempotency_key: randomUUID(),
      },
      expected,
    });
  assert.equal((await wp(donation("P01"))).valid, false);
  assert(
    !(await request("/worship/options", { cookie: admin })).data.members.some(
      (m) => m.id === "P01",
    ),
  );
  await patch("P01", { version: inactive.version, active: true });
  const p = await wp(donation("P01"));
  assert.equal(p.checks[0].entry.member_name, "Ana Revisada");
  const receipt = (await wc(donation("P01"), p)).data;
  const original = (await request("/operations", { cookie: admin })).data.find(
    (o) => o.id === receipt.operation_ids[0],
  );
  assert.equal(original.member_id, "P01");
  assert.equal(original.member_name, "Ana Revisada");
  edited = (await list()).find((m) => m.id === "P01");
  await patch("P01", { version: edited.version, name: "Ana Nome Atual" });
  let historic = (await request("/operations", { cookie: admin })).data.find(
    (o) => o.id === original.id,
  );
  assert.equal(historic.member_name, "Ana Revisada");
  assert.equal(historic.description, "Membro P01 — Ana Revisada");
  await request("/operations/" + historic.id, {
    method: "PATCH",
    cookie: admin,
    body: {
      version: historic.version,
      description: "Oferta conferida",
      movement_date: historic.movement_date,
      category_id: cat.id,
      amount_cents: historic.amount_cents,
      reason: "Revisão",
    },
  });
  historic = (await request("/operations", { cookie: admin })).data.find(
    (o) => o.id === original.id,
  );
  assert.equal(
    historic.description,
    "Oferta conferida - Membro P01 — Ana Revisada",
  );
  const anonymous = { ...donation(""), rows: [row(""), row("Não informado")] },
    ap = await wp(anonymous);
  assert.equal(ap.valid, true);
  const ar = (await wc(anonymous, ap)).data;
  for (const id of ar.operation_ids) {
    const op = (await request("/operations", { cookie: admin })).data.find(
      (o) => o.id === id,
    );
    assert.equal(op.member_id, null);
    assert.equal(op.member_name, null);
    assert.equal(op.member_number, null);
    assert.equal(op.description, "Oferta membros");
  }
  const changed = donation("P01"),
    beforeRename = await wp(changed);
  edited = (await list()).find((m) => m.id === "P01");
  await patch("P01", { version: edited.version, name: "Ana Atualizada" });
  await wc(changed, beforeRename, 409);
  const payload = {
      rows: [
        { id: "P01", name: "Ana Atualizada" },
        { id: "P02", name: "Bia de Teste" },
      ],
    },
    c0 = counts(),
    ip = await preview(payload);
  assert.equal(ip.valid, true);
  assert.equal(ip.totals.skip, 1);
  assert.deepEqual(counts(), c0);
  const key = randomUUID(),
    ir = (await commit(payload, ip.preview_token, key)).data;
  assert.equal(ir.totals.create, 1);
  const replay = (await commit(payload, ip.preview_token, key, 200)).data;
  assert.equal(replay.replayed, true);
  assert.equal(counts().members, c0.members + 1);
  await commit(
    { rows: [{ id: "P04", name: "Diferente" }] },
    ip.preview_token,
    key,
    409,
  );
  const invalid = {
    rows: [
      { id: "P03", name: "Nova Pessoa" },
      { id: "P01", name: "Nome de Importação" },
    ],
  };
  const bad = await preview(invalid);
  assert.equal(bad.valid, false);
  const b0 = counts();
  await commit(invalid, bad.preview_token, randomUUID(), 422);
  assert.deepEqual(counts(), b0);
  const allowed = { ...invalid, allow_updates: true },
    ok = await preview(allowed);
  assert.equal(ok.valid, true);
  assert.equal(ok.totals.update, 1);
  await commit(allowed, ok.preview_token);
  assert.equal(
    (await list()).find((m) => m.id === "P01").name,
    "Nome de Importação",
  );
  assert.equal(
    (await request("/operations", { cookie: admin })).data.find(
      (o) => o.id === original.id,
    ).member_name,
    "Ana Revisada",
  );
  const duplicates = await preview({
    rows: [
      { id: "P04", name: "A" },
      { id: "p04", name: "B" },
    ],
  });
  assert.equal(duplicates.valid, false);
  await request("/members/import/preview", {
    method: "POST",
    cookie: admin,
    body: { rows: [] },
    expected: 400,
  });
  const batch = { rows: [{ id: "P04", name: "Dora de Teste" }] },
    parallelPreview = await preview(batch),
    parallelKey = randomUUID();
  const headers = {
    Cookie: admin,
    "Content-Type": "application/json",
    "X-GMR-Request": "1",
  };
  const results = await Promise.all(
    [1, 2].map(() =>
      fetch(base + "/members/import/commit", {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...batch,
          preview_token: parallelPreview.preview_token,
          idempotency_key: parallelKey,
        }),
      }),
    ),
  );
  rawChecks += 2;
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await list()).filter((m) => m.id === "P04").length, 1);
  const large = {
    rows: Array.from({ length: 500 }, (_, i) => ({
      id: "X" + String(i).padStart(3, "0"),
      name: "Pessoa fictícia " + i,
    })),
  };
  const largePreview = await preview(large);
  assert.equal(largePreview.valid, true);
  const largeReceipt = (await commit(large, largePreview.preview_token)).data;
  assert.equal(largeReceipt.totals.create, 500);
  await request("/members/import/preview", {
    method: "POST",
    cookie: admin,
    body: { rows: [...large.rows, { id: "X999", name: "Excede" }] },
    expected: 400,
  });
  const failing = {
      rows: [
        { id: "ZOK", name: "Pessoa válida" },
        { id: "ZBAD", name: "Falha local" },
      ],
    },
    fp = await preview(failing),
    fk = randomUUID();
  sql(
    "CREATE TRIGGER members_test_fail BEFORE INSERT ON members WHEN NEW.id='ZBAD' BEGIN SELECT RAISE(ABORT,'MEMBERS_TEST_FAILURE'); END",
  );
  const f0 = counts();
  try {
    await commit(failing, fp.preview_token, fk, 500);
    assert.deepEqual(counts(), f0);
  } finally {
    sql("DROP TRIGGER members_test_fail");
  }
  await commit(failing, fp.preview_token, fk);
  const viewer = await create("/profiles", {
    name: "Consulta membros teste",
    permissions: ["members.view"],
  });
  await create("/users", {
    name: "Leitor fictício",
    login: "members-viewer",
    password: "Teste!Temporaria123",
    profile_id: viewer.id,
  });
  let vc = (
    await request("/login", {
      method: "POST",
      body: { login: "members-viewer", password: "Teste!Temporaria123" },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie: vc,
    body: {
      current_password: "Teste!Temporaria123",
      password: "Teste!Definitiva123",
    },
  });
  vc = (
    await request("/login", {
      method: "POST",
      body: { login: "members-viewer", password: "Teste!Definitiva123" },
    })
  ).cookie;
  assert((await list(vc)).length > 500);
  await post({ id: "Y01", name: "Negado" }, 403, vc);
  await request("/members/import/preview", {
    method: "POST",
    cookie: vc,
    body: payload,
    expected: 403,
  });
  const scopedProfile = await create("/profiles", {
    name: "Membros escopo teste",
    permissions: ["members.view", "members.manage", "movements.create"],
  });
  await create("/users", {
    name: "Restrito fictício",
    login: "members-scoped",
    password: "Teste!Temporaria123",
    profile_id: scopedProfile.id,
    box_ids: [ministry.id],
  });
  let sc = (
    await request("/login", {
      method: "POST",
      body: { login: "members-scoped", password: "Teste!Temporaria123" },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie: sc,
    body: {
      current_password: "Teste!Temporaria123",
      password: "Teste!Definitiva123",
    },
  });
  sc = (
    await request("/login", {
      method: "POST",
      body: { login: "members-scoped", password: "Teste!Definitiva123" },
    })
  ).cookie;
  assert(
    !(await request("/me", { cookie: sc })).data.permissions.includes(
      "members.manage",
    ),
  );
  await post({ id: "Y02", name: "Negado" }, 403, sc);
  await request("/members/import/preview", {
    method: "POST",
    cookie: sc,
    body: payload,
    expected: 403,
  });
  const csrf = await fetch(base + "/members", {
    method: "POST",
    headers: { Cookie: admin, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "Y03", name: "Negado" }),
  });
  assert.equal(csrf.status, 403);
  rawChecks++;
  await request("/members/P01", {
    method: "DELETE",
    cookie: admin,
    body: {},
    expected: 405,
  });
  assert.deepEqual(sql("PRAGMA foreign_key_check"), []);
  assert(
    (await request("/audit?action=update", { cookie: admin })).data.some(
      (a) => a.entity === "member" && a.record_id === "P01",
    ),
  );
  return rawChecks;
}
