import { EventGoLogo } from "./components/eventgo-logo";

export default function HomePage() {
  return (
    <main className="home-shell">
      <header className="site-header">
        <EventGoLogo />
        <p>Free group planning</p>
      </header>

      <section className="hero" aria-labelledby="home-heading">
        <p className="eyebrow">Make the group chat useful again</p>
        <h1 id="home-heading">Find the plan everyone can make.</h1>
        <p className="hero-copy">
          Share one link, collect private answers, and lock in a time that works for your people.
        </p>
      </section>

      <section className="create-event-placeholder" aria-label="Create an EventGo invitation">
        <p className="eyebrow">Your next event</p>
        <h2>Start with a simple invite.</h2>
        <p>CreateEventForm will be available here in the next product slice.</p>
      </section>
    </main>
  );
}
