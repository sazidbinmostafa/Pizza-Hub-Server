import express from "express"
import cors from "cors"
import { MongoClient, ObjectId } from "mongodb"
import "dotenv/config"
import Stripe from "stripe"
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
const PORT = process.env.PORT || 5000;
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
const JWKS = createRemoteJWKSet(new URL(`${process.env.CLIENT_URL}/api/auth/jwks`))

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
const session = db.collection("session");
const vendors = db.collection("vendors");
const menuItems = db.collection("menuItems");
const orders = db.collection("orders");
const transactions = db.collection("transactions");
// -------------------------------------------------


// Custom Middleware \\
// Verify Token ---------------
const verifyToken = async (req, res, next) => {
    const authHeader = await req.headers;

    if (!authHeader) {
        return res.status(401).send({ message: "Unauthorized Access!" })
    }
    const authorizationHeader = authHeader.authorization;
    if (!authorizationHeader) {
        return res.status(401).send({ message: "Unauthorized Access!" })
    }
    const token = authorizationHeader.split(" ")[1];

    const sessionToken = authHeader["x-session-token"]

    if (!token || !sessionToken) {
        return res.status(401).send({ message: "Unauthorized Access!" })
    }

    const query = { token: sessionToken };
    const authSession = await session.findOne(query)

    if (!authSession) {
        return res.status(401).send({ message: "Unauthorized Access!" })
    }

    const userId = authSession.userId;

    const userQuery = { _id: new ObjectId(userId) }
    const user = await users.findOne(userQuery)

    if (!user) {
        return res.status(401).send({ message: "Unauthorized Access!" })
    }
    // Verify JWT
    try {
        const { payload } = await jwtVerify(token, JWKS)
        if (payload.id === String(user._id)) {
            req.user = user;
            next()
        }
        else {
            res.status(401).send({ message: "Unauthorized Access!" })
        }
    }
    catch (error) {
        res.status(401).send({ message: "Unauthorized Access!" })
    }
}

// Verify Customer ----
const verifyCustomer = async (req, res, next) => {
    if (req.user.role !== "customer") {
        res.status(403).send({ message: "Forbidden Access!" })
    }
    req.user = req.user
    next()
}
// Verify Vendor ----
const verifyVendor = async (req, res, next) => {
    if (req.user.role !== "vendor") {
        res.status(403).send({ message: "Forbidden Access!" })
    }
    req.user = req.user
    next()
}
// Verify Admin ----
const verifyAdmin = async (req, res, next) => {
    if (req.user.role !== "admin") {
        res.status(403).send({ message: "Forbidden Access!" })
    }
    req.user = req.user
    next()
}
// Verify Not Blocked --------
const verifyNotBlocked = async (req, res, next) => {
    if (req.user.isBlocked === true) {
        res.status(403).send({ message: "Forbidden Access!" })
    }
    next()
}

// Root \\
app.get("/", (req, res) => {
    res.send("Hello World!")
})

// ============================================================================================= \\
// PUBLIC API \\
// ============================================================================================= \\

// Get Approved Menu Items \\
app.get("/menu-items", async (req, res) => {
    try {
        const result = await menuItems
            .find({ status: "approved" })
            .sort({ createdAt: -1 })
            .toArray();

        res.send(result);
    } catch (error) {
        res.status(500).send({
            message: "Failed to load menu items.",
        });
    }
});
app.get("/featured", async (req, res) => {
    const result = await menuItems.aggregate([
        {
            $match: {
                status: "approved"
            }
        },
        {
            $lookup: {
                from: "vendors",
                let: { vendorId: "$vendorId" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$vendorId", "$$vendorId"] },
                                    { $eq: ["$isPremium", true] }
                                ]
                            }
                        }
                    }
                ],
                as: "vendor"
            }
        },
        {
            $match: {
                "vendor.0": { $exists: true }
            }
        },
        {
            $unwind: "$vendor"
        },
        {
            $sort: {
                createdAt: -1
            }
        },
        {
            $limit: 6
        }
    ]).toArray();

    res.send(result);
});

// ============================================================================================= \\
// VENDOR RELATED API \\
// ============================================================================================= \\

