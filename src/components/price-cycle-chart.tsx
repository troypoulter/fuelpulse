import type { CyclePoint } from "@/lib/cycle";

export function PriceCycleChart({
  series,
  days,
}: {
  series: CyclePoint[];
  days: number;
}) {
  const width = 320;
  const height = 148;
  const padX = 8;
  const padY = 12;
  const values = series.map((point) => point.median);
  const rawMin = values.length ? Math.min(...values) : 0;
  const rawMax = values.length ? Math.max(...values) : 1;
  const pad = Math.max(2, (rawMax - rawMin) * 0.18);
  const min = rawMin - pad;
  const max = rawMax + pad;
  const span = Math.max(1, max - min);

  const points = series.map((point, index) => {
    const x =
      padX +
      (series.length <= 1 ? 0 : (index / (series.length - 1)) * (width - padX * 2));
    const y = padY + (1 - (point.median - min) / span) * (height - padY * 2);
    return { x, y, point };
  });

  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = points.length
    ? `${padX},${height - padY} ${line} ${width - padX},${height - padY}`
    : "";

  return (
    <svg
      data-testid="price-cycle-chart"
      viewBox={`0 0 ${width} ${height}`}
      className="h-36 w-full"
      role="img"
      aria-label={`${days}-day local price cycle`}
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        points={line}
      />
      {area ? (
        <polygon fill="currentColor" opacity="0.08" points={area} />
      ) : null}
      {points.length ? (
        <circle
          cx={points[points.length - 1]!.x}
          cy={points[points.length - 1]!.y}
          r="3.5"
          fill="currentColor"
        />
      ) : null}
      {values.length ? (
        <>
          <text x={padX} y={10} fontSize="9" fill="currentColor" opacity="0.55">
            {rawMax.toFixed(1)}c
          </text>
          <text x={padX} y={height - 2} fontSize="9" fill="currentColor" opacity="0.55">
            {rawMin.toFixed(1)}c
          </text>
        </>
      ) : null}
    </svg>
  );
}
