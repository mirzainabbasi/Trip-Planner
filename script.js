console.log("JS WORKING");

const TRIPS_KEY = "trips";
const CHAT_HISTORY_KEY = "plannerChatMessages";
const CHAT_DRAFT_KEY = "plannerChatDraft";

let map;
let selectedMarker;
let routeLayer;
let routeStartMarker;
const DEFAULT_ROUTE_ORIGIN = [30.3753, 69.3451];

function getTrips() {
  try {
    const trips = JSON.parse(localStorage.getItem(TRIPS_KEY)) || [];
    let changed = false;

    const normalizedTrips = trips.map((trip) => {
      if (trip.id) return trip;

      changed = true;
      return { ...trip, id: createTripId() };
    });

    if (changed) {
      setTrips(normalizedTrips);
    }

    return normalizedTrips;
  } catch {
    return [];
  }
}

function setTrips(trips) {
  localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
}

function clearRoute() {
  if (!map) return;

  if (routeLayer) {
    map.removeLayer(routeLayer);
    routeLayer = null;
  }

  if (routeStartMarker) {
    map.removeLayer(routeStartMarker);
    routeStartMarker = null;
  }
}

function getLeaflet() {
  return window.L || (typeof L !== "undefined" ? L : null);
}

function getTodayValue() {
  return new Date().toISOString().split("T")[0];
}

function createTripId() {
  if (window.crypto?.randomUUID) {
    return crypto.randomUUID();
  }

  return `trip-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value = "") {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

async function geocodeDestination(destination) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(destination)}`
  );
  const places = await response.json();
  const place = places[0];

  if (!place) {
    throw new Error("Destination location was not found on the map.");
  }

  return {
    lat: Number(place.lat),
    lon: Number(place.lon),
    label: place.display_name,
  };
}

function getRouteOrigin() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(DEFAULT_ROUTE_ORIGIN);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve([position.coords.latitude, position.coords.longitude]);
      },
      () => resolve(DEFAULT_ROUTE_ORIGIN),
      {
        enableHighAccuracy: false,
        maximumAge: 300000,
        timeout: 5000,
      }
    );
  });
}

async function drawRouteToDestination(destinationPoint) {
  if (!map) return;

  const leaflet = getLeaflet();
  if (!leaflet) return;

  const origin = await getRouteOrigin();
  const routeUrl = `https://router.project-osrm.org/route/v1/driving/${origin[1]},${origin[0]};${destinationPoint.lon},${destinationPoint.lat}?overview=full&geometries=geojson`;

  routeStartMarker = leaflet.circleMarker(origin, {
    radius: 7,
    color: "#163c78",
    fillColor: "#163c78",
    fillOpacity: 0.9,
  }).addTo(map).bindPopup("Route start");

  try {
    const response = await fetch(routeUrl);
    const data = await response.json();
    const coordinates = data.routes?.[0]?.geometry?.coordinates;

    if (!coordinates?.length) {
      throw new Error("Route not found");
    }

    const latLngs = coordinates.map(([lon, lat]) => [lat, lon]);
    routeLayer = leaflet.polyline(latLngs, {
      color: "#13a7a1",
      weight: 5,
      opacity: 0.85,
    }).addTo(map);
  } catch {
    routeLayer = leaflet.polyline([origin, [destinationPoint.lat, destinationPoint.lon]], {
      color: "#13a7a1",
      weight: 4,
      opacity: 0.8,
      dashArray: "8 8",
    }).addTo(map);
  }

  map.fitBounds(routeLayer.getBounds().pad(0.2));
}

async function pinTripOnMap(trip, shouldDrawRoute = false) {
  if (!map) {
    initMap();
  }

  if (!map || !trip?.destination) return;

  const destinationPoint = await geocodeDestination(trip.destination);
  const leaflet = getLeaflet();

  if (!leaflet) return;

  clearRoute();

  if (selectedMarker) {
    selectedMarker.setLatLng([destinationPoint.lat, destinationPoint.lon]);
  } else {
    selectedMarker = leaflet.marker([destinationPoint.lat, destinationPoint.lon]).addTo(map);
  }

  selectedMarker
    .bindPopup(`<strong>${escapeHtml(trip.destination)}</strong><br>${escapeHtml(trip.startDate || "")} to ${escapeHtml(trip.endDate || "")}`)
    .openPopup();

  map.setView([destinationPoint.lat, destinationPoint.lon], 11);

  if (shouldDrawRoute) {
    await drawRouteToDestination(destinationPoint);
  }
}

