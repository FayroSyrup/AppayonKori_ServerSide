import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

let jwks;

export async function verifyToken(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Please log in first" });
  }

  const clientUrl = process.env.CLIENT_URL?.replace(/\/+$/, "");
  if (!clientUrl) {
    return res.status(500).json({ message: "Authentication server URL is not configured" });
  }
  jwks ??= createRemoteJWKSet(new URL(`${clientUrl}/api/auth/jwks`));

  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: clientUrl,
      audience: clientUrl,
    }));
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  // The MongoDB adapter stores user IDs as ObjectIds by default.
  if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
    return res.status(403).json({ message: "Invalid account identifier" });
  }

  // Read role from the database so role changes and account blocks apply immediately.
  const user = await getDB()
    .collection("user")
    .findOne({ _id: new ObjectId(payload.sub) });

  if (!user || user.isActive === false) {
    return res.status(403).json({ message: "Account is not active" });
  }

  req.user = { id: payload.sub, name: user.name, email: user.email, role: user.role };
  next();
}
