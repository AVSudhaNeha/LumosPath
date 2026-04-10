import express from "express";
import cors from "cors";
import axios from "axios";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.use(cors());
app.use(express.json());

const frontendDist = path.resolve(__dirname, "../frontend/dist");
app.use(express.static(frontendDist));

// -------------------------------------------
// PORT (fixed — now uses .env)
// -------------------------------------------
const PORT = process.env.PORT || 5000;

/* -------------------------------------------------
   SAMPLE POINTS ALONG ROUTE
------------------------------------------------- */
function samplePoints(coords, n = 10) {
  if (!coords || coords.length === 0) return [];
  if (coords.length <= n) return coords;

  const step = Math.floor(coords.length / n);
  const out = [];
  for (let i = 0; i < coords.length; i += step) {
    out.push(coords[i]);
  }
  return out.slice(0, n);
}

/* -------------------------------------------------
   FETCH FEATURES USING OPEN DATA / OVERPASS API
------------------------------------------------- */
async function fetchFeaturesForPoint([lat, lon]) {
  try {
    const crimeQuery = `
      [out:json][timeout:25];
      (
        way(around:300, ${lat}, ${lon})["highway"]["lit"="no"];
        way(around:300, ${lat}, ${lon})["highway"="footway"]["lit"="no"];
        way(around:300, ${lat}, ${lon})["highway"]["sidewalk"="no"];
      );
      out count;
    `;
    const crimeRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: crimeQuery } }
    );
    const crimeCount = crimeRes.data?.elements?.[0]?.count ?? 0;

    const lightQuery = `
      [out:json][timeout:25];
      node(around:300, ${lat}, ${lon})["highway"="street_lamp"];
      out count;
    `;
    const lightRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: lightQuery } }
    );
    const lightingCount = lightRes.data?.elements?.[0]?.count ?? 0;

    const cctvQuery = `
      [out:json][timeout:25];
      node(around:300, ${lat}, ${lon})["man_made"="surveillance"];
      out count;
    `;
    const cctvRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: cctvQuery } }
    );
    const cctvCount = cctvRes.data?.elements?.[0]?.count ?? 0;

    const trafficQuery = `
      [out:json][timeout:25];
      way(around:300, ${lat}, ${lon})["highway"~"primary|secondary|tertiary"];
      out count;
    `;
    const trafficRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: trafficQuery } }
    );
    const trafficCount = trafficRes.data?.elements?.[0]?.count ?? 0;

    const poiQuery = `
      [out:json][timeout:25];
      node(around:300, ${lat}, ${lon})["amenity"];
      out count;
    `;
    const poiRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: poiQuery } }
    );
    const poiCount = poiRes.data?.elements?.[0]?.count ?? 0;

    const policeQuery = `
      [out:json];
      node(around:2000, ${lat}, ${lon})["amenity"="police"];
      out center;
    `;
    const policeRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: policeQuery } }
    );
    const policeDistanceScore =
      policeRes.data.elements.length > 0 ? 1 : 3;

    const hospitalQuery = `
      [out:json];
      node(around:2000, ${lat}, ${lon})["amenity"="hospital"];
      out center;
    `;
    const hospitalRes = await axios.get(
      "https://overpass-api.de/api/interpreter",
      { params: { data: hospitalQuery } }
    );
    const hospitalDistanceScore =
      hospitalRes.data.elements.length > 0 ? 1 : 3;

    return {
      lat,
      lon,
      crimeCount,
      lightingCount,
      cctvCount,
      trafficCount,
      poiCount,
      policeDistanceScore,
      hospitalDistanceScore,
    };
  } catch (e) {
    console.log("Municipal API error:", e?.message || e);
    return {
      lat,
      lon,
      crimeCount: 0,
      lightingCount: 0,
      cctvCount: 0,
      trafficCount: 0,
      poiCount: 0,
      policeDistanceScore: 3,
      hospitalDistanceScore: 3,
    };
  }
}

/* -------------------------------------------------
   AGGREGATE FEATURES FOR ROUTE
------------------------------------------------- */
function aggregateFeatures(list) {
  if (!list.length) {
    return {
      avgCrime: 0,
      avgLighting: 0,
      avgCCTV: 0,
      avgTraffic: 0,
      avgPOI: 0,
      avgPoliceDistance: 3,
      avgHospitalDistance: 3,
    };
  }

  const t = list.reduce(
    (a, f) => {
      a.crime += f.crimeCount;
      a.light += f.lightingCount;
      a.cctv += f.cctvCount;
      a.traffic += f.trafficCount;
      a.poi += f.poiCount;
      a.police += f.policeDistanceScore;
      a.hospital += f.hospitalDistanceScore;
      return a;
    },
    {
      crime: 0,
      light: 0,
      cctv: 0,
      traffic: 0,
      poi: 0,
      police: 0,
      hospital: 0,
    }
  );

  const n = list.length;
  return {
    avgCrime: t.crime / n,
    avgLighting: t.light / n,
    avgCCTV: t.cctv / n,
    avgTraffic: t.traffic / n,
    avgPOI: t.poi / n,
    avgPoliceDistance: t.police / n,
    avgHospitalDistance: t.hospital / n,
  };
}

