"use client";

import { useId, useState } from "react";
import { runningTotals, type MonthPoint } from "@/lib/crm/business-dashboard";

// Colors follow the dataviz reference palette (slot 1 blue, slot 2 orange),
// validated together; orange is under 3:1 on white, so every chart also has
// a legend, hover details and a table view.
const CURRENT = "#257de0";
const PREVIOUS = "#f47230";
const GRID = "#e2e8f0";
const AXIS_TEXT = "#64748b";

type Metric = "revenue" | "races";

function money(value: number, compact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: compact && Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: compact && Math.abs(value) >= 1000 ? 1 : 0,
  }).format(value);
}

function formatValue(metric: Metric, value: number, compact = false) {
  return metric === "revenue" ? money(value, compact) : `${value} ${value === 1 ? "race" : "races"}`;
}

function axisLabel(metric: Metric, value: number) {
  return metric === "revenue" ? money(value, true) : String(value);
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= value / 4) ?? 10;
  return Math.ceil(value / (step * magnitude)) * step * magnitude;
}

function change(current: number, previous: number) {
  if (!previous) return null;
  const pct = (current - previous) / previous;
  return `${pct >= 0 ? "+" : ""}${Math.round(pct * 100)}%`;
}

/** Bar with 4px rounded top, square at the baseline. */
function barPath(x: number, y: number, width: number, height: number, radius = 4) {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function Legend({ year, showBooked }: { year: number; showBooked: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-3 rounded-sm" style={{ background: CURRENT }} /> {year}
      </span>
      {showBooked ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 rounded-sm"
            style={{ background: `repeating-linear-gradient(45deg, ${CURRENT} 0 2px, #cfe2fa 2px 4px)` }}
          />
          {year} booked ahead
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-3 rounded-sm" style={{ background: PREVIOUS }} /> {year - 1}
      </span>
    </div>
  );
}

function MonthlyBars({ months, metric, year }: { months: MonthPoint[]; metric: Metric; year: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const patternId = useId().replace(/:/g, "");
  const width = 720;
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 26, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(
    Math.max(...months.map((m) => Math.max(m.current[metric] + m.booked[metric], m.previous[metric]))),
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const groupW = plotW / 12;
  const barW = Math.min(20, (groupW - 10) / 2);
  const y = (value: number) => pad.top + plotH - (value / max) * plotH;
  const point = hover != null ? months[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${metric === "revenue" ? "Revenue" : "Races"} by month, ${year} compared with ${year - 1}`}>
        <defs>
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#cfe2fa" />
            <rect width="2.5" height="6" fill={CURRENT} />
          </pattern>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke={GRID} strokeWidth={1} />
            <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
              {axisLabel(metric, tick)}
            </text>
          </g>
        ))}
        {months.map((m, index) => {
          const groupX = pad.left + index * groupW;
          const prevX = groupX + groupW / 2 - barW - 1;
          const curX = groupX + groupW / 2 + 1;
          const raced = m.current[metric];
          const booked = m.booked[metric];
          const racedTop = y(raced);
          const bookedTop = y(raced + booked);
          return (
            <g key={m.month}>
              {hover === index ? (
                <rect x={groupX + 2} y={pad.top} width={groupW - 4} height={plotH} fill="#f1f5f9" rx={4} />
              ) : null}
              <path d={barPath(prevX, y(m.previous[metric]), barW, pad.top + plotH - y(m.previous[metric]))} fill={PREVIOUS} />
              <path d={barPath(curX, racedTop, barW, pad.top + plotH - racedTop, booked > 0 ? 0 : 4)} fill={CURRENT} />
              {booked > 0 ? (
                <path
                  d={barPath(curX, bookedTop, barW, Math.max(0, racedTop - bookedTop - (raced > 0 ? 2 : 0)))}
                  fill={`url(#${patternId})`}
                  stroke={CURRENT}
                  strokeWidth={1}
                />
              ) : null}
              <text x={groupX + groupW / 2} y={height - 8} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>
                {m.label}
              </text>
              <rect
                x={groupX}
                y={pad.top}
                width={groupW}
                height={plotH + 20}
                fill="transparent"
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${m.label}: ${year} ${formatValue(metric, raced + booked)}, ${year - 1} ${formatValue(metric, m.previous[metric])}`}
              />
            </g>
          );
        })}
        <line x1={pad.left} x2={width - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#cbd5e1" />
      </svg>
      {point && hover != null ? (
        <div
          className="pointer-events-none absolute top-0 z-10 w-48 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `${((pad.left + (hover + 0.5) * groupW) / width) * 100}%` }}
        >
          <p className="font-semibold text-slate-950">{point.label}</p>
          <p className="mt-1 flex justify-between gap-2"><span className="text-slate-500">{year}</span><span className="font-semibold tabular-nums">{formatValue(metric, point.current[metric] + point.booked[metric])}</span></p>
          {point.booked[metric] > 0 ? (
            <p className="flex justify-between gap-2 text-slate-500"><span>booked ahead</span><span className="tabular-nums">{formatValue(metric, point.booked[metric])}</span></p>
          ) : null}
          <p className="flex justify-between gap-2"><span className="text-slate-500">{year - 1}</span><span className="font-semibold tabular-nums">{formatValue(metric, point.previous[metric])}</span></p>
          {change(point.current[metric] + point.booked[metric], point.previous[metric]) ? (
            <p className="mt-1 border-t border-slate-100 pt-1 text-slate-600">
              Change {change(point.current[metric] + point.booked[metric], point.previous[metric])}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RunningLines({
  months,
  metric,
  year,
  today,
}: {
  months: MonthPoint[];
  metric: Metric;
  year: number;
  today: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const points = runningTotals(months, metric, year, today);
  const width = 720;
  const height = 220;
  const pad = { top: 14, right: 92, bottom: 26, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...points.map((p) => Math.max(p.current, p.previous))));
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const x = (index: number) => pad.left + (index / 11) * plotW;
  const y = (value: number) => pad.top + plotH - (value / max) * plotH;
  const line = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const lastRaced = points.findLastIndex((p) => !p.currentIsBooked);
  const racedLine = lastRaced >= 0 ? line(points.slice(0, lastRaced + 1).map((p) => p.current)) : "";
  const bookedLine =
    lastRaced < 11
      ? points
          .slice(Math.max(lastRaced, 0))
          .map((p, i) => `${i ? "L" : "M"}${x(Math.max(lastRaced, 0) + i)},${y(p.current)}`)
          .join("")
      : "";
  const end = points[11];
  const hovered = hover != null ? points[hover] : null;
  const labelGap = Math.abs(y(end.current) - y(end.previous)) < 14 ? 8 : 0;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Running ${metric} total through the year, ${year} compared with ${year - 1}`}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={pad.left + plotW} y1={y(tick)} y2={y(tick)} stroke={GRID} />
            <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{axisLabel(metric, tick)}</text>
          </g>
        ))}
        {points.map((p, i) => (
          <text key={p.month} x={x(i)} y={height - 8} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>{p.label}</text>
        ))}
        {hovered && hover != null ? (
          <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + plotH} stroke="#94a3b8" strokeDasharray="3 3" />
        ) : null}
        <path d={line(points.map((p) => p.previous))} fill="none" stroke={PREVIOUS} strokeWidth={2} strokeLinejoin="round" />
        {racedLine ? <path d={racedLine} fill="none" stroke={CURRENT} strokeWidth={2.5} strokeLinejoin="round" /> : null}
        {bookedLine ? <path d={bookedLine} fill="none" stroke={CURRENT} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" /> : null}
        <text x={pad.left + plotW + 8} y={y(end.current) - labelGap} dy="0.32em" fontSize="12" fontWeight="600" fill="#0f172a">
          {year} {axisLabel(metric, end.current)}
        </text>
        <text x={pad.left + plotW + 8} y={y(end.previous) + labelGap} dy="0.32em" fontSize="12" fill="#475569">
          {year - 1} {axisLabel(metric, end.previous)}
        </text>
        {hovered && hover != null ? (
          <>
            <circle cx={x(hover)} cy={y(hovered.previous)} r={4.5} fill={PREVIOUS} stroke="#fff" strokeWidth={2} />
            <circle cx={x(hover)} cy={y(hovered.current)} r={4.5} fill={CURRENT} stroke="#fff" strokeWidth={2} />
          </>
        ) : null}
        {points.map((p, i) => (
          <rect
            key={p.month}
            x={x(i) - plotW / 22}
            y={pad.top}
            width={plotW / 11}
            height={plotH}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {hovered && hover != null ? (
        <div
          className="pointer-events-none absolute top-0 z-10 w-48 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `${(x(hover) / width) * 100}%` }}
        >
          <p className="font-semibold text-slate-950">Through end of {hovered.label}</p>
          <p className="mt-1 flex justify-between gap-2"><span className="text-slate-500">{year}{hovered.currentIsBooked ? " (incl. booked)" : ""}</span><span className="font-semibold tabular-nums">{formatValue(metric, hovered.current)}</span></p>
          <p className="flex justify-between gap-2"><span className="text-slate-500">{year - 1}</span><span className="font-semibold tabular-nums">{formatValue(metric, hovered.previous)}</span></p>
          {change(hovered.current, hovered.previous) ? (
            <p className="mt-1 border-t border-slate-100 pt-1 text-slate-600">Ahead/behind {change(hovered.current, hovered.previous)}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function YearCharts({
  months,
  year,
  today,
  showMoney,
}: {
  months: MonthPoint[];
  year: number;
  today: string;
  showMoney: boolean;
}) {
  const [metric, setMetric] = useState<Metric>(showMoney ? "revenue" : "races");
  const showBooked = months.some((m) => m.booked.races > 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-950">Month by month</h2>
          <p className="text-sm text-slate-500">{year} next to {year - 1}, by race date</p>
        </div>
        {showMoney ? (
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-semibold" role="group" aria-label="Show">
            {(["revenue", "races"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={metric === option}
                onClick={() => setMetric(option)}
                className={`rounded-md px-3 py-1 ${metric === option ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-950"}`}
              >
                {option === "revenue" ? "Revenue" : "Races"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="space-y-5 px-3 py-4 sm:px-5">
        <Legend year={year} showBooked={showBooked} />
        <MonthlyBars months={months} metric={metric} year={year} />
        <div className="border-t border-slate-100 pt-4">
          <h3 className="px-1 text-sm font-bold text-slate-950">Running total</h3>
          <p className="px-1 text-xs text-slate-500">Where the year stands each month-end{showBooked ? "; dashed = booked, not raced yet" : ""}</p>
          <RunningLines months={months} metric={metric} year={year} today={today} />
        </div>
        <details className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-700">Show as a table</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-right tabular-nums">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1 text-left">Month</th>
                  <th className="py-1">{year} races</th>
                  {showMoney ? <th className="py-1">{year} revenue</th> : null}
                  <th className="py-1">{year - 1} races</th>
                  {showMoney ? <th className="py-1">{year - 1} revenue</th> : null}
                  <th className="py-1">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {months.map((m) => {
                  const races = m.current.races + m.booked.races;
                  const revenue = m.current.revenue + m.booked.revenue;
                  return (
                    <tr key={m.month}>
                      <td className="py-1 text-left">{m.label}</td>
                      <td className="py-1">{races}{m.booked.races ? ` (${m.booked.races} ahead)` : ""}</td>
                      {showMoney ? <td className="py-1">{money(revenue)}</td> : null}
                      <td className="py-1">{m.previous.races}</td>
                      {showMoney ? <td className="py-1">{money(m.previous.revenue)}</td> : null}
                      <td className="py-1">{change(metric === "revenue" ? revenue : races, m.previous[metric]) ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}