// POST A Menu Item \\
app.post("/menu-items", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    console.log(req)
    try {
        const vendorId = String(req.user._id);

        const vendor = await vendors.findOne({ vendorId });

        if (!vendor) {
            return res.status(404).send({
                message: "Restaurant profile not found.",
            });
        }

        // Count only approved (active) menu items
        const count = await menuItems.countDocuments({
            vendorId,
            status: "approved",
        });

        // Free vendors can have a maximum of 3 active items
        if (count >= 3 && vendor.isPremium !== true) {
            return res.status(403).send({
                success: false,
                message: "Upgrade to Premium to publish more than 3 active menu items.",
            });
        }

        const menuItem = {
            ...req.body,
            vendorId,
            status: "pending",
            createdAt: new Date(),
        };

        const result = await menuItems.insertOne(menuItem);

        res.status(201).send({
            success: true,
            message: "Menu item submitted successfully.",
            result,
        });

    } catch (error) {
        console.error("Add Menu Item Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to add menu item.",
        });
    }
});
// Get Vendor Menu Items Count \\
app.get("/menu-items/count", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    const query = {};
    if (req.query.vendorId) {
        query.vendorId = req.query.vendorId
    }
    const result = await menuItems.countDocuments(query)
    res.send({ count: result })
})

// Get A Menu Item By Vendor \\
app.get("/vendor/menu-items/:id", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const { vendorId } = req.query;

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid menu item ID.",
            });
        }

        if (!vendorId) {
            return res.status(400).send({
                message: "Vendor ID is required.",
            });
        }

        const menuItem = await menuItems.findOne({
            _id: new ObjectId(id),
            vendorId: vendorId,
        });

        res.send(menuItem);
    } catch (error) {
        console.error("Get Vendor Menu Item Details Error:", error);

        res.status(500).send({
            message: "Failed to load menu item details.",
        });
    }
});


// Update A Menu Item \\
app.patch("/vendor/menu-items/:id", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const {
            vendorId,
            itemName,
            category,
            description,
            price,
            location,
            images,
        } = req.body;

        // Validate menu item ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid menu item ID.",
            });
        }

        // Validate vendor ID
        if (!vendorId) {
            return res.status(400).send({
                message: "Vendor ID is required.",
            });
        }

        // Prepare updated body
        const updatedBody = {
            itemName: itemName.trim(),
            category: category.trim(),
            description: description.trim(),
            price: Number(price),
            location: location.trim(),
            images: [images[0].trim()],
            updatedAt: new Date(),
        };

        // Update menu item
        const result = await menuItems.updateOne(
            {
                _id: new ObjectId(id),
                vendorId,
            },
            {
                $set: updatedBody,
            }
        );

        res.send(result);

    } catch (error) {
        console.error("Update Menu Item Error:", error);

        res.status(500).send({
            message: "Failed to update menu item.",
        });
    }
});

// Get Menu Items (For Vendors) \\
app.get("/vendor/menu-items", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { vendorId } = req.query;

        if (!vendorId) {
            return res.status(400).send({
                message: "Vendor ID is required.",
            });
        }

        const result = await menuItems
            .find({ vendorId: vendorId })
            .sort({ createdAt: -1 })
            .toArray();

        res.send(result);
    } catch (error) {
        console.error(error);

        res.status(500).send({
            message: "Failed to fetch vendor menu items.",
        });
    }
});
// Update Items Active Status \\
app.patch("/vendor/menu-items/:id/status", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const { vendorId, status } = req.body;

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid menu item ID.",
            });
        }

        if (!vendorId) {
            return res.status(400).send({
                message: "Vendor ID is required.",
            });
        }

        if (!["approved", "inactive"].includes(status)) {
            return res.status(400).send({
                message: "Invalid status.",
            });
        }

        const result = await menuItems.updateOne(
            {
                _id: new ObjectId(id),
                vendorId: vendorId,
                status: { $in: ["approved", "inactive"] },
            },
            {
                $set: {
                    status,
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).send({
                message: "Menu item not found or cannot be updated.",
            });
        }

        res.send({
            message: "Menu item status updated successfully.",
            status,
        });
    } catch (error) {
        console.error(error);

        res.status(500).send({
            message: "Failed to update menu item status.",
        });
    }
});

