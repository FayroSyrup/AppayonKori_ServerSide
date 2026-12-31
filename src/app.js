import express from "express";
import cors from "cors";
import { connectDB, getDB } from "./config/db.js";
import categories from "./module/category/route.js";
import packages from "./module/package/route.js";
import bookings from "./module/booking/route.js";
import payments from "./module/payment/route.js";
import users from "./module/user/route.js";
import analytics from "./module/analytics/route.js";
import chat from "./module/chat/route.js";

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:3000" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.send("AppayonKori server is running");
});

// Establish the MongoDB connection before any database-backed API route.
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", async (req, res) => {
  await getDB().command({ ping: 1 });
  res.json({ status: "ok", database: "connected" });
});

app.get("/api/reviews", async (req, res) => {
  const reviews = await getDB().collection("bookings")
    .find(
      { review: { $exists: true } },
      { projection: { _id: 0, customerName: 1, review: 1 } },
    )
    .limit(6)
    .toArray();
  res.json(reviews);
});

app.use("/api/categories", categories);
app.use("/api/packages", packages);
app.use("/api/bookings", bookings);
app.use("/api/payments", payments);
app.use("/api/users", users);
app.use("/api/analytics", analytics);
app.use("/api/chat", chat);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

app.use((error, req, res, next) => {
  console.error("Server Error:", error.stack || error);
  res.status(error.status || 500).json({
    message: error.status ? error.message : "Something went wrong",
  });
});

export default app;
