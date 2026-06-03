const { MongoClient } = require('mongodb');
const bcrypt = require('bcrypt');

// MongoDB connection (same as always)
const uri = 'mongodb+srv://iqzubair887_db_user:zubair1234@cluster0.2q8ce0w.mongodb.net/agrimarkets?retryWrites=true&w=majority&appName=Cluster0';
const dbName = 'agrimarkets';

async function resetAdminPassword() {
    const client = new MongoClient(uri);
    try {
        await client.connect();
        console.log('✅ Connected to MongoDB Atlas');
        const db = client.db(dbName);
        
        // Find admin user
        const user = await db.collection('users').findOne({ email: 'iqzubair887@gmail.com' });
        if (!user) {
            console.log('❌ Admin user not found. Creating new one...');
            // If user doesn't exist, create new admin
            const hash = await bcrypt.hash('12345678', 10);
            await db.collection('users').insertOne({
                fullName: 'Zubair',
                email: 'iqzubair887@gmail.com',
                password: hash,
                role: 'admin',
                createdAt: new Date()
            });
            console.log('👤 New admin user created.');
        } else {
            // Update existing user's password
            const hash = await bcrypt.hash('12345678', 10);
            await db.collection('users').updateOne(
                { email: 'iqzubair887@gmail.com' },
                { $set: { password: hash, role: 'admin' } }
            );
            console.log('🔐 Admin password reset successfully.');
        }
        console.log('🎉 Done! You can now login with iqzubair887@gmail.com / 12345678');
    } catch (err) {
        console.error('❌ Error:', err.message);
    } finally {
        await client.close();
    }
}

resetAdminPassword();