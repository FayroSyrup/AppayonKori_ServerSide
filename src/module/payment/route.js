import { Router } from "express";
import { randomUUID } from "node:crypto";
import SSLCommerzPayment from "sslcommerz-lts";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer } from "../../middleware/verifyRole.js";
import { amount, fail, oid, safe } from "../../utils.js";
import { scope } from "../booking/route.js";

const router = Router();
const tx = () => getDB().collection("transactions");
const bookings = () => getDB().collection("bookings");

function paymentSettings() {
  const required = ["SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASS", "CLIENT_URL", "SERVER_URL"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) fail(503, `Online payment is not configured: ${missing.join(", ")}`);

  const clientUrl = process.env.CLIENT_URL.replace(/\/+$/, "");
  const serverUrl = process.env.SERVER_URL.replace(/\/+$/, "");
  try {
    if (new URL(clientUrl).protocol !== "https:" || new URL(serverUrl).protocol !== "https:") {
      fail(503, "Payment callback URLs must use HTTPS");
    }
  } catch (error) {
    if (error.status) throw error;
    fail(503, "CLIENT_URL and SERVER_URL must be valid HTTPS URLs");
  }
  return { clientUrl, serverUrl };
}

const gateway = () => new SSLCommerzPayment(
  process.env.SSLCOMMERZ_STORE_ID,
  process.env.SSLCOMMERZ_STORE_PASS,
  process.env.SSLCOMMERZ_IS_LIVE === "true",
);

router.post("/init/:id", verifyToken, verifyCustomer, async (req, res) => {
  const { serverUrl } = paymentSettings();
  const booking = await bookings().findOne({
    _id: oid(req.params.id),
    customerId: req.user.id,
    status: "completed",
    paymentStatus: { $ne: "paid" },
  });
  if (!booking) fail(400, "Booking is not ready for payment");

  const paymentAmount = amount(booking.total, "Booking amount");
  if (paymentAmount < 10 || paymentAmount > 500000) {
    fail(400, "The booking amount must be between 10 and 500000 BDT for SSLCommerz");
  }

  const tranId = `AK-${randomUUID().replaceAll("-", "").slice(0, 24)}`;
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 30 * 60 * 1000);

  // An atomic lock prevents a second payment session for the same booking.
  const reservation = await bookings().updateOne(
    {
      _id: booking._id,
      customerId: req.user.id,
      status: "completed",
      paymentStatus: { $ne: "paid" },
      $or: [
        { paymentLockAt: { $exists: false } },
        { paymentLockAt: null },
        { paymentLockAt: { $lt: staleBefore } },
      ],
    },
    { $set: { paymentLock: tranId, paymentLockAt: now } },
  );
  if (!reservation.modifiedCount) {
    fail(409, "A payment attempt is already in progress for this booking. Please wait before retrying.");
  }

  try {
    await tx().insertOne({
      tranId,
      bookingId: String(booking._id),
      customerId: booking.customerId,
      customerName: booking.customerName,
      managerId: booking.managerId,
      managerName: booking.managerName,
      amount: paymentAmount,
      currency: "BDT",
      method: "SSLCommerz",
      status: "pending",
      createdAt: now,
    });

    const callbackBase = `${serverUrl}/api/payments`;
    const result = await gateway().init({
      total_amount: paymentAmount,
      currency: "BDT",
      tran_id: tranId,
      success_url: `${callbackBase}/success`,
      fail_url: `${callbackBase}/fail`,
      cancel_url: `${callbackBase}/fail`,
      ipn_url: `${callbackBase}/ipn`,
      shipping_method: "NO",
      product_name: booking.packageName,
      product_category: "Catering",
      product_profile: "general",
      cus_name: req.user.name,
      cus_email: req.user.email,
      cus_add1: booking.location,
      cus_city: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      cus_phone: booking.phone,
    });

    if (!result?.GatewayPageURL) throw new Error("Payment gateway did not return a checkout URL");
    res.json({ url: result.GatewayPageURL, tranId });
  } catch (error) {
    await tx().updateOne(
      { tranId, status: "pending" },
      { $set: { status: "failed", failureReason: "Gateway initialization failed", updatedAt: new Date() } },
    );
    await bookings().updateOne(
      { _id: booking._id, paymentLock: tranId, paymentStatus: { $ne: "paid" } },
      { $unset: { paymentLock: "", paymentLockAt: "" } },
    );
    if (error.status) throw error;
    console.error("SSLCommerz initialization failed:", error.message);
    fail(502, "Could not start the payment session. Please try again.");
  }
});

