const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ============ VALIDATION HELPERS ============
const validateEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
};

const validateProduct = (req, res, next) => {
    const { name, category, price, stock } = req.body;

    if (!name || name.trim().length < 3) {
        return res.status(400).json({ error: 'Product name must be at least 3 characters' });
    }
    if (price === undefined || price <= 0) {
        return res.status(400).json({ error: 'Price must be greater than 0' });
    }
    if (stock === undefined || stock < 0) {
        return res.status(400).json({ error: 'Stock cannot be negative' });
    }
    next();
};

// ============ MIDDLEWARE ============
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Request logging
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// ============ DATABASE SETUP ============
const DB_DIR = './database';
const USERS_DB = path.join(DB_DIR, 'users.json');
const PRODUCTS_DB = path.join(DB_DIR, 'products.json');
const ORDERS_DB = path.join(DB_DIR, 'orders.json');

// Initialize database directory and files
if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR);
}

const initDB = (file, defaultData) => {
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, JSON.stringify(defaultData, null, 2));
    }
};

// Default data
const defaultProducts = [
    {id: 1, name: 'Summer Floral Dress', category: 'dress', price: 49.99, stock: 15, icon: '👗', description: 'Beautiful floral print dress perfect for summer occasions.', image: ''},
    {id: 2, name: 'Elegant Evening Dress', category: 'dress', price: 89.99, stock: 10, icon: '👗', description: 'Sophisticated evening dress with elegant design.', image: ''},
    {id: 3, name: 'Casual Cotton Shirt', category: 'shirt', price: 29.99, stock: 25, icon: '👔', description: 'Comfortable cotton shirt for everyday wear.', image: ''},
    {id: 4, name: 'Formal White Shirt', category: 'shirt', price: 39.99, stock: 20, icon: '👔', description: 'Classic white formal shirt.', image: ''},
];

initDB(USERS_DB, []);
initDB(PRODUCTS_DB, defaultProducts);
initDB(ORDERS_DB, []);

// Helper functions
const readDB = (file) => {
    try {
        const data = fs.readFileSync(file, 'utf8');
        return data ? JSON.parse(data) : [];
    } catch (error) {
        console.error(`Error reading ${file}:`, error.message);
        return [];
    }
};

const writeDB = (file, data) => {
    try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error(`Error writing to ${file}:`, error.message);
        throw error;
    }
};

// ============ AUTH ROUTES ============

