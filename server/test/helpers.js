const nodeTest = require("node:test");
const { Types } = require("mongoose");
const { runAsBusiness } = require("../src/utils/tenant");

// The same as node:test, with everything run as one signed-in business.
function testAsBusiness(businessId = new Types.ObjectId()) {
  const wrap = (action) => () => runAsBusiness(businessId, async () => await action());
  const test = (name, action) => nodeTest(name, wrap(action));
  for (const hook of ["before", "beforeEach", "after"]) test[hook] = (action) => nodeTest[hook](wrap(action));
  return test;
}

module.exports = { testAsBusiness };
