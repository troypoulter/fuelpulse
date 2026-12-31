import type { AuState } from "./states";
import { isAuState } from "./states";

export const SA_COPYRIGHT_NOTICE =
  "Based on or contains data provided by the State of South Australia (Office of Consumer and Business Services) 2021-2023. Copyright of the State of South Australia";

export const SA_REPORT_WRONG_PRICE_URL = "https://www.cbs.sa.gov.au/fuel";

/** Service Victoria Platform terms cl. 11.7 — required on products using the API. */
export const VIC_SERVO_SAVER_NOTICE =
  "© State of Victoria accessed via the Victorian Government Service Victoria Platform";

function qldFpdapiNotice(year: number): string {
  return (
    `Based on or contains data provided by the State of Queensland (Department of Energy and Climate) ${year}. ` +
    "In consideration of the State permitting use of this data you acknowledge and agree that the State gives no warranty in relation to the data " +
    "(including accuracy, reliability, completeness, currency or suitability) and accepts no liability " +
    "(including without limitation, liability in negligence) for any loss, damage or costs " +
    "(including consequential damage) relating to any use of the data. Data must not be used for direct marketing or be used in breach of the privacy laws."
  );
}

export type DataSourceAttribution = {
  id: string;
  name: string;
  termsUrl: string;
  attributionRequired: boolean;
  /** Shown on the attributions page. */
  pageCredit: string;
};

export const DATA_SOURCES: DataSourceAttribution[] = [
  {
    id: "nsw_fuelcheck",
    name: "NSW FuelCheck (incl. ACT; Tasmania via API v2)",
    termsUrl: "https://www.data.nsw.gov.au/data/dataset/nsw-fuel-check",
    attributionRequired: true,
    pageCredit:
      "Fuel price data from NSW FuelCheck, NSW Department of Customer Service, under Creative Commons Attribution Share-Alike 3.0 Australia. Tasmania prices are supplied through the same NSW OneGov Fuel API v2 under Consumer Affairs Tasmania’s fuel reporting scheme.",
  },
  {
    id: "wa_fuelwatch",
    name: "FuelWatch (Western Australia)",
    termsUrl: "https://catalogue.data.wa.gov.au/dataset/fuelwatch-historic-fuel-prices",
    attributionRequired: true,
    pageCredit:
      "Fuel prices from FuelWatch, Government of Western Australia (https://www.fuelwatch.wa.gov.au), licensed under Creative Commons Attribution 4.0.",
  },
  {
    id: "vic_servo_saver",
    name: "Servo Saver open data (Victoria)",
    termsUrl:
      "https://service.vic.gov.au/find-services/transport-and-driving/servo-saver/help-centre/servo-saver-public-api/terms-and-acceptable-use-policy",
    attributionRequired: true,
    pageCredit: `${VIC_SERVO_SAVER_NOTICE}, Creative Commons Attribution 4.0 International.`,
  },
  {
    id: "qld_fpdapi",
    name: "Fuel Prices Queensland direct API",
    termsUrl: "https://www.fuelpricesqld.com.au/",
    attributionRequired: true,
    pageCredit: qldFpdapiNotice(new Date().getFullYear()),
  },
  {
    id: "sa_safpis",
    name: "SA Fuel Pricing Information Scheme",
    termsUrl: "https://www.safuelpricinginformation.com.au/documents/TermsandConditions.pdf",
    attributionRequired: true,
    pageCredit: SA_COPYRIGHT_NOTICE,
  },
];

export type StationAttributionDisplay = {
  /** Single block of text for the station card (legal notice or short credit). */
  cardText: string;
  reportWrongPriceUrl?: string;
};

type StationAttributionKey =
  | "nsw_fuelcheck"
  | "nsw_fuelcheck_tas"
  | "nsw_fuelcheck_act"
  | "wa_fuelwatch"
  | "vic_servo_saver"
  | "qld_fpdapi"
  | "sa_safpis"
  | "unsupported";

/** Map AU state → attribution feed (ingest provider semantics, not DB `stations.source`). */
export function attributionKeyForState(state: AuState): StationAttributionKey {
  switch (state) {
    case "NSW":
      return "nsw_fuelcheck";
    case "ACT":
      return "nsw_fuelcheck_act";
    case "TAS":
      return "nsw_fuelcheck_tas";
    case "WA":
      return "wa_fuelwatch";
    case "VIC":
      return "vic_servo_saver";
    case "QLD":
      return "qld_fpdapi";
    case "SA":
      return "sa_safpis";
    case "NT":
      return "unsupported";
  }
}

function displayForKey(key: StationAttributionKey, year: number): StationAttributionDisplay | null {
  switch (key) {
    case "sa_safpis":
      return {
        cardText: SA_COPYRIGHT_NOTICE,
        reportWrongPriceUrl: SA_REPORT_WRONG_PRICE_URL,
      };
    case "qld_fpdapi":
      return { cardText: qldFpdapiNotice(year) };
    case "vic_servo_saver":
      return { cardText: VIC_SERVO_SAVER_NOTICE };
    case "nsw_fuelcheck_tas":
      return { cardText: "Data: NSW FuelCheck (Tasmania)" };
    case "nsw_fuelcheck_act":
      return { cardText: "Data: NSW FuelCheck (ACT)" };
    case "nsw_fuelcheck":
      return { cardText: "Data: NSW FuelCheck" };
    case "wa_fuelwatch":
      return { cardText: "Data: WA FuelWatch" };
    case "unsupported":
      return null;
  }
}

/**
 * Station card attribution from state (and ingest provider mapping), never from `stations.source`
 * or snapshot-internal values like `"snapshot"`.
 */
export function stationAttributionDisplay(options: {
  state: string | null | undefined;
  /** Defaults to current calendar year (QLD notice). */
  year?: number;
}): StationAttributionDisplay | null {
  const raw = (options.state ?? "").trim().toUpperCase();
  if (!isAuState(raw)) return null;
  return displayForKey(attributionKeyForState(raw), options.year ?? new Date().getFullYear());
}
