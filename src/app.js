import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import { verifyToken } from "./middleware/verifyToken.js";

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
// sslcommerz sends form data back
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => res.send("AppayonKori server is running"));

app.use(async (req, res, next) => {
  await connectDB();
  next();
});

// module routes will go here
app.get("/api/me", verifyToken, (req, res) => res.json(req.user));

app.use((req, res) => res.status(404).json({ message: "Route not found" }));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ message: "Something went wrong" });
});

export default app;