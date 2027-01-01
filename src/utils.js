import { ObjectId } from "mongodb";

export const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

export const oid = (id) => (
  ObjectId.isValid(id) ? new ObjectId(id) : fail(400, "Invalid id")
);

export const text = (value, name) => (
  typeof value === "string" && value.trim()
    ? value.trim()
    : fail(400, `${name} is required`)
);

export const safe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const amount = (value, name = "Amount") => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) fail(400, `${name} must be a positive number`);
  return Math.round(number * 100) / 100;
};
