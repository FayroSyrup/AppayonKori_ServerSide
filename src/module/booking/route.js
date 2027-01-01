import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer, verifyManager, verifyAdmin } from "../../middleware/verifyRole.js";
import { amount, fail, oid, text, safe } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("bookings");

export const scope = (user) => (
  user.role === "admin" ? {} :
  user.role === "manager" ? { managerId: user.id } :
  { customerId: user.id }
);

router.use(verifyToken);

router.post("/", verifyCustomer, async (req, res) => {
  const body = req.body || {};
  const packageItem = await getDB().collection("packages").findOne({
    _id: oid(body.packageId),
    isDeleted: false,
    isVisible: true,
    isAvailable: true,
  });
  if (!packageItem) fail(404, "Package not available");

  const manager = await getDB().collection("user").findOne({
    _id: oid(packageItem.managerId),
    role: "manager",
    isActive: { $ne: false },
  });
  if (!manager) fail(404, "This catering partner is not currently accepting bookings");

  const guests = Number(body.guests);
  if (!Number.isSafeInteger(guests) || guests < packageItem.minGuests || guests > 5000) {
    fail(400, `Guest count must be between ${packageItem.minGuests} and 5000`);
  }

  const eventDate = new Date(body.eventDate);
  if (Number.isNaN(eventDate.getTime()) || eventDate <= new Date()) {
    fail(400, "Event date must be a valid future date");
  }

  const total = amount(Number(packageItem.pricePerPerson) * guests, "Booking total");

  const booking = {
    packageId: String(packageItem._id),
    packageName: packageItem.name,
    menuItems: packageItem.menuItems,
    pricePerPerson: packageItem.pricePerPerson,
    guests,
    total,
    customerId: req.user.id,
    customerName: req.user.name,
    managerId: String(manager._id),
    managerName: manager.name,
    eventType: text(body.eventType, "Event type"),
    eventDate,
    location: text(body.location, "Location"),
    phone: text(body.phone, "Phone"),
    note: String(body.note || "").slice(0, 2000),
    status: "pending",
    paymentStatus: "pending",
    createdAt: new Date(),
  };

  res.status(201).json(await col().insertOne(booking));
});

router.get("/", async (req, res) => {
  const query = scope(req.user);
  const { status, paymentStatus, managerId, date, search } = req.query;
  if (status) query.status = String(status);
  if (paymentStatus) query.paymentStatus = String(paymentStatus);
  if (managerId && req.user.role === "admin") query.managerId = String(managerId);

  if (date) {
    const start = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) fail(400, "Invalid date filter");
    query.eventDate = { $gte: start, $lt: new Date(start.getTime() + 86400000) };
  }
  if (search) query.customerName = { $regex: safe(search), $options: "i" };

  res.json(await col().find(query).sort({ createdAt: -1 }).toArray());
});

router.get("/:id", async (req, res) => {
  const item = await col().findOne({ _id: oid(req.params.id), ...scope(req.user) });
  if (!item) fail(404, "Booking not found");
  res.json(item);
});

const next = {
  pending: ["confirmed", "rejected"],
  confirmed: ["preparation"],
  preparation: ["in_progress"],
  in_progress: ["completed"],
};
const change = async (filter, set, res) => {
  const result = await col().updateOne(filter, { $set: set });
  if (!result.matchedCount) fail(400, "This action is not allowed now");
  res.json({ success: true });
};

router.patch("/:id/status", verifyManager, async (req, res) => {
  const to = String(req.body.status || "");
  const from = Object.keys(next).filter((status) => next[status].includes(to));
  if (!from.length) fail(400, "Invalid booking status transition");
  await change(
    { _id: oid(req.params.id), managerId: req.user.id, status: { $in: from } },
    { status: to, updatedAt: new Date() },
    res,
  );
});

router.patch("/:id/cancel", verifyCustomer, (req, res) =>
  change(
    { _id: oid(req.params.id), customerId: req.user.id, status: "pending" },
    { status: "cancelled", updatedAt: new Date() },
    res,
  ));

router.patch("/:id/report", verifyCustomer, (req, res) =>
  change(
    { _id: oid(req.params.id), customerId: req.user.id },
    { issue: text(req.body.issue, "Issue"), updatedAt: new Date() },
    res,
  ));

router.patch("/:id/moderate", verifyAdmin, (req, res) =>
  change(
    { _id: oid(req.params.id), paymentStatus: { $ne: "paid" } },
    { status: "cancelled", adminNote: text(req.body.note, "Note"), updatedAt: new Date() },
    res,
  ));

router.patch("/:id/review", verifyCustomer, (req, res) => {
  const rating = Number(req.body.rating);
  if (![1, 2, 3, 4, 5].includes(rating)) fail(400, "Rating must be 1 to 5");
  return change(
    { _id: oid(req.params.id), customerId: req.user.id, paymentStatus: "paid" },
    { review: { rating, comment: text(req.body.comment, "Comment") }, updatedAt: new Date() },
    res,
  );
});

export default router;
