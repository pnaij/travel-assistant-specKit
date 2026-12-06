import { useState } from "react";
import type { Itinerary, ItineraryItem, ItineraryItemType } from "../types";

const CATEGORY: Record<ItineraryItemType, { label: string; icon: string }> = {
  attraction: { label: "景点", icon: "🏛️" },
  hotel: { label: "酒店", icon: "🏨" },
  transport: { label: "交通", icon: "🚇" },
  dining: { label: "餐饮", icon: "🍜" },
};

function groupByDay(items: ItineraryItem[]): Map<number, ItineraryItem[]> {
  const groups = new Map<number, ItineraryItem[]>();
  for (const item of items) {
    const list = groups.get(item.day) ?? [];
    list.push(item);
    groups.set(item.day, list);
  }
  return groups;
}

function formatCurrency(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString("zh-CN")}`;
}

interface Props {
  itinerary: Itinerary;
  /** 删除回调：用户明确选择删除时调用；提供时头部才显示删除入口。 */
  onDelete?: (id: string) => void;
}

/** 只读行程卡片：支持收起/展开、二次确认删除，便于占据小面积观感。 */
export default function ItineraryView({ itinerary, onDelete }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const days = [...groupByDay(itinerary.items).entries()].sort((a, b) => a[0] - b[0]);
  const localTotal = itinerary.items.reduce((sum, item) => sum + item.cost, 0);
  const toggleLabel = collapsed ? "展开行程" : "收起行程";

  return (
    <section className={`itinerary ${collapsed ? "itinerary-collapsed" : ""}`} aria-label="行程">
      <header className="itinerary-header">
        <div className="itinerary-title-row">
          <h2 className="itinerary-title">
            行程 · {itinerary.destination}（{itinerary.days} 天）
          </h2>
          <div className="itinerary-actions">
            {onDelete ? (
              confirmingDelete ? (
                <>
                  <button
                    type="button"
                    className="icon-button danger"
                    onClick={() => {
                      onDelete(itinerary.id);
                      setConfirmingDelete(false);
                    }}
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setConfirmingDelete(false)}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setConfirmingDelete(true)}
                  aria-label="删除行程"
                >
                  删除行程
                </button>
              )
            ) : null}
            <button
              type="button"
              className="icon-button"
              aria-expanded={!collapsed}
              aria-label={toggleLabel}
              onClick={() => setCollapsed((v) => !v)}
            >
              {toggleLabel}
            </button>
          </div>
        </div>

        <p className="itinerary-budget">
          当地预算 {formatCurrency(itinerary.budget.amount, itinerary.budget.currency)}
          {" · "}
          当地合计 {formatCurrency(localTotal, itinerary.budget.currency)}
        </p>

        {!collapsed && itinerary.intercityTransport ? (
          <p className="itinerary-intercity">
            跨城大交通（{itinerary.intercityTransport.mode}）单列估算：
            {formatCurrency(itinerary.intercityTransport.costEstimate, itinerary.budget.currency)}
          </p>
        ) : null}
      </header>

      {!collapsed ? (
        <div className="itinerary-body">
          {days.map(([day, items]) => (
            <div key={day} className="itinerary-day">
              <h3>第 {day} 天</h3>
              <table>
                <thead>
                  <tr>
                    <th>类型</th>
                    <th>时段</th>
                    <th>安排</th>
                    <th>地点</th>
                    <th className="cost-col">费用</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        {CATEGORY[item.type].icon} {CATEGORY[item.type].label}
                      </td>
                      <td>{item.timeSlot}</td>
                      <td>{item.name}</td>
                      <td>{item.location}</td>
                      <td className="cost-col">{formatCurrency(item.cost, itinerary.budget.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
