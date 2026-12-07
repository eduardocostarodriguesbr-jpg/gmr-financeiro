import { createElement } from "react";
import { ReportChartSvg } from "./ReportCharts";
import {
  timeline,
  monthlyComparison,
  periodAverages,
} from "../shared/reportVisuals";
import {
  detailTable,
  groupReport,
  reportCsv,
  reportDate,
  reportMethods,
  reportMoney,
  reportPanels,
  reportTypes,
  summarize,
  type ReportData,
  type Dimension,
} from "../shared/reports";
export type ExportContext = {
  institution: string;
  panel: keyof typeof reportPanels;
  filterLabel: string;
  observations?: string;
  chartKind?: import("../shared/reportVisuals").ChartKind;
  chartMetric?: import("../shared/reportVisuals").ChartMetric;
};
export function describeFilters(d: ReportData) {
  const f = d.filters;
  const find = (list: { id: string; name: string }[], id: string) =>
    list.find((x) => x.id === id)?.name || id;
  return [
    reportDate(f.from) + " a " + reportDate(f.to),
    f.box_id && "Ministério: " + find(d.options.ministries, f.box_id),
    f.account_id && "Conta: " + find(d.options.accounts, f.account_id),
    f.category_id && "Categoria: " + find(d.options.categories, f.category_id),
    f.type && reportTypes[f.type],
    f.payment_method && reportMethods[f.payment_method],
    f.member &&
      "Membro: " +
        (f.member === "__none"
          ? "Não informado"
          : find(d.options.members, f.member)),
    f.worship_only && "Somente lotes de culto",
    f.group &&
      "Detalhamento: " +
        f.group +
        " / " +
        (groupReport(d.rows, f.group as Dimension)[0]?.label || f.key),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function downloadReport(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function createReportExport(
  format: "pdf" | "xlsx" | "csv",
  d: ReportData,
  ctx: ExportContext,
): Promise<Blob> {
  if (format === "csv")
    return new Blob([reportCsv(d.rows, d.member_access)], {
      type: "text/csv;charset=utf-8",
    });
  const totals = summarize(d.rows),
    groups = groupReport(d.rows, ctx.panel),
    timestamp = new Date(d.generated_at).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    });
  const summary = [
    ["Entradas", totals.income / 100],
    ["Saídas", totals.expense / 100],
    ["Resultado do período", totals.net / 100],
    ["Saldos de abertura", totals.opening / 100],
    ["Lançamentos", totals.count],
  ];
  const position = ctx.panel === "month" ? d.position : null;
  if (position)
    summary.push(
      ["Saldo inicial", position.initial / 100],
      ["Saldo final", position.final / 100],
    );
  const averages = periodAverages(d.rows, d.filters);
  summary.push(
    ["Entrada média mensal", averages.income / 100],
    ["Saída média mensal", averages.expense / 100],
  );
  const actualGroupHeaderIndex = summary.length + 8;
  const note =
    "Somente movimentações efetivadas. Resultado = entradas - saídas; aberturas são apresentadas separadamente. Resultado não é saldo acumulado. Saldos inicial/final, quando presentes, incluem o histórico e as aberturas das contas e ministérios selecionados. Cultos são agrupados por data e lote de lançamento.";
  if (format === "xlsx") {
    const { default: writeExcelFile } =
      await import("write-excel-file/browser");
    type Cell = import("write-excel-file/browser").CellObject;
    const currency = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    const summaryRows: (string | number)[][] = [
      [ctx.institution],
      ["Relatório: " + reportPanels[ctx.panel]],
      ["Filtros: " + ctx.filterLabel],
      ["Gerado em: " + timestamp + " (Brasília)"],
      [note],
      [],
      ["Indicador", "Valor"],
      ...summary,
      [],
      [
        "Grupo",
        "Entradas (R$)",
        "Saídas (R$)",
        "Aberturas (R$)",
        "Resultado (R$)",
        "Lançamentos",
      ],
      ...groups.map((g) => [
        g.label,
        g.income / 100,
        g.expense / 100,
        g.opening / 100,
        g.net / 100,
        g.count,
      ]),
    ];
    if (ctx.observations?.trim())
      summaryRows.push(
        [],
        ["Observações do responsável"],
        ...ctx.observations
          .trim()
          .split(/\n/)
          .flatMap((line) => (line.match(/.{1,110}/g) || [""]).map((t) => [t])),
      );
    const style = (rows: (string | number)[][], isSummary: boolean) =>
      rows.map((row, i) =>
        row.map((value, j): Cell => ({
          value,
          type: typeof value === "number" ? Number : String,
          fontFamily: "Calibri",
          fontSize: i === 0 && isSummary ? 14 : 11,
          ...((isSummary ? [0, 6, actualGroupHeaderIndex] : [0]).includes(i)
            ? {
                fontWeight: "bold",
                textColor: "#FFFFFF",
                backgroundColor: "#1457C9",
              }
            : {}),
          ...(isSummary && i < 5
            ? {
                columnSpan: 6,
                wrap: true,
                height: i === 2 || i === 4 ? 46 : 24,
              }
            : {}),
          ...((isSummary &&
            ((i >= 7 &&
              i < 7 + summary.length &&
              row[0] !== "Lançamentos" &&
              j === 1) ||
              (i > actualGroupHeaderIndex && j >= 1 && j <= 4))) ||
          (!isSummary && i > 0 && j === 8)
            ? { format: currency }
            : {}),
        })),
      );
    return writeExcelFile([
      {
        sheet: "Resumo",
        data: style(summaryRows, true),
        columns: [
          { width: 50 },
          ...Array.from({ length: 5 }, () => ({ width: 22 })),
        ],
        orientation: "landscape",
      },
      {
        sheet: "Lançamentos",
        data: style(detailTable(d.rows, d.member_access), false),
        columns: Array.from({ length: d.member_access ? 13 : 11 }, (_, i) => ({
          width: i === 3 ? 50 : i === 9 ? 40 : 24,
        })),
        stickyRowsCount: 1,
        orientation: "landscape",
      },
      {
        sheet: "Comparativo mensal",
        data: monthlyComparison(d.rows).map((row, i) =>
          row.map((value, j): Cell => ({
            value,
            type: typeof value === "number" ? Number : String,
            fontFamily: "Calibri",
            fontSize: 11,
            ...(i === 0
              ? {
                  fontWeight: "bold",
                  textColor: "#FFFFFF",
                  backgroundColor: "#1457C9",
                }
              : {}),
            ...(i > 0 && j >= 4 ? { format: currency } : {}),
          })),
        ),
        columns: monthlyComparison(d.rows)[0].map((_, i) => ({
          width: i < 4 ? 28 : 20,
        })),
        stickyRowsCount: 1,
        orientation: "landscape",
      },
    ]).toBlob();
  }
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFillColor(240, 244, 249);
  doc.rect(0, 0, 297, 210, "F");
  doc.setFillColor(15, 139, 141);
  doc.rect(18, 25, 18, 2, "F");
  doc.setFillColor(229, 162, 42);
  doc.rect(36, 25, 9, 2, "F");
  doc.setTextColor(22, 52, 86);
  doc.setFontSize(30);
  doc.text("Prestação de contas", 18, 55);
  doc.setFontSize(22);
  doc.text(doc.splitTextToSize(ctx.institution, 260), 18, 75);
  doc.setFontSize(14);
  doc.text(
    reportDate(d.filters.from) + " a " + reportDate(d.filters.to),
    18,
    120,
  );
  doc.setFontSize(10);
  doc.text("Gerado em " + timestamp + " (Brasília)", 18, 185);
  doc.addPage();
  doc.setTextColor(20, 50, 90);
  doc.setFontSize(16);
  doc.text(doc.splitTextToSize(ctx.institution, 265), 14, 17);
  doc.setFontSize(12);
  doc.text("Relatórios · " + reportPanels[ctx.panel], 14, 29);
  doc.setFontSize(9);
  const lines = doc.splitTextToSize(ctx.filterLabel, 265);
  doc.text(lines, 14, 37);
  let y = 40 + lines.length * 4;
  doc.text("Gerado em " + timestamp + " (Brasília)", 14, y);
  y += 7;
  autoTable(doc, {
    startY: y,
    head: [
      [
        "Entradas",
        "Saídas",
        "Resultado do período",
        "Saldos de abertura",
        "Lançamentos",
      ],
    ],
    body: [
      [
        reportMoney(totals.income),
        reportMoney(totals.expense),
        reportMoney(totals.net),
        reportMoney(totals.opening),
        totals.count,
      ],
    ],
    styles: { fontSize: 10 },
    headStyles: { fillColor: [20, 87, 201] },
  });
  y =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY + 8;
  if (position) {
    autoTable(doc, {
      startY: y,
      head: [
        ["Saldo inicial (antes do período)", "Saldo final (até a data final)"],
      ],
      body: [[reportMoney(position.initial), reportMoney(position.final)]],
      styles: { fontSize: 10 },
      headStyles: { fillColor: [20, 87, 201] },
    });
    y =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 8;
  }

  autoTable(doc, {
    startY: y,
    head: [["Entrada média mensal", "Saída média mensal", "Meses no período"]],
    body: [
      [
        reportMoney(averages.income),
        reportMoney(averages.expense),
        averages.months,
      ],
    ],
    styles: { fontSize: 10 },
    headStyles: { fillColor: [20, 87, 201] },
  });
  y =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY + 5;
  autoTable(doc, {
    startY: y,
    body: [[note + " Médias incluem meses sem movimento e períodos parciais."]],
    theme: "plain",
    styles: { fontSize: 8 },
    margin: { bottom: 16 },
  });
  if (ctx.observations?.trim())
    autoTable(doc, {
      startY:
        (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
          .finalY + 5,
      head: [["Observações do responsável"]],
      body: [[ctx.observations.trim()]],
      styles: { fontSize: 10 },
      headStyles: { fillColor: [15, 139, 141] },
      margin: { bottom: 16 },
    });
  const { renderToStaticMarkup } = await import("react-dom/server");
  const drawChart = async (
    kind: import("../shared/reportVisuals").ChartKind,
    chartGroups: import("../shared/reports").ReportGroup[],
    title: string,
  ) => {
    const svg = renderToStaticMarkup(
      createElement(ReportChartSvg, {
        kind,
        groups: chartGroups,
        metric: ctx.chartMetric || "income",
        title,
      }),
    );
    const url = URL.createObjectURL(
      new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
    );
    let png: string;
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error("Não foi possível preparar o gráfico do PDF."));
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 2000;
      canvas.height = 820;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar o PDF.");
      context.fillStyle = "white";
      context.fillRect(0, 0, 2000, 820);
      context.drawImage(image, 0, 0, 2000, 820);
      png = canvas.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(url);
    }
    doc.addPage();
    doc.setTextColor(22, 52, 86);
    doc.setFontSize(16);
    doc.text(title, 14, 20);
    doc.setFontSize(9);
    doc.text(doc.splitTextToSize(ctx.filterLabel, 265), 14, 29);
    doc.addImage(png, "PNG", 14, 50, 268, 110);
    doc.setFontSize(9);
    doc.text(
      "As tabelas incluem todos os grupos. A rosca reúne os grupos menores em Outros.",
      14,
      177,
    );
    y = 185;
  };
  await drawChart(
    "line",
    timeline(d.rows, d.filters).groups,
    "Evolução de entradas, saídas e resultado",
  );
  await drawChart(
    ctx.chartKind === "bar" ? "bar" : "donut",
    ctx.panel === "month" ? groupReport(d.rows, "category") : groups,
    "Distribuição e comparação · " +
      (ctx.panel === "month" ? "Categorias" : reportPanels[ctx.panel]),
  );
  doc.addPage();
  y = 14;
  autoTable(doc, {
    startY: y + 4,
    head: [
      ["Grupo", "Entradas", "Saídas", "Aberturas", "Resultado", "Lançamentos"],
    ],
    body: groups.map((g) => [
      g.label,
      reportMoney(g.income),
      reportMoney(g.expense),
      reportMoney(g.opening),
      reportMoney(g.net),
      g.count,
    ]),
    styles: { fontSize: 9, overflow: "linebreak" },
    headStyles: { fillColor: [20, 87, 201] },
    margin: { bottom: 16 },
  });
  for (const ministry of groupReport(d.rows, "ministry")) {
    const subset = d.rows.filter(
        (r) => (r.box_id || "__none") === ministry.key,
      ),
      matrix = monthlyComparison(subset),
      months = matrix[0].slice(4, -1);
    for (let offset = 0; offset < Math.max(1, months.length); offset += 6) {
      doc.addPage();
      doc.setTextColor(22, 52, 86);
      doc.setFontSize(16);
      doc.text(doc.splitTextToSize(ministry.label, 265), 14, 20);
      doc.setFontSize(10);
      doc.text(
        "Entradas: " +
          reportMoney(ministry.income) +
          " | Saídas: " +
          reportMoney(ministry.expense) +
          " | Resultado: " +
          reportMoney(ministry.net),
        14,
        37,
      );
      doc.setFontSize(8);
      doc.text(
        "Valores em R$. Saídas negativas; aberturas separadas por tipo. Total considera todos os meses do recorte.",
        14,
        45,
      );
      autoTable(doc, {
        startY: 52,
        head: [
          [
            "Tipo",
            "Categoria",
            "Subcategoria",
            ...months.slice(offset, offset + 6),
            "Total",
          ],
        ],
        body: matrix.slice(1).map((r) => [
          ...r.slice(1, 4),
          ...r
            .slice(4 + offset, 4 + offset + 6)
            .slice(0, months.slice(offset, offset + 6).length)
            .map((v) => reportMoney(Number(v) * 100)),
          reportMoney(Number(r.at(-1)) * 100),
        ]),
        styles: { fontSize: 8, overflow: "linebreak" },
        headStyles: { fillColor: [20, 87, 201] },
        margin: { bottom: 16 },
      });
    }
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`GMR Financeiro · ${i}/${doc.getNumberOfPages()}`, 14, 202);
  }
  return doc.output("blob");
}
