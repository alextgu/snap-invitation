import { EventGoLogo } from "./components/eventgo-logo";
import { CreateEventForm } from "./create-event-form";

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

      <CreateEventForm />
    </main>
  );
}