// Delete Vendor Menu Item \\
app.delete("/vendor/menu-items/:id", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const { vendorId } = req.query;
        console.log(id)

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid menu item ID.",
            });
        }

        if (!vendorId) {
            return res.status(400).send({
                message: "Vendor ID is required.",
            });
        }

        const result = await menuItems.deleteOne({
            _id: new ObjectId(id),
            vendorId: vendorId,
        });

        if (result.deletedCount === 0) {
            return res.status(404).send({
                message: "Menu item not found or you are not authorized to delete it.",
            });
        }

        res.send({
            message: "Menu item deleted successfully.",
            deletedCount: result.deletedCount,
        });
    } catch (error) {
        console.error("Delete vendor menu item:", error);

        res.status(500).send({
            message: "Failed to delete menu item.",
        });
    }
});


// Get Customer Orders for Vendor\\
app.get("/vendor/orders", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { vendorId } = req.query;

        if (!vendorId) {
            return res.status(400).send({
                success: false,
                message: "Vendor ID is required.",
            });
        }

        const result = await orders
            .find({ vendorId: String(vendorId) })
            .sort({ createdAt: -1 })
            .toArray();

        res.status(200).send(result);
    } catch (error) {
        console.error("Get Vendor Orders Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load vendor orders.",
        });
    }
});

// Accept / Reject Customer Order \\
app.patch("/vendor/orders/:id", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const { vendorId, status } = req.body;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                success: false,
                message: "Invalid order ID.",
            });
        }

        // Validate vendor ID
        if (!vendorId) {
            return res.status(400).send({
                success: false,
                message: "Vendor ID is required.",
            });
        }

        // Only accept or reject
        if (!["accepted", "rejected"].includes(status)) {
            return res.status(400).send({
                success: false,
                message: "Invalid order status.",
            });
        }

        // Update only this vendor's pending order
        const result = await orders.updateOne(
            {
                _id: new ObjectId(id),
                vendorId: String(vendorId),
                status: "pending",
            },
            {
                $set: {
                    status,
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            const existingOrder = await orders.findOne({
                _id: new ObjectId(id),
                vendorId: String(vendorId),
            });

            if (!existingOrder) {
                return res.status(404).send({
                    success: false,
                    message: "Order not found or you are not authorized to modify it.",
                });
            }

            return res.status(409).send({
                success: false,
                message: "This order has already been processed.",
            });
        }

        res.status(200).send({
            success: true,
            message: `Order ${status} successfully!`,
            status,
        });

    } catch (error) {
        console.error("Update Vendor Order Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to update order.",
        });
    }
});



// Get Restaurant(Vendor) Profile
app.get("/vendors/me", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    try {
        const { vendorId } = req.query;
        const result = await vendors.findOne({ vendorId });
        res.status(200).json(result);
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: "Failed to fetch restaurant profile.",
        });
    }
});


// Create / Update Restaurant Profile
app.patch("/vendors/me", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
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


// ============================================================================================= \\
// Customer Related API \\
// ============================================================================================= \\


// Get A Menu Item\\
app.get("/menu-items/:id", verifyToken, async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid menu item ID.",
            });
        }

        const menuItem = await menuItems.findOne({
            _id: new ObjectId(id),
            status: "approved",
        });

        if (!menuItem) {
            return res.status(404).send({
                message: "Menu item not found.",
            });
        }


        res.send(menuItem)
    } catch (error) {
        console.error("Get Menu Item Details Error:", error);

        res.status(500).send({
            message: "Failed to load menu item details.",
        });
    }
});
// Get Restaurant(Vendor) Public Profile \\
app.get("/vendor/:id", verifyToken, async (req, res) => {
    try {
        const { id } = req.params;
        const result = await vendors.findOne({ vendorId: id });
        console.log(result)
        res.send(result);
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: "Failed to fetch restaurant profile.",
        });
    }
});

