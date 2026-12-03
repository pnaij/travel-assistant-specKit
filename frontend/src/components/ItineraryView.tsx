import type { Itinerary, ItineraryItem, ItineraryItemType } from "../types";
import FeedbackInput from "./FeedbackInput";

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
  busy?: boolean;
  onFeedback?: (text: string) => void;
}

export default function ItineraryView({ itinerary, busy = false, onFeedback }: Props) {
  const days = [...groupByDay(itinerary.items).entries()].sort((a, b) => a[0] - b[0]);
  const localTotal = itinerary.items.reduce((sum, item) => sum + item.cost, 0);

  return (
    <section className="itinerary" aria-label="行程">
      <header className="itinerary-header">
        <h2>
          行程 · {itinerary.destination}（{itinerary.days} 天）
        </h2>
        <p className="itinerary-budget">
          当地预算 {formatCurrency(itinerary.budget.amount, itinerary.budget.currency)}
          {" · "}
          当地合计 {formatCurrency(localTotal, itinerary.budget.currency)}
        </p>
        {itinerary.intercityTransport ? (
          <p className="itinerary-intercity">
            跨城大交通（{itinerary.intercityTransport.mode}）单列估算：
            {formatCurrency(itinerary.intercityTransport.costEstimate, itinerary.budget.currency)}
          </p>
        ) : null}
      </header>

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

      {onFeedback ? <FeedbackInput busy={busy} onSubmit={onFeedback} /> : null}
    </section>
  );
}