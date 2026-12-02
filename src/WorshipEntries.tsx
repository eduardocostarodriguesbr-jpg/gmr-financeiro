import { MemberCombo } from "./MemberCombo";
import React, { useEffect, useRef, useState } from "react";
import {
  blankContribution,
  importContributions,
  WORSHIP_CSV_HEADER,
  WORSHIP_FIELDS,
  MAX_WORSHIP_ROWS,
  type WorshipRow,
  type WorshipOptions,
  type WorshipValidation,
} from "../shared/worship";
type Preview = {
  valid: boolean;
  checks: WorshipValidation[];
  totals: { count: number; pix: number; cash: number; total: number };
  warnings: string[];
  preview_token: string | null;
};
type Submission = {
  bank_account_id: string;
  cash_account_id: string;
  rows: WorshipRow[];
  preview_token: string;
  idempotency_key: string;
  confirm_negative: boolean;
};
type Pending = { request: Submission };
class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public validation?: Preview,
  ) {
    super(message);
  }
}
async function api(path: string, body?: unknown) {
  const response = await fetch("/api" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers:
      body === undefined
        ? {}
        : { "Content-Type": "application/json", "X-GMR-Request": "1" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await response.json()) as any;
  if (!response.ok)
    throw new ApiError(
      data.error ?? "Não foi possível concluir.",
      response.status,
      data.code,
      data.validation,
    );
  return data;
}
const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value / 100,
  );
