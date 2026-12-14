import { useEffect, useState } from "react";
import ItineraryView from "../components/ItineraryView";
import { Button } from "../components/ui/button";
import { deleteItinerary, getItinerary } from "../services/api";
import type { Itinerary } from "../types";

interface Props {
  itineraryId: string;
  onBack: () => void;
  /** 删除成功后回调，供 App 清理聊天视图中的残留行程卡片（FR-007 边例）。 */
  onDeleted?: (id: string) => void;
}

/** 行程详情：按 id 加载全量行程（含 destination），复用只读 ItineraryView 渲染。 */
export default function ItineraryDetailView({ itineraryId, onBack, onDeleted }: Props) {
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setItinerary(null);
    (async () => {
      try {
        const result = await getItinerary(itineraryId);
        if (!cancelled) setItinerary(result);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [itineraryId]);

  async function handleDelete(id: string) {
    try {
      await deleteItinerary(id);
      onDeleted?.(id);
      onBack();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section aria-label="行程详情" className="flex flex-col gap-4">
      <div>
        <Button type="button" variant="outline" onClick={onBack}>
          返回列表
        </Button>
      </div>

      {error ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? <p className="m-0 text-sm text-muted-foreground">加载中…</p> : null}

      {itinerary ? <ItineraryView itinerary={itinerary} onDelete={handleDelete} /> : null}

      {!loading && !error && !itinerary ? (
        <p className="m-0 text-sm text-muted-foreground">行程不存在。</p>
      ) : null}
    </section>
  );
}
