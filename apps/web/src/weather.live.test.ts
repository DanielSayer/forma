import { expect, test } from "vitest";
import { fetchWeather } from "./weather";

test.runIf(process.env.FORMA_LIVE_WEATHER)(
  "reads Brisbane weather from the public Open-Meteo service",
  async () => {
    const weather = await fetchWeather("Brisbane");

    expect(weather.place).toBe("Brisbane, Queensland");
    expect(weather.temperature).toBeGreaterThan(-10);
    expect(weather.temperature).toBeLessThan(55);
    expect(weather.high).toBeGreaterThanOrEqual(weather.low);
    expect(weather.hourly).toHaveLength(48);
    expect(weather.hourly[0]?.time).toMatch(/^\d{4}-\d\d-\d\dT00:00$/);
  },
);
