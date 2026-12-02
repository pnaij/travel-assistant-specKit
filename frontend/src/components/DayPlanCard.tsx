import ActivityItem from "./ActivityItem";
import styles from "./DayPlanCard.module.css";
import type { DayPlan } from "../services/api";

function sortTime(a: string | null | undefined, b: string | null | undefined): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a.localeCompare(b);
}

function formatDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

export default function DayPlanCard({ day, index }: { day: DayPlan; index: number }) {
  const sorted = [...day.activities].sort((a, b) => sortTime(a.start_time, b.start_time));

  return (
    <li className={styles.card}>
      <header className={styles.dayHeader}>
        <h3 className={styles.date}>
          第 {index + 1} 天 · {formatDate(day.date)}
        </h3>
        {day.accommodation && (
          <span className={styles.accommodation}>住宿 · {day.accommodation}</span>
        )}
      </header>
      {sorted.length > 0 ? (
        <ul className={styles.activities}>
          {sorted.map((activity) => (
            <ActivityItem key={`${day.date}-${activity.name}`} activity={activity} />
          ))}
        </ul>
      ) : (
        <p className={styles.emptyDay}>当日未安排活动</p>
      )}
    </li>
  );
}