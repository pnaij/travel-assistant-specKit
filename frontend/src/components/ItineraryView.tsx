import { useState } from "react";
import type { Itinerary, ItineraryItem, ItineraryItemType } from "../types";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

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
    <Card asChild className="gap-4">
      <section aria-label="行程">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>
              行程 · {itinerary.destination}（{itinerary.days} 天）
            </CardTitle>
            <div className="flex items-center gap-2">
              {onDelete ? (
                confirmingDelete ? (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => {
                        onDelete(itinerary.id);
                        setConfirmingDelete(false);
                      }}
                    >
                      确认删除
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmingDelete(false)}
                    >
                      取消
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmingDelete(true)}
                    aria-label="删除行程"
                  >
                    删除行程
                  </Button>
                )
              ) : null}
              <Button
                type="button"
                variant="outline"
                aria-expanded={!collapsed}
                aria-label={toggleLabel}
                onClick={() => setCollapsed((v) => !v)}
              >
                {toggleLabel}
              </Button>
            </div>
          </div>

          <p className="m-0 text-sm text-muted-foreground">
            当地预算 {formatCurrency(itinerary.budget.amount, itinerary.budget.currency)}
            {" · "}
            当地合计 {formatCurrency(localTotal, itinerary.budget.currency)}
          </p>

          {!collapsed && itinerary.intercityTransport ? (
            <p className="m-0 text-sm text-muted-foreground">
              跨城大交通（{itinerary.intercityTransport.mode}）单列估算：
              {formatCurrency(itinerary.intercityTransport.costEstimate, itinerary.budget.currency)}
            </p>
          ) : null}
        </CardHeader>

        {!collapsed ? (
          <CardContent className="space-y-4">
            {days.map(([day, items]) => (
              <div key={day}>
                <h3 className="mt-0 mb-2 text-base font-semibold">第 {day} 天</h3>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>类型</TableHead>
                      <TableHead>时段</TableHead>
                      <TableHead>安排</TableHead>
                      <TableHead>地点</TableHead>
                      <TableHead className="text-right">费用</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          {CATEGORY[item.type].icon} {CATEGORY[item.type].label}
                        </TableCell>
                        <TableCell>{item.timeSlot}</TableCell>
                        <TableCell>{item.name}</TableCell>
                        <TableCell>{item.location}</TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(item.cost, itinerary.budget.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </CardContent>
        ) : null}
      </section>
    </Card>
  );
}
