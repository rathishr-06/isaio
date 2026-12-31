// Finds what a question is about by comparing its meaning with example questions.
// A small embedding model turns each sentence into numbers. Sentences that mean the
// same get similar numbers, even when they share no words.
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const EXAMPLES = require("../config/questionExamples");
const { embed, EMBED_MODEL } = require("./localModelService");

const NEIGHBOURS = 8; // how many of the closest examples get a vote
const MIN_SCORE = 0.6; // below this, nothing we know is close enough
const SURE = 0.5; // the winner must lead by this share of the votes, or we offer other topics

let examples = null; // the examples with their numbers, worked out once

function dotProduct(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// Working out the examples takes several seconds, so the result is kept in a file.
// The file's name changes when the examples or the model change.
const examplesKey = crypto
  .createHash("sha256")
  .update(EMBED_MODEL + JSON.stringify(EXAMPLES))
  .digest("hex")
  .slice(0, 16);
const SAVED_FILE = path.join(os.tmpdir(), `isaii-examples-${examplesKey}.json`);

async function readSaved(count) {
  try {
    const vectors = JSON.parse(await fs.readFile(SAVED_FILE, "utf8"));
    return vectors.length === count ? vectors : null;
  } catch {
    return null; // not saved yet, or unreadable
  }
}

async function loadExamples() {
  const list = [];
  for (const [topic, questions] of Object.entries(EXAMPLES)) {
    for (const question of questions) list.push({ topic, question });
  }
  let vectors = await readSaved(list.length);
  if (!vectors) {
    vectors = await embed(list.map((example) => example.question));
    // Without the file the next start is slower, and nothing else changes.
    await fs.writeFile(SAVED_FILE, JSON.stringify(vectors)).catch(() => {});
  }
  return list.map((example, i) => ({ topic: example.topic, vector: vectors[i] }));
}

// Everyone who asks at the same time waits for the same preparation.
function prepare() {
  if (!examples) {
    examples = loadExamples().catch((error) => {
      examples = null; // try again next time
      throw error;
    });
  }
  return examples;
}

// `scored` is a list of { topic, score }. Closer examples count for much more.
function vote(scored) {
  const closest = [...scored].sort((a, b) => b.score - a.score).slice(0, NEIGHBOURS);
  if (closest.length === 0 || closest[0].score < MIN_SCORE) return { topic: null, others: [] };

  const votes = {};
  for (const { topic, score } of closest) {
    votes[topic] = (votes[topic] || 0) + Math.exp((score - closest[0].score) * 40);
  }
  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((sum, entry) => sum + entry[1], 0);
  const [best, second] = ranked;
  const lead = (best[1] - (second ? second[1] : 0)) / total;
  const others = lead < SURE ? ranked.slice(1, 3).map((entry) => entry[0]) : [];
  return { topic: best[0], others };
}

// Returns { topic, others }. `topic` is null when no example is close, and `others` lists
// the next best topics when the choice was not clear.
async function findTopic(question, signal) {
  const known = await prepare();
  const [vector] = await embed([question], signal);
  const scored = known.map((example) => ({
    topic: example.topic,
    score: dotProduct(example.vector, vector),
  }));
  return vote(scored);
}

// A clear question for each of these topics, to offer as "Did you mean".
// `hidden` lists topics this business doesn't use.
function suggestQuestions(topics, hidden = []) {
  const skip = ["unrelated", "product", "person", ...hidden];
  return topics.filter((topic) => !skip.includes(topic)).map((topic) => EXAMPLES[topic][0]);
}

module.exports = { prepare, findTopic, vote, suggestQuestions };
