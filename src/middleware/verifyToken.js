import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

let jwks;

export async function verifyToken(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Please log in first" });
  }

  const clientUrl = process.env.CLIENT_URL.replace(/\/+$/, "");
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

  // read role from database, so a role change or block works at once
  const user = await getDB()
    .collection("user")
    .findOne({ _id: new ObjectId(payload.sub) });

  if (!user || user.isActive === false) {
    return res.status(403).json({ message: "Account is not active" });
  }

  req.user = { id: payload.sub, name: user.name, email: user.email, role: user.role };
  next();
}