function updateDateLimits() {
  const tripType = document.getElementById("tripType");
  const startDate = document.getElementById("startDate");
  const endDate = document.getElementById("endDate");

  if (!tripType || !startDate || !endDate) return;

  const today = getTodayValue();

  if (tripType.value === "future") {
    startDate.min = today;
    endDate.min = today;
    startDate.max = "";
    endDate.max = "";
  } else {
    startDate.max = today;
    endDate.max = today;
    startDate.min = "";
    endDate.min = "";
  }
}

function handleTripType() {
  updateDateLimits();
}

function clearTripForm() {
  const editTripId = document.getElementById("editTripId");
  const destination = document.getElementById("destination");
  const tripType = document.getElementById("tripType");
  const startDate = document.getElementById("startDate");
  const endDate = document.getElementById("endDate");
  const activities = document.getElementById("activities");
  const mapSearch = document.getElementById("mapSearch");
  const suggestions = document.getElementById("suggestions");
  const formTitle = document.getElementById("formTitle");
  const saveBtn = document.getElementById("saveBtn");
  const cancelBtn = document.getElementById("cancelBtn");

  if (editTripId) editTripId.value = "";
  if (destination) destination.value = "";
  if (tripType) tripType.value = "future";
  if (startDate) startDate.value = "";
  if (endDate) endDate.value = "";
  if (activities) activities.value = "";
  if (mapSearch) mapSearch.value = "";
  if (suggestions) suggestions.innerHTML = "";
  if (formTitle) formTitle.textContent = "Add New Trip";
  if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-check"></i> Save Trip';
  if (cancelBtn) cancelBtn.style.display = "none";

  updateDateLimits();
}

function cancelEdit() {
  clearTripForm();
}

function saveTrip() {
  const editTripId = document.getElementById("editTripId");
  const destination = document.getElementById("destination")?.value.trim();
  const startDate = document.getElementById("startDate")?.value;
  const endDate = document.getElementById("endDate")?.value;
  const tripType = document.getElementById("tripType")?.value || "future";
  const activities = document.getElementById("activities")?.value.trim() || "";

  if (!destination || !startDate || !endDate) {
    alert("Please fill destination, start date, and end date.");
    return;
  }

  if (endDate < startDate) {
    alert("End date cannot be before start date.");
    return;
  }

  const trips = getTrips();
  const trip = {
    id: editTripId?.value || createTripId(),
    destination,
    startDate,
    endDate,
    tripType,
    activities,
  };

  if (editTripId?.value) {
    const index = trips.findIndex((item) => item.id === editTripId.value);

    if (index >= 0) {
      trips[index] = trip;
    } else {
      trips.push(trip);
    }
  } else {
    trips.push(trip);
  }

  setTrips(trips);
  renderTrips();
  clearTripForm();
}

