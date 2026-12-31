import "dotenv/config";
import { connectDB } from "./src/config/db.js";

const db = await connectDB();
const users = db.collection("user");
const admin = await users.findOne({ email: "admin@appayonkori.com" });
if (!admin) throw new Error("Register admin@appayonkori.com first, then rerun the seed script");

const manager = await users.findOne({ email: "manager@appayonkori.com" });
if (!manager) throw new Error("Register manager@appayonkori.com first, then rerun the seed script");

await users.updateOne({ _id: admin._id }, { $set: { role: "admin", isActive: true } });
await users.updateOne({ _id: manager._id }, { $set: { role: "manager", isActive: true, businessName: "Kori Kitchen" } });

const image = "https://images.unsplash.com/photo-1555244162-803834f70033?w=800";
const rows = [["Royal Wedding Feast", "Wedding", 850, 100], ["Office Lunch Box", "Corporate", 320, 20], ["Birthday Party Pack", "Birthday", 450, 25],
  ["Rooftop BBQ", "Outdoor", 600, 30], ["Family Dawat", "Family", 500, 15], ["Gaye Holud Platter", "Wedding", 550, 50]];
for (const [name, category, pricePerPerson, minGuests] of rows) {
  await db.collection("packages").updateOne({ name }, { $setOnInsert: {
    name, category, pricePerPerson, minGuests, image, info: "", description: `${name} cooked fresh for your guests.`,
    menuItems: [{ name: "Chicken Roast", description: "Home style roast", category: "Main Course", image: "" }, { name: "Plain Polao", description: "Fragrant rice", category: "Main Course", image: "" }],
    managerId: String(manager._id), managerName: manager.name, isAvailable: true, isVisible: true, isDeleted: false, createdAt: new Date() } }, { upsert: true });
  await db.collection("categories").updateOne({ name: category }, { $setOnInsert: { name: category, description: `${category} catering`, image } }, { upsert: true });
}
console.log("Seed done: admin/operator roles and six sample packages are ready.");
process.exit(0);
