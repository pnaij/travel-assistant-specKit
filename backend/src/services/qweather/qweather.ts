import type { HttpClientLike } from "../http/client.js";
import { HttpError } from "../http/client.js";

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

export interface QWeatherClientOptions {
  /**
   * 和风为每个账户分配专属 API Host（形如 `n52k5r8vdt.re.qweatherapi.com`），
   * 来源 `QWEATHER_HOST_URL`，控制台-设置查看。缺省该配置即发明确错误、不发请求。
   */
  apiHost: string;
}

function normalizeApiHost(raw: string): string {
  const trim = (raw ?? "").trim().replace(/\/+$/, "");
  if (!trim) return "";
  return /^https?:\/\//i.test(trim) ? trim : `https://${trim}`;
}

/** 分析与和风 Interop 的高层错误，给出用户能理解、可操作的提示。 */
function toFriendlyError(err: unknown): Error {
  if (err instanceof HttpError && err.status === 404) {
    return new Error(
      `和风天气接口 404：当前 API 主机可能为旧默认域名（geoapi/api.qweather.com 已退役）。请用控制台分配的专属主机配置 QWEATHER_HOST_URL（形如 xxx.re.qweatherapi.com）。`,
      { cause: err },
    );
  }
  if (err instanceof HttpError && err.status === 403) {
    return new Error(
      `和风天气接口 403（Invalid Host）：QWEATHER_HOST_URL 与账号未匹配，或鉴权失败。请核对控制台-设置中的专属 API Host。`,
      { cause: err },
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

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

export function createQWeatherClient(
  http: HttpClientLike,
  key: string,
  options: QWeatherClientOptions,
): QWeatherClient {
  const base = normalizeApiHost(options.apiHost);
  const headers: Record<string, string> = { "X-QW-Api-Key": key };

  function requireHost(): string {
    if (!base) {
      throw new Error(
        "和风天气 API 未配置专属主机：请设置 QWEATHER_HOST_URL 环境变量为控制台分配的 API Host（形如 xxx.re.qweatherapi.com）。",
      );
    }
    return base;
  }

  // 由于 GeoAPI 及 WeatherAPI 都挂载在专属主机下，路径前缀不同：地理类 /geo/v2，天气类 /v7。
  async function cityLookup(city: string): Promise<string | undefined> {
    const url = `${requireHost()}/geo/v2/city/lookup?location=${encodeURIComponent(city)}`;
    const resp = await http.get<QWeatherCityResponse>(url, { headers });
    assertCode(resp.code);
    return resp.location?.[0]?.id;
  }

  return {
    async getForecasts(city, days = 3) {
      requireHost();
      try {
        const locationId = await cityLookup(city);
        if (!locationId) return [];

        const effectiveDays = Math.min(Math.max(days, 1), 7);
        const endpoint = effectiveDays <= 3 ? "3d" : "7d";
        const url = `${base}/v7/weather/${endpoint}?location=${encodeURIComponent(locationId)}`;
        const resp = await http.get<QWeatherForecastResponse>(url, { headers });
        assertCode(resp.code);

        const daily = (resp.daily ?? []).slice(0, effectiveDays);
        return daily.map((d) => ({
          date: d.fxDate ?? "",
          text: d.textDay ?? "",
          tempMinC: Number(d.tempMin ?? 0),
          tempMaxC: Number(d.tempMax ?? 0),
        }));
      } catch (err) {
        throw toFriendlyError(err);
      }
    },
  };
}
