// Login and virtual trading. No real money or real orders.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
  JWT_SECRET,
  MONGO_URI = "mongodb://127.0.0.1:27017/portfolio_app",
  ANALYTICS_URL = "http://127.0.0.1:8000",
} = process.env;
if (!JWT_SECRET) throw new Error("Add JWT_SECRET to your .env file");

const User = mongoose.model("User", new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  cash: { type: Number, default: 100000 },
  holdings: [{ _id: false, symbol: String, quantity: Number, avgPrice: Number }],
  trades: [{ _id: false, symbol: String, side: String, quantity: Number,
             price: Number, priceDate: String, at: { type: Date, default: Date.now } }],
}, { optimisticConcurrency: true }));

const app = express();
app.use(cors({ origin: (process.env.FRONTEND_URL || "http://localhost:5173").split(",") }));
app.use(express.json());

const token = (user) => jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "1d" });
const fail = (res, status, message) => res.status(status).json({ message });

app.post("/api/register", async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || !email.includes("@") ||
      typeof password !== "string" || password.length < 8)
    return fail(res, 400, "Enter a valid email and a password of 8+ characters");
  if (await User.findOne({ email: email.toLowerCase().trim() }))
    return fail(res, 409, "Email already registered");
  const user = await User.create({ email, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: token(user) });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string")
    return fail(res, 400, "Email and password are required");
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user || !(await bcrypt.compare(password, user.password)))
    return fail(res, 401, "Wrong email or password");
  res.json({ token: token(user) });
});

async function auth(req, res, next) {
  try {
    const { id } = jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET);
    req.user = await User.findById(id);
    if (!req.user) return fail(res, 401, "Please log in again");
    next();
  } catch {
    fail(res, 401, "Please log in again");
  }
}

const account = (u) => ({ cash: u.cash, holdings: u.holdings, trades: u.trades });

app.get("/api/account", auth, (req, res) => res.json(account(req.user)));

app.post("/api/trade", auth, async (req, res) => {
  const { symbol, side, quantity } = req.body || {};
  if (typeof symbol !== "string" || !["buy", "sell"].includes(side) ||
      !Number.isInteger(quantity) || quantity < 1)
    return fail(res, 400, "Send symbol, side (buy or sell) and a whole quantity");

  // the server gets the price itself, so the browser cannot fake it
  const reply = await fetch(`${ANALYTICS_URL}/stocks/${encodeURIComponent(symbol)}/price`);
  if (!reply.ok) return fail(res, 404, "No price for this stock");
  const quote = await reply.json();

  const user = req.user;
  const value = quote.price * quantity;
  let holding = user.holdings.find((h) => h.symbol === quote.symbol);

  if (side === "buy") {
    if (value > user.cash) return fail(res, 400, "Not enough virtual cash");
    if (!holding) {
      user.holdings.push({ symbol: quote.symbol, quantity: 0, avgPrice: 0 });
      holding = user.holdings[user.holdings.length - 1];
    }
    holding.avgPrice = (holding.avgPrice * holding.quantity + value) / (holding.quantity + quantity);
    holding.quantity += quantity;
    user.cash -= value;
  } else {
    if (!holding || holding.quantity < quantity) return fail(res, 400, "You do not own that many");
    holding.quantity -= quantity;
    user.cash += value;
    if (holding.quantity === 0) user.holdings = user.holdings.filter((h) => h.symbol !== quote.symbol);
  }
  user.trades.push({ symbol: quote.symbol, side, quantity, price: quote.price, priceDate: quote.date });
  await user.save();
  res.json(account(user));
});

app.use((err, req, res, next) => {
  console.error(err);
  fail(res, 500, "Something went wrong");
});

mongoose.connect(MONGO_URI).then(() => {
  console.log("MongoDB connected");
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server running on port ${port}`));
}).catch((e) => { console.error("MongoDB connection failed:", e.message); process.exit(1); });
