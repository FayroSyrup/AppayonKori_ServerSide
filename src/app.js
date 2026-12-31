import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import { verifyToken } from "./middleware/verifyToken.js";
import categories from "./module/category/route.js";
import packages from "./module/package/route.js";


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
  await connectDB();
  next();
});

// Module routes
app.use("/api/categories", categories);
app.use("/api/packages", packages);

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
  console.error(error);

  res.status(error.status || 500).json({
    message: error.status ? error.message : "Something went wrong"
  });
});

export default app;
