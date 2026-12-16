import express from "express"
import cors from "cors"
import { MongoClient, ObjectId } from "mongodb"
import "dotenv/config"

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware \\
app.use(cors());
app.use(express.json());
// ---------------------

//====== MongoDB Connection ====== \\
const client = new MongoClient(process.env.MONGODB_URI)
export async function connectToMongoDB() {
    try {
        await client.connect();
        return client;
    } catch (error) {
        console.error("Error connecting to MongoDB:", error);
        throw error;
    }
}
const connectedClient = await connectToMongoDB();
const db = connectedClient.db("PizzaHub");
// Database Collections
const users = db.collection("users");
const vendors = db.collection("vendors");
const menuItems = db.collection("menuItems");
const orders = db.collection("orders");
const transactions = db.collection("transactions");
// -------------------------------------------------

// Root \\
app.get("/", (req, res) => {
    res.send("Hello World!")
})
// Get All Menu Items \\
app.get("/menuItems", async (req, res) => {
    const cursor = await menuItems.find();
    const result = await cursor.toArray();
    res.send(result)
})

// Get Restaurant(Vendor) Profile
app.get("/vendors/me", async (req, res) => {
    try {
        const { vendorId } = req.query;
        const result = await vendors.findOne({ vendorId });

        res.send(result);
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: "Failed to fetch restaurant profile.",
        });
    }
});

// Create / Update Restaurant Profile
app.patch("/vendors/me", async (req, res) => {
    try {
        const { _id, vendorId, createdAt, ...profileData } = req.body;

        await vendors.updateOne(
            { vendorId },
            {
                $set: {
                    ...profileData,
                    updatedAt: new Date(),
                },
                $setOnInsert: {
                    createdAt: new Date(),
                },
            },
            { upsert: true }
        );

        const result = await vendors.findOne({ vendorId });

        res.send(result);
    } catch (error) {
        console.error(error);

        res.status(500).send({
            message: "Failed to save restaurant profile.",
        });
    }
});


// App Listener \\
app.listen(PORT, () => {
    console.log("Server is running on PORT:", PORT)
})