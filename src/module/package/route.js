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
  if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(guests) || guests < 1) {
    fail(400, "Price and minimum guest count must be positive valid numbers");
  }
  if (!Array.isArray(b.menuItems) || !b.menuItems.length) fail(400, "Add at least one menu item");

  return {
    name: text(b.name, "Name"),
    description: text(b.description, "Description"),
    category: text(b.category, "Category"),
    image: text(b.image, "Image"),
    pricePerPerson: price,
    minGuests: guests,
    info: String(b.info || "").slice(0, 2000),
    isAvailable: b.isAvailable !== false,
    menuItems: b.menuItems.map((item) => ({
      name: text(item.name, "Item name"),
      description: text(item.description, "Item description"),
      category: text(item.category, "Item category"),
      image: String(item.image || ""),
    })),
  };
}

const own = (req) => ({
  _id: oid(req.params.id),
  ...(req.user.role === "admin" ? {} : { managerId: req.user.id }),
});
const staff = (req, res, next) => (
  ["manager", "admin"].includes(req.user.role) ? next() : fail(403, "Not allowed")
);

router.get("/mine", verifyToken, verifyManager, async (req, res) =>
  res.json(await col().find({ managerId: req.user.id, isDeleted: false }).sort({ createdAt: -1 }).toArray()));

router.get("/all", verifyToken, verifyAdmin, async (req, res) => {
  const query = { isDeleted: false };
  if (req.query.search) query.name = { $regex: safe(req.query.search), $options: "i" };
  if (req.query.category) query.category = String(req.query.category);
  res.json(await col().find(query).sort({ createdAt: -1 }).toArray());
});

router.get("/:id", async (req, res) => {
  const item = await col().findOne({
    _id: oid(req.params.id),
    isDeleted: false,
    isVisible: true,
    isAvailable: true,
  });
  if (!item) fail(404, "Package not found");

  const manager = await getDB().collection("user").findOne(
    { _id: oid(item.managerId), role: "manager", isActive: { $ne: false } },
    { projection: { _id: 0, name: 1, businessName: 1, businessDescription: 1, businessImage: 1 } },
  );
  if (!manager) fail(404, "Package not found");

  res.json({ ...item, manager });
});

router.post("/", verifyToken, verifyManager, async (req, res) =>
  res.status(201).json(await col().insertOne({
    ...body(req.body),
    managerId: req.user.id,
    managerName: req.user.name,
    isVisible: true,
    isDeleted: false,
    createdAt: new Date(),
  })));

router.put("/:id", verifyToken, staff, async (req, res) => {
  const update = body(req.body);
  if (req.user.role === "admin" && typeof req.body.isVisible === "boolean") update.isVisible = req.body.isVisible;
  const result = await col().updateOne(own(req), { $set: update });
  if (!result.matchedCount) fail(404, "Package not found");
  res.json(result);
});

// Soft delete preserves package snapshots in existing bookings.
router.delete("/:id", verifyToken, staff, async (req, res) => {
  const result = await col().updateOne(own(req), { $set: { isDeleted: true, isAvailable: false } });
  if (!result.matchedCount) fail(404, "Package not found");
  res.json({ success: true });
});

router.get("/", async (req, res) => {
  const { search, category, min, max, sort } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 9));
  const match = { isDeleted: false, isVisible: true, isAvailable: true };

  if (search) match.name = { $regex: safe(search), $options: "i" };
  if (category) match.category = String(category);

  if (min || max) {
    const minimum = min === undefined || min === "" ? undefined : Number(min);
    const maximum = max === undefined || max === "" ? undefined : Number(max);
    if ((minimum !== undefined && (!Number.isFinite(minimum) || minimum < 0)) ||
        (maximum !== undefined && (!Number.isFinite(maximum) || maximum < 0)) ||
        (minimum !== undefined && maximum !== undefined && minimum > maximum)) {
      fail(400, "Invalid price range");
    }
    match.pricePerPerson = {
      ...(minimum !== undefined && { $gte: minimum }),
      ...(maximum !== undefined && { $lte: maximum }),
    };
  }

  // Do not expose packages managed by a disabled account or a user whose manager role was removed.
  const activeManagers = await getDB().collection("user").find(
    { role: "manager", isActive: { $ne: false } },
    { projection: { _id: 1 } },
  ).toArray();
  match.managerId = { $in: activeManagers.map((manager) => String(manager._id)) };

  const order = sort === "price_asc"
    ? { pricePerPerson: 1, _id: 1 }
    : sort === "price_desc"
      ? { pricePerPerson: -1, _id: 1 }
      : { createdAt: -1 };

  const [result] = await col().aggregate([
    { $match: match },
    { $facet: {
      items: [{ $sort: order }, { $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "n" }],
    } },
  ]).toArray();

  const total = result.count[0]?.n || 0;
  res.json({ items: result.items, total, page, pages: Math.ceil(total / limit) });
});

export default router;
