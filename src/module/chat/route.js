import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { fail, text } from "../../utils.js";

const router = Router();
const faq = "Send a booking request, the manager accepts or rejects it, no advance payment. Pay the full amount by SSLCommerz only after the event is marked Completed. Cancel only while pending.";

router.post("/", verifyToken, async (req, res) => {
  const message = text(req.body.message, "Message").slice(0, 500);
  const packs = await getDB().collection("packages")
    .find({ isDeleted: false, isVisible: true, isAvailable: true },
      { projection: { _id: 0, name: 1, category: 1, pricePerPerson: 1, minGuests: 1, description: 1, "menuItems.name": 1 } })
    .limit(40).toArray();
  const history = (Array.isArray(req.body.history) ? req.body.history : []).slice(-6)
    .map((m) => ({ role: m.role === "model" ? "model" : "user", parts: [{ text: String(m.text).slice(0, 500) }] }));
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const out = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL,
      contents: [...history, { role: "user", parts: [{ text: message }] }],
      config: { systemInstruction: `You are AppayonKori Assistant. Use only this data. Never invent packages, prices or availability. Total = pricePerPerson x guests.\nPackages: ${JSON.stringify(packs)}\nFAQ: ${faq}` },
    });
    res.json({ reply: out.text });
  } catch (error) {
    console.error(error);
    fail(502, "The assistant is busy, try again");
  }
});
export default router;
