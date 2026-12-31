import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyManager,
  verifyAdmin
} from "../../middleware/verifyRole.js";
import { fail, oid, text, safe } from "../../utils.js";