// Get Customer Orders \\
app.get("/orders", verifyToken, verifyCustomer, verifyNotBlocked, async (req, res) => {
    try {
        const { customerId } = req.query;

        const customerOrders = await orders
            .find({ customerId })
            .sort({ createdAt: -1 })
            .toArray();

        // Get menu item and restaurant information
        const result = [];

        for (const order of customerOrders) {
            const itemId = order.itemId;

            const item = await menuItems.findOne({
                _id: itemId instanceof ObjectId
                    ? itemId
                    : new ObjectId(itemId),
            });

            const vendor = await vendors.findOne({
                vendorId: order.vendorId,
            });

            result.push({
                ...order,
                item,
                vendor,
            });
        }

        res.send({
            data: result,
        });

    } catch (error) {
        console.error("Get Customer Orders Error:", error);

        res.status(500).send({
            message: "Failed to load customer orders.",
        });
    }
});

// Place Customer Order \\
app.post("/orders", verifyToken, verifyCustomer, verifyNotBlocked, async (req, res) => {
    try {
        const {
            itemId,
            customerId,
            customerInfo,
            deliveryDate,
            deliveryAddress,
            message,
        } = req.body;

        // Validate required fields
        if (!customerId || !itemId || !deliveryDate || !deliveryAddress?.trim()) {
            return res.status(400).send({
                success: false,
                message: "Please provide all required order information.",
            });
        }

        if (!ObjectId.isValid(itemId)) {
            return res.status(400).send({
                success: false,
                message: "Invalid menu item ID.",
            });
        }


        // Find customer
        const customerQuery = ObjectId.isValid(String(customerId))
            ? { _id: new ObjectId(String(customerId)) }
            : { _id: customerId };

        const customer = await users.findOne(customerQuery);

        if (!customer) {
            return res.status(404).send({
                success: false,
                message: "Customer not found.",
            });
        }

        if (customer.role !== "customer" && customer.role !== "vendor") {
            return res.status(403).send({
                success: false,
                message: "Only customers can place orders.",
            });
        }

        if (customer.isBlocked) {
            return res.status(403).send({
                success: false,
                message: "Your account is blocked from placing orders.",
            });
        }

        // Find approved menu item
        const menuItem = await menuItems.findOne({
            _id: new ObjectId(itemId),
            status: "approved",
        });

        if (!menuItem) {
            return res.status(404).send({
                success: false,
                message: "This menu item is unavailable.",
            });
        }

        // Automatically detect vendor
        const vendorId = String(menuItem.vendorId);

        // Prevent vendors from ordering their own items
        if (String(customerId) === vendorId) {
            return res.status(403).send({
                success: false,
                message: "You cannot order your own menu items.",
            });
        }

        // Prevent duplicate active orders for the same item and date
        const existingOrder = await orders.findOne({
            customerId: String(customerId),
            itemId: String(menuItem._id),
            deliveryDate,
            status: { $in: ["pending", "accepted"] },
        });

        if (existingOrder) {
            return res.status(409).send({
                success: false,
                message: "You already have an active order for this item on this delivery date.",
            });
        }

        // Get vendor profile for snapshot information
        const vendor = await vendors.findOne({ vendorId });

        // Create order
        const newOrder = {
            itemId,
            vendorId,
            customerId,
            customer: {
                name: customerInfo.name,
                email: customerInfo.email,
                image: customerInfo.image,
                phone: customerInfo.phone,
            },
            deliveryDate,
            deliveryAddress,
            message,

            status: "pending",
            createdAt: new Date(),

            item: {
                name: menuItem.itemName,
                image: menuItem.image,
                category: menuItem.category,
                price: menuItem.price,
            },

            vendor: {
                businessName: vendor.businessName,
            },
        }

        const result = await orders.insertOne(newOrder);

        res.status(201).send({
            success: true,
            message: "Your order has been placed successfully!",
            orderId: result.insertedId,
            order: {
                ...newOrder,
                _id: result.insertedId,
            },
        });

    } catch (error) {
        console.error("Place Order Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to place your order. Please try again.",
        });
    }
});
// Cancel Customer Order \\
app.patch("/orders/:id/cancel", verifyToken, verifyCustomer, verifyNotBlocked, async (req, res) => {
    try {
        const { id } = req.params;
        const { customerId } = req.body;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).send({
                message: "Invalid order ID.",
            });
        }

        if (!customerId) {
            return res.status(400).send({
                message: "Customer ID is required.",
            });
        }

        // Cancel only the customer's pending order
        const result = await orders.updateOne(
            {
                _id: new ObjectId(id),
                customerId,
                status: "pending",
            },
            {
                $set: {
                    status: "cancelled",
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).send({
                message: "Order not found or it cannot be cancelled.",
            });
        }

        res.send({
            message: "Order cancelled successfully!",
        });

    } catch (error) {
        console.error("Cancel Customer Order Error:", error);

        res.status(500).send({
            message: "Failed to cancel order.",
        });
    }
});

