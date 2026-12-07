import React, { useEffect, useRef, useState } from "react";
import { ReportChartSvg } from "./ReportCharts";
import {
  timeline,
  monthlyComparison,
  periodAverages,
  type ChartKind,
  type ChartMetric,
} from "../shared/reportVisuals";
import { Download, RefreshCw, X } from "lucide-react";
import {
  groupReport,
  reportDate,
  reportMethods,
  reportMoney,
  reportPanels,
  reportTypes,
  summarize,
  validateReportData,
  type ReportData,
  type ReportFilters,
  type Dimension,
} from "../shared/reports";
import {
  describeFilters,
  createReportExport,
  downloadReport,
} from "./reportExport";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const initial = (): ReportFilters => ({
  from: today().slice(0, 7) + "-01",
  to: today(),
  account_id: "",
  box_id: "",
  category_id: "",
  type: "",
  payment_method: "",
  member: "",
  worship_only: "",
  group: "",
  key: "",
});
export function Reports({
  institution,
  canMembers,
}: {
  institution: string;
  canMembers: boolean;
}) {
  const [filters, setFilters] = useState(initial),
    [panel, setPanel] = useState<keyof typeof reportPanels>("month"),
    [data, setData] = useState<ReportData | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(0);
  const [chartKind, setChartKind] = useState<ChartKind>("line"),
    [chartMetric, setChartMetric] = useState<ChartMetric>("income"),
    [observations, setObservations] = useState("");
  const request = useRef(0),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v),
  ).toString();
  useEffect(() => {
    const id = ++request.current,
      controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    setPage(0);
    if (!filters.from || !filters.to || filters.from > filters.to) {
      setError(
        "Informe um período válido: a data inicial deve ser anterior ou igual à final.",
      );
      setLoading(false);
      return;
    }
    fetch("/api/reports?" + query, {
      signal: controller.signal,
      credentials: "same-origin",
    })
      .then(async (r) => {
        const body: any = await r.json();
        if (!r.ok)
          throw new Error(
            body.error || "Não foi possível carregar os relatórios.",
          );
        return validateReportData(body);
      })
      .then((d) => {
        if (id === request.current) setData(d);
      })
      .catch((e) => {
        if (id === request.current && e.name !== "AbortError")
          setError(e.message);
      })
      .finally(() => {
        if (id === request.current) setLoading(false);
      });
    return () => controller.abort();
  }, [query, revision]);
  function change(key: keyof ReportFilters, value: string) {
    setFilters((f) => ({ ...f, [key]: value, group: "", key: "" }));
  }
  function switchPanel(p: keyof typeof reportPanels) {
    setPanel(p);
    setChartKind(p === "month" ? "line" : "donut");
    setFilters((f) => ({
      ...f,
      group: "",
      key: "",
      member: "",
      type: p === "member" || p === "worship" ? "income" : "",
      worship_only: p === "worship" ? "1" : "",
    }));
  }
  async function exportFile(format: "pdf" | "xlsx" | "csv") {
    if (!data || loading || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reports/export?" + query, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-GMR-Request": "1" },
        body: JSON.stringify({ format, snapshot: data.snapshot }),
      });
      const body: any = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Não foi possível exportar.");
      const snapshot = validateReportData(body);
      const blob = await createReportExport(format, snapshot, {
        institution,
        panel,
        filterLabel: describeFilters(snapshot),
        observations,
        chartKind,
        chartMetric,
      });
      if (mounted.current)
        downloadReport(
          blob,
          `gmr-${panel}-${filters.from}-${filters.to}.${format}`,
        );
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const ready = data && !loading,
    totals = ready ? summarize(data.rows) : null,
    groups = ready ? groupReport(data.rows, panel) : [],
    methods = ready ? groupReport(data.rows, "method") : [];
  const evolution = ready ? timeline(data.rows, data.filters) : null;
  const averages = ready ? periodAverages(data.rows, data.filters) : null;
  const comparison = ready ? monthlyComparison(data.rows) : [];
  const select = (
    label: string,
    key: keyof ReportFilters,
    options: { id: string; name: string }[],
    empty: string,
  ) => (
    <label className="field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={filters[key]}
        onChange={(e) => change(key, e.target.value)}
      >
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="reports-area" aria-label="Painéis de relatórios">
      <div
        className="report-tabs"
        role="group"
        aria-label="Painel de relatório"
      >
        {Object.entries(reportPanels)
          .filter(([key]) => key !== "member" || canMembers)
          .map(([key, label]) => (
            <button
              className={panel === key ? "button primary" : "button secondary"}
              key={key}
              disabled={busy}
              aria-pressed={panel === key}
              onClick={() => switchPanel(key as keyof typeof reportPanels)}
            >
              {label}
            </button>
          ))}
      </div>
      <fieldset className="panel report-filters" disabled={busy}>
        <legend>Filtros do relatório</legend>
        <label className="field">
          <span>De</span>
          <input
            aria-label="Data inicial"
            type="date"
            value={filters.from}
            onChange={(e) => change("from", e.target.value)}
          />
        </label>
        <label className="field">
          <span>Até</span>
          <input
            aria-label="Data final"
            type="date"
            value={filters.to}
            onChange={(e) => change("to", e.target.value)}
          />
        </label>
        {select(
          "Ministério",
          "box_id",
          data?.options.ministries || [],
          "Todos os ministérios",
        )}
        {select(
          "Conta",
          "account_id",
          data?.options.accounts || [],
          "Todas as contas",
        )}
        {select(
          "Categoria",
          "category_id",
          data?.options.categories || [],
          "Todas as categorias",
        )}
        {panel !== "member" &&
          panel !== "worship" &&
          select(
            "Tipo",
            "type",
            Object.entries(reportTypes).map(([id, name]) => ({ id, name })),
            "Todos os tipos",
          )}
        {select(
          "Forma de recebimento",
          "payment_method",
          Object.entries(reportMethods).map(([id, name]) => ({ id, name })),
          "Todas as formas",
        )}
        {panel === "member" &&
          canMembers &&
          select(
            "Membro",
            "member",
            [
              { id: "__none", name: "Não informado" },
              ...(data?.options.members || []),
            ],
            "Todos os membros",
          )}
        <button
          className="button secondary"
          type="button"
          onClick={() => setRevision((r) => r + 1)}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Atualizar
        </button>
        <button
          className="button secondary"
          type="button"
          onClick={() => {
            setFilters({
              ...initial(),
              type: panel === "member" || panel === "worship" ? "income" : "",
              worship_only: panel === "worship" ? "1" : "",
            });
          }}
        >
          Limpar filtros
        </button>
      </fieldset>
      <label className="field report-observations">
        <span>Observações para a prestação de contas (opcional)</span>
        <textarea
          aria-label="Observações da prestação de contas"
          maxLength={2000}
          value={observations}
          disabled={busy}
          onChange={(e) => setObservations(e.target.value)}
          placeholder="Explique despesas extraordinárias, campanhas ou repasses. As observações serão incluídas no PDF e Excel e não alteram os lançamentos."
        />
        <small>Texto desta sessão; não é salvo no cadastro financeiro.</small>
      </label>
      <div className="report-toolbar">
        <p>
          Somente lançamentos efetivados. Até 10.000 por período, sem cortes nos
          totais.
        </p>
        <div className="heading-actions">
          {(["pdf", "xlsx", "csv"] as const).map((format) => (
            <button
              key={format}
              className="button secondary"
              disabled={!ready || busy}
              onClick={() => exportFile(format)}
            >
              <Download size={16} />
              {format === "xlsx" ? "Excel" : format.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {busy && <p role="status">Preparando exportação…</p>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading ? (
        <div className="loading" role="status">
          Carregando relatórios…
        </div>
      ) : ready && totals ? (
        <>
          <p className="report-context">
            {describeFilters(data)} · {data.rows.length} lançamentos
          </p>
          {filters.group && (
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setFilters((f) => ({ ...f, group: "", key: "" }))}
            >
              <X size={16} />
              Remover detalhamento
            </button>
          )}
          <div className="metric-grid report-metrics">
            {[
              ["Entradas", totals.income],
              ["Saídas", totals.expense],
              ["Resultado do período", totals.net],
              ["Saldos de abertura", totals.opening],
            ].map(([label, value]) => (
              <article className="panel report-metric" key={label}>
                <span>{label}</span>
                <strong>{reportMoney(Number(value))}</strong>
              </article>
            ))}
          </div>
          <p className="report-note">
            Resultado = entradas − saídas. Aberturas são apresentadas
            separadamente. Estes valores não representam o saldo acumulado da
            conta.
          </p>
          {panel === "month" && data.position && (
            <>
              <div className="metric-grid report-metrics">
                {[
                  ["Saldo inicial", data.position.initial],
                  ["Saldo final", data.position.final],
                ].map(([label, value]) => (
                  <article className="panel report-metric" key={label}>
                    <span>{label}</span>
                    <strong>{reportMoney(Number(value))}</strong>
                  </article>
                ))}
              </div>
              <p className="report-note">
                Saldo inicial: antes do período. Saldo final: até a data final,
                incluindo aberturas. Correspondem às contas e ministérios
                selecionados. Os saldos aparecem sem filtros de categoria, tipo,
                recebimento, membro ou detalhamento.
              </p>
            </>
          )}
          {panel === "worship" && (
            <p className="report-note">
              Cada grupo representa uma data e um lote confirmado em Lançamentos
              do Culto. Lançamentos avulsos não integram este painel.
            </p>
          )}
          {panel === "member" && (
            <p className="report-note">
              Somente entradas. Identificação registrada no lançamento;
              contribuições sem identificação aparecem em “Não informado”.
            </p>
          )}
          {!data.rows.length ? (
            <div className="panel report-empty">
              Nenhum lançamento encontrado para os filtros selecionados.
            </div>
          ) : (
            <>
              <section className="panel report-chart">
                <div className="report-chart-heading">
                  <div>
                    <h2>
                      {chartKind === "line"
                        ? "Evolução do período"
                        : chartKind === "donut"
                          ? "Distribuição financeira"
                          : "Comparação entre grupos"}
                    </h2>
                    <p>
                      {chartKind === "line"
                        ? evolution?.dimension === "day"
                          ? "Evolução diária"
                          : "Evolução mensal"
                        : "Valores e participação no recorte selecionado"}
                      . Clique ou use o teclado para detalhar.
                    </p>
                  </div>
                  <div className="report-chart-controls">
                    <label>
                      Visualização
                      <select
                        aria-label="Tipo de gráfico"
                        value={chartKind}
                        disabled={busy}
                        onChange={(e) =>
                          setChartKind(e.target.value as ChartKind)
                        }
                      >
                        <option value="line">Linhas</option>
                        <option value="donut">Rosca</option>
                        <option value="bar">Barras</option>
                      </select>
                    </label>
                    {chartKind === "donut" && (
                      <label>
                        Distribuição
                        <select
                          aria-label="Valores do gráfico"
                          value={chartMetric}
                          disabled={busy}
                          onChange={(e) =>
                            setChartMetric(e.target.value as ChartMetric)
                          }
                        >
                          <option value="income">Entradas</option>
                          <option value="expense">Saídas</option>
                        </select>
                      </label>
                    )}
                  </div>
                </div>
                <div className="financial-chart-scroll">
                  <ReportChartSvg
                    kind={chartKind}
                    groups={
                      chartKind === "line"
                        ? evolution!.groups
                        : chartKind === "donut" && panel === "month"
                          ? groupReport(data.rows, "category")
                          : groups
                    }
                    metric={chartMetric}
                    title="Gráfico financeiro interativo"
                    disabled={busy}
                    onSelect={(key) =>
                      setFilters((f) => ({
                        ...f,
                        group:
                          chartKind === "line"
                            ? evolution!.dimension
                            : chartKind === "donut" && panel === "month"
                              ? "category"
                              : panel,
                        key,
                      }))
                    }
                  />
                </div>
                {chartKind === "donut" && (
                  <p>
                    Somente valores positivos da opção selecionada. Os grupos
                    menores são reunidos em Outros; todos permanecem nas
                    tabelas.
                  </p>
                )}
              </section>
              {averages && (
                <div className="report-averages">
                  <span>
                    Entrada média mensal:{" "}
                    <strong>{reportMoney(averages.income)}</strong>
                  </span>
                  <span>
                    Saída média mensal:{" "}
                    <strong>{reportMoney(averages.expense)}</strong>
                  </span>
                  <span>
                    {averages.months} mês(es), incluindo meses sem movimento e
                    períodos parciais.
                  </span>
                </div>
              )}
              <section className="panel">
                <div className="report-section-title">
                  <h2>Comparativo mensal</h2>
                  <span>
                    Saídas negativas; aberturas separadas por tipo. Valores em
                    R$.
                  </span>
                </div>
                <div className="table-wrap report-comparison">
                  <table>
                    <thead>
                      <tr>
                        {comparison[0]?.map((c, i) => (
                          <th key={i}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.slice(1).map((r, i) => (
                        <tr key={i}>
                          {r.map((v, j) => (
                            <td key={j}>
                              {j < 4 ? v : reportMoney(Number(v) * 100)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <div className="report-section-title">
                  <h2>Resumo por grupo</h2>
                </div>
                <div className="table-wrap report-group-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Grupo</th>
                        <th>Entradas</th>
                        <th>Saídas</th>
                        <th>Aberturas</th>
                        <th>Resultado</th>
                        <th>Lançamentos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((g) => (
                        <tr key={g.key}>
                          <td>
                            <button
                              className="text-button"
                              disabled={busy}
                              onClick={() =>
                                setFilters((f) => ({
                                  ...f,
                                  group: panel,
                                  key: g.key,
                                }))
                              }
                            >
                              {g.label}
                            </button>
                          </td>
                          <td>{reportMoney(g.income)}</td>
                          <td>{reportMoney(g.expense)}</td>
                          <td>{reportMoney(g.opening)}</td>
                          <td>{reportMoney(g.net)}</td>
                          <td>{g.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {(panel === "worship" || panel === "member") && (
                <section className="panel report-chart">
                  <h2>Por forma de recebimento</h2>
                  <div className="report-methods">
                    {methods.map((g) => (
                      <button
                        className="button secondary"
                        disabled={busy}
                        key={g.key}
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            group: "method",
                            key: g.key,
                          }))
                        }
                      >
                        {g.label}: {reportMoney(g.income)}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className="panel">
                <div className="report-section-title">
                  <h2>Lançamentos do resultado</h2>
                  <span>
                    {data.rows.length} registros · página {page + 1} de{" "}
                    {Math.ceil(data.rows.length / 50)}
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Nº / Data</th>
                        <th>Descrição</th>
                        <th>Conta / Ministério</th>
                        <th>Categoria / Tipo</th>
                        {data.member_access && <th>Membro</th>}
                        <th>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.slice(page * 50, page * 50 + 50).map((r) => (
                        <tr key={r.id}>
                          <td>
                            {r.number} · {reportDate(r.movement_date)}
                          </td>
                          <td>{r.description}</td>
                          <td>
                            {r.account_name}
                            <br />
                            {r.box_name || "Não apropriado"}
                          </td>
                          <td>
                            {r.category_name || "Sem categoria"}
                            <br />
                            {reportTypes[r.type]}
                          </td>
                          {data.member_access && (
                            <td>
                              {r.member_id || r.member_number
                                ? `${r.member_id || r.member_number} - ${r.member_name || "Nome não registrado"}`
                                : "Não informado"}
                            </td>
                          )}
                          <td>
                            {r.type === "expense" ? "−" : ""}
                            {reportMoney(r.amount_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="report-pagination">
                  <button
                    className="button secondary"
                    disabled={page === 0 || busy}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Anterior
                  </button>
                  <button
                    className="button secondary"
                    disabled={(page + 1) * 50 >= data.rows.length || busy}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Próxima
                  </button>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
