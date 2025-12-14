const express = require('express');
const { v4: uuidv4 } = require('uuid');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// Имитация БД заказов
const orders = []; 

const responseSuccess = (data) => ({ success: true, data });
const responseError = (code, message) => ({ success: false, error: { code, message } });

// Middleware для логирования (чтобы видеть Trace ID)
app.use((req, res, next) => {
    console.log(`[ORDERS] Request received: ${req.method} ${req.url}`);
    next();
});

// Создание заказа
app.post('/', (req, res) => {
    // Получаем ID пользователя из заголовка (приходит от Gateway)
    const userId = req.headers['x-user-id'];
    const { items } = req.body; 

    if (!items || items.length === 0) {
        return res.status(400).json(responseError(400, "Cart is empty"));
    }

    const newOrder = {
        id: uuidv4(),
        userId: userId || 'anonymous', // Если вдруг без токена, хотя шлюз не пустит
        items,
        status: 'created',
        totalSum: items.reduce((acc, item) => acc + (item.price * item.qty), 0),
        createdAt: new Date(),
        updatedAt: new Date()
    };

    orders.push(newOrder);
    
    console.log(`[EVENT] OrderCreated: ${newOrder.id} for user ${userId}`);
    res.status(201).json(responseSuccess(newOrder));
});

// Получение списка (Пагинация)
app.get('/', (req, res) => {
    const userId = req.headers['x-user-id'];
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;

    // Фильтруем заказы только текущего пользователя
    const userOrders = orders.filter(o => o.userId === userId);
    
    // Пагинация
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;
    const paginatedOrders = userOrders.slice(startIndex, endIndex);

    res.json(responseSuccess({ 
        items: paginatedOrders, 
        total: userOrders.length, 
        page, 
        limit 
    }));
});

// Получение одного заказа по ID
app.get('/:id', (req, res) => {
    const userId = req.headers['x-user-id'];
    const order = orders.find(o => o.id === req.params.id);

    if (!order) return res.status(404).json(responseError(404, "Order not found"));
    
    // ПРОВЕРКА ПРАВ
    // Если заказ чужой - запрещаем просмотр
    if (order.userId !== userId) {
         return res.status(403).json(responseError(403, "Access denied: Not your order"));
    }

    res.json(responseSuccess(order));
});

// Обновление статуса (например, отмена)
app.patch('/:id/status', (req, res) => {
    const userId = req.headers['x-user-id'];
    const { status } = req.body;
    const order = orders.find(o => o.id === req.params.id);

    if (!order) return res.status(404).json(responseError(404, "Order not found"));
    
    // ПРОВЕРКА ПРАВ
    if (order.userId !== userId) {
        return res.status(403).json(responseError(403, "You can only update your own orders"));
    }

    if (status === 'cancelled') {
        order.status = 'cancelled';
        order.updatedAt = new Date();
        console.log(`[EVENT] OrderCancelled: ${order.id}`);
        return res.json(responseSuccess(order));
    }

    res.status(400).json(responseError(400, "Invalid status change request"));
});


app.listen(3000, () => console.log('Orders service running'));