import express from "express"
import cors from "cors"
import "dotenv/config"

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware \\
app.use(cors())
app.use(express.json())
// ---------------------

//====== MongoDB Connection ====== \\
const client = new MongoClient(process.env.MongoDB_URI)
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
const menuItems = db.collection("menuItems");
const orders = db.collection("orders");
const transactions = db.collection("transactions");
// -------------------------------------------------

// Root \\
app.get("/", (req, res) => {
    res.send("Hello World!")
})
// Get All Menu Items \\
app.get("/menuItems", async (req, res)=>{
    const cursor = await menuItems.find();
    const result = await cursor.toArray();
    res.send(result)
})


// App Listener \\
app.listen(PORT, ()=>{
    console.log("Server is running on PORT:", PORT)
})