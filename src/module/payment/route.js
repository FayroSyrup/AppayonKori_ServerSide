import { Router } from "express";
import { randomUUID } from "node:crypto";
import SSLCommerzPayment from "sslcommerz-lts";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer, verifyAdmin } from "../../middleware/verifyRole.js";
import { fail, oid } from "../../utils.js";
import { scope } from "../booking/route.js";

const router = Router();
const tx = () => getDB().collection("transactions");
const bookings = () => getDB().collection("bookings");
const gateway = () => new SSLCommerzPayment(process.env.SSLCOMMERZ_STORE_ID, process.env.SSLCOMMERZ_STORE_PASS, process.env.SSLCOMMERZ_IS_LIVE === "true");

router.post("/init/:id", verifyToken, verifyCustomer, async (req, res) => {
  const b = await bookings().findOne({ _id: oid(req.params.id), customerId: req.user.id, status: "completed", paymentStatus: { $ne: "paid" } });
  if (!b) fail(400, "Booking is not ready for payment");
  const tranId = `AK-${randomUUID().slice(0, 18)}`;
  await tx().insertOne({ tranId, bookingId: String(b._id), customerId: b.customerId, customerName: b.customerName,
    managerId: b.managerId, managerName: b.managerName, amount: b.total, method: "SSLCommerz", status: "pending", createdAt: new Date() });
  const url = `${process.env.SERVER_URL}/api/payments`;
  const out = await gateway().init({
    total_amount: b.total, currency: "BDT", tran_id: tranId,
    success_url: `${url}/success`, fail_url: `${url}/fail`, cancel_url: `${url}/fail`, ipn_url: `${url}/ipn`,
    shipping_method: "NO", product_name: b.packageName, product_category: "Catering", product_profile: "general",
    cus_name: req.user.name, cus_email: req.user.email, cus_add1: b.location, cus_city: "Dhaka",
    cus_postcode: "1000", cus_country: "Bangladesh", cus_phone: b.phone,
  });
  if (!out?.GatewayPageURL) fail(502, "Payment gateway did not respond");
  res.json({ url: out.GatewayPageURL });
});

// never trust the callback body, ask sslcommerz again
async function confirm(body) {
  if (!body.val_id) return false;
  const v = await gateway().validate({ val_id: body.val_id });
  if (!["VALID", "VALIDATED"].includes(v.status)) return false;
  const t = await tx().findOne({ tranId: v.tran_id });
  if (!t || Number(v.amount) !== t.amount || v.currency_type !== "BDT") return false;
  if (t.status === "success") return true;
  const r = await bookings().updateOne({ _id: oid(t.bookingId), paymentStatus: { $ne: "paid" } }, { $set: { paymentStatus: "paid", paidAt: new Date() } });
  // the ipn and success calls can arrive together
  await tx().updateOne({ tranId: t.tranId, status: { $ne: "success" } }, { $set: { status: r.modifiedCount ? "success" : "duplicate", paidAt: new Date() } });
  return true;
}
router.post("/success", async (req, res) => res.redirect(303, `${process.env.CLIENT_URL}/payment/${(await confirm(req.body)) ? "success" : "fail"}`));
router.post("/ipn", async (req, res) => res.json({ ok: await confirm(req.body) }));
router.post("/fail", async (req, res) => {
  await tx().updateOne({ tranId: String(req.body.tran_id), status: "pending" }, { $set: { status: "failed" } });
  res.redirect(303, `${process.env.CLIENT_URL}/payment/fail`);
});
router.get("/", verifyToken, async (req, res) => res.json(await tx().find(scope(req.user)).sort({ createdAt: -1 }).toArray()));
router.patch("/:id/refunded", verifyToken, verifyAdmin, async (req, res) =>
  res.json(await tx().updateOne({ _id: oid(req.params.id), status: { $in: ["success", "duplicate"] } }, { $set: { status: "refunded" } })));
export default router;