async function validateAndRecord(body) {
  if (!body?.val_id || !body?.tran_id) return "failed";

  let validation;
  try {
    validation = await gateway().validate({ val_id: String(body.val_id) });
  } catch (error) {
    console.error("SSLCommerz validation request failed:", error.message);
    return "failed";
  }
  if (!["VALID", "VALIDATED"].includes(validation?.status)) return "failed";

  const tranId = String(validation.tran_id || "");
  const transaction = await tx().findOne({ tranId });
  if (!transaction) return "failed";
  if (transaction.status === "success") return "success";

  const paidAmount = Math.round(Number(validation.amount) * 100) / 100;
  if (paidAmount !== transaction.amount || validation.currency_type !== "BDT") return "failed";

  const result = await bookings().updateOne(
    {
      _id: oid(transaction.bookingId),
      status: "completed",
      paymentStatus: { $ne: "paid" },
      paymentLock: transaction.tranId,
    },
    {
      $set: {
        paymentStatus: "paid",
        paidAt: new Date(),
        paidTransactionId: transaction.tranId,
      },
      $unset: { paymentLock: "", paymentLockAt: "" },
    },
  );

  if (result.modifiedCount === 1) {
    await tx().updateOne(
      { tranId: transaction.tranId, status: "pending" },
      { $set: { status: "success", valId: String(body.val_id), paidAt: new Date(), updatedAt: new Date() } },
    );
    return "success";
  }

  // The same callback can arrive through Success and IPN. Treat repeats idempotently.
  const currentBooking = await bookings().findOne(
    { _id: oid(transaction.bookingId) },
    { projection: { paymentStatus: 1, paidTransactionId: 1 } },
  );

  if (currentBooking?.paymentStatus === "paid" && currentBooking.paidTransactionId === transaction.tranId) {
    await tx().updateOne(
      { tranId: transaction.tranId },
      { $set: { status: "success", valId: String(body.val_id), paidAt: new Date() } },
    );
    return "success";
  }

  if (currentBooking?.paymentStatus === "paid") {
    await tx().updateOne(
      { tranId: transaction.tranId, status: "pending" },
      { $set: { status: "duplicate", valId: String(body.val_id), updatedAt: new Date() } },
    );
    return "duplicate";
  }

  return "failed";
}

router.post("/success", async (req, res) => {
  const { clientUrl } = paymentSettings();
  const result = await validateAndRecord(req.body);
  res.redirect(303, `${clientUrl}/payment/${result}`);
});

router.post("/ipn", async (req, res) => {
  const result = await validateAndRecord(req.body);
  res.json({ ok: result === "success", status: result });
});

router.post("/fail", async (req, res) => {
  const { clientUrl } = paymentSettings();
  const tranId = String(req.body?.tran_id || "");
  if (tranId) {
    const transaction = await tx().findOne({ tranId });
    await tx().updateOne(
      { tranId, status: "pending" },
      { $set: { status: "failed", updatedAt: new Date() } },
    );
    if (transaction) {
      await bookings().updateOne(
        { _id: oid(transaction.bookingId), paymentLock: tranId, paymentStatus: { $ne: "paid" } },
        { $unset: { paymentLock: "", paymentLockAt: "" } },
      );
    }
  }
  res.redirect(303, `${clientUrl}/payment/fail`);
});

router.get("/", verifyToken, async (req, res) => {
  const query = scope(req.user);
  const { status, search, managerId, date, id } = req.query;

  if (status) query.status = String(status);
  if (id) query._id = oid(id);
  if (managerId && req.user.role === "admin") query.managerId = String(managerId);

  if (search) {
    const escaped = safe(search);
    query.$or = ["tranId", "customerName", "managerName"].map((key) => ({
      [key]: { $regex: escaped, $options: "i" },
    }));
  }

  if (date) {
    const start = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) fail(400, "Invalid date filter");
    query.createdAt = { $gte: start, $lt: new Date(start.getTime() + 86400000) };
  }

  res.json(await tx().find(query).sort({ createdAt: -1 }).toArray());
});

export default router;