// Register
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password, phone, role } = req.body;

        // Validate required fields
        if (!name || !email || !password) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Validate email format
        if (!validateEmail(email)) {
            return res.status(400).json({ error: 'Invalid email format' });
        }

        // Validate password length
        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        const users = readDB(USERS_DB);

        // Check for existing email
        if (users.find(u => u.email === email)) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = {
            id: Date.now(),
            name: name.trim(),
            email: email.toLowerCase().trim(),
            password: hashedPassword,
            phone: phone || '',
            role: role || 'customer',
            createdAt: new Date().toISOString()
        };

        users.push(newUser);
        writeDB(USERS_DB, users);

        // Return user without password
        const { password: _, ...userWithoutPassword } = newUser;
        res.status(201).json({
            message: 'User registered successfully',
            user: userWithoutPassword
        });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Validate input
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        const users = readDB(USERS_DB);
        const user = users.find(u => u.email === email.toLowerCase().trim());

        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Verify password
        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Return user without password
        const { password: _, ...userWithoutPassword } = user;
        res.json({
            message: 'Login successful',
            user: userWithoutPassword
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

// ============ PRODUCT ROUTES ============

// Get all products
app.get('/api/products', (req, res) => {
    try {
        const { category } = req.query;
        let products = readDB(PRODUCTS_DB);

        if (category && category !== 'all') {
            products = products.filter(p => p.category === category);
        }

        res.json(products);
    } catch (error) {
        console.error('Get products error:', error);
        res.status(500).json({ error: 'Failed to fetch products' });
    }
});

// Get single product
app.get('/api/products/:id', (req, res) => {
    try {
        const products = readDB(PRODUCTS_DB);
        const product = products.find(p => p.id === parseInt(req.params.id));

        if (!product) {
            return res.status(404).json({ error: 'Product not found' });
        }

        res.json(product);
    } catch (error) {
        console.error('Get product error:', error);
        res.status(500).json({ error: 'Failed to fetch product' });
    }
});

// Add product (Admin only) - with validation
app.post('/api/products', validateProduct, (req, res) => {
    try {
        const { name, category, price, stock, description, image, icon } = req.body;

        const products = readDB(PRODUCTS_DB);

        const newProduct = {
            id: Date.now(),
            name: name.trim(),
            category: category.toLowerCase().trim(),
            price: parseFloat(price),
            stock: parseInt(stock),
            description: description?.trim() || '',
            image: image?.trim() || '',
            icon: icon || '👕',
            createdAt: new Date().toISOString()
        };

        products.push(newProduct);
        writeDB(PRODUCTS_DB, products);

        res.status(201).json({
            message: 'Product added successfully',
            product: newProduct
        });
    } catch (error) {
        console.error('Add product error:', error);
        res.status(500).json({ error: 'Failed to add product' });
    }
});

// Update product
app.put('/api/products/:id', (req, res) => {
    try {
        const products = readDB(PRODUCTS_DB);
        const index = products.findIndex(p => p.id === parseInt(req.params.id));

        if (index === -1) {
            return res.status(404).json({ error: 'Product not found' });
        }

        // Validate updated fields
        const { price, stock } = req.body;
        if (price !== undefined && price <= 0) {
            return res.status(400).json({ error: 'Price must be greater than 0' });
        }
        if (stock !== undefined && stock < 0) {
            return res.status(400).json({ error: 'Stock cannot be negative' });
        }

        products[index] = {
            ...products[index],
            ...req.body,
            id: products[index].id,
            updatedAt: new Date().toISOString()
        };
        writeDB(PRODUCTS_DB, products);

        res.json({
            message: 'Product updated successfully',
            product: products[index]
        });
    } catch (error) {
        console.error('Update product error:', error);
        res.status(500).json({ error: 'Failed to update product' });
    }
});

// Delete product
app.delete('/api/products/:id', (req, res) => {
    try {
        let products = readDB(PRODUCTS_DB);
        const initialLength = products.length;

        products = products.filter(p => p.id !== parseInt(req.params.id));

        if (products.length === initialLength) {
            return res.status(404).json({ error: 'Product not found' });
        }

        writeDB(PRODUCTS_DB, products);
        res.json({ message: 'Product deleted successfully' });
    } catch (error) {
        console.error('Delete product error:', error);
        res.status(500).json({ error: 'Failed to delete product' });
    }
});

// ============ ORDER ROUTES ============

// Get all orders
app.get('/api/orders', (req, res) => {
    try {
        const { customerId } = req.query;
        let orders = readDB(ORDERS_DB);

        if (customerId) {
            orders = orders.filter(o => o.customerId === parseInt(customerId));
        }

        res.json(orders);
    } catch (error) {
        console.error('Get orders error:', error);
        res.status(500).json({ error: 'Failed to fetch orders' });
    }
});

// Get single order
app.get('/api/orders/:id', (req, res) => {
    try {
        const orders = readDB(ORDERS_DB);
        const order = orders.find(o => o.id === parseInt(req.params.id));

        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        res.json(order);
    } catch (error) {
        console.error('Get order error:', error);
        res.status(500).json({ error: 'Failed to fetch order' });
    }
});

// Create order
app.post('/api/orders', (req, res) => {
    try {
        const { customerId, customerName, items, shippingInfo } = req.body;

        // Validate required fields
        if (!customerId || !items || items.length === 0) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        if (!shippingInfo || !shippingInfo.name || !shippingInfo.address) {
            return res.status(400).json({ error: 'Shipping information is incomplete' });
        }

        const products = readDB(PRODUCTS_DB);

        // Validate stock and update
        for (let item of items) {
            const product = products.find(p => p.id === item.id);
            if (!product) {
                return res.status(400).json({ error: `Product ${item.id} not found` });
            }
            if (product.stock < item.quantity) {
                return res.status(400).json({
                    error: `Insufficient stock for ${product.name}. Available: ${product.stock}`
                });
            }
            product.stock -= item.quantity;
        }

        const total = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

        const newOrder = {
            id: Date.now(),
            customerId,
            customerName,
            items,
            total: parseFloat(total.toFixed(2)),
            status: 'Pending',
            shippingInfo,
            createdAt: new Date().toISOString()
        };

        const orders = readDB(ORDERS_DB);
        orders.push(newOrder);
        writeDB(ORDERS_DB, orders);
        writeDB(PRODUCTS_DB, products);

        res.status(201).json({
            message: 'Order created successfully',
            order: newOrder
        });
    } catch (error) {
        console.error('Create order error:', error);
        res.status(500).json({ error: 'Failed to create order' });
    }
});

// Update order status
app.patch('/api/orders/:id/status', (req, res) => {
    try {
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({ error: 'Status is required' });
        }

        // Validate status value
        const validStatuses = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                error: 'Invalid status. Must be one of: ' + validStatuses.join(', ')
            });
        }

        const orders = readDB(ORDERS_DB);
        const order = orders.find(o => o.id === parseInt(req.params.id));

        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        order.status = status;
        order.updatedAt = new Date().toISOString();
        writeDB(ORDERS_DB, orders);

        res.json({
            message: 'Order status updated successfully',
            order
        });
    } catch (error) {
        console.error('Update order status error:', error);
        res.status(500).json({ error: 'Failed to update order status' });
    }
});

