const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;
const WORDS =
  "apple banyan bridge camel candle castle cloud copper coral cotton dolphin eagle ember falcon forest garden ginger golden guitar harbor honey island jasmine jungle kettle ladder lemon lotus mango maple marble meadow mint monsoon mountain neem ocean olive orange orchid palace paper parrot peacock pepper pillar planet pocket rabbit rainbow ribbon river rocket saffron sandal silver spice sunrise temple tiger tulip velvet violet window".split(
    " ",
  );

// Only a salted hash is stored, so nobody can read a password from the database.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, COST);
  return `${salt.toString("base64")}.${key.toString("base64")}`;
}

async function checkPassword(password, stored) {
  const [salt, key] = stored.split(".").map((part) => Buffer.from(part, "base64"));
  return crypto.timingSafeEqual(await scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, COST), key);
}

// Easy to read out to someone, for example "mango-river-tiger-482"
function starterPassword() {
  const words = Array.from({ length: 3 }, () => WORDS[crypto.randomInt(WORDS.length)]);
  return [...words, crypto.randomInt(100, 1000)].join("-");
}

module.exports = { hashPassword, checkPassword, starterPassword };
