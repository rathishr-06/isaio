// For an owner who forgot their password. Run on the computer that hosts the app:
//   npm run reset-password -- owner@example.com
require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../src/models/User");
const { giveStarterPassword } = require("../src/services/teamService");
const { cleanLogin } = require("../src/utils/authRules");

async function main() {
  const login = cleanLogin(process.argv[2]);
  if (!login) throw new Error("Add the email or mobile number, for example: npm run reset-password -- owner@example.com");
  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOne({ login });
  if (!user) throw new Error("Nobody signs in with that email or mobile number");
  const { password } = await giveStarterPassword(user);
  console.log(`Starter password for ${user.name}: ${password}\nSign in with it, then choose your own.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