// ============ USER ROUTES ============

// Get all users (Admin only)
app.get('/api/users', (req, res) => {
    try {
        const users = readDB(USERS_DB);
        const usersWithoutPasswords = users.map(({ password, ...user }) => user);
        res.json(usersWithoutPasswords);
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// Delete user
app.delete('/api/users/:id', (req, res) => {
    try {
        let users = readDB(USERS_DB);
        const initialLength = users.length;

        users = users.filter(u => u.id !== parseInt(req.params.id));

        if (users.length === initialLength) {
            return res.status(404).json({ error: 'User not found' });
        }

        writeDB(USERS_DB, users);
        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

// ============ STATISTICS ROUTE ============

app.get('/api/stats', (req, res) => {
    try {
        const users = readDB(USERS_DB);
        const products = readDB(PRODUCTS_DB);
        const orders = readDB(ORDERS_DB);

        const stats = {
            totalUsers: users.length,
            totalProducts: products.length,
            totalOrders: orders.length,
            totalRevenue: parseFloat(orders.reduce((sum, order) => sum + order.total, 0).toFixed(2)),
            pendingOrders: orders.filter(o => o.status === 'Pending').length,
            lowStockProducts: products.filter(p => p.stock < 10).length
        };

        res.json(stats);
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Failed to fetch statistics' });
    }
});

// ============ ERROR HANDLERS ============

// Global error handler
app.use((err, req, res, next) => {
    console.error('Error:', err.stack);
    res.status(500).json({
        error: 'Something went wrong!',
        message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// ============ START SERVER ============

app.listen(PORT, () => {
    console.log('═══════════════════════════════════════════════════════');
    console.log('🚀 AHStore Server Started Successfully!');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`📍 Server URL: http://localhost:${PORT}`);
    console.log(`📊 Database: ${DB_DIR}`);
    console.log(`⏰ Started: ${new Date().toLocaleString()}`);
    console.log('\n📝 API Endpoints:');
    console.log('   Auth:');
    console.log('     POST   /api/auth/register');
    console.log('     POST   /api/auth/login');
    console.log('   Products:');
    console.log('     GET    /api/products');
    console.log('     GET    /api/products/:id');
    console.log('     POST   /api/products');
    console.log('     PUT    /api/products/:id');
    console.log('     DELETE /api/products/:id');
    console.log('   Orders:');
    console.log('     GET    /api/orders');
    console.log('     GET    /api/orders/:id');
    console.log('     POST   /api/orders');
    console.log('     PATCH  /api/orders/:id/status');
    console.log('   Users:');
    console.log('     GET    /api/users');
    console.log('     DELETE /api/users/:id');
    console.log('   Stats:');
    console.log('     GET    /api/stats');
    console.log('═══════════════════════════════════════════════════════\n');
});