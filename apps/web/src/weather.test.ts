import { afterEach, expect, test, vi } from "vitest";
import { fetchWeather } from "./weather";

const brisbane = {
  name: "Brisbane",
  latitude: -27.46794,
  longitude: 153.02809,
  country_code: "AU",
  country: "Australia",
  admin1: "Queensland",
};
const ipswichUk = {
  name: "Ipswich",
  latitude: 52.05,
  longitude: 1.15,
  country_code: "GB",
  country: "United Kingdom",
  admin1: "England",
};
const ipswichQld = {
  name: "Ipswich",
  latitude: -27.62,
  longitude: 152.76,
  country_code: "AU",
  country: "Australia",
  admin1: "Queensland",
};

function hours(day: string) {
  return Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`);
}

function forecast() {
  const time = [...hours("2026-12-18"), ...hours("2026-12-19")];
  return {
    timezone: "Australia/Brisbane",
    current: { time: "2026-12-18T15:45", temperature_2m: 26.1, weather_code: 63 },
    hourly: {
      time,
      temperature_2m: time.map((_, index) => 20 + (index % 24) / 2),
      precipitation_probability: time.map((_, index) => index),
    },
    daily: {
      time: ["2026-12-18", "2026-12-19"],
      temperature_2m_max: [33.1, 30.4],
      temperature_2m_min: [22, 21.5],
      precipitation_probability_max: [60, 0],
    },
  };
}

function serve(places: unknown[], weather: unknown = forecast()) {
  const requests: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL) => {
      const url = new URL(input);
      requests.push(url);
      const body = url.hostname.startsWith("geocoding") ? { results: places } : weather;
      return Response.json(body);
    }),
  );
  return requests;
}

afterEach(() => vi.unstubAllGlobals());

test("reports Brisbane's current, daily and local hourly weather in Celsius", async () => {
  const requests = serve([brisbane]);

  const weather = await fetchWeather("Brisbane");

  expect(weather).toMatchObject({
    place: "Brisbane, Queensland",
    temperature: 26.1,
    high: 33.1,
    low: 22,
    rain: 60,
    conditions: "Rain",
    tomorrowHigh: 30.4,
    tomorrowLow: 21.5,
    tomorrowRain: 0,
  });
  expect(weather.hourly).toHaveLength(48);
  expect(weather.hourly[0]).toEqual({ time: "2026-12-18T00:00", temperature: 20, rain: 0 });
  expect(weather.hourly[5]?.rain).toBe(5);
  expect(weather.hourly[47]).toEqual({ time: "2026-12-19T23:00", temperature: 31.5, rain: 47 });
  const params = requests[1]!.searchParams;
  expect([params.get("latitude"), params.get("longitude"), params.get("timezone")]).toEqual([
    "-27.46794",
    "153.02809",
    "auto",
  ]);
});

test("uses an Australian state abbreviation to pick the right town", async () => {
  const requests = serve([ipswichUk, ipswichQld]);

  const weather = await fetchWeather("Ipswich, QLD");

  expect(weather.place).toBe("Ipswich, Queensland");
  expect(requests[0]!.searchParams.get("name")).toBe("ipswich");
  expect(requests[1]!.searchParams.get("latitude")).toBe("-27.62");
});

test("explains unknown places, failed requests and incomplete forecasts", async () => {
  serve([]);
  await expect(fetchWeather("Nowhereville")).rejects.toThrow(
    'Couldn\'t find a place called "Nowhereville"',
  );
  serve([ipswichUk]);
  await expect(fetchWeather("Ipswich, NSW")).rejects.toThrow("Couldn't find a place");
  await expect(fetchWeather("  ")).rejects.toThrow("Say which place");

  serve([brisbane], {
    ...forecast(),
    daily: { ...forecast().daily, temperature_2m_max: [null, null] },
  });
  await expect(fetchWeather("Brisbane")).rejects.toThrow("incomplete forecast");

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("down", { status: 503 })),
  );
  await expect(fetchWeather("Brisbane")).rejects.toThrow("failed (503)");

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Promise.reject(new TypeError("offline"))),
  );
  await expect(fetchWeather("Brisbane")).rejects.toThrow("Couldn't reach the weather service");
});
test("does not present missing rain data as a dry forecast", async () => {
  serve([brisbane], {
    ...forecast(),
    daily: { ...forecast().daily, precipitation_probability_max: [20, null] },
  });
  await expect(fetchWeather("Brisbane")).rejects.toThrow("incomplete forecast");
});
