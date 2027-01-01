import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin, verifyCustomer } from "../../middleware/verifyRole.js";
import { fail, oid, safe } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("user");
const packages = () => getDB().collection("packages");

router.use(verifyToken);

router.get("/me", async (req, res) => {
  const user = await col().findOne(
    { _id: oid(req.user.id) },
    {
      projection: {
        _id: 1, name: 1, email: 1, image: 1, role: 1, isActive: 1,
        phone: 1, address: 1, businessName: 1, businessDescription: 1, businessImage: 1,
      },
    },
  );
  if (!user) fail(404, "User not found");
  res.json(user);
});

router.patch("/me", async (req, res) => {
  const allowed = ["name", "image", "phone", "address", "businessName", "businessDescription", "businessImage"];
  const set = Object.fromEntries(
    allowed
      .filter((key) => typeof req.body[key] === "string")
      .map((key) => [key, req.body[key].trim().slice(0, 2000)]),
  );
  if (!Object.keys(set).length || set.name === "") fail(400, "Nothing valid to update");

  const result = await col().updateOne({ _id: oid(req.user.id) }, { $set: set });
  if (!result.matchedCount) fail(404, "User not found");
  res.json({ success: true });
});

// Wishlist is customer-only and stores package IDs on the authenticated user document.
router.get("/wishlist", verifyCustomer, async (req, res) => {
  const user = await col().findOne({ _id: oid(req.user.id) }, { projection: { wishlist: 1 } });
  const ids = Array.isArray(user?.wishlist)
    ? user.wishlist.filter((id) => /^[a-f\d]{24}$/i.test(String(id)))
    : [];

  if (!ids.length) return res.json([]);

  const objects = ids.map((id) => oid(id));
  const items = await packages().find({
    _id: { $in: objects },
    isDeleted: false,
    isVisible: true,
    isAvailable: true,
  }).toArray();

  const byId = new Map(items.map((item) => [String(item._id), item]));
  res.json(ids.map((id) => byId.get(String(id))).filter(Boolean));
});

router.patch("/wishlist/:packageId", verifyCustomer, async (req, res) => {
  const packageId = oid(req.params.packageId);
  const packageItem = await packages().findOne({
    _id: packageId,
    isDeleted: false,
    isVisible: true,
    isAvailable: true,
  });
  if (!packageItem) fail(404, "Package is not available");

  const userId = oid(req.user.id);
  const user = await col().findOne({ _id: userId }, { projection: { wishlist: 1 } });
  const current = Array.isArray(user?.wishlist) ? user.wishlist : [];
  const idText = String(packageId);
  const alreadySaved = current.includes(idText);

  await col().updateOne(
    { _id: userId },
    alreadySaved
      ? { $pull: { wishlist: idText } }
      : { $addToSet: { wishlist: idText } },
  );

  res.json({ saved: !alreadySaved });
});

router.get("/", verifyAdmin, async (req, res) => {
  const query = {};
  if (req.query.role) query.role = String(req.query.role);
  if (req.query.search) {
    query.$or = ["name", "email"].map((key) => ({
      [key]: { $regex: safe(req.query.search), $options: "i" },
    }));
  }

  const users = await col().find(query, {
    projection: { _id: 1, name: 1, email: 1, role: 1, isActive: 1, businessName: 1 },
  }).sort({ name: 1 }).toArray();

  res.json(users);
});

router.get("/:id", verifyAdmin, async (req, res) => {
  const user = await col().findOne(
    { _id: oid(req.params.id) },
    {
      projection: {
        _id: 1, name: 1, email: 1, image: 1, role: 1, isActive: 1,
        phone: 1, address: 1, businessName: 1, businessDescription: 1, businessImage: 1, createdAt: 1,
      },
    },
  );
  if (!user) fail(404, "User not found");
  res.json(user);
});

router.patch("/:id", verifyAdmin, async (req, res) => {
  if (req.params.id === req.user.id) fail(400, "You cannot change your own account");

  const set = {};
  if (["customer", "manager", "admin"].includes(req.body.role)) set.role = req.body.role;
  if (typeof req.body.isActive === "boolean") set.isActive = req.body.isActive;
  if (!Object.keys(set).length) fail(400, "Nothing to update");

  const result = await col().updateOne({ _id: oid(req.params.id) }, { $set: set });
  if (!result.matchedCount) fail(404, "User not found");

  // Deactivated/demoted managers' packages stop accepting new public bookings.
  if (set.isActive === false || (set.role && set.role !== "manager")) {
    await packages().updateMany(
      { managerId: req.params.id, isDeleted: false },
      { $set: { isAvailable: false } },
    );
  }

  res.json({ success: true });
});

export default router;
