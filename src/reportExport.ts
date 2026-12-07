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
  const groupHeaderIndex = summary.length + 8;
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
    const style = (rows: (string | number)[][], isSummary: boolean) =>
      rows.map((row, i) =>
        row.map((value, j): Cell => ({
          value,
          type: typeof value === "number" ? Number : String,
          fontFamily: "Calibri",
          fontSize: i === 0 && isSummary ? 14 : 11,
          ...((isSummary ? [0, 6, groupHeaderIndex] : [0]).includes(i)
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
              (i > groupHeaderIndex && j >= 1 && j <= 4))) ||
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
        columns: Array.from({ length: d.member_access ? 12 : 10 }, (_, i) => ({
          width: i === 3 ? 50 : i === 9 ? 40 : 24,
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
  doc.setFontSize(8);
  const notes = doc.splitTextToSize(note, 265);
  doc.text(notes, 14, y);
  y += notes.length * 4 + 8;
  // Vector bars stay sharp in the downloaded PDF; the table below includes every group.
  const top = groups.slice(0, 6),
    max = Math.max(1, ...top.flatMap((g) => [g.income, g.expense]));
  if (y + top.length * 10 > 180) {
    doc.addPage();
    y = 18;
  }
  doc.setFontSize(9);
  doc.text("Entradas (azul) e saídas (laranja) · até 6 grupos", 14, y);
  y += 6;
  for (const g of top) {
    doc.text(doc.splitTextToSize(g.label, 68)[0], 14, y + 3);
    doc.setFillColor(20, 87, 201);
    doc.rect(88, y, (150 * g.income) / max, 2.5, "F");
    doc.setFillColor(200, 100, 55);
    doc.rect(88, y + 3, (150 * g.expense) / max, 2.5, "F");
    y += 10;
  }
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
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`GMR Financeiro · ${i}/${doc.getNumberOfPages()}`, 14, 202);
  }
  return doc.output("blob");
}