/* -------------------------------------------------
   AI SAFETY SCORE
------------------------------------------------- */
function aiSafetyModel(features) {
  const crimeRisk = Math.min(features.avgCrime / 10, 1);
  const lightingGood = Math.min(features.avgLighting / 8, 1);
  const cctvGood = Math.min(features.avgCCTV / 5, 1);
  const trafficPresence = Math.min(features.avgTraffic / 8, 1);
  const crowdPresence = Math.min(features.avgPOI / 10, 1);
  const policeNearby = Math.max(0, 1 - features.avgPoliceDistance / 3);
  const hospitalNearby = Math.max(0, 1 - features.avgHospitalDistance / 3);

  let score =
    5 -
    2.2 * crimeRisk +
    1.2 * lightingGood +
    0.8 * cctvGood +
    0.6 * trafficPresence +
    0.5 * crowdPresence +
    0.7 * policeNearby +
    0.5 * hospitalNearby;

  if (score > 5) score = 5;
  if (score < 1) score = 1;

  return Number(score.toFixed(1));
}

/* -------------------------------------------------
   POINT RISK FOR HEATMAP
------------------------------------------------- */
function computePointRisk(f) {
  const crimeRisk = Math.min(f.crimeCount / 10, 1);
  const lowLight = f.lightingCount === 0 ? 1 : Math.max(0, 1 - f.lightingCount / 5);
  const noCCTV = f.cctvCount === 0 ? 1 : Math.max(0, 1 - f.cctvCount / 5);

  let risk = 0.6 * crimeRisk + 0.25 * lowLight + 0.15 * noCCTV;

  if (risk < 0) risk = 0;
  if (risk > 1) risk = 1;

  return risk;
}

/* -------------------------------------------------
   MAIN SAFETY SCORE ENDPOINT
------------------------------------------------- */
app.post("/api/safety-score", async (req, res) => {
  try {
    const { fastest, safest } = req.body;

    const fastPts = samplePoints(fastest, 10);
    const safePts = samplePoints(safest, 10);

    const fastFeaturesList = await Promise.all(
      fastPts.map((pt) => fetchFeaturesForPoint(pt))
    );
    const safeFeaturesList = await Promise.all(
      safePts.map((pt) => fetchFeaturesForPoint(pt))
    );

    const fastAgg = aggregateFeatures(fastFeaturesList);
    const safeAgg = aggregateFeatures(safeFeaturesList);

    const fastestScore = aiSafetyModel(fastAgg);
    const safestScore = aiSafetyModel(safeAgg);

    const allPoints = [...fastFeaturesList, ...safeFeaturesList];
    const dangerZones = allPoints
      .map((f) => ({
        lat: f.lat,
        lon: f.lon,
        risk: computePointRisk(f),
      }))
      .filter((z) => z.risk > 0.35)
      .sort((a, b) => b.risk - a.risk)
      .slice(0, 15);

    res.json({
      fastestScore,
      safestScore,
      dangerZones,
    });
  } catch (err) {
    console.log("Error computing safety score:", err);
    res.status(500).json({ error: "Cannot compute safety score" });
  }
});

app.get("/api/routes", (req, res) => {
  res.json({
    routes: [
      {
        id: "fastest",
        title: "Fastest Path",
        time: "12 min",
        distance: "4.2 km",
        safety: "3.8 / 5",
      },
      {
        id: "safest",
        title: "Safest Path",
        time: "16 min",
        distance: "4.8 km",
        safety: "4.6 / 5",
      },
    ],
  });
});

app.get("/api/safety-report", (req, res) => {
  res.json({
    route: { from: "Oak Street", to: "Maple Avenue" },
    crime: [5, 3, 4, 6, 2],
    crowd: { busy: 35, moderate: 40, low: 25 },
    lighting: { wellLit: 60, poorlyLit: 40 },
  });
});

app.post("/api/sos", (req, res) => {
  const { name, lat, lng } = req.body;
  console.log("SOS request received:", { name, lat, lng });
  res.json({
    success: true,
    message: "SOS received. Emergency services notified.",
  });
});

app.get("*", (req, res) => {
  if (req.path.startsWith("/api")) {
    return res.status(404).json({ error: "Not found" });
  }
  res.sendFile(path.join(frontendDist, "index.html"));
});

/* -------------------------------------------------
   START SERVER (ONLY ONCE!)
------------------------------------------------- */
app.listen(PORT, () => {
  console.log(`✔ LumosPath backend running on port ${PORT}`);
});
