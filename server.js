const express = require('express');
const cors = require('cors');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcrypt');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const app = express();

// CORS allow frontend origin (Netlify URL)
app.use(cors({
    origin: 'https://agrimarkets-pk.netlify.app', // apna Netlify URL daalo
    credentials: true
}));
app.use(express.json());
app.use(cookieParser());

// ---------- JWT Secret ----------
const JWT_SECRET = 'agrimarkets-super-secret-2025'; // koi strong secret rakho
const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,         // HTTPS par hi bhejo (Render automatic HTTPS deta hai)
    sameSite: 'none',     // cross-site allowed
    maxAge: 7 * 24 * 60 * 60 * 1000  // 7 din
};

// ---------- MongoDB Connection ----------
const MONGO_URI = 'mongodb+srv://iqzubair887_db_user:zubair1234@cluster0.2q8ce0w.mongodb.net/agrimarkets?retryWrites=false&w=majority&tls=true&appName=Cluster0';
const DB_NAME = 'agrimarkets';

let db = null;
let isDbConnected = false;

async function connectDB() {
    const client = new MongoClient(MONGO_URI, {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000
    });
    let retries = 5;
    while (retries > 0) {
        try {
            await client.connect();
            db = client.db(DB_NAME);
            isDbConnected = true;
            console.log('✅ MongoDB connected');
            return;
        } catch (err) {
            console.error(`MongoDB attempt failed: ${err.message}`);
            retries--;
            if (retries > 0) await new Promise(r => setTimeout(r, 3000));
        }
    }
    console.error('❌ MongoDB not connected');
}
connectDB();

// ---------- Health ----------
app.get('/health', (req, res) => {
    res.json({ status: isDbConnected ? 'healthy' : 'starting', dbConnected: isDbConnected });
});

// ---------- Auth Middleware ----------
function authenticate(req, res, next) {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Invalid token' });
    }
}

// ---------- Products API ----------
app.get('/api/products', async (req, res) => {
    if (!isDbConnected) return res.status(503).json({ error: 'DB not ready' });
    try {
        const products = await db.collection('products').find().sort({ name: 1 }).toArray();
        res.json(products);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/products', authenticate, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    try {
        const { name, category, price, location, emoji, image } = req.body;
        if (!name || !price || !location) return res.status(400).json({ error: 'Missing fields' });
        const result = await db.collection('products').insertOne({
            name, category, price, location,
            emoji: emoji || '📦',
            image: image || ''
        });
        const product = await db.collection('products').findOne({ _id: result.insertedId });
        res.json({ message: 'Product added', product });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/products/:id', authenticate, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    try {
        const { name, price, location } = req.body;
        const id = req.params.id;
        const result = await db.collection('products').findOneAndUpdate(
            { _id: new ObjectId(id) },
            { $set: { name, price, location } },
            { returnDocument: 'after' }
        );
        if (!result.value) return res.status(404).json({ error: 'Product not found' });
        res.json({ message: 'Updated', product: result.value });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/products/:id', authenticate, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    try {
        const id = req.params.id;
        const result = await db.collection('products').deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 0) return res.status(404).json({ error: 'Product not found' });
        res.json({ message: 'Deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ---------- Auth API ----------
app.post('/api/auth/signup', async (req, res) => {
    if (!isDbConnected) return res.status(503).json({ error: 'DB not ready' });
    try {
        const { fullName, email, password } = req.body;
        if (!fullName || !email || !password) return res.status(400).json({ error: 'All fields required' });
        const exists = await db.collection('users').findOne({ email });
        if (exists) return res.status(400).json({ error: 'Email already registered' });
        const hash = await bcrypt.hash(password, 10);
        await db.collection('users').insertOne({
            fullName, email, password: hash,
            role: 'user', createdAt: new Date()
        });
        res.json({ message: 'Signup successful' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    if (!isDbConnected) return res.status(503).json({ error: 'DB not ready' });
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
        const user = await db.collection('users').findOne({ email });
        if (!user) return res.status(401).json({ error: 'Invalid credentials' });
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(401).json({ error: 'Invalid credentials' });

        // Create JWT
        const token = jwt.sign(
            { id: user._id, email: user.email, fullName: user.fullName, role: user.role },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        // Set cookie
        res.cookie('token', token, COOKIE_OPTIONS);

        res.json({
            message: 'Login successful',
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                role: user.role
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ---------- Check current user (from cookie) ----------
app.get('/api/me', authenticate, (req, res) => {
    res.json({ user: req.user });
});

// ---------- Logout ----------
app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('token', COOKIE_OPTIONS);
    res.json({ message: 'Logged out' });
});

// ---------- Users API (admin only) ----------
app.get('/api/users', authenticate, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    try {
        const users = await db.collection('users').find({}, { projection: { password: 0 } }).toArray();
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/users/:id', authenticate, async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    try {
        const id = req.params.id;
        const result = await db.collection('users').deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 0) return res.status(404).json({ error: 'User not found' });
        res.json({ message: 'User deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ---------- Start ----------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));