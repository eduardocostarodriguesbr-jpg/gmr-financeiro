import React, { useEffect, useRef, useState } from "react";
import {
  parseMembersCsv,
  MEMBER_CSV_HEADER,
  type MemberImportRow,
  type MemberImportCheck,
} from "../shared/members";
import type { Member } from "../shared/memberData";
class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers:
      method === "GET"
        ? {}
        : { "Content-Type": "application/json", "X-GMR-Request": "1" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data: any = await response.json();
  if (!response.ok)
    throw new ApiError(data.error ?? "Não foi possível concluir.", data.code);
  return data;
}
type Preview = {
  valid: boolean;
  checks: MemberImportCheck[];
  totals: { create: number; update: number; skip: number };
  preview_token: string;
};
export function MembersManager({ canManage }: { canManage: boolean }) {
  const [members, setMembers] = useState<Member[]>([]),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0),
    [form, setForm] = useState<{
      id: string;
      name: string;
      version?: number;
    } | null>(null),
    [rows, setRows] = useState<MemberImportRow[]>([]),
    [allowUpdates, setAllowUpdates] = useState(false),
    [preview, setPreview] = useState<Preview | null>(null),
    [pending, setPending] = useState<any>(null),
    [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let valid = true;
    api("/members")
      .then((data) => {
        if (!Array.isArray(data))
          throw new Error("Resposta inválida ao consultar membros.");
        if (valid) setMembers(data);
      })
      .catch((e) => {
        if (valid) setError(e.message);
      });
    return () => {
      valid = false;
    };
  }, [reload]);
  const invalidate = () => {
    setPreview(null);
    setError("");
    setMessage("");
  };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    setBusy(true);
    try {
      await api(
        "/members" +
          (form.version === undefined ? "" : "/" + encodeURIComponent(form.id)),
        form.version === undefined ? "POST" : "PATCH",
        form,
      );
      setForm(null);
      setReload((n) => n + 1);
      setMessage("Membro salvo.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(member: Member) {
    setError("");
    setBusy(true);
    try {
      await api("/members/" + encodeURIComponent(member.id), "PATCH", {
        version: member.version,
        active: !member.active,
      });
      setReload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function template() {
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + MEMBER_CSV_HEADER + "\r\n"], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "modelo-membros.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    try {
      if (selected.size > 1048576)
        throw new Error("O CSV deve ter no máximo 1 MB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await selected.arrayBuffer(),
      );
      const data = parseMembersCsv(text);
      invalidate();
      setRows(data);
      setAllowUpdates(false);
      setForm(null);
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Salve o CSV em UTF-8 para importar os nomes corretamente."
          : (e as Error).message,
      );
    }
  }
  async function review() {
    setError("");
    setBusy(true);
    try {
      setPreview(
        await api("/members/import/preview", "POST", {
          rows,
          allow_updates: allowUpdates,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (!pending && !preview?.valid) return;
    const body = pending ?? {
      rows,
      allow_updates: allowUpdates,
      preview_token: preview!.preview_token,
      idempotency_key: crypto.randomUUID(),
    };
    setPending(body);
    setError("");
    setBusy(true);
    try {
      const result = await api("/members/import/commit", "POST", body);
      setMessage(
        `Importação concluída: ${result.totals.create} adicionados, ${result.totals.update} nomes atualizados, ${result.totals.skip} sem alteração.`,
      );
      setRows([]);
      setPreview(null);
      setPending(null);
      setReload((n) => n + 1);
    } catch (e) {
      const problem = e as ApiError;
      if (
        ["VALIDATION_FAILED", "REVIEW_REQUIRED"].includes(problem.code ?? "")
      ) {
        setPending(null);
        setPreview(null);
      }
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  const visible = members.filter((m) =>
    (m.id + " " + m.name)
      .toLocaleLowerCase("pt-BR")
      .includes(search.toLocaleLowerCase("pt-BR")),
  );
  return (
    <section className="panel members-panel">
      <div className="members-toolbar">
        <h2>Cadastro de membros</h2>
        <p>
          ID de até 4 caracteres e nome. Este cadastro não cria acesso ao
          sistema.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <div className="heading-actions">
          <label className="field">
            <span>Buscar por ID ou nome</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {canManage && (
            <>
              <button
                className="button primary"
                disabled={busy || !!pending}
                onClick={() => {
                  invalidate();
                  setForm({ id: "", name: "" });
                }}
              >
                Novo membro
              </button>
              <button
                className="button secondary"
                disabled={busy || !!pending}
                onClick={template}
              >
                Baixar modelo de membros
              </button>
              <button
                className="button secondary"
                disabled={busy || !!pending}
                onClick={() => file.current?.click()}
              >
                Importar membros CSV
              </button>
              <input
                ref={file}
                className="sr-only"
                aria-label="Arquivo CSV de membros"
                type="file"
                accept=".csv,text/csv"
                disabled={busy || !!pending}
                onChange={upload}
              />
            </>
          )}
        </div>
        {form && canManage && (
          <form
            aria-label="Cadastro de membro"
            onSubmit={save}
            className="members-form"
          >
            <label className="field">
              <span>ID do membro</span>
              <input
                value={form.id}
                readOnly={form.version !== undefined}
                required
                maxLength={4}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Nome do membro</span>
              <input
                value={form.name}
                required
                maxLength={120}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <div className="heading-actions">
              <button className="button primary" disabled={busy}>
                Salvar membro
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setForm(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
        {rows.length > 0 && canManage && (
          <section
            className="members-import"
            aria-label="Importação de membros"
          >
            <h3>Prévia da importação</h3>
            <p>
              {rows.length} linhas lidas. Até 500 membros por arquivo, com as
              colunas id;nome.
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                disabled={busy || !!pending}
                checked={allowUpdates}
                onChange={(e) => {
                  setAllowUpdates(e.target.checked);
                  invalidate();
                }}
              />
              Permitir atualizar nomes de IDs existentes
            </label>
            <p>
              IDs iguais com o mesmo nome não serão duplicados. Membros inativos
              precisam ser reativados no cadastro.
            </p>
            {!pending && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={review}
              >
                Validar importação de membros
              </button>
            )}
            {preview && (
              <>
                <p>
                  {preview.totals.create} novos · {preview.totals.update}{" "}
                  atualizações · {preview.totals.skip} sem alteração
                </p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Linha</th>
                        <th>ID</th>
                        <th>Nome</th>
                        <th>Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.checks.map((c) => (
                        <tr key={c.line}>
                          <td>{c.line}</td>
                          <td>{c.id}</td>
                          <td>{c.name}</td>
                          <td>
                            {c.errors.length
                              ? c.errors.join(" ")
                              : {
                                  create: "Adicionar",
                                  update: "Atualizar nome",
                                  skip: "Sem alteração",
                                }[c.action]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!preview.valid && (
                  <p className="error" role="alert">
                    Corrija o arquivo e importe novamente. Nenhum membro foi
                    salvo.
                  </p>
                )}
                {preview.valid && !pending && (
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={commit}
                  >
                    Confirmar importação de membros
                  </button>
                )}
              </>
            )}
            {pending && (
              <div role="alert">
                <p>
                  O resultado ainda não foi confirmado. Reenvie a mesma
                  importação para evitar repetição.
                </p>
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={commit}
                >
                  Reenviar importação de membros
                </button>
              </div>
            )}
            {!pending && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setRows([]);
                  setPreview(null);
                }}
              >
                Fechar importação
              </button>
            )}
          </section>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Nome</th>
              <th>Situação</th>
              {canManage && <th>Ações</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((m) => (
              <tr key={m.id}>
                <td>{m.id}</td>
                <td>{m.name}</td>
                <td>{m.active ? "Ativo" : "Inativo"}</td>
                {canManage && (
                  <td>
                    <div className="row-actions">
                      <button
                        className="text-button"
                        disabled={busy || !!pending}
                        onClick={() => {
                          invalidate();
                          setForm({
                            id: m.id,
                            name: m.name,
                            version: m.version,
                          });
                        }}
                        aria-label={"Editar membro " + m.id}
                      >
                        Editar
                      </button>
                      <button
                        className="text-button"
                        disabled={busy || !!pending}
                        onClick={() => toggle(m)}
                        aria-label={
                          (m.active ? "Inativar" : "Reativar") +
                          " membro " +
                          m.id
                        }
                      >
                        {m.active ? "Inativar" : "Reativar"}
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <p className="members-toolbar">Nenhum membro encontrado.</p>
        )}
      </div>
    </section>
  );
}
