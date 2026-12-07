import React from "react";
import {
  reportMoney,
  type ReportGroup,
  type Dimension,
} from "../shared/reports";
import {
  palette,
  distribution,
  type ChartKind,
  type ChartMetric,
} from "../shared/reportVisuals";
export type ChartProps = {
  kind: ChartKind;
  groups: ReportGroup[];
  metric: ChartMetric;
  title: string;
  onSelect?: (key: string) => void;
  disabled?: boolean;
};
const short = (s: string, n = 24) =>
  s.length > n ? s.slice(0, n - 1) + "…" : s;
const compact = (n: number) =>
  new Intl.NumberFormat("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n / 100);
export function ReportChartSvg({
  kind,
  groups,
  metric,
  title,
  onSelect,
  disabled,
}: ChartProps) {
  const trigger = (key: string) => {
    if (!disabled) onSelect?.(key);
  };
  const interactive = (key: string, label: string, can = true) => ({
    role: onSelect && can ? "button" : undefined,
    tabIndex: onSelect && can && !disabled ? 0 : undefined,
    "aria-label": `Detalhar ${label}`,
    onClick: () => can && trigger(key),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (can && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        trigger(key);
      }
    },
  });
  const W = 1000,
    H = 410;
  let content: React.ReactNode;
  if (kind === "line") {
    const left = 85,
      top = 35,
      width = 860,
      height = 285,
      min = Math.min(0, ...groups.map((g) => g.net)),
      max = Math.max(1, ...groups.flatMap((g) => [g.income, g.expense, g.net])),
      range = max - min;
    const x = (i: number) =>
        left +
        (groups.length <= 1 ? width / 2 : (i * width) / (groups.length - 1)),
      y = (n: number) => top + height - ((n - min) * height) / range;
    content = (
      <>
        {Array.from({ length: 5 }, (_, i) => {
          const v = min + (range * i) / 4;
          return (
            <g key={i}>
              <line
                x1={left}
                x2={left + width}
                y1={y(v)}
                y2={y(v)}
                stroke="#dce4f0"
              />
              <text
                x={left - 14}
                y={y(v) + 5}
                textAnchor="end"
                fontSize="14"
                fill="#66788f"
              >
                R$ {compact(v)}
              </text>
            </g>
          );
        })}
        {(
          [
            ["income", "#1257c9", "Entradas"],
            ["expense", "#db7946", "Saídas"],
            ["net", "#0f8b8d", "Resultado"],
          ] as const
        ).map(([key, color, label], s) => (
          <g key={key}>
            <polyline
              points={groups.map((g, i) => `${x(i)},${y(g[key])}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {groups.map((g, i) => (
              <circle
                key={g.key}
                cx={x(i)}
                cy={y(g[key])}
                r={groups.length > 80 ? 2 : 4.5}
                fill={color}
                stroke="white"
                strokeWidth="1.5"
                {...interactive(g.key, g.label)}
              >
                <title>
                  {g.label} · {label}: {reportMoney(g[key])}
                </title>
              </circle>
            ))}
            <circle cx={180 + s * 240} cy={385} r={5} fill={color} />
            <text x={194 + s * 240} y={390} fontSize="16" fill="#30465f">
              {label}
            </text>
          </g>
        ))}
        {groups.map(
          (g, i) =>
            (i === 0 ||
              i === groups.length - 1 ||
              i % Math.max(1, Math.ceil(groups.length / 8)) === 0) && (
              <text
                key={g.key}
                x={x(i)}
                y={350}
                textAnchor="middle"
                fontSize="13"
                fill="#66788f"
              >
                {g.label}
              </text>
            ),
        )}
      </>
    );
  } else if (kind === "donut") {
    const slices = distribution(groups, metric),
      total = slices.reduce((n, g) => n + g.value, 0);
    let before = 0;
    const r = 115,
      cx = 205,
      cy = 195,
      C = 2 * Math.PI * r;
    content =
      total === 0 ? (
        <text x="500" y="200" textAnchor="middle" fontSize="20" fill="#66788f">
          Sem {metric === "income" ? "entradas" : "saídas"} neste recorte
        </text>
      ) : (
        <>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#edf1f8"
            strokeWidth="48"
          />
          {slices.map((g, i) => {
            const start = before;
            before += g.value / total;
            return (
              <g key={g.key} {...interactive(g.key, g.label, !g.other)}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={palette[i]}
                  strokeWidth="48"
                  strokeDasharray={`${(C * g.value) / total} ${C}`}
                  strokeDashoffset={-C * start}
                  transform={`rotate(-90 ${cx} ${cy})`}
                >
                  <title>
                    {g.label}: {reportMoney(g.value)} (
                    {((100 * g.value) / total).toFixed(1)}%)
                  </title>
                </circle>
                <rect
                  x="405"
                  y={35 + i * 44}
                  width="12"
                  height="12"
                  rx="3"
                  fill={palette[i]}
                />
                <text x="430" y={46 + i * 44} fontSize="15" fill="#30465f">
                  {short(g.label, 30)}
                </text>
                <text
                  x="950"
                  y={46 + i * 44}
                  textAnchor="end"
                  fontSize="15"
                  fill="#30465f"
                >
                  {reportMoney(g.value)} ·{" "}
                  {((100 * g.value) / total).toFixed(1).replace(".", ",")}%
                </text>
              </g>
            );
          })}
          <text
            x={cx}
            y={cy - 10}
            textAnchor="middle"
            fontSize="16"
            fill="#66788f"
          >
            {metric === "income" ? "Entradas" : "Saídas"}
          </text>
          <text
            x={cx}
            y={cy + 23}
            textAnchor="middle"
            fontSize="25"
            fontWeight="700"
            fill="#163456"
          >
            {reportMoney(total)}
          </text>
        </>
      );
  } else {
    const top = groups.slice(0, 10),
      min = Math.min(0, ...top.map((g) => g.net)),
      max = Math.max(1, ...top.flatMap((g) => [g.income, g.expense, g.net])),
      span = max - min,
      x = (v: number) => 250 + (660 * (v - min)) / span,
      zero = x(0),
      step = 31;
    content = (
      <>
        <line x1={zero} x2={zero} y1="20" y2="340" stroke="#9cabbf" />
        {top.map((g, i) => (
          <g key={g.key} {...interactive(g.key, g.label)}>
            <text
              x="230"
              y={34 + i * step}
              textAnchor="end"
              fontSize="14"
              fill="#30465f"
            >
              {short(g.label, 27)}
            </text>
            <rect
              x={x(Math.min(0, g.net))}
              y={22 + i * step}
              width={Math.max(1, Math.abs(x(g.net) - zero))}
              height="17"
              rx="3"
              fill={g.net < 0 ? "#db7946" : "#1257c9"}
            />
            <text
              x="980"
              y={35 + i * step}
              textAnchor="end"
              fontSize="13"
              fill="#30465f"
            >
              {reportMoney(g.net)}
            </text>
          </g>
        ))}
        <text x="500" y="382" textAnchor="middle" fontSize="15" fill="#66788f">
          Resultado por grupo · entradas menos saídas · até 10 grupos
        </text>
      </>
    );
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${W} ${H}`}
      className="financial-chart"
      role="group"
      aria-label={title}
      style={{ fontFamily: "Arial, sans-serif", background: "white" }}
    >
      <title>{title}</title>
      {content}
    </svg>
  );
}
