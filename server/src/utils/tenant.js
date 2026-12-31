const { AsyncLocalStorage } = require("node:async_hooks");
const mongoose = require("mongoose");

// Remembers which business the current request belongs to, so no query has to pass it around.
const storage = new AsyncLocalStorage();

const runAsBusiness = (businessId, action) => storage.run(new mongoose.Types.ObjectId(String(businessId)), action);

function currentBusiness() {
  const id = storage.getStore();
  // Failing is safer than reading every business's records.
  if (!id) throw new Error("This query has no business to belong to");
  return id;
}

const QUERIES = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndReplace",
  "findOneAndDelete",
  "countDocuments",
  "distinct",
  "updateOne",
  "updateMany",
  "replaceOne",
  "deleteOne",
  "deleteMany",
];

// Added to every business record: reads and changes only touch the signed-in business,
// and new records are always saved to it, whatever the request says.
function belongsToBusiness(schema) {
  schema.add({ business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true, index: true } });

  schema.pre(QUERIES, function () {
    this.and([{ business: currentBusiness() }]);
  });
  schema.pre("aggregate", function () {
    this.pipeline().unshift({ $match: { business: currentBusiness() } });
  });
  schema.pre("validate", function () {
    if (this.isNew) this.business = currentBusiness();
    else if (this.isModified("business")) throw new Error("A record can't move to another business");
  });
  // These skip the checks above, so they are not available.
  schema.pre(["insertMany", "bulkWrite", "estimatedDocumentCount"], function () {
    throw new Error("Not available for business records");
  });
}

module.exports = { runAsBusiness, currentBusiness, belongsToBusiness };