function editTrip(id) {
  const trip = getTrips().find((item) => item.id === id);

  if (!trip) return;

  document.getElementById("editTripId").value = trip.id;
  document.getElementById("destination").value = trip.destination;
  document.getElementById("tripType").value = trip.tripType || "future";
  document.getElementById("startDate").value = trip.startDate;
  document.getElementById("endDate").value = trip.endDate;
  document.getElementById("activities").value = trip.activities || "";
  document.getElementById("mapSearch").value = trip.destination;

  document.getElementById("formTitle").textContent = "Edit Trip";
  document.getElementById("saveBtn").innerHTML = '<i class="fa-solid fa-check"></i> Update Trip';
  document.getElementById("cancelBtn").style.display = "inline-flex";

  updateDateLimits();
  document.querySelector(".form-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function deleteTrip(id) {
  const trip = getTrips().find((item) => item.id === id);
  const label = trip?.destination || "this trip";

  if (!confirm(`Delete ${label}?`)) return;

  setTrips(getTrips().filter((item) => item.id !== id));

  const editTripId = document.getElementById("editTripId");
  if (editTripId?.value === id) {
    clearTripForm();
  }

  renderTrips();
}

function renderTrips() {
  const container = document.getElementById("tripContainer");

  if (!container) return;

  const trips = getTrips();

  if (!trips.length) {
    container.innerHTML = '<p class="empty-state">No trips saved yet.</p>';
    return;
  }

  container.innerHTML = trips
    .map((trip) => {
      const id = escapeHtml(trip.id);
      const type = trip.tripType === "past" ? "past" : "future";
      const typeLabel = type === "past" ? "Past Trip" : "Future Trip";
      const activities = trip.activities
        ? `<div class="trip-activities">${escapeHtml(trip.activities)}</div>`
        : "";

      return `
        <div class="trip-card glass-panel">
          <div class="trip-card-header">
            <h3>${escapeHtml(trip.destination)}</h3>
            <div class="trip-actions">
              <button type="button" onclick="editTrip('${id}')" aria-label="Edit trip" title="Edit trip">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" onclick="deleteTrip('${id}')" aria-label="Delete trip" title="Delete trip">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
          <div class="trip-card-body">
            <p class="trip-dates">${escapeHtml(trip.startDate)} -> ${escapeHtml(trip.endDate)}</p>
            <span class="trip-type ${type}">${typeLabel}</span>
            ${activities}
          </div>
        </div>
      `;
    })
    .join("");
}

async function searchLocation() {
  const query = document.getElementById("mapSearch")?.value.trim();
  const box = document.getElementById("suggestions");

  if (!box) return;

  if (!query || query.length < 2) {
    box.innerHTML = "";
    return;
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`
    );

    const data = await res.json();
    box.innerHTML = "";

    data.slice(0, 5).forEach((place) => {
      const div = document.createElement("div");
      div.className = "suggestion-item";
      div.textContent = place.display_name;
      div.onclick = () => selectLocation(place);
      box.appendChild(div);
    });
  } catch (err) {
    console.log("Search error:", err);
  }
}

function selectLocation(place) {
  const lat = Number(place.lat);
  const lon = Number(place.lon);

  document.getElementById("destination").value = place.display_name;
  document.getElementById("mapSearch").value = place.display_name;
  document.getElementById("suggestions").innerHTML = "";

  if (map) {
    clearRoute();
    map.setView([lat, lon], 12);
    const leaflet = getLeaflet();

    if (selectedMarker) {
      selectedMarker.setLatLng([lat, lon]);
    } else {
      selectedMarker = leaflet.marker([lat, lon]).addTo(map);
    }
  }
}

function initMap() {
  const mapDiv = document.getElementById("map");
  const leaflet = getLeaflet();

  if (!mapDiv || !leaflet || map) return;

  map = leaflet.map("map").setView(DEFAULT_ROUTE_ORIGIN, 5);

  leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
  }).addTo(map);
}

function initPlanner() {
  const tripType = document.getElementById("tripType");
  const startDate = document.getElementById("startDate");
  const endDate = document.getElementById("endDate");

  tripType?.addEventListener("change", updateDateLimits);
  startDate?.addEventListener("change", continuePendingTripFromPlannerDates);
  endDate?.addEventListener("change", continuePendingTripFromPlannerDates);

  updateDateLimits();
  renderTrips();
  initMap();
  initChat();
}

function signup() {
  const username = document.getElementById("newUsername").value.trim();
  const password = document.getElementById("newPassword").value.trim();
  const confirmPassword = document.getElementById("confirmPassword").value.trim();

  if (!username || !password || !confirmPassword) {
    alert("All fields are required");
    return;
  }

  if (password.length < 6) {
    alert("Password must be at least 6 characters");
    return;
  }

  if (password !== confirmPassword) {
    alert("Passwords do not match");
    return;
  }

  const users = JSON.parse(localStorage.getItem("users")) || [];

  if (users.find((user) => user.username === username)) {
    alert("Username already exists");
    return;
  }
  
  users.push({ username, password });
  localStorage.setItem("users", JSON.stringify(users));

  alert("Signup successful");
  window.location.href = "login.html";
}

function login() {
  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value.trim();
  const users = JSON.parse(localStorage.getItem("users")) || [];
  const user = users.find((item) => item.username === username && item.password === password);

  if (!user) {
    alert("Invalid username or password");
    return;
  }

  localStorage.setItem("currentUser", JSON.stringify(user));

  alert("Login successful");
  window.location.href = "/";
}

function logout() {
  localStorage.removeItem("currentUser");
  window.location.href = "login.html";
}

function checkAuth() {
  const user = JSON.parse(localStorage.getItem("currentUser"));

  if (!user) {
    window.location.href = "login.html";
  }
}

function getChatHistory() {
  try {
    return JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function setChatHistory(messages) {
  localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages.slice(-40)));
}

function getChatDraft() {
  try {
    return JSON.parse(localStorage.getItem(CHAT_DRAFT_KEY)) || { step: "idle" };
  } catch {
    return { step: "idle" };
  }
}

function setChatDraft(draft) {
  localStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify(draft));
}

function addChatMessage(role, text, trip = null) {
  const messages = getChatHistory();

  messages.push({
    id: createTripId(),
    role,
    text,
    trip,
    createdAt: new Date().toISOString(),
  });

  setChatHistory(messages);
  renderChatHistory();
}

function clearChatHistory() {
  localStorage.removeItem(CHAT_HISTORY_KEY);
  setChatDraft({ step: "idle" });
  renderChatHistory();
  addChatMessage(
    "bot",
    "Ask me a travel question, or ask me to plan a trip and I will use the dates selected in the planner form."
  );
}

function renderChatHistory() {
  const chat = document.getElementById("chat-body");

  if (!chat) return;

  const messages = getChatHistory();

  chat.innerHTML = messages
    .map((message) => {
      const hasTrip = message.trip ? " has-trip" : "";
      const action = message.trip
        ? `<button type="button" class="chat-action" onclick="fillTripFromChat('${escapeHtml(message.id)}')">
            <i class="fa-solid fa-wand-magic-sparkles"></i> Use this trip
          </button>`
        : "";

      return `
        <div class="chat-message ${message.role}${hasTrip}">
          <div class="chat-bubble">
            ${escapeHtml(message.text).replace(/\n/g, "<br>")}
            ${action}
          </div>
        </div>
      `;
    })
    .join("");

  chat.scrollTop = chat.scrollHeight;
}

function initChat() {
  const input = document.getElementById("chat-input");

  if (!input) return;

  renderChatHistory();

  if (!getChatHistory().length) {
    setChatDraft({ step: "idle" });
    addChatMessage(
      "bot",
      "Ask me a travel question, or ask me to plan a trip and I will use the dates selected in the planner form."
    );
  }
}

function getTripLength(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  const days = Math.round((end - start) / 86400000) + 1;

  return Math.max(days, 1);
}

function buildTripSuggestion(destination, startDate, endDate) {
  return {
    destination,
    startDate,
    endDate,
    tripType: startDate >= getTodayValue() ? "future" : "past",
    activities: "",
  };
}

function fillTripFormFromSuggestion(trip) {
  document.getElementById("editTripId").value = "";
  document.getElementById("destination").value = trip.destination;
  document.getElementById("tripType").value = trip.tripType || "future";
  document.getElementById("startDate").value = trip.startDate;
  document.getElementById("endDate").value = trip.endDate;
  document.getElementById("activities").value = trip.activities || "";
  document.getElementById("mapSearch").value = trip.destination;
  document.getElementById("formTitle").textContent = "Add New Trip";
  document.getElementById("saveBtn").innerHTML = '<i class="fa-solid fa-check"></i> Save Trip';
  document.getElementById("cancelBtn").style.display = "none";

  updateDateLimits();
}

function fillTripFromChat(messageId) {
  const message = getChatHistory().find((item) => item.id === messageId);

  if (!message?.trip) return;

  fillTripFormFromSuggestion(message.trip);
  pinTripOnMap(message.trip, true).catch((err) => addChatMessage("bot", err.message));
  document.querySelector(".form-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function getPlannerDates() {
  return {
    startDate: document.getElementById("startDate")?.value || "",
    endDate: document.getElementById("endDate")?.value || "",
  };
}

async function getAiTripSuggestion(trip) {
  const response = await fetch("/chat-api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: `Create the trip plan now for ${trip.destination}. Use the selected planner dates. Do not ask follow-up questions; make reasonable assumptions and provide a complete itinerary.`,
      history: getChatHistory(),
      trip: {
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        days: getTripLength(trip.startDate, trip.endDate),
      },
    }),
  });

  const data = await response.json();

  if (!data.ok) {
    throw new Error(data.reply || "AI request failed");
  }

  return data.reply || "No AI suggestion was returned.";
}

async function getAiChatReply(message) {
  const cleanHistory = getChatHistory()
    .filter((item) => !item.trip)
    .filter((item) => !/selected planner dates|Start Date and End Date|I have .+Select Start Date|Which destination should I use/i.test(item.text))
    .slice(-20);

  const response = await fetch("/chat-api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message,
      history: cleanHistory,
      mode: "general",
    }),
  });

  const data = await response.json();

  if (!data.ok) {
    throw new Error(data.reply || "AI request failed");
  }

  return data.reply || "No response was returned.";
}

async function getAiDateNeededReply(destination) {
  const response = await fetch("/chat-api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: `The user wants to plan a trip to ${destination}, but the planner date fields are empty. Ask them briefly to select Start Date and End Date in the planner form. Do not ask anything else.`,
      history: getChatHistory()
        .filter((item) => !item.trip)
        .filter((item) => !/selected planner dates|Start Date and End Date|I have .+Select Start Date|Which destination should I use/i.test(item.text))
        .slice(-10),
      mode: "date_needed",
    }),
  });

  const data = await response.json();

  if (!data.ok) {
    throw new Error(data.reply || "AI request failed");
  }

  return data.reply || "Please select Start Date and End Date in the planner form.";
}

function isTripPlanningIntent(text) {
  return /\b(plan|create|add|make|build|suggest|prepare)\b.*\b(trip|itinerary|tour|vacation|holiday)\b/i.test(text)
    || /\b(trip|itinerary|tour|vacation|holiday)\b.*\b(plan|create|add|make|build|suggest|prepare)\b/i.test(text)
    || /\b(new trip|plan for|itinerary for)\b/i.test(text);
}

function isSmallTalk(text) {
  return /^(hi|hey|hello|salam|assalamualaikum|thanks|thank you|ok|okay|yes|no|hmm|hmmm)[!. ]*$/i.test(text.trim());
}

function saveGeneratedTrip(trip) {
  const trips = getTrips();
  const existingIndex = trips.findIndex((item) =>
    item.destination.toLowerCase() === trip.destination.toLowerCase()
    && item.startDate === trip.startDate
    && item.endDate === trip.endDate
  );
  const savedTrip = {
    ...trip,
    id: existingIndex >= 0 ? trips[existingIndex].id : createTripId(),
  };

  if (existingIndex >= 0) {
    trips[existingIndex] = savedTrip;
  } else {
    trips.push(savedTrip);
  }

  setTrips(trips);
  renderTrips();

  return savedTrip;
}


function extractDestinationFromRequest(text) {
  const patterns = [
    /\b(?:to|for|in)\s+([a-zA-Z][a-zA-Z\s,.-]{1,60})$/i,
    /\b(?:trip|itinerary|tour|vacation|holiday)\s+(?:to|for|in)\s+([a-zA-Z][a-zA-Z\s,.-]{1,60})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match?.[1]) {
      return match[1].trim().replace(/[?.!]$/, "");
    }
  }

  return document.getElementById("destination")?.value.trim() || "";
}

async function suggestTripFromPlannerDates(destination) {
  const { startDate, endDate } = getPlannerDates();

  if (!startDate || !endDate) {
    setChatDraft({ step: "waitingForDates", destination });
    document.getElementById("destination").value = destination;
    document.getElementById("mapSearch").value = destination;
    document.querySelector(".form-card")?.scrollIntoView({ behavior: "smooth", block: "start" });

    try {
      const reply = await getAiDateNeededReply(destination);
      addChatMessage("bot", reply);
    } catch (err) {
      addChatMessage("bot", err.message || "AI is busy right now. Try again in a moment.");
    }

    return;
  }

  if (endDate < startDate) {
    addChatMessage("bot", "The End Date in the planner is before the Start Date. Please fix the dates in the form.");
    setChatDraft({ step: "waitingForDates", destination });
    return;
  }

  const trip = buildTripSuggestion(destination, startDate, endDate);
  const days = getTripLength(trip.startDate, trip.endDate);

  try {
    const aiSuggestion = await getAiTripSuggestion(trip);
    const completedTrip = { ...trip, activities: aiSuggestion };
    const savedTrip = saveGeneratedTrip(completedTrip);

    fillTripFormFromSuggestion(savedTrip);
    pinTripOnMap(savedTrip, true).catch((err) => {
      addChatMessage("bot", err.message || "The trip was saved, but the route could not be shown on the map.");
    });
    clearTripForm();
    setChatDraft({ step: "idle" });
    addChatMessage("bot", aiSuggestion, savedTrip);
  } catch (err) {
    addChatMessage("bot", err.message || "AI is busy right now. Try again in a moment.");
  }
}

async function continuePendingTripFromPlannerDates() {
  const draft = getChatDraft();

  if (draft.step !== "waitingForDates" || !draft.destination) return;

  const { startDate, endDate } = getPlannerDates();

  if (!startDate || !endDate || endDate < startDate) return;

  await suggestTripFromPlannerDates(draft.destination);
}

async function handleTripPlanningMessage(text) {
  const draft = getChatDraft();
  const lowerText = text.toLowerCase();

  if (isSmallTalk(text)) {
    setChatDraft({ step: "idle" });
    try {
      const reply = await getAiChatReply(text);
      addChatMessage("bot", reply);
    } catch (err) {
      addChatMessage("bot", err.message || "AI is busy right now. Try again in a moment.");
    }
    return;
  }

  if (draft.step === "waitingForDates" && ["done", "ready", "use dates", "use date"].includes(lowerText)) {
    await suggestTripFromPlannerDates(draft.destination);
    return;
  }

  if (draft.step === "waitingForDestination") {
    const destination = text.trim();

    if (destination.length < 2) {
      addChatMessage("bot", "Please enter the destination for this trip.");
      return;
    }

    await suggestTripFromPlannerDates(destination);
    return;
  }

  if (isTripPlanningIntent(text)) {
    const destination = extractDestinationFromRequest(text);

    if (!destination) {
      setChatDraft({ step: "waitingForDestination" });
      addChatMessage("bot", "Which destination should I use for the trip?");
      return;
    }

    await suggestTripFromPlannerDates(destination);
    return;
  }

  try {
    const reply = await getAiChatReply(text);
    addChatMessage("bot", reply);
  } catch (err) {
    addChatMessage("bot", err.message || "AI is busy right now. Try again in a moment.");
  }
}

function resetChatPlanner() {
  setChatDraft({ step: "waitingForDestination" });
  addChatMessage("bot", "Tell me the destination for the new trip. I will use the dates selected in the planner form.");
}

async function handleChat(e) {
  if (e.key !== "Enter") return;

  const input = document.getElementById("chat-input");
  const msg = input.value.trim();

  if (!msg) return;

  addChatMessage("user", msg);
  input.value = "";

  if (["restart", "reset", "new trip"].includes(msg.toLowerCase())) {
    resetChatPlanner();
    return;
  }

  if (["clear chat", "clear history"].includes(msg.toLowerCase())) {
    clearChatHistory();
    return;
  }

  await handleTripPlanningMessage(msg);
}

window.addEventListener("load", () => {
  document.body.classList.add("loaded");
});

document.addEventListener("DOMContentLoaded", initPlanner);
