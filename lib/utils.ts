import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { parse } from "date-fns";
import { ZodError, ZodSchema } from "zod";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export async function fetchWrapper(url: string, options: RequestInit = {}) {
  try {
    const response = await fetch(url, options);
    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `HTTP error! URL: ${url}, Status: ${response.status}, Body: ${errorBody}`,
      );
    }
    return response;
  } catch (error) {
    if (error instanceof Error) {
      return Promise.reject(error);
    }
    return Promise.reject(
      new Error("An unknown error occurred during fetch"),
    );
  }
}

export async function fetchAndValidate<T>(
  url: string,
  schema: ZodSchema<T>,
  options: RequestInit = {},
): Promise<T> {
  try {
    const response = await fetchWrapper(url, options);
    const data = await response.json();
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("Validation error:", error.issues);
      throw new Error("Validation failed");
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("An unknown error occurred");
  }
}

export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function convertToISO8601(dateString: string, timezone: string): string {
  const formatString = "dd/MM/yyyy HH:mm:ss";
  const parsedDate = parse(dateString, formatString, new Date());
  const dateInUTC = fromZonedTime(parsedDate, timezone);
  return format(dateInUTC, "yyyy-MM-dd'T'HH:mm:ss'Z'");
}
