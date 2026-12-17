import express from "express";
import rateLimit from "express-rate-limit";
import {
  getNearbyBloodBanks,
  geocodeLocation,
  reverseGeocodeLocation,
} from "../controllers/nearbyController";

const router = express.Router();
router.use(rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many nearby searches. Please wait a moment and try again." },
}));

router.get("/bloodbanks", getNearbyBloodBanks);
router.get("/geocode", geocodeLocation);
router.get("/reverse-geocode", reverseGeocodeLocation);

export default router;
