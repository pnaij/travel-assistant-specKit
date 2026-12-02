import DayPlanCard from "./DayPlanCard";
import styles from "./ItineraryView.module.css";
import type { Itinerary } from "../services/api";

export default function ItineraryView({ itinerary }: { itinerary: Itinerary | null }) {
  if (!itinerary) {
    return null;
  }

  const days = `${itinerary.start_date} 至 ${itinerary.end_date}`;

  return (
    <section className={styles.itinerary}>
      <header className={styles.header}>
        <h2 className={styles.title}>{itinerary.destination}</h2>
        <p className={styles.meta}>
          {days} · {itinerary.travelers} 人同行
        </p>
      </header>
      <ol className={styles.days}>
        {itinerary.days.map((day, index) => (
          <DayPlanCard key={day.date} day={day} index={index} />
        ))}
      </ol>
    </section>
  );
}