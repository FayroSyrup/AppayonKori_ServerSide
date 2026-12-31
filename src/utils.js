import { ObjectId } from "mongodb";
export const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export const oid = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : fail(400, "Invalid id"));
export const text = (v, name) => (typeof v === "string" && v.trim() ? v.trim() : fail(400, `${name} is required`));
export const safe = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