// ============================================================================================= \\
// ADMIN  API \\
// ============================================================================================= \\
// Admin Dashboard Statistics \\
app.get("/admin/stats", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const totalUsers = await users.countDocuments({
            role: { $in: ["customer", "vendor"] },
        });

        const totalVendors = await users.countDocuments({ role: "vendor" });
        const totalCustomers = await users.countDocuments({ role: "customer" });

        const totalMenuItems = await menuItems.countDocuments();
        const pendingMenuItems = await menuItems.countDocuments({ status: "pending" });

        const totalTransactions = await transactions.countDocuments();

        const result = {
            totalUsers,
            totalVendors,
            totalCustomers,
            totalMenuItems,
            pendingMenuItems,
            totalTransactions,
        }

        res.send(result);
    } catch (error) {
        res.status(500).send({
            message: "Failed to load dashboard statistics.",
        });
    }
});

// Get Customers or Vendors \\
app.get("/admin/users", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { role, search } = req.query;

        if (!["customer", "vendor"].includes(role)) {
            return res.status(400).send({
                message: "Invalid user role.",
            });
        }

        const query = { role };

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
            ];
        }

        const result = await users
            .find(query)
            .project({ password: 0 })
            .sort({ createdAt: -1 })
            .toArray();

        res.send(result);
    } catch (error) {
        console.error("Get Admin Users Error:", error);
        res.status(500).send({
            message: "Failed to fetch users.",
        });
    }
});


// Get All Menu Items (For Admin) \\
app.get("/admin/menu-items", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { search, status } = req.query;

        const query = {};

        if (status && status !== "all") {
            query.status = status;
        }

        if (search) {
            query.$or = [
                { itemName: { $regex: search, $options: "i" } },
                { category: { $regex: search, $options: "i" } },
                { location: { $regex: search, $options: "i" } },
            ];
        }

        const result = await menuItems
            .find(query)
            .sort({ createdAt: -1 })
            .toArray();

        res.send(result);
    } catch (error) {
        res.status(500).send({
            message: "Failed to load menu items.",
        });
    }
});


// Get All Platform Orders (For Admin)
app.get("/admin/orders", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const allOrders = await orders
            .find({})
            .sort({ createdAt: -1 })
            .toArray();

        const result = [];

        for (const order of allOrders) {
            const customer = await users.findOne(
                {
                    _id: new ObjectId(order.customerId),
                },
                {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                    },
                }
            );

            const vendor = await vendors.findOne({
                vendorId: String(order.vendorId),
            });

            result.push({
                ...order,
                customer: order.customer || customer,
                vendor: {
                    ...order.vendor,
                    businessName:
                        vendor?.businessName ||
                        order.vendor?.businessName ||
                        "Unknown Vendor",
                    email: vendor?.email || "",
                },
            });
        }

        res.send(result);
    } catch (error) {
        console.error("Get Admin Platform Orders Error:", error);

        res.status(500).send({
            message: "Failed to load platform orders.",
        });
    }
});


// ====================================ADMIN OPERARIONS API================================\\

// Update User Block Status \\
app.patch("/admin/users/:id/block", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { isBlocked } = req.body;

        if (!["true", "false"].includes(String(isBlocked))) {
            return res.status(400).send({
                message: "Invalid block status.",
            });
        }

        const result = await users.updateOne(
            {
                _id: new ObjectId(id),
                role: { $in: ["customer", "vendor"] },
            },
            {
                $set: {
                    isBlocked: Boolean(isBlocked),
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).send({
                message: "User not found.",
            });
        }

        res.send({
            message: isBlocked
                ? "User blocked successfully."
                : "User unblocked successfully.",
        });
    } catch (error) {
        console.error("Update User Block Status Error:", error);
        res.status(500).send({
            message: "Failed to update user status.",
        });
    }
});

