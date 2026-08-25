import type { AvailabilitySlot } from "../../src/features/events/availability";
import type { RecommendedWindow } from "../../src/features/events/recommendation";

type HeatmapProps = {
  slots: readonly AvailabilitySlot[];
  counts: Readonly<Record<string, number>>;
  responseCount: number;
  recommendation?: RecommendedWindow | null;
};

function slotLabel(slot: AvailabilitySlot): string {
  const [year, month, day] = slot.localDate.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(Date.UTC(year, month - 1, day, slot.localHour)));
}

function isRecommended(startAt: string, recommendation: RecommendedWindow | null | undefined): boolean {
  if (!recommendation) return false;
  const start = Date.parse(startAt);
  return start >= Date.parse(recommendation.startAt) && start < Date.parse(recommendation.endAt);
}

export function Heatmap({ slots, counts, responseCount, recommendation }: HeatmapProps) {
  return (
    <section className="heatmap-panel" aria-labelledby="heatmap-heading">
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">Group overlap</p>
          <h2 id="heatmap-heading">Availability heatmap</h2>
        </div>
        {recommendation ? <p className="best-overlap-key"><span aria-hidden="true">★</span> Best overlap</p> : null}
      </div>
      <p className="heatmap-hint">Every cell includes the exact count; darker shading is only a visual aid.</p>
      <div className="heatmap-grid" role="grid" aria-label="Availability by time">
        <div className="heatmap-row" role="row">
          {slots.map((slot) => {
            const count = counts[slot.startAt] ?? 0;
            const recommended = isRecommended(slot.startAt, recommendation);
            const availableText = `${count} of ${responseCount} available`;
            return (
              <div
                role="gridcell"
                aria-label={`${slotLabel(slot)}, ${availableText}${recommended ? ", Best overlap" : ""}`}
                className="heatmap-cell"
                data-recommended={recommended}
                data-strength={responseCount === 0 ? 0 : Math.ceil((count / responseCount) * 4)}
                key={slot.startAt}
              >
                <span className="heatmap-time" aria-hidden="true">{slotLabel(slot)}</span>
                <strong aria-hidden="true">{count} / {responseCount}</strong>
                <span className="heatmap-count" aria-hidden="true">available</span>
                {recommended ? <span className="recommended-mark" aria-hidden="true">★</span> : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
