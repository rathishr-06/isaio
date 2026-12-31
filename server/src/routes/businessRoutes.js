const express = require("express");
const Business = require("../models/Business");
const { MODULES, OPTIONAL, describeTypes, modulesFor } = require("../config/businessTypes");
const { validBusiness } = require("../services/membershipService");
const { AuthError } = require("../utils/authRules");

// The open business's own settings, for its owner
const router = express.Router();

const describe = (business) => {
  const modules = modulesFor(business);
  return {
    business: { id: String(business._id), name: business.name, type: business.type, modules },
    options: OPTIONAL.map((id) => {
      const current = modules.find((module) => module.id === id);
      return { id, label: current?.label || MODULES[id].label, on: Boolean(current) };
    }),
  };
};

router.get("/", (req, res) => {
  res.json({ success: true, data: { ...describe(req.auth.business), types: describeTypes() } });
});

const save = (read) => async (req, res) => {
  try {
    const change = read(req.body, req.auth.business);
    const business = await Business.findByIdAndUpdate(req.auth.business._id, change, { returnDocument: "after", runValidators: true }).lean();
    res.json({ success: true, data: describe(business) });
  } catch (error) {
    if (error instanceof AuthError) return res.status(error.status).json({ success: false, message: error.message });
    console.error("Saving business failed:", error.message);
    res.status(500).json({ success: false, message: "Could not save your business details" });
  }
};

// A new type brings its own set of modules. Records are never removed.
router.put("/", save((body, { type }) => {
  const details = validBusiness(body);
  return { ...details, ...(details.type !== type && { moduleChoices: {} }) };
}));

router.patch("/modules", save((body) => {
  const { id, on } = body || {};
  if (!OPTIONAL.includes(id) || typeof on !== "boolean") throw new AuthError(400, "Choose a module to switch on or off");
  return { [`moduleChoices.${id}`]: on };
}));

module.exports = router;
