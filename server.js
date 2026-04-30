require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();

app.use(express.json());
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "planner.html"));
});

app.post("/chat-api", async (req, res) => {
  const userMessage = req.body.message || "";
  const history = Array.isArray(req.body.history) ? req.body.history : [];
  const trip = req.body.trip || null;
  const mode = req.body.mode || (trip ? "trip" : "general");
  const recentHistory = history
    .slice(-20)
    .map((item) => `${item.role === "user" ? "User" : "Assistant"}: ${item.text}`)
    .join("\n");

  const tripContext = trip
    ? `
Destination: ${trip.destination}
Start date: ${trip.startDate}
End date: ${trip.endDate}
Trip length: ${trip.days} day(s)
`
    : "No trip context.";

  const prompt = `
You are a helpful travel assistant inside a trip planner app.
Use the conversation history to remember previous messages.
If trip context is provided, create a complete practical trip suggestion for the form using only that context.
In trip mode, do not ask follow-up questions about dates, budget, travelers, interests, departure city, or travel style.
When information is missing in trip mode, make sensible mid-range assumptions and continue.
In trip mode, include a day-by-day itinerary when dates are available, plus a short notes section.
If mode is general, answer the current message normally and ignore any old trip-planning instructions.
If mode is date_needed, briefly tell the user to select Start Date and End Date in the planner form so the trip can be planned. Do not ask extra questions.
For greetings such as "hi", "hello", or "hey", respond with one short professional greeting and ask how you can help.
Do not ask for dates, travelers, budgets, or trip details unless the current user message clearly asks to plan/create/suggest a trip.
Keep the answer concise, specific, and useful.
Return only the assistant message, not JSON.

Mode: ${mode}

Conversation history:
${recentHistory || "No previous messages."}

Trip context:
${tripContext}

User message:
${userMessage}
`;

  const models = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-flash-lite",
  ];
  const errors = [];

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${process.env.API_KEY}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: prompt }],
              },
            ],
          }),
        }
      );

      const data = await response.json();

      if (!data.error) {
        return res.json({
          ok: true,
          reply: data.candidates?.[0]?.content?.parts?.[0]?.text || "No response",
        });
      }

      errors.push(`${model}: ${data.error.message}`);
      console.log(`Model ${model} failed:`, data.error.message);
    } catch (err) {
      errors.push(`${model}: ${err.message}`);
      console.log(`Error with ${model}:`, err.message);
    }
  }

  res.json({
    ok: false,
    reply: errors.some((error) => error.toLowerCase().includes("quota"))
      ? "The Gemini API quota is exceeded for this key. Wait for the quota to reset or use another API key with available quota."
      : errors.length
        ? `AI request failed: ${errors[0]}`
        : "AI is unavailable right now. Try again in a moment.",
  });
});

app.get("/models", async (req, res) => {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1/models?key=${process.env.API_KEY}`
    );
    const data = await response.json();

    res.json(data);
  } catch (err) {
    res.json({ error: err.message });
  }
});

app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});
