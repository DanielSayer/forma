export type Weather = {
  place: string;
  temperature: number;
  high: number;
  low: number;
  rain: number;
  conditions: string;
  tomorrowHigh: number;
  tomorrowLow: number;
  tomorrowRain: number;
  hourly: { time: string; temperature: number; rain: number }[];
};

type Place = {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
};

const GEOCODING = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST = "https://api.open-meteo.com/v1/forecast";

const AUSTRALIAN_STATES: Record<string, string> = {
  qld: "queensland",
  nsw: "new south wales",
  vic: "victoria",
  tas: "tasmania",
  sa: "south australia",
  wa: "western australia",
  nt: "northern territory",
  act: "australian capital territory",
};

export async function fetchWeather(place: string): Promise<Weather> {
  const found = await findPlace(place);
  const url = new URL(FORECAST);
  url.search = new URLSearchParams({
    latitude: String(found.latitude),
    longitude: String(found.longitude),
    current: "temperature_2m,weather_code",
    hourly: "temperature_2m,precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    temperature_unit: "celsius",
    timezone: "auto",
    forecast_days: "2",
  }).toString();
  return readForecast(placeLabel(found), await getJson(url, "forecast"));
}

async function findPlace(query: string): Promise<Place> {
  const [name = "", ...qualifiers] = query.split(",").map((part) => part.trim().toLowerCase());
  if (!name) throw new Error("Say which place to get the weather for.");
  const url = new URL(GEOCODING);
  url.search = new URLSearchParams({
    name,
    count: "10",
    language: "en",
    format: "json",
  }).toString();
  const body = await getJson(url, "place search");
  const results = (isRecord(body) && Array.isArray(body.results) ? body.results : []).filter(
    isPlace,
  );
  const match = results.find((result) =>
    qualifiers.every((qualifier) => matches(result, qualifier)),
  );
  if (!match) throw new Error(`Couldn't find a place called "${query.trim()}".`);
  return match;
}

function matches(place: Place, qualifier: string) {
  const expected = AUSTRALIAN_STATES[qualifier] ?? qualifier;
  return [place.admin1, place.country, place.country_code].some(
    (value) => value?.toLowerCase() === expected,
  );
}

function placeLabel(place: Place) {
  return place.admin1 && place.admin1 !== place.name
    ? `${place.name}, ${place.admin1}`
    : place.name;
}

function readForecast(place: string, body: unknown): Weather {
  if (
    !isRecord(body) ||
    !isRecord(body.current) ||
    !isRecord(body.daily) ||
    !isRecord(body.hourly)
  ) {
    throw new Error("The weather service returned an incomplete forecast.");
  }
  const { current, daily, hourly } = body;
  const days = strings(daily.time);
  if (days.length < 2) throw new Error("The weather service returned an incomplete forecast.");
  const times = strings(hourly.time);
  const temperatures = numbers(hourly.temperature_2m);
  const rains = numbers(hourly.precipitation_probability);
  return {
    place,
    temperature: required(current.temperature_2m),
    high: required(numbers(daily.temperature_2m_max)[0]),
    low: required(numbers(daily.temperature_2m_min)[0]),
    rain: required(numbers(daily.precipitation_probability_max)[0]),
    conditions: describe(current.weather_code),
    tomorrowHigh: required(numbers(daily.temperature_2m_max)[1]),
    tomorrowLow: required(numbers(daily.temperature_2m_min)[1]),
    tomorrowRain: required(numbers(daily.precipitation_probability_max)[1]),
    hourly: times.flatMap((time, index) => {
      const temperature = temperatures[index];
      if (!days.slice(0, 2).includes(time.slice(0, 10)) || temperature === undefined) return [];
      return [{ time, temperature, rain: required(rains[index]) }];
    }),
  };
}

async function getJson(url: URL, purpose: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error(`Couldn't reach the weather service for the ${purpose}.`);
  }
  if (!response.ok) throw new Error(`The weather service ${purpose} failed (${response.status}).`);
  try {
    return await response.json();
  } catch {
    throw new Error(`The weather service ${purpose} returned unreadable data.`);
  }
}

function required(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("The weather service returned an incomplete forecast.");
  }
  return value;
}

// Open-Meteo marks missing hours with null, so keep positions aligned with the time array.
function numbers(value: unknown): (number | undefined)[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) =>
    typeof item === "number" && Number.isFinite(item) ? item : undefined,
  );
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPlace(value: unknown): value is Place {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.latitude === "number" &&
    typeof value.longitude === "number"
  );
}

const CONDITIONS: [number, string][] = [
  [0, "Clear"],
  [1, "Mainly clear"],
  [2, "Partly cloudy"],
  [3, "Overcast"],
  [48, "Fog"],
  [55, "Drizzle"],
  [57, "Freezing drizzle"],
  [65, "Rain"],
  [67, "Freezing rain"],
  [77, "Snow"],
  [82, "Rain showers"],
  [86, "Snow showers"],
  [99, "Thunderstorm"],
];

// WMO weather codes group by range, e.g. 61–65 are increasing rain intensities.
function describe(code: unknown): string {
  if (typeof code !== "number") return "Unknown";
  return CONDITIONS.find(([limit]) => code <= limit)?.[1] ?? "Unknown";
}
