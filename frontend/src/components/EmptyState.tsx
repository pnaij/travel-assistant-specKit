import styles from "./EmptyState.module.css";

export default function EmptyState({
  title = "开始规划你的旅程",
  hint = "告诉我你想去哪里、什么时候出发，以及几个人同行",
}: {
  title?: string;
  hint?: string;
}) {
  return (
    <div className={styles.empty}>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.hint}>{hint}</p>
    </div>
  );
}