import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer, verifyManager, verifyAdmin } from "../../middleware/verifyRole.js";
import { fail, oid, text, safe } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("bookings");
export const scope = (u) => (u.role === "admin" ? {} : u.role === "manager" ? { managerId: u.id } : { customerId: u.id });
router.use(verifyToken);

router.post("/", verifyCustomer, async (req, res) => {
  const b = req.body;
  const pack = await getDB().collection("packages").findOne({ _id: oid(b.packageId), isDeleted: false, isVisible: true, isAvailable: true });
  if (!pack) fail(404, "Package not available");
  const guests = Number(b.guests);
  const date = new Date(b.eventDate);
  if (!Number.isInteger(guests) || guests < pack.minGuests) fail(400, `Minimum ${pack.minGuests} guests`);
  if (!(date > new Date())) fail(400, "Event date must be in the future");
  res.status(201).json(await col().insertOne({
    packageId: b.packageId, packageName: pack.name, menuItems: pack.menuItems,
    pricePerPerson: pack.pricePerPerson, guests, total: pack.pricePerPerson * guests,
    customerId: req.user.id, customerName: req.user.name, managerId: pack.managerId, managerName: pack.managerName,
    eventType: text(b.eventType, "Event type"), eventDate: date, location: text(b.location, "Location"),
    phone: text(b.phone, "Phone"), note: String(b.note || ""),
    status: "pending", paymentStatus: "pending", createdAt: new Date(),
  }));
});

router.get("/", async (req, res) => {
  const q = scope(req.user);
  const { status, paymentStatus, managerId, date, search } = req.query;
  if (status) q.status = String(status);
  if (paymentStatus) q.paymentStatus = String(paymentStatus);
  if (managerId && req.user.role === "admin") q.managerId = String(managerId);
  if (date) q.eventDate = { $gte: new Date(date), $lt: new Date(new Date(date).getTime() + 86400000) };
  if (search) q.customerName = { $regex: safe(search), $options: "i" };
  res.json(await col().find(q).sort({ createdAt: -1 }).toArray());
});

router.get("/:id", async (req, res) => {
  const item = await col().findOne({ _id: oid(req.params.id), ...scope(req.user) });
  if (!item) fail(404, "Booking not found");
  res.json(item);
});
const next = { pending: ["confirmed", "rejected"], confirmed: ["preparation"], preparation: ["in_progress"], in_progress: ["completed"] };
const change = async (filter, set, res) => {
  const r = await col().updateOne(filter, { $set: set });
  if (!r.matchedCount) fail(400, "This action is not allowed now");
  res.json({ success: true });
};
router.patch("/:id/status", verifyManager, async (req, res) => {
  const to = req.body.status;
  const from = Object.keys(next).filter((s) => next[s].includes(to));
  await change({ _id: oid(req.params.id), managerId: req.user.id, status: { $in: from } }, { status: to }, res);
});
router.patch("/:id/cancel", verifyCustomer, (req, res) =>
  change({ _id: oid(req.params.id), customerId: req.user.id, status: "pending" }, { status: "cancelled" }, res));
router.patch("/:id/report", verifyCustomer, (req, res) =>
  change({ _id: oid(req.params.id), customerId: req.user.id }, { issue: text(req.body.issue, "Issue") }, res));
router.patch("/:id/moderate", verifyAdmin, (req, res) =>
  change({ _id: oid(req.params.id), paymentStatus: { $ne: "paid" } }, { status: "cancelled", adminNote: text(req.body.note, "Note") }, res));
router.patch("/:id/review", verifyCustomer, (req, res) => {
  const rating = Number(req.body.rating);
  if (![1, 2, 3, 4, 5].includes(rating)) fail(400, "Rating must be 1 to 5");
  return change({ _id: oid(req.params.id), customerId: req.user.id, paymentStatus: "paid" },
    { review: { rating, comment: text(req.body.comment, "Comment") } }, res);
});
export default router;
