import styles from "./Toast.module.css";

export interface ToastItem {
  id: string;
  kind: "success" | "error";
  message: string;
}

export default function Toast({ items }: { items: ToastItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className={styles.region} aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`${styles.toast} ${styles[item.kind]}`}
          data-testid="toast"
        >
          {item.message}
        </div>
      ))}
    </div>
  );
}