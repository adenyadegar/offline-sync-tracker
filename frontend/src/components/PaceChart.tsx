import { useState } from 'react';

import { formatMoney, formatMoneyWhole } from '../lib/format';

/**
 * Spending so far this month against last month, day by day: a running total
 * each. Where the line sits above last month's, the month is running ahead.
 * The month being looked at is the accent; last month is the quiet reference.
 */

interface Props {
  /** Running totals, cents; index 0 is the 1st. Ends at today for the month in progress. */
  current: number[];
  previous: number[];
  currentName: string;
  previousName: string;
  /** Days in the month being looked at: the x axis. */
  days: number;
}

const WIDTH = 320;
const HEIGHT = 156;
const PAD = { top: 14, right: 12, bottom: 20, left: 40 };

function niceStep(max: number): number {
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

function tickLabel(cents: number): string {
  const dollars = cents / 100;
  if (dollars >= 10_000) return `$${Math.round(dollars / 1000)}K`;
  return `$${dollars.toLocaleString('en-US')}`;
}

export function PaceChart({ current, previous, currentName, previousName, days }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const top = Math.max(100, ...current, ...previous);
  const step = niceStep(top);
  const yMax = Math.ceil(top / step) * step;
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (dayIndex: number) => PAD.left + (days <= 1 ? 0 : (dayIndex / (days - 1)) * plotW);
  const y = (cents: number) => PAD.top + plotH - (cents / yMax) * plotH;
  const path = (series: number[]) =>
    series.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = (series: number[]) =>
    series.length ? `${path(series)} L${x(series.length - 1).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z` : '';

  const lastIndex = current.length - 1;
  const previousShown = previous.slice(0, days);
  const dayAt = (clientX: number, rect: DOMRect) => {
    const fraction = ((clientX - rect.left) / rect.width) * WIDTH;
    const index = Math.round(((fraction - PAD.left) / plotW) * (days - 1));
    return Math.max(0, Math.min(days - 1, index));
  };

  const hoverCurrent = hover !== null ? current[hover] : undefined;
  const hoverPrevious = hover !== null ? previousShown[hover] : undefined;
  // End labels only where they won't run into each other.
  const endsApart =
    lastIndex < 0 ||
    previousShown.length === 0 ||
    Math.abs(x(lastIndex) - x(previousShown.length - 1)) > 44 ||
    Math.abs(y(current[lastIndex]!) - y(previousShown.at(-1)!)) > 14;

  return (
    <div className="pace-chart">
      <div className="legend">
        <span>
          <i className="line-key key-current" aria-hidden="true" /> {currentName}
        </span>
        <span>
          <i className="line-key key-previous" aria-hidden="true" /> {previousName}
        </span>
      </div>
      <div className="pace-plot">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          tabIndex={0}
          aria-label={
            `Running total by day. ${currentName}: ${formatMoney(current[lastIndex] ?? 0)} by day ${lastIndex + 1}. ` +
            `${previousName}: ${formatMoney(previousShown[Math.min(lastIndex, previousShown.length - 1)] ?? 0)} by the same day, ` +
            `${formatMoney(previous.at(-1) ?? 0)} in all.`
          }
          onPointerMove={(event) => setHover(dayAt(event.clientX, event.currentTarget.getBoundingClientRect()))}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const from = hover ?? Math.max(lastIndex, 0);
            setHover(Math.max(0, Math.min(days - 1, from + (event.key === 'ArrowRight' ? 1 : -1))));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="chart-label" x={PAD.left - 6} y={y(t) + 3} textAnchor="end">
                {tickLabel(t)}
              </text>
            </g>
          ))}
          {[1, Math.ceil(days / 2), days].map((d) => (
            <text key={d} className="chart-label" x={x(d - 1)} y={HEIGHT - 4} textAnchor="middle">
              {d}
            </text>
          ))}

          <path className="pace-previous" d={path(previousShown)} />
          <path className="pace-area" d={area(current)} />
          <path className="pace-current" d={path(current)} />

          {endsApart && previousShown.length > 0 && (
            <text className="chart-label end-label" x={x(previousShown.length - 1)} y={y(previousShown.at(-1)!) - 7}
              textAnchor="end">
              {formatMoneyWhole(previousShown.at(-1)!)}
            </text>
          )}
          {lastIndex >= 0 && (
            <>
              <circle className="pace-dot" cx={x(lastIndex)} cy={y(current[lastIndex]!)} r="4" />
              {endsApart && (
                <text
                  className="chart-value end-label"
                  x={x(lastIndex)}
                  y={y(current[lastIndex]!) - 9}
                  textAnchor={lastIndex > days * 0.75 ? 'end' : lastIndex < days * 0.15 ? 'start' : 'middle'}
                >
                  {formatMoneyWhole(current[lastIndex]!)}
                </text>
              )}
            </>
          )}

          {hover !== null && (
            <g className="crosshair" aria-hidden="true">
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} />
              {hoverPrevious !== undefined && <circle className="dot-previous" cx={x(hover)} cy={y(hoverPrevious)} r="4" />}
              {hoverCurrent !== undefined && <circle className="pace-dot" cx={x(hover)} cy={y(hoverCurrent)} r="4" />}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="chart-tip" data-side={hover > days / 2 ? 'left' : 'right'} aria-hidden="true">
            <span className="tip-day">Day {hover + 1}</span>
            {hoverCurrent !== undefined && (
              <span>
                <i className="line-key key-current" />
                <strong>{formatMoney(hoverCurrent)}</strong> {currentName}
              </span>
            )}
            {hoverPrevious !== undefined && (
              <span>
                <i className="line-key key-previous" />
                <strong>{formatMoney(hoverPrevious)}</strong> {previousName}
              </span>
            )}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Running total by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{currentName}</th>
            <th scope="col">{previousName}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: days }, (_, i) => (
            <tr key={i}>
              <th scope="row">{i + 1}</th>
              <td>{current[i] !== undefined ? formatMoney(current[i]!) : '—'}</td>
              <td>{previousShown[i] !== undefined ? formatMoney(previousShown[i]!) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
