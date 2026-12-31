import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import { oid, text } from "../../utils.js";

const router = Router();
const col = () => getDB().collection("categories");
const body = (b) => ({ name: text(b.name, "Name"), description: text(b.description, "Description"), image: text(b.image, "Image") });

router.get("/", async (req, res) => res.json(await col().find().toArray()));
router.post("/", verifyToken, verifyAdmin, async (req, res) => res.status(201).json(await col().insertOne(body(req.body))));
router.put("/:id", verifyToken, verifyAdmin, async (req, res) => res.json(await col().updateOne({ _id: oid(req.params.id) }, { $set: body(req.body) })));
router.delete("/:id", verifyToken, verifyAdmin, async (req, res) => res.json(await col().deleteOne({ _id: oid(req.params.id) })));
export default router;
