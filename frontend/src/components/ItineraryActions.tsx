export default function ItineraryActions({
  onSave,
  onExport,
}: {
  onSave: () => void;
  onExport: () => void;
}) {
  return (
    <div className="itinerary-actions">
      <button type="button" onClick={onSave}>
        保存行程
      </button>
      <button type="button" onClick={onExport}>
        导出行程
      </button>
    </div>
  );
}