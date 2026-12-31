// Scores how well the assistant understands English questions. It needs Ollama, but no database.
//   npm run check-ai              shows the score
//   npm run check-ai -- --show    also lists the questions it got wrong
const questions = require("../test/ai-questions");
const { hideNames, understand } = require("../src/services/questionService");
const { prepare, findTopic } = require("../src/services/topicService");

const products = [
  { _id: "1", name: "Milk", category: "Dairy", price: 50, quantity: 20 },
  { _id: "2", name: "Bread", category: "Bakery", price: 40, quantity: 20 },
  { _id: "3", name: "Basmati Rice 5 kg", category: "Grocery", price: 640, quantity: 20 },
  { _id: "4", name: "Bath Soap", category: "Household", price: 35, quantity: 20 },
];
const employees = [{ _id: "5", name: "Priya Raman" }];

// Without a topic the assistant says it can only answer about the business.
const answerFor = (question, topic) => understand(question, products, employees, topic).intent || "unrelated";
const percent = (part) => `${part} of ${questions.length} (${Math.round((part / questions.length) * 100)}%)`;

async function main() {
  await prepare();
  const started = Date.now();
  let right = 0;
  let offered = 0; // wrong at first, but the right topic was among the suggestions
  const wrong = [];

  for (const { question, topic } of questions) {
    const found = await findTopic(hideNames(question, products, employees));
    const answer = answerFor(question, found.topic);
    if (answer === topic) {
      right += 1;
      continue;
    }
    const isOffered = found.others.some((other) => answerFor(question, other) === topic);
    if (isOffered) offered += 1;
    wrong.push(`  ${question} -> expected ${topic}, got ${answer}${isOffered ? " (offered)" : ""}`);
  }

  console.log(`Right the first time: ${percent(right)}`);
  console.log(`Right, or offered as a suggestion: ${percent(right + offered)}`);
  console.log(`About ${Math.round((Date.now() - started) / questions.length)} ms for each question`);
  if (process.argv.includes("--show")) console.log(wrong.join("\n"));
}

main().catch((error) => {
  console.error("Could not check the assistant:", error.message);
  process.exit(1);
});
