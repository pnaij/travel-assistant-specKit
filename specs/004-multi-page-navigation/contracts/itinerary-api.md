# Contract: 行程列表/详情/删除 API

> 本功能对行程接口的改动只有一件：**列表摘要新增可选 `days` 字段**（已在工作区实现，本合约仅固化契约）。其余接口保持既有契约不变。

## GET /api/itineraries —— 当前登录用户的行程摘要列表

- 鉴权：`requireAuth`（无效会话 → 401，前端引导登录）。
- 响应 `200`：`{ "itineraries": ItinerarySummary[] }`

```ts
ItinerarySummary = {
  id: string;
  status: "draft" | "confirmed";
  createdAt: string;   // ISO 时间戳
  updatedAt: string;   // ISO 时间戳
  days?: number;       // 新增，可选，非敏感；旧数据可缺失
}
```

- 约束：**禁止**包含 `destination` / 位置 / `userId` 等隐私字段（宪法 IV）。

## GET /api/itineraries/:id —— 行程详情

- 鉴权：`requireAuth` + 归属校验；非本人行程或不存在 → 404（不泄露资源存在性）。
- 响应 `200`：`{ "itinerary": Itinerary }`（含 `destination`、`items` 等全量，解密后返回）。

## DELETE /api/itineraries/:id —— 删除行程

- 鉴权：`requireAuth` + 归属校验；非本人或不存在 → 404。
- 响应 `204`：删除幂等（不存在亦 204）。

## 变更清单

1. `ItineraryIndexEntry`（`storage/encrypted-store.ts`）新增可选 `days?: number`；`save()` 写入该字段。✅ 已实现
2. `ItineraryService.list()`（`services/itinerary/itinerary.service.ts`）在映射中透出 `days`。✅ 已实现
3. 前端 `ItinerarySummary`（`frontend/src/types.ts`）新增 `days?: number`。✅ 已实现
4. `frontend/src/services/api.ts` 已有 `listItineraries/getItinerary/deleteItinerary`，本功能接线到列表/详情页，无需新增请求函数。