const today = () =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const emptyOptions: WorshipOptions = {
  accounts: [],
  ministries: [],
  categories: [],
  subcategories: [],
  members: [],
};
const storageKey = (id: string) => "gmr:worship:pending:" + id;
function restore(id: string): Pending | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(storageKey(id)) ?? "null");
    return p?.request &&
      typeof p.request.idempotency_key === "string" &&
      Array.isArray(p.request.rows) &&
      p.request.rows.length <= MAX_WORSHIP_ROWS
      ? p
      : null;
  } catch {
    return null;
  }
}
const fieldLabel: Record<string, string> = {
  date: "Data",
  ministry: "Ministério",
  category: "Categoria",
  subcategory: "Subcategoria",
  value: "Valor (R$)",
  method: "Forma",
  member: "Membro (ID — nome)",
  details: "Detalhes",
};
export function WorshipEntries({
  userId,
  onDirtyChange,
  onView,
}: {
  userId: string;
  onDirtyChange: (dirty: boolean) => void;
  onView?: () => void;
}) {
  const [pending, setPending] = useState<Pending | null>(() => restore(userId));
  const [rows, setRows] = useState<WorshipRow[]>(
    () => pending?.request.rows ?? [blankContribution(today())],
  );
  const [bank, setBank] = useState(pending?.request.bank_account_id ?? ""),
    [cash, setCash] = useState(pending?.request.cash_account_id ?? "");
  const [options, setOptions] = useState<WorshipOptions>(emptyOptions),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [receipt, setReceipt] = useState<any>(null);
  const file = useRef<HTMLInputElement>(null),
    mounted = useRef(true);
  const dirty =
    !receipt &&
    (!!pending ||
      rows.some((row) =>
        WORSHIP_FIELDS.some((f) => f !== "date" && row[f] !== ""),
      ));
  useEffect(() => {
    mounted.current = true;
    let valid = true;
    api("/worship/options")
      .then((o) => {
        if (valid) {
          setOptions(o);
          setReady(true);
        }
      })
      .catch((e) => {
        if (valid) setError(e.message);
      });
    return () => {
      valid = false;
      mounted.current = false;
      onDirtyChange(false);
    };
  }, [userId, onDirtyChange]);
  useEffect(() => {
    onDirtyChange(dirty);
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, onDirtyChange]);
  const invalidate = () => {
    setPreview(null);
    setConfirmed(false);
    setError("");
  };
  const edit = (index: number, field: keyof WorshipRow, value: string) => {
    invalidate();
    setRows((list) =>
      list.map((row, i) =>
        i === index
          ? {
              ...row,
              [field]: value,
              ...(field === "category" ? { subcategory: "" } : {}),
              ...(field === "ministry"
                ? { category: "", subcategory: "" }
                : {}),
            }
          : row,
      ),
    );
  };
  const selection = (value: string, list: WorshipOptions["accounts"]) =>
    list.find(
      (x) =>
        x.id === value ||
        x.name.trim().toLocaleLowerCase("pt-BR") ===
          value.trim().toLocaleLowerCase("pt-BR"),
    );
  const localOptions = (
    row: WorshipRow,
    field: "ministry" | "category" | "subcategory",
  ) => {
    if (field === "ministry") return options.ministries;
    const ministry = selection(row.ministry, options.ministries);
    if (field === "category")
      return options.categories.filter(
        (c) =>
          ["income", "both"].includes(c.movement_type ?? "") &&
          (c.all_boxes !== 0 || (ministry && c.box_ids?.includes(ministry.id))),
      );
    const category = selection(row.category, options.categories);
    return options.subcategories.filter((s) => s.category_id === category?.id);
  };
  const imported = (text: string, format: "csv" | "clipboard", at?: number) => {
    const incoming = importContributions(text, format);
    const next =
      at === undefined
        ? incoming
        : [
            ...rows.slice(0, at),
            ...incoming,
            ...rows.slice(at + incoming.length),
          ];
    if (next.length > MAX_WORSHIP_ROWS)
      throw new Error(`O limite é de ${MAX_WORSHIP_ROWS} linhas por lote.`);
    invalidate();
    setRows(next);
  };
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    setError("");
    try {
      if (selected.size > 1_048_576)
        throw new Error("O CSV deve ter no máximo 1 MB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await selected.arrayBuffer(),
      );
      if (dirty && !window.confirm("Substituir as linhas atuais pelo CSV?"))
        return;
      imported(text, "csv");
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Não foi possível ler o arquivo. Salve o CSV em UTF-8."
          : (e as Error).message,
      );
    }
  }
  function template() {
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + WORSHIP_CSV_HEADER + "\r\n"], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "modelo-lancamentos-culto.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function review() {
    setBusy(true);
    setError("");
    setPreview(null);
    setConfirmed(false);
    try {
      const result = await api("/worship/preview", {
        bank_account_id: bank,
        cash_account_id: cash,
        rows,
      });
      if (mounted.current) setPreview(result);
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function commit() {
    if (
      !pending &&
      (!preview?.valid ||
        !preview.preview_token ||
        (preview.warnings.length && !confirmed))
    )
      return;
    const submission: Pending = pending ?? {
      request: {
        bank_account_id: bank,
        cash_account_id: cash,
        rows,
        preview_token: preview!.preview_token!,
        idempotency_key: crypto.randomUUID(),
        confirm_negative: confirmed,
      },
    };
    try {
      sessionStorage.setItem(storageKey(userId), JSON.stringify(submission));
    } catch {
      setError(
        "Não foi possível guardar a confirmação nesta aba. Habilite o armazenamento da sessão antes de registrar. Nenhuma entrada foi enviada.",
      );
      return;
    }
    setPending(submission);
    setBusy(true);
    setError("");
    try {
      const result = await api("/worship/commit", submission.request);
      if (
        typeof result.batch_id !== "string" ||
        !Number.isInteger(result.count)
      )
        throw new Error(
          "Não foi possível confirmar o resultado do lote. Reenvie a mesma confirmação.",
        );
      try {
        sessionStorage.removeItem(storageKey(userId));
      } catch {}
      if (mounted.current) {
        setReceipt(result);
        setPending(null);
        onDirtyChange(false);
      }
    } catch (e) {
      if (mounted.current) {
        const exception = e as ApiError;
        if (
          exception.code === "REVIEW_REQUIRED" ||
          exception.code === "VALIDATION_FAILED"
        ) {
          try {
            sessionStorage.removeItem(storageKey(userId));
          } catch {}
          setPending(null);
          setPreview(null);
          setConfirmed(false);
          try {
            setOptions(await api("/worship/options"));
          } catch {}
        }
        setError(exception.message);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  if (receipt)
    return (
      <section className="panel worship-result" role="status">
        <h2>Lote confirmado</h2>
        <p>
          {receipt.count}{" "}
          {receipt.count === 1 ? "entrada registrada" : "entradas registradas"},
          total de {money(receipt.totals.total)}.
        </p>
        <p>
          PIX: {money(receipt.totals.pix)} · Dinheiro:{" "}
          {money(receipt.totals.cash)}
        </p>
        {receipt.replayed && (
          <p>
            A confirmação anterior foi recuperada. Nenhuma entrada foi
            duplicada.
          </p>
        )}
        <div className="heading-actions">
          <button
            className="button primary"
            onClick={() => {
              setReceipt(null);
              setRows([blankContribution(today())]);
              setPreview(null);
              setError("");
            }}
          >
            Novo lote
          </button>
          {onView && (
            <button className="button secondary" onClick={onView}>
              Ver movimentações
            </button>
          )}
        </div>
      </section>
    );
  return (
    <section className="panel worship-panel">
      <div className="worship-intro">
        <h2>Entradas do culto</h2>
        <p>
          Uma linha por destinação. Digite, cole as 8 colunas do Excel ou
          importe o modelo CSV. Até {MAX_WORSHIP_ROWS} linhas por lote. Saídas
          continuam em Movimentações.
        </p>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {pending && (
        <div className="worship-pending" role="alert">
          <strong>Confirmação pendente</strong>
          <p>
            Confira o resultado reenviando a mesma confirmação. As linhas estão
            preservadas nesta aba para evitar duplicidade, inclusive após
            atualizar a página.
          </p>
          <button className="button primary" disabled={busy} onClick={commit}>
            {busy ? "Confirmando…" : "Reenviar a mesma confirmação"}
          </button>
        </div>
      )}
      <fieldset
        disabled={busy || !!pending || !ready}
        className="worship-editor"
      >
        <div className="worship-accounts">
          <label className="field">
            <span>Conta bancária para PIX</span>
            <select
              value={bank}
              onChange={(e) => {
                setBank(e.target.value);
                invalidate();
              }}
            >
              <option value="">Selecione se houver PIX</option>
              {options.accounts
                .filter((a) => a.type === "bank")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span>Conta de espécie para dinheiro</span>
            <select
              value={cash}
              onChange={(e) => {
                setCash(e.target.value);
                invalidate();
              }}
            >
              <option value="">Selecione se houver dinheiro</option>
              {options.accounts
                .filter((a) => a.type === "cash")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="worship-tools">
          <button className="button secondary" onClick={template}>
            Baixar modelo CSV
          </button>
          <button
            className="button secondary"
            onClick={() => file.current?.click()}
          >
            Importar CSV
          </button>
          <input
            ref={file}
            className="sr-only"
            aria-label="Arquivo CSV do culto"
            type="file"
            accept=".csv,text/csv"
            onChange={upload}
          />
          <span>
            Colunas: data; conta (ministério); categoria; subcategoria; valor;
            forma; numero_membro (ID cadastrado, opcional); detalhes
          </span>
        </div>
        <div
          className="table-scroll worship-grid"
          onPaste={(event) => {
            const text = event.clipboardData.getData("text/plain");
            if (!text.includes("\t")) return;
            event.preventDefault();
            const tr = (event.target as HTMLElement).closest("tr[data-line]");
            try {
              imported(
                text,
                "clipboard",
                Number(tr?.getAttribute("data-line") ?? "0"),
              );
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <table>
            <thead>
              <tr>
                <th>Linha</th>
                {WORSHIP_FIELDS.map((f) => (
                  <th key={f}>{fieldLabel[f]}</th>
                ))}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} data-line={index}>
                  <td>{index + 1}</td>
                  {WORSHIP_FIELDS.map((field) => {
                    const label = `Linha ${index + 1}: ${fieldLabel[field]}`,
                      validation = preview?.checks[index]?.errors[field];
                    let input: React.ReactNode;
                    if (
                      ["ministry", "category", "subcategory"].includes(field)
                    ) {
                      const list = localOptions(
                          row,
                          field as "ministry" | "category" | "subcategory",
                        ),
                        selected = selection(row[field], list);
                      input = (
                        <select
                          aria-label={label}
                          aria-invalid={!!validation}
                          value={selected?.id ?? row[field]}
                          onChange={(e) => edit(index, field, e.target.value)}
                        >
                          <option value="">
                            {field === "subcategory"
                              ? "Sem subcategoria"
                              : "Selecione"}
                          </option>
                          {row[field] && !selected && (
                            <option value={row[field]}>
                              {row[field]} (verificar)
                            </option>
                          )}
                          {list.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      );
                    } else if (field === "member")
                      input = (
                        <MemberCombo
                          value={row.member}
                          members={options.members}
                          label={label}
                          invalid={!!validation}
                          onChange={(value) => edit(index, field, value)}
                        />
                      );
                    else if (field === "method")
                      input = (
                        <select
                          aria-label={label}
                          aria-invalid={!!validation}
                          value={row.method}
                          onChange={(e) => edit(index, field, e.target.value)}
                        >
                          <option value="">Selecione</option>
                          <option value="pix">PIX</option>
                          <option value="cash">Dinheiro</option>
                          {row.method &&
                            !["pix", "cash"].includes(row.method) && (
                              <option value={row.method}>{row.method}</option>
                            )}
                        </select>
                      );
                    else if (field === "details")
                      input = (
                        <textarea
                          rows={2}
                          maxLength={1000}
                          aria-label={label}
                          aria-invalid={!!validation}
                          value={row.details}
                          onChange={(e) => edit(index, field, e.target.value)}
                        />
                      );
                    else
                      input = (
                        <input
                          aria-label={label}
                          aria-invalid={!!validation}
                          value={row[field]}
                          onChange={(e) => edit(index, field, e.target.value)}
                          inputMode={field === "value" ? "decimal" : undefined}
                          placeholder={
                            field === "date"
                              ? "DD/MM/AAAA"
                              : field === "value"
                                ? "0,00"
                                : undefined
                          }
                        />
                      );
                    return (
                      <td key={field}>
                        {input}
                        {validation && (
                          <small className="worship-field-error">
                            {validation}
                          </small>
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <button
                      className="text-button"
                      aria-label={`Excluir linha ${index + 1}`}
                      onClick={() => {
                        invalidate();
                        setRows((list) => list.filter((_, i) => i !== index));
                      }}
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="worship-tools">
          <button
            className="button secondary"
            disabled={rows.length >= MAX_WORSHIP_ROWS}
            onClick={() => {
              invalidate();
              setRows((list) => [...list, blankContribution(today())]);
            }}
          >
            Adicionar linha
          </button>
          <button
            className="button primary"
            disabled={!rows.length}
            onClick={review}
          >
            Validar e revisar prévia
          </button>
        </div>
      </fieldset>
      {!ready && !error && <p className="loading">Carregando cadastros…</p>}
      {preview && !pending && (
        <section
          className="worship-preview"
          aria-label="Prévia dos lançamentos"
        >
          <h2>Prévia do lote</h2>
          <p>
            {preview.totals.count}{" "}
            {preview.totals.count === 1 ? "linha válida" : "linhas válidas"} ·
            PIX: {money(preview.totals.pix)} · Dinheiro:{" "}
            {money(preview.totals.cash)} · Total: {money(preview.totals.total)}
          </p>
          {!preview.valid ? (
            <div role="alert" className="worship-errors">
              <p>
                Há linhas com erro. Corrija ou exclua as linhas indicadas e gere
                uma nova prévia. Nada foi registrado.
              </p>
              <ul>
                {preview.checks.flatMap((check) =>
                  Object.entries(check.errors).map(([field, message]) => (
                    <li key={check.line + field}>
                      Linha {check.line} · {fieldLabel[field]}: {message}
                    </li>
                  )),
                )}
              </ul>
            </div>
          ) : (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Linha</th>
                      <th>Data</th>
                      <th>Recebimento</th>
                      <th>Ministério</th>
                      <th>Categoria</th>
                      <th>Detalhes finais</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.checks.map((c) => (
                      <tr key={c.line}>
                        <td>{c.line}</td>
                        <td>
                          {c
                            .entry!.movement_date.split("-")
                            .reverse()
                            .join("/")}
                        </td>
                        <td>
                          {c.entry!.payment_method === "pix"
                            ? "PIX"
                            : "Dinheiro"}{" "}
                          · {c.entry!.account_name}
                        </td>
                        <td>{c.entry!.box_name}</td>
                        <td>
                          {c.entry!.category_name}
                          {c.entry!.subcategory_name
                            ? " / " + c.entry!.subcategory_name
                            : ""}
                        </td>
                        <td>{c.entry!.description}</td>
                        <td>{money(c.entry!.amount_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.warnings.map((w) => (
                <p className="error" key={w}>
                  {w}
                </p>
              ))}
              {preview.warnings.length > 0 && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Conferi e confirmo o aviso de saldo negativo.
                </label>
              )}
              <p>
                Ao confirmar, todas as entradas serão registradas de uma vez.
                Nenhuma linha será gravada parcialmente.
              </p>
              <button
                className="button primary"
                disabled={busy || (preview.warnings.length > 0 && !confirmed)}
                onClick={commit}
              >
                Confirmar e registrar {preview.totals.count}{" "}
                {preview.totals.count === 1 ? "entrada" : "entradas"}
              </button>
            </>
          )}
        </section>
      )}
    </section>
  );
}
