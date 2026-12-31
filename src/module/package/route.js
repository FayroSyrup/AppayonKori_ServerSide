import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyManager, verifyAdmin } from "../../middleware/verifyRole.js";
import { fail, oid, text, safe } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("packages");

function body(b) {
  const price = Number(b.pricePerPerson);
  const guests = Number(b.minGuests);
  if (!(price > 0) || !Number.isInteger(guests) || guests < 1) fail(400, "Price and guest count must be positive");
  if (!Array.isArray(b.menuItems) || !b.menuItems.length) fail(400, "Add at least one menu item");
  return {
    name: text(b.name, "Name"), description: text(b.description, "Description"),
    category: text(b.category, "Category"), image: text(b.image, "Image"),
    pricePerPerson: price, minGuests: guests, info: String(b.info || ""),
    isAvailable: b.isAvailable !== false,
    menuItems: b.menuItems.map((m) => ({
      name: text(m.name, "Item name"), description: text(m.description, "Item description"),
      category: text(m.category, "Item category"), image: String(m.image || ""),
    })),
  };
}
// manager can only touch own package, admin can touch all
const own = (req) => ({ _id: oid(req.params.id), ...(req.user.role === "admin" ? {} : { managerId: req.user.id }) });
const staff = (req, res, next) => (["manager", "admin"].includes(req.user.role) ? next() : fail(403, "Not allowed"));

router.get("/mine", verifyToken, verifyManager, async (req, res) =>
  res.json(await col().find({ managerId: req.user.id, isDeleted: false }).toArray()));
router.get("/all", verifyToken, verifyAdmin, async (req, res) => {
  const q = { isDeleted: false };
  if (req.query.search) q.name = { $regex: safe(req.query.search), $options: "i" };
  if (req.query.category) q.category = req.query.category;
  res.json(await col().find(q).toArray());
});
router.get("/:id", async (req, res) => {
  const item = await col().findOne({ _id: oid(req.params.id), isDeleted: false, isVisible: true });
  if (!item) fail(404, "Package not found");
  const manager = await getDB().collection("user").findOne(
    { _id: oid(item.managerId) },
    { projection: { _id: 0, name: 1, businessName: 1, businessDescription: 1, businessImage: 1 } });
  res.json({ ...item, manager });
});
router.post("/", verifyToken, verifyManager, async (req, res) =>
  res.status(201).json(await col().insertOne({ ...body(req.body), managerId: req.user.id, managerName: req.user.name, isVisible: true, isDeleted: false, createdAt: new Date() })));
router.put("/:id", verifyToken, staff, async (req, res) => {
  const update = body(req.body);
  if (req.user.role === "admin" && typeof req.body.isVisible === "boolean") update.isVisible = req.body.isVisible;
  const r = await col().updateOne(own(req), { $set: update });
  if (!r.matchedCount) fail(404, "Package not found");
  res.json(r);
});
// soft delete keeps old bookings safe
router.delete("/:id", verifyToken, staff, async (req, res) =>
  res.json(await col().updateOne(own(req), { $set: { isDeleted: true } })));
router.get("/", async (req, res) => {
  const { search, category, min, max, sort } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 9));
  const match = { isDeleted: false, isVisible: true, isAvailable: true };
  if (search) match.name = { $regex: safe(search), $options: "i" };
  if (category) match.category = category;
  if (min || max) match.pricePerPerson = { ...(min && { $gte: Number(min) }), ...(max && { $lte: Number(max) }) };
  const order = sort === "price_asc" ? { pricePerPerson: 1, _id: 1 } : sort === "price_desc" ? { pricePerPerson: -1, _id: 1 } : { createdAt: -1 };
  const [r] = await col().aggregate([{ $match: match }, { $facet: {
    items: [{ $sort: order }, { $skip: (page - 1) * limit }, { $limit: limit }],
    count: [{ $count: "n" }] } }]).toArray();
  const total = r.count[0]?.n || 0;
  res.json({ items: r.items, total, page, pages: Math.ceil(total / limit) });
});
export default router;
