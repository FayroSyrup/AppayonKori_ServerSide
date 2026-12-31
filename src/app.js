import express from "express";
import cors from "cors";
import { connectDB, getDB } from "./config/db.js";
import { verifyToken } from "./middleware/verifyToken.js";
import categories from "./module/category/route.js";
import packages from "./module/package/route.js";
import bookings from "./module/booking/route.js";
import payments from "./module/payment/route.js";
import users from "./module/user/route.js";
import analytics from "./module/analytics/route.js";


const app = express();

// Middleware
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());

// SSLCommerz sends form data back
app.use(express.urlencoded({ extended: true }));

// Root route
app.get("/", (req, res) => {
  res.send("AppayonKori server is running");
});

// Connect to MongoDB before handling API requests
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.get("/api/reviews", async (req, res) =>
  res.json(
    await getDB().collection("bookings")
      .find(
        { review: { $exists: true } },
        { projection: { _id: 0, customerName: 1, review: 1 } }
      )
      .limit(6)
      .toArray()
  )
);

// Module routes
app.use("/api/categories", categories);
app.use("/api/packages", packages);
app.use("/api/bookings", bookings);
app.use("/api/payments", payments);
app.use("/api/users", users);
app.use("/api/analytics", analytics);

// Authentication route
app.get("/api/me", verifyToken, (req, res) => {
  res.json(req.user);
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// Global error handler
app.use((error, req, res, next) => {
  console.error("Server Error:", error.stack || error);

  res.status(error.status || 500).json({
    message: error.status ? error.message : "Something went wrong"
  });
});

export default app;
