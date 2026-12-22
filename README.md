# PizzaHub --- Server

The **PizzaHub Server** is the backend API for PizzaHub, a pizza
ordering and delivery platform. It handles authentication integration,
database operations, restaurant and menu management, customer orders,
administrative operations, image uploads, and vendor Premium
subscriptions.

## Live Website

-   **Live application:** [Add your deployed website
    URL](https://example.com)
-   **Client repository:** [Add client GitHub repository
    URL](https://github.com/your-username/PizzaHub-client)
-   **Server repository:** [Add server GitHub repository
    URL](https://github.com/your-username/PizzaHub-server)

> Replace the example URLs with your actual deployment and repository
> links.

## Features

-   Express REST API.
-   MongoDB database integration.
-   Customer, vendor, and admin role support.
-   Better Auth integration.
-   Menu item creation and management for vendors.
-   Public menu endpoint that returns approved items.
-   Featured menu endpoint for approved items belonging to Premium
    vendors.
-   Restaurant profile management.
-   Customer order creation and order history.
-   Vendor order management, including accepting and rejecting pending
    orders.
-   Customer cancellation of pending orders.
-   Administrative user and menu management.
-   ImgBB image upload integration.
-   Stripe Checkout and webhook integration for vendor Premium
    subscriptions.

## Technology Stack

-   **Node.js** --- JavaScript runtime.
-   **Express** --- backend web framework.
-   **MongoDB** --- database.
-   **MongoDB Node.js Driver** --- database connectivity and queries.
-   **Better Auth** --- authentication integration.
-   **Stripe** --- vendor Premium subscription payments.
-   **dotenv** --- environment variable loading.
-   **cors** --- Cross-Origin Resource Sharing configuration.

The project may include additional supporting packages. Check
`package.json` for the exact installed dependencies and versions.

## Getting Started

### Prerequisites

-   Node.js (LTS recommended).
-   npm.
-   MongoDB database (local or MongoDB Atlas).
-   Stripe account for vendor Premium subscriptions.
-   ImgBB API key for image uploads.

### Installation

Clone the server repository:

``` bash
git clone https://github.com/sazidbinmostafa/Pizza-Hub-Server.git
cd PizzaHub-server
```

Install dependencies:

``` bash
npm install
```

### Environment Variables

Create a `.env` file in the server project root:

``` env
# Client URL
CLIENT_URL=YOUR-CLIENT-URL

# MongoDB
MONGODB_URI=YOUR-MONGODB-URI

# ImgBB
IMGBB_API_KEY=YOUR-IMGBB-API-KEY

# Stripe
STRIPE_SECRET_KEY=YOUR-STRIPE-SECRET-KEY
```

Use the exact variable names read by your server configuration. If your
Better Auth or Stripe setup uses different names, update this example to
match your `.env` configuration.

Do not commit `.env` files or expose secret values in the client
application.

### Run Locally

Start the development server:

``` bash
npm run dev
```

The API will be available at:

``` text
http://localhost:5000
```

The command assumes your `package.json` defines a `dev` script. Use the
script configured in your project if it differs.

## API Overview

The backend provides endpoints for the following application areas:

  Area             Purpose
  ---------------- -----------------------------------------------------
  Authentication   Authentication and session integration.
  Menu items       Public menu browsing and vendor menu management.
  Featured menu    Approved menu items from Premium vendors.
  Vendors          Restaurant profile management.
  Orders           Customer order creation and order management.
  Admin            User and menu administration.
  Transactions     Premium subscription transaction records.
  Image uploads    Image hosting through ImgBB.
  Stripe           Premium subscription checkout and webhook handling.

Refer to the server source code for the exact route paths, request
parameters, and response structures.

## Premium Subscription

Stripe is used for vendor Premium subscriptions, not customer food-order
payments.

Premium vendors receive: - Unlimited menu item publishing. - Featured
menu placement on the homepage. - A Premium badge on relevant restaurant
and menu displays.

The server must verify Stripe webhook signatures and subscription status
before updating a vendor's Premium status. The client must not be
allowed to grant Premium access directly.

## Security Notes

-   Keep secrets in `.env`; never commit them.
-   Validate authentication and authorization for protected endpoints.
-   Verify that vendors can only modify their own restaurant data, menu
    items, and orders.
-   Verify that customers can only access and cancel their own eligible
    orders.
-   Verify Stripe webhook signatures before processing subscription
    events.
-   Validate uploaded images and enforce upload size limits.
-   Configure CORS to allow only the intended client origins in
    production.

## Available Scripts

  Command         Description
  --------------- --------------------------------------------
  `npm install`   Install project dependencies.
  `npm run dev`   Run the development server, if configured.
  `npm start`     Start the server, if configured.

Check `package.json` for the exact scripts available in this repository.

## Related Repository

-   **Frontend:** [PizzaHub
    Client](https://github.com/sazidbinmostafa/PizzaHub)

