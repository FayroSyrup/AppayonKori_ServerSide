import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { scope } from "../booking/route.js";

const router = Router();
router.get("/", verifyToken, async (req, res) => {
  const db = getDB();
  const paid = { $match: { paymentStatus: "paid" } };
  const [r] = await db.collection("bookings").aggregate([{ $match: scope(req.user) }, { $facet: {
    total: [{ $count: "n" }],
    statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
    revenue: [paid, { $group: { _id: null, amount: { $sum: "$total" }, transactions: { $sum: 1 } } }],
    monthly: [paid, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } }, amount: { $sum: "$total" } } }, { $sort: { _id: 1 } }],
    popular: [{ $group: { _id: "$packageName", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 5 }],
    awaiting: [{ $match: { status: "completed", paymentStatus: { $ne: "paid" } } }, { $sort: { eventDate: -1 } }],
    perManager: [{ $group: { _id: "$managerName", count: { $sum: 1 } } }],
  } }]).toArray();
  const extra = {};
  if (req.user.role === "admin") {
    extra.users = await db.collection("user").aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray();
  }
  if (req.user.role !== "customer") {
    extra.packages = await db.collection("packages").countDocuments({ ...scope(req.user), isDeleted: false });
  }
  res.json({ ...r, ...extra });
});
export default router;
