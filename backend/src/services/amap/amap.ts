import type { HttpClientLike } from "../http/client.js";

export interface AttractionResult {
  name: string;
  address: string;
  category: string;
  location?: string;
}

export interface HotelResult {
  name: string;
  address: string;
  priceRange?: string;
  location?: string;
}

export interface RestaurantResult {
  name: string;
  address: string;
  category: string;
}

export type TransitMode = "transit" | "driving" | "walking";

export interface TransitResult {
  durationMinutes: number;
  distanceMeters: number;
  fareEstimate?: number;
  routeSummary: string;
}

export interface AmapClient {
  searchAttractions(city: string, keyword?: string, limit?: number): Promise<AttractionResult[]>;
  searchHotels(city: string, area?: string, priceMin?: number, priceMax?: number): Promise<HotelResult[]>;
  searchRestaurants(city: string, keyword?: string, limit?: number): Promise<RestaurantResult[]>;
  searchTransit(city: string, origin: string, destination: string, mode?: TransitMode): Promise<TransitResult>;
}

interface AmapPoi {
  name: string;
  type?: string;
  address?: string | string[];
  location?: string;
  pname?: string;
  cityname?: string;
  adname?: string;
  biz_ext?: { cost?: string };
}

interface AmapGeocodeResponse {
  status: string;
  info?: string;
  geocodes?: { location?: string }[];
}

interface AmapPoiResponse {
  status: string;
  info?: string;
  pois?: AmapPoi[];
}

interface AmapRouteResponse {
  status: string;
  info?: string;
  route?: {
    transits?: { duration?: string | number; distance?: string | number; cost?: string | number }[];
    paths?: { duration?: string | number; distance?: string | number; cost?: string | number; taxi_cost?: string | number }[];
    taxi_cost?: string | number;
  };
}

const BASE = "https://restapi.amap.com";

function buildQuery(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.join("&");
}

function assertOk(status: string, info?: string): void {
  if (status !== "1") {
    throw new Error(`高德 API 返回错误：${info ?? status}`);
  }
}

function toNumber(value: string | number | undefined): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function createAmapClient(http: HttpClientLike, key: string): AmapClient {
  async function poiSearch(params: {
    keywords?: string;
    types?: string;
    city?: string;
    offset?: number;
  }): Promise<AmapPoi[]> {
    const url = `${BASE}/v3/place/text?${buildQuery({
      key,
      keywords: params.keywords,
      types: params.types,
      city: params.city,
      offset: params.offset ?? 20,
      page: 1,
      extensions: "base",
    })}`;
    const resp = await http.get<AmapPoiResponse>(url);
    assertOk(resp.status, resp.info);
    return resp.pois ?? [];
  }

  async function geocode(address: string, city?: string): Promise<string> {
    const url = `${BASE}/v3/geocode/geo?${buildQuery({ key, address, city })}`;
    const resp = await http.get<AmapGeocodeResponse>(url);
    assertOk(resp.status, resp.info);
    const location = resp.geocodes?.[0]?.location;
    if (!location) throw new Error(`无法地理编码地址：${address}`);
    return location;
  }

  return {
    async searchAttractions(city, keyword, limit = 5) {
      const pois = await poiSearch({
        keywords: keyword,
        types: "风景名胜|公园广场",
        city,
        offset: Math.min(limit, 20),
      });
      return pois.map((p) => ({
        name: p.name,
        address: Array.isArray(p.address) ? p.address.join("") : p.address ?? "",
        category: p.type ?? "景点",
        location: p.location,
      }));
    },

    async searchHotels(city, area, _priceMin, _priceMax) {
      // 高德 POI 搜索不返回价格区间；priceMin/priceMax 仅作后续扩展占位。
      const pois = await poiSearch({
        keywords: area,
        types: "住宿服务",
        city,
        offset: 20,
      });
      return pois.map((p) => {
        const result: HotelResult = {
          name: p.name,
          address: Array.isArray(p.address) ? p.address.join("") : p.address ?? "",
          location: p.location,
        };
        const cost = p.biz_ext?.cost;
        if (cost) result.priceRange = cost;
        return result;
      });
    },

    async searchRestaurants(city, keyword, limit = 5) {
      const pois = await poiSearch({
        keywords: keyword,
        types: "餐饮服务",
        city,
        offset: Math.min(limit, 20),
      });
      return pois.map((p) => ({
        name: p.name,
        address: Array.isArray(p.address) ? p.address.join("") : p.address ?? "",
        category: p.type ?? "餐饮",
      }));
    },

    async searchTransit(city, origin, destination, mode = "transit") {
      const [originLoc, destinationLoc] = await Promise.all([
        geocode(origin, city),
        geocode(destination, city),
      ]);

      const endpoint =
        mode === "transit"
          ? "/v3/direction/transit/integrated"
          : mode === "driving"
            ? "/v3/direction/driving"
            : "/v3/direction/walking";

      const url = `${BASE}${endpoint}?${buildQuery({
        key,
        origin: originLoc,
        destination: destinationLoc,
        ...(mode === "transit" ? { city, number: 1 } : {}),
      })}`;

      const resp = await http.get<AmapRouteResponse>(url);
      assertOk(resp.status, resp.info);

      const route = resp.route ?? {};
      const candidate =
        (mode === "transit" ? route.transits?.[0] : route.paths?.[0]);
      const durationMinutes = Math.round(toNumber(candidate?.duration) / 60);
      const distanceMeters = toNumber(candidate?.distance);
      const fare = toNumber(candidate?.cost ?? (mode === "driving" ? route.taxi_cost : undefined));
      const fareEstimate = fare > 0 ? fare : undefined;

      return {
        durationMinutes,
        distanceMeters,
        fareEstimate,
        routeSummary: `约 ${durationMinutes} 分钟${distanceMeters > 0 ? ` · ${(distanceMeters / 1000).toFixed(1)} 公里` : ""}`,
      };
    },
  };
}