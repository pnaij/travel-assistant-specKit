import styles from "./ItineraryActions.module.css";

export default function ItineraryActions({
  onSave,
  onExport,
  hasItinerary,
}: {
  onSave: () => void;
  onExport: () => void;
  hasItinerary: boolean;
}) {
  return (
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} onClick={onSave} disabled={!hasItinerary}>
        保存行程
      </button>
      <button type="button" className={styles.secondary} onClick={onExport} disabled={!hasItinerary}>
        导出行程
      </button>
    </div>
  );
}