// Update Menu Item Status (By Admin) \\
app.patch("/admin/menu-items/:id/status", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const allowedStatuses = [
            "pending",
            "approved",
            "rejected",
            "inactive",
        ];

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({ message: "Invalid menu item ID." });
        }

        if (!allowedStatuses.includes(status)) {
            return res.status(400).send({ message: "Invalid menu item status." });
        }

        const result = await menuItems.updateOne(
            { _id: new ObjectId(id) },
            {
                $set: {
                    status,
                    updatedAt: new Date(),
                },
            }
        );

        if (!result.matchedCount) {
            return res.status(404).send({ message: "Menu item not found." });
        }

        res.send({ message: `Menu item ${status} successfully.` });
    } catch (error) {
        res.status(500).send({
            message: "Failed to update menu item status.",
        });
    }
});

// Delete Menu Item (By Admin) \\
app.delete("/admin/menu-items/:id", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).send({ message: "Invalid menu item ID." });
        }

        const result = await menuItems.deleteOne({
            _id: new ObjectId(id),
        });

        if (!result.deletedCount) {
            return res.status(404).send({ message: "Menu item not found." });
        }

        res.send({ message: "Menu item deleted successfully." });
    } catch (error) {
        res.status(500).send({
            message: "Failed to delete menu item.",
        });
    }
});
// ============================Transactions Related API For Admin==============================\\
// Get All Transactions for Admin
app.get("/admin/transactions", verifyToken, verifyAdmin, verifyNotBlocked, async (req, res) => {
    try {
        const result = await transactions
            .find({})
            .sort({ createdAt: -1 })
            .toArray();

        const transactionList = [];

        for (const transaction of result) {
            const vendor = await users.findOne(
                { _id: transaction.vendorId },
                {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                    },
                }
            );

            transactionList.push({
                ...transaction,
                vendor,
            });
        }

        res.send(transactionList);
    } catch (error) {
        res.status(500).send({
            message: "Failed to load transactions.",
        });
    }
});


//============================================================================\\
// Transactions Related API \\
//============================================================================\\
app.post("/payments/checkout-verify", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {
    const { sessionId } = req.body;

    const existingSession = await transactions.findOne({ sessionId })
    if (existingSession) {
        return res.send({ success: false, message: "Payment Already Verified" })
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId)
    const { status,
        payment_status,
        payment_intent,
        amount_total,
        currency,
        customer_email,
        metadata } = session;
    const vendorId = metadata.userId;

    if (status === "complete" && payment_status === "paid") {
        const transaction = {
            sessionId,
            status,
            payment_status,
            amount: (amount_total / 100),
            currency,
            customer_email,
            vendorId,
            paymentDate: new Date(),
            trxId: payment_intent,

        }
        const result = await transactions.insertOne(transaction)

        res.send({ success: true, result })
    }
    else {
        res.send({ success: false, message: "Payment Verification Failed" })
    }
})

app.patch("/vendor/premium", verifyToken, verifyVendor, verifyNotBlocked, async (req, res) => {

    const { vendorId } = req.body;
    if (!ObjectId.isValid(vendorId)) {
        return res.status(400).send({ message: "Invalid vendor ID." });
    }
    console.log(vendorId)
    try {
        const transactionExists = await transactions.findOne({ vendorId })
        if (transactionExists) {
            const result = await vendors.updateOne(
                { vendorId },
                {
                    $set: {
                        isPremium: true
                    }
                }
            )
            res.send(result)
        }
        else {
            res.send({ success: false, message: "Invalid Payment Session" })
        }

    } catch (error) {
        console.log(error)
        res.send({ success: false, error })
    }

})


// App Listener \\
app.listen(PORT, () => {
    console.log("Server is running on PORT:", PORT)
})



export default app