import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  Circle,
} from "react-leaflet";
import { useState, useEffect } from "react";
import axios from "axios";
import L from "leaflet";
import polyline from "@mapbox/polyline";

// USER ICON
const userIcon = L.icon({
  iconUrl: "https://cdn-icons-png.flaticon.com/512/684/684908.png",
  iconSize: [40, 40],
  iconAnchor: [20, 40],
});

// DESTINATION ICON
const destIcon = L.icon({
  iconUrl: "https://cdn-icons-png.flaticon.com/512/535/535137.png",
  iconSize: [40, 40],
  iconAnchor: [20, 40],
});

export default function MapHome({ navigate }) {
  const [position, setPosition] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [results, setResults] = useState([]);
  const [destination, setDestination] = useState(null);

  const [fastestRoute, setFastestRoute] = useState(null);
  const [safestRoute, setSafestRoute] = useState(null);

  const [fastestScore, setFastestScore] = useState(null);
  const [safestScore, setSafestScore] = useState(null);

  const [dangerZones, setDangerZones] = useState([]);

  // 📍 GET USER LOCATION
  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (pos) => setPosition([pos.coords.latitude, pos.coords.longitude]),
      () => setPosition([17.385, 78.486])
    );
  }, []);

  // 🔍 SEARCH DESTINATIONS
  async function searchPlaces(query) {
    if (!query) return setResults([]);

    const url =
      "https://nominatim.openstreetmap.org/search?" +
      new URLSearchParams({
        q: query,
        format: "jsonv2",
        addressdetails: 1,
        limit: 8,
      });

    const res = await axios.get(url, {
      headers: { "User-Agent": "LumosPathApp" },
    });

    setResults(res.data);
  }

  // ⭐ SAFETY SCORE CALL
  async function fetchSafetyScores(fastCoords, safeCoords) {
    try {
      const res = await axios.post("/api/safety-score", {
        fastest: fastCoords,
        safest: safeCoords,
      });

      setFastestScore(res.data.fastestScore);
      setSafestScore(res.data.safestScore);
      setDangerZones(res.data.dangerZones || []);
    } catch (e) {
      console.error("Safety API error:", e);
    }
  }

  // ⭐ GENERATE ROUTES
  async function generateRoutes(destLat, destLon) {
    if (!position) return;

    const start = `${position[1]},${position[0]}`;
    const end = `${destLon},${destLat}`;

    const url = `https://router.project-osrm.org/route/v1/driving/${start};${end}?overview=full&alternatives=true&geometries=polyline`;
    const res = await fetch(url);
    const data = await res.json();

    if (!data.routes) return;

    const fastRaw = polyline.decode(data.routes[0].geometry);
    const fastCoords = fastRaw.map(([lat, lon]) => [lat, lon]);
    setFastestRoute(fastCoords);

    let safeCoords = fastCoords;
    if (data.routes[1]) {
      const safeRaw = polyline.decode(data.routes[1].geometry);
      safeCoords = safeRaw.map(([lat, lon]) => [lat, lon]);
      setSafestRoute(safeCoords);
    } else {
      setSafestRoute(fastCoords);
    }

    fetchSafetyScores(fastCoords, safeCoords);
  }

  // 🎯 SELECT DESTINATION
  function handleSelect(item) {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);

    setDestination([lat, lon]);
    setSearchText(item.display_name);
    setResults([]);
    generateRoutes(lat, lon);
  }

  // 🚨 SOS — (port changed to 5000)
  async function handleSOS() {
    try {
      let lat = null,
        lon = null;

      await new Promise((resolve) =>
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            lat = pos.coords.latitude;
            lon = pos.coords.longitude;
            resolve();
          },
          () => {
            lat = 17.385;
            lon = 78.486;
            resolve();
          }
        )
      );

      const res = await axios.post("/api/sos", {
        lat,
        lon,
        timestamp: Date.now(),
      });

      if (res.data.success) {
        alert("🚨 SOS Sent! Your location has been shared.");
      } else {
        alert("❌ SOS failed on server.");
      }
    } catch (err) {
      console.error("❌ SOS ERROR:", err);
      alert("❌ SOS failed. Backend unreachable.");
    }
  }

  return (
    <div className="w-full h-screen relative bg-[#0b0b0b]">
      {/* TOP BAR */}
      <div className="absolute top-0 left-0 right-0 z-[500] p-4 flex items-center bg-[#1a1a1a] text-white">
        <span className="text-lg">📍 LumosPath</span>
        <div className="ml-auto text-xl">⚙️</div>
      </div>

      {/* SEARCH BAR */}
      <div className="absolute top-16 left-0 right-0 z-[500] px-4">
        <input
          value={searchText}
          onChange={(e) => {
            setSearchText(e.target.value);
            searchPlaces(e.target.value);
          }}
          placeholder="Search destination..."
          className="w-full bg-[#111] text-white px-4 py-3 rounded-xl border border-[#333]"
        />

        {results.length > 0 && (
          <div className="bg-[#111] mt-2 rounded-xl border border-[#333] text-white max-h-60 overflow-y-auto">
            {results.map((item) => (
              <div
                key={item.place_id}
                className="px-4 py-3 hover:bg-[#222] cursor-pointer"
                onClick={() => handleSelect(item)}
              >
                {item.display_name}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MAP */}
      {position && (
        <MapContainer
          center={destination || position}
          zoom={16}
          className="w-full h-full"
          zoomControl={false}
        >
          <TileLayer url="https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png" />

          <Marker position={position} icon={userIcon}>
            <Popup>You Are Here</Popup>
          </Marker>

          {destination && (
            <Marker position={destination} icon={destIcon}>
              <Popup>Destination</Popup>
            </Marker>
          )}

          {fastestRoute && (
            <Polyline positions={fastestRoute} color="#0096FF" weight={6} />
          )}

          {safestRoute && (
            <Polyline
              positions={safestRoute}
              color="#00FF7F"
              weight={6}
              dashArray="10, 10"
            />
          )}

          {dangerZones.map((z, i) => (
            <Circle
              key={i}
              center={[z.lat, z.lon]}
              radius={120 + z.risk * 200}
              pathOptions={{
                color: "rgba(255,0,0,0.7)",
                fillColor: "rgba(255,0,0,0.4)",
                fillOpacity: 0.5,
                weight: 1,
              }}
            />
          ))}
        </MapContainer>
      )}

      {/* SAFETY PANEL */}
      {(fastestScore || safestScore) && (
        <div className="absolute bottom-24 left-0 right-0 mx-auto w-[90%] z-[900]">
          <div className="bg-[#111] rounded-xl p-4 border border-[#333] text-white">
            <h3 className="text-lg font-semibold mb-3">Route Safety</h3>

            {fastestScore && (
              <div className="flex justify-between py-2 border-b border-[#333]">
                <span>Fastest Route</span>
                <span className="text-green-400">⭐ {fastestScore}</span>
              </div>
            )}

            {safestScore && (
              <div className="flex justify-between py-2">
                <span>Safest Route</span>
                <span className="text-green-400">⭐ {safestScore}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 🚨 SOS BUTTON */}
      <button
        onClick={handleSOS}
        className="absolute top-20 right-4 z-[1000] w-16 h-16 rounded-full bg-[#8b0000] text-white text-3xl flex items-center justify-center shadow-[0_0_25px_#ff1a1a] border-[4px] border-[#ffb3b3] animate-pulse"
      >
        🚨
      </button>

      {/* BOTTOM NAV */}
      <div className="absolute bottom-0 left-0 right-0 z-[500] p-4 bg-[#0b0b0b] flex gap-3 shadow-[0_-5px_20px_#000]">
        <button
          onClick={() => navigate("compare")}
          className="flex-1 py-3 rounded-xl bg-[#0e2725] text-[#0fe9d2]"
        >
          Routes
        </button>

        <button
          onClick={() => navigate("map")}
          className="flex-1 py-3 rounded-xl bg-[#0e2725] text-[#0fe9d2]"
        >
          Find Safe Route
        </button>

        <button
          onClick={() => navigate("report")}
          className="flex-1 py-3 rounded-xl bg-[#0e2725] text-[#0fe9d2]"
        >
          Safety Metrics
        </button>
      </div>
    </div>
  );
}
