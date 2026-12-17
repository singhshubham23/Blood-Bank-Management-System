import express from "express";
import rateLimit from "express-rate-limit";
import {
  geocodeLocation,
  getFacilityDetails,
  getNearbyBloodBanks,
  reverseGeocodeLocation,
} from "../controllers/nearbyController";

const router = express.Router();

router.use(rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many place searches. Please wait a moment and try again." },
}));

router.get("/search", geocodeLocation);
router.get("/nearby", getNearbyBloodBanks);
router.get("/details/:id", getFacilityDetails);
router.get("/reverse-geocode", reverseGeocodeLocation);

export default router;
