import type { HttpClientLike } from "../http/client.js";

export interface WeatherForecast {
  date: string;
  text: string;
  tempMinC: number;
  tempMaxC: number;
}

export interface QWeatherClient {
  getForecasts(city: string, days?: number): Promise<WeatherForecast[]>;
}

interface QWeatherCityResponse {
  code: string;
  location?: { id?: string; name?: string; lon?: number; lat?: number }[];
}

interface QWeatherForecastResponse {
  code: string;
  daily?: { fxDate?: string; textDay?: string; tempMin?: string; tempMax?: string }[];
}

const GEO_BASE = "https://geoapi.qweather.com/v2";
const API_BASE = "https://api.qweather.com/v7";

function assertCode(code: string): void {
  if (code === "200") return;
  const messages: Record<string, string> = {
    "400": "请求错误",
    "401": "认证失败（key 无效）",
    "402": "超出访问次数或余额不足",
    "403": "无访问权限",
    "404": "查询的城市不存在",
  };
  throw new Error(`和风天气 API 错误 ${code}：${messages[code] ?? "未知错误"}`);
}

export function createQWeatherClient(http: HttpClientLike, key: string): QWeatherClient {
  async function cityLookup(city: string): Promise<string | undefined> {
    const url = `${GEO_BASE}/city/lookup?location=${encodeURIComponent(city)}&key=${encodeURIComponent(key)}`;
    const resp = await http.get<QWeatherCityResponse>(url);
    assertCode(resp.code);
    return resp.location?.[0]?.id;
  }

  return {
    async getForecasts(city, days = 3) {
      const locationId = await cityLookup(city);
      if (!locationId) return [];

      const effectiveDays = Math.min(Math.max(days, 1), 7);
      const endpoint = effectiveDays <= 3 ? "3d" : "7d";
      const url = `${API_BASE}/weather/${endpoint}?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(key)}`;
      const resp = await http.get<QWeatherForecastResponse>(url);
      assertCode(resp.code);

      const daily = (resp.daily ?? []).slice(0, effectiveDays);
      return daily.map((d) => ({
        date: d.fxDate ?? "",
        text: d.textDay ?? "",
        tempMinC: Number(d.tempMin ?? 0),
        tempMaxC: Number(d.tempMax ?? 0),
      }));
    },
  };
}