import { env } from "../env";
import { fetchAndValidate } from "../utils";
import { CurrentPricesSchema, FuelOAuthSchema } from "./schemas";
import { v4 as uuidv4 } from "uuid";

const BASE_FUEL_API_URL = "https://api.onegov.nsw.gov.au";
const NSW_FUELCHECK_STATES = "NSW";

export const fuelApiClient = {
  async getOAuth(options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set(
      "Authorization",
      `Basic ${Buffer.from(`${env.AUSTRALIA_NSW_FUEL_API_KEY}:${env.AUSTRALIA_NSW_FUEL_SECRET}`).toString("base64")}`,
    );
    headers.set("Accept", "application/json");

    return fetchAndValidate(
      `${BASE_FUEL_API_URL}/oauth/client_credential/accesstoken?grant_type=client_credentials`,
      FuelOAuthSchema,
      { ...options, headers },
    );
  },

  async getAllCurrentPrices(access_token: string, options: RequestInit = {}) {
    const transactionId = uuidv4();
    const requestTimestamp = new Date().toLocaleString("en-AU", {
      timeZone: "Australia/Sydney",
    });

    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${access_token}`);
    headers.set("apikey", env.AUSTRALIA_NSW_FUEL_API_KEY);
    headers.set("transactionid", transactionId);
    headers.set("requesttimestamp", requestTimestamp);
    headers.set("Accept", "application/json");

    return fetchAndValidate(
      `${BASE_FUEL_API_URL}/FuelPriceCheck/v2/fuel/prices?states=${NSW_FUELCHECK_STATES}`,
      CurrentPricesSchema,
      { ...options, headers },
    );
  },

  async getNewPrices(access_token: string, options: RequestInit = {}) {
    const transactionId = uuidv4();
    const requestTimestamp = new Date().toLocaleString("en-AU", {
      timeZone: "Australia/Sydney",
    });

    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${access_token}`);
    headers.set("apikey", env.AUSTRALIA_NSW_FUEL_API_KEY);
    headers.set("transactionid", transactionId);
    headers.set("requesttimestamp", requestTimestamp);
    headers.set("Accept", "application/json");

    return fetchAndValidate(
      `${BASE_FUEL_API_URL}/FuelPriceCheck/v2/fuel/prices/new?states=${NSW_FUELCHECK_STATES}`,
      CurrentPricesSchema,
      { ...options, headers },
    );
  },
};
