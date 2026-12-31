// Talks to Ollama on this PC. Business data never leaves the computer.
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const MODEL = process.env.AI_MODEL || "qwen2.5:3b"; // writes the explanation of an idea
const EMBED_MODEL = process.env.AI_EMBED_MODEL || "nomic-embed-text"; // finds what a question is about
const EMBED_BATCH = 32;
const KEEP_ALIVE = "10m"; // stays in memory between questions, then frees about 2 GB
const OPTIONS = { num_ctx: 2048, temperature: 0.2 };

const EXPLAIN_PROMPT = `You talk to the owner of a small shop in India. The app gives you one idea with its reason and result.
Say the reason and the result again in one or two short, friendly sentences, as an answer to the owner's question.
Use only words and facts from the idea. Add nothing new. Use simple English and plain text.

Example idea: Order 40 Bread. It runs out today, and it sells about 6 a day. If it runs out, you could miss about ₹900 of sales in a week.
Example reply: Bread runs out today, and it sells every day. Order it now so you don't miss about ₹900 of sales this week.`;

function call(path, body, signal) {
  return fetch(`${OLLAMA_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify({ model: MODEL, keep_alive: KEEP_ALIVE, ...body }) : undefined,
    signal,
  }).then((response) => {
    if (!response.ok) throw new Error(`Ollama returned ${response.status}`);
    return response;
  });
}

async function getStatus() {
  try {
    const { models } = await (await call("/api/tags", null, AbortSignal.timeout(3000))).json();
    const names = models.map((model) => model.name);
    const installed = (name) => names.includes(name) || names.includes(`${name}:latest`);
    const missing = [EMBED_MODEL, MODEL].filter((name) => !installed(name));
    return { model: missing.join(" and "), ready: missing.length === 0 };
  } catch {
    return { model: `${EMBED_MODEL} and ${MODEL}`, ready: false };
  }
}

async function embedBatch(sentences, signal) {
  const response = await call("/api/embed", { model: EMBED_MODEL, input: sentences }, signal);
  const { embeddings } = await response.json();
  return embeddings;
}

// Turns sentences into lists of numbers that stand for their meaning.
// Small batches need little memory. When memory runs short Ollama can stop the model,
// and asking again starts it afresh.
async function embed(sentences, signal = AbortSignal.timeout(120000)) {
  const vectors = [];
  for (let i = 0; i < sentences.length; i += EMBED_BATCH) {
    const batch = sentences.slice(i, i + EMBED_BATCH);
    const result = await embedBatch(batch, signal).catch((error) => {
      if (signal.aborted) throw error;
      return embedBatch(batch, signal);
    });
    vectors.push(...result);
  }
  return vectors;
}

const numbersIn = (text) => (text.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, ""));

// Words that don't add a new claim, so they are fine in any explanation
const PLAIN_WORDS = new Set(
  "about above after again already also because before below better business can cause could customer customers directly each earn earning every everything extra first friendly from fully good have help helps idea important improve income increase instead into just keep keeping keeps later less lose loses losing loss make makes making matter matters means money more need needs next only order over owner prevent prevents profit profitable profits protect rather reduce regular right same sales save saves saving sell selling shop should since small soon spend spending start starting stay still stop than that their them then there these they this those time today unnecessary value want what when which while will with without would week you're your yourself don't won't miss missing runs doesn't getting avoid avoids avoiding bring brings come comes even ensure ensures giving gives quickly".split(" "),
);
const wordsIn = (text) => text.toLowerCase().match(/\p{L}{4,}/gu) || [];

// A small model can wander off. A sentence is kept only when its numbers and its words come
// from the idea or the plain list above, and it names nothing else the business sells.
function isGrounded(sentence, facts, otherNames = []) {
  if (!isSupported(sentence, facts)) return false;
  const known = wordsIn(facts);
  const isKnown = (word) => known.some((other) => word.startsWith(other.slice(0, 5)));
  const words = wordsIn(sentence);
  const others = new Set(otherNames.flatMap(wordsIn));
  if (words.some((word) => others.has(word) && !known.includes(word) && !PLAIN_WORDS.has(word))) return false;
  return words.every((word) => PLAIN_WORDS.has(word) || isKnown(word));
}

// A figure that isn't in the facts was made up.
function isSupported(sentence, facts) {
  const known = new Set(numbersIn(facts));
  return numbersIn(sentence).every((n) => known.has(n));
}

// Returns the checked sentences, or "" when the reply isn't good enough to show.
// `otherNames` are the products and services this idea is not about.
async function explain(question, idea, otherNames, signal) {
  const facts = `${idea.title}. ${idea.why} ${idea.gain}`;
  const response = await call(
    "/api/chat",
    {
      stream: false,
      options: { ...OPTIONS, num_predict: 60 },
      messages: [
        { role: "system", content: EXPLAIN_PROMPT },
        { role: "user", content: `Question: ${question}\nIdea: ${facts}` },
      ],
    },
    signal,
  );

  return checkExplanation((await response.json()).message.content, facts, otherNames);
}

// All or nothing: dropping one sentence can change what the others mean.
function checkExplanation(reply, facts, otherNames = []) {
  const sentences = reply
    .trim()
    .split(/(?<=[.!?])\s+/)
    // The length limit can cut the last sentence short.
    .filter((sentence) => /[.!?]$/.test(sentence));
  const text = sentences.join(" ");
  // Every word can be right and the meaning wrong. An explanation that quotes no figure is the likeliest to be.
  const usesFigures = numbersIn(text).length > 0;
  return usesFigures && sentences.every((sentence) => isGrounded(sentence, facts, otherNames)) ? text : "";
}

module.exports = { getStatus, EMBED_MODEL, embed, explain, checkExplanation, isGrounded };
