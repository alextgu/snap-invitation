import { ShareButton } from "./share-button";

type EventCardProps = {
  emoji: string;
  title: string;
  guestUrl: string;
  manageUrl: string;
};

export function EventCard({ emoji, title, guestUrl, manageUrl }: EventCardProps) {
  return (
    <section className="event-card" aria-labelledby="event-created-heading">
      <p className="eyebrow">Your invitation is ready</p>
      <h2 id="event-created-heading"><span aria-hidden="true">{emoji}</span> {title}</h2>
      <p>Share this guest link with the people you want to plan with.</p>
      <label className="link-field">
        <span>Guest link</span>
        <input aria-label="Guest link" readOnly value={guestUrl} />
      </label>
      <ShareButton label="Guest link" url={guestUrl} />

      <div className="private-link">
        <p className="eyebrow">For you only</p>
        <label className="link-field">
          <span>Private management link</span>
          <input aria-label="Private management link" readOnly value={manageUrl} />
        </label>
        <ShareButton label="Private management link" url={manageUrl} />
        <p className="private-warning">Save your private management link. Anyone with it can manage this plan.</p>
        <p className="subtle-copy">If you added a recovery email, we’ll also send this private link there.</p>
      </div>
    </section>
  );
}
