import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import { fail, oid, safe } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("user");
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
  const allowed = [
    "name", "image", "phone", "address",
    "businessName", "businessDescription", "businessImage",
  ];
  const set = Object.fromEntries(
    allowed
      .filter((key) => typeof req.body[key] === "string")
      .map((key) => [key, req.body[key].trim()]),
  );
  if (!Object.keys(set).length || set.name === "") fail(400, "Nothing valid to update");
  const result = await col().updateOne({ _id: oid(req.user.id) }, { $set: set });
  if (!result.matchedCount) fail(404, "User not found");
  res.json({ success: true });
});

router.get("/", verifyAdmin, async (req, res) => {
  const q = {};
  if (req.query.role) q.role = String(req.query.role);
  if (req.query.search) {
    q.$or = ["name", "email"].map((key) => ({
      [key]: { $regex: safe(req.query.search), $options: "i" },
    }));
  }
  const users = await col().find(q, {
    projection: { _id: 1, name: 1, email: 1, role: 1, isActive: 1, businessName: 1 },
  }).sort({ name: 1 }).toArray();
  res.json(users);
});

router.patch("/:id", verifyAdmin, async (req, res) => {
  if (req.params.id === req.user.id) fail(400, "You cannot change your own account");
  const set = {};
  if (["customer", "manager", "admin"].includes(req.body.role)) set.role = req.body.role;
  if (typeof req.body.isActive === "boolean") set.isActive = req.body.isActive;
  if (!Object.keys(set).length) fail(400, "Nothing to update");
  const result = await col().updateOne({ _id: oid(req.params.id) }, { $set: set });
  if (!result.matchedCount) fail(404, "User not found");
  res.json({ success: true });
});

export default router;
