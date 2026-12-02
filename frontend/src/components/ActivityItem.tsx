import styles from "./ActivityItem.module.css";
import type { Activity } from "../services/api";

const TYPE_LABELS: Record<string, string> = {
  attraction: "景点",
  dining: "餐饮",
  transport: "交通",
  accommodation: "住宿",
};

export default function ActivityItem({ activity }: { activity: Activity }) {
  const time = [activity.start_time, activity.end_time].filter(Boolean).join("–");
  const label = TYPE_LABELS[activity.type] ?? "活动";

  return (
    <li className={styles.item} data-type={activity.type} data-testid="activity">
      <ActivityIcon type={activity.type} label={label} />
      <div className={styles.body}>
        <div className={styles.nameRow}>
          <span className={styles.name}>{activity.name}</span>
          {time && <span className={styles.time}>{time}</span>}
        </div>
        {activity.notes && <p className={styles.notes}>{activity.notes}</p>}
      </div>
    </li>
  );
}

function ActivityIcon({ type, label }: { type: string; label: string }) {
  return (
    <svg
      className={styles.icon}
      role="img"
      aria-label={label}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {type === "dining" && (
        <>
          <path d="M4 11h9a7 7 0 0 1 0 14H4a7 7 0 0 1 0-14Z" />
          <path d="M8.5 8V5M8.5 5C8.5 3.9 9.6 3 11 3s2.5.9 2.5 2v3" />
        </>
      )}
      {type === "transport" && (
        <>
          <rect x="4" y="4" width="16" height="12" rx="2" />
          <path d="M4 9h16M9 20l-2 2M15 20l2 2" />
          <circle cx="8" cy="16" r="1" />
          <circle cx="16" cy="16" r="1" />
        </>
      )}
      {type === "accommodation" && (
        <>
          <path d="M3 18v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5" />
          <path d="M3 18v2M21 18v2" />
          <path d="M6 11V8a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v3" />
        </>
      )}
      {(type !== "dining" && type !== "transport" && type !== "accommodation") && (
        <>
          <path d="M12 21s-6-5.6-6-11a6 6 0 1 1 12 0c0 5.4-6 11-6 11Z" />
          <circle cx="12" cy="10" r="2.2" />
        </>
      )}
    </svg>
  );
}