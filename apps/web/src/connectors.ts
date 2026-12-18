import { fetchWeather } from "./weather";
import { fetchRuns, connectCoros, disconnectCoros, corosConnected } from "./coros";
import { dateRange, periods } from "./periods";
import { Sources, type Source } from "./dataSources";
import { onDevice } from "./device";

const numeric = (unit: string) => ({ type: "number" as const, unit });
const text = { type: "text" as const };
const temperature = numeric("°C");
const rain = numeric("%");
const weather = {
  name: "Open-Meteo",
  refreshMs: 15 * 60_000,
  parameters: { place: "City, optionally followed by state or country. Ask if unknown." },
};
const forecast: Source = {
  ...weather,
  description:
    "One local forecast row. Temperature and conditions now, daily highs, lows and peak rain probabilities.",
  fields: {
    place: text,
    temperature,
    conditions: text,
    high: temperature,
    low: temperature,
    rain,
    tomorrowHigh: temperature,
    tomorrowLow: temperature,
    tomorrowRain: rain,
  },
  async read({ place }) {
    const { hourly: _, ...row } = await fetchWeather(place);
    return [row];
  },
};
const hourly: Source = {
  ...weather,
  description: "Local hourly forecast. Group by time to show separate hours.",
  parameters: {
    ...weather.parameters,
    day: "today or tomorrow",
    start: "First hour 0-23",
    end: "Exclusive end hour 1-24",
  },
  fields: { time: text, temperature, rain },
  validate({ day, start, end }) {
    if (
      !["today", "tomorrow"].includes(day) ||
      !/^\d{1,2}$/.test(start) ||
      !/^\d{1,2}$/.test(end) ||
      +start >= +end ||
      +end > 24
    )
      throw Error("Check the forecast day and hours.");
  },
  async read({ place, day, start, end }) {
    const { hourly } = await fetchWeather(place);
    const date = hourly[day === "today" ? 0 : hourly.length - 1]?.time.slice(0, 10);
    return hourly
      .filter(
        ({ time }) =>
          time.startsWith(date) && +time.slice(11, 13) >= +start && +time.slice(11, 13) < +end,
      )
      .map((row) => ({ ...row, time: row.time.slice(11) }));
  },
};
const runs: Source = {
  name: "COROS",
  description:
    "One row per outdoor, indoor, trail or track run. Sum km for mileage. Week starts Monday.",
  parameters: { period: periods.join(" | ") },
  fields: { date: text, km: numeric("km") },
  private: true,
  refreshMs: 5 * 60_000,
  validate({ period }) {
    dateRange(period);
  },
  read({ period }) {
    return fetchRuns(dateRange(period));
  },
};
export const sources = new Sources({ forecast, hourly, ...(!onDevice && { runs }) });
export const connections = onDevice
  ? []
  : [
      {
        id: "coros",
        name: runs.name,
        connect: connectCoros,
        disconnect: disconnectCoros,
        connected: corosConnected,
      },
    ];
