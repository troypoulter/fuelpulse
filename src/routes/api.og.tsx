import { createFileRoute } from "@tanstack/react-router";
import { ImageResponse } from "@vercel/og";
import { useStorage as getStorage } from "nitro/storage";

function toArrayBuffer(data: ArrayBuffer | Uint8Array | Buffer): ArrayBuffer {
  if (data instanceof ArrayBuffer) {
    return data;
  }

  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

export const Route = createFileRoute("/api/og")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const fontFile = await getStorage("assets:og").getItemRaw(
            "InterTight-Bold.ttf",
          );
          const backgroundBytes = await getStorage("assets:ogbg").getItemRaw(
            "fuel_pulse_og_background.png",
          );
          if (!fontFile || !backgroundBytes) {
            throw new Error("Missing OG image assets");
          }

          const fontData = toArrayBuffer(fontFile);
          const backgroundFile = Buffer.from(toArrayBuffer(backgroundBytes));
          const backgroundSrc = `data:image/png;base64,${backgroundFile.toString("base64")}`;
          const { searchParams } = new URL(request.url);
          const stationsCount = searchParams.has("stationsCount")
            ? Number(searchParams.get("stationsCount"))
            : 4855;

          return new ImageResponse(
            (
              <div
                style={{
                  height: "100%",
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  position: "relative",
                  backgroundColor: "white",
                }}
              >
                <img
                  src={backgroundSrc}
                  width={1200}
                  height={630}
                  style={{
                    objectFit: "cover",
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                  }}
                />
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="168"
                  height="168"
                  viewBox="0 0 168 168"
                  fill="none"
                  stroke="#007DFC"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ position: "relative" }}
                >
                  <path
                    d="M 5 3 L 19 3 C 20.104353 3 21 3.895647 21 5 L 21 19 C 21 20.104353 20.104353 21 19 21 L 5 21 C 3.895647 21 3 20.104353 3 19 L 3 5 C 3 3.895647 3.895647 3 5 3 Z M 5 3 "
                    transform="matrix(7,0,0,7,0,0)"
                  />
                  <path
                    d="M 17 12 L 15 12 L 13 17 L 11 7 L 9 12 L 7 12 "
                    transform="matrix(7,0,0,7,0,0)"
                  />
                </svg>
                <div
                  style={{
                    display: "flex",
                    position: "relative",
                    justifyContent: "center",
                    fontSize: 72,
                    fontWeight: 700,
                    textAlign: "center",
                    color: "#0f172a",
                    marginTop: 8,
                    paddingLeft: 48,
                    paddingRight: 48,
                  }}
                >
                  Find the best fuel price across{" "}
                  {stationsCount.toLocaleString()} stations in Australia
                </div>
              </div>
            ),
            {
              width: 1200,
              height: 630,
              fonts: [
                {
                  name: "Inter",
                  data: fontData,
                  style: "normal",
                  weight: 700,
                },
              ],
            },
          );
        } catch (error) {
          console.log(error instanceof Error ? error.message : error);
          return new Response("Failed to generate the OG image", {
            status: 500,
          });
        }
      },
    },
  },
});
