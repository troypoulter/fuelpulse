#!/usr/bin/env node
/**
 * Download Matthew Proctor's CC0 Australian postcodes CSV and write a compact
 * static JSON file for client-side suburb / postcode search.
 *
 * Source: https://github.com/matthewproctor/australianpostcodes
 */
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_URL =
  "https://raw.githubusercontent.com/matthewproctor/australianpostcodes/master/australian_postcodes.csv";

const OUTPUT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/data/au-postcodes.json",
);

const AU_BOUNDS = {
  minLat: -44.0,
  maxLat: -9.0,
  minLng: 112.0,
  maxLng: 154.0,
};

const TYPE_RANK = {
  "Delivery Area": 3,
  "": 2,
  LVR: 1,
  "Post Office Boxes": 0,
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((entry) => entry.some((value) => value.trim() !== ""));
}

function titleCaseLocality(value) {
  return value
    .split(/(\s+|-)/)
    .map((part) => {
      if (part.trim() === "" || part === "-") {
        return part;
      }
      if (part.length <= 3 && part === part.toUpperCase()) {
        return part;
      }
      const lower = part.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("");
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function isValidCoordinate(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0 &&
    lat >= AU_BOUNDS.minLat &&
    lat <= AU_BOUNDS.maxLat &&
    lng >= AU_BOUNDS.minLng &&
    lng <= AU_BOUNDS.maxLng
  );
}

function typeRank(type) {
  return TYPE_RANK[type] ?? 1;
}

export function buildPostcodeRows(csvText) {
  const table = parseCsv(csvText);
  if (table.length < 2) {
    throw new Error("Postcode CSV is empty or missing a header row");
  }

  const header = table[0].map((name) => name.trim());
  const index = Object.fromEntries(header.map((name, i) => [name, i]));
  for (const required of ["postcode", "locality", "state", "lat", "long", "type"]) {
    if (index[required] === undefined) {
      throw new Error(`Postcode CSV is missing column: ${required}`);
    }
  }

  const best = new Map();

  for (const raw of table.slice(1)) {
    const postcode = String(raw[index.postcode] ?? "")
      .trim()
      .padStart(4, "0");
    const localityRaw = String(raw[index.locality] ?? "").trim();
    const state = String(raw[index.state] ?? "")
      .trim()
      .toUpperCase();
    const type = String(raw[index.type] ?? "").trim();
    const lat = Number.parseFloat(String(raw[index.lat] ?? ""));
    const lng = Number.parseFloat(String(raw[index.long] ?? ""));

    if (!/^\d{4}$/.test(postcode) || !localityRaw || !state) {
      continue;
    }
    if (!isValidCoordinate(lat, lng)) {
      continue;
    }

    const locality = titleCaseLocality(localityRaw);
    const key = `${postcode}|${locality.toLowerCase()}|${state}`;
    const candidate = {
      postcode,
      locality,
      state,
      lat: round4(lat),
      lng: round4(lng),
      rank: typeRank(type),
    };
    const existing = best.get(key);
    if (!existing || candidate.rank > existing.rank) {
      best.set(key, candidate);
    }
  }

  return [...best.values()]
    .sort((a, b) => {
      if (a.state !== b.state) return a.state.localeCompare(b.state);
      if (a.postcode !== b.postcode) return a.postcode.localeCompare(b.postcode);
      return a.locality.localeCompare(b.locality);
    })
    .map((row) => [row.postcode, row.locality, row.state, row.lat, row.lng]);
}

export function validatePostcodeRows(rows) {
  if (!Array.isArray(rows) || rows.length <= 10_000) {
    throw new Error(
      `Expected more than 10,000 postcode rows, received ${rows?.length ?? 0}`,
    );
  }

  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 5) {
      throw new Error("Each postcode row must be [postcode, suburb, state, lat, lng]");
    }
    const [postcode, suburb, state, lat, lng] = row;
    if (!/^\d{4}$/.test(String(postcode)) || !suburb || !state) {
      throw new Error(`Invalid postcode identity: ${JSON.stringify(row)}`);
    }
    if (!isValidCoordinate(Number(lat), Number(lng))) {
      throw new Error(`Coordinates outside Australia: ${JSON.stringify(row)}`);
    }
  }
}

async function main() {
  const response = await fetch(SOURCE_URL);
  if (!response.ok) {
    throw new Error(`Failed to download postcodes CSV (${response.status})`);
  }

  const csvText = await response.text();
  const rows = buildPostcodeRows(csvText);
  validatePostcodeRows(rows);

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const tempPath = `${OUTPUT_PATH}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(rows)}\n`, "utf8");
  await rename(tempPath, OUTPUT_PATH);

  console.log(`Wrote ${rows.length} localities to ${OUTPUT_PATH}`);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
