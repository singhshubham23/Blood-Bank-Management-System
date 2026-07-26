import express from "express";
import {
  getNearbyBloodBanks,
  geocodeLocation,
  reverseGeocodeLocation,
} from "../controllers/nearbyController";

const router = express.Router();

router.get("/bloodbanks", getNearbyBloodBanks);
router.get("/geocode", geocodeLocation);
router.get("/reverse-geocode", reverseGeocodeLocation);

export default router;
