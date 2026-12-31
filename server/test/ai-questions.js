// English questions with the topic each should reach. Only for scoring, with npm run check-ai.
// Don't add these to src/config/questionExamples.js: a score on known questions means nothing.
const questions = {
  sales: [
    "Can you tell me how much the counter took in on this day?",
    "What have we sold in the past week, in rupees?",
    "revenue so far this month pls",
    "how did sales go yesterday",
  ],
  topSellers: [
    "Which thing flies off my shelves?",
    "what should I never run out of because everyone wants it",
    "best performing items by revenue",
  ],
  slowSellers: [
    "Is there stuff that no one has bought lately?",
    "Which items should I stop keeping because they don't sell?",
    "things that are hard to sell",
  ],
  restock: [
    "what's getting low",
    "Which items have only a few pieces remaining?",
    "tell me the products with zero quantity",
  ],
  forecast: [
    "if I go to the wholesale market today what should I pick up",
    "Will my rice last till Sunday?",
    "when is the bread going to finish",
  ],
  profit: [
    "After rent and salaries, what did I actually make?",
    "is there any profit at all this month",
    "wat is my proft",
  ],
  topProfit: [
    "Rank my items by profit",
    "which one product earns me the most after its cost",
  ],
  productSales: [
    "What was the sale of bread this month?",
    "soap - how many pieces went?",
  ],
  product: [
    "milk stock?",
    "rate of bath soap",
  ],
  person: [
    "Did Priya make many sales today?",
  ],
  expenses: [
    "break down my spending by type",
    "What did I spend on advertising?",
    "I feel I'm spending too much, where can I save?",
    "total outgoing payments this month",
  ],
  leaks: [
    "Could I have been charged double somewhere?",
    "which payments make no sense",
    "Is there anything I'm paying for that I don't need?",
  ],
  risks: [
    "What keeps a shop like mine from surviving?",
    "What is the biggest threat to me right now?",
    "should I be scared about anything in the business",
  ],
  attention: [
    "I just opened the shop, what do I do first?",
    "Give me today's action items",
    "what can't be postponed",
  ],
  briefing: [
    "catch me up",
    "quick rundown of the shop please",
    "What's new since yesterday in my business?",
  ],
  compareMonths: [
    "Was last month better than this one?",
    "how much did revenue change month over month",
    "Have expenses risen since last month?",
  ],
  staff: [
    "Who among my people brings in the most sales?",
    "employee ranking",
    "which waiter is doing great",
  ],
  customers: [
    "Name my VIP buyers",
    "how many patients have we got",
    "who hasn't stopped coming back to us",
  ],
  suppliers: [
    "what have I ordered that is still not here",
    "list of my distributors",
    "How much did I purchase from each vendor?",
  ],
  appointments: [
    "Any patients lined up for today?",
    "is tomorrow free or booked",
  ],
  memberships: [
    "whose subscription lapses in the coming days",
    "count of members with a valid plan",
  ],
  advice: [
    "My sales are slow, help me",
    "How to make customers spend more each visit?",
    "What are some ways to promote my shop?",
    "I'm a new owner, how do I succeed?",
  ],
  price: [
    "what's the least expensive item we have",
    "Which of my things costs the most?",
  ],
  category: [
    "How is my stock split between categories?",
    "which section of my shop has the most products",
  ],
  value: [
    "If I sold all my stock, how much would I get?",
    "worth of goods in the store",
  ],
  count: [
    "size of my catalogue",
    "how many things are on my menu",
  ],
  overview: [
    "So how is the business these days?",
    "Rate my shop's health",
    "are we okay",
  ],
  simulate: [
    "What would a 10% fall in sales do to my profit?",
    "suppose I raise prices 8%",
  ],
  whatIf: [
    "What if bread is sold at ₹45?",
    "cut milk price by 3 rupees, what changes",
  ],
  unrelated: [
    "Who wrote Harry Potter?",
    "What time is it in London?",
    "tell me about black holes",
    "Recommend a hotel in Goa",
    "how do I tie a tie",
    "What is the stock price of Apple?",
    "can you sing",
    "is it going to rain",
    "What is the population of India?",
    "Teach me Python",
  ],
};

const flatten = (groups) =>
  Object.entries(groups).flatMap(([topic, list]) => list.map((question) => ({ question, topic })));

module.exports = flatten(questions);
