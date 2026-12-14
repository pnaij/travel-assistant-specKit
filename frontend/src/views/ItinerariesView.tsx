import { useEffect, useState } from "react";
import { Button } from "../components/ui/button";
import { deleteItinerary, listItineraries } from "../services/api";
import type { ItinerarySummary } from "../types";

interface Props {
  onOpen: (id: string) => void;
  /** 删除成功后回调，供 App 清理聊天视图中的残留行程卡片（FR-007 边例）。 */
  onDeleted?: (id: string) => void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("zh-CN");
}

/** 我的行程列表：只展示非敏感摘要（天数 + 更新时间 + 状态），点击进入详情页。 */
export default function ItinerariesView({ onOpen, onDeleted }: Props) {
  const [items, setItems] = useState<ItinerarySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const list = await listItineraries();
        if (!cancelled) setItems(list);
      } catch (err) {
        if (!cancelled) setError(`加载行程失败：${(err as Error).message}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDelete(id: string) {
    setConfirmId(null);
    try {
      await deleteItinerary(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      onDeleted?.(id);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section aria-label="我的行程" className="flex flex-col gap-3">
      <h2 className="m-0 text-lg font-semibold">我的行程</h2>

      {error ? (
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? <p className="m-0 text-sm text-muted-foreground">加载中…</p> : null}

      {!loading && !error && items.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">暂无行程</p>
      ) : null}

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-xl border bg-card p-4">
            <button type="button" onClick={() => onOpen(item.id)} className="flex-1 text-left">
              <span className="font-medium">{item.days ? `${item.days} 天行程` : "行程"}</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                更新于 {formatDate(item.updatedAt)} ·{" "}
                {item.status === "confirmed" ? "已确认" : "草稿"}
              </span>
            </button>
            {confirmId === item.id ? (
              <span className="flex items-center gap-2">
                <Button type="button" variant="destructive" onClick={() => handleDelete(item.id)}>
                  确认删除
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmId(null)}>
                  取消
                </Button>
              </span>
            ) : (
              <Button type="button" variant="destructive" onClick={() => setConfirmId(item.id)}>
                删除
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
