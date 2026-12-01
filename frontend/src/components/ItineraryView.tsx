import type { Itinerary } from "../services/api";

export default function ItineraryView({ itinerary }: { itinerary: Itinerary | null }) {
  if (!itinerary) {
    return null;
  }
  return (
    <section className="itinerary">
      <h2>
        {itinerary.destination} 行程（{itinerary.start_date} 至 {itinerary.end_date}）
      </h2>
      <ul>
        {itinerary.days.map((day) => (
          <li key={day.date}>
            <strong>{day.date}</strong>
            {day.activities.map((activity) => (
              <span key={`${day.date}-${activity.name}`}>{activity.name} </span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}