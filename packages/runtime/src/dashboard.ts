import { z } from "zod";

export const weatherFields = [
  "current",
  "range",
  "rain",
  "tomorrow",
  "hours",
  "tomorrowHours",
] as const;
export const runningFields = ["distance", "count", "daily", "previous", "remaining"] as const;

export const dashboard = z
  .strictObject({
    fields: z
      .array(z.enum([...weatherFields, ...runningFields]))
      .min(1)
      .max(11),
    place: z.string().trim().min(1).max(100).nullable(),
    goalKm: z.number().positive().max(10000).nullable(),
    startHour: z.int().min(0).max(23).nullable(),
    endHour: z.int().min(1).max(24).nullable(),
  })
  .refine(({ fields, place, goalKm, startHour, endHour }) => {
    const forecast = fields.some(isWeather);
    const hourly = fields.includes("hours") || fields.includes("tomorrowHours");
    return (
      new Set(fields).size === fields.length &&
      forecast === Boolean(place) &&
      (!fields.includes("remaining") || goalKm !== null) &&
      (goalKm === null || fields.some((field) => !isWeather(field))) &&
      (hourly
        ? startHour !== null && endHour !== null && startHour < endHour
        : startHour === null && endHour === null)
    );
  }, "Check the dashboard location, fields, hourly range and distance goal.");

export type Dashboard = z.infer<typeof dashboard>;
export function isWeather(field: string): field is (typeof weatherFields)[number] {
  return weatherFields.some((key) => key === field);
}
